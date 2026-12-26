"""Gerenciador de modelos do Whisper: quais existem, quais estão no computador,
quanto ocupam, quanto demoram NESTE PC, baixar e remover.

Sobre as estimativas de tempo: no começo são um chute educado. A cada
transcrição de verdade, o programa mede a velocidade real (ver
registrar_velocidade) e guarda em preferencias.json. A partir daí, as
estimativas de todos os modelos passam a se basear no seu PC.
"""

import copy
import logging
import multiprocessing as mp
import os
import shutil
import threading
import time
from pathlib import Path
from typing import Callable

from . import blindagem, config, diagnostico

registro = logging.getLogger("gg-tic.modelos")

# id, nome, descrição, tamanho do download (MB, aproximado), velocidade relativa ao Small
CATALOGO = [
    ("tiny", "Tiny", "O mais rápido, mas erra bastante", 75, 0.3),
    ("base", "Base", "Rápido, bom para fala clara", 145, 0.5),
    ("small", "Small", "Equilíbrio entre qualidade e velocidade", 485, 1.0),
    ("medium", "Medium", "Mais preciso; bem mais lento", 1530, 2.7),
    ("large-v3-turbo", "Large v3 Turbo", "Quase a precisão do Large, mais rápido que ele", 1620, 2.3),
    ("large-v3", "Large v3", "O mais preciso; muito lento sem placa NVIDIA", 3090, 5.5),
]
IDS = [c[0] for c in CATALOGO]
REPOSITORIO = {
    "tiny": "Systran/faster-whisper-tiny", "base": "Systran/faster-whisper-base",
    "small": "Systran/faster-whisper-small", "medium": "Systran/faster-whisper-medium",
    "large-v3-turbo": "mobiuslabsgmbh/faster-whisper-large-v3-turbo",
    "large-v3": "Systran/faster-whisper-large-v3",
}

ARQUIVO_PREFS = diagnostico.PASTA / "preferencias.json"


# ======================================================== preferências
_trava_prefs = threading.RLock()     # várias threads (recentes, atalhos, salvamento automático) gravam aqui


class _Prefs(dict):
    """As preferências como foram lidas, lembrando como estavam (para gravar só o que mudou)."""
    _origem: dict


def _ler_prefs() -> dict:
    with _trava_prefs:
        dados = blindagem.ler_json_seguro(ARQUIVO_PREFS, {})
    p = _Prefs(dados if isinstance(dados, dict) else {})
    p._origem = copy.deepcopy(dict(p))
    return p


def _gravar_prefs(prefs: dict) -> None:
    """Atômico + cópia .bak: queda de energia no meio não apaga as preferências.

    v2.5.1: grava só o que ESTA leitura mudou, por cima do arquivo como ele está agora. Antes, quem lia
    as preferências, demorava e gravava (ex.: os atalhos) apagava o que outra parte tinha mudado no meio
    (ex.: o modelo padrão)."""
    try:
        with _trava_prefs:
            if isinstance(prefs, _Prefs):
                atual = blindagem.ler_json_seguro(ARQUIVO_PREFS, {})
                atual = atual if isinstance(atual, dict) else {}
                origem = prefs._origem
                for k in set(prefs) | set(origem):
                    if k not in prefs:
                        atual.pop(k, None)
                    elif k not in origem or prefs[k] != origem[k]:
                        atual[k] = prefs[k]
                blindagem.gravar_json(ARQUIVO_PREFS, atual, copia=True)
                prefs._origem = copy.deepcopy(atual)
            else:
                blindagem.gravar_json(ARQUIVO_PREFS, prefs, copia=True)
    except OSError:
        registro.warning("Não consegui gravar as preferências")


def modelo_padrao() -> str:
    m = _ler_prefs().get("modelo_padrao")
    return m if m in IDS else config.MODELO_PADRAO


def definir_padrao(modelo: str) -> None:
    if modelo in IDS:
        prefs = _ler_prefs()
        prefs["modelo_padrao"] = modelo
        _gravar_prefs(prefs)


def registrar_velocidade(modelo: str, segundos_gastos: float, duracao_audio: float) -> None:
    """Guarda quanto tempo o modelo levou por segundo de áudio (média das últimas medições)."""
    if duracao_audio < 20 or segundos_gastos <= 0 or modelo not in IDS:
        return
    fator = segundos_gastos / duracao_audio
    prefs = _ler_prefs()
    vel = prefs.setdefault("velocidade", {})
    antigo = vel.get(modelo)
    vel[modelo] = round(fator if antigo is None else antigo * 0.6 + fator * 0.4, 4)
    _gravar_prefs(prefs)
    registro.info("Velocidade medida: %s = %.2f s por segundo de áudio", modelo, fator)


def _fator_estimado(modelo: str) -> tuple[float, bool]:
    """Segundos de processamento por segundo de áudio, e se foi MEDIDO neste PC."""
    relativo = {c[0]: c[4] for c in CATALOGO}
    medidas = _ler_prefs().get("velocidade", {})
    if modelo in medidas:
        return medidas[modelo], True
    # usa a medição de outro modelo, convertida pela velocidade relativa
    for outro, fator in medidas.items():
        if outro in relativo:
            return fator / relativo[outro] * relativo[modelo], True
    # nenhuma medição ainda: chute pelo número de núcleos (Small ≈ 0,5 s por s com 6 threads)
    base_small = 0.5 * 6 / max(1, config.CPU_THREADS)
    return base_small * relativo[modelo], False


