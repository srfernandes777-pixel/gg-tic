"""Editar o vídeo pelo texto: a transcrição palavra por palavra de uma fonte do ateliê de Vídeo.

O Whisper (o mesmo das Legendas, no processo trabalhador) devolve o tempo de cada palavra no
arquivo. A tela usa esses tempos para mostrar o texto do vídeo e cortar trechos apagando palavras.
O resultado fica guardado (cache em disco) por arquivo + tamanho + data + modelo: abrir de novo é
instantâneo.
"""

from __future__ import annotations

import hashlib
import logging
import tempfile
from pathlib import Path
from typing import Callable

from . import blindagem, ffmpeg_utils, trabalhador, vocabulario

registro = logging.getLogger(__name__)

# palavras de hesitação que dá para tirar de uma vez ("éé", "hã"...). A tela confere com o texto já
# limpo (sem pontuação, minúsculo).
HESITACOES = {"é", "éé", "ééé", "eh", "ehh", "hã", "hãã", "ãh", "ãã", "ah", "ahn", "hum", "hmm", "uhm",
              "um", "uh", "er", "erm", "eh…", "é…"}


class Cancelado(Exception):
    pass


def _pasta() -> Path:
    pasta = Path(tempfile.gettempdir()) / "gg-tic" / "falas"
    pasta.mkdir(parents=True, exist_ok=True)
    return pasta


def arquivo_cache(caminho: Path, modelo: str, idioma: str | None = None, termos: list[str] | None = None,
                  antigo: bool = False) -> Path:
    """v2.5.1: o idioma e o vocabulário entram na chave (antes, pedir em inglês, ou com termos novos,
    devolvia a transcrição guardada em português). antigo=True: a chave das versões anteriores."""
    st = caminho.stat()
    base = f"{caminho}|{st.st_size}|{st.st_mtime}|{modelo}"
    if not antigo:
        lista = sorted({" ".join(str(t).split()).lower() for t in (termos or []) if str(t).strip()})
        base += f"|{idioma or 'auto'}|{hashlib.sha1(chr(10).join(lista).encode()).hexdigest()[:12]}"
    marca = hashlib.sha1(base.encode()).hexdigest()[:16]
    return _pasta() / f"falas_{marca}.json"


def em_cache(caminho: Path, modelo: str, idioma: str | None = None, termos: list[str] | None = None,
             aceitar_antigo: bool = False) -> dict | None:
    """aceitar_antigo: só para MOSTRAR o que já existe (abrir um projeto); um pedido novo nunca usa."""
    try:
        r = blindagem.ler_json_seguro(arquivo_cache(caminho, modelo, idioma, termos), None)
        if r is None and aceitar_antigo:
            r = blindagem.ler_json_seguro(arquivo_cache(caminho, modelo, antigo=True), None)
        return r
    except Exception:                                     # noqa: BLE001
        return None


def transcrever(caminho: Path, duracao: float, modelo: str, idioma: str | None,
                ao_progresso: Callable[[float, str], None], foi_cancelado: Callable[[], bool],
                termos: list[str] | None = None) -> dict:
    """{"modelo", "idioma", "palavras": [[ini, fim, texto], ...]} (tempos do arquivo, em segundos)."""
    pronto = em_cache(caminho, modelo, idioma, termos)
    if pronto and isinstance(pronto.get("palavras"), list):
        return pronto
    audio = _pasta() / f".audio_{hashlib.sha1(str(caminho).encode()).hexdigest()[:10]}_16k.wav"
    try:
        ao_progresso(0.0, "Separando o som…")
        try:
            ffmpeg_utils.extrair_audio_wav(caminho, audio, duracao,
                                           ao_progresso=lambda f: ao_progresso(f * 0.08, "Separando o som…"),
                                           foi_cancelado=foi_cancelado)
        except ffmpeg_utils.Interrompido:
            raise Cancelado()
        ao_progresso(0.09, f"Preparando o modelo “{modelo}”…")
        idioma_achado = [idioma or ""]
        palavras: list[list] = []
        try:
            for trecho in trabalhador.obter().transcrever(
                str(audio), modelo, idioma, foi_cancelado,
                ao_aviso=lambda t: ao_progresso(0.09, t),
                ao_modelo_pronto=lambda: ao_progresso(0.1, "Ouvindo as falas…"),
                ao_detectar_idioma=lambda lang: idioma_achado.__setitem__(0, lang),
                hotwords=vocabulario.para_whisper(termos or []),
            ):
                pals = trecho.get("palavras") or []
                if not pals:                              # sem tempo por palavra: divide o trecho por igual
                    ws = trecho["texto"].split()
                    passo = (trecho["fim"] - trecho["inicio"]) / max(1, len(ws))
                    pals = [(trecho["inicio"] + i * passo, trecho["inicio"] + (i + 1) * passo, w) for i, w in enumerate(ws)]
                for ini, fim, txt in pals:
                    txt = str(txt).strip()
                    if txt:
                        palavras.append([round(float(ini), 3), round(float(max(fim, ini + 0.02)), 3), txt])
                if duracao > 0:
                    f = min(1.0, trecho["fim"] / duracao)
                    ao_progresso(0.1 + f * 0.9, f"Ouvindo as falas… {int(f * 100)}%")
        except trabalhador.Interrompido:
            raise Cancelado()
        resultado = {"modelo": modelo, "idioma": idioma_achado[0], "palavras": palavras}
        blindagem.gravar_json(arquivo_cache(caminho, modelo, idioma, termos), resultado)
        registro.info("Falas de %s: %d palavras (%s)", caminho.name, len(palavras), modelo)
        return resultado
    finally:
        try:
            audio.unlink(missing_ok=True)
        except OSError:
            pass
