"""Cria um atalho do GG-TIC na Área de Trabalho, com o ícone da logo.

Rode UMA VEZ, pelo PyCharm (botão ▶) ou no terminal:
    python criar_atalho.py

O atalho abre o programa SEM a janela preta do terminal (usa o pythonw.exe
do mesmo ambiente em que você rodou este script, então as bibliotecas instaladas
continuam valendo).
"""

import subprocess
import sys
from pathlib import Path

PASTA = Path(__file__).resolve().parent


def pythonw() -> Path:
    """O 'python sem janela', na mesma pasta do Python atual (inclusive dentro do .venv)."""
    atual = Path(sys.executable)
    candidato = atual.with_name("pythonw.exe")
    return candidato if candidato.exists() else atual


def criar() -> None:
    if sys.platform != "win32":
        print("Este script só funciona no Windows.")
        return

    alvo = pythonw()
    script = PASTA / "main.py"
    icone = PASTA / "recursos" / "gg-tic.ico"

    # O PowerShell sabe criar atalhos (.lnk) e achar a Área de Trabalho certa,
    # inclusive quando ela está dentro do OneDrive.
    def aspas(caminho: Path) -> str:
        return str(caminho).replace("'", "''")

    comando = f"""
$desktop = [Environment]::GetFolderPath('Desktop')
$atalho = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $desktop 'GG-TIC.lnk'))
$atalho.TargetPath = '{aspas(alvo)}'
$atalho.Arguments = '"{aspas(script)}"'
$atalho.WorkingDirectory = '{aspas(PASTA)}'
$atalho.IconLocation = '{aspas(icone)},0'
$atalho.Description = 'GG-TIC — Gerador de Legendas'
$atalho.Save()
Write-Output (Join-Path $desktop 'GG-TIC.lnk')
"""
    resultado = subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", comando],
        capture_output=True, text=True,
    )
    if resultado.returncode == 0:
        print("Atalho criado em:", resultado.stdout.strip())
    else:
        print("Não consegui criar o atalho:\n", resultado.stderr)


if __name__ == "__main__":
    criar()
