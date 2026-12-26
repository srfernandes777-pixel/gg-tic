"""Inteligência artificial do GG-TIC (Fase L) — tudo roda no SEU computador, sem enviar nada.

Modelos (baixados só quando você usa pela primeira vez):
  - "fundo":    Robust Video Matting (MobileNetV3, 15 MB) — recorta pessoas do fundo, quadro a quadro,
                lembrando dos quadros anteriores (o recorte não "treme").
  - "rostos":   Ultra-Light Face Detector (RFB-320, 1,2 MB) — acha rostos para desfocar.
  - "traducao": NLLB-200 (Meta, 600M, convertido para o CTranslate2 em int8, ~620 MB) — traduz
                legendas entre 200 idiomas. Usa o mesmo motor do Whisper (CTranslate2).
O rastreio de objetos não precisa de modelo: compara a "foto" do objeto com cada quadro
(correlação normalizada), procurando perto de onde ele estava.
"""

from __future__ import annotations

import hashlib
import logging
import math
import shutil
import subprocess
import threading
import urllib.request
from pathlib import Path
from typing import Callable

import numpy as np

from . import diagnostico, ffmpeg_utils, movimento

registro = logging.getLogger(__name__)

PASTA = diagnostico.PASTA / "ia"

MODELOS = {
    "fundo": {"nome": "Recorte de pessoas (fundo)", "mb": 15, "arquivo": "rvm_mobilenetv3_fp32.onnx",
              "url": "https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_mobilenetv3_fp32.onnx",
              "sha256": "88d4531297118f595bf2fd60f6f566aec2e559393802d1f436c380f0cbbd2828"},
    "rostos": {"nome": "Detector de rostos", "mb": 1.2, "arquivo": "version-RFB-320.onnx",
               "url": "https://raw.githubusercontent.com/Linzaer/Ultra-Light-Fast-Generic-Face-Detector-1MB/master/models/onnx/version-RFB-320.onnx",
               "sha256": "34cd7e60aeff28744c657de7a3dc64e872d506741de66987f3426f2b79f88017"},
    "traducao": {"nome": "Tradutor (NLLB-200)", "mb": 620, "pasta": "nllb-200-600M-ct2",
                 # repositórios do Hugging Face com o NLLB já convertido (o primeiro que existir)
                 "repos": ["JustFrederik/nllb-200-distilled-600M-ct2-int8", "OpenNMT/nllb-200-distilled-600M-ct2-int8",
                           "entai2965/nllb-200-distilled-600M-ctranslate2"],
                 "tokenizador": "facebook/nllb-200-distilled-600M"},
}


class Cancelado(Exception):
    pass


# ====================================================== modelos: onde ficam, baixar
def caminho(ident: str) -> Path:
    m = MODELOS[ident]
    return PASTA / (m.get("arquivo") or m["pasta"])


def baixado(ident: str) -> bool:
    c = caminho(ident)
    if ident == "traducao":
        return (c / "model.bin").is_file() and (c / "tokenizer.json").is_file()
    return c.is_file()


def situacao() -> list[dict]:
    return [{"id": k, "nome": m["nome"], "mb": m["mb"], "baixado": baixado(k)} for k, m in MODELOS.items()]


def baixar(ident: str, ao_progresso: Callable[[float], None], cancelar: Callable[[], bool]) -> None:
    PASTA.mkdir(parents=True, exist_ok=True)
    if ident == "traducao":
        return _baixar_traducao(ao_progresso, cancelar)
    m = MODELOS[ident]
    destino, parcial = caminho(ident), caminho(ident).with_suffix(".parcial")
    pedido = urllib.request.Request(m["url"], headers={"User-Agent": "GG-TIC"})
    with urllib.request.urlopen(pedido, timeout=60) as r, open(parcial, "wb") as f:
        total = int(r.headers.get("Content-Length") or 0) or int(m["mb"] * 1e6)
        feito, soma = 0, hashlib.sha256()
        while True:
            if cancelar():
                f.close()
                parcial.unlink(missing_ok=True)
                raise Cancelado()
            bloco = r.read(1 << 16)
            if not bloco:
                break
            f.write(bloco)
            soma.update(bloco)
            feito += len(bloco)
            ao_progresso(min(0.999, feito / total))
    if soma.hexdigest() != m["sha256"]:
        parcial.unlink(missing_ok=True)
        raise RuntimeError("O arquivo baixado veio diferente do esperado (download corrompido). Tente de novo.")
    parcial.replace(destino)
    ao_progresso(1.0)


