"""Kit visual (.ggkit): a identidade de um canal/projeto num arquivo só, para usar em vários vídeos.

Um kit guarda:
  - legenda: o estilo completo (letra, cores, contorno, sombra, caixa, MAIÚSCULAS, ênfase), o karaokê,
             a animação de entrada, a cor do destaque, a altura (margem segura) e o ritmo;
  - vídeo:   o tom de cor (brilho, contraste, saturação, temperatura, vinheta…), o formato e o ritmo
             (movimento de câmera sutil).

As letras das legendas são sempre uma das 4 fontes que já vêm no GG-TIC (o estilo diz qual): por isso o
kit é um JSON pequeno, sem arquivos de fonte dentro, e pode ser mandado por WhatsApp ou e-mail.
Tudo o que vem de um kit é conferido antes de usar (um arquivo de outra pessoa não pode fazer estrago).
"""

from __future__ import annotations

import json
import time
from dataclasses import asdict
from pathlib import Path

from . import blindagem, estilos

EXTENSAO = ".ggkit"
VERSAO = 1
TAMANHO_MAXIMO = 512 * 1024
KARAOKES = ("desligado", "atual", "preencher")
FORMATOS = ("original", "9:16", "1:1", "4:5", "16:9")
RITMOS = ("curto", "tutorial", "ensaio")


def _cor_hex(v) -> str | None:
    return v.upper() if isinstance(v, str) and estilos._HEX.match(v) else None


def _num(v, lo: float, hi: float) -> float | None:
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return max(lo, min(hi, x)) if x == x else None        # x == x: descarta NaN


def _limpar_cor(cor: dict, fundo: int = 0) -> dict:
    """Números (−200…200), listas curtas de números (curva) e até dois níveis de sub-ajustes (níveis, hsl)."""
    saida = {}
    for k, v in list(cor.items())[:32]:
        k = str(k)[:24]
        if isinstance(v, bool):
            continue
        if isinstance(v, (int, float, str)) and (n := _num(v, -200, 200)) is not None:
            saida[k] = round(n, 4)
        elif isinstance(v, list) and len(v) <= 32:
            nums = [_num(x, -200, 200) for x in v if not isinstance(x, (list, dict, bool))]
            saida[k] = [round(x, 4) for x in nums if x is not None]
        elif isinstance(v, dict) and fundo < 2:          # níveis, hsl → r/y/g/c/b/m → h/s
            saida[k] = _limpar_cor(v, fundo + 1)
    return saida


def limpar(dados: dict) -> dict:
    """Confere e limpa um kit (vindo da tela ou de um arquivo). Campos estranhos são ignorados."""
    if not isinstance(dados, dict):
        raise ValueError("não é um kit do GG-TIC")
    nome = " ".join(str(dados.get("nome") or "Meu kit").split())[:40] or "Meu kit"
    saida: dict = {"app": "GG-TIC", "tipo": "kit visual", "versao": VERSAO, "nome": nome,
                   "criado_em": str(dados.get("criado_em") or time.strftime("%Y-%m-%d %H:%M"))[:20]}
    leg = dados.get("legenda")
    if isinstance(leg, dict):
        L: dict = {}
        if isinstance(leg.get("estilo"), dict):
            e = estilos.de_dict({**leg["estilo"], "id": ""})          # mesma conferência dos estilos próprios
            L["estilo"] = {k: v for k, v in asdict(e).items() if k not in ("id", "proprio", "fonte", "fonte_web", "peso_web")}
        if leg.get("karaoke") in KARAOKES:
            L["karaoke"] = leg["karaoke"]
        if leg.get("animacao") in estilos.ANIMACOES:
            L["animacao"] = leg["animacao"]
        if _cor_hex(leg.get("cor_destaque")):
            L["cor_destaque"] = _cor_hex(leg["cor_destaque"])
        p = _num(leg.get("posicao"), 1, 90)
        if p is not None:
            L["posicao"] = round(p, 1)
        if leg.get("ritmo") in RITMOS:
            L["ritmo"] = leg["ritmo"]
        if L:
            saida["legenda"] = L
    vid = dados.get("video")
    if isinstance(vid, dict):
        V: dict = {}
        cor = vid.get("cor")
        if isinstance(cor, dict):
            V["cor"] = _limpar_cor(cor)
        if vid.get("formato") in FORMATOS:
            V["formato"] = vid["formato"]
        if vid.get("ritmo") in RITMOS:
            V["ritmo"] = vid["ritmo"]
        if V:
            saida["video"] = V
    if "legenda" not in saida and "video" not in saida:
        raise ValueError("o kit está vazio")
    return saida


def salvar(caminho: Path, dados: dict) -> dict:
    kit = limpar(dados)
    blindagem.gravar_json(caminho, kit, indent=1)
    return kit


def ler(caminho: Path) -> dict:
    c = Path(caminho)
    if c.stat().st_size > TAMANHO_MAXIMO:
        raise ValueError("arquivo grande demais para ser um kit")
    dados = json.loads(c.read_text(encoding="utf-8"))
    if not isinstance(dados, dict) or dados.get("app") != "GG-TIC" or dados.get("tipo") != "kit visual":
        raise ValueError("não é um kit visual do GG-TIC")
    return limpar(dados)
