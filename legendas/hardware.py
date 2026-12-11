"""Descobre qual placa de vídeo o computador tem e se o FFmpeg consegue usá-la.

Funciona para qualquer pessoa que usar o programa:
  NVIDIA → h264_nvenc     AMD → h264_amf     Intel → h264_qsv
Se nenhuma funcionar, a queima da legenda usa o processador (libx264).

Não basta ver o NOME da placa: o driver pode estar velho ou o FFmpeg pode não
ter suporte. Por isso fazemos um TESTE DE VERDADE: codificamos um vídeo
minúsculo (meio segundo, preto) com cada codificador e usamos o primeiro que funcionar.
"""

import subprocess
import sys
import threading
from dataclasses import dataclass, field

_SEM_JANELA = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0


@dataclass
class Codificador:
    id: str                    # nome no FFmpeg
    fabricante: str            # para mostrar na tela
    palavras: tuple            # como reconhecer a placa pelo nome
    variantes: list            # opções do FFmpeg, da melhor para a mais simples


CODIFICADORES = [
    Codificador(
        "h264_nvenc", "NVIDIA", ("nvidia", "geforce", "quadro", "rtx", "gtx"),
        [["-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", "21", "-b:v", "0"],
         ["-c:v", "h264_nvenc"]],
    ),
    Codificador(
        "h264_amf", "AMD", ("amd", "radeon"),
        [["-c:v", "h264_amf", "-quality", "balanced", "-rc", "vbr_peak", "-b:v", "10M", "-maxrate", "15M"],
         ["-c:v", "h264_amf", "-quality", "balanced"],
         ["-c:v", "h264_amf"]],
    ),
    Codificador(
        "h264_qsv", "Intel", ("intel",),
        [["-c:v", "h264_qsv", "-preset", "medium", "-global_quality", "22"],
         ["-c:v", "h264_qsv"]],
    ),
]

CPU_ARGS = ["-c:v", "libx264", "-preset", "fast", "-crf", "20"]


@dataclass
class Resultado:
    placas: list = field(default_factory=list)   # nomes de todas as placas encontradas
    nome: str | None = None                       # placa que será usada (nome curto)
    fabricante: str | None = None
    args: list | None = None                      # opções do FFmpeg para essa placa

    @property
    def tem_gpu(self) -> bool:
        return self.args is not None

    def para_tela(self) -> dict:
        return {"tem_gpu": self.tem_gpu, "nome": self.nome, "fabricante": self.fabricante,
                "placas": self.placas}


# ---------------------------------------------------------------- detecção
def listar_placas() -> list[str]:
    """Pergunta ao Windows o nome das placas de vídeo instaladas."""
    if sys.platform != "win32":
        return []
    try:
        r = subprocess.run(
            ["powershell", "-NoProfile", "-Command",
             "Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name"],
            capture_output=True, text=True, timeout=15, creationflags=_SEM_JANELA,
        )
        return [linha.strip() for linha in r.stdout.splitlines() if linha.strip()]
    except Exception:
        return []


def nome_curto(nome: str) -> str:
    """'AMD Radeon RX 580 Series' → 'Radeon RX 580'."""
    for lixo in ("(TM)", "(R)", "(tm)", "(r)", "AMD ", "NVIDIA ", "Intel ", " Series"):
        nome = nome.replace(lixo, "")
    return " ".join(nome.split())


def testar(args: list[str]) -> bool:
    """Codifica meio segundo de vídeo preto com essas opções. Funcionou?"""
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error",
           "-f", "lavfi", "-i", "color=c=black:s=320x240:r=30:d=0.5",
           "-vf", "format=yuv420p", *args, "-f", "null", "-"]
    try:
        r = subprocess.run(cmd, capture_output=True, timeout=20, creationflags=_SEM_JANELA)
        return r.returncode == 0
    except Exception:
        return False


def detectar() -> Resultado:
    placas = listar_placas()
    texto = " ".join(placas).lower()

    # Testa primeiro os fabricantes cujas placas existem no PC;
    # se não soubermos os nomes, testa todos.
    if placas:
        candidatos = [c for c in CODIFICADORES if any(p in texto for p in c.palavras)]
    else:
        candidatos = list(CODIFICADORES)

    for cod in candidatos:
        for variante in cod.variantes:
            if testar(variante):
                placa = next((p for p in placas if any(w in p.lower() for w in cod.palavras)), None)
                return Resultado(placas=placas, nome=nome_curto(placa) if placa else cod.fabricante,
                                 fabricante=cod.fabricante, args=variante)
    return Resultado(placas=placas)


# --------------------------------------------- detecção em segundo plano
# A detecção leva alguns segundos. Ela roda numa thread logo que o programa
# abre; quem precisar do resultado espera por ele com obter().
_resultado: Resultado | None = None
_pronto = threading.Event()
_iniciada = False


def iniciar_deteccao(ao_terminar=None) -> None:
    global _iniciada
    _iniciada = True

    def trabalho():
        global _resultado
        try:
            _resultado = detectar()
        except Exception:
            _resultado = Resultado()
        _pronto.set()
        if ao_terminar:
            ao_terminar(_resultado)
    threading.Thread(target=trabalho, daemon=True).start()


def obter(timeout: float = 90) -> Resultado:
    """Devolve o resultado (espera a detecção terminar, se ainda estiver rodando)."""
    global _resultado
    if not _iniciada and not _pronto.is_set():
        _resultado = detectar()          # ninguém pediu antes: detecta agora mesmo
        _pronto.set()
    if not _pronto.wait(timeout):
        return Resultado()
    return _resultado or Resultado()


if __name__ == "__main__":
    # Teste rápido: rode  python -m legendas.hardware  na pasta do projeto
    r = detectar()
    print("Placas encontradas:", r.placas or "nenhuma (ou não foi possível listar)")
    print("Vai usar:", f"{r.nome} ({r.fabricante})" if r.tem_gpu else "o processador (libx264)")
    if r.tem_gpu:
        print("Opções do FFmpeg:", " ".join(r.args))
