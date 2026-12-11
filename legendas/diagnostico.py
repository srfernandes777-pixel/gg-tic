"""Registro de diagnóstico: o arquivo gg-tic.log.

Guarda o que aconteceu em cada uso: versões das bibliotecas, a placa de vídeo
encontrada, os comandos do FFmpeg e, principalmente, os erros COMPLETOS
(com o "traceback", o caminho exato do erro no código).

Ele fica em  %LOCALAPPDATA%\\GG-TIC\\gg-tic.log  (no Windows), uma pasta que
sempre pode ser gravada, mesmo que o programa esteja numa pasta protegida.
Para não crescer sem parar: ao passar de 1 MB, vira gg-tic.log.1 e começa outro
(guardamos os 2 últimos).

Se algo der errado, este é o arquivo para mandar a quem for ajudar.
"""

import logging
import os
import platform
import subprocess
import sys
import threading
from importlib import metadata
from logging.handlers import RotatingFileHandler
from pathlib import Path

if sys.platform == "win32":
    PASTA = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / "GG-TIC"
else:
    PASTA = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local" / "state") / "gg-tic"
ARQUIVO = PASTA / "gg-tic.log"

log = logging.getLogger("gg-tic")
_configurado = False


def garantir_saidas() -> None:
    """Quando o programa abre pelo atalho (pythonw.exe), não existe terminal:
    sys.stdout e sys.stderr ficam vazios (None), e qualquer biblioteca que tente
    escrever neles (barras de progresso de download, por exemplo) quebra.
    Aqui eles passam a apontar para um "buraco negro" inofensivo."""
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")


def configurar() -> None:
    global _configurado
    if _configurado:
        return
    _configurado = True
    garantir_saidas()
    try:
        PASTA.mkdir(parents=True, exist_ok=True)
        arquivo = RotatingFileHandler(ARQUIVO, maxBytes=1_000_000, backupCount=2, encoding="utf-8")
        arquivo.setFormatter(logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s",
                                               "%Y-%m-%d %H:%M:%S"))
        raiz = logging.getLogger()
        raiz.addHandler(arquivo)
        raiz.setLevel(logging.INFO)
    except OSError:
        pass   # sem onde gravar: o programa funciona do mesmo jeito, só sem o registro

    # Erros que "escapam" de tudo também vão para o registro
    def ao_erro(tipo, valor, rastro):
        log.critical("Erro não tratado", exc_info=(tipo, valor, rastro))
    sys.excepthook = ao_erro
    threading.excepthook = lambda a: log.critical("Erro não tratado numa thread",
                                                  exc_info=(a.exc_type, a.exc_value, a.exc_traceback))
    registrar_ambiente()


def _versao(pacote: str) -> str:
    try:
        return metadata.version(pacote)
    except metadata.PackageNotFoundError:
        return "não instalado"


def registrar_ambiente() -> None:
    log.info("=" * 70)
    log.info("GG-TIC iniciado")
    log.info("Sistema: %s %s | Python %s | %s núcleos", platform.system(), platform.release(),
             platform.python_version(), os.cpu_count())
    for pacote in ("pywebview", "faster-whisper", "ctranslate2", "srt", "numpy", "customtkinter"):
        log.info("  %s: %s", pacote, _versao(pacote))
    try:
        r = subprocess.run(["ffmpeg", "-version"], capture_output=True, text=True, timeout=10,
                           creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0)
        log.info("  ffmpeg: %s", (r.stdout.splitlines() or ["?"])[0])
    except Exception as exc:
        log.warning("  ffmpeg: não encontrado (%s)", exc)
