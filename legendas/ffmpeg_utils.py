"""Tudo que envolve FFmpeg / FFprobe: informações do vídeo, áudio, prévia e legenda embutida."""

import collections
import json
import logging
import os
import queue
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Callable

# No Windows, evita que uma janela preta de console pisque a cada chamada do FFmpeg
_SEM_JANELA = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
# Exportação em segundo plano (Fase K): o FFmpeg roda com prioridade "abaixo do normal",
# assim a janela continua leve enquanto você edita. Vale só para a thread que pediu.
_local = threading.local()


def prioridade_baixa(ligar: bool = True, ociosa: bool = False) -> None:
    """ociosa: só usa o processador que sobrar (a cópia leve da prévia não atrapalha a exportação)."""
    _local.baixa = ligar
    _local.ociosa = ociosa


def _flags() -> int:
    if sys.platform == "win32" and getattr(_local, "ociosa", False):
        return _SEM_JANELA | 0x00000040                 # IDLE_PRIORITY_CLASS
    if sys.platform == "win32" and getattr(_local, "baixa", False):
        return _SEM_JANELA | 0x00004000                 # BELOW_NORMAL_PRIORITY_CLASS
    return _SEM_JANELA


registro = logging.getLogger("gg-tic.ffmpeg")


EXTENSOES_IMAGEM = (".png", ".jpg", ".jpeg", ".jfif", ".webp", ".bmp", ".tif", ".tiff")


class Interrompido(Exception):
    """O usuário cancelou enquanto o FFmpeg trabalhava."""


def _rodar(cmd: list[str], cwd: Path | None = None) -> subprocess.CompletedProcess:
    """Executa um comando e, se falhar, guarda a mensagem de erro do FFmpeg."""
    try:
        return subprocess.run(
            cmd, cwd=cwd, check=True, capture_output=True,
            text=True, encoding="utf-8", errors="replace",
            creationflags=_SEM_JANELA,
        )
    except subprocess.CalledProcessError as exc:
        registro.error("Falhou: %s\n%s", " ".join(cmd), (exc.stderr or "")[-2000:])
        raise


def verificar_ffmpeg() -> bool:
    """Confere se ffmpeg e ffprobe estão instalados e no PATH."""
    return shutil.which("ffmpeg") is not None and shutil.which("ffprobe") is not None


# ===================================================== informações do vídeo
def obter_info(video: Path) -> dict:
    """Duração, tamanho NA TELA (já considerando rotação), codec e se há áudio.

    Vídeos gravados em pé no celular costumam ser guardados "deitados"
    (1920×1080) com uma marca dizendo "gire 90°". O FFmpeg gira na hora de
    processar, então aqui trocamos largura e altura quando for o caso.

    Primeiro pergunta ao ffprobe. Se ele não rodar (faltando, bloqueado pela
    empresa/antivírus, ou recusando o arquivo), tenta ler o mesmo pelo próprio
    ffmpeg. Se nada der certo, "erro" diz o motivo (vai para o log e para a tela).
    """
    info = {"duracao": 0.0, "largura": 0, "altura": 0, "codec": None, "tem_audio": False, "erro": None, "fps": 0.0}
    cmd = ["ffprobe", "-v", "error", "-print_format", "json",
           "-show_format", "-show_streams", str(video)]
    try:
        dados = json.loads(_rodar(cmd).stdout or "{}")
        _info_do_ffprobe(dados, info)
    except FileNotFoundError:
        info["erro"] = "ffprobe não encontrado"
    except PermissionError as exc:
        info["erro"] = f"ffprobe bloqueado pelo sistema ({exc})"
    except subprocess.CalledProcessError as exc:
        info["erro"] = "ffprobe recusou o arquivo: " + ((exc.stderr or "").strip().splitlines() or ["(sem mensagem)"])[-1]
    except Exception as exc:                        # noqa: BLE001
        info["erro"] = f"ffprobe falhou: {type(exc).__name__}: {exc}"

    if not (info["duracao"] or info["largura"] or info["tem_audio"]):
        if info["erro"]:
            registro.warning("Sem informações pelo ffprobe (%s). Tentando pelo ffmpeg…", info["erro"])
        _info_do_ffmpeg(video, info)
    # foto (png, jpg, webp…): um único quadro, sem duração de verdade
    info["imagem"] = (video.suffix.lower() in EXTENSOES_IMAGEM
                      or info["codec"] in ("png", "mjpeg", "webp", "bmp", "tiff")) and not info["tem_audio"] \
        and info["duracao"] < 0.5
    if info["imagem"]:
        info["duracao"] = 0.0
    if info["duracao"] or info["largura"] or info["tem_audio"]:
        info["erro"] = None
    else:
        registro.error("Não consegui ler %s: %s", video, info["erro"])
    return info


