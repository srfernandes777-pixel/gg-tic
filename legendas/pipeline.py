"""O processo completo, agora em DUAS etapas:

  1. transcrever()  áudio → Whisper → falas, entregues uma a uma (para a revisão)
  2. finalizar()    falas já corrigidas → .srt → (opcional) vídeo com legenda queimada

Entre as duas, você revisa e corrige o texto na tela.

Este arquivo NÃO conhece a interface. Ele só recebe funções para avisar
progresso e log. Assim dá para testar ou reaproveitar sem abrir janela nenhuma.
"""

import logging
import shutil
import subprocess
import time
from dataclasses import dataclass, field
from datetime import timedelta
from pathlib import Path
from typing import Callable

import srt

from . import blindagem, config, erros, estilos, ffmpeg_utils, hardware, modelos, texto, trabalhador, vocabulario
from .erros import ProblemaConhecido


registro = logging.getLogger("gg-tic.pipeline")


class Cancelado(Exception):
    """Lançada quando o usuário clica em Cancelar."""


class Relogio:
    """Estima o tempo restante a partir de quanto já foi feito."""

    def __init__(self) -> None:
        self.zerar()

    def zerar(self) -> None:
        self.inicio = time.monotonic()

    def restante(self, fracao: float) -> str:
        passado = time.monotonic() - self.inicio
        if fracao < 0.03 or passado < 4:
            return ""                                  # cedo demais para estimar
        falta = passado / fracao - passado
        if falta < 60:
            return f" · falta menos de 1 min" if falta > 15 else ""
        return f" · faltam ~{round(falta / 60)} min"


@dataclass
class Segmento:
    """Uma fala recém-transcrita, com o tempo de cada palavra (para o karaokê).

    Fica separada do srt.Subtitle de propósito: a biblioteca srt copia os
    objetos dela campo por campo e não aceita campos a mais (como "palavras").
    """
    index: int
    start: timedelta
    end: timedelta
    content: str
    palavras: list


@dataclass
class Opcoes:
    video: Path
    modelo: str
    idioma: str | None   # None = detectar automaticamente
    vocabulario: list[str] = field(default_factory=list)   # nomes/termos que ele costuma errar


Log = Callable[[str], None]
Progresso = Callable[[float, str], None]


# =================================================================== etapa 1
def verificar_video(info: dict) -> None:
    """Problemas que dá para perceber ANTES de começar (e explicar direito)."""
    erro = info.get("erro") or ""
    if not info["duracao"] and not info["largura"] and not info["tem_audio"] and (
            "não encontrado" in erro or "bloqueado" in erro):
        raise ProblemaConhecido("O FFmpeg não conseguiu rodar",
                                f"O vídeo pode estar perfeito: quem falhou foi o FFmpeg neste computador ({erro.strip(' |')}).",
                                "Confira se ffmpeg e ffprobe abrem no terminal. Em PC de empresa, o antivírus "
                                "ou a TI pode bloquear programas novos.")
    if not info["duracao"] and not info["largura"] and not info["tem_audio"]:
        raise ProblemaConhecido("Vídeo ilegível", "Não consegui ler este arquivo. Ele pode estar corrompido "
                                "ou incompleto (gravação interrompida?).",
                                "Tente abrir no VLC. Se abrir lá, exporte de novo como .mp4."
                                + (f" (Detalhe técnico: {erro.strip(' |')})" if erro else ""))
    if not info["tem_audio"]:
        raise ProblemaConhecido("Este vídeo não tem áudio", "Não há fala para transcrever.",
                                "Confira se o arquivo certo foi escolhido.")


