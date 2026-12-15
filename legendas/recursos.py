"""Desempenho: o indicador de CPU/GPU/RAM e o "modo leve" para computadores mais fracos.

- CPU e RAM: pelo psutil (se faltar, usa as funções do próprio Windows).
- GPU no Windows: pelos contadores de desempenho (os mesmos do Gerenciador de Tarefas),
  lidos por UM PowerShell que fica aberto em segundo plano (não abre um a cada leitura).
- GPU no Linux: AMD pelo próprio driver (/sys/class/drm/.../gpu_busy_percent),
  NVIDIA pelo nvidia-smi. Intel não informa: a tela mostra "—".
"""

from __future__ import annotations

import ctypes
import logging
import os
import subprocess
import sys
import threading
import time

from . import modelos

registro = logging.getLogger(__name__)

try:
    import psutil                                  # type: ignore
except Exception:                                  # noqa: BLE001
    psutil = None

PADRAO = {"modo": "auto", "proxy": "auto", "indicador": True}
MODOS = ("auto", "leve", "normal")
PROXIES = ("auto", "sempre", "nunca")


# ======================================================== preferências
def ler_desempenho() -> dict:
    d = {**PADRAO, **(modelos._ler_prefs().get("desempenho") or {})}
    if d["modo"] not in MODOS:
        d["modo"] = "auto"
    if d["proxy"] not in PROXIES:
        d["proxy"] = "auto"
    d["indicador"] = bool(d["indicador"])
    d["efetivo"] = modo_efetivo(d["modo"])
    d["maquina"] = maquina()
    return d


def gravar_desempenho(novo: dict) -> dict:
    prefs = modelos._ler_prefs()
    atual = {**PADRAO, **(prefs.get("desempenho") or {})}
    for k in PADRAO:
        if k in (novo or {}):
            atual[k] = novo[k]
    prefs["desempenho"] = {k: atual[k] for k in PADRAO}
    modelos._gravar_prefs(prefs)
    return ler_desempenho()


def maquina() -> dict:
    return {"nucleos": os.cpu_count() or 0, "ram_gb": round(ram_total() / 2**30, 1)}


def modo_efetivo(modo: str) -> str:
    """Automático: leve com 4 núcleos (ou menos) ou 8 GB de RAM (ou menos)."""
    if modo in ("leve", "normal"):
        return modo
    m = maquina()
    if (m["nucleos"] and m["nucleos"] <= 4) or (m["ram_gb"] and m["ram_gb"] <= 8.5):
        return "leve"
    return "normal"


def precisa_proxy(info: dict, desempenho: dict | None = None) -> bool:
    """Vídeos pesados ganham uma cópia leve só para a prévia (o arquivo final sai do original)."""
    d = desempenho or ler_desempenho()
    if d["proxy"] == "nunca" or info.get("imagem") or info.get("so_audio") or not info.get("largura"):
        return False
    menor = min(info["largura"], info["altura"])
    if d["proxy"] == "sempre":
        return menor > 540
    pesado_codec = (info.get("codec") or "") in ("hevc", "h265", "av1", "vp9", "prores", "dnxhd")
    if menor > 1080 or ((info.get("fps") or 0) > 50 and menor >= 1080):
        return True
    if pesado_codec and menor >= 1080:
        return True
    return d["efetivo"] == "leve" and menor > 720


# ======================================================== CPU e RAM
class _MEMORYSTATUSEX(ctypes.Structure):
    _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
                ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]


def _memoria_windows():
    m = _MEMORYSTATUSEX()
    m.dwLength = ctypes.sizeof(m)
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))      # type: ignore[attr-defined]
    return m.ullTotalPhys, m.dwMemoryLoad


def ram_total() -> int:
    try:
        if psutil:
            return int(psutil.virtual_memory().total)
        if sys.platform == "win32":
            return int(_memoria_windows()[0])
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
    except Exception:                              # noqa: BLE001
        return 0


def ram_uso() -> float | None:
    try:
        if psutil:
            return float(psutil.virtual_memory().percent)
        if sys.platform == "win32":
            return float(_memoria_windows()[1])
    except Exception:                              # noqa: BLE001
        pass
    return None