def _info_do_ffprobe(dados: dict, info: dict) -> None:
    info["duracao"] = float(dados.get("format", {}).get("duration") or 0)
    for s in dados.get("streams", []):
        if s.get("codec_type") == "audio":
            if not info["tem_audio"]:
                info["codec_audio"] = s.get("codec_name")
            info["tem_audio"] = True
        elif s.get("codec_type") == "video" and not info["largura"]:
            if s.get("disposition", {}).get("attached_pic"):
                continue   # capa de álbum embutida, não é o vídeo
            largura, altura = int(s.get("width") or 0), int(s.get("height") or 0)
            rotacao = 0
            for sd in s.get("side_data_list", []) or []:
                if "rotation" in sd:
                    rotacao = int(float(sd["rotation"]))
            rotacao = rotacao or int(float(s.get("tags", {}).get("rotate", 0) or 0))
            if abs(rotacao) % 180 == 90:
                largura, altura = altura, largura
            info.update(largura=largura, altura=altura, codec=s.get("codec_name"))
            # cor: 10 bits e HDR (celulares gravam assim) — a queima da legenda converte para cores normais
            pix = str(s.get("pix_fmt") or "")
            info["bits10"] = "10" in pix or "12" in pix or pix.startswith("p01")
            info["hdr"] = s.get("color_transfer") in ("smpte2084", "arib-std-b67")
            try:                                   # quadros por segundo ("30000/1001" → 29.97)
                n, d = (s.get("avg_frame_rate") or s.get("r_frame_rate") or "0/1").split("/")
                info["fps"] = round(float(n) / float(d), 3) if float(d) else 0.0
            except (ValueError, ZeroDivisionError):
                pass
        if not info["duracao"] and s.get("duration"):
            info["duracao"] = float(s["duration"])   # alguns arquivos só têm a duração nas trilhas


def _info_do_ffmpeg(video: Path, info: dict) -> None:
    """Plano B: 'ffmpeg -i video' imprime duração, tamanho e trilhas no texto de erro."""
    import re
    try:
        r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(video)], capture_output=True,
                           text=True, encoding="utf-8", errors="replace", creationflags=_SEM_JANELA, timeout=60)
    except FileNotFoundError:
        info["erro"] = (info["erro"] or "") + " | ffmpeg não encontrado"
        return
    except Exception as exc:                        # noqa: BLE001
        info["erro"] = (info["erro"] or "") + f" | ffmpeg falhou: {exc}"
        return
    texto = r.stderr or ""
    if m := re.search(r"Duration:\s*(\d+):(\d+):([\d.]+)", texto):
        h, mi, se = m.groups()
        info["duracao"] = int(h) * 3600 + int(mi) * 60 + float(se)
    for linha in texto.splitlines():
        if "Stream #" in linha and "Audio:" in linha:
            info["tem_audio"] = True
        elif "Stream #" in linha and "Video:" in linha and "attached pic" not in linha and not info["largura"]:
            if m := re.search(r"(?<![\dx])(\d{2,5})x(\d{2,5})(?![\dx])", linha):
                info["largura"], info["altura"] = int(m.group(1)), int(m.group(2))
            if m := re.search(r"Video:\s*(\w+)", linha):
                info["codec"] = m.group(1)
    if m := re.search(r"rotation of (-?[\d.]+) degrees", texto):
        if abs(int(float(m.group(1)))) % 180 == 90:
            info["largura"], info["altura"] = info["altura"], info["largura"]
    if not (info["duracao"] or info["largura"] or info["tem_audio"]):
        ultima = [l for l in texto.strip().splitlines() if l.strip()][-1:] or ["(sem mensagem)"]
        info["erro"] = (info["erro"] or "") + f" | ffmpeg: {ultima[0].strip()}"
    else:
        registro.info("Informações lidas pelo ffmpeg (plano B): %s", info)


