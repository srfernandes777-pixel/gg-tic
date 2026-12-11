"""Textos e títulos do ateliê de Vídeo → arquivo .ass (desenhado pelo FFmpeg com libass).

Cada texto da faixa "Texto" vira até três falas no .ass:
    entrada (com a animação) → meio (parado) → saída (com a animação)
Assim cada pedaço tem a sua própria animação (\\move só vale uma vez por fala).

As medidas vêm em FRAÇÕES, para valerem em qualquer tamanho de vídeo:
    tamanho  = altura da linha / altura do vídeo      (0,08 = 8% da altura)
    contorno = espessura / tamanho da letra           (0,06)
    sombra   = distância / tamanho da letra           (0,05)
    x, y     = ponto de ancoragem (0–1)

A prévia na tela (interface/video.js → desenharTextos) usa as mesmas contas.
"""

from __future__ import annotations

import re
import shutil
from pathlib import Path

from . import estilos

FONTES = {e.id: e for e in estilos.ESTILOS}          # as 4 fontes dos estilos de legenda
ANIMACOES = {"nenhuma", "suave", "subir", "descer", "esquerda", "direita", "zoom", "desfoque", "maquina"}
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def _num(v, padrao, minimo, maximo):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return padrao
    return max(minimo, min(maximo, v))


def _cor(v, padrao):
    return v if isinstance(v, str) and _HEX.match(v) else padrao


def normalizar(t: dict, total: float) -> dict | None:
    """Confere um texto vindo da tela (tudo com limites)."""
    if not isinstance(t, dict):
        return None
    texto = str(t.get("texto") or "").replace("\r", "")[:600].strip("\n")
    if not texto.strip():
        return None
    inicio = _num(t.get("inicio"), 0, 0, max(0.0, total - 0.05))
    dur = _num(t.get("dur"), 3, 0.1, max(0.1, total - inicio))
    contorno = t.get("contorno") or {}
    sombra = t.get("sombra") or {}
    caixa = t.get("caixa") or {}

    def anim(a):
        a = a or {}
        return {"tipo": a.get("tipo") if a.get("tipo") in ANIMACOES else "nenhuma",
                "dur": _num(a.get("dur"), 0.5, 0, 3)}
    entrada, saida = anim(t.get("entrada")), anim(t.get("saida"))
    if saida["tipo"] == "maquina":
        saida["tipo"] = "suave"                       # máquina de escrever só existe na entrada
    # entrada + saída não passam da duração
    soma = entrada["dur"] + saida["dur"]
    if soma > dur:
        k = dur / soma
        entrada["dur"] *= k
        saida["dur"] *= k
    return {
        "texto": texto, "inicio": inicio, "dur": dur,
        "fonte": t.get("fonte") if t.get("fonte") in FONTES else "classico",
        "tamanho": _num(t.get("tamanho"), 0.08, 0.01, 0.6),
        "x": _num(t.get("x"), 0.5, -0.2, 1.2), "y": _num(t.get("y"), 0.5, -0.2, 1.2),
        "alinhamento": t.get("alinhamento") if t.get("alinhamento") in ("esquerda", "centro", "direita") else "centro",
        "cor": _cor(t.get("cor"), "#FFFFFF"),
        "contorno": {"cor": _cor(contorno.get("cor"), "#000000"), "largura": _num(contorno.get("largura"), 0.05, 0, 0.3)},
        "sombra": {"cor": _cor(sombra.get("cor"), "#000000"), "dist": _num(sombra.get("dist"), 0.04, 0, 0.3),
                   "opac": _num(sombra.get("opac"), 0.5, 0, 1)},
        "caixa": {"ligada": bool(caixa.get("ligada")), "cor": _cor(caixa.get("cor"), "#14110F"),
                  "opac": _num(caixa.get("opac"), 0.75, 0, 1)},
        "entrada": entrada, "saida": saida,
    }


# ------------------------------------------------------------- .ass
def _bgr(hex_rgb: str) -> str:
    h = hex_rgb.lstrip("#")
    return f"&H{h[4:6]}{h[2:4]}{h[0:2]}&".upper()


def _alfa(opacidade: float) -> str:
    return f"&H{round((1 - opacidade) * 255):02X}&"


def _tempo(s: float) -> str:
    return estilos._tempo_ass(s)


def _escapar(texto: str) -> str:
    return texto.replace("\\", "/").replace("{", "(").replace("}", ")")


def gerar_ass(textos: list[dict], largura: int, altura: int) -> str:
    cab = [
        "[Script Info]", "ScriptType: v4.00+", f"PlayResX: {largura}", f"PlayResY: {altura}",
        "WrapStyle: 2", "ScaledBorderAndShadow: yes", "YCbCr Matrix: TV.709", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
        "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, "
        "MarginR, MarginV, Encoding",
    ]
    for e in estilos.ESTILOS:          # um estilo por fonte, com contorno (1) e com caixa (3)
        for sufixo, borda in (("", 1), (" caixa", 3)):
            cab.append(f"Style: {e.id}{sufixo},{e.fonte},60,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,"
                       f"0,0,0,0,100,100,0,0,{borda},2,2,5,0,0,0,1")
    cab += ["", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]

    linhas = []
    for camada, t in enumerate(textos):
        linhas += _dialogos(t, largura, altura, camada)
    return "\n".join(cab + linhas) + "\n"


