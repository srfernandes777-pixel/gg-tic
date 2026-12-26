"""Trocar o som de um vídeo pelo de outro (v2.5.1).

Caso típico: o vídeo restaurado tem imagem boa e som ruim; o antigo tem o som bom. O GG-TIC

1. ouve os dois e acha o encaixe sozinho: compara como a energia de cada faixa do som sobe e desce
   (isso resiste a chiado, som abafado e volume diferente), testando também as velocidades comuns
   (24 ↔ 25 quadros, por exemplo);
2. confere trecho por trecho: mede a pequena diferença de velocidade e percebe se um dos vídeos
   tem cortes que o outro não tem;
3. grava uma cópia do vídeo com a MESMA imagem (copiada, sem recomprimir) e o som novo.

Como o som fica dentro do vídeo, cortar, dividir, inverter ou mudar a velocidade leva os dois juntos.

Convenção: o instante t do vídeo toca o instante  a·t + b  do som do outro arquivo.
"""
from __future__ import annotations

import logging
import os
import re
import subprocess
import threading
from pathlib import Path

import numpy as np

from . import blindagem, diagnostico, ffmpeg_utils

registro = logging.getLogger("gg-tic")
PASTA = diagnostico.PASTA / "som_trocado"
MARCA = " (som trocado"

TAXA = 8000
JANELA, SALTO = 512, 80                          # um valor a cada 10 ms
PASSO = SALTO / TAXA
# razão entre as velocidades: iguais, 24↔25, 23,976↔25 e 23,976↔24
VELOCIDADES = (1.0, 25 / 24, 24 / 25, 25 / 23.976, 23.976 / 25, 24 / 23.976, 23.976 / 24)
TRECHO = 12.0                                    # tamanho dos trechos conferidos um a um
FOLGA = 0.6                                      # quanto cada trecho pode andar em volta do previsto


class Cancelado(Exception):
    pass