def obter_duracao_segundos(video: Path) -> float:
    return obter_info(video)["duracao"]


def extrair_audio_wav(
    video: Path,
    audio_wav: Path,
    duracao: float = 0.0,
    ao_progresso: Callable[[float], None] | None = None,
    foi_cancelado: Callable[[], bool] | None = None,
) -> None:
    """Extrai áudio mono 16 kHz (o formato que o Whisper usa). Pode ser cancelado no meio."""
    cmd = [
        "ffmpeg", "-y", "-nostats", "-progress", "pipe:1", "-i", str(video),
        "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le",
        str(audio_wav),
    ]
    rodar_com_progresso(cmd, duracao, ao_progresso=ao_progresso, foi_cancelado=foi_cancelado,
                        apagar_se_cancelar=audio_wav)


LIMITE_COMANDO = 30_000                                # o Windows recusa comandos com mais de 32.767 letras


def _filtro_por_arquivo() -> str:
    """O nome da opção que lê o filtro de um arquivo: mudou no FFmpeg 7 (e a antiga saiu depois)."""
    try:
        r = subprocess.run(["ffmpeg", "-version"], capture_output=True, text=True, encoding="utf-8", errors="replace",
                           creationflags=_SEM_JANELA, timeout=20)
        m = re.match(r"ffmpeg version n?(\d+)\.", r.stdout)
        return "-filter_complex_script" if m and int(m[1]) < 7 else "-/filter_complex"
    except Exception:                                       # noqa: BLE001
        return "-/filter_complex"


def encurtar_comando(cmd: list[str]) -> tuple[list[str], Path | None]:
    """v2.5.1: com muitos cortes, o filtro vai num arquivo temporário (devolvido, para apagar no fim)."""
    if len(subprocess.list2cmdline(cmd)) <= LIMITE_COMANDO or "-filter_complex" not in cmd:
        return cmd, None
    i = cmd.index("-filter_complex")
    fd, nome = tempfile.mkstemp(prefix="ggtic_filtro_", suffix=".txt")
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
        f.write(cmd[i + 1])
    return [*cmd[:i], _filtro_por_arquivo(), nome, *cmd[i + 2:]], Path(nome)


# ============================================ FFmpeg com barra de progresso
def rodar_com_progresso(
    cmd: list[str],
    duracao: float,
    cwd: Path | None = None,
    ao_progresso: Callable[[float], None] | None = None,
    foi_cancelado: Callable[[], bool] | None = None,
    apagar_se_cancelar: Path | None = None,
    fps: float = 0.0,
) -> None:
    """Roda um comando do FFmpeg lendo o progresso dele (precisa de -progress pipe:1).

    fps (opcional): se o FFmpeg demorar a informar o tempo de saída (out_time fica em 0 enquanto ele
    junta som e imagem), o progresso passa a ser contado pelos quadros prontos (frame=N).

    Popen (em vez de run) permite ler o progresso enquanto o FFmpeg trabalha.
    Os erros vão para um arquivo temporário (ler duas saídas ao mesmo tempo pode travar).
    """
    from . import hardware                     # (aqui dentro: evita import circular)
    cmd = hardware.preparar_vaapi(cmd)         # Linux + AMD/Intel: a placa precisa de ajustes no comando
    registro.info("FFmpeg: %s", " ".join(f'"{c}"' if " " in c else c for c in cmd))
    cmd, arquivo_filtro = encurtar_comando(cmd)
    try:
        _rodar_com_progresso(cmd, duracao, cwd, ao_progresso, foi_cancelado, apagar_se_cancelar, fps)
    finally:
        if arquivo_filtro:
            arquivo_filtro.unlink(missing_ok=True)