def _baixar_traducao(ao_progresso, cancelar) -> None:
    from huggingface_hub import hf_hub_download, list_repo_files
    m = MODELOS["traducao"]
    destino = caminho("traducao")
    destino.mkdir(parents=True, exist_ok=True)
    ultimo_erro = None
    for repo in m["repos"]:
        try:
            arquivos = list_repo_files(repo)
        except Exception as exc:                              # noqa: BLE001
            ultimo_erro = exc
            continue
        if "model.bin" not in arquivos:
            continue
        precisa = [a for a in arquivos if a in ("model.bin", "config.json", "shared_vocabulary.json",
                                                "shared_vocabulary.txt", "tokenizer.json", "sentencepiece.bpe.model")]
        registro.info("Tradutor: baixando de %s (%s)", repo, precisa)
        # o model.bin é quase tudo: o progresso olha o tamanho do arquivo enquanto ele chega
        vigia = threading.Event()

        def olhar():
            while not vigia.wait(0.7):
                tam = sum(p.stat().st_size for p in destino.rglob("*") if p.is_file())
                ao_progresso(min(0.98, tam / (m["mb"] * 1e6)))
        threading.Thread(target=olhar, daemon=True).start()
        try:
            for a in precisa:
                if cancelar():
                    raise Cancelado()
                hf_hub_download(repo, a, local_dir=str(destino))
            if not (destino / "tokenizer.json").is_file():
                hf_hub_download(m["tokenizador"], "tokenizer.json", local_dir=str(destino))
        finally:
            vigia.set()
        ao_progresso(1.0)
        return
    raise RuntimeError(f"Não achei o tradutor para baixar ({ultimo_erro or 'repositório indisponível'}).")


_sessoes: dict = {}


def sessao(ident: str):
    """A sessão do ONNX Runtime (usa a placa de vídeo pelo DirectML, se estiver instalado)."""
    if ident not in _sessoes:
        import onnxruntime as ort
        ort.set_default_logger_severity(3)
        provedores = [p for p in ("DmlExecutionProvider", "CPUExecutionProvider") if p in ort.get_available_providers()]
        opcoes = ort.SessionOptions()
        _sessoes[ident] = ort.InferenceSession(str(caminho(ident)), sess_options=opcoes, providers=provedores)
        registro.info("IA %s: %s", ident, _sessoes[ident].get_providers())
    return _sessoes[ident]


# ====================================================== ler quadros com o FFmpeg
def quadros(video: Path, ini: float, fim: float, largura: int, altura: int, fps: float):
    """Gera (tempo_na_fonte, quadro RGB uint8 [altura, largura, 3]) de ini a fim."""
    cmd = ["ffmpeg", "-v", "error", "-ss", f"{max(0.0, ini):.3f}", "-t", f"{max(0.05, fim - ini):.3f}", "-i", str(video),
           "-an", "-vf", f"fps={fps:g},scale={largura}:{altura}:flags=bilinear", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=ffmpeg_utils._SEM_JANELA)
    tam, n = largura * altura * 3, 0
    try:
        while True:
            dados = proc.stdout.read(tam)
            if len(dados) < tam:
                break
            yield ini + n / fps, np.frombuffer(dados, np.uint8).reshape(altura, largura, 3)
            n += 1
    finally:
        proc.stdout.close()
        proc.kill()
        proc.wait()


