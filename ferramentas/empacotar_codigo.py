"""Faz um .zip só com o código do GG-TIC, para mandar ou guardar (poucos MB).

Deixa de fora o que o próprio computador recria: o ambiente do Python (.venv, que sozinho passa de
100 MB), caches, a pasta do PyCharm, o FFmpeg baixado e o que o build gera (build, dist, instalador/Saida).
Quem receber o zip recria o ambiente com:  py -3.12 -m venv .venv  e  .venv\\Scripts\\pip install -r requirements.txt

Uso (na pasta do projeto):
  python ferramentas/empacotar_codigo.py                 → GG-TIC-<versão>-codigo.zip, na pasta de cima
  python ferramentas/empacotar_codigo.py C:\\destino.zip  → onde você escolher
"""

from __future__ import annotations

import re
import sys
import zipfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent

PASTAS_FORA = {".venv", "venv", "env", ".env", "__pycache__", ".idea", ".vscode", ".pytest_cache", ".mypy_cache",
               "build", "dist", "ffmpeg", "ffmpeg_baixado", ".git"}
CAMINHOS_FORA = {("instalador", "Saida")}
ARQUIVOS_FORA = re.compile(r"(\.pyc|\.pyo|\.spec|\.log|\.zip|\.parcial\.mp4)$|^(\.temp_.*_16k\.wav|_legenda_temp\.ass|log_teste\.txt)$", re.I)


def fica_de_fora(rel: Path) -> bool:
    partes = rel.parts
    if any(p in PASTAS_FORA for p in partes[:-1]) or (rel.is_dir() and rel.name in PASTAS_FORA):
        return True
    if any(partes[:len(c)] == c for c in CAMINHOS_FORA):
        return True
    return bool(ARQUIVOS_FORA.search(rel.name))


def versao() -> str:
    m = re.search(r'^VERSAO = "([^"]+)"', (RAIZ / "legendas" / "config.py").read_text(encoding="utf-8"), re.M)
    return m.group(1) if m else "x"


def empacotar(destino: Path) -> tuple[int, int]:
    n, total = 0, 0
    with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for arq in sorted(RAIZ.rglob("*")):
            rel = arq.relative_to(RAIZ)
            if not arq.is_file() or fica_de_fora(rel) or arq.resolve() == destino.resolve():
                continue
            z.write(arq, Path("GG-TIC") / rel)
            n += 1
            total += arq.stat().st_size
    return n, total


if __name__ == "__main__":
    destino = Path(sys.argv[1]) if len(sys.argv) > 1 else RAIZ.parent / f"GG-TIC-{versao()}-codigo.zip"
    n, total = empacotar(destino)
    print(f"{destino}\n{n} arquivos · {total / 1e6:.1f} MB de código → zip com {destino.stat().st_size / 1e6:.1f} MB")