def _rodar_com_progresso(cmd, duracao, cwd, ao_progresso, foi_cancelado, apagar_se_cancelar, fps) -> None:
    with tempfile.TemporaryFile(mode="w+", encoding="utf-8", errors="replace") as log_erro:
        extra = {}
        if sys.platform != "win32" and getattr(_local, "baixa", False):
            nivel = 19 if getattr(_local, "ociosa", False) else 10
            extra["preexec_fn"] = lambda: os.nice(nivel)    # Linux: o equivalente do "abaixo do normal"
        proc = subprocess.Popen(
            cmd, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding="utf-8", errors="replace", creationflags=_flags(), **extra,
        )
        # as mensagens do FFmpeg (stderr) são lidas por outra thread: as últimas ficam na memória (para
        # o diagnóstico quando ele para de avançar) e todas vão para o arquivo temporário (para o erro)
        recentes: collections.deque = collections.deque(maxlen=40)

        def ler_erros():
            for l in proc.stderr:
                recentes.append(l.rstrip())
                try:
                    log_erro.write(l)
                except (OSError, ValueError):
                    pass
        leitor_erros = threading.Thread(target=ler_erros, daemon=True)
        leitor_erros.start()
        def interromper():
            registro.info("FFmpeg interrompido pelo usuário")
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()
            if apagar_se_cancelar:
                apagar_se_cancelar.unlink(missing_ok=True)
            raise Interrompido()

        # v2.5.1: a saída é lida em outra thread e o "cancelar" é conferido a cada 0,2 s. Antes ele só era
        # visto quando o FFmpeg escrevia uma linha: um passo calado (uma análise longa) ignorava o cancelamento
        # e ainda terminava como se tivesse dado certo.
        linhas: queue.Queue = queue.Queue()

        def ler():
            try:
                for linha in proc.stdout:
                    linhas.put(linha)
            finally:
                linhas.put(None)
        threading.Thread(target=ler, daemon=True).start()
        melhor = 0.0
        parado_desde = comeco = time.monotonic()
        ritmo = {"fps": "?", "speed": "?"}             # o FFmpeg informa: quadros por segundo e velocidade (1x = tempo real)
        try:
            while True:
                if foi_cancelado and foi_cancelado():
                    interromper()
                try:
                    linha = linhas.get(timeout=0.2)
                except queue.Empty:
                    linha = ""
                # sem avançar há 30 s: guarda no diagnóstico o que o FFmpeg anda dizendo (para achar a causa)
                if time.monotonic() - parado_desde > 30:
                    parado_desde = time.monotonic()
                    fim_log = "\n".join(list(recentes)[-12:])
                    registro.warning("FFmpeg sem avançar há 30 s (%.0f%%, %s qps, %s). Últimas mensagens:\n%s",
                                     melhor * 100, ritmo["fps"], ritmo["speed"], fim_log)
                if linha is None:
                    break
                if not linha:
                    continue
                if linha.startswith(("fps=", "speed=")):
                    k, _, v = linha.strip().partition("=")
                    ritmo[k] = v
                # O FFmpeg escreve linhas como "out_time_us=12345678" e "frame=1234"
                segundos = None
                try:
                    if linha.startswith("out_time_us="):
                        segundos = int(linha.split("=")[1]) / 1_000_000
                    elif linha.startswith("frame=") and fps > 0:
                        segundos = int(linha.split("=")[1]) / fps
                except ValueError:
                    segundos = None
                if segundos is not None and duracao > 0 and ao_progresso:
                    f = max(0.0, min(1.0, segundos / duracao))
                    if f > melhor:                       # (o maior dos dois: nunca anda para trás)
                        melhor = f
                        parado_desde = time.monotonic()
                        ao_progresso(f)
            proc.wait()
            if foi_cancelado and foi_cancelado():       # pediu para cancelar enquanto terminava: vale o pedido
                interromper()
            if duracao > 5:
                registro.info("FFmpeg terminou em %.0f s para %.0f s de vídeo (últimos: %s qps, velocidade %s)",
                              time.monotonic() - comeco, duracao, ritmo["fps"], ritmo["speed"])
            if proc.returncode != 0:
                leitor_erros.join(timeout=5)
                log_erro.seek(0)
                erro = log_erro.read()
                registro.error("FFmpeg falhou (código %s):\n%s", proc.returncode, erro[-2000:])
                raise subprocess.CalledProcessError(proc.returncode, cmd, stderr=erro)
        finally:
            if proc.poll() is None:
                proc.kill()


# ===================================================== filtros disponíveis neste FFmpeg
_filtros: set | None = None


