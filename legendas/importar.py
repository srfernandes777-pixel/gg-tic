"""Abrir uma legenda que já existe (.srt, .vtt ou .ass/.ssa) para revisar, dar estilo e queimar.

Serve para:
- corrigir legendas antigas ou feitas em outro programa;
- retomar um trabalho: o GG-TIC sempre deixa um "<vídeo>.srt" ao lado do vídeo
  depois de transcrever, então dá para voltar a ele sem transcrever de novo.

Legendas de fora não têm o tempo de cada palavra. Para o karaokê funcionar,
o tempo de cada fala é dividido entre as palavras conforme o tamanho delas
(texto.estimar_palavras). Fica bom na maioria das falas; ajuste fino é no editor.
Exceção: um .ass de karaokê (com {\\k}) já traz o tempo de cada sílaba, e ele é aproveitado.

v2.5.1: a leitura do .srt é tolerante. Um bloco quebrado no meio (tempo errado, número faltando,
linha em branco a mais ou a menos) é pulado sozinho, sem levar junto as falas seguintes.
"""

from __future__ import annotations

import html
import logging
import re
from pathlib import Path

from . import texto
from .erros import ProblemaConhecido

registro = logging.getLogger(__name__)

EXTENSOES = ("*.srt", "*.vtt", "*.ass", "*.ssa")
TAMANHO_MAXIMO = 20 * 1024 * 1024        # 20 MB de texto já seria uma legenda de dias


def _ler_texto(caminho: Path) -> str:
    """Legendas antigas do Windows costumam vir em ANSI (cp1252), não em UTF-8."""
    bruto = caminho.read_bytes()
    if len(bruto) > TAMANHO_MAXIMO:
        raise ProblemaConhecido("Arquivo grande demais", f"{caminho.name} não parece ser uma legenda.",
                                "Escolha um arquivo .srt, .vtt ou .ass.")
    for codificacao in ("utf-8-sig", "utf-16") if bruto[:2] in (b"\xff\xfe", b"\xfe\xff") else ("utf-8-sig", "cp1252"):
        try:
            return bruto.decode(codificacao)
        except UnicodeDecodeError:
            continue
    return bruto.decode("latin-1")


def _vtt_para_srt(conteudo: str) -> str:
    """WebVTT → SRT: tira o cabeçalho, os blocos NOTE/STYLE e as posições ('align:start')."""
    blocos = re.split(r"\n\s*\n", conteudo.replace("\r\n", "\n").replace("\r", "\n"))
    saida = []
    for bloco in blocos:
        linhas = bloco.strip("\n").split("\n")
        i = next((k for k, l in enumerate(linhas) if "-->" in l), None)
        if i is None:
            continue                                     # WEBVTT, NOTE, STYLE, REGION…
        ini, fim = linhas[i].split("-->", 1)
        fim = fim.strip().split()[0] if fim.strip() else ""

        def tempo(t: str) -> str:
            t = t.strip().replace(".", ",")
            return t if t.count(":") == 2 else "00:" + t     # VTT aceita "01:05.320"
        saida.append(f"{len(saida) + 1}\n{tempo(ini)} --> {tempo(fim)}\n" + "\n".join(linhas[i + 1:]))
    return "\n\n".join(saida) + "\n"


_ETIQUETAS = re.compile(r"<[^>]+>|\{\\[^}]*\}")   # <i>, <font ...>, <c.amarelo>, {\an8}


def _limpar(conteudo: str) -> str:
    """Tira itálico/cores/posições: o estilo agora vem do GG-TIC."""
    linhas = [html.unescape(_ETIQUETAS.sub("", l)).strip() for l in conteudo.replace("\\N", "\n").split("\n")]
    return "\n".join(l for l in linhas if l)


# ------------------------------------------------------------------ SRT tolerante
_T = r"(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})(?:[,.:](\d{1,3}))?"
_LINHA_TEMPO = re.compile(rf"^\s*{_T}\s*-+>\s*{_T}")


def _seg(h, m, s, ms) -> float:
    ms = (ms or "0").ljust(3, "0")[:3]
    return int(h or 0) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000


def _ler_srt(conteudo: str) -> list[tuple[float, float, str]]:
    """Lê linha a linha, guiado pelas linhas de tempo (não pelos números nem pelas linhas em branco).
    O texto de uma fala vai da linha de tempo até a primeira linha em branco (ou até a próxima linha de
    tempo, se faltar a linha em branco). Um número sozinho logo antes de uma linha de tempo é o índice.
    Uma linha com "-->" que não dá para ler encerra a fala anterior: o texto dela é descartado."""
    linhas = conteudo.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    saida, atual = [], None                   # atual = [ini, fim, [linhas]]
    aberta = False                            # ainda dentro do texto da fala atual?
    for i, linha in enumerate(linhas):
        m = _LINHA_TEMPO.match(linha)
        if m:
            if atual:
                saida.append(atual)
            g = m.groups()
            atual, aberta = [_seg(*g[0:4]), _seg(*g[4:8]), []], True
            continue
        if "-->" in linha:                    # tempo estragado: pula esse bloco inteiro
            if atual:
                saida.append(atual)
            atual, aberta = None, False
            continue
        if not linha.strip():
            aberta = False
            continue
        proxima = next((l for l in linhas[i + 1:] if l.strip()), "")
        if linha.strip().isdigit() and (_LINHA_TEMPO.match(proxima) or "-->" in proxima):
            aberta = False                    # o número do próximo bloco
            continue
        if atual and aberta:
            atual[2].append(linha)
    if atual:
        saida.append(atual)
    return [(a, b, "\n".join(t)) for a, b, t in saida]


