"""Projetos do ateliê de Vídeo (.ggtic): salvar, abrir e o rascunho automático.

Um projeto é um arquivo de texto (JSON) com:
  - os arquivos usados (vídeos, fotos, músicas), pelo caminho no computador;
  - tudo o que foi feito na linha do tempo, exatamente como a tela guarda.

Os vídeos NÃO vão dentro do projeto (ficaria enorme): se algum mudar de lugar,
o programa avisa e deixa você procurar o arquivo de novo.
"""

from __future__ import annotations

import json
import logging
import time
from pathlib import Path

from . import diagnostico

registro = logging.getLogger(__name__)

EXTENSAO = ".ggtic"
VERSAO = 1
RASCUNHO = diagnostico.PASTA / "rascunho.ggtic"
TAMANHO_MAXIMO = 50 * 1024 * 1024


def salvar(caminho: Path, tela: dict, fontes: dict, principal: str | None) -> None:
    dados = {
        "app": "GG-TIC", "tipo": "projeto de vídeo", "versao": VERSAO,
        "salvo_em": time.strftime("%Y-%m-%d %H:%M:%S"),
        "principal": principal,
        "fontes": {fid: {"caminho": str(c), "nome": Path(c).name} for fid, (c, _info) in fontes.items()},
        "tela": tela,
    }
    caminho.parent.mkdir(parents=True, exist_ok=True)
    temporario = caminho.with_name(caminho.name + ".tmp")
    temporario.write_text(json.dumps(dados, ensure_ascii=False, indent=1), encoding="utf-8")
    temporario.replace(caminho)                       # troca de uma vez: nunca fica um arquivo pela metade


def ler(caminho: Path) -> dict:
    if caminho.stat().st_size > TAMANHO_MAXIMO:
        raise ValueError("Este arquivo é grande demais para ser um projeto do GG-TIC.")
    dados = json.loads(caminho.read_text(encoding="utf-8"))
    if not isinstance(dados, dict) or dados.get("app") != "GG-TIC" or not isinstance(dados.get("tela"), dict):
        raise ValueError("Este arquivo não é um projeto do GG-TIC.")
    if not isinstance(dados.get("fontes"), dict):
        dados["fontes"] = {}
    return dados


def info_rascunho() -> dict | None:
    """Existe um rascunho guardado? (para oferecer "continuar de onde parou")."""
    try:
        dados = ler(RASCUNHO)
    except (OSError, ValueError, json.JSONDecodeError):
        return None
    principal = (dados["fontes"].get(dados.get("principal") or "") or {}).get("nome")
    return {"salvo_em": dados.get("salvo_em"), "video": principal,
            "clipes": len(dados["tela"].get("v1") or [])}


# ================================================== histórico de versões (Fase K)
# Cada "Salvar" guarda também uma cópia datada; o rascunho automático guarda uma a cada
# 5 minutos (se algo mudou). Ficam em <pasta do GG-TIC>/versoes/<projeto>/, as 40 mais novas.
import hashlib
import shutil

PASTA_VERSOES = diagnostico.PASTA / "versoes"
MAXIMO_VERSOES = 40
INTERVALO_AUTOMATICO = 300        # segundos


def _pasta_de(chave: Path) -> Path:
    marca = hashlib.sha1(str(chave).lower().encode()).hexdigest()[:12]
    return PASTA_VERSOES / f"{Path(chave).stem[:40]}_{marca}"


def guardar_versao(chave: Path, origem: Path, tipo: str = "salvo") -> Path | None:
    """Copia o projeto `origem` como uma versão de `chave` (o .ggtic, ou o vídeo principal se ainda não foi salvo)."""
    try:
        pasta = _pasta_de(chave)
        pasta.mkdir(parents=True, exist_ok=True)
        versoes = sorted(pasta.glob("*.ggtic"))
        if tipo == "auto" and versoes:
            ultima = versoes[-1]
            if time.time() - ultima.stat().st_mtime < INTERVALO_AUTOMATICO:
                return None
            if ultima.read_bytes().split(b'"tela"', 1)[-1] == origem.read_bytes().split(b'"tela"', 1)[-1]:
                return None                          # nada mudou desde a última
        destino = pasta / f"{time.strftime('%Y%m%d-%H%M%S')}_{tipo}.ggtic"
        shutil.copy2(origem, destino)
        for velha in sorted(pasta.glob("*.ggtic"))[:-MAXIMO_VERSOES]:
            velha.unlink(missing_ok=True)
        return destino
    except OSError as exc:
        registro.warning("Versão não guardada: %s", exc)
        return None


def listar_versoes(chave: Path) -> list[dict]:
    saida = []
    for arq in sorted(_pasta_de(chave).glob("*.ggtic"), reverse=True):
        try:
            dados = ler(arq)
        except Exception:                            # noqa: BLE001
            continue
        tela = dados["tela"]
        data, _, tipo = arq.stem.partition("_")
        try:
            quando = time.strftime("%d/%m/%Y %H:%M:%S", time.strptime(data, "%Y%m%d-%H%M%S"))
        except ValueError:
            quando = data
        saida.append({"arquivo": str(arq), "quando": quando, "tipo": tipo or "salvo",
                      "clipes": len(tela.get("v1") or []), "textos": len(tela.get("tx") or []),
                      "sobre": len(tela.get("v2") or []), "musicas": len(tela.get("a2") or [])})
    return saida
