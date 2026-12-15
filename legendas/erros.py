"""Transforma erros técnicos em mensagens que dá para entender, com uma dica do que fazer.

Em vez de  "Subtitle.__init__() got an unexpected keyword argument..."  a tela
mostra algo como:
    título:   "Este vídeo não tem áudio"
    mensagem: "Não há fala para transcrever."
    dica:     "Confira se o arquivo certo foi escolhido."

O erro técnico completo continua indo para o gg-tic.log (ver diagnostico.py).
"""

import sys
import errno
import subprocess


class ProblemaConhecido(Exception):
    """Um problema que sabemos explicar. Pode ser lançado em qualquer lugar do programa."""

    def __init__(self, titulo: str, mensagem: str, dica: str = ""):
        super().__init__(mensagem)
        self.titulo, self.mensagem, self.dica = titulo, mensagem, dica

    def para_tela(self) -> dict:
        return {"titulo": self.titulo, "mensagem": self.mensagem, "dica": self.dica}


DICA_DIAGNOSTICO = "Os detalhes técnicos estão no registro de diagnóstico (botão “Abrir diagnóstico”)."


def _do_ffmpeg(stderr: str) -> ProblemaConhecido | None:
    s = (stderr or "").lower()
    if "no space left" in s:
        return ProblemaConhecido("Disco cheio", "Acabou o espaço no disco durante o processamento.",
                                 "Libere espaço na unidade do vídeo e tente de novo.")
    if "permission denied" in s:
        return ProblemaConhecido("Arquivo em uso ou protegido",
                                 "O FFmpeg não conseguiu gravar o arquivo de saída.",
                                 "Feche o vídeo legendado se ele estiver aberto num player e tente de novo.")
    if "moov atom not found" in s:
        return ProblemaConhecido("Gravação incompleta",
                                 "Este vídeo parece ter sido interrompido no meio da gravação.",
                                 "Tente regravar ou recuperar o arquivo com outro programa.")
    if "invalid data found" in s or "could not find codec parameters" in s:
        return ProblemaConhecido("Vídeo ilegível", "Este arquivo parece corrompido ou num formato estranho.",
                                 "Tente abrir no VLC. Se abrir lá, exporte de novo como .mp4.")
    if "does not contain any stream" in s or "output file #0 does not contain" in s:
        return ProblemaConhecido("Vídeo sem conteúdo", "O FFmpeg não encontrou vídeo nem áudio neste arquivo.",
                                 "Confira se o arquivo certo foi escolhido.")
    return None


def traduzir(exc: BaseException) -> ProblemaConhecido:
    """Recebe qualquer erro e devolve um ProblemaConhecido."""
    if isinstance(exc, ProblemaConhecido):
        return exc

    texto = str(exc)
    minusculo = texto.lower()

    if isinstance(exc, ModuleNotFoundError) or "no module named" in minusculo:
        import re
        nome = re.search(r"no module named '([^']+)'", minusculo)
        modulo = nome.group(1).split(".")[0] if nome else "uma biblioteca"
        return ProblemaConhecido("Falta instalar uma parte do programa",
                                 f"A biblioteca “{modulo}” não está instalada neste Python.",
                                 "No terminal do PyCharm (com o .venv ativo): python -m pip install -r requirements.txt "
                                 "— depois abra o GG-TIC de novo.")

    if isinstance(exc, FileNotFoundError) and ("ffmpeg" in minusculo or "ffprobe" in minusculo
                                               or getattr(exc, "filename", None) in ("ffmpeg", "ffprobe")):
        return ProblemaConhecido("FFmpeg não encontrado",
                                 "O programa precisa do FFmpeg para ler e gravar vídeos.",
                                 ("No terminal: sudo apt install ffmpeg — depois feche e abra o GG-TIC."
                                  if sys.platform.startswith("linux") else
                                  "No terminal: winget install Gyan.FFmpeg — depois feche e abra o GG-TIC."))

    if isinstance(exc, subprocess.CalledProcessError):
        p = _do_ffmpeg(exc.stderr if isinstance(exc.stderr, str) else "")
        return p or ProblemaConhecido("O FFmpeg falhou", "Não foi possível processar o vídeo.", DICA_DIAGNOSTICO)

    if isinstance(exc, PermissionError):
        return ProblemaConhecido("Arquivo em uso ou protegido",
                                 f"Não foi possível gravar: {getattr(exc, 'filename', '') or 'um arquivo'}.",
                                 "Se o .srt ou o vídeo estiver aberto em outro programa, feche e tente de novo.")

    if isinstance(exc, OSError) and exc.errno == errno.ENOSPC:
        return ProblemaConhecido("Disco cheio", "Acabou o espaço no disco.",
                                 "Libere espaço na unidade do vídeo e tente de novo.")

    if isinstance(exc, MemoryError) or "out of memory" in minusculo or "bad_alloc" in minusculo:
        return ProblemaConhecido("Faltou memória", "O computador ficou sem memória para transcrever.",
                                 "Feche outros programas ou use o modelo Base, que é mais leve.")

    if any(t in minusculo for t in ("huggingface", "connection", "max retries", "getaddrinfo",
                                    "name resolution", "timed out", "localentrynotfound", "offline")):
        return ProblemaConhecido("Sem internet para baixar o modelo",
                                 "Na primeira vez com cada modelo, o programa precisa baixá-lo (Small: ~500 MB).",
                                 "Conecte-se à internet e tente de novo. Depois disso, funciona offline.")

    return ProblemaConhecido("Algo inesperado aconteceu", texto or exc.__class__.__name__, DICA_DIAGNOSTICO)
