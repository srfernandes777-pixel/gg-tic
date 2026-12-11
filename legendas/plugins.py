"""Plugins do GG-TIC (Fase M): pacotes que acrescentam coisas ao programa sem mexer no código dele.

Um plugin é uma pasta em  %LOCALAPPDATA%\\GG-TIC\\plugins\\<id>\\  com um plugin.json:

    {
      "id": "meu-canal",                     (letras minúsculas, números e "-")
      "nome": "Kit do Meu Canal",
      "versao": "1.0",
      "autor": "Fulano",
      "descricao": "Estilos e cores do canal.",
      "estilos":  [ {..como no editor de estilos..} ],      → aparecem na Biblioteca de estilos
      "tons":     [ {"nome": "Pôr do sol", "cor": {"temperatura": 40, "saturacao": 15}} ],  → aba Cor
      "presets":  [ {"nome": "Canal 1080p", "exp": {"qualidade": "alta"}, "resolucao": "1080"} ],  → exportação
      "vocabularios": { "Termos do canal": "Kratos\nAtreus" },   → caixa de vocabulário
      "codigo": "plugin.py"                  (opcional, veja abaixo)
    }

Para instalar: um arquivo .ggplugin (é um .zip com a pasta dentro) pelo botão "Instalar plugin",
ou copie a pasta para a pasta de plugins.

CÓDIGO (opcional e desligado até você permitir): o plugin.py pode ter estas funções, que o
GG-TIC chama em segundo plano (um erro nelas só vai para o registro, nunca trava o programa):
    def ao_finalizar_legenda(video: str, arquivos: list[str]) -> None
    def ao_exportar_video(arquivo: str) -> None
Um plugin com código roda com as mesmas permissões do GG-TIC: só permita de quem você confia.
"""

from __future__ import annotations

import importlib.util
import json
import logging
import re
import shutil
import threading
import zipfile
from pathlib import Path

from . import diagnostico, modelos

registro = logging.getLogger(__name__)
PASTA = diagnostico.PASTA / "plugins"
_ID = re.compile(r"^[a-z0-9][a-z0-9-]{1,40}$")