def transcrever(
    opcoes: Opcoes,
    log: Log,
    progresso: Progresso,
    foi_cancelado: Callable[[], bool],
    ao_segmento: Callable[[Segmento], None],
) -> list[srt.Subtitle]:
    video = opcoes.video
    audio_temp = video.parent / f".temp_{video.stem}_16k.wav"
    registro.info("Transcrição: %s | modelo %s | idioma %s", video, opcoes.modelo, opcoes.idioma or "auto")

    try:
        info = ffmpeg_utils.obter_info(video)
        registro.info("Vídeo: %s", info)
        verificar_video(info)
        duracao = info["duracao"]
        limite = texto.limite_por_formato(info["largura"], info["altura"])

        progresso(0.0, "Extraindo áudio do vídeo…")
        log("Extraindo áudio mono 16 kHz com FFmpeg…")
        try:
            ffmpeg_utils.extrair_audio_wav(
                video, audio_temp, duracao,
                ao_progresso=lambda f: progresso(f * 0.06, f"Extraindo áudio do vídeo… {int(f * 100)}%"),
                foi_cancelado=foi_cancelado)
        except ffmpeg_utils.Interrompido:
            raise Cancelado()

        progresso(0.07, f"Carregando modelo '{opcoes.modelo}'…")
        log(f"Carregando modelo '{opcoes.modelo}' (CPU {config.COMPUTE_TYPE}, {config.CPU_THREADS} threads)…")
        if opcoes.vocabulario:
            log(f"Vocabulário ativo ({len(opcoes.vocabulario)} termos): {', '.join(opcoes.vocabulario[:8])}"
                f"{'…' if len(opcoes.vocabulario) > 8 else ''}")
        relogio = Relogio()

        def modelo_pronto() -> None:
            relogio.zerar()                          # o tempo restante conta a partir daqui
            progresso(0.08, "Transcrevendo…")

        legendas: list[srt.Subtitle] = []
        try:
            for trecho in trabalhador.obter().transcrever(
                str(audio_temp), opcoes.modelo, opcoes.idioma, foi_cancelado,
                ao_aviso=lambda t: (log(t), progresso(0.07, t)),
                ao_modelo_pronto=modelo_pronto,
                ao_detectar_idioma=lambda lang: log(f"Idioma detectado/ativo: {lang}"),
                hotwords=vocabulario.para_whisper(opcoes.vocabulario),
            ):
                # revisão pelo vocabulário: "Cratos" → "Kratos" (só quando é bem parecido)
                for antes, depois in vocabulario.corrigir_trecho(trecho, opcoes.vocabulario):
                    log(f"Vocabulário: “{antes}” → “{depois}”")
                # Trechos longos (comuns em música) viram várias legendas, cortadas
                # pelo tempo de cada palavra. Sem os tempos, fica o trecho inteiro.
                palavras = trecho["palavras"] or texto.estimar_palavras(trecho["texto"], trecho["inicio"], trecho["fim"])
                for ini, fim, txt, pals in texto.segmentar(palavras, limite):
                    legenda = srt.Subtitle(
                        index=len(legendas) + 1,
                        start=timedelta(seconds=ini), end=timedelta(seconds=fim),
                        # organiza as linhas conforme o formato do vídeo (deitado, quadrado, em pé)
                        content=texto.quebrar_linhas(txt, limite),
                    )
                    legendas.append(legenda)
                    ao_segmento(Segmento(legenda.index, legenda.start, legenda.end, legenda.content, pals))
                if duracao > 0:
                    fracao = min(1.0, trecho["fim"] / duracao)
                    progresso(0.08 + fracao * 0.92,
                              f"Transcrevendo… {int(fracao * 100)}% do áudio{relogio.restante(fracao)}")
        except trabalhador.Interrompido:
            raise Cancelado()
        except trabalhador.FalhaNoTrabalhador as falha:
            registro.error("Falha no processo do Whisper: %s: %s\n%s", falha.tipo, falha.texto, falha.rastro)
            if falha.tipo == "ProcessoEncerrado":
                codigo = falha.codigo
                motivo = trabalhador.motivo_da_saida(codigo)
                if motivo:
                    raise ProblemaConhecido("A transcrição parou de repente", f"{motivo[0]} (código {codigo}).", motivo[1])
                raise ProblemaConhecido("A transcrição parou de repente",
                                        f"O processo do Whisper foi encerrado (código {codigo}). "
                                        "Pode ser falta de memória, o antivírus, ou um erro ao iniciar.",
                                        "Clique em Abrir diagnóstico e me mande as últimas linhas. "
                                        "Rodando pelo PyCharm, o erro completo também aparece na aba Run.")
            raise erros.traduzir(Exception(f"{falha.tipo}: {falha.texto}"))

        if not legendas:
            log("Aviso: nenhuma fala foi encontrada no áudio.")
        # mede a velocidade real deste PC (melhora as estimativas do gerenciador de modelos)
        modelos.registrar_velocidade(opcoes.modelo, time.monotonic() - relogio.inicio, duracao)

        # Cópia de segurança: se o programa fechar durante a revisão, nada se perde
        srt_bruto = video.with_suffix(".srt")
        _gravar_texto(srt_bruto, srt.compose(legendas))
        log(f"Transcrição salva (ainda sem suas correções) em: {srt_bruto}")
        registro.info("Transcrição concluída: %d legendas", len(legendas))

        progresso(1.0, "Transcrição concluída. Revise o texto e finalize.")
        return legendas

    finally:
        audio_temp.unlink(missing_ok=True)


