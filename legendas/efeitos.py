"""Efeitos da Fase E do ateliê de Vídeo: tela verde, máscaras, desfoque seletivo,
estabilização e cor avançada.

Tudo aqui devolve PEDAÇOS de filtro do FFmpeg; quem junta é edicao.montar_comando().
A tela (interface/video.js) usa as mesmas contas para a prévia:
    curva_de_cor()  ↔  curvaDeCor()    (níveis + curva viram uma tabela só)
"""

from __future__ import annotations

import functools
import math
import re
import subprocess

from . import ffmpeg_utils

_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
CORES_HSL = ("r", "y", "g", "c", "b", "m")         # vermelho, amarelo, verde, ciano, azul, magenta


def _num(v, padrao, minimo, maximo):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return padrao
    return max(minimo, min(maximo, v))


def _cor(v, padrao):
    return v if isinstance(v, str) and _HEX.match(v) else padrao


# ============================================================ tela verde
def normalizar_chroma(c: dict | None) -> dict | None:
    if not isinstance(c, dict) or not c.get("ligado"):
        return None
    return {"cor": _cor(c.get("cor"), "#00FF00"), "semelhanca": _num(c.get("semelhanca"), 0.25, 0.01, 0.6),
            "suavidade": _num(c.get("suavidade"), 0.08, 0, 0.4), "despill": bool(c.get("despill", True))}


def filtro_chroma(c: dict) -> str:
    """chromakey: a cor escolhida vira transparência. despill: tira o reflexo verde/azul da pele e do cabelo."""
    h = c["cor"].lstrip("#")
    partes = [f"chromakey=color=0x{h}:similarity={c['semelhanca']:.3f}:blend={c['suavidade']:.3f}"]
    if c["despill"]:
        r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
        partes.append(f"despill=type={'blue' if b > g else 'green'}")
    return ",".join(partes)


# ================================================================ máscaras
def normalizar_mascara(m: dict | None) -> dict | None:
    if not isinstance(m, dict) or m.get("forma") not in ("elipse", "arredondado"):
        return None
    return {"forma": m["forma"], "raio": _num(m.get("raio"), 0.15, 0, 0.5), "suave": _num(m.get("suave"), 0, 0, 0.3)}


def expressao_forma(forma: str, raio: float = 0.0) -> str:
    """Expressão do geq: 255 dentro da forma, 0 fora. raio = fração do lado menor (cantos arredondados)."""
    if forma == "elipse":
        return "255*lte(pow((X-W/2)/(W/2),2)+pow((Y-H/2)/(H/2),2),1)"
    r = f"({raio:.4f}*min(W,H))"
    return f"255*lte(hypot(max(abs(X-W/2)-(W/2-{r}),0),max(abs(Y-H/2)-(H/2-{r}),0)),{r}+0.5)"


def fonte_mascara(largura: int, altura: int, forma: str, raio: float, suave: float, fps: float,
                  duracao: float, rotulo: str) -> str:
    """Gera a máscara UMA vez (geq é lento) e repete o mesmo quadro pela duração toda."""
    n = max(1, math.ceil(duracao * fps)) + 2
    borrao = f",gblur=sigma={max(0.5, suave * min(largura, altura) / 2.5):.2f}" if suave else ""
    return (f"color=c=black:s={largura}x{altura}:r={fps:g}:d={1 / fps:.5f},format=gray,"
            f"geq=lum='{expressao_forma(forma, raio)}'{borrao},loop=loop={n}:size=1,"
            f"setpts=N/{fps:g}/TB[{rotulo}]")


# ======================================================= desfoque seletivo
def normalizar_fx(f: dict, total: float) -> dict | None:
    if not isinstance(f, dict):
        return None
    inicio = _num(f.get("inicio"), 0, 0, max(0.0, total - 0.05))
    dur = _num(f.get("dur"), 3, 0.1, max(0.1, total - inicio))
    from . import movimento                         # (aqui dentro: evita import circular)
    kf = movimento.normalizar_kf(f.get("kf"), dur, {"x": 0.5, "y": 0.5, "escala": 1, "opacidade": 1, "rot": 0})
    return {"inicio": inicio, "dur": dur, "kf": kf,     # kf: a região segue um rosto/objeto (Fase L)
            "x": _num(f.get("x"), 0.5, 0, 1), "y": _num(f.get("y"), 0.5, 0, 1),
            "w": _num(f.get("w"), 0.25, 0.02, 1), "h": _num(f.get("h"), 0.25, 0.02, 1),
            "forma": "elipse" if f.get("forma") == "elipse" else "retangulo",
            "tipo": "pixel" if f.get("tipo") == "pixel" else "desfoque",
            "forca": _num(f.get("forca"), 0.5, 0.05, 1)}


def _par(n: float) -> int:
    return max(2, int(round(n / 2)) * 2)


