"""Vocabulário: nomes e termos que o Whisper costuma errar.

Funciona em duas camadas:

1. ANTES de ouvir: os termos vão para o Whisper como "hotwords". Em cada
   pedaço de áudio, ele recebe a lista como contexto e passa a preferir essas
   grafias ("Kratos" em vez de "Cratos", "Nietzsche" em vez de "Nítche").

2. DEPOIS de ouvir: uma revisão conservadora troca palavras MUITO parecidas
   com um termo pela grafia certa ("hyrule" → "Hyrule", "Nietsche" → "Nietzsche").
   Só troca quando a semelhança é alta, para não estragar palavras comuns.

As listas ficam em preferencias.json (a mesma pasta do log):
    "vocabulario": {"atual": "Kratos\\nAtreus", "listas": {"God of War": "Kratos\\nAtreus"}}
"""

from __future__ import annotations

import logging
import re
import unicodedata

from . import modelos

registro = logging.getLogger(__name__)

TAMANHO_MINIMO = 5           # palavras curtas só são trocadas se forem iguais (sem acento/maiúscula)
MAX_TERMOS = 80              # o Whisper só aproveita uns 220 "pedaços de palavra" de contexto


# ============================================================ os termos
def termos(texto: str | None) -> list[str]:
    """'Kratos, Atreus\\nDark Souls' → ['Kratos', 'Atreus', 'Dark Souls'] (sem repetidos)."""
    vistos, saida = set(), []
    for t in re.split(r"[\n,;]+", texto or ""):
        t = " ".join(t.split())
        if t and t.casefold() not in vistos:
            vistos.add(t.casefold())
            saida.append(t)
    return saida[:MAX_TERMOS]


def para_whisper(lista: list[str]) -> str | None:
    """O texto entregue ao Whisper como hotwords (None = sem vocabulário)."""
    return ", ".join(lista) or None


# ============================================== revisão depois de ouvir
def _normal(p: str) -> str:
    p = unicodedata.normalize("NFD", p.casefold())
    return "".join(c for c in p if c.isalnum())


_BORDA = re.compile(r"^(\W*)(.*?)(\W*)$", re.S)   # separa pontuação da palavra: '"Cratos,"'


def _partes(ficha: str) -> tuple[str, str, str, str]:
    """' "Cratos,"' → (' ', '"', 'Cratos', ',"')  — espaço, antes, miolo, depois."""
    espaco = ficha[: len(ficha) - len(ficha.lstrip())]
    antes, miolo, depois = _BORDA.match(ficha.lstrip()).groups()
    return espaco, antes, miolo, depois


_SOM_IGUAL = str.maketrans({"c": "k", "q": "k", "z": "s", "y": "i", "w": "v"})


def _distancia(a: str, b: str) -> int:
    """Quantas letras é preciso trocar, pôr ou tirar para ir de a até b (Levenshtein)."""
    anterior = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        atual = [i]
        for j, cb in enumerate(b, 1):
            atual.append(min(anterior[j] + 1, atual[j - 1] + 1, anterior[j - 1] + (ca != cb)))
        anterior = atual
    return anterior[-1]


def _parecido(a: str, b: str) -> bool:
    """'Cratos' ~ 'Kratos', 'Nietsche' ~ 'Nietzsche'; mas 'ratos' NÃO vira 'Kratos'."""
    na, nb = _normal(a), _normal(b)
    if not na or not nb:
        return False
    if na == nb:
        return True                                # só muda acento/maiúscula: sempre pode
    menor = min(len(na), len(nb))
    if menor < TAMANHO_MINIMO:
        return False
    # a primeira letra precisa soar igual (c/k, z/s, y/i…): evita trocar palavras comuns
    if na[0].translate(_SOM_IGUAL) != nb[0].translate(_SOM_IGUAL):
        return False
    tolerancia = 1 if menor < 8 else 2             # nomes longos aguentam 2 letras diferentes
    return _distancia(na.translate(_SOM_IGUAL), nb.translate(_SOM_IGUAL)) <= tolerancia