def _ler(pasta: Path) -> dict | None:
    try:
        d = json.loads((pasta / "plugin.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(d, dict) or not _ID.match(str(d.get("id", ""))):
        return None
    return d


def listar() -> list[dict]:
    prefs = modelos._ler_prefs()
    desligados, com_codigo = set(prefs.get("plugins_desligados", [])), set(prefs.get("plugins_codigo", []))
    saida = []
    for pasta in sorted(PASTA.glob("*")) if PASTA.is_dir() else []:
        d = _ler(pasta)
        if not d:
            continue
        tem_codigo = bool(d.get("codigo")) and (pasta / str(d["codigo"])).is_file()
        saida.append({
            "id": d["id"], "nome": str(d.get("nome") or d["id"])[:60], "versao": str(d.get("versao") or "")[:20],
            "autor": str(d.get("autor") or "")[:60], "descricao": str(d.get("descricao") or "")[:300],
            "ativo": d["id"] not in desligados, "tem_codigo": tem_codigo, "codigo_permitido": d["id"] in com_codigo,
            "contribui": {k: len(d.get(k) or []) for k in ("estilos", "tons", "presets", "vocabularios")},
            "pasta": str(pasta),
        })
    return saida


def _ativos() -> list[tuple[dict, Path]]:
    desligados = set(modelos._ler_prefs().get("plugins_desligados", []))
    saida = []
    for pasta in sorted(PASTA.glob("*")) if PASTA.is_dir() else []:
        d = _ler(pasta)
        if d and d["id"] not in desligados:
            saida.append((d, pasta))
    return saida


def contribuicoes() -> dict:
    """Tudo o que os plugins ligados acrescentam (estilos, tons de cor, presets, vocabulários)."""
    c = {"estilos": [], "tons": [], "presets": [], "vocabularios": {}}
    for d, _ in _ativos():
        nome = str(d.get("nome") or d["id"])
        for n, e in enumerate(d.get("estilos") or []):
            if isinstance(e, dict):
                c["estilos"].append(e | {"id": f"p_{d['id'].replace('-', '_')}_{n}",
                                         "descricao": (str(e.get("descricao") or "") + f" · plugin {nome}").strip(" ·")})
        for t in d.get("tons") or []:
            if isinstance(t, dict) and isinstance(t.get("cor"), dict):
                c["tons"].append({"nome": str(t.get("nome") or "Tom")[:20],
                                  "cor": {k: float(v) for k, v in t["cor"].items() if isinstance(v, (int, float))},
                                  "plugin": nome})
        for n, p in enumerate(d.get("presets") or []):
            if isinstance(p, dict):
                c["presets"].append({"id": f"pl_{d['id']}_{n}", "nome": str(p.get("nome") or "Preset")[:40],
                                     "exp": p.get("exp") if isinstance(p.get("exp"), dict) else {},
                                     "formato": p.get("formato"), "resolucao": p.get("resolucao"), "plugin": nome})
        for k, v in (d.get("vocabularios") or {}).items():
            if isinstance(v, str):
                c["vocabularios"][f"🔌 {str(k)[:50]}"] = v[:5000]
    return c


def ligar(ident: str, ativo: bool) -> None:
    prefs = modelos._ler_prefs()
    s = set(prefs.get("plugins_desligados", []))
    (s.discard if ativo else s.add)(ident)
    prefs["plugins_desligados"] = sorted(s)
    modelos._gravar_prefs(prefs)


def permitir_codigo(ident: str, permitir: bool) -> None:
    prefs = modelos._ler_prefs()
    s = set(prefs.get("plugins_codigo", []))
    (s.add if permitir else s.discard)(ident)
    prefs["plugins_codigo"] = sorted(s)
    modelos._gravar_prefs(prefs)
    _modulos.pop(ident, None)


def instalar(arquivo: Path) -> dict:
    """Instala um .ggplugin (zip) ou uma pasta com plugin.json. Devolve o plugin instalado."""
    PASTA.mkdir(parents=True, exist_ok=True)
    temp = PASTA / ".instalando"
    shutil.rmtree(temp, ignore_errors=True)
    temp.mkdir()
    try:
        if arquivo.is_dir():
            shutil.copytree(arquivo, temp, dirs_exist_ok=True)
        else:
            with zipfile.ZipFile(arquivo) as z:
                for info in z.infolist():
                    destino = (temp / info.filename).resolve()
                    if temp.resolve() not in destino.parents and destino != temp.resolve():
                        raise ValueError("O pacote tenta escrever fora da pasta do plugin.")
                    if info.file_size > 50 * 1024 * 1024:
                        raise ValueError("Um arquivo do pacote é grande demais.")
                z.extractall(temp)
        raiz = temp if (temp / "plugin.json").is_file() else next((p.parent for p in temp.rglob("plugin.json")), None)
        d = _ler(raiz) if raiz else None
        if not d:
            raise ValueError("Não achei um plugin.json válido (com um \"id\" de letras minúsculas, números e -).")
        final = PASTA / d["id"]
        shutil.rmtree(final, ignore_errors=True)
        shutil.move(str(raiz), str(final))
        permitir_codigo(d["id"], False)                  # código novo: sempre desligado até você permitir
        return next(p for p in listar() if p["id"] == d["id"])
    finally:
        shutil.rmtree(temp, ignore_errors=True)


def remover(ident: str) -> None:
    if _ID.match(ident):
        shutil.rmtree(PASTA / ident, ignore_errors=True)
        _modulos.pop(ident, None)


def criar_exemplo() -> dict:
    """Cria um plugin de exemplo (para ver como é e copiar)."""
    pasta = PASTA / "exemplo-gg-tic"
    pasta.mkdir(parents=True, exist_ok=True)
    (pasta / "plugin.json").write_text(json.dumps({
        "id": "exemplo-gg-tic", "nome": "Exemplo do GG-TIC", "versao": "1.0", "autor": "GG-TIC",
        "descricao": "Mostra o que um plugin pode trazer: um estilo, dois tons de cor, um preset e um vocabulário.",
        "estilos": [{"nome": "Lima", "base": "tecnologico", "tamanho": 78, "cor": "#E8FF6B", "contorno": 6,
                     "cor_contorno": "#101408", "sombra": 3, "maiusculas": True, "cor_destaque": "#FFFFFF"}],
        "tons": [{"nome": "Pôr do sol", "cor": {"temperatura": 50, "saturacao": 18, "contraste": 8}},
                 {"nome": "Menta", "cor": {"temperatura": -20, "saturacao": -10, "brilho": 5}}],
        "presets": [{"nome": "Exemplo 720p leve", "resolucao": "720", "exp": {"qualidade": "boa", "audio_kbps": 128}}],
        "vocabularios": {"Exemplo: termos de vídeo": "GG-TIC\nchroma key\nKen Burns"},
        "codigo": "plugin.py",
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    (pasta / "plugin.py").write_text(
        '"""Exemplo de código de plugin (só roda se você permitir na tela de Plugins)."""\n\n'
        "from pathlib import Path\n\n\n"
        "def ao_finalizar_legenda(video: str, arquivos: list[str]) -> None:\n"
        '    # ex.: anotar num diário tudo o que foi legendado\n'
        '    diario = Path(video).with_name("legendados.txt")\n'
        '    with open(diario, "a", encoding="utf-8") as f:\n'
        '        f.write(f"{Path(video).name}: {\', \'.join(Path(a).name for a in arquivos)}\\n")\n\n\n'
        "def ao_exportar_video(arquivo: str) -> None:\n"
        "    pass\n", encoding="utf-8")
    return next(p for p in listar() if p["id"] == "exemplo-gg-tic")


# ------------------------------------------------------------ código dos plugins (ganchos)
_modulos: dict = {}


def _modulo(d: dict, pasta: Path):
    if d["id"] not in _modulos:
        spec = importlib.util.spec_from_file_location(f"ggtic_plugin_{d['id'].replace('-', '_')}", pasta / str(d["codigo"]))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)                     # type: ignore[union-attr]
        _modulos[d["id"]] = mod
    return _modulos[d["id"]]


def chamar(gancho: str, *args) -> None:
    """Chama `gancho` em cada plugin ligado e com código permitido (numa thread, sem travar nada)."""
    permitidos = set(modelos._ler_prefs().get("plugins_codigo", []))
    alvos = [(d, p) for d, p in _ativos() if d["id"] in permitidos and d.get("codigo")]
    if not alvos:
        return

    def rodar():
        for d, pasta in alvos:
            try:
                f = getattr(_modulo(d, pasta), gancho, None)
                if callable(f):
                    f(*args)
                    registro.info("Plugin %s: %s ok", d["id"], gancho)
            except Exception:                            # noqa: BLE001
                registro.exception("Plugin %s falhou em %s", d["id"], gancho)
    threading.Thread(target=rodar, daemon=True).start()
