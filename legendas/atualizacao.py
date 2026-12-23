"""Verificar se há uma versão nova do GG-TIC no seu site (Fase M).

O site publica um arquivo JSON pequeno, por exemplo https://seusite.com.br/gg-tic/versao.json:

    {
      "versao": "2.1.0",
      "data": "2027-01-15",
      "notas": "Tradução mais rápida e 3 estilos novos.",
      "url": "https://seusite.com.br/gg-tic/GG-TIC-instalador-2.1.0.exe",
      "minima": "1.0.0"
    }

O programa LÊ esse arquivo (uma vez por dia, em segundo plano) e, se a versão for maior,
mostra um aviso no menu. "Atualizar agora" baixa o instalador aqui dentro, confere a impressão
digital (SHA-256) e só instala quando você mandar: no Windows o GG-TIC fecha, o instalador roda
e o programa abre de novo; no Linux o .deb é instalado pelo sistema (pede a senha do computador).
Nada é instalado sem o seu clique.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
import time
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from . import config, modelos

registro = logging.getLogger(__name__)
INTERVALO = 24 * 3600


def _numeros(v: str) -> tuple:
    return tuple(int(x) for x in re.findall(r"\d+", str(v))[:4]) or (0,)


def maior(a: str, b: str) -> bool:
    return _numeros(a) > _numeros(b)


def endereco() -> str:
    """O endereço do config.py; dá para testar com outro em preferencias.json ("atualizacao_url")."""
    return str(modelos._ler_prefs().get("atualizacao_url") or config.ATUALIZACAO_URL or "").strip()


def automatico() -> bool:
    """A busca sozinha ao abrir o programa (dá para desligar em "Sobre"; o botão da versão sempre funciona)."""
    return modelos._ler_prefs().get("atualizacao_auto", True) is not False


def definir_automatico(ligado: bool) -> None:
    prefs = modelos._ler_prefs()
    prefs["atualizacao_auto"] = bool(ligado)
    modelos._gravar_prefs(prefs)


def verificar(forcar: bool = False) -> dict:
    url = endereco()
    base = {"atual": config.VERSAO, "configurado": bool(url), "nova": False}
    if not url:
        return base
    if not forcar and not automatico():
        return base | {"desligado": True}
    if not url.lower().startswith("https://"):
        return base | {"erro": "O endereço de atualização precisa começar com https://"}
    prefs = modelos._ler_prefs()
    ult = prefs.get("atualizacao_ultima") or {}
    # O arquivo é minúsculo: lê a cada abertura do programa (antes guardava por 24 h, e uma versão
    # publicada no mesmo dia só aparecia no dia seguinte). A cópia guardada só vale sem internet.
    try:
        pedido = urllib.request.Request(url, headers={"User-Agent": f"Mozilla/5.0 (GG-TIC/{config.VERSAO})",
                                                      "Cache-Control": "no-cache"})
        with urllib.request.urlopen(pedido, timeout=8) as r:
            dados = json.loads(r.read(64 * 1024).decode("utf-8"))
        prefs["atualizacao_ultima"] = {"quando": time.time(), "dados": dados}
        modelos._gravar_prefs(prefs)
    except Exception as exc:                              # noqa: BLE001
        registro.info("Atualização: não consegui ler %s (%s)", url, exc)
        if forcar or not ult.get("dados") or time.time() - float(ult.get("quando", 0)) > 7 * INTERVALO:
            return base | {"erro": "Sem conexão com o site (tudo bem, o programa continua igual)."}
        dados = ult["dados"]
    if not isinstance(dados, dict) or "versao" not in dados:
        return base | {"erro": "O arquivo de versão do site está num formato inesperado."}
    link = str(dados.get("url") or "")
    if sys.platform.startswith("linux") and dados.get("url_linux"):   # Linux baixa o .deb
        link = str(dados["url_linux"])
    sha = str(dados.get("sha256_linux" if sys.platform.startswith("linux") and dados.get("url_linux") else "sha256") or "")
    nova = maior(dados["versao"], config.VERSAO) and link.lower().startswith("https://")
    pulada = prefs.get("atualizacao_pular") == dados["versao"]
    return base | {"nova": nova and (forcar or not pulada), "versao": str(dados["versao"])[:20],
                   "notas": str(dados.get("notas") or "")[:600], "data": str(dados.get("data") or "")[:20],
                   "url": link, "obrigatoria": maior(dados.get("minima", "0"), config.VERSAO),
                   "sha256": sha.lower()[:64], "instalavel": nova and instalavel(link)}


def pular(versao: str) -> None:
    prefs = modelos._ler_prefs()
    prefs["atualizacao_pular"] = str(versao)
    modelos._gravar_prefs(prefs)


# ---------------------------------------------------------------- "Atualizar agora" (baixar e instalar)
# Só baixa de lugares nossos; o GitHub redireciona os anexos das versões para este outro endereço.
HOSTS_PERMITIDOS = {"github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com",
                    "ggpd.com.br", "www.ggpd.com.br"}
PASTA_BAIXADOS = Path(tempfile.gettempdir()) / "gg-tic-atualizacao"
TAMANHO_MAXIMO = 1024 * 1024 * 1024          # 1 GB: nada do GG-TIC chega perto


def _host_ok(url: str) -> bool:
    try:
        u = urllib.parse.urlparse(url)
    except ValueError:
        return False
    return u.scheme == "https" and (u.hostname or "").lower() in HOSTS_PERMITIDOS


def congelado() -> bool:
    """Instalado de verdade (o .exe do instalador ou o .deb), e não rodando o código-fonte no PyCharm."""
    if getattr(sys, "frozen", False):
        # a versão portátil (.zip) não tem desinstalador: atualiza baixando o .zip de novo, pelo navegador
        return sys.platform != "win32" or any(Path(sys.executable).parent.glob("unins*.exe"))
    return sys.platform.startswith("linux") and Path(__file__).resolve().as_posix().startswith("/usr/lib/gg-tic/")


def instalavel(url: str) -> bool:
    nome = urllib.parse.urlparse(url).path.lower()
    if not _host_ok(url) or not congelado():
        return False
    if sys.platform == "win32":
        return nome.endswith(".exe")
    if sys.platform.startswith("linux"):
        return nome.endswith(".deb") and bool(shutil.which("pkexec") or shutil.which("xdg-open"))
    return False


class _SoNossos(urllib.request.HTTPRedirectHandler):
    """Segue os redirecionamentos do GitHub, mas nunca para um endereço de fora."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not _host_ok(newurl):
            raise urllib.error.URLError(f"redirecionamento recusado: {urllib.parse.urlparse(newurl).hostname}")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _abrir(url: str, timeout: float = 30):
    abridor = urllib.request.build_opener(_SoNossos)
    return abridor.open(urllib.request.Request(url, headers={"User-Agent": f"Mozilla/5.0 (GG-TIC/{config.VERSAO})"}), timeout=timeout)