class _Cpu:
    """Uso do processador entre duas leituras (sem psutil: GetSystemTimes do Windows)."""
    def __init__(self) -> None:
        self._antes = None
        if psutil:
            psutil.cpu_percent(interval=None)

    def ler(self) -> float | None:
        try:
            if psutil:
                return float(psutil.cpu_percent(interval=None))
            if sys.platform != "win32":
                return None
            ft = [ctypes.c_ulonglong() for _ in range(3)]
            ctypes.windll.kernel32.GetSystemTimes(*[ctypes.byref(x) for x in ft])  # type: ignore[attr-defined]
            ocioso, kernel, usuario = (x.value for x in ft)
            agora = (ocioso, kernel + usuario)
            antes, self._antes = self._antes, agora
            if not antes or agora[1] == antes[1]:
                return None
            return max(0.0, min(100.0, 100 * (1 - (agora[0] - antes[0]) / (agora[1] - antes[1]))))
        except Exception:                          # noqa: BLE001
            return None


# ======================================================== GPU (Windows)
_SCRIPT_GPU = r"""
$ErrorActionPreference = 'SilentlyContinue'
while ($true) {
  $c = (Get-Counter '\GPU Engine(*)\Utilization Percentage').CounterSamples
  if ($c) {
    $m = $c | Group-Object { ($_.InstanceName -split 'engtype_')[1] } |
         ForEach-Object { ($_.Group | Measure-Object CookedValue -Sum).Sum } | Measure-Object -Maximum
    [Console]::Out.WriteLine([int][Math]::Min(100, $m.Maximum))
  } else { [Console]::Out.WriteLine('-1') }
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 1500
}
"""


class _Gpu:
    def __init__(self) -> None:
        self.valor: float | None = None
        self._proc: subprocess.Popen | None = None
        self._parar = threading.Event()
        if sys.platform == "win32":
            threading.Thread(target=self._ler, daemon=True).start()
        elif sys.platform.startswith("linux"):
            threading.Thread(target=self._ler_linux, daemon=True).start()

    def _ler_linux(self) -> None:
        import glob
        import shutil
        amd = sorted(glob.glob("/sys/class/drm/card*/device/gpu_busy_percent"))
        nvidia = shutil.which("nvidia-smi")
        if not amd and not nvidia:
            registro.info("Sem leitura da GPU neste Linux (nem AMD nem NVIDIA)")
            return
        while not self._parar.is_set():
            try:
                if amd:
                    valores = []
                    for arq in amd:
                        with open(arq, encoding="ascii") as f:
                            valores.append(float(f.read().strip()))
                    self.valor = max(valores)
                else:
                    r = subprocess.run([nvidia, "--query-gpu=utilization.gpu", "--format=csv,noheader,nounits"],
                                       capture_output=True, text=True, timeout=5)
                    self.valor = max(float(x) for x in r.stdout.split() if x.strip())
            except Exception:                          # noqa: BLE001
                self.valor = None
            self._parar.wait(1.5)

    def _ler(self) -> None:
        try:
            self._proc = subprocess.Popen(
                ["powershell", "-NoProfile", "-NonInteractive", "-Command", _SCRIPT_GPU],
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL,
                text=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            for linha in self._proc.stdout:            # type: ignore[union-attr]
                try:
                    v = int(linha.strip())
                    self.valor = None if v < 0 else float(v)
                except ValueError:
                    pass
        except Exception as exc:                       # noqa: BLE001
            registro.info("Sem leitura da GPU: %s", exc)
        self.valor = None

    def parar(self) -> None:
        self._parar.set()
        if self._proc and self._proc.poll() is None:
            try:
                self._proc.kill()
            except Exception:                          # noqa: BLE001
                pass


class Monitor:
    """Manda {cpu, gpu, ram} para a tela a cada poucos segundos (mais devagar no modo leve)."""
    def __init__(self, enviar) -> None:
        self._enviar = enviar
        self._parar = threading.Event()
        self._cpu = _Cpu()
        self._gpu: _Gpu | None = None
        self.intervalo = 2.5
        self._thread: threading.Thread | None = None

    def iniciar(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._parar.clear()
        if self._gpu is None:
            self._gpu = _Gpu()
        self._thread = threading.Thread(target=self._laco, daemon=True)
        self._thread.start()

    def _laco(self) -> None:
        while not self._parar.wait(self.intervalo):
            self._enviar("recursos", cpu=_arred(self._cpu.ler()), ram=_arred(ram_uso()),
                         gpu=_arred(self._gpu.valor if self._gpu else None))

    def parar(self) -> None:
        self._parar.set()
        if self._gpu:
            self._gpu.parar()
            self._gpu = None


def _arred(v):
    return None if v is None else int(round(v))


if __name__ == "__main__":                         # teste rápido: python -m legendas.recursos
    print(ler_desempenho())
    m = Monitor(lambda tipo, **d: print(tipo, d))
    m.iniciar()
    time.sleep(8)
    m.parar()
