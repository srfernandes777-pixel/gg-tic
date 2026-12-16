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
PASTA = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))   # = config.PASTA_BASE
PASTA_DO_EXE = Path(sys.executable).parent if EMPACOTADO else PASTA
ICONE = PASTA / "recursos" / ("gg-tic.ico" if sys.platform == "win32" else "gg-tic.png")
LINUX = sys.platform.startswith("linux")


def ffmpeg_junto() -> None:
    """Se o instalador trouxe o FFmpeg junto (pasta "ffmpeg" ao lado do .exe),
    ele é usado primeiro. Assim o programa funciona mesmo sem o FFmpeg instalado."""
    pasta = PASTA_DO_EXE / "ffmpeg"
    if (pasta / "ffmpeg.exe").exists() or (pasta / "ffmpeg").exists():
        os.environ["PATH"] = str(pasta) + os.pathsep + os.environ.get("PATH", "")


def tipos_de_arquivo() -> None:
    """Garante o tipo certo (MIME) de cada arquivo da interface.

    O servidor interno do pywebview pergunta ao Windows o tipo de cada arquivo, e o Windows
    responde pelo registro. Em alguns PCs algum programa trocou o ".css" para "text/plain":
    aí o WebView2 IGNORA a folha de estilo inteira e a tela aparece crua (fundo branco, letra
    padrão). Fixar os tipos aqui deixa o GG-TIC imune a isso.
    """
    import mimetypes
    mimetypes.init()
    for ext, tipo in ((".html", "text/html"), (".css", "text/css"), (".js", "text/javascript"),
                      (".mjs", "text/javascript"), (".json", "application/json"), (".svg", "image/svg+xml"),
                      (".png", "image/png"), (".jpg", "image/jpeg"), (".webp", "image/webp"),
                      (".ico", "image/x-icon"), (".woff2", "font/woff2"), (".woff", "font/woff"),
                      (".ttf", "font/ttf"), (".otf", "font/otf")):
        mimetypes.add_type(tipo, ext)


def limpar_cache_da_janela(pasta_janela: Path) -> None:
    """Apaga o cache de páginas do WebView2 quando a interface mudou.

    A janela guarda os arquivos dela numa pasta fixa (para lembrar preferências). Depois de
    atualizar o programa, o WebView2 podia reaproveitar o CSS/JS VELHO do cache e misturar com o
    HTML novo, quebrando a tela. Aqui a "assinatura" da interface (versão + tamanho e data de cada
    arquivo) é comparada com a da última abertura; se mudou, só o cache é apagado (as preferências
    guardadas pela página ficam).
    """
    import hashlib
    import shutil
    h = hashlib.sha1(config.VERSAO.encode())
    for arq in sorted((PASTA / "interface").rglob("*")):
        if arq.is_file() and arq.suffix.lower() in (".html", ".css", ".js", ".woff2", ".png", ".svg"):
            st = arq.stat()
            h.update(f"{arq.relative_to(PASTA)}|{st.st_size}|{int(st.st_mtime)}".encode())
    assinatura = h.hexdigest()
    marca = pasta_janela / "interface.assinatura"
    try:
        if marca.exists() and marca.read_text(encoding="utf-8").strip() == assinatura:
            return
    except OSError:
        pass
    perfil = pasta_janela / "EBWebView" / "Default"         # Windows (WebView2)
    for nome in ("Cache", "Code Cache", "GPUCache"):
        shutil.rmtree(perfil / nome, ignore_errors=True)
    shutil.rmtree(pasta_janela / "cache", ignore_errors=True)  # Linux (WebKitGTK)
    try:
        marca.write_text(assinatura, encoding="utf-8")
    except OSError:
        pass


def identidade_no_linux() -> None:
    """Nome do programa para o GNOME/Cinnamon/KDE: casa a janela com o atalho do menu (gg-tic.desktop)."""
    try:
        import gi
        from gi.repository import GLib
        GLib.set_prgname("gg-tic")
        GLib.set_application_name(config.NOME_PROGRAMA)
    except Exception:                                   # noqa: BLE001
        pass


