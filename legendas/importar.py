"""Abrir uma legenda que já existe (.srt ou .vtt) para revisar, dar estilo e queimar.

Serve para:
- corrigir legendas antigas ou feitas em outro programa;
- retomar um trabalho: o GG-TIC sempre deixa um "<vídeo>.srt" ao lado do vídeo
  depois de transcrever, então dá para voltar a ele sem transcrever de novo.

Legendas de fora não têm o tempo de cada palavra. Para o karaokê funcionar,
o tempo de cada fala é dividido entre as palavras conforme o tamanho delas
(texto.estimar_palavras). Fica bom na maioria das falas; ajuste fino é no editor.
"""

from __future__ import annotations

import html
import logging
import re
from pathlib import Path

import srt

from . import texto
from .erros import ProblemaConhecido

registro = logging.getLogger(__name__)

EXTENSOES = ("*.srt", "*.vtt")
TAMANHO_MAXIMO = 20 * 1024 * 1024        # 20 MB de texto já seria uma legenda de dias


def _ler_texto(caminho: Path) -> str:
    """Legendas antigas do Windows costumam vir em ANSI (cp1252), não em UTF-8."""
    bruto = caminho.read_bytes()
    if len(bruto) > TAMANHO_MAXIMO:
        raise ProblemaConhecido("Arquivo grande demais", f"{caminho.name} não parece ser uma legenda.",
                                "Escolha um arquivo .srt ou .vtt.")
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


def ler(caminho: Path) -> list[dict]:
    """Devolve as falas no formato da tela: [{inicio, fim, texto, palavras}]."""
    conteudo = _ler_texto(caminho)
    if caminho.suffix.lower() == ".vtt" or conteudo.lstrip().startswith("WEBVTT"):
        conteudo = _vtt_para_srt(conteudo)
    try:
        legendas = list(srt.parse(conteudo, ignore_errors=True))
    except Exception as exc:                              # noqa: BLE001
        registro.warning("Legenda ilegível %s: %s", caminho, exc)
        legendas = []

    falas = []
    for leg in sorted(legendas, key=lambda l: l.start):
        txt = _limpar(leg.content)
        ini, fim = leg.start.total_seconds(), leg.end.total_seconds()
        if not txt or fim <= ini:
            continue
        palavras = texto.estimar_palavras(" ".join(txt.split()), ini, fim)
        falas.append({"inicio": round(ini, 3), "fim": round(fim, 3), "texto": txt,
                      "palavras": [list(p) for p in palavras]})
    if not falas:
        raise ProblemaConhecido("Nenhuma legenda encontrada",
                                f"Não consegui ler falas em {caminho.name}.",
                                "Confira se é um arquivo .srt ou .vtt com tempos no formato 00:00:01,000 --> 00:00:03,000.")
    registro.info("Legenda importada: %s (%d falas)", caminho, len(falas))
    return falas


def ao_lado_do_video(video: Path) -> Path | None:
    """A legenda com o mesmo nome do vídeo (Sobre o tempo.mp4 → Sobre o tempo.srt), se existir."""
    for ext in (".srt", ".vtt"):
        candidato = video.with_suffix(ext)
        if candidato.is_file():
            return candidato
    return None
