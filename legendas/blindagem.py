"""Blindagem: prevenir erros na raiz, antes que virem um problema no meio de uma tarefa longa.

Três coisas moram aqui:

1. Gravar arquivos com segurança (gravar_atomico / ler_json_seguro)
   O arquivo é escrito primeiro num temporário ao lado e só depois TROCA de lugar com o antigo
   (os.replace é atômico no Windows e no Linux). Se a luz cair no meio, sobra o arquivo antigo
   inteiro, nunca um pela metade. Para as preferências também fica uma cópia ".bak": se o
   principal estragar mesmo assim, o programa volta para a cópia em vez de perder tudo.

2. Conferir antes de começar (conferir_tarefa)
   Arquivo de entrada existe? A pasta de saída aceita gravar? Tem espaço? O FFmpeg está lá?
   Melhor avisar em 1 segundo do que falhar depois de 20 minutos de transcrição.

3. Limpar sobras (limpar_temporarios)
   Arquivos pela metade de uma tarefa interrompida e caches velhos na pasta temporária.
"""

from __future__ import annotations

import json
import logging
import os
import shutil
import tempfile
import threading
import time
import uuid
from pathlib import Path

from .erros import ProblemaConhecido

registro = logging.getLogger(__name__)

PASTA_TEMP = Path(tempfile.gettempdir()) / "gg-tic"


# ============================================================== 1. gravar com segurança
def gravar_atomico(caminho: Path, conteudo: str | bytes, encoding: str = "utf-8", copia: bool = False) -> None:
    """Grava `conteudo` em `caminho` sem nunca deixar um arquivo pela metade.

    copia=True guarda a versão anterior como "<nome>.bak" (para arquivos importantes, como as preferências).
    Levanta OSError se não der para gravar (quem chama decide o que avisar).
    """
    caminho = Path(caminho)
    caminho.parent.mkdir(parents=True, exist_ok=True)
    temporario = caminho.with_name(f".{caminho.name}.{uuid.uuid4().hex[:8]}.tmp")
    try:
        dados = conteudo.encode(encoding) if isinstance(conteudo, str) else conteudo
        with open(temporario, "wb") as f:
            f.write(dados)
            f.flush()
            os.fsync(f.fileno())               # garante que chegou ao disco antes da troca
        if copia and caminho.exists():
            try:
                shutil.copy2(caminho, caminho.with_name(caminho.name + ".bak"))
            except OSError:
                pass
        _trocar(temporario, caminho)
    finally:
        try:
            temporario.unlink(missing_ok=True)
        except OSError:
            pass


def _trocar(origem: Path, destino: Path) -> None:
    """os.replace com algumas tentativas: no Windows um antivírus ou o indexador pode segurar o arquivo por um instante."""
    for tentativa in range(5):
        try:
            os.replace(origem, destino)
            return
        except PermissionError:
            if tentativa == 4:
                raise
            time.sleep(0.1 * (tentativa + 1))


def gravar_json(caminho: Path, dados, copia: bool = False, indent: int | None = 2) -> None:
    gravar_atomico(caminho, json.dumps(dados, ensure_ascii=False, indent=indent), copia=copia)


