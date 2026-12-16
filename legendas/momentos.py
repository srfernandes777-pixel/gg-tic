"""Marcação inteligente de momentos: onde há pausas longas e onde a energia do som sobe.

Uma passada só do FFmpeg pelo áudio (rápida: dezenas de vezes mais que o tempo real):
  - silencedetect → trechos de silêncio com pelo menos `pausa_min` segundos (bons lugares para cortar);
  - ebur128       → a "altura" do som a cada 0,1 s (LUFS momentâneo). Daí saem os PICOS: momentos em
                    que a voz/música fica bem mais forte que o normal do próprio vídeo (risada, ênfase,
                    o refrão, a hora em que algo acontece) — bons candidatos a destaque.

Os tempos devolvidos são do ARQUIVO (não da linha do tempo): a tela converte para cada clipe.
"""

from __future__ import annotations

import logging
import re
import statistics
import subprocess
from pathlib import Path

from . import ffmpeg_utils

registro = logging.getLogger(__name__)

_RE_INICIO = re.compile(r"silence_start:\s*(-?[\d.]+)")
_RE_FIM = re.compile(r"silence_end:\s*([\d.]+)")
_RE_M = re.compile(r"\bt:\s*([\d.]+)\s+TARGET:.*?\bM:\s*(-?[\d.]+|-inf)")

SILENCIO_DB = -35          # abaixo disto conta como silêncio (fala normal fica entre -30 e -15 dB)
MAX_PICOS = 15
DISTANCIA_PICOS = 4.0      # segundos entre dois picos


def analisar(caminho: Path, pausa_min: float = 0.8, duracao: float = 0) -> dict:
    cmd = ["ffmpeg", "-hide_banner", "-nostats", "-v", "verbose", "-i", str(caminho), "-vn",
           "-af", f"aformat=channel_layouts=mono,silencedetect=n={SILENCIO_DB}dB:d={pausa_min:.2f},ebur128=framelog=verbose",
           "-f", "null", "-"]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace",
                           creationflags=ffmpeg_utils._SEM_JANELA, timeout=max(120, duracao * 0.6))
    except subprocess.TimeoutExpired:
        registro.warning("Análise de momentos demorou demais: %s", caminho.name)
        return {"pausas": [], "picos": []}
    return interpretar(r.stderr, pausa_min, duracao)


def interpretar(log: str, pausa_min: float = 0.8, duracao: float = 0) -> dict:
    pausas, inicio = [], None
    niveis: list[tuple[float, float]] = []
    for linha in log.splitlines():
        if "silence_start" in linha:
            m = _RE_INICIO.search(linha)
            inicio = max(0.0, float(m.group(1))) if m else None
        elif "silence_end" in linha and inicio is not None:
            m = _RE_FIM.search(linha)
            if m:
                pausas.append((inicio, float(m.group(1))))
            inicio = None
        elif "M:" in linha and "TARGET" in linha:
            m = _RE_M.search(linha)
            if m and m.group(2) != "-inf":
                niveis.append((float(m.group(1)), float(m.group(2))))
    fim_audio = duracao or (niveis[-1][0] if niveis else 0)
    if inicio is not None and fim_audio - inicio >= pausa_min:          # silêncio que vai até o fim
        pausas.append((inicio, fim_audio))
    # silêncio do começo e do fim não é "pausa" (é só o vídeo começando/terminando)
    pausas = [(a, b) for a, b in pausas if a > 0.15 and (not fim_audio or b < fim_audio - 0.15)]
    return {"pausas": [[round(a, 2), round(b, 2)] for a, b in pausas], "picos": _picos(niveis)}


def _picos(niveis: list[tuple[float, float]]) -> list[dict]:
    """Picos de energia: bem acima do "normal" do próprio vídeo, e não colados um no outro."""
    com_som = [m for _, m in niveis if m > -50]
    if len(com_som) < 20:                       # quase sem som: nada a destacar
        return []
    normal = statistics.median(com_som)
    limiar = normal + 6                         # 6 LU acima da mediana ≈ duas vezes mais forte ao ouvido
    # média móvel de ~0,5 s para não pegar estalos isolados
    suave = []
    for i, (t, _) in enumerate(niveis):
        janela = [m for _, m in niveis[max(0, i - 2):i + 3]]
        suave.append((t, sum(janela) / len(janela)))
    candidatos = [(t, m) for i, (t, m) in enumerate(suave)
                  if m >= limiar and m >= suave[max(0, i - 1)][1] and m >= suave[min(len(suave) - 1, i + 1)][1]]
    candidatos.sort(key=lambda x: -x[1])
    escolhidos: list[tuple[float, float]] = []
    for t, m in candidatos:
        if all(abs(t - e) >= DISTANCIA_PICOS for e, _ in escolhidos):
            escolhidos.append((t, m))
        if len(escolhidos) >= MAX_PICOS:
            break
    escolhidos.sort()
    # o ebur128 mede uma janela de 0,4 s que TERMINA em t: o pico em si é um pouco antes
    return [{"t": round(max(0.0, t - 0.2), 2), "acima": round(m - normal, 1)} for t, m in escolhidos]