def _par(n: float) -> int:
    return max(2, int(round(n / 2)) * 2)


# ====================================================== 1) tirar o fundo
PASTA_RECORTES = diagnostico.PASTA / "recortes"


def _nomes_recorte(video: Path, info: dict, pasta: Path, lado_max: int = 720) -> tuple[Path, Path, int, int]:
    W0, H0 = info["largura"], info["altura"]
    k = min(1.0, lado_max / max(W0, H0))
    W, H = _par(W0 * k), _par(H0 * k)
    marca = hashlib.sha1(f"{video}|{video.stat().st_size}|{video.stat().st_mtime}|{W}".encode()).hexdigest()[:12]
    return pasta / f"recorte_{marca}_alfa.mp4", pasta / f"recorte_{marca}_previa.webm", W, H


def recorte_existente(video: Path, info: dict) -> tuple[Path, Path] | None:
    """O fundo deste vídeo já foi tirado antes? (o recorte fica guardado e é reaproveitado)"""
    try:
        alfa, previa, _, _ = _nomes_recorte(video, info, PASTA_RECORTES)
    except (OSError, KeyError, ZeroDivisionError):
        return None
    return (alfa, previa) if alfa.is_file() and previa.is_file() else None


def copiar_recorte(video: Path, info: dict, copia: Path) -> None:
    """A cópia tem a mesma imagem (só o som mudou): aproveita o fundo que já foi tirado."""
    try:
        origem = recorte_existente(video, info)
        if origem:
            for de, para in zip(origem, _nomes_recorte(copia, info, PASTA_RECORTES)[:2]):
                shutil.copyfile(de, para)
    except OSError as exc:
        registro.warning("Não copiei o recorte de %s: %s", video.name, exc)


def remover_fundo(video: Path, info: dict, pasta: Path, ao_progresso, cancelar, lado_max: int = 720) -> tuple[Path, Path]:
    """Gera, para o vídeo inteiro:
       - <pasta>/recorte_xxx_alfa.mp4: a "máscara" (branco = pessoa), usada na exportação;
       - <pasta>/recorte_xxx_previa.webm: o vídeo com fundo transparente (VP9 com alfa), para a prévia."""
    dur = info["duracao"]
    pasta.mkdir(parents=True, exist_ok=True)
    alfa, previa, W, H = _nomes_recorte(video, info, pasta, lado_max)
    fps = min(30.0, info.get("fps") or 30.0)
    if alfa.is_file() and previa.is_file():
        return alfa, previa
    s = sessao("fundo")
    rec = [np.zeros((1, 1, 1, 1), np.float32)] * 4
    razao = np.array([min(1.0, 384 / max(W, H))], np.float32)
    sai_alfa = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{W}x{H}", "-r", f"{fps:g}", "-i", "-",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", str(alfa.with_suffix(".parcial.mp4"))],
        stdin=subprocess.PIPE, creationflags=ffmpeg_utils._SEM_JANELA)
    sai_previa = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H}", "-r", f"{fps:g}", "-i", "-",
         "-i", str(video), "-map", "0:v", "-map", "1:a?", "-shortest",
         "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-deadline", "realtime", "-cpu-used", "8", "-b:v", "1500k",
         "-c:a", "libopus", "-b:a", "96k", str(previa.with_suffix(".parcial.webm"))],
        stdin=subprocess.PIPE, creationflags=ffmpeg_utils._SEM_JANELA)
    total = max(1, int(dur * fps))
    try:
        for n, (_t, q) in enumerate(quadros(video, 0, dur, W, H, fps)):
            if cancelar():
                raise Cancelado()
            src = (q.astype(np.float32) / 255).transpose(2, 0, 1)[None]
            _fgr, pha, *rec = s.run(None, {"src": src, "r1i": rec[0], "r2i": rec[1], "r3i": rec[2], "r4i": rec[3],
                                           "downsample_ratio": razao})
            a = (np.clip(pha[0, 0], 0, 1) * 255).astype(np.uint8)
            sai_alfa.stdin.write(a.tobytes())
            sai_previa.stdin.write(np.dstack([q, a]).tobytes())
            if n % 5 == 0:
                ao_progresso(min(0.99, n / total))
    except BaseException:
        for p in (sai_alfa, sai_previa):
            p.kill()
            p.wait()
        for parcial in (alfa.with_suffix(".parcial.mp4"), previa.with_suffix(".parcial.webm")):
            parcial.unlink(missing_ok=True)
        raise
    finally:
        for p in (sai_alfa, sai_previa):
            try:
                p.stdin.close()
            except OSError:
                pass
    if sai_alfa.wait() or sai_previa.wait():
        raise RuntimeError("O FFmpeg não conseguiu gravar o recorte.")
    alfa.with_suffix(".parcial.mp4").replace(alfa)
    previa.with_suffix(".parcial.webm").replace(previa)
    ao_progresso(1.0)
    return alfa, previa