def ler_json_seguro(caminho: Path, padrao=None):
    """Lê um JSON. Estragado? Separa como ".corrompido" (para não perder a pista) e tenta a cópia ".bak"."""
    caminho = Path(caminho)
    if not caminho.exists():
        bak = caminho.with_name(caminho.name + ".bak")
        return _ler(bak, padrao) if bak.exists() else padrao
    try:
        return json.loads(caminho.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        registro.warning("Arquivo estragado (%s): %s — tentando a cópia de segurança", caminho.name, exc)
        try:
            os.replace(caminho, caminho.with_name(f"{caminho.name}.corrompido-{time.strftime('%Y%m%d-%H%M%S')}"))
        except OSError:
            pass
        bak = caminho.with_name(caminho.name + ".bak")
        dados = _ler(bak, None)
        if dados is not None:
            try:
                gravar_atomico(caminho, bak.read_bytes())
            except OSError:
                pass
            registro.info("Recuperado da cópia de segurança: %s", bak.name)
            return dados
        return padrao


def _ler(caminho: Path, padrao):
    try:
        return json.loads(caminho.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return padrao


# ============================================================== 2. conferir antes de começar
def conferir_entrada(caminho: Path | str | None, o_que: str = "O vídeo") -> Path:
    if not caminho:
        raise ProblemaConhecido("Nenhum arquivo escolhido", f"{o_que} não foi escolhido.", "Escolha o arquivo e tente de novo.")
    c = Path(caminho)
    if not c.is_file():
        raise ProblemaConhecido("Arquivo não encontrado", f"{o_que} não está mais em {c.parent}: {c.name}.",
                                "Ele pode ter sido movido, renomeado ou estar num pendrive/HD que saiu. Abra de novo.")
    try:
        with open(c, "rb") as f:
            f.read(1)
    except PermissionError:
        raise ProblemaConhecido("Sem permissão para ler", f"O Windows não deixou abrir {c.name}.",
                                "Feche outros programas que estejam usando o arquivo ou copie-o para outra pasta.") from None
    except OSError as exc:
        raise ProblemaConhecido("Não consegui ler o arquivo", f"{c.name}: {exc}",
                                "Se ele está na nuvem (OneDrive, Google Drive), baixe-o para o computador primeiro.") from None
    return c


def conferir_pasta_gravavel(pasta: Path | str) -> Path:
    """Tenta criar (e apagar) um arquivo de teste: é o único jeito confiável no Windows (pastas protegidas, OneDrive…)."""
    p = Path(pasta)
    try:
        p.mkdir(parents=True, exist_ok=True)
        teste = p / f".gg-tic-teste-{uuid.uuid4().hex[:6]}"
        teste.write_bytes(b"ok")
        teste.unlink()
    except OSError:
        raise ProblemaConhecido("Não dá para salvar nesta pasta", f"O programa não consegue gravar em {p}.",
                                "Escolha outra pasta de saída (por exemplo, Vídeos ou Documentos). "
                                "Pastas do sistema, de outro usuário ou só de leitura não aceitam arquivos novos.") from None
    return p


def conferir_espaco(pasta: Path | str, precisa_bytes: int, folga: float = 1.1) -> None:
    try:
        livre = shutil.disk_usage(Path(pasta)).free
    except OSError:
        return
    if livre < precisa_bytes * folga:
        raise ProblemaConhecido("Pouco espaço no disco",
                                f"Livres: {livre / 1e9:.1f} GB em {Path(pasta).anchor or pasta}. "
                                f"Esta tarefa precisa de perto de {precisa_bytes / 1e9:.1f} GB.",
                                "Libere espaço ou escolha uma pasta de saída em outro disco.")


def conferir_ffmpeg() -> None:
    from . import erros, ffmpeg_utils
    if not ffmpeg_utils.verificar_ffmpeg():
        raise erros.traduzir(FileNotFoundError(2, "não encontrado", "ffmpeg"))   # mesma mensagem/dica do resto do programa


def tamanho(caminho: Path | str) -> int:
    """Tamanho do arquivo, ou 0 se ele sumiu (quem avisa que sumiu é conferir_entrada)."""
    try:
        return Path(caminho).stat().st_size
    except OSError:
        return 0


def conferir_tarefa(entradas: list | tuple = (), pasta_saida: Path | str | None = None,
                    espaco_bytes: int = 0, ffmpeg: bool = True) -> None:
    """A checagem única antes de uma tarefa longa (transcrever, finalizar, exportar, lote)."""
    if ffmpeg:
        conferir_ffmpeg()
    for i, e in enumerate(entradas):
        conferir_entrada(e, "O vídeo" if i == 0 else "Um dos arquivos usados")
    if pasta_saida is not None:
        conferir_pasta_gravavel(pasta_saida)
        if espaco_bytes:
            conferir_espaco(pasta_saida, espaco_bytes)


# ============================================================== 3. limpar sobras
DIA = 24 * 3600
REGRAS = (                      # (começo do nome, idade máxima em dias)
    ("ouvir_", 1),              # "ouvir limpo" (trechos curtos)
    ("previa_", 30), ("proxy_", 30), ("tira", 30), ("onda", 30),
)
LIMITE_CACHE = 6 * 1024 ** 3    # se o cache passar de 6 GB, saem os mais antigos


def limpar_temporarios(pasta: Path = PASTA_TEMP) -> dict:
    """Apaga arquivos pela metade e caches velhos. Nunca mexe em narrações (são do usuário)."""
    apagados, liberado = 0, 0
    if not pasta.is_dir():
        return {"apagados": 0, "liberado": 0}
    agora = time.time()

    def apagar(c: Path) -> None:
        nonlocal apagados, liberado
        try:
            tam = c.stat().st_size
            c.unlink()
            apagados += 1
            liberado += tam
        except OSError:
            pass                                    # em uso: fica para a próxima

    restantes = []
    for c in pasta.iterdir():
        try:
            if c.is_dir():
                if c.name == "quadros":             # prévias exatas: descartáveis
                    for q in c.iterdir():
                        if q.is_file() and agora - q.stat().st_mtime > DIA:
                            apagar(q)
                continue
            nome = c.name.lower()
            idade = agora - c.stat().st_mtime
            if nome.startswith("narração") or nome.startswith("narracao"):
                continue
            if ".parcial" in nome or nome.endswith(".tmp") or nome.endswith(".part"):
                if idade > 3600:                    # uma tarefa interrompida deixou isto
                    apagar(c)
                continue
            regra = next((dias for prefixo, dias in REGRAS if nome.startswith(prefixo)), None)
            if regra is not None and idade > regra * DIA:
                apagar(c)
            elif regra is not None:
                restantes.append(c)
        except OSError:
            continue
    try:
        restantes.sort(key=lambda c: c.stat().st_mtime)
        total = sum(c.stat().st_size for c in restantes)
        while restantes and total > LIMITE_CACHE:
            c = restantes.pop(0)
            tam = c.stat().st_size
            apagar(c)
            total -= tam
    except OSError:
        pass
    if apagados:
        registro.info("Limpeza: %d arquivo(s) temporário(s), %.0f MB liberados", apagados, liberado / 1e6)
    return {"apagados": apagados, "liberado": liberado}


def limpar_em_segundo_plano() -> None:
    threading.Thread(target=limpar_temporarios, daemon=True, name="limpeza").start()
