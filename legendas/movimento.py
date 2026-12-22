"""Movimento no ateliê de Vídeo (Fase J): keyframes, zoom dinâmico e rotação.

KEYFRAMES (pontos de animação) nas sobreposições: cada ponto guarda, num instante do clipe,
a posição (x, y), o tamanho (escala), a opacidade e o giro (rot, em graus). Entre dois pontos
o valor anda em linha reta, ou "suave" (acelera no começo e freia no fim).
No FFmpeg isso vira uma expressão do tempo, por exemplo:
    if(lt(t,2), 0.3+(0.7-0.3)*((t-0)/2), 0.7)
A prévia da tela faz a mesma conta (video.js → valorEm).

ZOOM DINÂMICO no Vídeo 1 (o "Ken Burns"): o clipe vai do zoom "de" ao zoom "para",
mirando um ponto (x, y) da imagem. Com de = para, é um zoom parado ("punch-in").

ROTAÇÃO: sobreposições giram livres (o canto fica transparente). No Vídeo 1 a imagem
gira e é ampliada o mínimo para não aparecer borda preta.
"""

from __future__ import annotations

import math

CAMPOS = ("x", "y", "escala", "opacidade", "rot")
LIMITES = {"x": (-0.5, 1.5), "y": (-0.5, 1.5), "escala": (0.02, 2.0), "opacidade": (0.0, 1.0), "rot": (-720.0, 720.0)}
# Vídeo 1 (v2.4): o quadro inteiro do clipe anima — posição do centro, tamanho (1 = enche o quadro),
# giro, opacidade (sobre o preto) e o volume do som do clipe
CAMPOS_V1 = ("x", "y", "escala", "opacidade", "rot", "vol")
LIMITES_V1 = {**LIMITES, "escala": (0.05, 3.0), "vol": (0.0, 2.0)}
PADRAO_V1 = {"x": 0.5, "y": 0.5, "escala": 1.0, "opacidade": 1.0, "rot": 0.0, "vol": 1.0}
# curva de cada trecho (vale para o trecho que CHEGA no ponto): linha reta, suave (acelera e freia),
# entrada (começa devagar e acelera) e saída (começa rápido e freia)
CURVAS = ("linear", "suave", "entrada", "saida")


def curva_de(p: dict) -> str:
    c = p.get("curva")
    if c in CURVAS:
        return c
    return "suave" if p.get("suave", True) else "linear"


def _aplicar_curva(u: float, curva: str) -> float:
    if curva == "suave":
        return u * u * (3 - 2 * u)
    if curva == "entrada":
        return u * u
    if curva == "saida":
        return u * (2 - u)
    return u


def _num(v, padrao, lo, hi):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return padrao
    if math.isnan(v):
        return padrao
    return max(lo, min(hi, v))


def normalizar_kf(lista, duracao: float, padrao: dict, campos=CAMPOS, limites=LIMITES) -> list[dict]:
    """Os pontos de animação de uma sobreposição (ou de um clipe do Vídeo 1), conferidos e em ordem de tempo."""
    pontos = []
    for p in lista if isinstance(lista, list) else []:
        if not isinstance(p, dict):
            continue
        curva = curva_de(p)
        ponto = {"t": round(_num(p.get("t"), 0, 0, duracao), 3), "suave": curva != "linear", "curva": curva}
        for c in campos:
            lo, hi = limites[c]
            ponto[c] = _num(p.get(c), padrao.get(c, 0), lo, hi)
        pontos.append(ponto)
    pontos.sort(key=lambda p: p["t"])
    unicos = []
    for p in pontos:                                  # dois pontos no mesmo instante: fica o último
        if unicos and abs(unicos[-1]["t"] - p["t"]) < 0.01:
            unicos[-1] = p
        else:
            unicos.append(p)
    return unicos[:400]


def normalizar_zoom(z) -> dict | None:
    if not isinstance(z, dict):
        return None
    de, para = _num(z.get("de"), 1, 1, 4), _num(z.get("para"), 1, 1, 4)
    if abs(de - 1) < 0.001 and abs(para - 1) < 0.001:
        return None
    return {"de": de, "para": para, "x": _num(z.get("x"), 0.5, 0, 1), "y": _num(z.get("y"), 0.5, 0, 1),
            "suave": bool(z.get("suave", True))}


def valor_em(pontos: list[dict], campo: str, t: float) -> float:
    """O mesmo cálculo da expressão, em Python (para testes e para a capa)."""
    if not pontos:
        return 0.0
    if t <= pontos[0]["t"]:
        return pontos[0][campo]
    for a, b in zip(pontos, pontos[1:]):
        if t < b["t"]:
            u = (t - a["t"]) / max(1e-6, b["t"] - a["t"])
            u = _aplicar_curva(u, curva_de(b))
            return a[campo] + (b[campo] - a[campo]) * u
    return pontos[-1][campo]


