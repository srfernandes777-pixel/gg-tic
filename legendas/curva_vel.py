"""Curva de velocidade (v2.4.1): a velocidade muda DENTRO do clipe, como no CapCut.

A curva é uma lista de pontos {"s": segundo DA FONTE, "v": velocidade}. Guardar o ponto no tempo da
fonte (e não do clipe) faz a curva ficar presa ao momento da imagem: aparar ou dividir o clipe não
mexe nela. Entre dois pontos a velocidade muda de forma suave (cosseno); antes do primeiro e depois do
último ela fica igual ao ponto da ponta.

As mesmas contas existem em interface/video.js (prévia) — as duas precisam dar o mesmo resultado.
"""
from __future__ import annotations

import math

MINIMA, MAXIMA = 0.1, 10.0
PASSOS = 400            # passos da integral (duração e mapa tempo do clipe → tempo da fonte)
SEGMENTOS = 32          # no FFmpeg a curva vira 32 trechos de velocidade constante


def normalizar(curva, ini: float, fim: float) -> list[dict] | None:
    """Pontos válidos e em ordem; None quando não há curva de verdade (menos de 2 pontos)."""
    if not isinstance(curva, list) or fim - ini <= 0:
        return None
    pts = []
    for p in curva:
        try:
            s, v = float(p["s"]), float(p["v"])
        except (TypeError, KeyError, ValueError):
            continue
        if math.isfinite(s) and math.isfinite(v):
            pts.append({"s": round(s, 4), "v": round(min(MAXIMA, max(MINIMA, v)), 4)})
    pts.sort(key=lambda p: p["s"])
    unicos = []
    for p in pts:
        if unicos and abs(p["s"] - unicos[-1]["s"]) < 1e-4:
            unicos[-1] = p
        else:
            unicos.append(p)
    return unicos if len(unicos) >= 2 else None


def velocidade_em(pts: list[dict], s: float) -> float:
    if s <= pts[0]["s"]:
        return pts[0]["v"]
    for a, b in zip(pts, pts[1:]):
        if s <= b["s"]:
            u = (s - a["s"]) / max(1e-9, b["s"] - a["s"])
            u = (1 - math.cos(math.pi * u)) / 2            # suave nas duas pontas
            return a["v"] + (b["v"] - a["v"]) * u
    return pts[-1]["v"]


def tabela(pts: list[dict], ini: float, fim: float, passos: int = PASSOS) -> tuple[list[float], list[float]]:
    """S[j] = tempo da fonte, O[j] = tempo no clipe (saída). O[-1] é a duração."""
    ds = (fim - ini) / passos
    S, O = [ini], [0.0]
    for j in range(passos):
        meio = ini + (j + 0.5) * ds
        S.append(ini + (j + 1) * ds)
        O.append(O[-1] + ds / velocidade_em(pts, meio))
    return S, O


def duracao(pts: list[dict], ini: float, fim: float) -> float:
    return tabela(pts, ini, fim)[1][-1]


def _interp(xs: list[float], ys: list[float], x: float) -> float:
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    lo, hi = 0, len(xs) - 1
    while hi - lo > 1:
        m = (lo + hi) // 2
        if xs[m] <= x:
            lo = m
        else:
            hi = m
    u = (x - xs[lo]) / max(1e-12, xs[hi] - xs[lo])
    return ys[lo] + (ys[hi] - ys[lo]) * u


def fonte_em(pts: list[dict], ini: float, fim: float, u: float) -> float:
    """Tempo da fonte no instante u (segundos desde o começo do clipe)."""
    S, O = tabela(pts, ini, fim)
    return _interp(O, S, u)


def segmentos(pts: list[dict], ini: float, fim: float, n: int = SEGMENTOS) -> list[tuple[float, float, float, float]]:
    """[(s0, s1, o0, o1)]: trechos de velocidade constante que somam exatamente a mesma duração."""
    S, O = tabela(pts, ini, fim)
    passo = (fim - ini) / n
    bordas = [ini + i * passo for i in range(n)] + [fim]
    saidas = [_interp(S, O, b) for b in bordas]
    return [(bordas[i], bordas[i + 1], saidas[i], saidas[i + 1]) for i in range(n)]


def setpts(segs: list[tuple[float, float, float, float]], ini: float) -> str:
    """Expressão do setpts: tempo de saída em função do tempo T da fonte (o clipe já começa em 0)."""
    expr = ""
    for s0, s1, o0, o1 in reversed(segs):
        r = (o1 - o0) / max(1e-9, s1 - s0)
        trecho = f"{o0:.5f}+(T-{s0 - ini:.5f})*{r:.6f}"
        expr = trecho if not expr else f"if(lt(T\\,{s1 - ini:.5f})\\,{trecho}\\,{expr})"
    return expr