def _gravar_texto(alvo: Path, conteudo: str, encoding: str = "utf-8") -> None:
    """v2.5.1: grava de uma vez (nunca fica pela metade) e, se já havia um arquivo DIFERENTE com esse nome
    (por exemplo, a legenda que você revisou antes de transcrever de novo), guarda ele como "<nome>.bak"."""
    try:
        igual = alvo.is_file() and alvo.read_bytes() == conteudo.encode(encoding)
    except OSError:
        igual = False
    if not igual:
        blindagem.gravar_atomico(alvo, conteudo, encoding=encoding, copia=True)


# =================================================================== etapa 2
def finalizar(
    video: Path,
    falas: list[dict],          # [{"inicio": 1.2, "fim": 3.4, "texto": "...", "palavras": [[i, f, "p"], ...]}]
    modo_saida: str,            # "srt" = não queimar · "gpu" = queimar pela placa · "cpu" = pelo processador
    id_estilo: str,
    log: Log,
    progresso: Progresso,
    foi_cancelado: Callable[[], bool],
    posicao: float | None = None,     # altura da legenda em % (None = a do estilo)
    arquivos: list[str] | None = None,  # quais arquivos salvar: "srt", "ass", "txt"
    karaoke: dict | None = None,      # {"modo": "atual" | "preencher", "cor": "#RRGGBB"} ou None
    destino: Path | str | None = None,  # pasta onde salvar (None = a mesma pasta do vídeo)
    animacao: str = "nenhuma",        # como cada legenda entra e sai (estilos.ANIMACOES)
) -> list[Path]:
    """Salva os arquivos escolhidos e, se pedido, queima a legenda no vídeo.
    Devolve a lista de tudo que foi salvo."""
    arquivos = list(arquivos) if arquivos is not None else ["srt"]
    pasta = Path(destino) if destino else video.parent
    pasta.mkdir(parents=True, exist_ok=True)
    base = pasta / video.stem               # ex.: E:\Legendas\minha música  (+ .srt, .ass...)
    registro.info("Finalizar: %s | saída %s | estilo %s | arquivos %s | karaokê %s | altura %s",
                  video.name, modo_saida, id_estilo, arquivos, karaoke, posicao)
    info = ffmpeg_utils.obter_info(video)
    limite = texto.limite_por_formato(info["largura"], info["altura"])
    falas_ok = preparar_falas(falas, limite)
    estilo = estilos.obter(id_estilo)
    salvos: list[Path] = []

    def gerar_ass_final() -> str:
        return estilos.gerar_ass(falas_ok, estilo, info["largura"], info["altura"], posicao, karaoke, animacao)

    # ---------------------------------------------------- arquivos de texto
    if "srt" in arquivos:
        legendas = [
            srt.Subtitle(index=i + 1, start=timedelta(seconds=f[0]), end=timedelta(seconds=f[1]),
                         content=estilos.limpar_marcas(f[2]))
            for i, f in enumerate(falas_ok)
        ]
        alvo = base.with_name(base.name + ".srt")
        _gravar_texto(alvo, srt.compose(legendas))
        salvos.append(alvo)
        log(f"Legenda .srt (para o YouTube) salva em: {alvo}")

    if "ass" in arquivos:
        alvo = base.with_name(base.name + ".ass")
        _gravar_texto(alvo, gerar_ass_final(), "utf-8-sig")
        salvos.append(alvo)
        log(f"Legenda .ass (com estilo{' e karaokê' if karaoke else ''}) salva em: {alvo}")

    if "txt" in arquivos:
        alvo = base.with_name(f"{base.name}_transcricao.txt")
        _gravar_texto(alvo, estilos.limpar_marcas(transcricao_limpa(falas_ok)))
        salvos.append(alvo)
        log(f"Transcrição limpa (.txt) salva em: {alvo}")

    if modo_saida != config.SAIDA_SRT and not info["largura"]:
        log("Este arquivo é só áudio: não há imagem para queimar a legenda (ficam os arquivos de texto).")
        modo_saida = config.SAIDA_SRT
    if modo_saida == config.SAIDA_SRT:
        progresso(1.0, "Concluído.")
        return salvos

    # --------------------------------------------------- vídeo com legenda
    # v2.5.1: o vídeo legendado é H.264/H.265, que não cabe em .webm (nem em .avi, .flv, .wmv…): esses
    # saem em .mp4, com o som convertido para AAC quando o original não serve no MP4
    sufixo = video.suffix.lower()
    if sufixo in (".mp4", ".mov", ".m4v", ".mkv"):
        video_saida, audio_args = base.with_name(f"{base.name}_legendado{video.suffix}"), ["-c:a", "copy"]
    else:
        video_saida = base.with_name(f"{base.name}_legendado.mp4")
        audio_args = ["-c:a", "copy"] if (info.get("codec_audio") or "") in ("aac", "mp3") else ["-c:a", "aac", "-b:a", "192k"]
        log(f"O formato {sufixo} não aceita este tipo de vídeo: o legendado sai em .mp4.")
    duracao = info["duracao"]
    conteudo_ass = gerar_ass_final()
    verificar_espaco(video, video_saida)
    relogio = Relogio()

    # cor: vídeos HDR (celular) viram cores normais; 10 bits vira 8 bits (abre em qualquer lugar)
    filtro_antes = ""
    if info.get("hdr"):
        if ffmpeg_utils.tem_filtro("zscale"):
            filtro_antes = ffmpeg_utils.FILTRO_HDR_PARA_SDR
            log("Vídeo HDR: as cores são convertidas para o padrão normal (SDR), como as redes e a maioria das telas mostram.")
        else:
            log("Vídeo HDR, mas este FFmpeg não tem o conversor de cor (zscale): as cores podem sair um pouco lavadas. "
                "Use a versão \"full\" do FFmpeg (gyan.dev) para converter direito.")
    cor = ["-pix_fmt", "yuv420p"] + (["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"]
                                     if filtro_antes else [])

    def queimar(codec: list[str], quem: str) -> None:
        onde = "no processador" if quem == "processador" else f"na {quem}"
        progresso(0.0, f"Queimando a legenda {onde}…")
        log(f"Renderizando vídeo legendado: {quem} ({' '.join(codec[:2])}), {info.get('largura')}×{info.get('altura')}, "
            f"estilo {estilo.nome}{', karaokê' if karaoke else ''}…")
        ffmpeg_utils.embutir_legenda(
            video, conteudo_ass, estilo.pasta_fonte, video_saida, codec + cor,
            duracao=duracao,
            ao_progresso=lambda f: progresso(f, f"Queimando a legenda {onde}… {int(f * 100)}%{relogio.restante(f)}"),
            foi_cancelado=foi_cancelado,
            filtro_antes=filtro_antes,
            audio=audio_args,
        )

    try:
        placa = hardware.obter() if modo_saida == config.SAIDA_GPU else None
        if placa and placa.tem_gpu:
            tentativas = args_da_placa(placa, info, video_saida.suffix)
            for n, codec in enumerate(tentativas):
                try:
                    queimar(codec, placa.nome)
                    break
                except subprocess.CalledProcessError:
                    if n + 1 < len(tentativas):
                        log(f"A placa não aceitou {codec[1]}; tentando de outro jeito…")
            else:
                log(f"A placa ({placa.nome}) falhou neste vídeo; usando o processador…")
                queimar(hardware.CPU_ARGS, "processador")
        else:
            if modo_saida == config.SAIDA_GPU:
                log("Nenhuma placa de vídeo compatível encontrada; usando o processador.")
            queimar(hardware.CPU_ARGS, "processador")
    except ffmpeg_utils.Interrompido:
        raise Cancelado()

    salvos.append(video_saida)
    log(f"Vídeo final salvo em: {video_saida}")
    progresso(1.0, "Concluído.")
    return salvos


