"""Batidas da música (v2.4.1): encontra o pulso para os cortes "grudarem" no ritmo, como no CapCut.

1. O FFmpeg entrega o som em mono, 11 025 Hz.
2. "Força de ataque" (spectral flux): quanto o espectro cresce de um instante para o outro.
3. Andamento (BPM): autocorrelação dessa força, preferindo valores perto de 120 BPM.
4. Batidas: programação dinâmica (Ellis, 2007) — cada batida cai num ataque forte e a distância
   entre elas fica perto do período encontrado.
5. "Fortes" (o 1 de cada compasso de 4): a fase que soma mais força.

Fica guardado num cache por arquivo (tamanho + data), como as falas.
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np

from . import blindagem, ffmpeg_utils

TAXA = 11025
JANELA, SALTO = 1024, 256                        # ~93 ms de janela, um valor a cada ~23 ms
MAXIMO_SEGUNDOS = 20 * 60                        # músicas mais longas: só os 20 primeiros minutos
VERSAO = 1


def _pasta() -> Path:
    pasta = Path(tempfile.gettempdir()) / "gg-tic" / "batidas"
    pasta.mkdir(parents=True, exist_ok=True)
    return pasta


def arquivo_cache(caminho: Path) -> Path:
    st = caminho.stat()
    marca = hashlib.sha1(f"{caminho}|{st.st_size}|{st.st_mtime}|{VERSAO}".encode()).hexdigest()[:16]
    return _pasta() / f"batidas_{marca}.json"


def em_cache(caminho: Path) -> dict | None:
    try:
        return blindagem.ler_json_seguro(arquivo_cache(caminho), None)
    except Exception:                                     # noqa: BLE001
        return None


def _som(caminho: Path) -> np.ndarray:
    r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", str(caminho), "-t", str(MAXIMO_SEGUNDOS),
                        "-vn", "-ac", "1", "-ar", str(TAXA), "-f", "f32le", "-"],
                       capture_output=True, creationflags=ffmpeg_utils._flags())
    if r.returncode != 0 and not r.stdout:
        raise RuntimeError((r.stderr or b"").decode("utf-8", "replace")[-400:] or "o FFmpeg não leu o som")
    return np.frombuffer(r.stdout, dtype=np.float32)


def forca_de_ataque(x: np.ndarray) -> np.ndarray:
    """Um valor por SALTO: o quanto o som "ataca" ali (positivo, média 0 fora dos ataques)."""
    n = 1 + max(0, (len(x) - JANELA) // SALTO)
    if len(x) < JANELA * 4:
        return np.zeros(0, dtype=np.float32)
    jan = np.hanning(JANELA).astype(np.float32)
    # bandas em escala "de ouvido" (log): o grave do bumbo pesa tanto quanto o agudo do prato
    freqs = np.fft.rfftfreq(JANELA, 1 / TAXA)
    bordas = np.geomspace(40, TAXA / 2, 25)
    qual = np.clip(np.searchsorted(bordas, freqs) - 1, 0, len(bordas) - 2)
    validos = (freqs >= 40)
    anterior = None
    fluxo = np.zeros(n, dtype=np.float32)
    for ini in range(0, n, 2048):                         # em blocos, para não gastar memória
        fim = min(n, ini + 2048)
        idx = np.arange(ini, fim)[:, None] * SALTO + np.arange(JANELA)[None, :]
        espec = np.abs(np.fft.rfft(x[idx] * jan, axis=1))
        bandas = np.zeros((fim - ini, len(bordas) - 1), dtype=np.float32)
        np.add.at(bandas.T, qual[validos], espec[:, validos].T)
        bandas = np.log1p(100 * bandas)
        if anterior is None:
            anterior = bandas[:1]
        dif = np.diff(np.vstack([anterior, bandas]), axis=0)
        fluxo[ini:fim] = np.maximum(dif, 0).sum(axis=1)
        anterior = bandas[-1:]
    # tira a "média local" (o que sobra são os ataques) e normaliza
    k = max(1, int(round(0.5 * TAXA / SALTO)))
    media = np.convolve(fluxo, np.ones(2 * k + 1) / (2 * k + 1), mode="same")
    env = np.maximum(fluxo - media, 0)
    pico = np.percentile(env, 99) or 1.0
    return (env / pico).astype(np.float32)


def andamento(env: np.ndarray) -> float:
    """Período da batida em quadros de SALTO."""
    fps = TAXA / SALTO
    min_lag, max_lag = int(fps * 60 / 200), int(fps * 60 / 55)
    e = env - env.mean()
    tam = 1 << int(np.ceil(np.log2(len(e) * 2)))
    ac = np.fft.irfft(np.abs(np.fft.rfft(e, tam)) ** 2)[: max_lag + 2]
    lags = np.arange(min_lag, max_lag + 1)
    bpm = 60 * fps / lags
    preferencia = np.exp(-0.5 * (np.log2(bpm / 120) / 0.9) ** 2)       # prefere perto de 120 BPM
    # um período certo também tem pico no dobro (reforço)
    reforco = ac[lags] + 0.5 * ac[np.minimum(2 * lags, len(ac) - 1)]
    melhor = lags[int(np.argmax(reforco * preferencia))]
    # refina com interpolação parabólica
    if 1 <= melhor < len(ac) - 1:
        y0, y1, y2 = ac[melhor - 1], ac[melhor], ac[melhor + 1]
        den = y0 - 2 * y1 + y2
        if den:
            return float(melhor + 0.5 * (y0 - y2) / den)
    return float(melhor)


def rastrear(env: np.ndarray, periodo: float, rigidez: float = 100.0) -> np.ndarray:
    """Batidas (em quadros de SALTO) por programação dinâmica."""
    n = len(env)
    loc = env.astype(np.float64)
    pontos = np.full(n, -np.inf)
    de_onde = np.full(n, -1, dtype=np.int64)
    p = periodo
    janela = np.arange(-int(round(2 * p)), -int(round(p / 2)) + 1)
    custo = -rigidez * np.log(-janela / p) ** 2
    for t in range(n):
        ant = t + janela
        ok = ant >= 0
        if not ok.any():
            pontos[t] = loc[t]
            continue
        cand = pontos[ant[ok]] + custo[ok]
        i = int(np.argmax(cand))
        pontos[t] = loc[t] + cand[i]
        de_onde[t] = ant[ok][i]
    # termina na batida forte mais tarde que ainda vale bastante
    fim_ini = max(0, n - int(round(2 * p)))
    t = fim_ini + int(np.argmax(pontos[fim_ini:])) if n else -1
    batidas = []
    while t >= 0:
        batidas.append(t)
        t = de_onde[t]
    return np.array(batidas[::-1], dtype=np.int64)


def analisar(caminho: Path, cancelado=lambda: False) -> dict:
    pronto = em_cache(caminho)
    if pronto:
        return pronto
    x = _som(caminho)
    if cancelado():
        raise InterruptedError
    env = forca_de_ataque(x)
    if len(env) < 50 or float(env.max(initial=0)) <= 0:
        return {"bpm": 0, "batidas": [], "fortes": [], "duracao": round(len(x) / TAXA, 3)}
    periodo = andamento(env)
    if cancelado():
        raise InterruptedError
    q = rastrear(env, periodo)
    # ajuste fino: cada batida no pico de ataque mais perto (±2 quadros)
    finos = []
    for b in q:
        a, z = max(0, b - 2), min(len(env), b + 3)
        finos.append(a + int(np.argmax(env[a:z])))
    # sem ataque nenhum nas pontas (silêncio antes/depois da música): não é batida
    while finos and env[finos[0]] < 0.15:
        finos.pop(0)
    while finos and env[finos[-1]] < 0.15:
        finos.pop()
    # o ataque aparece quando o som novo entra no FIM da janela: o instante real é ~3/4 de janela depois
    atraso = JANELA * 0.75 / TAXA
    tempos = [float(round(b * SALTO / TAXA + atraso, 3)) for b in finos]
    # o "1" do compasso de 4: a fase com mais força
    fases = [sum(env[finos[i]] for i in range(f, len(finos), 4)) for f in range(min(4, len(finos)))]
    fase = int(np.argmax(fases)) if fases else 0
    fortes = tempos[fase::4]
    r = {"bpm": round(60 * TAXA / SALTO / periodo, 1), "batidas": tempos, "fortes": fortes,
         "duracao": round(len(x) / TAXA, 3)}
    try:
        arquivo_cache(caminho).write_text(json.dumps(r), encoding="utf-8")
    except OSError:
        pass
    return r
