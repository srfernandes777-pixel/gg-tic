"""GG-TIC — ponto de entrada. No PyCharm, é este arquivo que você roda (botão ▶).

Ele abre uma janela que mostra a página  interface/index.html
e liga essa página ao Python através da Ponte (legendas/ponte.py).

Também funciona empacotado como GG-TIC.exe (ver construir_exe.py).
Para conferir se um .exe gerado está completo:   GG-TIC.exe --verificar
"""

import multiprocessing
import os
import sys
from pathlib import Path

# Privacidade: a biblioteca que baixa os modelos (Hugging Face) não manda estatísticas de uso.
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
os.environ.setdefault("DO_NOT_TRACK", "1")

import webview

from legendas import config, diagnostico, trabalhador
from legendas.ponte import Ponte

# Onde estão os arquivos do programa (interface, ícone, fontes):
#  - rodando pelo Python: a pasta deste arquivo;
#  - empacotado pelo PyInstaller: a pasta interna do .exe (sys._MEIPASS).
EMPACOTADO = getattr(sys, "frozen", False)
PASTA = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
PASTA_DO_EXE = Path(sys.executable).parent if EMPACOTADO else PASTA
ICONE = PASTA / "recursos" / "gg-tic.ico"


def ffmpeg_junto() -> None:
    """Se o instalador trouxe o FFmpeg junto (pasta "ffmpeg" ao lado do .exe),
    ele é usado primeiro. Assim o programa funciona mesmo sem o FFmpeg instalado."""
    pasta = PASTA_DO_EXE / "ffmpeg"
    if (pasta / "ffmpeg.exe").exists() or (pasta / "ffmpeg").exists():
        os.environ["PATH"] = str(pasta) + os.pathsep + os.environ.get("PATH", "")


def identidade_no_windows() -> None:
    """Faz o Windows tratar o GG-TIC como um programa próprio, e não como "Python".

    Sem isso, a barra de tarefas mostra o ícone do Python e agrupa a janela
    junto com outros scripts.
    """
    if sys.platform == "win32":
        try:
            import ctypes
            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(config.APP_ID)
        except Exception:
            pass


def verificar() -> int:
    """Confere se tudo que o programa precisa está presente. Grava o resultado em
    verificacao.txt (na pasta do diagnóstico) e abre o arquivo. Devolve 0 se OK."""
    import importlib
    import shutil

    linhas, falhas = [], 0

    def item(ok: bool, texto: str) -> None:
        nonlocal falhas
        falhas += not ok
        linhas.append(f"[{'OK ' if ok else 'FALTA'}] {texto}")

    linhas.append(f"GG-TIC — verificação ({'empacotado' if EMPACOTADO else 'pelo Python'})")
    linhas.append(f"Pasta do programa: {PASTA}")
    for rel in ("interface/index.html", "interface/app.js", "interface/estilo.css", "interface/fontes/fontes.css",
                "interface/imagens/logo.png", "recursos/gg-tic.ico", "LICENSE", "PRIVACIDADE.md", "TERCEIROS.md"):
        item((PASTA / rel).exists(), rel)
    from legendas import estilos
    for e in estilos.ESTILOS:
        item(any(e.pasta_fonte.glob("*.ttf")), f"fonte do estilo {e.nome} ({e.pasta_fonte.name})")
    for modulo in ("webview", "srt", "numpy", "faster_whisper", "ctranslate2", "onnxruntime", "huggingface_hub"):
        try:
            importlib.import_module(modulo)
            item(True, f"biblioteca {modulo}")
        except Exception as exc:
            item(False, f"biblioteca {modulo}: {exc}")
    try:                                           # opcional: sem ele o indicador usa o próprio Windows
        importlib.import_module("psutil")
        print("[OK ] biblioteca psutil (indicador de CPU e RAM)")
    except Exception:
        print("[ i ] psutil não instalado (opcional): python -m pip install psutil")
    try:
        import faster_whisper
        vad = Path(faster_whisper.__file__).parent / "assets"
        item(any(vad.glob("*.onnx")), "filtro de silêncio do Whisper (silero_vad .onnx)")
    except Exception:
        item(False, "filtro de silêncio do Whisper")
    try:
        item(trabalhador.obter().ping(), "processo separado do Whisper (transcrição e Cancelar)")
    except Exception as exc:
        item(False, f"processo separado do Whisper: {exc}")
    finally:
        trabalhador.obter().encerrar()
    item(bool(shutil.which("ffmpeg") and shutil.which("ffprobe")),
         f"FFmpeg ({shutil.which('ffmpeg') or 'não encontrado: instale ou use o instalador com FFmpeg'})")
    linhas.append("")
    linhas.append("TUDO CERTO." if not falhas else f"{falhas} item(ns) faltando.")

    texto = "\n".join(linhas)
    destino = diagnostico.PASTA / "verificacao.txt"
    try:
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_text(texto, encoding="utf-8")
    except OSError:
        pass
    print(texto)
    if sys.platform == "win32" and EMPACOTADO and not os.environ.get("GG_TIC_CI"):
        os.startfile(destino)          # no .exe não há terminal: abre o resultado no Bloco de Notas
    return 0 if not falhas else 1


if __name__ == "__main__":
    multiprocessing.freeze_support()   # necessário para o processo do Whisper (e para o .exe)
    diagnostico.configurar()           # liga o registro de diagnóstico (gg-tic.log)
    ffmpeg_junto()

    if "--verificar" in sys.argv:
        sys.exit(verificar())

    identidade_no_windows()
    ponte = Ponte()
    janela = webview.create_window(
        title=config.NOME_PROGRAMA,   # o nome que aparece na barra da janela
        url=str(PASTA / "interface" / "index.html"),
        js_api=ponte,                 # tudo que é público na Ponte vira pywebview.api.* no JS
        width=1360,                   # cabe o editor em duas colunas (prévia + falas)
        height=980,
        min_size=(980, 720),
        background_color="#14110F",   # mesma cor do fundo: evita um "flash" branco ao abrir
        maximized=True,               # abre ocupando a tela toda (F11: tela cheia, sem a barra)
    )
    ponte._conectar(janela)

    # debug=True abre as Ferramentas do Desenvolvedor (F12): ótimo para aprender e achar erros.
    # Quando estiver tudo pronto, deixe False.
    # O "navegador" da janela (WebView2) guarda seus arquivos numa pasta fixa do GG-TIC.
    # Sem isso, o pywebview cria uma pasta temporária a cada abertura e tenta apagá-la ao
    # fechar; às vezes o WebView2 ainda está segurando um arquivo e aparece o aviso
    # "Failed to delete user data folder" (inofensivo, mas feio).
    pasta_janela = diagnostico.PASTA / "janela"
    pasta_janela.mkdir(parents=True, exist_ok=True)
    webview.start(debug=False, icon=str(ICONE), private_mode=False, storage_path=str(pasta_janela))
    trabalhador.obter().encerrar()     # garante que o processo do Whisper não fique para trás