def _dialogos(t: dict, W: int, H: int, camada: int) -> list[str]:
    fs = t["tamanho"] * H
    an = {"esquerda": 4, "centro": 5, "direita": 6}[t["alinhamento"]]
    x, y = t["x"] * W, t["y"] * H
    estilo = t["fonte"] + (" caixa" if t["caixa"]["ligada"] else "")
    base = [f"\\an{an}", f"\\fs{fs:.1f}", f"\\1c{_bgr(t['cor'])}"]
    if t["caixa"]["ligada"]:
        base += [f"\\3c{_bgr(t['caixa']['cor'])}", f"\\3a{_alfa(t['caixa']['opac'])}", f"\\bord{fs * 0.22:.1f}",
                 "\\shad0"]
    else:
        base += [f"\\3c{_bgr(t['contorno']['cor'])}", f"\\bord{t['contorno']['largura'] * fs:.1f}",
                 f"\\4c{_bgr(t['sombra']['cor'])}", f"\\4a{_alfa(t['sombra']['opac'])}",
                 f"\\shad{t['sombra']['dist'] * fs:.1f}"]
    texto = _escapar(t["texto"])
    ini, fim = t["inicio"], t["inicio"] + t["dur"]
    din, dout = t["entrada"]["dur"], t["saida"]["dur"]
    ent = t["entrada"]["tipo"] if din > 0.01 else "nenhuma"
    sai = t["saida"]["tipo"] if dout > 0.01 else "nenhuma"
    saida = []

    def fala(a: float, b: float, tags: list[str], corpo: str) -> None:
        if b - a >= 0.01:
            linhas_ass = corpo.replace("\n", "\\N")
            saida.append(f"Dialogue: {camada},{_tempo(a)},{_tempo(b)},{estilo},,0,0,0,,"
                         f"{{{''.join(base + tags)}}}{linhas_ass}")

    def animacao(tipo: str, d: float, entrando: bool) -> tuple[list[str], str]:
        ms = round(d * 1000)
        pos = f"\\pos({x:.1f},{y:.1f})"
        if tipo == "nenhuma":
            return [pos], texto
        fade = f"\\fad({ms},0)" if entrando else f"\\fad(0,{ms})"
        if tipo == "suave":
            return [pos, fade], texto
        if tipo in ("subir", "descer", "esquerda", "direita"):
            dx = {"esquerda": -0.08 * W, "direita": 0.08 * W}.get(tipo, 0.0)
            dy = {"subir": 0.06 * H, "descer": -0.06 * H}.get(tipo, 0.0)
            # entrando: vem de (x+dx) até x; saindo: vai de x até (x−dx) (continua o movimento)
            if entrando:
                return [f"\\move({x + dx:.1f},{y + dy:.1f},{x:.1f},{y:.1f},0,{ms})", fade], texto
            return [f"\\move({x:.1f},{y:.1f},{x - dx:.1f},{y - dy:.1f},0,{ms})", fade], texto
        if tipo == "zoom":
            if entrando:
                return [pos, fade, "\\fscx70\\fscy70", f"\\t(0,{ms},0.6,\\fscx100\\fscy100)"], texto
            return [pos, fade, f"\\t(0,{ms},1.6,\\fscx130\\fscy130)"], texto
        if tipo == "desfoque":
            if entrando:
                return [pos, fade, "\\blur18", f"\\t(0,{ms},\\blur0)"], texto
            return [pos, fade, f"\\t(0,{ms},\\blur18)"], texto
        if tipo == "maquina":
            # cada letra aparece no seu momento (transparente → visível)
            letras = [ch for ch in texto if ch != "\n"]
            passo = ms / max(1, len(letras))
            corpo, k = [], 0
            for ch in texto:
                if ch == "\n":
                    corpo.append("\n")
                    continue
                t0 = round(k * passo)
                corpo.append(f"{{\\alpha&HFF&\\t({t0},{t0 + 1},\\alpha&H00&)}}{ch}")
                k += 1
            return [pos], "".join(corpo)
        return [pos], texto

    meio_a, meio_b = ini + (din if ent != "nenhuma" else 0), fim - (dout if sai != "nenhuma" else 0)
    if ent != "nenhuma":
        tags, corpo = animacao(ent, din, True)
        fala(ini, meio_a, tags, corpo)
    fala(meio_a, meio_b, [f"\\pos({x:.1f},{y:.1f})"], texto)
    if sai != "nenhuma":
        tags, corpo = animacao(sai, dout, False)
        fala(meio_b, fim, tags, corpo)
    return saida


def preparar_fontes(destino: Path) -> None:
    """Junta as fontes dos 4 estilos numa pasta só (para o fontsdir do FFmpeg)."""
    shutil.rmtree(destino, ignore_errors=True)
    destino.mkdir(parents=True)
    for e in estilos.ESTILOS:
        for ttf in e.pasta_fonte.glob("*.ttf"):
            shutil.copy2(ttf, destino / f"{e.id}_{ttf.name}")