def permitir_microfone_no_linux(janela) -> None:
    """O WebKitGTK nega o microfone se ninguém responder ao pedido. Aqui o GG-TIC responde "sim"
    só para o microfone (gravar narração) e a lista de microfones; o resto continua negado."""
    try:
        import gi
        gi.require_version("WebKit2", "4.1")
        from gi.repository import GLib, WebKit2
    except Exception:                                   # noqa: BLE001
        return

    def ao_pedir(_view, pedido) -> bool:
        if isinstance(pedido, (WebKit2.UserMediaPermissionRequest, WebKit2.DeviceInfoPermissionRequest)):
            pedido.allow()
            return True
        return False

    def ligar() -> bool:
        view = getattr(janela.native, "webview", None)
        if view is not None:
            view.connect("permission-request", ao_pedir)
        return False                                    # roda uma vez só
    GLib.idle_add(ligar)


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
    import mimetypes
    tipos_de_arquivo()
    item(mimetypes.guess_type("a.css")[0] == "text/css" and mimetypes.guess_type("a.js")[0] == "text/javascript",
         "tipos de arquivo da interface (.css e .js)")
    from legendas import blindagem, config as cfg, estilos
    item(cfg.PASTA_BASE.resolve() == PASTA.resolve(), "caminho dos recursos (config.recurso)")
    for d in ("pt", "en", "es"):
        item(cfg.recurso("legendas", "dicionarios", f"{d}.txt").exists(), f"dicionário {d}")
    try:
        blindagem.conferir_pasta_gravavel(blindagem.PASTA_TEMP)
        item(True, f"pasta temporária ({blindagem.PASTA_TEMP})")
    except Exception:                                    # noqa: BLE001
        item(False, f"pasta temporária ({blindagem.PASTA_TEMP}) não aceita gravar")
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
    janela.events.loaded += lambda: diagnostico.log.info("Janela pronta (%s)", sys.platform)

    # debug=True abre as Ferramentas do Desenvolvedor (F12): ótimo para aprender e achar erros.
    # Quando estiver tudo pronto, deixe False.
    # O "navegador" da janela (WebView2) guarda seus arquivos numa pasta fixa do GG-TIC.
    # Sem isso, o pywebview cria uma pasta temporária a cada abertura e tenta apagá-la ao
    # fechar; às vezes o WebView2 ainda está segurando um arquivo e aparece o aviso
    # "Failed to delete user data folder" (inofensivo, mas feio).
    pasta_janela = diagnostico.PASTA / "janela"
    pasta_janela.mkdir(parents=True, exist_ok=True)
    tipos_de_arquivo()
    limpar_cache_da_janela(pasta_janela)
    from legendas import blindagem
    blindagem.limpar_em_segundo_plano()      # sobras de tarefas interrompidas e caches velhos da pasta temporária
    if LINUX:
        identidade_no_linux()
        janela.events.shown += lambda: permitir_microfone_no_linux(janela)
    # No Linux, a janela é a do GTK (WebKitGTK): é ela que toca vídeo H.264 pelo GStreamer do sistema.
    # (A alternativa, o Qt, vem sem os codecs de vídeo comuns.)
    extra = {"gui": "gtk"} if LINUX else {}
    webview.start(debug=os.environ.get("GG_TIC_DEBUG") == "1", icon=str(ICONE), private_mode=False,
                  storage_path=str(pasta_janela), **extra)
    trabalhador.obter().encerrar()     # garante que o processo do Whisper não fique para trás
    if sys.platform == "win32":
        # Sai na hora, sem a "faxina" final do Python: alguma linha de fundo (miniaturas,
        # indicador de CPU) ainda podia chamar a janela .NET já desmontada e imprimir
        # "InvalidAsynchronousStateException" no terminal. Os registros são salvos antes.
        import logging
        logging.shutdown()
        sys.stdout.flush() if sys.stdout else None
        os._exit(0)
