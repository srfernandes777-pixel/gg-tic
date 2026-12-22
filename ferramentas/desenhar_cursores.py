"""Uso: python ferramentas/desenhar_cursores.py interface/cursores/atelie  (precisa de: pip install cairocffi)

Família de cursores "Ateliê" do GG-TIC: seta de tinta escura com filete dourado e um ponto de tinta verde.
Gera 1x (32 px) e 2x (64 px) em PNG. Os pontos quentes ficam no CSS."""
import math
import sys
from pathlib import Path

import cairocffi as cairo

SAIDA = Path(sys.argv[1])
SAIDA.mkdir(parents=True, exist_ok=True)

OURO_CLARO = (0.953, 0.871, 0.659)
OURO = (0.839, 0.710, 0.467)
OURO_ESCURO = (0.612, 0.478, 0.263)
TINTA = (0.090, 0.071, 0.055)
VERDE = (0.169, 0.647, 0.604)


def ouro(ctx, x0, y0, x1, y1):
    g = cairo.LinearGradient(x0, y0, x1, y1)
    g.add_color_stop_rgb(0, *OURO_CLARO)
    g.add_color_stop_rgb(0.55, *OURO)
    g.add_color_stop_rgb(1, *OURO_ESCURO)
    return g


def halo(ctx, caminho, largura):
    """sombra macia por baixo (lê bem em fundo claro e escuro)"""
    for w, a in ((largura + 3.2, 0.10), (largura + 2.0, 0.22)):
        ctx.save(); caminho(); ctx.set_line_width(w); ctx.set_line_join(cairo.LINE_JOIN_ROUND)
        ctx.set_source_rgba(0, 0, 0, a); ctx.stroke(); ctx.restore()


def seta_caminho(ctx):
    # seta esguia, ponta em (1,1)
    pts = [(1, 1), (1, 20.5), (5.6, 16.2), (8.9, 23.6), (12.0, 22.3), (8.8, 15.1), (15.2, 15.0)]
    ctx.move_to(*pts[0])
    for p in pts[1:]:
        ctx.line_to(*p)
    ctx.close_path()


def seta(ctx, clique=False):
    c = lambda: seta_caminho(ctx)                       # noqa: E731
    ctx.save(); ctx.translate(1.2, 1.2)
    halo(ctx, c, 1.4)
    c()
    if clique:
        ctx.set_source(ouro(ctx, 0, 0, 14, 22)); ctx.fill_preserve()
        ctx.set_source_rgb(*TINTA); ctx.set_line_width(1.25); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke()
        # brilho fino na borda de cima
        ctx.move_to(2.4, 3.6); ctx.line_to(2.4, 16.5); ctx.set_source_rgba(1, 1, 1, 0.55); ctx.set_line_width(0.8); ctx.stroke()
    else:
        g = cairo.LinearGradient(0, 0, 10, 22)
        g.add_color_stop_rgb(0, 0.16, 0.13, 0.10); g.add_color_stop_rgb(1, *TINTA)
        ctx.set_source(g); ctx.fill_preserve()
        ctx.set_source(ouro(ctx, 0, 0, 15, 23)); ctx.set_line_width(1.3); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke()
    # o ponto de tinta (a marca da pena da logo)
    ctx.arc(15.4, 21.2, 1.9, 0, 2 * math.pi)
    ctx.set_source_rgb(*(TINTA if clique else VERDE)); ctx.fill_preserve()
    ctx.set_source_rgba(0, 0, 0, 0.5); ctx.set_line_width(0.6); ctx.stroke()
    if clique:
        ctx.arc(15.4, 21.2, 0.8, 0, 2 * math.pi); ctx.set_source_rgb(*VERDE); ctx.fill()
    ctx.restore()