# ====================================================== 2) rostos
def _nms(caixas: np.ndarray, notas: np.ndarray, limite: float = 0.35) -> list[int]:
    ordem, manter = notas.argsort()[::-1], []
    while ordem.size:
        i = ordem[0]
        manter.append(i)
        xx1 = np.maximum(caixas[i, 0], caixas[ordem[1:], 0]); yy1 = np.maximum(caixas[i, 1], caixas[ordem[1:], 1])
        xx2 = np.minimum(caixas[i, 2], caixas[ordem[1:], 2]); yy2 = np.minimum(caixas[i, 3], caixas[ordem[1:], 3])
        inter = np.clip(xx2 - xx1, 0, None) * np.clip(yy2 - yy1, 0, None)
        area = lambda b: (b[..., 2] - b[..., 0]) * (b[..., 3] - b[..., 1])  # noqa: E731
        iou = inter / (area(caixas[i]) + area(caixas[ordem[1:]]) - inter + 1e-9)
        ordem = ordem[1:][iou < limite]
    return manter


def achar_rostos(q: np.ndarray, confianca: float = 0.7) -> list[tuple[float, float, float, float]]:
    """Rostos num quadro RGB 320×240 → [(x1, y1, x2, y2)] de 0 a 1."""
    entrada = ((q.astype(np.float32) - 127) / 128).transpose(2, 0, 1)[None]
    notas, caixas = sessao("rostos").run(None, {"input": entrada})
    notas, caixas = notas[0, :, 1], caixas[0]
    ok = notas > confianca
    if not ok.any():
        return []
    caixas, notas = caixas[ok], notas[ok]
    return [tuple(float(v) for v in np.clip(caixas[i], 0, 1)) for i in _nms(caixas, notas)]