# ---------------------------------------------------------------- ouvir
def _bandas(caminho: Path, cancelado=lambda: False, avanco=lambda s: None) -> np.ndarray:
    """(instantes × faixas): o quanto cada faixa do som varia, a cada 10 ms. Lido aos poucos (filme longo cabe)."""
    cmd = ["ffmpeg", "-v", "error", "-nostdin", "-i", str(caminho), "-map", "0:a:0", "-vn",
           "-af", f"aresample={TAXA}:async=1:first_pts=0", "-ac", "1", "-f", "f32le", "-"]
    freqs = np.fft.rfftfreq(JANELA, 1 / TAXA)
    bordas = np.geomspace(120, 3800, 13)
    pesos = np.stack([((freqs >= a) & (freqs < b)).astype(np.float32) for a, b in zip(bordas[:-1], bordas[1:])], axis=1)
    jan = np.hanning(JANELA).astype(np.float32)
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=ffmpeg_utils._flags())
    erro: list = []
    t = threading.Thread(target=lambda: erro.append(p.stderr.read()), daemon=True)
    t.start()
    partes, resto, lidos = [], np.zeros(JANELA // 2, np.float32), 0     # meia janela antes: o valor k é o instante k·10 ms
    try:
        while True:
            if cancelado():
                raise Cancelado
            dados = p.stdout.read(TAXA * 4 * 30)
            if not dados:
                break
            dados = dados[:len(dados) - len(dados) % 4]
            x = np.concatenate([resto, np.nan_to_num(np.frombuffer(dados, np.float32))])
            n = (len(x) - JANELA) // SALTO + 1
            if n > 0:
                quadros = np.lib.stride_tricks.sliding_window_view(x, JANELA)[::SALTO][:n]
                partes.append(np.log(1e-7 + (np.abs(np.fft.rfft(quadros * jan, axis=1)) ** 2).astype(np.float32) @ pesos))
                x = x[n * SALTO:]
            resto = x
            lidos += len(dados) // 4
            avanco(lidos / TAXA)
    finally:
        if p.poll() is None and cancelado():
            p.kill()
        p.stdout.close()
        p.wait()
        t.join(2)
        p.stderr.close()
    if not partes:
        raise RuntimeError((erro[0] if erro else b"").decode("utf-8", "replace")[-400:] or "o FFmpeg não leu o som")
    e = np.concatenate(partes).astype(np.float32)
    # tira o nível médio (chiado constante, volume, equalização) e deixa só o que muda
    k = int(0.5 / PASSO)
    ac = np.cumsum(np.vstack([np.zeros((1, e.shape[1])), e]), axis=0, dtype=np.float64)
    i = np.arange(len(e))
    a, b = np.maximum(0, i - k), np.minimum(len(e), i + k + 1)
    e -= ((ac[b] - ac[a]) / (b - a)[:, None]).astype(np.float32)
    d = e.std(axis=0)
    return e / np.where(d > 0.05, d, np.inf)     # faixa muda (som abafado) não entra na conta


def _esticar(m: np.ndarray, a: float) -> np.ndarray:
    """O som do outro arquivo no relógio do vídeo: o valor i passa a ser o instante a·i."""
    if a == 1.0:
        return m
    pos = np.arange(int(len(m) / a)) * a
    i = np.minimum(pos.astype(int), len(m) - 2)
    f = (pos - i)[:, None].astype(np.float32)
    return m[i] * (1 - f) + m[i + 1] * f


def _correlacao(alvo: np.ndarray, som: np.ndarray, base: np.ndarray | None = None):
    """(deslocamentos em passos, valor): valor alto em d quer dizer alvo[i] ≈ som[i + d]."""
    n = 1 << int(np.ceil(np.log2(len(alvo) + len(som))))
    r = np.zeros(n)
    for j in range(alvo.shape[1]):
        r += np.fft.irfft(np.conj(np.fft.rfft(alvo[:, j], n)) * np.fft.rfft(som[:, j], n), n)
    d = np.arange(-(len(alvo) - 1), len(som))
    return d, r[d]


def _pico(d: np.ndarray, r: np.ndarray, k: int) -> float:
    """O máximo com precisão melhor que um passo (parábola pelos vizinhos)."""
    if 0 < k < len(r) - 1:
        y0, y1, y2 = r[k - 1], r[k], r[k + 1]
        den = y0 - 2 * y1 + y2
        if den < 0:
            return float(d[k] + 0.5 * (y0 - y2) / den)
    return float(d[k])


# ---------------------------------------------------------------- encaixar
def encaixar(alvo: np.ndarray, som: np.ndarray, cancelado=lambda: False) -> dict:
    """Como o som encaixa no vídeo: {achou, a, b, cobertura, cortes}."""
    nada = {"achou": False, "a": 1.0, "b": 0.0, "cobertura": 0.0, "cortes": False}
    if len(alvo) < 100 or len(som) < 100:
        return nada
    melhor = None
    for a in VELOCIDADES:
        if cancelado():
            raise Cancelado
        d, r = _correlacao(alvo, _esticar(som, a))
        k = int(np.argmax(r))
        # quantas vezes o pico passa da variação normal (robusto: mediana)
        z = r[k] / (1.4826 * np.median(np.abs(r - np.median(r))) + 1e-9)
        if melhor is None or r[k] > melhor[0]:
            melhor = (float(r[k]), a, float(d[k]) * PASSO * a, float(z))
    _, a0, b0, z = melhor
    pontos = _conferir(alvo, som, a0, b0, FOLGA, cancelado)
    # diferença pequena e constante de velocidade: os trechos andam juntos; a reta que passa por mais deles
    a, b, dentro = _reta(pontos, a0, b0)
    if a != a0 or b != b0:
        pontos = _conferir(alvo, som, a, b, 0.25, cancelado) or pontos
        a, b, dentro = _reta(pontos, a, b)
    bons = len(pontos)
    ok = int(sum(dentro))
    dur = len(alvo) * PASSO
    if abs(a - a0) * dur < 0.012:                 # menos de 12 ms no vídeo inteiro: é a mesma velocidade
        if pontos:
            b += (a - a0) * float(np.median([t for t, _ in pontos]))
        a = a0
    curto = dur < TRECHO * 2.5
    achou = (z > 9 and ok >= max(1, 0.5 * bons)) if curto else (ok >= 3 and ok >= 0.35 * max(1, bons) and z > 6)
    fora = [t for (t, _), certo in zip(pontos, dentro) if not certo]
    return {"achou": bool(achou), "fora": [round(max(0.0, fora[0] - TRECHO / 2), 1), round(min(dur, fora[-1] + TRECHO / 2), 1)] if fora else None, "a": float(a), "b": float(b), "z": round(z, 1), "trechos": bons, "certos": ok,
            "cobertura": round(ok / bons, 3) if bons else 0.0, "cortes": bool(achou and bons >= 5 and ok < 0.8 * bons)}


def _conferir(alvo, som, a, b, folga, cancelado) -> list[tuple[float, float]]:
    """Para cada trecho do vídeo com som nos dois lados: (instante no vídeo, instante no outro som)."""
    saida = []
    n, w = int(TRECHO / PASSO), int(folga / PASSO)
    margem = n + w                               # silêncio dos dois lados: o começo e o fim também são conferidos
    esticado = np.pad(_esticar(som, a), ((margem, margem), (0, 0)))
    passo = max(n // 2, len(alvo) // 160)
    for ini in range(0, max(1, len(alvo) - n // 2), passo):
        if cancelado():
            raise Cancelado
        x = alvo[ini:ini + n]
        c = ini + int(round(b / a / PASSO))
        ha = min(c + len(x), len(esticado) - 2 * margem) - max(c, 0)        # quanto deste trecho o outro som cobre
        if len(x) < 100 or ha < 0.6 * len(x):
            continue
        y = esticado[margem + c - w:margem + c + len(x) + w]
        v = np.zeros(2 * w + 1)
        for j in range(x.shape[1]):
            v += np.correlate(y[:, j], x[:, j], mode="valid")
        norma = np.sqrt((x ** 2).sum() * (y ** 2).sum() * len(x) / len(y)) + 1e-9
        v /= norma
        k = int(np.argmax(v))
        if v[k] < 0.12 or k in (0, 2 * w):
            saida.append((ini * PASSO + len(x) * PASSO / 2, float("nan")))   # trecho sem encaixe claro
            continue
        meio = ini + len(x) / 2
        saida.append((meio * PASSO, (meio + c - ini - w + _pico(np.arange(2 * w + 1), v, k)) * PASSO * a))
    return saida


def _reta(pontos, a0, b0, tolerancia=0.03):
    """A reta que passa por mais trechos (ignora os que discordam). Devolve (a, b, [quais concordam])."""
    if not pontos:
        return a0, b0, []
    t = np.array([p[0] for p in pontos]); s = np.array([p[1] for p in pontos])
    bom = np.isfinite(s)
    if bom.sum() < 3:
        return a0, b0, list(bom & (np.abs(s - a0 * t - b0) < 0.15))
    melhor = (-1, a0, b0)
    idx = np.flatnonzero(bom)
    centro = float(np.median(s[bom] - a0 * t[bom]))
    candidatas = [(a0, b0), (a0, centro)]
    for i in idx:
        for j in idx:
            if t[j] - t[i] >= 30:
                a = (s[j] - s[i]) / (t[j] - t[i])
                if abs(a / a0 - 1) < 0.012:
                    candidatas.append((a, s[i] - a * t[i]))
    candidatas = candidatas[:2] + candidatas[2::max(1, len(candidatas) // 4000)]
    for a, b in candidatas:
        n = int((np.abs(s - a * t - b) < tolerancia).sum())
        if n > melhor[0]:
            melhor = (n, a, b)
    _, a, b = melhor
    dentro = np.abs(s - a * t - b) < tolerancia
    if dentro.sum() >= 3:
        if np.ptp(t[dentro]) >= 30:
            a, b = (float(v) for v in np.polyfit(t[dentro], s[dentro], 1))
        else:
            b = float(np.median(s[dentro] - a * t[dentro]))
        dentro = np.abs(s - a * t - b) < tolerancia
    return a, b, [bool(v) for v in dentro]


def analisar(video: Path, som: Path, dur_video: float = 0, dur_som: float = 0,
             progresso=lambda v: None, cancelado=lambda: False) -> dict:
    soma = max(1.0, dur_video + dur_som)
    x = _bandas(video, cancelado, lambda s: progresso(min(0.9, 0.9 * s / soma)))
    y = _bandas(som, cancelado, lambda s: progresso(min(0.9, 0.9 * (dur_video + s) / soma)))
    r = encaixar(x, y, cancelado)
    progresso(1.0)
    registro.info("Trocar o som: %s", r)
    return r


# ---------------------------------------------------------------- gravar
def filtro(a: float, b: float, dur: float) -> str:
    """O som do outro arquivo no relógio do vídeo, com exatamente a duração dele (silêncio onde faltar)."""
    f = ["aresample=48000:async=1:first_pts=0", "aformat=channel_layouts=mono|stereo"]
    if b > 0.0005:
        f += [f"atrim=start={b:.4f}", "asetpts=PTS-STARTPTS"]
    if abs(a - 1) > 0.005:                       # 24 ↔ 25 quadros: muda a velocidade sem mudar o tom da voz
        f.append(f"atempo={a:.7f}")
    elif abs(a - 1) > 1e-7:                      # diferença mínima: só corrige o relógio
        f += ["aresample=192000", f"asetrate={round(192000 * a)}", "aresample=48000"]
    if b < -0.0005:
        f.append(f"adelay={-b / a * 1000:.1f}:all=1")
    f += ["apad", f"atrim=end={dur:.4f}"]
    return ",".join(f)


def _livre(pasta: Path, nome: str, ext: str) -> Path:
    for n in range(1, 1000):
        p = pasta / f"{nome}{MARCA}{'' if n == 1 else f' {n}'}){ext}"
        if not p.exists():
            return p
    raise RuntimeError("não achei um nome livre para a cópia")


def _escreve(pasta: Path) -> bool:
    teste = pasta / f".gg-tic-{os.getpid()}.tmp"
    try:
        teste.write_bytes(b"x")
        teste.unlink()
        return True
    except OSError:
        return False


def nome_base(caminho: Path) -> str:
    return re.sub(re.escape(MARCA) + r"( \d+)?\)$", "", caminho.stem)


def gravar(video: Path, som: Path, info: dict, a: float, b: float,
           progresso=lambda v: None, cancelado=lambda: False) -> Path:
    """Cópia do vídeo (imagem idêntica) com o som do outro. Fica ao lado do vídeo original."""
    dur = float(info.get("duracao") or 0)
    pasta = video.parent
    if not _escreve(pasta):                      # pendrive protegido, pasta da rede…
        PASTA.mkdir(parents=True, exist_ok=True)
        pasta = PASTA
    blindagem.conferir_espaco(pasta, blindagem.tamanho(video) + int(dur * 32000))
    # MP4 abre em todo lugar e guarda o som no instante exato; o MKV (com som sem perda, porque o AAC nele
    # atrasa ~20 ms) fica para as imagens que o MP4 não aceita
    exts = [video.suffix.lower() if video.suffix.lower() in (".mov", ".m4v") else ".mp4", ".mkv"]
    for ext in exts:
        destino = _livre(pasta, nome_base(video), ext)
        try:
            _copiar(video, som, info, filtro(a, b, dur), destino, dur, progresso, cancelado)
            break
        except RuntimeError as exc:
            if ext == exts[-1]:
                raise
            registro.warning("Trocar o som: %s não serviu (%s). Tentando em MKV.", ext, str(exc)[-200:])
    progresso(1.0)
    return destino


def _copiar(video, som, info, trilha, destino, dur, progresso, cancelado) -> None:
    ext = destino.suffix
    provisorio = destino.with_name(destino.stem + ".parcial" + ext)
    cmd = ["ffmpeg", "-v", "error", "-nostdin", "-y", "-progress", "pipe:1", "-fflags", "+genpts", "-i", str(video),
           "-i", str(som), "-filter_complex", f"[1:a:0]{trilha}[s]", "-map", "0:V:0", "-map", "[s]",
           "-map_metadata", "0", "-c:v", "copy"]
    if ext == ".mkv":
        cmd += ["-c:a", "flac"]
    else:
        cmd += ["-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart"]
        if info.get("codec") == "hevc":
            cmd += ["-tag:v", "hvc1"]
    p = subprocess.Popen(cmd + [str(provisorio)], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                         creationflags=ffmpeg_utils._flags())
    erro: list = []
    t = threading.Thread(target=lambda: erro.append(p.stderr.read()), daemon=True)
    t.start()
    try:
        for linha in p.stdout:
            if cancelado():
                raise Cancelado
            if linha.startswith(b"out_time_us=") and dur:
                try:
                    progresso(min(0.99, int(linha.split(b"=")[1]) / 1e6 / dur))
                except ValueError:
                    pass
        p.wait()
        t.join(2)
        if p.returncode != 0:
            raise RuntimeError((erro[0] if erro else b"").decode("utf-8", "replace")[-500:] or "o FFmpeg não gravou a cópia")
        provisorio.replace(destino)
    finally:
        if p.poll() is None:
            p.kill()
        p.wait()
        p.stdout.close()
        t.join(2)
        p.stderr.close()
        provisorio.unlink(missing_ok=True)