def seta_dupla(ctx, angulo, comprimento=21.0, barra=False):
    """↔ dourada girada (0 = leste-oeste). Centro em (16,16)."""
    meio = comprimento / 2
    def caminho():
        ctx.save(); ctx.translate(16, 16); ctx.rotate(angulo)
        a, h, w = meio, 5.2, 1.7      # ponta, largura da ponta, meia-espessura da haste
        ctx.move_to(-a, 0); ctx.line_to(-a + h, -h); ctx.line_to(-a + h, -w); ctx.line_to(a - h, -w)
        ctx.line_to(a - h, -h); ctx.line_to(a, 0); ctx.line_to(a - h, h); ctx.line_to(a - h, w)
        ctx.line_to(-a + h, w); ctx.line_to(-a + h, h); ctx.close_path()
        ctx.restore()
    halo(ctx, caminho, 1.3)
    caminho(); ctx.set_source(ouro(ctx, 4, 4, 28, 28)); ctx.fill_preserve()
    ctx.set_source_rgb(*TINTA); ctx.set_line_width(1.15); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke()
    if barra:     # divisória (linha entre faixas)
        ctx.save(); ctx.translate(16, 16); ctx.rotate(angulo + math.pi / 2)
        ctx.rectangle(-8, -1.1, 16, 2.2); ctx.restore()
        ctx.set_source_rgb(*TINTA); ctx.fill()
    ctx.arc(16, 16, 1.2, 0, 2 * math.pi); ctx.set_source_rgb(*VERDE); ctx.fill()


def mover(ctx):
    for ang in (0, math.pi / 2):
        seta_dupla(ctx, ang, 23)
    ctx.arc(16, 16, 2.2, 0, 2 * math.pi); ctx.set_source_rgb(*TINTA); ctx.fill()
    ctx.arc(16, 16, 1.3, 0, 2 * math.pi); ctx.set_source_rgb(*VERDE); ctx.fill()


def texto(ctx):
    def caminho():
        ctx.move_to(11.5, 6); ctx.curve_to(14, 6, 15.3, 7, 16, 8.5); ctx.curve_to(16.7, 7, 18, 6, 20.5, 6)
        ctx.move_to(16, 8.5); ctx.line_to(16, 23.5)
        ctx.move_to(11.5, 26); ctx.curve_to(14, 26, 15.3, 25, 16, 23.5); ctx.curve_to(16.7, 25, 18, 26, 20.5, 26)
        ctx.move_to(13.4, 16); ctx.line_to(18.6, 16)
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    caminho(); ctx.set_source_rgba(0, 0, 0, 0.55); ctx.set_line_width(4.2); ctx.stroke()
    caminho(); ctx.set_source_rgb(*TINTA); ctx.set_line_width(3.0); ctx.stroke()
    caminho(); ctx.set_source(ouro(ctx, 10, 5, 22, 27)); ctx.set_line_width(1.6); ctx.stroke()


def mira(ctx):
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    def caminho():
        ctx.new_sub_path(); ctx.arc(16, 16, 7, 0, 2 * math.pi)
        for a, b in (((16, 2), (16, 9)), ((16, 23), (16, 30)), ((2, 16), (9, 16)), ((23, 16), (30, 16))):
            ctx.move_to(*a); ctx.line_to(*b)
    caminho(); ctx.set_source_rgb(*TINTA); ctx.set_line_width(3.2); ctx.stroke()
    caminho(); ctx.set_source(ouro(ctx, 2, 2, 30, 30)); ctx.set_line_width(1.5); ctx.stroke()
    ctx.arc(16, 16, 1.4, 0, 2 * math.pi); ctx.set_source_rgb(*VERDE); ctx.fill()


