"""Ajudantes dos testes: pasta temporária, preferências isoladas e vídeos de teste feitos pelo FFmpeg."""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import time
import unittest
from pathlib import Path

RAPIDO = os.environ.get("GGTIC_TESTE_RAPIDO") == "1"
TEM_FFMPEG = shutil.which("ffmpeg") is not None and shutil.which("ffprobe") is not None
SEM_JANELA = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0

precisa_ffmpeg = unittest.skipIf(RAPIDO or not TEM_FFMPEG, "sem FFmpeg (ou modo rápido)")


def rodar(cmd: list[str]) -> str:
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=SEM_JANELA)
    if r.returncode:
        raise RuntimeError(f"{' '.join(cmd[:3])}…: {r.stderr[-400:]}")
    return r.stdout + r.stderr


def video_teste(destino: Path, segundos: float = 4, som: bool = True, tamanho: str = "640x360") -> Path:
    """Um vídeo com imagem que muda (e um tom, se som=True)."""
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc2=s={tamanho}:d={segundos}:r=30"]
    if som:
        cmd += ["-f", "lavfi", "-i", f"sine=f=440:d={segundos}:sample_rate=48000"]
    cmd += ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast"]
    cmd += ["-c:a", "aac", "-shortest"] if som else []
    rodar(cmd + [str(destino)])
    return destino


def trilhas(arquivo: Path) -> dict[str, float]:
    """{"video": duração, "audio": duração}"""
    saida = rodar(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,duration", "-of", "csv=p=0", str(arquivo)])
    d = {}
    for linha in saida.split():
        tipo, _, dur = linha.partition(",")
        if tipo in ("video", "audio"):
            d[tipo] = float(dur) if dur and dur != "N/A" else 0.0
    return d


def lufs(arquivo: Path, filtro: str = "") -> float:
    saida = rodar(["ffmpeg", "-hide_banner", "-nostats", "-i", str(arquivo), "-af", f"{filtro}{',' if filtro else ''}ebur128",
                   "-f", "null", "-"])
    linhas = [l for l in saida.splitlines() if l.strip().startswith("I:")]
    return float(linhas[-1].split()[1])


def quadro_rgb(arquivo: Path, tempo: float, largura: int, altura: int) -> bytes:
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{tempo}", "-i", str(arquivo), "-frames:v", "1",
                        "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, creationflags=SEM_JANELA)
    assert len(r.stdout) == largura * altura * 3, "quadro com tamanho inesperado"
    return r.stdout


class CasoComPasta(unittest.TestCase):
    """Cada teste ganha uma pasta temporária e preferências/rascunho que não tocam nos seus."""

    def setUp(self):
        self.pasta = Path(tempfile.mkdtemp(prefix="ggtic_teste_"))
        from legendas import modelos, projeto
        self._prefs, self._rasc = modelos.ARQUIVO_PREFS, projeto.RASCUNHO
        modelos.ARQUIVO_PREFS = self.pasta / "prefs.json"
        projeto.RASCUNHO = self.pasta / "rascunho.ggtic"

    def tearDown(self):
        # espera os trabalhos de fundo (miniaturas, onda do som) desta mídia antes de apagar a pasta;
        # senão eles procuram o arquivo que acabou de sumir e o FFmpeg reclama no console
        import threading
        fim = time.monotonic() + 30
        for t in threading.enumerate():
            if t is not threading.current_thread() and any(x in t.name for x in ("_trabalho", "fazer_onda", "(rodar)")):
                t.join(max(0.0, fim - time.monotonic()))
        from legendas import modelos, projeto
        modelos.ARQUIVO_PREFS, projeto.RASCUNHO = self._prefs, self._rasc
        shutil.rmtree(self.pasta, ignore_errors=True)


class JanelaFalsa:
    """Faz o papel da janela: as caixas "abrir/salvar" devolvem o caminho que o teste escolher."""

    def __init__(self):
        self.escolha: list[str] = []

    def create_file_dialog(self, *a, **k):
        return list(self.escolha)


def ponte_de_teste():
    from legendas import ponte
    eventos: list = []
    p = ponte.Ponte()
    p._enviar = lambda tipo, **d: eventos.append((tipo, d))
    p._janela = JanelaFalsa()
    return p, eventos


def esperar_evento(eventos: list, tipo: str, segundos: float = 120) -> dict:
    fim = time.monotonic() + segundos
    while time.monotonic() < fim:
        achados = [d for t, d in eventos if t == tipo]
        if achados:
            return achados[0]
        time.sleep(0.2)
    raise AssertionError(f"o evento {tipo!r} não chegou em {segundos:.0f} s")
