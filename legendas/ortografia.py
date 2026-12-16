"""Corretor ortográfico das falas (português, inglês e espanhol), sem internet.

Como funciona:
  - uma lista de ~45 mil palavras por idioma (legendas/dicionarios/<idioma>.txt), com a
    frequência de cada uma nas legendas de filmes e séries (palavras faladas, não de livro);
  - uma palavra que não está na lista é "suspeita". Nomes próprios (Maiúscula no meio da
    frase), números e palavras do seu Vocabulário e do seu dicionário pessoal nunca são;
  - as sugestões vêm de duas formas: o mesmo sem acento ("voce" → "você") e as palavras que
    ficam a 1 ou 2 letras de distância, das mais usadas para as menos usadas.

As sugestões usam o truque do "SymSpell": guardamos cada palavra com 1 letra apagada
(ex.: "casa" → "asa", "csa", "caa", "cas"). Assim, achar parecidas é consultar um dicionário,
em vez de comparar com as 45 mil palavras uma por uma.
"""

from __future__ import annotations

import logging
import re
import threading
import unicodedata
from pathlib import Path

from . import config, modelos

registro = logging.getLogger(__name__)

PASTA = config.recurso("legendas", "dicionarios")
IDIOMAS = ("pt", "en", "es")
# erros que viram DUAS palavras (o dicionário não teria como sugerir sozinho)
JUNTAS = {"pt": {"concerteza": "com certeza", "derrepente": "de repente", "derrepende": "de repente", "apartir": "a partir",
                 "porisso": "por isso", "oque": "o que", "aonde": None, "afim": None, "enquanto": None, "nada a ver": None,
                 "denovo": "de novo", "emcima": "em cima", "embaixo": None, "agente": None, "porque": None, "sobretudo": None,
                 "atoa": "à toa", "derrepentemente": "de repente", "derrente": "de repente", "aseguir": "a seguir"},
          "es": {"aveces": "a veces", "osea": "o sea", "sinembargo": "sin embargo"},
          "en": {"alot": "a lot", "dont": "don't", "cant": "can't", "wont": "won't", "im": "I'm", "didnt": "didn't",
                 "doesnt": "doesn't", "isnt": "isn't", "thats": "that's", "theyre": "they're", "youre": "you're"}}
PALAVRA = re.compile(r"[^\W\d_]+(?:['’-][^\W\d_]+)*")


def sem_acento(p: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", p) if unicodedata.category(c) != "Mn")


class Dicionario:
    def __init__(self, idioma: str) -> None:
        self.idioma = idioma
        self.freq: dict[str, int] = {}
        for linha in (PASTA / f"{idioma}.txt").read_text(encoding="utf-8").splitlines():
            if not linha or linha.startswith("#"):
                continue
            p, _, n = linha.rpartition(" ")
            self.freq[p] = int(n)
        self.por_base: dict[str, list[str]] = {}          # "voce" → ["você"]
        self.apagadas: dict[str, list[str]] = {}          # "csa" → ["casa"]
        for p in self.freq:
            self.por_base.setdefault(sem_acento(p), []).append(p)
            for d in _apagar_uma(p):
                self.apagadas.setdefault(d, []).append(p)

    def conhece(self, p: str) -> bool:
        return p in self.freq

    def sugerir(self, palavra: str, quantas: int = 3) -> list[str]:
        p = palavra.lower()
        junta = JUNTAS.get(self.idioma, {}).get(p)
        if junta:
            return [_mesma_forma(palavra, junta)]
        achadas: dict[str, tuple] = {}
        for q in self.por_base.get(sem_acento(p), []):          # só faltou (ou sobrou) acento
            achadas[q] = (0, -self.freq[q])
        if len(p) >= 3:
            candidatos: set[str] = set(self.apagadas.get(p, []))  # 1 letra a mais na palavra
            candidatos |= {p2 for d in _apagar_uma(p) for p2 in self.apagadas.get(d, [])}  # trocada
            candidatos |= {d for d in _apagar_uma(p) if d in self.freq}                  # 1 letra a menos
            if len(p) >= 5:                                      # palavras longas: até 2 letras
                for d in _apagar_uma(p):
                    for d2 in _apagar_uma(d):
                        candidatos |= set(self.apagadas.get(d2, ())) if len(d2) >= 3 else set()
            for q in candidatos:
                if q in achadas or abs(len(q) - len(p)) > 2:
                    continue
                dist = _distancia(sem_acento(p), sem_acento(q))
                if dist <= (2 if len(p) >= 5 else 1):
                    achadas[q] = (dist, -self.freq[q])
        ordem = sorted(achadas, key=lambda q: achadas[q])[:quantas]
        return [_mesma_forma(palavra, q) for q in ordem]


def _distancia(a: str, b: str) -> int:
    """Levenshtein + troca de duas letras vizinhas contando como 1 ("recieve" → "receive")."""
    d = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i in range(len(a) + 1):
        d[i][0] = i
    for j in range(len(b) + 1):
        d[0][j] = j
    for i in range(1, len(a) + 1):
        for j in range(1, len(b) + 1):
            custo = a[i - 1] != b[j - 1]
            d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + custo)
            if i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                d[i][j] = min(d[i][j], d[i - 2][j - 2] + 1)
    return d[-1][-1]