def rastrear_rostos(video: Path, ini: float, fim: float, ao_progresso, cancelar, fps: float = 8.0) -> list[dict]:
    """Rostos ao longo do trecho [ini, fim] da fonte, cada um vira uma "trilha":
       {"pontos": [{t, x, y}], "w", "h"} (centro e tamanho de 0 a 1; t em segundos da fonte)."""
    trilhas: list[dict] = []
    total = max(1, int((fim - ini) * fps))
    for n, (t, q) in enumerate(quadros(video, ini, fim, 320, 240, fps)):
        if cancelar():
            raise Cancelado()
        caixas = [(float((x1 + x2) / 2), float((y1 + y2) / 2), float(x2 - x1), float(y2 - y1))
                  for (x1, y1, x2, y2) in achar_rostos(q)]
        # v2.5.1: cada rosto do quadro vai para UMA trilha e cada trilha recebe UM rosto por quadro (os pares
        # mais perto primeiro). Antes, dois rostos próximos caíam na mesma trilha e o segundo era jogado fora.
        pares = []
        for k, (cx, cy, w, h) in enumerate(caixas):
            for j, tr in enumerate(trilhas):
                ult = tr["pontos"][-1]
                if t - ult["t"] > 1.5:
                    continue
                d = math.hypot(cx - ult["x"], cy - ult["y"])
                if d < max(0.12, tr["w"]):
                    pares.append((d, k, j))
        dono: dict[int, dict] = {}
        usadas: set[int] = set()
        for d, k, j in sorted(pares):
            if k not in dono and j not in usadas:
                dono[k] = trilhas[j]
                usadas.add(j)
        for k, (cx, cy, w, h) in enumerate(caixas):
            tr = dono.get(k)
            if tr is None:
                tr = {"pontos": [], "w": w, "h": h}
                trilhas.append(tr)
            tr["pontos"].append({"t": round(t, 3), "x": cx, "y": cy, "suave": False})
            tr["w"], tr["h"] = max(tr["w"], w), max(tr["h"], h)
        if n % 4 == 0:
            ao_progresso(min(0.99, n / total))
    # trilhas muito curtas (um "rosto" que apareceu num quadro só) costumam ser engano
    saida = [tr for tr in trilhas if len(tr["pontos"]) >= 3]
    for tr in saida:
        tr["inicio"], tr["fim"] = tr["pontos"][0]["t"], tr["pontos"][-1]["t"] + 1 / fps
        tr["pontos"] = movimento.simplificar(tr["pontos"])
    ao_progresso(1.0)
    return saida


# ====================================================== 3) seguir um objeto
def _ncc(janela: np.ndarray, modelo: np.ndarray) -> np.ndarray:
    """Correlação normalizada de `modelo` em cada posição da `janela` (cinza, float32), pela FFT."""
    h, w = modelo.shape
    m = modelo - modelo.mean()
    nm = np.sqrt((m * m).sum()) + 1e-6
    H, W = janela.shape
    tam = (H + h, W + w)
    F = np.fft.rfft2(janela, tam) * np.conj(np.fft.rfft2(m, tam))
    corr = np.fft.irfft2(F, tam)[: H - h + 1, : W - w + 1]
    # desvio da janela em cada posição (imagem integral)
    ii = np.pad(janela, ((1, 0), (1, 0))).cumsum(0).cumsum(1)
    ii2 = np.pad(janela * janela, ((1, 0), (1, 0))).cumsum(0).cumsum(1)
    soma = ii[h:, w:] - ii[:-h, w:] - ii[h:, :-w] + ii[:-h, :-w]
    soma2 = ii2[h:, w:] - ii2[:-h, w:] - ii2[h:, :-w] + ii2[:-h, :-w]
    var = soma2 - soma * soma / (h * w)
    plano = var < (h * w) * 4.0                    # pedaço liso (parede, céu): não dá para comparar
    nota = corr / (np.sqrt(np.clip(var, 1e-6, None)) * nm)
    nota[plano] = 0.0
    return np.clip(nota, -1, 1)