def _sha_da_lista(url: str) -> str:
    """Sem o SHA-256 no versao.json: procura no SHA256SUMS.txt publicado na mesma versão."""
    base, nome = url.rsplit("/", 1)
    try:
        with _abrir(base + "/SHA256SUMS.txt", timeout=15) as r:
            for linha in r.read(64 * 1024).decode("utf-8", "replace").splitlines():
                partes = linha.split()
                if len(partes) == 2 and partes[1].lstrip("*") == nome and re.fullmatch(r"[0-9a-fA-F]{64}", partes[0]):
                    return partes[0].lower()
    except Exception as exc:                          # noqa: BLE001
        registro.info("Atualização: sem SHA256SUMS.txt (%s)", exc)
    return ""


def baixar(url: str, sha256: str, versao: str, progresso, cancelado=lambda: False) -> Path:
    """Baixa o instalador para a pasta temporária, conferindo o SHA-256. progresso(feito, total)."""
    if not _host_ok(url):
        raise ValueError("Endereço de atualização fora do site do GG-TIC.")
    sha256 = (sha256 or "").lower()
    if not re.fullmatch(r"[0-9a-f]{64}", sha256):
        sha256 = _sha_da_lista(url)
    if not sha256:
        raise ValueError("Não encontrei a impressão digital (SHA-256) desta versão; baixe pelo navegador.")
    nome = re.sub(r"[^\w.\-]", "_", urllib.parse.urlparse(url).path.rsplit("/", 1)[-1]) or "GG-TIC-Instalador.exe"
    pasta = PASTA_BAIXADOS / re.sub(r"[^\w.\-]", "_", str(versao))[:20]
    pasta.mkdir(parents=True, exist_ok=True)
    destino = pasta / nome
    if destino.exists() and _sha_de(destino) == sha256:            # já baixado antes
        tam = destino.stat().st_size
        progresso(tam, tam)
        return destino
    parcial = destino.with_suffix(destino.suffix + ".parcial")
    h = hashlib.sha256()
    with _abrir(url) as r, open(parcial, "wb") as f:
        total = int(r.headers.get("Content-Length") or 0)
        if total > TAMANHO_MAXIMO:
            raise ValueError("O arquivo da atualização é grande demais.")
        feito, ultimo = 0, 0.0
        while True:
            if cancelado():
                raise InterruptedError("cancelado")
            bloco = r.read(256 * 1024)
            if not bloco:
                break
            f.write(bloco); h.update(bloco); feito += len(bloco)
            if feito > TAMANHO_MAXIMO:
                raise ValueError("O arquivo da atualização é grande demais.")
            agora = time.monotonic()
            if agora - ultimo > 0.15:
                progresso(feito, total); ultimo = agora
        progresso(feito, total or feito)
    if h.hexdigest() != sha256:
        parcial.unlink(missing_ok=True)
        raise ValueError("O arquivo baixado não confere com a impressão digital (SHA-256). Nada foi instalado.")
    os.replace(parcial, destino)
    return destino


