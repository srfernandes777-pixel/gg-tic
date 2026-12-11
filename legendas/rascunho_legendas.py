"""Rascunho automático do ateliê de Legendas: se o programa fechar no meio da revisão
(queda de energia, travou, fechou sem querer), dá para continuar de onde parou.

Guarda o caminho do vídeo, as falas (com tempos e palavras) e as escolhas de estilo.
Quando a legenda é finalizada, o rascunho é marcado como concluído e deixa de ser oferecido.
"""

from __future__ import annotations

import json
import logging
import time
from pathlib import Path

from . import diagnostico

registro = logging.getLogger(__name__)

ARQUIVO = diagnostico.PASTA / "rascunho_legendas.json"


def salvar(video: Path, falas: list, deslocamento: float = 0, ui: dict | None = None) -> bool:
    if not isinstance(falas, list) or not falas:
        return False
    dados = {"app": "GG-TIC", "tipo": "rascunho de legendas", "versao": 1,
             "salvo_em": time.strftime("%Y-%m-%d %H:%M:%S"), "finalizado": False,
             "video": str(video), "deslocamento": float(deslocamento or 0),
             "ui": ui if isinstance(ui, dict) else {}, "falas": falas}
    try:
        ARQUIVO.parent.mkdir(parents=True, exist_ok=True)
        tmp = ARQUIVO.with_name(ARQUIVO.name + ".tmp")
        tmp.write_text(json.dumps(dados, ensure_ascii=False), encoding="utf-8")
        tmp.replace(ARQUIVO)
        return True
    except OSError as exc:
        registro.warning("Rascunho de legendas não salvo: %s", exc)
        return False


def ler() -> dict | None:
    try:
        dados = json.loads(ARQUIVO.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(dados, dict) or dados.get("app") != "GG-TIC" or not isinstance(dados.get("falas"), list):
        return None
    return dados


def info() -> dict | None:
    """O que mostrar no cartão "Continuar a revisão" (ou None se não há nada para recuperar)."""
    dados = ler()
    if not dados or dados.get("finalizado") or not dados["falas"]:
        return None
    video = Path(str(dados.get("video", "")))
    return {"video": video.name, "existe": video.is_file(), "falas": len(dados["falas"]),
            "salvo_em": dados.get("salvo_em", "")}


def concluir() -> None:
    dados = ler()
    if not dados:
        return
    dados["finalizado"] = True
    try:
        ARQUIVO.write_text(json.dumps(dados, ensure_ascii=False), encoding="utf-8")
    except OSError:
        pass


def descartar() -> None:
    try:
        ARQUIVO.unlink()
    except OSError:
        pass
