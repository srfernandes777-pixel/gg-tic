"""Verificar se há uma versão nova do GG-TIC no seu site (Fase M).

O site publica um arquivo JSON pequeno, por exemplo https://seusite.com.br/gg-tic/versao.json:

    {
      "versao": "2.1.0",
      "data": "2027-01-15",
      "notas": "Tradução mais rápida e 3 estilos novos.",
      "url": "https://seusite.com.br/gg-tic/GG-TIC-instalador-2.1.0.exe",
      "minima": "1.0.0"
    }

O programa só LÊ esse arquivo (uma vez por dia, em segundo plano) e, se a versão for maior,
mostra um aviso no menu com o botão "Baixar", que abre o endereço no navegador.
Nada é instalado sozinho: quem baixa e instala é você.
"""

from __future__ import annotations

import json
import logging
import re
import time
import sys
import urllib.request

from . import config, modelos

registro = logging.getLogger(__name__)
INTERVALO = 24 * 3600


def _numeros(v: str) -> tuple:
    return tuple(int(x) for x in re.findall(r"\d+", str(v))[:4]) or (0,)


def maior(a: str, b: str) -> bool:
    return _numeros(a) > _numeros(b)


def endereco() -> str:
    """O endereço do config.py; dá para testar com outro em preferencias.json ("atualizacao_url")."""
    return str(modelos._ler_prefs().get("atualizacao_url") or config.ATUALIZACAO_URL or "").strip()


def automatico() -> bool:
    """A busca sozinha ao abrir o programa (dá para desligar em "Sobre"; o botão da versão sempre funciona)."""
    return modelos._ler_prefs().get("atualizacao_auto", True) is not False


def definir_automatico(ligado: bool) -> None:
    prefs = modelos._ler_prefs()
    prefs["atualizacao_auto"] = bool(ligado)
    modelos._gravar_prefs(prefs)


def verificar(forcar: bool = False) -> dict:
    url = endereco()
    base = {"atual": config.VERSAO, "configurado": bool(url), "nova": False}
    if not url:
        return base
    if not forcar and not automatico():
        return base | {"desligado": True}
    if not url.lower().startswith("https://"):
        return base | {"erro": "O endereço de atualização precisa começar com https://"}
    prefs = modelos._ler_prefs()
    ult = prefs.get("atualizacao_ultima") or {}
    if not forcar and time.time() - float(ult.get("quando", 0)) < INTERVALO and ult.get("dados"):
        dados = ult["dados"]
    else:
        try:
            pedido = urllib.request.Request(url, headers={"User-Agent": f"GG-TIC/{config.VERSAO}"})
            with urllib.request.urlopen(pedido, timeout=8) as r:
                dados = json.loads(r.read(64 * 1024).decode("utf-8"))
        except Exception as exc:                          # noqa: BLE001
            registro.info("Atualização: não consegui ler %s (%s)", url, exc)
            return base | {"erro": "Sem conexão com o site (tudo bem, o programa continua igual)."}
        prefs["atualizacao_ultima"] = {"quando": time.time(), "dados": dados}
        modelos._gravar_prefs(prefs)
    if not isinstance(dados, dict) or "versao" not in dados:
        return base | {"erro": "O arquivo de versão do site está num formato inesperado."}
    link = str(dados.get("url") or "")
    if sys.platform.startswith("linux") and dados.get("url_linux"):   # Linux baixa o .deb
        link = str(dados["url_linux"])
    nova = maior(dados["versao"], config.VERSAO) and link.lower().startswith("https://")
    pulada = prefs.get("atualizacao_pular") == dados["versao"]
    return base | {"nova": nova and (forcar or not pulada), "versao": str(dados["versao"])[:20],
                   "notas": str(dados.get("notas") or "")[:600], "data": str(dados.get("data") or "")[:20],
                   "url": link, "obrigatoria": maior(dados.get("minima", "0"), config.VERSAO)}


def pular(versao: str) -> None:
    prefs = modelos._ler_prefs()
    prefs["atualizacao_pular"] = str(versao)
    modelos._gravar_prefs(prefs)
