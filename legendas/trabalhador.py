"""O Whisper roda num PROCESSO SEPARADO. Por quê?

Uma thread não pode ser interrompida no meio: se o Whisper estiver no meio de
uma fala comprida, o Cancelar teria que esperar ele terminar. Um processo
separado pode ser encerrado NA HORA (terminate), sem deixar nada rodando
escondido consumindo memória e processador.

Bônus: se o Whisper "cair" (faltou memória, por exemplo), só esse processo
morre; a janela continua aberta e mostra uma mensagem clara.

O processo fica vivo entre uma transcrição e outra, com o modelo já carregado
na memória (carregar leva alguns segundos). Ele só é encerrado quando você
cancela ou fecha o programa.

Conversa entre os dois processos (filas):
  pedido  → {"audio", "modelo", "idioma", "threads"}
  respostas ← ("aviso", texto) · ("modelo_pronto",) · ("idioma", "pt")
              ("trecho", {...}) · ("fim",) · ("erro", tipo, texto, rastro)
"""

import multiprocessing as mp
import queue
import threading
import traceback
from typing import Callable, Iterator

from . import config


class Interrompido(Exception):
    """O usuário cancelou: o processo do Whisper foi encerrado."""


class FalhaNoTrabalhador(Exception):
    """O processo do Whisper caiu ou devolveu um erro."""

    def __init__(self, tipo: str, texto: str, rastro: str = "", codigo: int | None = None):
        super().__init__(texto)
        self.tipo, self.texto, self.rastro, self.codigo = tipo, texto, rastro, codigo


# Códigos de saída do Windows quando um processo "morre" (o número aparece no log).
# O Python pode mostrar o mesmo código negativo (-1073741795) ou positivo (3221225501).
MOTIVOS_DE_SAIDA = {
    0xC000001D: ("O processador deste PC não tem uma instrução que o Whisper usa",
                 "Isso acontece em processadores mais simples ou antigos (Celeron, Pentium, alguns AMD). "
                 "Me mande o nome do processador (Gerenciador de Tarefas → Desempenho → CPU)."),
    0xC0000005: ("O Whisper fez um acesso inválido à memória",
                 "Costuma ser biblioteca corrompida ou bloqueada pelo antivírus. "
                 "Reinstale com: pip install --force-reinstall faster-whisper ctranslate2"),
    0xC0000409: ("O Whisper foi interrompido por uma proteção do Windows",
                 "Costuma ser conflito entre bibliotecas ou o antivírus. Veja o diagnóstico e me mande as últimas linhas."),
    0xC0000135: ("Falta um componente do Windows (DLL)",
                 "Instale o \"Microsoft Visual C++ Redistributable 2015-2022 (x64)\" e tente de novo."),
    0xC0000017: ("Faltou memória para o Whisper", "Feche outros programas pesados ou use o modelo Base, que é mais leve."),
}


def motivo_da_saida(codigo) -> tuple[str, str] | None:
    try:
        return MOTIVOS_DE_SAIDA.get(int(codigo) & 0xFFFFFFFF)
    except (TypeError, ValueError):
        return None


# ------------------------------------------------- lado do processo filho
def _laco(pedidos, respostas) -> None:
    """Roda DENTRO do processo separado: espera pedidos e transcreve."""
    from . import diagnostico, transcricao
    diagnostico.garantir_saidas()
    while True:
        pedido = pedidos.get()
        if pedido is None:                  # pedido para encerrar
            break
        if pedido.get("ping"):              # teste de vida (usado pelo  --verificar)
            respostas.put(("pong",))
            continue
        try:
            transcricao.ao_aviso = lambda t: respostas.put(("aviso", t))
            transcricao.carregar_modelo(pedido["modelo"])
            respostas.put(("modelo_pronto",))
            for trecho in transcricao.transcrever(
                pedido["audio"], pedido["modelo"], pedido["idioma"],
                ao_detectar_idioma=lambda lang: respostas.put(("idioma", lang)),
                hotwords=pedido.get("hotwords"),
            ):
                respostas.put(("trecho", trecho))
            respostas.put(("fim",))
        except BaseException as exc:        # noqa: BLE001 (tudo vira mensagem para o pai)
            respostas.put(("erro", exc.__class__.__name__, str(exc), traceback.format_exc()))


