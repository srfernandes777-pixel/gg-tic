"""Motor de transcrição (faster-whisper).

Se um dia você trocar para whisper.cpp com Vulkan (RX 580), só este arquivo muda.
"""

import importlib
import os
import wave
from typing import Callable, Iterator

import numpy as np

# O faster-whisper é PESADO de carregar (leva alguns segundos num PC mais antigo).
# Por isso ele só é importado na hora de transcrever, e não quando o programa abre.
# Assim a janela aparece bem mais rápido.

from . import config

_cache_modelos: dict = {}


# Recado para a tela (ex.: "Baixando o modelo..."). O trabalhador.py troca esta função.
ao_aviso: Callable[[str], None] = lambda texto: None


def carregar_modelo(nome: str):
    """Carrega o modelo uma vez só; nas próximas vezes reaproveita da memória."""
    if nome not in _cache_modelos:
        # Para testes automáticos: GGTIC_MODELO_FALSO=modulo usa o ModeloFalso desse módulo
        falso = os.environ.get("GGTIC_MODELO_FALSO")
        if falso:
            _cache_modelos[nome] = importlib.import_module(falso).ModeloFalso()
            return _cache_modelos[nome]

        os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")   # sem barras de progresso no terminal
        from faster_whisper import WhisperModel   # importação "preguiçosa" (ver acima)
        try:   # já está no computador?
            _cache_modelos[nome] = WhisperModel(nome, device="cpu", compute_type=config.COMPUTE_TYPE,
                                                cpu_threads=config.CPU_THREADS, num_workers=1,
                                                local_files_only=True)
            return _cache_modelos[nome]
        except Exception:
            ao_aviso(f"Baixando o modelo '{nome}' (só na primeira vez; o Small tem uns 500 MB)…")
        _cache_modelos[nome] = WhisperModel(
            nome,
            device="cpu",
            compute_type=config.COMPUTE_TYPE,
            cpu_threads=config.CPU_THREADS,
            num_workers=1,
        )
    return _cache_modelos[nome]


def ler_wav_16k(caminho: str) -> np.ndarray:
    """Lê o .wav mono 16 kHz gerado pelo FFmpeg e devolve o áudio como números.

    Entregar o áudio já pronto ao Whisper evita a biblioteca PyAV, cujas versões
    novas quebram o faster-whisper (erro "unexpected keyword 'metadata_errors'").
    """
    with wave.open(caminho, "rb") as arq:
        bruto = arq.readframes(arq.getnframes())
    return np.frombuffer(bruto, dtype=np.int16).astype(np.float32) / 32768.0


def transcrever(
    audio: str,
    nome_modelo: str,
    idioma: str | None,
    ao_detectar_idioma: Callable[[str], None] | None = None,
    hotwords: str | None = None,
) -> Iterator[dict]:
    """Entrega os trechos um a um, à medida que o Whisper avança no áudio.

    Cada trecho: {"inicio", "fim", "texto", "palavras": [(inicio, fim, palavra), ...]}
    O tempo de cada palavra (word_timestamps) permite cortar falas longas no
    ponto certo (ver texto.segmentar) e, no futuro, o efeito karaokê.
    """
    modelo = carregar_modelo(nome_modelo)
    segmentos, info = modelo.transcribe(
        ler_wav_16k(audio),
        language=idioma,
        vad_filter=True,
        beam_size=config.BEAM_SIZE,
        word_timestamps=True,
        hotwords=hotwords,       # o vocabulário (ver vocabulario.py): termos que ele deve preferir
    )
    if ao_detectar_idioma:
        ao_detectar_idioma(getattr(info, "language", idioma or "desconhecido"))

    for seg in segmentos:
        texto = seg.text.strip()
        if not texto:
            continue
        palavras = [(w.start, w.end, w.word) for w in (getattr(seg, "words", None) or [])]
        yield {"inicio": seg.start, "fim": seg.end, "texto": texto, "palavras": palavras}
