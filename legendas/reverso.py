"""Tocar ao contrário (v2.4.1).

O navegador não toca vídeo de trás para frente, então o GG-TIC faz o que o CapCut faz: grava uma cópia
do TRECHO do clipe invertida (imagem e som) e o clipe passa a usar essa cópia. A prévia, os cortes, a
exportação e tudo mais funcionam sem conta especial.

O filtro "reverse" do FFmpeg guarda o trecho inteiro na memória; por isso o trecho é invertido em
pedaços de 4 s, emendados na ordem contrária. As cópias ficam numa pasta do programa (não na pasta
temporária), para um projeto salvo continuar abrindo depois.
"""
from __future__ import annotations

import hashlib
import math
import shutil
import subprocess
from pathlib import Path

from . import diagnostico, ffmpeg_utils

PASTA = diagnostico.PASTA / "ao_contrario"
PEDACO = 4.0


class Cancelado(Exception):
    pass


def arquivo(caminho: Path, ini: float, fim: float) -> Path:
    st = caminho.stat()
    marca = hashlib.sha1(f"{caminho}|{st.st_size}|{st.st_mtime}|{ini:.3f}|{fim:.3f}".encode()).hexdigest()[:12]
    return PASTA / f"{caminho.stem[:40]} (ao contrario) {marca}.mp4"


def criar(caminho: Path, info: dict, ini: float, fim: float, progresso=lambda v: None, cancelado=lambda: False) -> Path:
    destino = arquivo(caminho, ini, fim)
    if destino.exists() and destino.stat().st_size > 0:
        progresso(1.0)
        return destino
    PASTA.mkdir(parents=True, exist_ok=True)
    tmp = PASTA / (destino.stem + "_partes")
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir(parents=True)
    try:
        total = max(0.05, fim - ini)
        n = max(1, math.ceil(total / PEDACO - 1e-6))
        som = bool(info.get("tem_audio"))
        partes = []
        for k in range(n):
            if cancelado():
                raise Cancelado
            a = ini + k * PEDACO
            d = min(PEDACO, fim - a)
            if d <= 0.01:
                break
            parte = tmp / f"p{k:04d}.mp4"
            cmd = ["ffmpeg", "-v", "error", "-nostdin", "-y", "-ss", f"{a:.3f}", "-t", f"{d:.3f}", "-i", str(caminho),
                   "-map", "0:v:0", "-vf", "reverse,format=yuv420p",
                   "-c:v", "libx264", "-preset", "veryfast", "-crf", "17"]
            if som:
                cmd += ["-map", "0:a:0", "-af", "areverse,aresample=48000", "-c:a", "aac", "-b:a", "192k", "-ac", "2"]
            cmd.append(str(parte))
            r = subprocess.run(cmd, capture_output=True, creationflags=ffmpeg_utils._flags())
            if r.returncode != 0:
                raise RuntimeError((r.stderr or b"").decode("utf-8", "replace")[-500:] or "o FFmpeg não inverteu o trecho")
            partes.append(parte)
            progresso(0.95 * (k + 1) / n)
        lista = tmp / "lista.txt"
        lista.write_text("".join("file '" + p.as_posix().replace("'", "'\\''") + "'\n" for p in reversed(partes)), encoding="utf-8")
        provisorio = destino.with_suffix(".tmp.mp4")
        r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "concat", "-safe", "0", "-i", str(lista),
                            "-c", "copy", "-movflags", "+faststart", str(provisorio)],
                           capture_output=True, creationflags=ffmpeg_utils._flags())
        if r.returncode != 0:
            raise RuntimeError((r.stderr or b"").decode("utf-8", "replace")[-500:] or "o FFmpeg não emendou os pedaços")
        provisorio.replace(destino)
        progresso(1.0)
        return destino
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