# ============================================================ qualidade da queima pela placa
def args_da_placa(placa, info: dict, sufixo: str) -> list[list[str]]:
    """As opções da placa de vídeo para queimar a legenda SEM perder qualidade, em qualquer resolução.

    - Qualidade constante (não um número fixo de Mbps): um 4K ganha os Mbps de que precisa.
    - Vídeo HEVC (H.265, comum em celular e câmeras 4K) continua HEVC: mais qualidade, arquivo menor.
    Em ordem de tentativa; se tudo falhar, quem chama usa o processador.
    """
    familia = placa.args[1].split("_")[-1]                 # "h264_amf" → "amf"
    hevc = (info.get("codec") or "") in ("hevc", "h265") and sufixo.lower() in (".mp4", ".mov", ".mkv", ".m4v")
    grande = (info.get("largura") or 0) * (info.get("altura") or 0) > 1920 * 1088

    def opcoes(codec: str) -> list[str]:
        h = codec == "hevc"
        q = {"nvenc": ["-preset", "p5", "-rc", "vbr", "-cq", "23" if h else "21", "-b:v", "0"],
             "amf": ["-quality", "quality" if grande else "balanced", "-rc", "cqp",
                     "-qp_i", "22" if h else "20", "-qp_p", "24" if h else "22"],
             "qsv": ["-preset", "medium", "-global_quality", "24" if h else "22"],
             "vaapi": ["-rc_mode", "CQP", "-qp", "23" if h else "21"]}.get(familia, [])
        tag = ["-tag:v", "hvc1"] if h and sufixo.lower() in (".mp4", ".mov", ".m4v") else []
        return ["-c:v", f"{codec}_{familia}", *q, *tag]

    tentativas = ([opcoes("hevc")] if hevc else []) + [opcoes("h264"), list(placa.args)]
    unicas = []
    for t in tentativas:                                    # sem repetir a mesma tentativa
        if t not in unicas:
            unicas.append(t)
    return unicas