def memoria_total_gb() -> float:
    try:
        if os.name == "nt":
            import ctypes

            class Estado(ctypes.Structure):
                _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
                            ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                            ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                            ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
                            ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]
            e = Estado()
            e.dwLength = ctypes.sizeof(Estado)
            ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(e))
            return e.ullTotalPhys / 1024 ** 3
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 1024 ** 3
    except Exception:
        return 8.0


# ===================================================== onde ficam os modelos
def _pasta_cache() -> Path:
    try:
        from huggingface_hub import constants
        return Path(constants.HF_HUB_CACHE)
    except Exception:
        return Path.home() / ".cache" / "huggingface" / "hub"


def _pasta_modelo(modelo: str) -> Path:
    return _pasta_cache() / ("models--" + REPOSITORIO[modelo].replace("/", "--"))


def _tamanho(pasta: Path) -> int:
    total = 0
    if pasta.exists():
        for raiz, _, arquivos in os.walk(pasta):
            for a in arquivos:
                p = Path(raiz) / a
                if not p.is_symlink():
                    try:
                        total += p.stat().st_size
                    except OSError:
                        pass
    return total


def baixado(modelo: str) -> bool:
    snaps = _pasta_modelo(modelo) / "snapshots"
    return snaps.exists() and any((s / "model.bin").exists() for s in snaps.iterdir() if s.is_dir())


def listar() -> list[dict]:
    memoria = memoria_total_gb()
    lista = []
    for mid, nome, desc, tamanho_mb, _ in CATALOGO:
        fator, medido = _fator_estimado(mid)
        if fator <= 0.6:
            avaliacao = "folga"
        elif fator <= 1.2:
            avaliacao = "ok"
        else:
            avaliacao = "pesado"
        precisa_gb = {"large-v3": 4.5, "large-v3-turbo": 3.0, "medium": 2.5}.get(mid, 1.5)
        if memoria < precisa_gb + 2:
            avaliacao = "pesado"
        lista.append({
            "id": mid, "nome": nome, "descricao": desc,
            "tamanho_mb": tamanho_mb,
            "baixado": baixado(mid),
            "no_disco_mb": round(_tamanho(_pasta_modelo(mid)) / 1024 ** 2),
            "min_por_10min": round(fator * 10, 1),     # minutos para transcrever 10 min de vídeo
            "medido": medido,
            "avaliacao": avaliacao,                     # folga · ok · pesado
            "padrao": mid == modelo_padrao(),
        })
    return lista


def remover(modelo: str) -> None:
    pasta = _pasta_modelo(modelo)
    if pasta.exists():
        shutil.rmtree(pasta)
    registro.info("Modelo removido: %s", modelo)


# ====================================================== baixar (cancelável)
def _baixar_no_processo(repositorio: str) -> None:
    diagnostico.garantir_saidas()
    os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")
    from huggingface_hub import snapshot_download
    snapshot_download(repositorio, allow_patterns=["config.json", "preprocessor_config.json", "model.bin",
                                                   "tokenizer.json", "vocabulary.*"])


class Download:
    """Baixa um modelo num processo separado (dá para cancelar na hora) e
    acompanha o progresso pelo tamanho da pasta crescendo."""

    def __init__(self, modelo: str, ao_progresso: Callable[[float, int], None],
                 ao_terminar: Callable[[str, str], None]) -> None:
        self.modelo = modelo
        self._ao_progresso, self._ao_terminar = ao_progresso, ao_terminar
        self._cancelado = False
        self._proc = None

    def iniciar(self) -> None:
        threading.Thread(target=self._acompanhar, daemon=True).start()

    def cancelar(self) -> None:
        self._cancelado = True

    def _acompanhar(self) -> None:
        esperado = dict((c[0], c[3]) for c in CATALOGO)[self.modelo] * 1024 ** 2
        pasta = _pasta_modelo(self.modelo)
        inicial = _tamanho(pasta)
        ctx = mp.get_context("spawn")
        self._proc = ctx.Process(target=_baixar_no_processo, args=(REPOSITORIO[self.modelo],),
                                 name="gg-tic-download", daemon=True)
        self._proc.start()
        registro.info("Baixando modelo %s", self.modelo)
        while self._proc.is_alive():
            if self._cancelado:
                self._proc.terminate()
                self._proc.join(5)
                for incompleto in pasta.rglob("*.incomplete"):
                    incompleto.unlink(missing_ok=True)
                if not baixado(self.modelo):
                    shutil.rmtree(pasta, ignore_errors=True)
                self._ao_terminar("cancelado", "")
                return
            atual = _tamanho(pasta) - inicial
            self._ao_progresso(min(0.99, atual / esperado), atual)
            time.sleep(0.5)
        if self._proc.exitcode == 0 and baixado(self.modelo):
            self._ao_terminar("pronto", "")
        else:
            registro.error("Download do modelo %s falhou (código %s)", self.modelo, self._proc.exitcode)
            self._ao_terminar("erro", "Não foi possível baixar. Confira a internet e o espaço em disco.")