def varia(pontos: list[dict], campo: str) -> bool:
    return len(pontos) >= 2 and max(p[campo] for p in pontos) - min(p[campo] for p in pontos) > 1e-4


def expressao(pontos: list[dict], campo: str, var: str = "t", desloc: float = 0.0, k: float = 1.0) -> str:
    """Expressão do FFmpeg para o valor de `campo` × k no tempo `var` (menos `desloc`).

    Os trechos ficam numa "árvore" (divide ao meio, como uma busca binária): o FFmpeg não aceita
    mais que ~90 "if" encaixados, e um objeto rastreado pode ter centenas de pontos.
    """
    T = f"({var}-{desloc:.4f})" if desloc else var
    if len(pontos) < 2:
        return f"{pontos[0][campo] * k:.5f}" if pontos else "0"

    def trecho(a: dict, b: dict) -> str:
        dt = max(0.001, b["t"] - a["t"])
        u = f"clip(({T}-{a['t']:.4f})/{dt:.4f},0,1)"
        curva = curva_de(b)
        if curva == "suave":
            u = f"({u}*{u}*(3-2*{u}))"
        elif curva == "entrada":
            u = f"({u}*{u})"
        elif curva == "saida":
            u = f"({u}*(2-{u}))"
        return f"{a[campo] * k:.5f}+{(b[campo] - a[campo]) * k:.5f}*{u}"

    def arvore(i: int, j: int) -> str:            # trechos i..j-1 (entre os pontos i e j)
        if j - i == 1:
            return trecho(pontos[i], pontos[j])
        m = (i + j) // 2
        return f"if(lt({T},{pontos[m]['t']:.4f}),{arvore(i, m)},{arvore(m, j)})"

    ultimo = pontos[-1]
    return (f"if(lt({T},{pontos[0]['t']:.4f}),{pontos[0][campo] * k:.5f},"
            f"if(gte({T},{ultimo['t']:.4f}),{ultimo[campo] * k:.5f},{arvore(0, len(pontos) - 1)}))")


def simplificar(pontos: list[dict], campos=("x", "y"), tolerancia: float = 0.004, maximo: int = 400) -> list[dict]:
    """Tira os pontos que quase não mudam a trajetória (Ramer–Douglas–Peucker), para o rastreio ficar leve."""
    if len(pontos) <= 2:
        return pontos

    def erro(a, b, p):
        dt = b["t"] - a["t"] or 1e-6
        f = (p["t"] - a["t"]) / dt
        return max(abs(a[c] + (b[c] - a[c]) * f - p[c]) for c in campos)

    manter = {0, len(pontos) - 1}
    pilha = [(0, len(pontos) - 1)]
    while pilha:
        i, j = pilha.pop()
        pior, k = 0.0, None
        for n in range(i + 1, j):
            e = erro(pontos[i], pontos[j], pontos[n])
            if e > pior:
                pior, k = e, n
        if k is not None and pior > tolerancia:
            manter.add(k)
            pilha += [(i, k), (k, j)]
    saida = [pontos[n] for n in sorted(manter)]
    return saida[:maximo]


def cobertura(graus: float, largura: int, altura: int) -> float:
    """Quanto ampliar para uma imagem girada continuar cobrindo o quadro inteiro (sem bordas)."""
    a = math.radians(abs(graus) % 180)
    s, c = abs(math.sin(a)), abs(math.cos(a))
    return max((largura * c + altura * s) / largura, (largura * s + altura * c) / altura)


def _par(n: float) -> int:
    return max(2, int(round(n / 2)) * 2)


def filtros_v1(c: dict, largura: int, altura: int, duracao: float) -> list[str]:
    """Zoom dinâmico e rotação de um clipe do Vídeo 1 (antes de encaixar no formato final).
    A saída continua do tamanho original da fonte."""
    filtros = []
    z = c.get("zoom")
    if z:
        if abs(z["de"] - z["para"]) < 1e-4:
            zexpr = f"{z['de']:.5f}"
        else:
            u = f"clip(t/{max(0.05, duracao):.4f},0,1)"
            if z["suave"]:
                u = f"({u}*{u}*(3-2*{u}))"
            zexpr = f"({z['de']:.5f}+{z['para'] - z['de']:.5f}*{u})"
        filtros.append(f"scale=w='2*trunc(iw*{zexpr}/2)':h='2*trunc(ih*{zexpr}/2)':eval=frame:flags=bicubic")
        filtros.append(f"crop={largura}:{altura}:x='(iw-{largura})*{z['x']:.4f}':y='(ih-{altura})*{z['y']:.4f}'")
    rot = c.get("rot") or 0
    if abs(rot) > 0.01:
        k = cobertura(rot, largura, altura)
        filtros.append(f"scale={_par(largura * k)}:{_par(altura * k)}:flags=bicubic")
        filtros.append(f"rotate=a={math.radians(rot):.6f}:c=black")
        filtros.append(f"crop={largura}:{altura}")
    return filtros