# ------------------------------------------------------------------ ASS / SSA
def _tempo_ass(t: str) -> float | None:
    m = re.match(r"^\s*(\d+):(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?\s*$", t)
    if not m:
        return None
    h, mi, s, fr = m.groups()
    return int(h) * 3600 + int(mi) * 60 + int(s) + (int(fr.ljust(2, "0")[:2]) / 100 if fr else 0)


_KARAOKE = re.compile(r"\{[^}]*?\\[kK][fo]?(\d+)[^}]*\}")


def _palavras_karaoke(bruto: str, ini: float) -> list[list] | None:
    """{\\k50}pa{\\k30}la{\\k40}vra → tempo de cada palavra, a partir das sílabas."""
    if not _KARAOKE.search(bruto):
        return None
    t, letras = ini, []                       # (caractere, ini da sílaba, fim da sílaba)
    pedacos = re.split(r"(\{[^}]*\})", bruto.replace("\\N", " ").replace("\\n", " ").replace("\\h", " "))
    dur = 0.0
    for p in pedacos:
        if p.startswith("{"):
            k = re.search(r"\\[kK][fo]?(\d+)", p)
            if k:
                t += dur
                dur = int(k.group(1)) / 100
            continue
        for ch in html.unescape(_ETIQUETAS.sub("", p)):
            letras.append((ch, t, t + dur))
    palavras, atual = [], None
    for ch, a, b in letras:
        if ch.isspace():
            if atual:
                palavras.append(atual); atual = None
            continue
        if atual is None:
            atual = [ch, a, b]
        else:
            atual[0] += ch; atual[2] = b
    if atual:
        palavras.append(atual)
    return [[round(a, 3), round(max(b, a + 0.01), 3), w] for w, a, b in palavras] or None


def _ler_ass(conteudo: str) -> list[tuple[float, float, str, list | None]]:
    """Lê as linhas "Dialogue:" da seção [Events], na ordem dada pela linha "Format:"."""
    campos, saida, eventos = None, [], False
    for linha in conteudo.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        l = linha.strip()
        if l.startswith("["):
            eventos = l.lower() == "[events]"
            continue
        if not eventos:
            continue
        if l.lower().startswith("format:"):
            campos = [c.strip().lower() for c in l.split(":", 1)[1].split(",")]
            continue
        if not l.lower().startswith("dialogue:"):
            continue                          # Comment:, Picture:, Sound:…
        nomes = campos or ["layer", "start", "end", "style", "name", "marginl", "marginr", "marginv", "effect", "text"]
        valores = l.split(":", 1)[1].split(",", len(nomes) - 1)
        if len(valores) < len(nomes):
            continue                          # linha quebrada: pula
        d = dict(zip(nomes, (v.strip() if n != "text" else v for n, v in zip(nomes, valores))))
        ini, fim = _tempo_ass(d.get("start", "")), _tempo_ass(d.get("end", ""))
        bruto = d.get("text", "")
        if ini is None or fim is None or re.search(r"\\p[1-9]", bruto):
            continue                          # sem tempo, ou um desenho vetorial (\p1)
        saida.append((ini, fim, bruto.replace("\\N", "\n").replace("\\n", "\n").replace("\\h", " "),
                      _palavras_karaoke(bruto, ini)))
    return saida


def ler(caminho: Path) -> list[dict]:
    """Devolve as falas no formato da tela: [{inicio, fim, texto, palavras}]."""
    conteudo = _ler_texto(caminho)
    eh_ass = caminho.suffix.lower() in (".ass", ".ssa") or re.search(r"^\s*\[script info\]", conteudo, re.I | re.M)
    if eh_ass:
        brutas = _ler_ass(conteudo)
    else:
        if caminho.suffix.lower() == ".vtt" or conteudo.lstrip().startswith("WEBVTT"):
            conteudo = _vtt_para_srt(conteudo)
        brutas = [(a, b, t, None) for a, b, t in _ler_srt(conteudo)]

    falas = []
    for ini, fim, bruto, karaoke in sorted(brutas, key=lambda x: x[0]):
        txt = _limpar(bruto)
        if not txt or fim <= ini:
            continue
        if karaoke and [w for *_, w in karaoke] == txt.split():
            palavras = [[min(a, fim - 0.01), min(b, fim), w] for a, b, w in karaoke]
        else:
            palavras = [list(p) for p in texto.estimar_palavras(" ".join(txt.split()), ini, fim)]
        falas.append({"inicio": round(ini, 3), "fim": round(fim, 3), "texto": txt, "palavras": palavras})
    if not falas:
        raise ProblemaConhecido("Nenhuma legenda encontrada",
                                f"Não consegui ler falas em {caminho.name}.",
                                "Confira se é um arquivo .srt, .vtt ou .ass com tempos no formato 00:00:01,000 --> 00:00:03,000.")
    registro.info("Legenda importada: %s (%d falas)", caminho, len(falas))
    return falas


def ao_lado_do_video(video: Path) -> Path | None:
    """A legenda com o mesmo nome do vídeo (Sobre o tempo.mp4 → Sobre o tempo.srt), se existir."""
    for ext in (".srt", ".vtt", ".ass", ".ssa"):
        candidato = video.with_suffix(ext)
        if candidato.is_file():
            return candidato
    return None
