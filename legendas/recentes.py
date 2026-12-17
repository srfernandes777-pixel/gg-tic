"""Arquivos recentes (aparecem no menu): projetos .ggtic, vídeos legendados e vídeos editados.

Fica guardado nas preferências (preferencias.json), no máximo 100 itens. O menu mostra os que cabem
numa linha; "Todos os trabalhos" abre a biblioteca com todos (e com os projetos da pasta padrão).
"""

from __future__ import annotations

import time
from pathlib import Path

from . import modelos

MAXIMO = 100
TIPOS = ("projeto", "legendas", "video")


def adicionar(tipo: str, caminho: Path) -> None:
    if tipo not in TIPOS:
        return
    caminho = Path(caminho)
    prefs = modelos._ler_prefs()
    lista = [r for r in prefs.get("recentes", []) if isinstance(r, dict)
             and not (r.get("tipo") == tipo and r.get("caminho") == str(caminho))]
    lista.insert(0, {"tipo": tipo, "caminho": str(caminho), "nome": caminho.name,
                     "quando": time.strftime("%Y-%m-%d %H:%M")})
    prefs["recentes"] = lista[:MAXIMO]
    modelos._gravar_prefs(prefs)


def listar() -> list[dict]:
    """Só os que ainda existem no computador."""
    saida = []
    for r in modelos._ler_prefs().get("recentes", []):
        if isinstance(r, dict) and r.get("tipo") in TIPOS and Path(str(r.get("caminho", ""))).is_file():
            saida.append({"tipo": r["tipo"], "caminho": r["caminho"], "nome": r.get("nome") or Path(r["caminho"]).name,
                          "quando": r.get("quando", ""), "pasta": str(Path(r["caminho"]).parent)})
    return saida


def remover(caminho: str) -> None:
    prefs = modelos._ler_prefs()
    prefs["recentes"] = [r for r in prefs.get("recentes", []) if isinstance(r, dict) and r.get("caminho") != caminho]
    modelos._gravar_prefs(prefs)


def limpar() -> None:
    prefs = modelos._ler_prefs()
    prefs["recentes"] = []
    modelos._gravar_prefs(prefs)