def normalizar_kf_v1(lista, duracao: float) -> list[dict]:
    """Pontos de animação de um clipe do Vídeo 1. Sem pontos (ou um só, com tudo no padrão) = lista vazia."""
    kf = normalizar_kf(lista, duracao, PADRAO_V1, CAMPOS_V1, LIMITES_V1)
    if len(kf) == 1 and all(abs(kf[0][c] - PADRAO_V1[c]) < 1e-4 for c in CAMPOS_V1):
        return []
    return kf


def mexe_imagem_v1(kf: list[dict]) -> bool:
    """Algum ponto muda a imagem (posição, tamanho, giro ou opacidade)? Só volume não precisa de filtro de imagem."""
    return any(varia(kf, c) or abs(kf[0][c] - PADRAO_V1[c]) > 1e-4 for c in ("x", "y", "escala", "opacidade", "rot")) if kf else False


def filtros_kf_v1(kf: list[dict], largura: int, altura: int, fps: float, duracao: float, entrada: str, saida: str) -> list[str]:
    """O quadro do clipe (já no tamanho final largura × altura) anima sobre um fundo preto:
    tamanho e giro (como numa sobreposição) e depois a posição do centro, tudo pelo tempo do clipe."""
    pts = kf if len(kf) >= 2 else [dict(kf[0], t=0.0), dict(kf[0], t=max(0.01, duracao))]   # um ponto = parado
    # tamanho animado: começa no MAIOR e o filtro diminui quadro a quadro; parado: já no tamanho certo
    maior = max(p["escala"] for p in pts) if varia(pts, "escala") else pts[0]["escala"]
    w, h = _par(largura * maior), _par(altura * maior)
    o = {"kf": pts, "escala": pts[0]["escala"], "opacidade": pts[0]["opacidade"], "rot": pts[0]["rot"]}
    anim, _ = filtros_sobre(o, w, h, maior)
    px = expressao(o["kf"], "x", "t", 0, largura) if varia(o["kf"], "x") else f"{kf[0]['x'] * largura:.1f}"
    py = expressao(o["kf"], "y", "t", 0, altura) if varia(o["kf"], "y") else f"{kf[0]['y'] * altura:.1f}"
    return [
        f"[{entrada}]format=rgba,scale={w}:{h}:flags=bicubic,{','.join(anim)}[{saida}_q]",
        f"color=c=black:s={largura}x{altura}:r={fps:g}:d={duracao:.3f},format=rgba[{saida}_f]",
        f"[{saida}_f][{saida}_q]overlay=x='{px}-w/2':y='{py}-h/2':eval=frame:shortest=1,format=yuv420p[{saida}]",
    ]


def expressao_vol_v1(kf: list[dict]) -> str | None:
    """Volume animado do som do clipe (multiplica o volume do clipe). None = não varia."""
    if not kf:
        return None
    if varia(kf, "vol"):
        return expressao(kf, "vol", "t")
    return None if abs(kf[0]["vol"] - 1) < 1e-4 else f"{kf[0]['vol']:.4f}"


def filtros_sobre(o: dict, largura: int, altura: int, maior: float) -> tuple[list[str], str]:
    """Tamanho, giro e opacidade animados de uma sobreposição (depois de chroma/máscara/moldura).
    largura × altura = o tamanho no MAIOR zoom (`maior`). Devolve (filtros, rótulo do tamanho final)."""
    kf = o.get("kf") or []
    filtros = []
    w, h = largura, altura
    if varia(kf, "escala"):
        s = expressao(kf, "escala", "t", 0, 1 / maior)
        filtros.append(f"scale=w='max(2,2*trunc(iw*{s}/2))':h='max(2,2*trunc(ih*{s}/2))':eval=frame")
        filtros.append(f"pad=w={w}:h={h}:x='(ow-iw)/2':y='(oh-ih)/2':color=black@0:eval=frame")
    gira = varia(kf, "rot") or abs((kf[0]["rot"] if kf else o.get("rot", 0)) or 0) > 0.01
    if gira:
        d = _par(math.hypot(w, h) + 2)
        a = expressao(kf, "rot", "t", 0, math.pi / 180) if varia(kf, "rot") else \
            f"{math.radians(kf[0]['rot'] if kf else o.get('rot', 0)):.6f}"
        filtros.append(f"rotate=a='{a}':ow={d}:oh={d}:c=none")
    if varia(kf, "opacidade"):
        op = expressao(kf, "opacidade", "T")
        filtros.append(f"geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*({op})'")
    else:
        op = kf[0]["opacidade"] if kf else o.get("opacidade", 1)
        filtros.append(f"colorchannelmixer=aa={op:.3f}")
    return filtros, ""