def _sha_de(arq: Path) -> str:
    h = hashlib.sha256()
    with open(arq, "rb") as f:
        for bloco in iter(lambda: f.read(1024 * 1024), b""):
            h.update(bloco)
    return h.hexdigest()


def instalar(arquivo: Path) -> dict:
    """Windows: abre o instalador (ele mesmo fecha o GG-TIC, instala por cima e abre de novo).
    Linux: instala o .deb com o apt (o sistema pede a senha); sem pkexec, abre a Central de Programas."""
    arquivo = Path(arquivo)
    if not arquivo.exists() or not arquivo.resolve().is_relative_to(PASTA_BAIXADOS.resolve()):
        return {"ok": False, "erro": "O arquivo baixado não está mais lá. Tente de novo."}
    if sys.platform == "win32":
        # /SILENT: só a barra de progresso; /CLOSEAPPLICATIONS fecha o GG-TIC se ainda estiver aberto;
        # /RELANCAR=1 abre de novo no fim (o [Run] comum pula a abertura no modo silencioso)
        subprocess.Popen([str(arquivo), "/SILENT", "/SP-", "/NOCANCEL", "/CLOSEAPPLICATIONS", "/RELANCAR=1"], close_fds=True,
                         creationflags=getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0))
        return {"ok": True, "fechar": True}
    if sys.platform.startswith("linux"):
        if shutil.which("pkexec"):
            r = subprocess.run(["pkexec", "apt-get", "install", "-y", "--allow-downgrades", str(arquivo)],
                               capture_output=True, text=True)
            if r.returncode == 0:
                return {"ok": True, "reabrir": True}
            if r.returncode in (126, 127):               # a pessoa cancelou a senha
                return {"ok": False, "erro": "Instalação cancelada. Nada mudou."}
            registro.warning("Atualização (apt): %s", (r.stderr or r.stdout)[-1500:])
        subprocess.Popen(["xdg-open", str(arquivo)])
        return {"ok": True, "manual": True}
    return {"ok": False, "erro": "A instalação automática não existe neste sistema."}