def mao(ctx, fechada=False):
    """mão de luva dourada simples (pegar / arrastar)"""
    def caminho():
        if fechada:
            ctx.move_to(8.5, 15); ctx.curve_to(8.5, 11.5, 12, 11, 12.5, 13)
            ctx.curve_to(13, 10.5, 16.5, 10.5, 16.8, 12.8); ctx.curve_to(17.3, 10.6, 20.8, 10.8, 21, 13.2)
            ctx.curve_to(21.6, 11.6, 24.6, 12.2, 24.4, 14.6)
        else:
            ctx.move_to(8.6, 17.5); ctx.line_to(8.6, 10.2); ctx.curve_to(8.6, 8.2, 11.6, 8.2, 11.6, 10.2); ctx.line_to(11.6, 14)
            ctx.line_to(11.6, 6.2); ctx.curve_to(11.6, 4.2, 14.6, 4.2, 14.6, 6.2); ctx.line_to(14.6, 13.6)
            ctx.line_to(14.6, 5.4); ctx.curve_to(14.6, 3.4, 17.6, 3.4, 17.6, 5.4); ctx.line_to(17.6, 13.8)
            ctx.line_to(17.6, 7.4); ctx.curve_to(17.6, 5.4, 20.6, 5.4, 20.6, 7.4); ctx.line_to(20.6, 15)
            ctx.curve_to(21.4, 13, 24.6, 12.8, 24.2, 15.4)
        ctx.curve_to(23.4, 19.5, 22, 22.5, 20.5, 24.8); ctx.line_to(20.5, 27.5); ctx.line_to(11.4, 27.5); ctx.line_to(11.4, 25)
        ctx.curve_to(9.8, 23.4, 8.6, 21, 8.6, 17.5) if not fechada else ctx.curve_to(9.6, 22.8, 8.5, 19.5, 8.5, 15)
        ctx.close_path()
    halo(ctx, caminho, 1.3)
    caminho(); ctx.set_source(ouro(ctx, 8, 4, 24, 28)); ctx.fill_preserve()
    ctx.set_source_rgb(*TINTA); ctx.set_line_width(1.2); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke()
    ctx.rectangle(11.4, 25.4, 9.1, 2.1); ctx.set_source_rgb(*VERDE); ctx.fill()


CURSORES = {
    "seta": lambda c: seta(c), "seta-clique": lambda c: seta(c, True), "texto": texto, "mira": mira, "mover": mover,
    "leste-oeste": lambda c: seta_dupla(c, 0), "norte-sul": lambda c: seta_dupla(c, math.pi / 2),
    "diagonal-1": lambda c: seta_dupla(c, math.pi / 4), "diagonal-2": lambda c: seta_dupla(c, -math.pi / 4),
    "linha": lambda c: seta_dupla(c, math.pi / 2, 21, barra=True), "coluna": lambda c: seta_dupla(c, 0, 21, barra=True),
    "mao": lambda c: mao(c), "mao-fechada": lambda c: mao(c, True),
}
for nome, fn in CURSORES.items():
    for k, suf in ((1, ""), (2, "@2x")):
        s = cairo.ImageSurface(cairo.FORMAT_ARGB32, 32 * k, 32 * k)
        ctx = cairo.Context(s); ctx.scale(k, k); ctx.set_antialias(cairo.ANTIALIAS_BEST)
        fn(ctx)
        s.write_to_png(str(SAIDA / f"{nome}{suf}.png"))
print("ok", len(CURSORES))