# ============================================================ utilidades
DURACAO_MINIMA = 0.3   # segundos


def verificar_espaco(video: Path, saida: Path) -> None:
    """O vídeo legendado costuma ter tamanho parecido com o original. Se o disco
    não tiver nem isso livre, avisamos ANTES de passar minutos queimando."""
    try:
        livre = shutil.disk_usage(saida.parent).free
        precisa = video.stat().st_size
        if livre < precisa:
            raise ProblemaConhecido(
                "Pouco espaço no disco",
                f"Livres: {livre / 1e9:.1f} GB. O vídeo legendado deve ocupar perto de {precisa / 1e9:.1f} GB.",
                "Libere espaço na unidade do vídeo e tente de novo.")
    except OSError:
        pass


def transcricao_limpa(falas: list[tuple]) -> str:
    """O texto corrido, para ler, revisar ou publicar (descrição do vídeo, letra da música).

    Falas seguidas viram um parágrafo; uma pausa de mais de 2 s começa outro.
    """
    paragrafos, atual, fim_anterior = [], [], None
    for fala in falas:
        ini, fim, txt = fala[0], fala[1], " ".join(fala[2].split())
        if fim_anterior is not None and ini - fim_anterior > 2.0 and atual:
            paragrafos.append(" ".join(atual))
            atual = []
        atual.append(txt)
        fim_anterior = fim
    if atual:
        paragrafos.append(" ".join(atual))
    return "\n\n".join(paragrafos) + "\n"


def preparar_falas(falas: list[dict], limite: int = 42) -> list[tuple]:
    """Deixa as falas prontas para virar legenda:
      - tira as vazias (você apagou o texto = tirar da legenda);
      - ordena pelo tempo de início;
      - garante que o fim venha depois do início;
      - evita que uma legenda invada a próxima;
      - reorganiza as linhas que passaram do limite de caracteres;
      - confere os tempos de cada palavra (karaokê) contra o texto final.
    Devolve: [(inicio, fim, texto, palavras), ...]
    """
    lista = []
    for f in falas:
        txt = str(f.get("texto", "")).strip()
        if not txt:
            continue
        try:
            ini, fim = max(0.0, float(f["inicio"])), float(f["fim"])
        except (KeyError, TypeError, ValueError):
            continue
        lista.append([ini, fim, texto.quebrar_linhas(txt, limite), f.get("palavras") or []])

    lista.sort(key=lambda x: x[0])
    for i, item in enumerate(lista):
        if item[1] < item[0] + DURACAO_MINIMA:
            item[1] = item[0] + DURACAO_MINIMA
        if i + 1 < len(lista) and item[1] > lista[i + 1][0]:
            item[1] = max(item[0] + 0.05, lista[i + 1][0])
        # os tempos das palavras sempre batem com o texto e ficam dentro da fala
        item[3] = texto.alinhar_palavras(item[2], item[3], item[0], item[1])
    return [tuple(x) for x in lista]