def tem_filtro(nome: str) -> bool:
    """O FFmpeg deste computador tem o filtro `nome`? (ex.: "zscale", para converter HDR)"""
    global _filtros
    if _filtros is None:
        try:
            r = subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True,
                               encoding="utf-8", errors="replace", creationflags=_SEM_JANELA, timeout=20)
            _filtros = {linha.split()[1] for linha in r.stdout.splitlines() if len(linha.split()) > 2}
        except Exception:                                    # noqa: BLE001
            _filtros = set()
    return nome in _filtros


# HDR (PQ/HLG, de celular) → cores normais (SDR, bt709), antes de desenhar a legenda
FILTRO_HDR_PARA_SDR = ("zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,"
                       "tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,")


# ===================================================== queimar a legenda
def embutir_legenda(
    video_entrada: Path,
    conteudo_ass: str,
    pasta_fonte: Path,
    video_saida: Path,
    codec: list[str],
    duracao: float = 0.0,
    ao_progresso: Callable[[float], None] | None = None,
    foi_cancelado: Callable[[], bool] | None = None,
    filtro_antes: str = "",
    audio: list[str] | None = None,
) -> None:
    """Queima a legenda (.ass, já com fonte, cores e posição) no vídeo.

    `codec` são as opções de vídeo do FFmpeg: as da placa detectada em
    hardware.py (ex.: ["-c:v", "h264_amf", ...]) ou as do processador.

    Os filtros de legenda do FFmpeg costumam falhar com caminhos do Windows
    (C:\\, espaços, acentos, apóstrofos). Para evitar isso, colocamos a legenda
    e a fonte com nomes simples na pasta do vídeo e rodamos o FFmpeg lá dentro.
    """
    pasta = video_saida.parent
    # grava num ".parcial" e só troca no fim: se falhar no meio, o legendado anterior continua inteiro
    parcial = video_saida.with_name(f"{video_saida.stem}.parcial{video_saida.suffix}")
    ass_temp = pasta / "_legenda_temp.ass"
    fontes_temp = pasta / "_fontes_temp"
    ass_temp.write_text(conteudo_ass, encoding="utf-8")
    shutil.rmtree(fontes_temp, ignore_errors=True)
    shutil.copytree(pasta_fonte, fontes_temp)

    cmd = [
        "ffmpeg", "-y", "-nostats", "-progress", "pipe:1",
        "-i", str(video_entrada.resolve()),
        "-vf", f"{filtro_antes}ass={ass_temp.name}:fontsdir={fontes_temp.name}",
        *codec,
        *(audio or ["-c:a", "copy"]),
        str(parcial.resolve()),
    ]
    try:
        rodar_com_progresso(cmd, duracao, cwd=pasta, ao_progresso=ao_progresso,
                            foi_cancelado=foi_cancelado, apagar_se_cancelar=parcial)
        os.replace(parcial, video_saida)
    finally:
        parcial.unlink(missing_ok=True)
        ass_temp.unlink(missing_ok=True)
        shutil.rmtree(fontes_temp, ignore_errors=True)


# ============================================== cópia leve para a prévia
def criar_copia_previa(
    video: Path,
    destino: Path,
    duracao: float,
    codec: list[str] | None = None,
    ao_progresso: Callable[[float], None] | None = None,
    foi_cancelado: Callable[[], bool] | None = None,
) -> None:
    """Faz uma cópia pequena (540p, H.264) que qualquer player consegue tocar.

    Só é usada quando o player da janela não consegue abrir o vídeo original
    (alguns .mkv, H.265/HEVC etc.). O vídeo final continua saindo do ORIGINAL.
    """
    codec = codec or ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "30"]
    so_audio = not obter_info(video).get("largura")
    imagem = ["-vn"] if so_audio else ["-vf", "scale=-2:'min(540,ih)',format=yuv420p", *codec]
    cmd = [
        "ffmpeg", "-y", "-nostats", "-progress", "pipe:1",
        "-i", str(video),
        *imagem,
        "-c:a", "aac", "-b:a", "96k", "-ac", "2",
        "-movflags", "+faststart",
        str(destino),
    ]
    rodar_com_progresso(cmd, duracao, ao_progresso=ao_progresso,
                        foi_cancelado=foi_cancelado, apagar_se_cancelar=destino)