# ---------------- a pena da logo (cursor principal): pluma dourada + bico de caneta-tinteiro com tinta verde
def pena(ctx, clique=False):
    ctx.save()
    ctx.translate(2.2, 29.8)                    # a ponta do bico = o ponto quente (2,30)
    ctx.rotate(-math.radians(47))
    # pluma: lado de cima mais largo, com cortes (como as barbas da pena da logo)
    def pluma():
        L0, L1 = 11.6, 36.4
        cima, baixo = [], []
        n = 26
        for i in range(n + 1):
            u = i / n
            x = L0 + (L1 - L0) * u
            curva = 3.2 * u * u                             # a pluma curva para cima no fim, como na logo
            w1 = 4.4 * (math.sin(math.pi * min(1, u * 1.05)) ** 0.6)
            w2 = 2.5 * (math.sin(math.pi * u) ** 0.7)
            if i in (9, 17): w1 *= 0.8
            if i == 13: w2 *= 0.7
            cima.append((x + w1 * 0.55, -curva - w1))
            baixo.append((x + w2 * 0.45, -curva + w2))
        ctx.move_to(L0, 0)
        for p in cima: ctx.line_to(*p)
        for p in reversed(baixo): ctx.line_to(*p)
        ctx.close_path()
    def bico():
        ctx.move_to(0, 0); ctx.curve_to(3.5, -1.2, 6.5, -2.9, 9.0, -3.0); ctx.curve_to(10.8, -3.0, 11.8, -2.0, 11.8, -1.3)
        ctx.line_to(11.8, 1.3); ctx.curve_to(11.8, 2.0, 10.8, 3.0, 9.0, 3.0); ctx.curve_to(6.5, 2.9, 3.5, 1.2, 0, 0); ctx.close_path()
    def tudo():
        pluma(); bico()
    halo(ctx, tudo, 1.3)
    pluma(); ctx.set_source(ouro(ctx, 12, -8, 40, 3)); ctx.fill_preserve()
    ctx.set_source_rgb(*TINTA); ctx.set_line_width(1.0); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke()
    # haste e barbas finas
    ctx.move_to(11.8, 0); ctx.curve_to(19, -0.4, 28, -1.6, 36.2, -3.2)
    ctx.set_source_rgba(*OURO_ESCURO, 0.95); ctx.set_line_width(0.9); ctx.stroke()
    for x in (16, 20, 24, 28):
        yc = -3.2 * ((x - 11.6) / 24.8) ** 2
        ctx.move_to(x, yc); ctx.line_to(x + 2.8, yc - 3.2); ctx.move_to(x + 0.6, yc + 0.2); ctx.line_to(x + 2.4, yc + 1.8)
    ctx.set_source_rgba(*OURO_ESCURO, 0.55); ctx.set_line_width(0.5); ctx.stroke()
    # anel entre o bico e a pluma
    ctx.rectangle(11.0, -1.7, 1.6, 3.4); ctx.set_source_rgb(*TINTA); ctx.fill()
    # o bico
    bico(); g = cairo.LinearGradient(0, -3, 0, 3)
    g.add_color_stop_rgb(0, *OURO_CLARO); g.add_color_stop_rgb(1, *OURO_ESCURO)
    ctx.set_source(g); ctx.fill_preserve()
    ctx.set_source_rgb(*TINTA); ctx.set_line_width(0.9); ctx.stroke()
    ctx.move_to(0.6, 0); ctx.line_to(7.4, 0); ctx.set_source_rgb(*TINTA); ctx.set_line_width(0.7); ctx.stroke()   # a fenda
    ctx.arc(8.3, 0, 1.4, 0, 2 * math.pi); ctx.set_source_rgb(*VERDE); ctx.fill()                               # o furo com tinta
    ctx.restore()
    if clique:   # uma gota de tinta verde na ponta: "aqui dá para clicar"
        ctx.arc(2.2, 29.8, 2.3, 0, 2 * math.pi); ctx.set_source_rgba(*VERDE, 0.35); ctx.fill()
        ctx.arc(2.2, 29.8, 1.3, 0, 2 * math.pi); ctx.set_source_rgb(*VERDE); ctx.fill()


for nome, fn in {"pena-logo": lambda c: pena(c), "pena-logo-clique": lambda c: pena(c, True)}.items():
    for k, suf in ((1, ""), (2, "@2x")):
        s = cairo.ImageSurface(cairo.FORMAT_ARGB32, 32 * k, 32 * k)
        ctx = cairo.Context(s); ctx.scale(k, k); ctx.set_antialias(cairo.ANTIALIAS_BEST)
        fn(ctx)
        s.write_to_png(str(SAIDA / f"{nome}{suf}.png"))