def corrigir_fichas(fichas: list[str], lista: list[str]) -> tuple[list[str], list[tuple[str, str]]]:
    """Corrige uma sequência de palavras (com espaços/pontuação grudados).

    Devolve (fichas corrigidas, [(antes, depois), ...]). Termos de várias palavras
    ('Dark Souls') são comparados com o mesmo número de palavras seguidas.
    A quantidade de fichas nunca muda, então os tempos de cada palavra continuam valendo.
    """
    if not lista or not fichas:
        return fichas, []
    saida = list(fichas)
    trocas = []
    por_tamanho = sorted(((t.split(), t) for t in lista), key=lambda x: -len(x[0]))  # maiores primeiro
    usados = [False] * len(saida)
    for partes_termo, termo in por_tamanho:
        n = len(partes_termo)
        for i in range(len(saida) - n + 1):
            if any(usados[i:i + n]):
                continue
            pedacos = [_partes(f) for f in saida[i:i + n]]
            miolos = [p[2] for p in pedacos]
            if not all(miolos):
                continue
            # pontuação no meio ("Dark, Souls") quebra o termo: não junta
            if n > 1 and any(p[3] for p in pedacos[:-1]):
                continue
            ouvido = " ".join(miolos)
            if ouvido == termo or not _parecido(ouvido, termo):
                continue
            for k, (esp, antes, _, depois) in enumerate(pedacos):
                saida[i + k] = f"{esp}{antes}{partes_termo[k]}{depois}"
            for k in range(n):
                usados[i + k] = True
            trocas.append((ouvido, termo))
    return saida, trocas


def corrigir_trecho(trecho: dict, lista: list[str]) -> list[tuple[str, str]]:
    """Corrige um trecho do Whisper NO LUGAR ({"texto", "palavras": [(ini, fim, palavra)]})."""
    if not lista:
        return []
    if trecho.get("palavras"):
        fichas = [p[2] for p in trecho["palavras"]]
        novas, trocas = corrigir_fichas(fichas, lista)
        if trocas:
            trecho["palavras"] = [(p[0], p[1], w) for p, w in zip(trecho["palavras"], novas)]
            trecho["texto"] = "".join(novas).strip()
        return trocas
    fichas = re.findall(r"\s*\S+", trecho["texto"])
    novas, trocas = corrigir_fichas(fichas, lista)
    if trocas:
        trecho["texto"] = "".join(novas).strip()
    return trocas


# ========================================================= as listas salvas
# Na primeira vez a caixa já vem com palavras que ele costuma errar (mostra para que serve).
# Depois de usada, vale o que a pessoa deixou, até vazio.
EXEMPLO = "WhatsApp, YouTube, Instagram, TikTok, Wi-Fi"


def carregar() -> dict:
    prefs = modelos._ler_prefs()
    v = prefs.get("vocabulario") or {}
    atual = v.get("atual", EXEMPLO if "vocabulario" not in prefs else "")
    return {"atual": atual, "listas": dict(sorted((v.get("listas") or {}).items(), key=lambda kv: kv[0].casefold()))}


def _gravar(v: dict) -> None:
    prefs = modelos._ler_prefs()
    prefs["vocabulario"] = v
    modelos._gravar_prefs(prefs)


def guardar_atual(texto: str) -> None:
    """Lembra o que estava na caixa (volta preenchido na próxima vez que abrir o programa)."""
    v = carregar()
    if v["atual"] != texto:
        v["atual"] = texto
        _gravar(v)


def salvar_lista(nome: str, texto: str) -> dict:
    nome = " ".join((nome or "").split())[:60]
    if not nome:
        return carregar()
    v = carregar()
    v["listas"][nome] = texto
    v["atual"] = texto
    _gravar(v)
    registro.info("Lista de vocabulário salva: %s (%d termos)", nome, len(termos(texto)))
    return carregar()


def remover_lista(nome: str) -> dict:
    v = carregar()
    v["listas"].pop(nome, None)
    _gravar(v)
    return carregar()