def rastrear_objeto(video: Path, info: dict, ini: float, fim: float, caixa: dict, ao_progresso, cancelar,
                    fps: float = 15.0) -> list[dict]:
    """Segue o que está dentro de `caixa` ({x, y, w, h}: centro e tamanho de 0 a 1) a partir de `ini`.
    Devolve [{t, x, y}] (t em segundos da fonte). Para quando o objeto some (correlação baixa)."""
    W0, H0 = info["largura"], info["altura"]
    k = min(1.0, 480 / max(W0, H0))
    W, H = _par(W0 * k), _par(H0 * k)
    w, h = max(8, int(caixa["w"] * W)), max(8, int(caixa["h"] * H))
    cx, cy = caixa["x"] * W, caixa["y"] * H
    modelo = original = None
    pontos, total = [], max(1, int((fim - ini) * fps))
    for n, (t, q) in enumerate(quadros(video, ini, fim, W, H, fps)):
        if cancelar():
            raise Cancelado()
        cinza = q.astype(np.float32) @ np.array([0.299, 0.587, 0.114], np.float32)
        if modelo is None:
            x0, y0 = int(max(0, min(W - w, cx - w / 2))), int(max(0, min(H - h, cy - h / 2)))
            modelo = original = cinza[y0:y0 + h, x0:x0 + w].copy()
        else:
            # procura numa janela 2,5× o tamanho do objeto em volta de onde ele estava
            rx, ry = int(w * 1.25) + 8, int(h * 1.25) + 8
            jx0, jy0 = int(max(0, cx - w / 2 - rx)), int(max(0, cy - h / 2 - ry))
            jx1, jy1 = int(min(W, cx + w / 2 + rx)), int(min(H, cy + h / 2 + ry))
            janela = cinza[jy0:jy1, jx0:jx1]
            if janela.shape[0] <= h or janela.shape[1] <= w:
                break
            mapa = _ncc(janela, modelo)
            iy, ix = np.unravel_index(np.argmax(mapa), mapa.shape)
            if mapa[iy, ix] < 0.35:                    # perdeu o objeto (saiu de cena ou ficou coberto)
                registro.info("Rastreio: objeto perdido em %.2f s (nota %.2f)", t, mapa[iy, ix])
                break
            cx, cy = jx0 + ix + w / 2, jy0 + iy + h / 2
            novo = cinza[jy0 + iy: jy0 + iy + h, jx0 + ix: jx0 + ix + w]
            # o "retrato" do objeto se atualiza devagar (luz e ângulo mudam), sem esquecer o original
            modelo = 0.85 * modelo + 0.1 * novo + 0.05 * original
        pontos.append({"t": round(float(t), 3), "x": float(cx / W), "y": float(cy / H), "suave": False})
        if n % 5 == 0:
            ao_progresso(min(0.99, n / total))
    ao_progresso(1.0)
    return movimento.simplificar(pontos, tolerancia=0.003)


# ====================================================== 4) traduzir
IDIOMAS_NLLB = {"pt": "por_Latn", "en": "eng_Latn", "es": "spa_Latn", "fr": "fra_Latn", "de": "deu_Latn",
                "it": "ita_Latn", "ja": "jpn_Jpan", "ko": "kor_Hang", "zh": "zho_Hans", "ru": "rus_Cyrl",
                "ar": "arb_Arab", "hi": "hin_Deva", "nl": "nld_Latn", "pl": "pol_Latn", "tr": "tur_Latn"}
_tradutor = {}


def traduzir(textos: list[str], origem: str, destino: str, ao_progresso, cancelar, lote: int = 8) -> list[str]:
    import ctranslate2
    from tokenizers import Tokenizer
    pasta = caminho("traducao")
    if "t" not in _tradutor:
        _tradutor["t"] = ctranslate2.Translator(str(pasta), device="cpu", compute_type="int8")
        _tradutor["tok"] = Tokenizer.from_file(str(pasta / "tokenizer.json"))
    tr, tok = _tradutor["t"], _tradutor["tok"]
    src, tgt = IDIOMAS_NLLB.get(origem, "por_Latn"), IDIOMAS_NLLB.get(destino, "eng_Latn")
    saida = []
    for i in range(0, len(textos), lote):
        if cancelar():
            raise Cancelado()
        grupo = textos[i:i + lote]
        fontes = [[src] + tok.encode(t.replace("\n", " "), add_special_tokens=False).tokens + ["</s>"] for t in grupo]
        res = tr.translate_batch(fontes, target_prefix=[[tgt]] * len(grupo), beam_size=2, max_decoding_length=256)
        for r in res:
            toks = [x for x in r.hypotheses[0] if x not in (tgt, "</s>")]
            ids = [tok.token_to_id(x) for x in toks]
            saida.append(tok.decode([x for x in ids if x is not None]).strip())
        ao_progresso(min(0.99, (i + len(grupo)) / len(textos)))
    ao_progresso(1.0)
    return saida