def filtros_fx(lista: list[dict], entrada: str, ol: int, oa: int, fps: float, total: float,
               partes: list[str]) -> str:
    """Cada região: recorta o pedaço, desfoca (ou pixela) e cola por cima, só no tempo dela."""
    atual = entrada
    for i, f in enumerate(lista):
        w, h = min(_par(f["w"] * ol), ol - ol % 2), min(_par(f["h"] * oa), oa - oa % 2)
        x = int(max(0, min(ol - w, round(f["x"] * ol - w / 2))))
        y = int(max(0, min(oa - h, round(f["y"] * oa - h / 2))))
        if f["tipo"] == "pixel":
            bloco = max(4, round(min(w, h) * (0.03 + 0.17 * f["forca"])))      # tamanho do "quadradinho"
            efeito = f"scale={max(2, w // bloco)}:{max(2, h // bloco)}:flags=area,scale={w}:{h}:flags=neighbor"
        else:
            efeito = f"gblur=sigma={4 + 46 * f['forca']:.1f}"
        partes.append(f"[{atual}]split=2[fxa{i}][fxb{i}]")
        kf = f.get("kf") or []
        if len(kf) >= 2:                                # a região anda: posição em função do tempo
            from . import movimento
            ex = movimento.expressao(kf, "x", "t", f["inicio"], ol)
            ey = movimento.expressao(kf, "y", "t", f["inicio"], oa)
            x = f"'clip({ex}-{w / 2:.1f},0,{ol - w})'"
            y = f"'clip({ey}-{h / 2:.1f},0,{oa - h})'"
        cadeia = f"[fxb{i}]crop={w}:{h}:{x}:{y},{efeito}"
        if f["forma"] == "elipse":
            partes.append(cadeia + f",format=rgba[fxc{i}]")
            partes.append(fonte_mascara(w, h, "elipse", 0, 0.04, fps, total, f"fxm{i}"))
            partes.append(f"[fxc{i}][fxm{i}]alphamerge[fxr{i}]")
        else:
            partes.append(cadeia + f"[fxr{i}]")
        partes.append(f"[fxa{i}][fxr{i}]overlay=x={x}:y={y}:eof_action=pass:"
                      f"enable='between(t,{f['inicio']:.3f},{f['inicio'] + f['dur']:.3f})'[fxo{i}]")
        atual = f"fxo{i}"
    return atual


# ================================================================ estabilizar
@functools.lru_cache(maxsize=1)
def tem_vidstab() -> bool:
    """O FFmpeg deste computador tem o estabilizador de 2 passadas (vidstab)?"""
    try:
        r = subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True,
                           encoding="utf-8", errors="replace", creationflags=ffmpeg_utils._SEM_JANELA, timeout=20)
        return "vidstabdetect" in r.stdout
    except Exception:                                      # noqa: BLE001
        return False


def suavidade_estab(forca: int) -> int:
    return {1: 10, 2: 20, 3: 40}.get(int(forca), 20)       # quantos quadros ele "olha" para suavizar


# ================================================================ cor avançada
def normalizar_cor_avancada(cor: dict) -> dict:
    niveis = cor.get("niveis") or {}
    curva = cor.get("curva") or [0.25, 0.5, 0.75]
    if not (isinstance(curva, list) and len(curva) == 3):
        curva = [0.25, 0.5, 0.75]
    hsl = cor.get("hsl") or {}
    return {
        "niveis": {"preto": _num(niveis.get("preto"), 0, 0, 0.4), "branco": _num(niveis.get("branco"), 1, 0.6, 1),
                   "gama": _num(niveis.get("gama"), 1, 0.3, 3)},
        "curva": [_num(v, d, 0, 1) for v, d in zip(curva, (0.25, 0.5, 0.75))],
        "matiz": _num(cor.get("matiz"), 0, -180, 180),
        "hsl": {k: {"h": _num((hsl.get(k) or {}).get("h"), 0, -60, 60),
                    "s": _num((hsl.get(k) or {}).get("s"), 0, -1, 1)} for k in CORES_HSL},
    }


def curva_de_cor(x: float, niveis: dict, curva: list[float]) -> float:
    """Níveis (preto, branco, gama) e depois a curva de 5 pontos (0, ¼, ½, ¾, 1). Igual a curvaDeCor() da tela."""
    p, b, g = niveis["preto"], niveis["branco"], niveis["gama"]
    v = 0.0 if b - p < 1e-6 else max(0.0, min(1.0, (x - p) / (b - p)))
    v = v ** (1 / g)
    pts = [(0, 0), (0.25, curva[0]), (0.5, curva[1]), (0.75, curva[2]), (1, 1)]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        if v <= x1:
            return y0 + (y1 - y0) * (v - x0) / (x1 - x0)
    return 1.0


def filtros_cor_avancada(av: dict) -> list[str]:
    filtros = []
    neutro = (av["niveis"] == {"preto": 0, "branco": 1, "gama": 1} and av["curva"] == [0.25, 0.5, 0.75])
    if not neutro:
        pontos = " ".join(f"{x:.4f}/{curva_de_cor(x, av['niveis'], av['curva']):.4f}"
                          for x in [i / 16 for i in range(17)])
        filtros.append(f"curves=master='{pontos}'")
    if av["matiz"]:
        filtros.append(f"hue=h={av['matiz']:.1f}")
    for k, v in av["hsl"].items():
        if v["h"] or v["s"]:
            filtros.append(f"huesaturation=colors={k}:hue={v['h']:.1f}:saturation={v['s']:.3f}:strength=1")
    return filtros