# ------------------------------------------------ lado da janela (pai)
class Trabalhador:
    def __init__(self) -> None:
        self._ctx = mp.get_context("spawn")    # "spawn" funciona igual no Windows, Mac e Linux
        self._proc = None
        self._pedidos = self._respostas = None
        self._trava = threading.Lock()

    def _garantir(self) -> None:
        if self._proc is not None and self._proc.is_alive():
            return
        self._pedidos, self._respostas = self._ctx.Queue(), self._ctx.Queue()
        self._proc = self._ctx.Process(target=_laco, args=(self._pedidos, self._respostas),
                                       name="gg-tic-whisper", daemon=True)
        self._proc.start()

    def encerrar(self) -> None:
        """Encerra o processo na hora (usado pelo Cancelar e ao fechar o programa)."""
        if self._proc is not None and self._proc.is_alive():
            self._proc.terminate()
            self._proc.join(timeout=5)
            if self._proc.is_alive():
                self._proc.kill()
        self._proc = None

    def ping(self, espera: float = 60) -> bool:
        """O processo separado consegue nascer e responder? (no .exe isso é crucial)"""
        with self._trava:
            self._garantir()
            self._pedidos.put({"ping": True})
            try:
                return self._respostas.get(timeout=espera)[0] == "pong"
            except queue.Empty:
                return False

    def transcrever(
        self,
        audio: str,
        modelo: str,
        idioma: str | None,
        foi_cancelado: Callable[[], bool],
        ao_aviso: Callable[[str], None] = lambda t: None,
        ao_modelo_pronto: Callable[[], None] = lambda: None,
        ao_detectar_idioma: Callable[[str], None] = lambda t: None,
        hotwords: str | None = None,
    ) -> Iterator[dict]:
        with self._trava:
            self._garantir()
            self._pedidos.put({"audio": audio, "modelo": modelo, "idioma": idioma,
                               "threads": config.CPU_THREADS, "hotwords": hotwords})
            terminou = False
            try:
                yield from self._ouvir(foi_cancelado, ao_aviso, ao_modelo_pronto, ao_detectar_idioma)
                terminou = True
            finally:
                # parou no meio por qualquer motivo (erro, cancelamento, janela fechada)?
                # encerra o processo, senão ele mandaria falas velhas para a próxima transcrição
                if not terminou:
                    self.encerrar()

    def _ouvir(self, foi_cancelado, ao_aviso, ao_modelo_pronto, ao_detectar_idioma) -> Iterator[dict]:
            while True:
                if foi_cancelado():
                    self.encerrar()
                    raise Interrompido()
                try:
                    msg = self._respostas.get(timeout=0.15)
                except queue.Empty:
                    if self._proc is None or not self._proc.is_alive():
                        codigo = self._proc.exitcode if self._proc else "?"
                        self._proc = None
                        raise FalhaNoTrabalhador("ProcessoEncerrado",
                                                 f"O processo do Whisper parou inesperadamente (código {codigo}).",
                                                 codigo=codigo)
                    continue
                tipo = msg[0]
                if tipo == "trecho":
                    yield msg[1]
                elif tipo == "fim":
                    return
                elif tipo == "aviso":
                    ao_aviso(msg[1])
                elif tipo == "modelo_pronto":
                    ao_modelo_pronto()
                elif tipo == "idioma":
                    ao_detectar_idioma(msg[1])
                elif tipo == "erro":
                    raise FalhaNoTrabalhador(msg[1], msg[2], msg[3])


_unico: Trabalhador | None = None


def obter() -> Trabalhador:
    global _unico
    if _unico is None:
        _unico = Trabalhador()
    return _unico