def _apagar_uma(p: str) -> set[str]:
    return {p[:i] + p[i + 1:] for i in range(len(p))} if len(p) > 1 else set()


def _mesma_forma(original: str, sugestao: str) -> str:
    """Respeita a maiúscula de quem escreveu: 'Voce' → 'Você'."""
    if original.isupper() and len(original) > 1:
        return sugestao.upper()
    if original[:1].isupper():
        return sugestao[:1].upper() + sugestao[1:]
    return sugestao


_cache: dict[str, Dicionario] = {}
_trava = threading.Lock()


def dicionario(idioma: str) -> Dicionario | None:
    idioma = (idioma or "pt")[:2].lower()
    if idioma not in IDIOMAS:
        return None
    with _trava:
        if idioma not in _cache:
            _cache[idioma] = Dicionario(idioma)
            registro.info("Dicionário %s carregado (%d palavras)", idioma, len(_cache[idioma].freq))
        return _cache[idioma]


# ======================================================== dicionário pessoal
def pessoal() -> list[str]:
    return list(modelos._ler_prefs().get("dicionario_pessoal", []))


def adicionar_pessoal(palavra: str) -> list[str]:
    palavra = palavra.strip()
    prefs = modelos._ler_prefs()
    lista = [p for p in prefs.get("dicionario_pessoal", []) if p.lower() != palavra.lower()]
    if palavra:
        lista.append(palavra)
    prefs["dicionario_pessoal"] = sorted(lista, key=str.casefold)
    modelos._gravar_prefs(prefs)
    return prefs["dicionario_pessoal"]


def remover_pessoal(palavra: str) -> list[str]:
    prefs = modelos._ler_prefs()
    prefs["dicionario_pessoal"] = [p for p in prefs.get("dicionario_pessoal", []) if p.lower() != palavra.lower()]
    modelos._gravar_prefs(prefs)
    return prefs["dicionario_pessoal"]


# ======================================================== conferir as falas
def conferir(textos: list[str], idioma: str = "pt", extras: list[str] | None = None) -> list[list[dict]]:
    """Para cada fala: [{"palavra", "inicio", "fim", "sugestoes"}] das palavras suspeitas."""
    d = dicionario(idioma)
    if d is None:
        return [[] for _ in textos]
    conhecidas = {sem_acento(p).lower() for p in (extras or [])}
    for termo in (extras or []):                                  # termos com várias palavras
        conhecidas |= {sem_acento(x).lower() for x in PALAVRA.findall(termo)}
    conhecidas |= {sem_acento(p).lower() for p in pessoal()}
    sugestoes_cache: dict[str, list[str]] = {}
    saida = []
    for texto in textos:
        achadas = []
        for m in PALAVRA.finditer(texto or ""):
            p = m.group(0)
            baixa = p.lower().replace("’", "'")
            junta = JUNTAS.get(d.idioma, {})
            if len(p) < 2 or (d.conhece(baixa) and not junta.get(baixa)) or sem_acento(baixa) in conhecidas:
                continue
            # partes com hífen ("disse-lhe", "guarda-chuva"): vale se cada parte existir
            if "-" in baixa and all(d.conhece(x) or len(x) < 2 for x in baixa.split("-")):
                continue
            if "'" in baixa and d.idioma == "en" and d.conhece(baixa.split("'")[0]):
                continue
            # Maiúscula no meio da frase: provavelmente um nome (Kratos, Itaquera)
            antes = texto[:m.start()].rstrip()
            if p[:1].isupper() and antes and antes[-1] not in ".!?…—-\"“(":
                continue
            if p.isupper() and len(p) <= 5:                     # siglas: ONU, PIX, NBA
                continue
            if baixa not in sugestoes_cache:
                sugestoes_cache[baixa] = d.sugerir(baixa)
            achadas.append({"palavra": p, "inicio": m.start(), "fim": m.end(),
                            "sugestoes": [_mesma_forma(p, s) for s in sugestoes_cache[baixa]]})
        saida.append(achadas)
    return saida
