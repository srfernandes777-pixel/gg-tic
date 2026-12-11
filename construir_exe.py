"""Gera o GG-TIC.exe (com o PyInstaller), pronto para virar instalador.

Como usar (no terminal do PyCharm, dentro da pasta do projeto):

    pip install pyinstaller
    python construir_exe.py                      # só o programa
    python construir_exe.py --com-ffmpeg         # leva junto o FFmpeg instalado neste PC
    python construir_exe.py --ffmpeg-pasta C:\ff\bin   # leva o FFmpeg de uma pasta escolhida

O jeito mais fácil de gerar TUDO (programa + instalador + .zip + SHA-256) é o
construir_tudo.bat (no seu PC) ou publicar uma tag no GitHub (o GitHub Actions faz sozinho).

O resultado fica em  dist/GG-TIC/  (a pasta inteira é o programa).
Teste com:  dist/GG-TIC/GG-TIC.exe --verificar
Depois, para criar o instalador, abra  instalador/GG-TIC.iss  no Inno Setup e clique em Compile.

Por que "uma pasta" e não "um arquivo só" (--onefile)? Abre muito mais rápido
(não precisa descompactar ~300 MB a cada vez) e o processo separado do Whisper
funciona de forma mais confiável.
"""

import os
import shutil
import subprocess
import sys
from pathlib import Path

PASTA = Path(__file__).resolve().parent
SEP = ";" if os.name == "nt" else ":"      # separador do --add-data (Windows usa ;)
DOCUMENTOS = ("LICENSE", "PRIVACIDADE.md", "TERCEIROS.md")


def versao() -> str:
    for linha in (PASTA / "legendas" / "config.py").read_text(encoding="utf-8").splitlines():
        if linha.startswith("VERSAO"):
            return linha.split("=", 1)[1].strip().strip('"').strip("'")
    return "0.0.0"


def arquivo_de_versao() -> Path:
    """Os "Detalhes" do GG-TIC.exe no Windows (nome do produto, versão, autor).
    A assinatura digital (SignPath) exige que nome e versão sejam sempre estes."""
    v = versao()
    n = [int(x) for x in (v.split(".") + ["0", "0", "0"])[:4] if x.isdigit()] + [0, 0, 0, 0]
    tupla = tuple(n[:4])
    texto = f"""VSVersionInfo(
  ffi=FixedFileInfo(filevers={tupla}, prodvers={tupla}, mask=0x3f, flags=0x0, OS=0x40004,
                    fileType=0x1, subtype=0x0, date=(0, 0)),
  kids=[
    StringFileInfo([StringTable('041604B0', [
      StringStruct('CompanyName', 'GGPD - Daniel Alves Fernandes'),
      StringStruct('FileDescription', 'GG-TIC - legendas e edição de vídeo'),
      StringStruct('FileVersion', '{v}'),
      StringStruct('InternalName', 'GG-TIC'),
      StringStruct('LegalCopyright', 'Copyright (C) 2026 Daniel Alves Fernandes. Licença GPL-3.0.'),
      StringStruct('OriginalFilename', 'GG-TIC.exe'),
      StringStruct('ProductName', 'GG-TIC'),
      StringStruct('ProductVersion', '{v}')])]),
    VarFileInfo([VarStruct('Translation', [0x0416, 1200])])
  ]
)
"""
    destino = PASTA / "build" / "versao_exe.txt"
    destino.parent.mkdir(exist_ok=True)
    destino.write_text(texto, encoding="utf-8")
    return destino


def principal() -> int:
    try:
        import PyInstaller  # noqa: F401
    except ImportError:
        print("Instale antes:  pip install pyinstaller")
        return 1

    dados = [
        ("interface", "interface"),
        ("recursos", "recursos"),
        ("legendas/fontes_legenda", "legendas/fontes_legenda"),
        ("legendas/dicionarios", "legendas/dicionarios"),      # corretor ortográfico
    ]
    cmd = [
        sys.executable, "-m", "PyInstaller", "main.py",
        "--name", "GG-TIC",
        "--noconfirm", "--clean",
        "--windowed",                                   # sem a janela preta do terminal
        "--icon", str(PASTA / "recursos" / "gg-tic.ico"),
        "--version-file", str(arquivo_de_versao()),
        # bibliotecas com arquivos extras (DLLs, modelos pequenos, scripts da janela)
        "--collect-all", "webview",
        "--collect-all", "clr_loader",
        "--collect-all", "pythonnet",
        "--collect-data", "faster_whisper",             # o filtro de silêncio (silero_vad .onnx)
        "--collect-binaries", "ctranslate2",
        "--collect-binaries", "onnxruntime",
        "--collect-data", "tokenizers",
        "--hidden-import", "psutil",                    # indicador de CPU e RAM
        # a interface antiga (Tkinter) não vai no .exe
        "--exclude-module", "customtkinter",
        "--exclude-module", "legendas.interface",
    ]
    # Bibliotecas que o GG-TIC NÃO usa, mas que às vezes entram "de carona" se estiverem
    # instaladas no Python (deixam o programa maior e mais lento para abrir)
    for sobra in ("pkg_resources", "scipy", "matplotlib", "pandas", "IPython", "pytest", "torch",
                  "tensorflow", "PIL", "cv2", "tkinter"):
        cmd += ["--exclude-module", sobra]
    for origem, destino in dados:
        cmd += ["--add-data", f"{PASTA / origem}{SEP}{destino}"]
    for doc in DOCUMENTOS:                             # licença e privacidade (a janela "Sobre" abre)
        cmd += ["--add-data", f"{PASTA / doc}{SEP}."]

    print("Gerando o GG-TIC.exe… (leva alguns minutos)\n")
    r = subprocess.run(cmd, cwd=PASTA)
    if r.returncode != 0:
        print("\nO PyInstaller falhou. Veja as mensagens acima.")
        return r.returncode

    saida = PASTA / "dist" / "GG-TIC"
    for doc in DOCUMENTOS:                             # também à vista, ao lado do .exe
        shutil.copy2(PASTA / doc, saida / (doc if doc != "LICENSE" else "LICENSE.txt"))

    origem_ff = None
    if "--ffmpeg-pasta" in sys.argv:
        origem_ff = Path(sys.argv[sys.argv.index("--ffmpeg-pasta") + 1])
    if "--com-ffmpeg" in sys.argv or origem_ff:
        pasta_ff = saida / "ffmpeg"
        pasta_ff.mkdir(exist_ok=True)
        for prog in ("ffmpeg", "ffprobe"):
            nome = prog + (".exe" if os.name == "nt" else "")
            achado = str(origem_ff / nome) if origem_ff and (origem_ff / nome).exists() else shutil.which(prog)
            if achado:
                shutil.copy2(achado, pasta_ff)
                print(f"Copiado: {achado}")
            else:
                print(f"Aviso: {prog} não encontrado neste PC; o instalador vai sem ele.")

    print(f"\nPronto! Programa em: {saida}")
    print(f"Teste:   \"{saida / ('GG-TIC.exe' if os.name == 'nt' else 'GG-TIC')}\" --verificar")
    print("Instalador: abra instalador/GG-TIC.iss no Inno Setup e clique em Compile.")
    return 0


if __name__ == "__main__":
    sys.exit(principal())
