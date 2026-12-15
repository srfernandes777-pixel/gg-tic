"""Descobre qual placa de vídeo o computador tem e se o FFmpeg consegue usá-la.

Funciona para qualquer pessoa que usar o programa:
  Windows:  NVIDIA → h264_nvenc     AMD → h264_amf     Intel → h264_qsv
  Linux:    NVIDIA → h264_nvenc     AMD e Intel → h264_vaapi (o caminho padrão do Linux)
Se nenhuma funcionar, a queima da legenda usa o processador (libx264).

Não basta ver o NOME da placa: o driver pode estar velho ou o FFmpeg pode não
ter suporte. Por isso fazemos um TESTE DE VERDADE: codificamos um vídeo
minúsculo (meio segundo, preto) com cada codificador e usamos o primeiro que funcionar.
"""

import glob
import os
import shutil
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


_CODIFICADORES_WINDOWS = [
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

# No Linux, AMD e Intel usam a VA-API (driver Mesa/Intel já vem no sistema). A NVIDIA usa o
# NVENC também no Linux (precisa do driver proprietário da NVIDIA).
_CODIFICADORES_LINUX = [
    _CODIFICADORES_WINDOWS[0],
    Codificador(
        "h264_vaapi", "AMD", ("amd", "radeon", "advanced micro devices", "ati "),
        [["-c:v", "h264_vaapi", "-rc_mode", "CQP", "-qp", "21"],
         ["-c:v", "h264_vaapi"]],
    ),
    Codificador(
        "h264_vaapi", "Intel", ("intel",),
        [["-c:v", "h264_vaapi", "-rc_mode", "CQP", "-qp", "21"],
         ["-c:v", "h264_vaapi"]],
    ),
]
CODIFICADORES = _CODIFICADORES_WINDOWS if sys.platform == "win32" else _CODIFICADORES_LINUX

CPU_ARGS = ["-c:v", "libx264", "-preset", "fast", "-crf", "20"]


# ------------------------------------------------------------------ VA-API (Linux)
def dispositivo_vaapi() -> str | None:
    """O "renderizador" da placa no Linux (ex.: /dev/dri/renderD128)."""
    for d in sorted(glob.glob("/dev/dri/renderD*")):
        if os.access(d, os.R_OK | os.W_OK):
            return d
    return None


def preparar_vaapi(cmd: list[str]) -> list[str]:
    """Ajusta um comando do FFmpeg que usa um codificador *_vaapi.

    A VA-API precisa de três coisas que os outros codificadores não precisam: dizer qual é a
    placa (-vaapi_device), mandar os quadros para dentro dela no fim dos filtros
    (format=nv12,hwupload) e não pedir -pix_fmt (quem decide o formato é a placa).
    Comandos sem VA-API voltam do jeito que vieram.
    """
    if not any(isinstance(x, str) and x.endswith("_vaapi") for x in cmd):
        return cmd
    disp = dispositivo_vaapi()
    if not disp:
        return cmd
    cmd = list(cmd)
    while "-pix_fmt" in cmd:                         # tira "-pix_fmt yuv420p"
        i = cmd.index("-pix_fmt")
        del cmd[i:i + 2]
    subir = "format=nv12,hwupload"
    if "-vf" in cmd:
        i = cmd.index("-vf") + 1
        cmd[i] = f"{cmd[i]},{subir}"
    elif "-filter_complex" in cmd:
        # a imagem final é o rótulo mapeado com -map "[algo]" que não é de áudio
        i = cmd.index("-filter_complex") + 1
        mapas = [j for j, x in enumerate(cmd) if x == "-map"]
        alvo = next((j + 1 for j in mapas if cmd[j + 1].startswith("[") and "a" not in cmd[j + 1].strip("[]")[:1]), None)
        if alvo is not None:
            rot = cmd[alvo]
            cmd[i] = f"{cmd[i]};{rot}{subir}[vhw]"
            cmd[alvo] = "[vhw]"
    else:
        # sem filtros: põe um logo depois da última entrada
        i = max(j for j, x in enumerate(cmd) if x == "-i") + 2
        cmd[i:i] = ["-vf", subir]
    cmd[1:1] = ["-vaapi_device", disp]               # logo depois de "ffmpeg"
    return cmd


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
_FABRICANTES_PCI = {"0x10de": "NVIDIA", "0x1002": "AMD Radeon", "0x8086": "Intel"}


def _listar_placas_linux() -> list[str]:
    """No Linux: o lspci dá o nome completo; sem ele, o código do fabricante em /sys."""
    nomes = []
    if shutil.which("lspci"):
        try:
            r = subprocess.run(["lspci"], capture_output=True, text=True, timeout=10)
            for linha in r.stdout.splitlines():
                if any(k in linha for k in ("VGA compatible", "3D controller", "Display controller")):
                    nome = linha.split(":", 2)[-1].strip()
                    # "Advanced Micro Devices, Inc. [AMD/ATI] Ellesmere [Radeon RX 470/480/570/570X/580/580X/590] (rev e7)"
                    if "[" in nome and "]" in nome:
                        dentro = nome[nome.rfind("[") + 1:nome.rfind("]")]
                        marca = "AMD" if "AMD" in nome else ("NVIDIA" if "NVIDIA" in nome else ("Intel" if "Intel" in nome else ""))
                        nome = f"{marca} {dentro}".strip()
                    nomes.append(nome)
        except Exception:                                   # noqa: BLE001
            pass
    if not nomes:
        for vendor in sorted(glob.glob("/sys/class/drm/card*/device/vendor")):
            try:
                v = open(vendor, encoding="ascii").read().strip()
                if v in _FABRICANTES_PCI and _FABRICANTES_PCI[v] not in nomes:
                    nomes.append(_FABRICANTES_PCI[v])
            except OSError:
                pass
    return nomes


def listar_placas() -> list[str]:
    """Pergunta ao sistema o nome das placas de vídeo instaladas."""
    if sys.platform.startswith("linux"):
        return _listar_placas_linux()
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
    if "/" in nome:                  # Linux: "Radeon RX 470/480/570/570X/580/580X/590" → "Radeon RX 470–590"
        partes = nome.split("/")
        nome = f"{partes[0]}–{partes[-1].split()[0]}"
    for lixo in ("(TM)", "(R)", "(tm)", "(r)", "AMD ", "NVIDIA ", "Intel ", " Series"):
        nome = nome.replace(lixo, "")
    return " ".join(nome.split())


def testar(args: list[str]) -> bool:
    """Codifica meio segundo de vídeo preto com essas opções. Funcionou?"""
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error",
           "-f", "lavfi", "-i", "color=c=black:s=320x240:r=30:d=0.5",
           "-vf", "format=yuv420p", *args, "-f", "null", "-"]
    try:
        r = subprocess.run(preparar_vaapi(cmd), capture_output=True, timeout=20, creationflags=_SEM_JANELA)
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
