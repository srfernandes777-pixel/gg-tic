"""Ateliê de Vídeo: linha do tempo com faixas, formato, cor e capa.

A tela monta um "projeto" (um dicionário simples) e este módulo o transforma
num único comando do FFmpeg. Nada é alterado nos arquivos originais: o
resultado sai num arquivo novo ("<nome>_editado.mp4").

O projeto (versão 2, com faixas):
    {
      "v1": [                                   # Vídeo 1: a sequência principal, um clipe depois do outro
        {"fonte": "f1", "ini": 0.0, "fim": 12.4},       # trecho da fonte (em segundos da fonte)
        {"fonte": "f2", "ini": 3.0, "fim": 8.0},        # outro vídeo, ou uma foto (ini 0, fim = duração)
      ],
      "v2": [                                   # Sobreposições: por cima do Vídeo 1, em qualquer momento
        {"fonte": "f3", "ini": 0, "fim": 5, "inicio": 2.0,    # aparece aos 2 s da sequência
         "x": 0.85, "y": 0.15, "escala": 0.25, "opacidade": 1.0},   # centro (0–1), largura (fração), 0–1
      ],
      (cada clipe do Vídeo 1 também pode ter:
         "vel": 2.0                 → velocidade (0,25× a 4×; o som acompanha sem mudar o tom)
         "congelado": 3.0           → quadro congelado: a imagem de "ini" parada por 3 s
         "transicao": {"tipo": "fade", "dur": 0.8}   → transição DE ENTRADA, vinda do clipe anterior)
      "formato": "9:16",                        # original | 9:16 | 1:1 | 4:5 | 16:9
      "preenchimento": "cortar",                # cortar (enquadrar) | desfocar (inteiro + fundo borrado)
      "enquadramento": {"x": 0.5, "y": 0.5, "zoom": 1.0},
      "cor": {"brilho": 0, "contraste": 0, "saturacao": 0, "temperatura": 0, "vinheta": 0},
      "resolucao": "auto"                       # auto | 1080 | 720
    }

"fontes" (os arquivos) ficam guardados no Python, num dicionário {id: (caminho, info)}:
a tela só manda os ids, nunca caminhos.

Cada clipe vira uma entrada do FFmpeg com "-ss/-t" (pulo direto até o ponto),
então os trechos que não entram nem chegam a ser lidos.
"""

from __future__ import annotations

import logging
import re
import subprocess
from pathlib import Path
from typing import Callable

from . import movimento, efeitos, ffmpeg_utils, hardware, textos, curva_vel

registro = logging.getLogger(__name__)

FORMATOS = {"9:16": 9 / 16, "1:1": 1.0, "4:5": 4 / 5, "16:9": 16 / 9}
FADE_AUDIO = 0.012        # 12 ms de suavização em cada corte: evita o "clique" no áudio
DURACAO_MINIMA = 0.05
DURACAO_FOTO = 5.0        # uma foto entra com 5 s (dá para esticar na linha do tempo)

# Transições aceitas (nomes do filtro "xfade" do FFmpeg). A tela mostra os nomes em português.
TRANSICOES = {"fade", "fadeblack", "fadewhite", "dissolve", "slideleft", "slideright", "slideup", "slidedown",
              "zoomin", "wipeleft", "wiperight", "circleopen", "circleclose", "radial", "pixelize", "hblur",
              "smoothleft", "distance", "squeezeh", "diagtl",
              # Fase J: mais transições (todas existem no FFmpeg desde a versão 4.3)
              "wipeup", "wipedown", "smoothright", "smoothup", "smoothdown", "circlecrop", "rectcrop",
              "vertopen", "vertclose", "horzopen", "horzclose", "diagtr", "diagbl", "diagbr",
              "hlslice", "hrslice", "vuslice", "vdslice", "fadegrays", "squeezev", "wipetl", "wipebr",
              # mais transições (FFmpeg 6 e 7; num FFmpeg mais antigo viram "fade" sozinhas)
              "wipetr", "wipebl", "fadefast", "fadeslow", "hlwind", "hrwind", "vuwind", "vdwind",
              "coverleft", "coverright", "coverup", "coverdown", "revealleft", "revealright", "revealup", "revealdown"}

Fontes = dict  # {id: (Path, info)}

# Qualidade constante: o "CRF" do H.264 (menor = melhor e maior). O H.265 aguenta uns 5 a mais com a mesma cara.
QUALIDADES = {"leve": 26, "boa": 22, "alta": 19, "maxima": 16}


_XFADE_DO_FFMPEG: set[str] | None = None


def transicao_aceita(tipo: str) -> str:
    """O FFmpeg mais antigo (ex.: 4.4 do Ubuntu 22.04 / Mint 21) não tem as transições mais novas.
    Se a escolhida não existir neste FFmpeg, usa o esmaecer ("fade"), que existe em todos."""
    global _XFADE_DO_FFMPEG
    if _XFADE_DO_FFMPEG is None:
        try:
            r = subprocess.run(["ffmpeg", "-hide_banner", "-h", "filter=xfade"], capture_output=True, text=True,
                               timeout=10, creationflags=ffmpeg_utils._SEM_JANELA)
            nomes = set(re.findall(r"^\s+(\w+)\s+-?\d+\s", r.stdout, flags=re.M))
            _XFADE_DO_FFMPEG = nomes or set()
        except Exception:                                   # noqa: BLE001
            _XFADE_DO_FFMPEG = set()
    if not _XFADE_DO_FFMPEG or tipo in _XFADE_DO_FFMPEG:
        return tipo
    registro.info("Transição %s não existe neste FFmpeg: usando fade", tipo)
    return "fade"


# v2.5.1: em que tipo de arquivo o vídeo sai. O MP4 continua o padrão (abre em tudo).
RECIPIENTES = ("mp4", "mov", "mkv", "webm", "avi", "gif", "mp3", "wav")
SO_SOM = ("mp3", "wav")
SEM_SOM = ("gif",)


def args_video(cfg: dict, placa) -> list[list[str]]:
    """As opções do codificador, na ordem de tentativa: placa de vídeo (se houver) e depois o processador."""
    tipo = cfg.get("recipiente", "mp4")
    if tipo in SO_SOM or tipo in SEM_SOM:
        return [[]]
    if tipo == "webm":                                      # VP9: aberto, do navegador (só pelo processador)
        taxa = ["-b:v", f"{cfg['mbps']:.2f}M"] if cfg["modo"] == "bitrate" else \
               ["-crf", str({"leve": 38, "boa": 34, "alta": 30, "maxima": 24}[cfg["qualidade"]]), "-b:v", "0"]
        return [["-c:v", "libvpx-vp9", *taxa, "-row-mt", "1", "-deadline", "good", "-cpu-used", "4"]]
    if tipo == "avi":                                       # MPEG-4 (Xvid): o que aparelhos antigos esperam num AVI
        taxa = ["-b:v", f"{cfg['mbps']:.2f}M"] if cfg["modo"] == "bitrate" else \
               ["-q:v", str({"leve": 7, "boa": 5, "alta": 3, "maxima": 2}[cfg["qualidade"]])]
        return [["-c:v", "mpeg4", "-vtag", "xvid", *taxa]]
    h265 = cfg["codec"] == "h265"
    crf = QUALIDADES[cfg["qualidade"]] + (5 if h265 else 0)
    taxa = f"{cfg['mbps']:.2f}M"
    pico, buffer = f"{cfg['mbps'] * 1.5:.2f}M", f"{cfg['mbps'] * 2:.2f}M"
    tag = ["-tag:v", "hvc1"] if h265 and tipo != "mkv" else []                # o H.265 abre também no iPhone/Mac
    tentativas = []
    if placa is not None and placa.tem_gpu and cfg.get("maquina", "auto") != "cpu":
        familia = placa.args[1].split("_")[-1]              # "h264_amf" → "amf"
        nome = ("hevc_" if h265 else "h264_") + familia
        if cfg["modo"] == "bitrate":
            gpu = {"nvenc": ["-rc", "vbr", "-b:v", taxa, "-maxrate", pico],
                   "amf": ["-rc", "vbr_peak", "-b:v", taxa, "-maxrate", pico],
                   "qsv": ["-b:v", taxa, "-maxrate", pico],
                   "vaapi": ["-rc_mode", "VBR", "-b:v", taxa, "-maxrate", pico]}.get(familia, ["-b:v", taxa])
        else:
            gpu = {"nvenc": ["-rc", "vbr", "-cq", str(crf), "-b:v", "0"],
                   "amf": ["-rc", "cqp", "-qp_i", str(crf), "-qp_p", str(crf + 2)],
                   "qsv": ["-global_quality", str(crf)],
                   "vaapi": ["-rc_mode", "CQP", "-qp", str(crf)]}.get(familia, [])
        tentativas.append(["-c:v", nome, *gpu, *tag])
    cpu = ["-c:v", "libx265" if h265 else "libx264", "-preset", "medium" if h265 else "fast"]
    if cfg["modo"] == "bitrate":
        cpu += ["-b:v", taxa, "-maxrate", pico, "-bufsize", buffer]
    else:
        cpu += ["-crf", str(crf)]
    tentativas.append(cpu + tag)
    return tentativas


# ===================================================== conferir o projeto
def _caixa(c) -> dict | None:
    """Moldura do Vídeo 1 (frações do quadro final). None = a imagem ocupa o quadro inteiro."""
    if not isinstance(c, dict):
        return None
    w, h = _numero(c.get("w"), 1, 0.05, 3), _numero(c.get("h"), 1, 0.05, 3)
    x, y = _numero(c.get("x"), 0, -w + 0.05, 0.95), _numero(c.get("y"), 0, -h + 0.05, 0.95)
    if abs(x) < 1e-3 and abs(y) < 1e-3 and abs(w - 1) < 1e-3 and abs(h - 1) < 1e-3:
        return None
    return {"x": x, "y": y, "w": w, "h": h}


def _filtro_caixa(caixa: dict, largura: int, altura: int) -> str:
    """Estica a imagem para o tamanho da moldura, corta o que sai do quadro e põe no lugar sobre preto."""
    par = lambda v: max(2, int(round(v / 2)) * 2)          # noqa: E731  (yuv420p pede medidas pares)
    bw, bh = par(caixa["w"] * largura), par(caixa["h"] * altura)
    bx, by = int(round(caixa["x"] * largura / 2)) * 2, int(round(caixa["y"] * altura / 2)) * 2
    x0, y0 = max(0, -bx), max(0, -by)
    x1, y1 = min(bw, largura - bx), min(bh, altura - by)
    cw, ch = max(2, (x1 - x0) // 2 * 2), max(2, (y1 - y0) // 2 * 2)
    return (f"scale={bw}:{bh},setsar=1,crop={cw}:{ch}:{x0}:{y0},"
            f"pad={largura}:{altura}:{max(0, bx)}:{max(0, by)}:black")


def _numero(v, padrao: float, minimo: float, maximo: float) -> float:
    try:
        v = float(v)
    except (TypeError, ValueError):
        return padrao
    return max(minimo, min(maximo, v))


def _clipe_valido(c: dict, fontes: Fontes) -> dict | None:
    if not isinstance(c, dict) or c.get("fonte") not in fontes:
        return None
    info = fontes[c["fonte"]][1]
    limite = info.get("duracao") if not info.get("imagem") else 3600.0
    ini = _numero(c.get("ini"), 0, 0, limite)
    fim = _numero(c.get("fim"), limite or DURACAO_FOTO, 0, limite)
    congelado = c.get("congelado")
    if congelado and not info.get("imagem"):
        return {"fonte": c["fonte"], "ini": min(ini, max(0.0, limite - 0.05)), "fim": min(ini, max(0.0, limite - 0.05)),
                "vel": 1.0, "congelado": _numero(congelado, 2, DURACAO_MINIMA, 600)}
    if fim - ini < DURACAO_MINIMA:
        return None
    vel = 1.0 if info.get("imagem") else _numero(c.get("vel"), 1, 0.25, 4)
    return {"fonte": c["fonte"], "ini": ini, "fim": fim, "vel": vel, "congelado": None}


def dur(c: dict) -> float:
    """Quanto o clipe ocupa NA SEQUÊNCIA (já com velocidade ou quadro congelado)."""
    extra = c.get("pad_ini", 0.0) + c.get("pad_fim", 0.0)      # transição no meio do corte sem imagem sobrando
    if c.get("congelado"):
        return c["congelado"] + extra
    if c.get("curva"):                               # curva de velocidade: a duração vem da integral
        if c.get("_dur") is None:
            c["_dur"] = curva_vel.duracao(c["curva"], c["ini"], c["fim"])
        return c["_dur"] + extra
    return (c["fim"] - c["ini"]) / (c.get("vel") or 1.0) + extra


def fonte_em(c: dict, u: float) -> float:
    """Segundo da fonte no instante u do clipe (u = segundos desde o começo do clipe)."""
    if c.get("congelado"):
        return c["ini"]
    u = max(0.0, u - c.get("pad_ini", 0.0))
    if c.get("curva"):
        return curva_vel.fonte_em(c["curva"], c["ini"], c["fim"], u)
    return c["ini"] + u * (c.get("vel") or 1.0)


def posicoes(v1: list[dict]) -> list[tuple[float, float]]:
    """Onde cada clipe do Vídeo 1 começa e termina. Uma transição faz o clipe
    começar ANTES do fim do anterior (os dois se misturam durante a transição)."""
    saida, fim = [], 0.0
    for i, c in enumerate(v1):
        d = c["transicao"]["dur"] if i and c.get("transicao") else 0.0
        a = fim - d
        saida.append((a, a + dur(c)))
        fim = a + dur(c)
    return saida


def _centralizar_transicoes(v1: list[dict], fontes: Fontes) -> None:
    """Transição NO MEIO do corte (v2.5.1, como nos editores profissionais): os clipes ficam no lugar e a
    mistura usa meia transição de imagem que sobra DEPOIS do fim do clipe da frente e meia ANTES do começo
    do clipe de trás. Sem imagem sobrando (começo/fim do arquivo), repete o quadro da ponta (pad_*).
    Depois disso, o xfade "por cima" de sempre dá exatamente a linha do tempo da tela."""
    for i in range(1, len(v1)):
        t = v1[i].get("transicao")
        if t:
            h = t["dur"] / 2
            _alongar(v1[i - 1], fontes[v1[i - 1]["fonte"]][1], h, no_fim=True)
            _alongar(v1[i], fontes[v1[i]["fonte"]][1], h, no_fim=False)


def _alongar(c: dict, info: dict, h: float, no_fim: bool) -> None:
    c["_dur"] = None
    falta = 0.0
    if c.get("congelado"):
        c["congelado"] += h
    elif info.get("imagem"):
        c["fim"] += h
    else:
        v = curva_vel.velocidade_em(c["curva"], c["fim"] if no_fim else c["ini"]) if c.get("curva") else (c.get("vel") or 1.0)
        if no_fim:
            livre = max(0.0, float(info.get("duracao") or c["fim"]) - c["fim"] - 0.02)
            usa = min(h * v, livre)
            c["fim"] += usa
        else:
            usa = min(h * v, c["ini"])
            c["ini"] -= usa
        falta = h - usa / v
        if c.get("curva"):                           # a curva segue na velocidade da ponta (como na prévia)
            c["curva"] = [dict(q) for q in c["curva"]]
            if no_fim:
                c["curva"].append({"s": c["fim"] + 1e-3, "v": v})
            else:
                c["curva"].insert(0, {"s": c["ini"] - 1e-3, "v": v})
    if falta > 1e-3:
        chave = "pad_fim" if no_fim else "pad_ini"
        c[chave] = c.get(chave, 0.0) + falta
    if no_fim:
        c["_cauda"] = c.get("_cauda", 0.0) + h
    else:                                            # o clipe começa h antes: o que conta do começo anda h
        c["_desloc"] = c.get("_desloc", 0.0) + h
        for q in c.get("kf") or []:
            q["t"] = round(q["t"] + h, 4)


def _luz_v1(c: dict, d: float) -> str:
    """Fade do/para o preto e transparência do clipe do Vídeo 1 (o fundo do Vídeo 1 é preto).
    Transparência = escurecer em direção ao preto (lutyuv: rápido, sem trocar o formato)."""
    f = ""
    op = c.get("opacidade", 1)
    if op < 0.999:
        f += (f"lutyuv=y='16+(val-16)*{op:.4f}':u='128+(val-128)*{op:.4f}':v='128+(val-128)*{op:.4f}',")
    ini, fim = c.get("_desloc", 0.0), d - c.get("_cauda", 0.0)        # o clipe "de verdade" (sem as pontas da transição)
    if c.get("fade_in"):
        f += f"fade=t=in:st={ini:.3f}:d={c['fade_in']:.3f},"
    if c.get("fade_out"):
        f += f"fade=t=out:st={max(0.0, fim - c['fade_out']):.3f}:d={c['fade_out']:.3f},"
    return f


PRETO = "_preto"              # o "arquivo" dos espaços vazios da linha do tempo


def _preto(d: float) -> dict:
    """v2.5.1: um espaço vazio no Vídeo 1 é um clipe preto e mudo. Assim cortes separados, transições, textos e
    sobreposições usam exatamente as mesmas contas de sempre."""
    return {"fonte": PRETO, "ini": 0.0, "fim": d, "vel": 1.0, "congelado": None, "curva": None, "transicao": None,
            "vol": 1.0, "mudo": True, "afade_in": 0.0, "afade_out": 0.0, "fade_in": 0.0, "fade_out": 0.0, "opacidade": 1.0,
            "ruido": 0, "voz": False, "zumbido": False, "efeito_voz": None, "estab": 0, "zoom": None, "kf": [], "anim": None,
            "rot": 0.0}


def _tem_imagem(fontes: Fontes, fid) -> bool:
    return fid in fontes and fid != PRETO and bool(fontes[fid][1].get("largura"))


def normalizar(projeto: dict, fontes: Fontes) -> dict:
    """Confere e arruma o que veio da tela (valores fora da faixa, fontes que não existem).
    Acrescenta em `fontes` o preto dos espaços vazios (quem chama passa uma cópia do dicionário)."""
    v1 = []
    # quem define o tamanho do vídeo: o primeiro clipe do Vídeo 1; com ele vazio, o que a tela indicar
    ref = projeto.get("ref") if _tem_imagem(fontes, projeto.get("ref")) else None
    ref = ref or next((c["fonte"] for faixa in ("v1", "v2") for c in projeto.get(faixa) or []
                       if isinstance(c, dict) and _tem_imagem(fontes, c.get("fonte"))), None)
    info_ref = fontes[ref][1] if ref else {"largura": 1920, "altura": 1080}
    fontes[PRETO] = (None, {"imagem": True, "largura": info_ref["largura"], "altura": info_ref["altura"],
                            "duracao": 0, "tem_audio": False, "fps": 0})
    for c in projeto.get("v1") or []:
        x = _clipe_valido(c, fontes)
        if not x:
            continue
        vao = _numero(c.get("vao"), 0, 0, 36000)
        if vao >= 0.02:
            v1.append(_preto(vao))
            c = dict(c, transicao=None)
        # curva de velocidade (v2.4.1): substitui a velocidade fixa; foto e quadro congelado não têm
        if not x["congelado"] and not fontes[x["fonte"]][1].get("imagem"):
            x["curva"] = curva_vel.normalizar(c.get("curva"), x["ini"], x["fim"])
            if x["curva"]:
                x["vel"] = 1.0
        t = c.get("transicao") if isinstance(c.get("transicao"), dict) else None
        x["transicao"] = None
        # som do clipe: volume (0–200%), mudo e aparecer/sumir suave
        x["vol"] = _numero(c.get("vol"), 1, 0, 2)
        x["mudo"] = bool(c.get("mudo"))
        x["afade_in"] = _numero(c.get("afade_in"), 0, 0, min(5, dur(x) / 2))
        x["afade_out"] = _numero(c.get("afade_out"), 0, 0, min(5, dur(x) / 2))
        # imagem: aparecer do preto / sumir no preto e transparência (sobre o preto) — v2.1.1
        x["fade_in"] = _numero(c.get("fade_in"), 0, 0, min(5, dur(x) / 2))
        x["fade_out"] = _numero(c.get("fade_out"), 0, 0, min(5, dur(x) / 2))
        x["opacidade"] = _numero(c.get("opacidade"), 1, 0, 1)
        x["ruido"] = int(_numero(c.get("ruido"), 0, 0, 3))                  # redução de ruído (0–3)
        x["voz"] = bool(c.get("voz"))                                        # voz mais clara
        x["zumbido"] = bool(c.get("zumbido"))                                # tirar o zumbido da rede elétrica
        x["efeito_voz"] = c.get("efeito_voz") if c.get("efeito_voz") in EFEITOS_VOZ else None
        info_c = fontes[x["fonte"]][1]
        x["estab"] = 0 if (x["congelado"] or info_c.get("imagem")) else int(_numero(c.get("estab"), 0, 0, 3))
        x["zoom"] = movimento.normalizar_zoom(c.get("zoom"))                 # zoom dinâmico (Ken Burns)
        x["kf"] = movimento.normalizar_kf_v1(c.get("kf"), dur(x))             # v2.4: keyframes do clipe inteiro
        # animação de entrada/saída (v2.4.1): vira pontos extras por cima dos keyframes
        x["anim"] = movimento.normalizar_animacao(c.get("anim"), dur(x))
        if x["anim"]:
            x["kf"] = movimento.kf_com_animacao(x["kf"], x["anim"], dur(x))
        x["rot"] = _numero(c.get("rot"), 0, -180, 180)                        # girar (sem bordas pretas)
        if v1 and t and t.get("tipo") in TRANSICOES:
            # a transição não pode ser maior que os clipes que ela junta (no meio do corte: meia de cada lado)
            k = 2.0 if projeto.get("transicao_centro") else 1.0
            folga = 0.0 if k == 2 else 0.05                # (igual à tela: no meio do corte, sem folga)
            d = min(_numero(t.get("dur"), 0.8, 0.1, 4), k * dur(v1[-1]) - folga, k * dur(x) - folga)
            if d >= 0.1:
                x["transicao"] = {"tipo": t["tipo"], "dur": round(d, 3)}
        v1.append(x)
    cauda = _numero(projeto.get("cauda"), 0, 0, 36000)          # som ou sobreposição que passa do fim do Vídeo 1
    if cauda >= 0.02:
        v1.append(_preto(cauda))
    if projeto.get("transicao_centro"):
        # v2.5.1: o mesmo limite da tela (limiteTransicao, no video.js): cada metade cabe no clipe do seu
        # lado, descontada a metade da transição vizinha. Antes, clipes de 0,6 s aceitavam 1 s aqui e só
        # ~0,55 s na tela — o vídeo saía diferente da prévia.
        for i in range(1, len(v1)):
            t = v1[i].get("transicao")
            if not t:
                continue
            antes = (v1[i - 1].get("transicao") or {}).get("dur", 0.0) if i > 1 else 0.0
            depois = (v1[i + 1].get("transicao") or {}).get("dur", 0.0) if i + 1 < len(v1) else 0.0
            limite = 2 * min(dur(v1[i - 1]) - antes / 2, dur(v1[i]) - depois / 2)
            d = min(t["dur"], limite, 4.0)
            v1[i]["transicao"] = {"tipo": t["tipo"], "dur": round(d, 3)} if d >= 0.1 else None
        _centralizar_transicoes(v1, fontes)
    total = posicoes(v1)[-1][1] if v1 else 0.0
    v2 = []
    for c in projeto.get("v2") or []:
        base = _clipe_valido(c, fontes)
        if not base:
            continue
        inicio = _numero(c.get("inicio"), 0, 0, total)
        if inicio >= total - DURACAO_MINIMA:
            continue
        base["congelado"] = None
        base["fim"] = min(base["fim"], base["ini"] + (total - inicio) * base["vel"])   # não passa do fim
        base.update(inicio=inicio, x=_numero(c.get("x"), .5, -2, 3), y=_numero(c.get("y"), .5, -2, 3),
                    escala=_numero(c.get("escala"), .3, .02, 4), esticar=_numero(c.get("esticar"), 1, .05, 20), opacidade=_numero(c.get("opacidade"), 1, 0, 1))
        d = dur(base)
        base["fade_in"] = _numero(c.get("fade_in"), 0, 0, min(3, d / 2))       # aparecer suave (s)
        base["fade_out"] = _numero(c.get("fade_out"), 0, 0, min(3, d / 2))     # sumir suave (s)
        borda = c.get("borda") or {}
        base["borda"] = {"largura": _numero(borda.get("largura"), 0, 0, 0.1),    # fração da largura da sobreposição
                         "cor": borda.get("cor") if textos._HEX.match(str(borda.get("cor") or "")) else "#FFFFFF"}
        base["som"] = _numero(c.get("som"), 0, 0, 2)                          # som do vídeo de cima (0 = mudo)
        base["ruido"] = int(_numero(c.get("ruido"), 0, 0, 3))
        base["voz"] = bool(c.get("voz"))
        base["zumbido"] = bool(c.get("zumbido"))
        base["efeito_voz"] = c.get("efeito_voz") if c.get("efeito_voz") in EFEITOS_VOZ else None
        base["chroma"] = efeitos.normalizar_chroma(c.get("chroma"))           # tela verde
        base["mascara"] = efeitos.normalizar_mascara(c.get("mascara"))        # mostrar só um círculo / cantos redondos
        base["rot"] = _numero(c.get("rot"), 0, -720, 720)                    # girar (graus)
        base["sem_fundo"] = bool(c.get("sem_fundo")) and bool(fontes[base["fonte"]][1].get("matte"))   # IA: recorte
        base["kf"] = movimento.normalizar_kf(c.get("kf"), d, base)            # pontos de animação (keyframes)
        if len(base["kf"]) == 1:                                              # um ponto só = valores parados
            base.update({k: base["kf"][0][k] for k in movimento.CAMPOS})
        v2.append(base)

    # Música: trechos de áudio (mp3, wav… ou o som de um vídeo) em qualquer momento
    a2 = []
    for c in projeto.get("a2") or []:
        if not isinstance(c, dict) or c.get("fonte") not in fontes or not fontes[c["fonte"]][1].get("tem_audio"):
            continue
        info = fontes[c["fonte"]][1]
        ini = _numero(c.get("ini"), 0, 0, info["duracao"])
        fim = _numero(c.get("fim"), info["duracao"], 0, info["duracao"])
        inicio = _numero(c.get("inicio"), 0, 0, total)
        # v2.5.1: o som separado do vídeo continua com a velocidade (ou a curva) que o clipe tinha
        vel = _numero(c.get("vel"), 1, 0.25, 4)
        curva = curva_vel.normalizar(c.get("curva"), ini, fim) if c.get("curva") else None
        if not curva:
            fim = min(fim, ini + (total - inicio) * vel)
        if fim - ini < DURACAO_MINIMA:
            continue
        item = {"ini": ini, "fim": fim, "vel": 1.0 if curva else vel, "curva": curva, "congelado": None}
        d = dur(item)
        a2.append({"fonte": c["fonte"], "inicio": inicio, **item, "separado": bool(c.get("separado")),
                   "kf": [{"t": _numero(q.get("t"), 0, 0, d), "vol": _numero(q.get("vol"), 1, 0, 4), "curva": q.get("curva"),
                           "suave": q.get("suave", True)} for q in c.get("kf") or [] if isinstance(q, dict)],
                   "vol": _numero(c.get("vol"), 1, 0, 2),
                   "fade_in": _numero(c.get("fade_in"), 0, 0, min(10, d / 2)),
                   "fade_out": _numero(c.get("fade_out"), 0, 0, min(10, d / 2)),
                   "ruido": int(_numero(c.get("ruido"), 0, 0, 3)), "voz": bool(c.get("voz")),
                   "zumbido": bool(c.get("zumbido")),
                   "efeito_voz": c.get("efeito_voz") if c.get("efeito_voz") in EFEITOS_VOZ else None,
                   # narração gravada no app: é voz (não abaixa junto com a música; faz a música abaixar)
                   "narracao": bool(c.get("narracao"))})
    som = projeto.get("som") or {}
    exp = projeto.get("exportar") or {}

    enq = projeto.get("enquadramento") or {}
    cor = projeto.get("cor") or {}
    tx = [x for x in (textos.normalizar(t, total) for t in projeto.get("tx") or []) if x]
    fx = [x for x in (efeitos.normalizar_fx(f, total) for f in projeto.get("fx") or []) if x]
    return {
        "v1": v1, "v2": v2, "tx": tx, "a2": a2, "fx": fx, "ref": ref, "v1_oculto": bool(projeto.get("v1_oculto")),
        "exportar": {
            "fps": int(exp.get("fps")) if exp.get("fps") in (24, 25, 30, 50, 60) else 0,     # 0 = o do vídeo
            "recipiente": exp.get("recipiente") if exp.get("recipiente") in RECIPIENTES else "mp4",
            "codec": "h265" if exp.get("codec") == "h265" else "h264",
            "modo": "bitrate" if exp.get("modo") == "bitrate" else "qualidade",
            "qualidade": exp.get("qualidade") if exp.get("qualidade") in QUALIDADES else "alta",
            "mbps": _numero(exp.get("mbps"), 8, 0.5, 100),
            # v2.5.1: quem codifica — "auto" (placa de vídeo se houver, senão processador), "gpu" ou "cpu"
            "maquina": exp.get("maquina") if exp.get("maquina") in ("auto", "gpu", "cpu") else "auto",
            "audio_kbps": int(exp.get("audio_kbps")) if exp.get("audio_kbps") in (0, 96, 128, 192, 256, 320) else 192,
            # volume por plataforma: alvo em LUFS (−14 = YouTube/Instagram/TikTok/Spotify, −16 = podcast/Apple, −23 = TV)
            "volume": int(exp.get("volume")) if str(exp.get("volume")) in ("-14", "-16", "-23") else 0,
        },
        "som": {"original": _numero(som.get("original"), 1, 0, 2), "mudo": bool(som.get("mudo")),
                "musica": _numero(som.get("musica"), 1, 0, 2), "sobre": _numero(som.get("sobre"), 1, 0, 2),
                "abaixar": bool(som.get("abaixar")), "quanto": _numero(som.get("quanto"), 0.6, 0.2, 0.9)},
        "formato": projeto.get("formato") if projeto.get("formato") in FORMATOS else "original",
        "preenchimento": "desfocar" if projeto.get("preenchimento") == "desfocar" else "cortar",
        "enquadramento": {"x": _numero(enq.get("x"), .5, 0, 1), "y": _numero(enq.get("y"), .5, 0, 1),
                          "zoom": _numero(enq.get("zoom"), 1, 1, 4), "caixa": _caixa(enq.get("caixa"))},
        "cor": {k: _numero(cor.get(k), 0, -100, 100) for k in ("brilho", "contraste", "saturacao", "temperatura")}
               | {"vinheta": _numero(cor.get("vinheta"), 0, 0, 100)} | efeitos.normalizar_cor_avancada(cor),
        "resolucao": projeto.get("resolucao") if projeto.get("resolucao") in ("1080", "720") else "auto",
    }


def duracao_final(projeto: dict) -> float:
    return posicoes(projeto["v1"])[-1][1] if projeto["v1"] else 0.0


# Fase K: limpar o som (chiado, ventilador, ruído de fundo) e deixar a voz mais clara
NIVEIS_RUIDO = {1: 8, 2: 14, 3: 22}              # quanto o "afftdn" tira (dB)


# efeitos de voz (v2.4.1), como no CapCut. Ficam DEPOIS da limpeza (o ruído sai antes de deformar a voz).
# Mudar o tom sem mudar a duração: asetrate (tom e ritmo juntos) + atempo (devolve o ritmo).
EFEITOS_VOZ = {
    "robo": "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75,volume=1.4",
    "grave": "aresample=48000,asetrate=48000*0.8,aresample=48000,atempo=1.25",
    "aguda": "aresample=48000,asetrate=48000*1.3,aresample=48000,atempo=0.769231",
    "monstro": "aresample=48000,asetrate=48000*0.66,aresample=48000,atempo=1.515152,lowpass=f=3800,volume=1.3",
    "eco": "aecho=0.8:0.85:300|600:0.35|0.2",
    "salao": "aecho=0.8:0.88:40|67|101|157|233:0.35|0.3|0.25|0.2|0.15",
    "radio": "highpass=f=350,lowpass=f=3500,acompressor=threshold=0.08:ratio=8:attack=5:release=60,volume=2",
    "telefone": "highpass=f=500,lowpass=f=2600,acrusher=bits=10:mode=log:aa=1:mix=0.4,volume=1.6",
    "megafone": "highpass=f=700,lowpass=f=4500,acrusher=bits=6:mode=lin:mix=0.25,volume=2",
    "coral": "chorus=0.6:0.9:50|60|40:0.4|0.32|0.3:0.25|0.4|0.3:2|2.3|1.3",
}


def filtro_limpeza(c: dict) -> str:
    """Filtros de áudio para um clipe com redução de ruído e/ou "voz mais clara" (vazio = nenhum)."""
    f = []
    if c.get("zumbido"):              # zumbido de tomada/cabo (60 Hz no Brasil) e as harmônicas
        f.append("bandreject=f=60:width_type=h:w=6,bandreject=f=120:width_type=h:w=6,bandreject=f=180:width_type=h:w=6")
    nr = NIVEIS_RUIDO.get(int(c.get("ruido") or 0))
    if nr:
        f.append(f"afftdn=nr={nr}:nf=-42:tn=1")
    if c.get("voz"):
        # v2.5.1: só AJUDA, nunca abaixa. O compressor antigo derrubava até 5 dB de uma narração forte.
        # Agora o "speechnorm" só levanta as partes baixas da fala (até +6 dB) e segura os picos em -0,4 dB
        # (o realce de presença não estoura); fala que já está forte passa praticamente igual.
        f += ["highpass=f=85", "equalizer=f=3200:t=q:w=1.1:g=3"]
        if ffmpeg_utils.tem_filtro("speechnorm"):
            f.append("speechnorm=p=0.95:e=2:c=1:r=0.0005:f=0.0005")
    if c.get("efeito_voz") in EFEITOS_VOZ:
        f.append(EFEITOS_VOZ[c["efeito_voz"]])
        if c.get("fim") is not None and c.get("ini") is not None:
            # eco e coral deixam um "rabo" e a troca de tom erra por milésimos: o pedaço continua do mesmo
            # tamanho (senão o som dos clipes seguintes escorrega)
            L = max(0.01, c["fim"] - c["ini"])
            f.append(f"apad=whole_dur={L:.4f},atrim=0:{L:.4f}")
    return ",".join(f)


def _limpeza(c: dict) -> str:
    x = filtro_limpeza(c)
    return f"{x}," if x else ""


def _hdr(info: dict) -> str:
    """Vídeo HDR (de celular) → cores normais, antes de juntar com os outros clipes (que são SDR)."""
    return ffmpeg_utils.FILTRO_HDR_PARA_SDR if info.get("hdr") and ffmpeg_utils.tem_filtro("zscale") else ""


def _atempo(vel: float) -> str:
    """atempo muda a velocidade do som sem mudar o tom; cada passo aceita 0,5× a 2×."""
    passos = []
    while vel > 2.0:
        passos.append(2.0); vel /= 2.0
    while vel < 0.5:
        passos.append(0.5); vel /= 0.5
    passos.append(vel)
    return ",".join(f"atempo={p:.5f}" for p in passos if abs(p - 1) > 1e-6) or "anull"


# ============================================================ geometria
def _par(n: float) -> int:
    """FFmpeg (H.264 4:2:0) exige largura e altura pares."""
    return max(2, int(round(n / 2)) * 2)


def recorte(largura: int, altura: int, alvo: float, enq: dict) -> tuple[int, int, int, int]:
    """O maior retângulo de proporção `alvo` dentro da imagem, dividido pelo zoom,
    centrado onde você arrastou (sem sair da imagem): (x, y, largura, altura)."""
    if largura / altura > alvo:
        ch, cw = altura, altura * alvo
    else:
        cw, ch = largura, largura / alvo
    cw, ch = _par(cw / enq["zoom"]), _par(ch / enq["zoom"])
    cw, ch = min(cw, largura - largura % 2), min(ch, altura - altura % 2)
    x = int(round(max(0, min(largura - cw, enq["x"] * largura - cw / 2))))
    y = int(round(max(0, min(altura - ch, enq["y"] * altura - ch / 2))))
    return x, y, cw, ch


def referencia(projeto: dict, fontes: Fontes) -> dict:
    """A fonte que define o tamanho do "original": a do primeiro clipe do Vídeo 1."""
    if projeto.get("ref") in fontes:
        return fontes[projeto["ref"]][1]
    return fontes[projeto["v1"][0]["fonte"]][1]


def tamanho_final(projeto: dict, fontes: Fontes) -> tuple[int, int]:
    """Tamanho do vídeo exportado.

    Original: o tamanho do primeiro clipe. Nos formatos novos: lado menor de 1080
    (ou 720); "auto" fica entre 720 e 1080, sem inflar demais vídeos pequenos.
    """
    ref = referencia(projeto, fontes)
    largura, altura = ref["largura"], ref["altura"]
    if projeto["formato"] == "original":
        if projeto["resolucao"] == "auto":
            return _par(largura), _par(altura)
        aspecto = largura / altura
        menor = int(projeto["resolucao"])
    else:
        aspecto = FORMATOS[projeto["formato"]]
        if projeto["resolucao"] != "auto":
            menor = int(projeto["resolucao"])
        elif projeto["preenchimento"] == "cortar":
            _, _, cw, ch = recorte(largura, altura, aspecto, projeto["enquadramento"])
            menor = max(720, min(1080, min(cw, ch)))
        else:
            menor = max(720, min(1080, min(largura, altura)))
    if aspecto >= 1:
        return _par(menor * aspecto), _par(menor)
    return _par(menor), _par(menor / aspecto)


def _encaixe(info: dict, saida: tuple[int, int], projeto: dict, entrada: str, rotulo: str, partes: list) -> None:
    """Põe um clipe (de qualquer tamanho) no quadro final, conforme formato e preenchimento."""
    ol, oa = saida
    largura, altura = info["largura"], info["altura"]
    alvo = ol / oa
    mesma_proporcao = abs(largura / altura - alvo) < 0.01
    desfocar = (projeto["formato"] != "original" and projeto["preenchimento"] == "desfocar") or \
               (projeto["formato"] == "original" and not mesma_proporcao)     # outra proporção no "original"
    if desfocar:
        partes.append(f"[{entrada}]split=2[{rotulo}_fe][{rotulo}_fr]")
        partes.append(f"[{rotulo}_fe]scale={ol}:{oa}:force_original_aspect_ratio=increase,crop={ol}:{oa},"
                      f"gblur=sigma=28,eq=brightness=-0.06:saturation=0.85[{rotulo}_f]")
        partes.append(f"[{rotulo}_fr]scale={ol}:{oa}:force_original_aspect_ratio=decrease,setsar=1[{rotulo}_t]")
        partes.append(f"[{rotulo}_f][{rotulo}_t]overlay=(W-w)/2:(H-h)/2,setsar=1[{rotulo}]")
        return
    filtros = []
    # no "original" só recorta se a imagem foi aumentada nas alças/no Aproximar (o formato final não muda)
    if projeto["formato"] != "original" or not mesma_proporcao or projeto["enquadramento"]["zoom"] > 1.001:
        x, y, cw, ch = recorte(largura, altura, alvo, projeto["enquadramento"])
        if (x, y, cw, ch) != (0, 0, largura, altura):
            filtros.append(f"crop={cw}:{ch}:{x}:{y}")
    filtros += [f"scale={ol}:{oa}:flags=lanczos", "setsar=1"]
    partes.append(f"[{entrada}]" + ",".join(filtros) + f"[{rotulo}]")


# ================================================================== cor
def filtro_cor(cor: dict) -> list[str]:
    """Os ajustes de cor da tela → filtros do FFmpeg (a prévia na tela usa contas equivalentes)."""
    filtros = []
    b, c, s = cor["brilho"] / 100, cor["contraste"] / 100, cor["saturacao"] / 100
    if b or c or s:
        filtros.append(f"eq=brightness={b * 0.18:.4f}:contrast={1 + c * 0.5:.4f}:saturation={1 + s:.4f}")
    t = cor["temperatura"] / 100
    if t:
        # quente: puxa vermelho/amarelo e tira azul; frio: o contrário
        filtros.append(f"colorbalance=rs={t * .06:.4f}:bs={-t * .06:.4f}:rm={t * .14:.4f}:"
                       f"gm={t * .03:.4f}:bm={-t * .14:.4f}:rh={t * .08:.4f}:bh={-t * .08:.4f}")
    if "niveis" in cor:                         # níveis, curva, matiz e cor por cor (Fase E)
        filtros += efeitos.filtros_cor_avancada(cor)
    v = cor["vinheta"] / 100
    if v:
        filtros.append(f"vignette=angle={0.15 + v * 0.55:.4f}")
    return filtros


# ======================================================= o comando inteiro
def quadros_por_segundo(projeto: dict, fontes: Fontes) -> float:
    """O ritmo do vídeo final: o escolhido na exportação, ou o do primeiro vídeo da sequência (entre 15 e 60)."""
    escolhido = (projeto.get("exportar") or {}).get("fps")
    if escolhido:
        return float(escolhido)
    so_preto = all(c["fonte"] == PRETO for c in projeto["v1"])
    for c in projeto["v1"] + (projeto.get("v2") or [] if so_preto else []):
        fps = fontes[c["fonte"]][1].get("fps") or 0
        if fps and not fontes[c["fonte"]][1].get("imagem"):
            return max(15.0, min(60.0, fps))
    return 30.0


def _som_do_clipe(k: int, c: dict, d: float, volume: float, fade_in: float, fade_out: float, marca: str, rotulo: str,
                  partes: list[str]) -> None:
    """O som de um clipe (preso ao vídeo ou separado dele): limpeza, velocidade ou curva, volume e pontas suaves,
    com exatamente `d` segundos."""
    fi, fo = max(min(FADE_AUDIO, d / 4), fade_in), max(min(FADE_AUDIO, d / 4), fade_out)
    ritmo = _atempo(c.get("vel", 1))
    vkf = movimento.expressao_vol_v1(c.get("kf") or [])      # volume com keyframes
    entrada_a = f"[{k}:a:0]asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,{_limpeza(c)}"
    if c.get("curva"):
        # o som segue a curva: cada trecho com o seu ritmo (atempo, sem mudar o tom) e emendados
        segs = curva_vel.segmentos(c["curva"], c["ini"], c["fim"])
        n = len(segs)
        partes.append(entrada_a + f"asplit={n}" + "".join(f"[as{marca}_{j}]" for j in range(n)))
        for j, (s0, s1, o0, o1) in enumerate(segs):
            partes.append(f"[as{marca}_{j}]atrim={s0 - c['ini']:.5f}:{s1 - c['ini']:.5f},asetpts=PTS-STARTPTS,"
                          f"{_atempo((s1 - s0) / max(1e-6, o1 - o0))},"
                          # o atempo perde uns milésimos nas pontas: completa para não sair de sincronia
                          f"apad=whole_dur={o1 - o0:.5f},atrim=0:{o1 - o0:.5f}[aq{marca}_{j}]")
        partes.append("".join(f"[aq{marca}_{j}]" for j in range(n)) + f"concat=n={n}:v=0:a=1[ac{marca}]")
        entrada_a, ritmo = f"[ac{marca}]", "anull"
    pi = c.get("pad_ini", 0.0)
    partes.append(f"{entrada_a}{ritmo},"
                  + (f"adelay={pi * 1000:.0f}:all=1," if pi > 1e-3 else "")
                  + f"volume={volume:.3f},"
                  + (f"volume=eval=frame:volume='{vkf}'," if vkf else "")
                  + f"afade=t=in:d={fi:.3f},afade=t=out:st={max(0, d - fo):.3f}:d={fo:.3f},"
                  + f"apad=whole_dur={d:.4f},atrim=0:{d:.4f}[{rotulo}]")


def _so_o_que_sai(partes: list[str], saida: str) -> list[str]:
    """Só os filtros que chegam até `saida` (para exportar só o som, a imagem nem é lida)."""
    pontas = [(re.findall(r"\[([^\[\]]+)\]", re.match(r"(?:\[[^\[\]]+\])*", x)[0]),
               re.findall(r"\[([^\[\]]+)\]", re.search(r"(?:\[[^\[\]]+\])*$", x)[0])) for x in partes]
    precisa, fica = {saida}, set()
    for i in range(len(partes) - 1, -1, -1):
        if precisa & set(pontas[i][1]):
            fica.add(i)
            precisa |= set(pontas[i][0])
    return [x for i, x in enumerate(partes) if i in fica]


def montar_comando(projeto: dict, fontes: Fontes, saida: Path, codec: list[str],
                   so_um_quadro: bool = False, ass: tuple[str, str] | None = None,
                   estab: dict[int, str] | None = None) -> list[str]:
    """`ass` = (arquivo .ass, pasta de fontes), com nomes simples: o FFmpeg roda DENTRO da pasta deles
    (os filtros de legenda do FFmpeg se confundem com caminhos do Windows)."""
    ol, oa = tamanho_final(projeto, fontes)
    fps = quadros_por_segundo(projeto, fontes)
    som = projeto.get("som") or {"original": 1, "mudo": False, "musica": 1, "sobre": 1, "abaixar": False, "quanto": 0.6}
    tem_som = lambda c: fontes[c["fonte"]][1].get("tem_audio") and not fontes[c["fonte"]][1].get("imagem")
    # o som original (Vídeo 1) só entra se não estiver todo mudo
    com_audio = not so_um_quadro and not som["mudo"] and som["original"] > 0 and any(
        tem_som(c) and not c.get("mudo") and not c.get("congelado") and c.get("vol", 1) > 0 for c in projeto["v1"])
    sobre_com_som = [] if so_um_quadro else [j for j, o in enumerate(projeto["v2"])
                                             if o.get("som", 0) > 0 and som["sobre"] > 0 and tem_som(o)]
    # o som separado de um clipe segue o volume do áudio original; a música, o da música
    ganho = lambda m: m["vol"] * (som["original"] if m.get("separado") else som["musica"])       # noqa: E731
    musicas = [] if so_um_quadro else [m for m in projeto.get("a2", []) if ganho(m) > 0]
    # v2.5.1: todo vídeo sai com trilha de áudio, nem que seja silêncio (YouTube, Instagram e alguns
    # players tratam mal um MP4 sem áudio). Só não sai se você escolher "sem áudio" na exportação.
    sai_audio = not so_um_quadro
    if (projeto.get("exportar") or {}).get("audio_kbps", 192) == 0 and (
            (projeto.get("exportar") or {}).get("recipiente") not in SO_SOM):     # "sem áudio" na exportação
        com_audio, sobre_com_som, musicas, sai_audio = False, [], [], False
    tipo = "mp4" if so_um_quadro else (projeto.get("exportar") or {}).get("recipiente", "mp4")
    so_som = tipo in SO_SOM
    if tipo in SEM_SOM:
        com_audio, sobre_com_som, musicas, sai_audio = False, [], [], False
    cmd = ["ffmpeg", "-y", "-nostats"] + ([] if so_um_quadro else ["-progress", "pipe:1"])
    partes: list[str] = []
    n_entrada = 0

    def entrada(c: dict) -> int:
        nonlocal n_entrada
        caminho, info = fontes[c["fonte"]]
        fonte_dur = c["fim"] - c["ini"]
        if c["fonte"] == PRETO:
            cmd.extend(["-f", "lavfi", "-t", f"{dur(c):.3f}", "-i", f"color=black:s={_par(info['largura'])}x{_par(info['altura'])}:r={fps:g}"])
        elif info.get("imagem"):
            cmd.extend(["-loop", "1", "-framerate", f"{fps:g}", "-t", f"{dur(c):.3f}", "-i", str(caminho)])
        elif c.get("congelado"):
            cmd.extend(["-ss", f"{c['ini']:.3f}", "-t", "1", "-i", str(caminho)])     # só precisa de 1 quadro
        else:
            cmd.extend(["-ss", f"{c['ini']:.3f}", "-t", f"{fonte_dur:.3f}", "-i", str(caminho)])
        n_entrada += 1
        return n_entrada - 1

    # ---- Vídeo 1: cada clipe vira um pedaço do mesmo tamanho e ritmo (velocidade e congelar aqui)
    for i, c in enumerate(projeto["v1"]):
        info = fontes[c["fonte"]][1]
        k = entrada(c)
        d = dur(c)
        if c.get("congelado"):
            tempo = (f"trim=end_frame=1,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration={d:.3f},"
                     f"fps={fps:g},trim=duration={d:.3f}")
        elif c.get("curva"):                        # curva de velocidade: 32 trechos de ritmo constante
            expr = curva_vel.setpts(curva_vel.segmentos(c["curva"], c["ini"], c["fim"]), c["ini"])
            tempo = f"setpts=PTS-STARTPTS,setpts='({expr})/TB',fps={fps:g}"
        elif c.get("vel", 1) != 1:
            tempo = f"setpts=(PTS-STARTPTS)/{c['vel']:.5f},fps={fps:g}"
        else:
            tempo = f"setpts=PTS-STARTPTS,fps={fps:g}"
        if c.get("pad_ini") or c.get("pad_fim"):    # transição no meio do corte sem imagem sobrando
            tempo += (f",tpad=start_mode=clone:start_duration={c.get('pad_ini', 0):.3f}"
                      f":stop_mode=clone:stop_duration={c.get('pad_fim', 0):.3f}")
        if c.get("estab"):                          # estabilizar: vidstab (2ª passada) ou deshake
            arq = (estab or {}).get(i)
            firme = (f"vidstabtransform=input={arq}:smoothing={efeitos.suavidade_estab(c['estab'])}:"
                     f"zoom=0:optzoom=1:interpol=bicubic," if arq else "deshake=rx=32:ry=32,")
            tempo = firme + tempo
        mov = movimento.filtros_v1(c, info["largura"], info["altura"], d)
        if mov:
            tempo += "," + ",".join(mov)
        partes.append(f"[{k}:v:0]{_hdr(info)}{tempo}[c{i}]")
        _encaixe(info, (ol, oa), projeto, f"c{i}", f"e{i}", partes)
        rotulo_e = f"e{i}"
        if movimento.mexe_imagem_v1(c.get("kf") or []):        # keyframes: posição, tamanho, giro, opacidade
            partes.extend(movimento.filtros_kf_v1(c["kf"], ol, oa, fps, d, f"e{i}", f"ek{i}"))
            rotulo_e = f"ek{i}"
        partes.append(f"[{rotulo_e}]format=yuv420p,{_luz_v1(c, d)}settb=AVTB[v{i}]")      # iguais para concat/xfade
        if com_audio:
            if tem_som(c) and not c.get("congelado") and not c.get("mudo") and c.get("vol", 1) > 0:
                _som_do_clipe(k, c, d, c.get("vol", 1) * som["original"], c.get("afade_in", 0), c.get("afade_out", 0),
                              str(i), f"a{i}", partes)
            else:                                   # foto, quadro congelado ou vídeo mudo: silêncio
                partes.append(f"anullsrc=r=48000:cl=stereo,atrim=0:{d:.3f}[a{i}]")

    # ---- junta os pedaços: emenda seca (concat) ou transição (xfade + acrossfade no som)
    atual_v, atual_a, comprimento = "v0", ("a0" if com_audio else None), dur(projeto["v1"][0])
    for i in range(1, len(projeto["v1"])):
        c = projeto["v1"][i]
        t = c.get("transicao")
        if t:
            partes.append(f"[{atual_v}][v{i}]xfade=transition={transicao_aceita(t['tipo'])}:duration={t['dur']:.3f}:"
                          f"offset={comprimento - t['dur']:.3f}[j{i}]")
            if com_audio:
                partes.append(f"[{atual_a}][a{i}]acrossfade=d={t['dur']:.3f}[ja{i}]")
            comprimento += dur(c) - t["dur"]
        else:
            if so_som:
                if com_audio:
                    partes.append(f"[{atual_a}][a{i}]concat=n=2:v=0:a=1[ja{i}]")
                partes.append(f"[{atual_v}][v{i}]concat=n=2:v=1:a=0[j{i}]")
            elif com_audio:
                partes.append(f"[{atual_v}][{atual_a}][v{i}][a{i}]concat=n=2:v=1:a=1[j{i}][ja{i}]")
            else:
                partes.append(f"[{atual_v}][v{i}]concat=n=2:v=1:a=0[j{i}]")
            comprimento += dur(c)
        atual_v, atual_a = f"j{i}", (f"ja{i}" if com_audio else None)
    caixa = projeto["enquadramento"].get("caixa")
    apaga = ",drawbox=color=black:t=fill" if projeto.get("v1_oculto") else ""       # camada escondida (o olhinho)
    partes.append(f"[{atual_v}]{_filtro_caixa(caixa, ol, oa) if caixa else 'null'}{apaga}[base]")
    if com_audio:
        partes.append(f"[{atual_a}]anull[orig]")

    # ---- Sobreposições (fotos, logos, outro vídeo pequeno): por cima, no momento certo
    atual = "base"
    for j, o in enumerate(projeto["v2"]):
        info = fontes[o["fonte"]][1]
        k = entrada(o)
        kf = o.get("kf") or []
        maior = max([p["escala"] for p in kf] + [o["escala"]]) if len(kf) >= 2 else o["escala"]
        largura = _par(maior * ol)
        d = dur(o)
        fim = o["inicio"] + d
        altura_s = _par(largura * info["altura"] / info["largura"] * o.get("esticar", 1))
        cadeia = f"[{k}:v:0]{_hdr(info)}setpts=(PTS-STARTPTS)/{o.get('vel', 1):.5f},fps={fps:g},scale={largura}:{altura_s}"
        if o.get("chroma"):                         # tela verde
            cadeia += "," + efeitos.filtro_chroma(o["chroma"])
        cadeia += ",format=rgba"
        if o.get("sem_fundo"):                      # Fase L: a pessoa recortada pela IA (máscara pronta)
            cmd.extend(["-ss", f"{o['ini']:.3f}", "-t", f"{o['fim'] - o['ini']:.3f}", "-i", info["matte"]])
            km = n_entrada
            n_entrada += 1
            partes.append(cadeia + f"[sf{j}]")
            partes.append(f"[{km}:v:0]setpts=(PTS-STARTPTS)/{o.get('vel', 1):.5f},fps={fps:g},"
                          f"scale={largura}:{altura_s},format=gray[mf{j}]")
            partes.append(f"[sf{j}][mf{j}]alphamerge[sfx{j}]")
            cadeia = f"[sfx{j}]null"
        m = o.get("mascara")
        if m:                                       # máscara: multiplica com a transparência que já existe
            partes.append(cadeia + f"[sm{j}]")
            partes.append(efeitos.fonte_mascara(largura, altura_s, m["forma"], m["raio"], m["suave"], fps, d, f"mk{j}"))
            if o.get("chroma") or o.get("sem_fundo"):
                partes.append(f"[sm{j}]split=2[smc{j}][sma{j}]")
                partes.append(f"[sma{j}]alphaextract[sal{j}]")
                partes.append(f"[sal{j}][mk{j}]blend=all_mode=multiply[sam{j}]")
                partes.append(f"[smc{j}][sam{j}]alphamerge[sx{j}]")
            else:
                partes.append(f"[sm{j}][mk{j}]alphamerge[sx{j}]")
            cadeia = f"[sx{j}]null"
        b = round(o.get("borda", {}).get("largura", 0) * largura)
        if b and not m:                             # moldura (Picture-in-Picture)
            cadeia += f",pad=iw+{2 * b}:ih+{2 * b}:{b}:{b}:color={o['borda']['cor']}"
        anim, _ = movimento.filtros_sobre(o, largura + 2 * (b if not m else 0), altura_s + 2 * (b if not m else 0), maior)
        cadeia += "," + ",".join(anim) + f",setpts=PTS+{o['inicio']:.3f}/TB"
        if o.get("fade_in"):
            cadeia += f",fade=t=in:st={o['inicio']:.3f}:d={o['fade_in']:.3f}:alpha=1"
        if o.get("fade_out"):
            cadeia += f",fade=t=out:st={fim - o['fade_out']:.3f}:d={o['fade_out']:.3f}:alpha=1"
        partes.append(cadeia + f"[s{j}]")
        if j in sobre_com_som:                      # o som do vídeo de cima, no mesmo momento
            ms = round(o["inicio"] * 1000)
            fi, fo = o.get("fade_in", 0), o.get("fade_out", 0)
            partes.append(f"[{k}:a:0]asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,"
                          f"{_limpeza(o)}{_atempo(o.get('vel', 1))},volume={o['som'] * som['sobre']:.3f}"
                          + (f",afade=t=in:d={fi:.3f}" if fi else "")
                          + (f",afade=t=out:st={max(0, d - fo):.3f}:d={fo:.3f}" if fo else "")
                          + f",adelay={ms}|{ms}[so{j}]")
        px = (f"'{movimento.expressao(kf, 'x', 't', o['inicio'], ol)}'" if movimento.varia(kf, "x") else f"{o['x'] * ol:.1f}")
        py = (f"'{movimento.expressao(kf, 'y', 't', o['inicio'], oa)}'" if movimento.varia(kf, "y") else f"{o['y'] * oa:.1f}")
        px = px[:-1] + "-w/2'" if px.startswith("'") else px + "-w/2"
        py = py[:-1] + "-h/2'" if py.startswith("'") else py + "-h/2"
        partes.append(f"[{atual}][s{j}]overlay=x={px}:y={py}:eof_action=pass:"
                      f"enable='between(t,{o['inicio']:.3f},{fim:.3f})'[o{j}]")
        atual = f"o{j}"

    # ---- Desfoque/pixelado de regiões (rosto, placa…): sobre tudo o que está embaixo
    if projeto.get("fx"):
        atual = efeitos.filtros_fx(projeto["fx"], atual, ol, oa, fps, duracao_final(projeto), partes)

    # ---- Música e mixagem final
    if sai_audio:
        total = duracao_final(projeto)
        trilhas = []
        if com_audio:
            trilhas.append("orig")
        else:                                       # sem som original: um silêncio do tamanho do vídeo
            partes.append(f"anullsrc=r=48000:cl=stereo,atrim=0:{total:.3f}[orig]")
            trilhas.append("orig")
        trilhas += [f"so{j}" for j in sobre_com_som]
        if musicas:
            nomes, vozes = [], []
            for m_i, m in enumerate(musicas):
                caminho = fontes[m["fonte"]][0]
                d = dur(m)
                cmd.extend(["-ss", f"{m['ini']:.3f}", "-t", f"{m['fim'] - m['ini']:.3f}", "-i", str(caminho)])
                k = n_entrada
                n_entrada += 1
                ms = round(m["inicio"] * 1000)
                if m.get("separado"):
                    _som_do_clipe(k, m, d, ganho(m), m["fade_in"], m["fade_out"], f"m{m_i}", f"ms{m_i}", partes)
                    partes.append(f"[ms{m_i}]adelay={ms}|{ms}[m{m_i}]")
                else:
                    partes.append(f"[{k}:a:0]asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,"
                                  f"{_limpeza(m)}{_atempo(m.get('vel', 1))},volume={ganho(m):.3f}"
                                  + (f",afade=t=in:d={m['fade_in']:.3f}" if m["fade_in"] else "")
                                  + (f",afade=t=out:st={max(0, d - m['fade_out']):.3f}:d={m['fade_out']:.3f}" if m["fade_out"] else "")
                                  + f",adelay={ms}|{ms}[m{m_i}]")
                (vozes if m.get("narracao") or m.get("separado") else nomes).append(f"m{m_i}")
            def juntar(lista: list[str], rotulo: str) -> None:
                if len(lista) > 1:
                    partes.append("".join(f"[{x}]" for x in lista) + f"amix=inputs={len(lista)}:normalize=0:duration=longest[{rotulo}]")
                else:
                    partes.append(f"[{lista[0]}]anull[{rotulo}]")
            if vozes:
                juntar(vozes, "narr")
            if nomes:
                juntar(nomes, "mus")
            # "ducking": a música abaixa sozinha quando alguém fala — no vídeo (som original) ou na narração
            chaves = (["orig"] if com_audio else []) + (["narr"] if vozes else [])
            if nomes and som["abaixar"] and chaves:
                fontes_chave = []
                for ch in chaves:                   # cada voz: uma cópia vai para a mixagem, outra comanda o "abaixar"
                    partes.append(f"[{ch}]asplit=2[{ch}_m][{ch}_ch]")
                    if ch in trilhas:
                        trilhas[trilhas.index(ch)] = f"{ch}_m"
                    else:
                        trilhas.append(f"{ch}_m")
                    fontes_chave.append(f"{ch}_ch")
                if len(fontes_chave) > 1:
                    partes.append("".join(f"[{x}]" for x in fontes_chave) + "amix=inputs=2:normalize=0:duration=longest[chave]")
                    chave = "chave"
                else:
                    chave = fontes_chave[0]
                razao = 2 + som["quanto"] * 18
                partes.append(f"[mus][{chave}]sidechaincompress=threshold=0.015:ratio={razao:.1f}:"
                              f"attack=15:release=350:makeup=1[musd]")
                trilhas.append("musd")
            else:
                if nomes:
                    trilhas.append("mus")
                if vozes:
                    trilhas.append("narr")
        alvo = projeto["exportar"].get("volume", 0)
        # sem alvo: só o limitador (nada estoura). Com alvo: deixa o som no nível que a plataforma espera
        # (vídeo baixo sobe, alto desce sem perder força), com pico máximo de −1,5 dB
        final = (f"loudnorm=I={alvo}:TP=-1.5:LRA=11,aresample=48000,alimiter=limit=0.89:level=0"
                 if alvo else "alimiter=limit=0.97:level=0")
        if len(trilhas) > 1:
            partes.append("".join(f"[{x}]" for x in trilhas)
                          + f"amix=inputs={len(trilhas)}:normalize=0:duration=first:dropout_transition=0,"
                            f"{final}[aud]")
        else:
            partes.append(f"[{trilhas[0]}]{final}[aud]")

    cor = filtro_cor(projeto["cor"])
    # os textos vêm DEPOIS da cor (o tom do vídeo não muda a cor que você escolheu para a letra)
    letras = [f"ass={ass[0]}:fontsdir={ass[1]}"] if ass and projeto.get("tx") else []
    # GIF: 12 quadros por segundo e até 640 px (senão fica enorme); cada quadro com a sua paleta de cores
    gif = ["fps=12", "scale='min(640,iw)':-2:flags=lanczos", "split[gp1][gp2]"] if tipo == "gif" else []
    partes.append(f"[{atual}]" + ",".join(cor + letras + ["setsar=1"] + (gif or ["format=yuv420p"])) + ("" if gif else "[vf]"))
    if gif:
        partes.append("[gp1]palettegen=stats_mode=single[gpal]")
        partes.append("[gp2][gpal]paletteuse=new=1:dither=bayer:bayer_scale=4[vf]")
    if so_som:
        partes[:] = _so_o_que_sai(partes, "aud")

    if not so_um_quadro and (projeto["v2"] or any(c.get("transicao") for c in projeto["v1"])):
        _separar_som(cmd, partes)
    cmd += ["-filter_complex", ";".join(partes)] + ([] if so_som else ["-map", "[vf]"])
    if so_um_quadro:
        cmd += ["-frames:v", "1", "-q:v", "2"]
    else:
        kbps = (projeto.get("exportar") or {}).get("audio_kbps", 192)
        if sai_audio and (kbps or so_som):
            kbps = kbps or 192
            som_args = {"webm": ["-c:a", "libopus", "-b:a", f"{min(kbps, 256)}k"], "avi": ["-c:a", "libmp3lame", "-b:a", f"{kbps}k"],
                        "mp3": ["-c:a", "libmp3lame", "-b:a", f"{kbps}k"], "wav": ["-c:a", "pcm_s16le"],
                        }.get(tipo, ["-c:a", "aac", "-b:a", f"{kbps}k"])
            cmd += ["-map", "[aud]", *som_args]
        cmd += [*codec, "-t", f"{duracao_final(projeto):.3f}"]
        if tipo in ("mp4", "mov"):
            cmd += ["-movflags", "+faststart"]
    cmd.append(str(saida))
    return cmd


def _separar_som(cmd: list[str], partes: list[str]) -> None:
    """v2.5.1: abre o som de cada clipe por uma entrada só dele (-vn), separada da imagem.

    A mistura de som das transições (acrossfade) pede o som do clipe seguinte muito antes da hora. Com som e
    imagem na mesma entrada, o FFmpeg lia os dois juntos e guardava na memória, sem compactar, TODOS os
    quadros dos próximos clipes: 6 clipes de 30 s passavam de 6 GB, o computador ia para a memória em disco e
    3 minutos de vídeo levavam 49. Separado: ~0,6 GB e o primeiro quadro sai na hora."""
    inicio = cmd.index("-progress") + 2
    entradas, atual = [], []
    for x in cmd[inicio:]:
        atual.append(x)
        if len(atual) > 1 and atual[-2] == "-i":
            entradas.append(atual)
            atual = []
    texto = ";".join(partes)
    novo = {}
    for k, args in enumerate(entradas):
        if f"[{k}:a:" in texto and f"[{k}:v:" in texto:
            novo[k] = len(entradas) + len(novo)
            # começo do arquivo: sem "-ss 0" (a busca, só no som, pulava os primeiros 0,06 s de alguns .mkv)
            if args[:1] == ["-ss"] and float(args[1]) == 0:
                args = args[2:]
            cmd += ["-vn", *args]
    if novo:
        partes[:] = [re.sub(r"\[(\d+):a:", lambda m: f"[{novo.get(int(m[1]), int(m[1]))}:a:", x) for x in partes]
        # o tempo 0 de cada entrada já é o começo do clipe: se o som vier um pouco depois, entra silêncio (em
        # vez de puxar o som para frente e perder a sincronia com a imagem)
        for i, x in enumerate(partes):
            m = re.match(r"\[(\d+):a:0\]asetpts=PTS-STARTPTS,aresample=48000,", x)
            if m and int(m[1]) in novo.values():
                partes[i] = f"[{m[1]}:a:0]aresample=48000:async=1:first_pts=0," + x[m.end():]


# ================================================================ exportar
def nome_livre(pasta: Path, base: str, sufixo: str) -> Path:
    """'video_editado.mp4'; se já existir, 'video_editado 2.mp4' (nunca apaga o que você já tem)."""
    alvo = pasta / f"{base}{sufixo}"
    n = 2
    while alvo.exists():
        alvo = pasta / f"{base} {n}{sufixo}"
        n += 1
    return alvo


def exportar(
    projeto: dict,
    fontes: Fontes,
    pasta: Path,
    nome_base: str,
    ao_progresso: Callable[[float], None],
    foi_cancelado: Callable[[], bool],
    log: Callable[[str], None] = lambda t: None,
    ao_etapa: Callable[[str], None] = lambda t: None,
    sufixo: str = "_editado",
    ao_codificador: Callable[[str], None] = lambda t: None,
) -> Path:
    fontes = dict(fontes)
    projeto = normalizar(projeto, fontes)
    if not projeto["v1"]:
        raise ValueError("Nada para exportar: a linha do tempo está vazia.")
    tipo = projeto["exportar"]["recipiente"]
    saida = nome_livre(pasta, f"{nome_base}{sufixo}", f".{tipo}")
    parcial = saida.with_name(f".{saida.stem}.parcial.{tipo}")
    total = duracao_final(projeto)
    largura, altura = tamanho_final(projeto, fontes)
    n_trans = sum(1 for c in projeto["v1"] if c.get("transicao"))
    log(f"Exportando {len(projeto['v1'])} clipe(s), {n_trans} transição(ões) e {len(projeto['v2'])} sobreposição(ões), "
        f"{total:.1f} s, {largura}×{altura}…")

    ass = _preparar_textos(projeto, fontes, pasta)
    placa = hardware.obter(timeout=30)
    tentativas = args_video(projeto["exportar"], placa)
    try:
        estab = _analisar_tremores(projeto, fontes, pasta, ao_progresso, foi_cancelado, ao_etapa)
        ao_etapa("")
        for i, codec in enumerate(tentativas):
            pela_placa = bool(codec) and codec[1].split("_")[-1] in ("nvenc", "amf", "qsv", "vaapi", "videotoolbox", "mf")
            ao_codificador(f"placa de vídeo ({placa.nome})" if pela_placa and placa is not None else "processador")
            cmd = montar_comando(projeto, fontes, parcial.resolve(), codec, ass=ass, estab=estab)
            try:
                ffmpeg_utils.rodar_com_progresso(cmd, total, cwd=pasta, ao_progresso=ao_progresso,
                                                 foi_cancelado=foi_cancelado, apagar_se_cancelar=parcial,
                                                 fps=quadros_por_segundo(projeto, fontes) if tipo not in ("gif", *SO_SOM) else 0.0)
                break
            except subprocess.CalledProcessError as exc:
                if _terminou_inteiro(parcial, total, exc.stderr):
                    log("O FFmpeg terminou o vídeo e só deu erro ao fechar: o arquivo está inteiro e foi aproveitado.")
                    break
                parcial.unlink(missing_ok=True)
                if i == len(tentativas) - 1:
                    raise
                log("A placa de vídeo recusou este trabalho; continuando pelo processador…")
    finally:
        _limpar_textos(pasta)
    parcial.replace(saida)
    registro.info("Vídeo editado salvo: %s", saida)
    return saida


def _terminou_inteiro(arquivo: Path, total: float, mensagens: str | None) -> bool:
    """v2.5.1: o driver de algumas placas derruba o FFmpeg DEPOIS de o vídeo ficar pronto. Antes, o arquivo
    bom era apagado e tudo recomeçava pelo processador. Só vale se o FFmpeg fechou o arquivo (a linha final
    "muxing overhead"), a duração bate e o último pedaço abre sem erro."""
    if "muxing overhead" not in (mensagens or "") or not arquivo.is_file():
        return False
    try:
        if abs(ffmpeg_utils.obter_info(arquivo).get("duracao", 0) - total) > 0.3:
            return False
        r = subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-sseof", "-2", "-i", str(arquivo), "-f", "null", "-"],
                           capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120,
                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return r.returncode == 0 and not r.stderr.strip()
    except Exception:                                     # noqa: BLE001
        return False


def _analisar_tremores(projeto: dict, fontes: Fontes, pasta: Path, ao_progresso, foi_cancelado,
                       ao_etapa) -> dict[int, str]:
    """1ª passada da estabilização (vidstabdetect): mede os tremores de cada clipe marcado.

    Sem o vidstab no FFmpeg, não analisa nada: o montar_comando usa o "deshake" (mais simples, 1 passada).
    """
    marcados = [(i, c) for i, c in enumerate(projeto["v1"]) if c.get("estab")]
    if not marcados or not efeitos.tem_vidstab():
        if marcados:
            registro.info("vidstab indisponível neste FFmpeg: estabilizando com deshake")
        return {}
    arquivos = {}
    for n, (i, c) in enumerate(marcados, 1):
        ao_etapa(f"Analisando tremores ({n} de {len(marcados)})…")
        nome = f"_ggtic_estab_{i}.trf"
        caminho, _ = fontes[c["fonte"]]
        cmd = ["ffmpeg", "-y", "-nostats", "-progress", "pipe:1", "-ss", f"{c['ini']:.3f}",
               "-t", f"{c['fim'] - c['ini']:.3f}", "-i", str(caminho), "-an",
               "-vf", f"vidstabdetect=shakiness={4 + 2 * c['estab']}:accuracy=15:result={nome}", "-f", "null", "-"]
        ffmpeg_utils.rodar_com_progresso(cmd, c["fim"] - c["ini"], cwd=pasta, ao_progresso=lambda f: None,
                                         foi_cancelado=foi_cancelado)
        arquivos[i] = nome
    return arquivos


def _preparar_textos(projeto: dict, fontes: Fontes, pasta: Path) -> tuple[str, str] | None:
    """Escreve o .ass dos textos e junta as fontes na pasta de saída (nomes simples)."""
    if not projeto.get("tx"):
        return None
    largura, altura = tamanho_final(projeto, fontes)
    (pasta / "_ggtic_textos.ass").write_text(textos.gerar_ass(projeto["tx"], largura, altura), encoding="utf-8")
    textos.preparar_fontes(pasta / "_ggtic_fontes")
    return "_ggtic_textos.ass", "_ggtic_fontes"


def _limpar_textos(pasta: Path) -> None:
    import shutil
    (pasta / "_ggtic_textos.ass").unlink(missing_ok=True)
    shutil.rmtree(pasta / "_ggtic_fontes", ignore_errors=True)
    for trf in pasta.glob("_ggtic_estab_*.trf"):
        trf.unlink(missing_ok=True)


# ================================================================== capa
def fatiar(projeto: dict, t0: float, t1: float) -> dict:
    """Só o pedaço [t0, t1] da sequência (para a capa). No meio de uma transição,
    fica o clipe que está entrando."""
    novo = dict(projeto, v1=[], v2=[])
    pos = posicoes(projeto["v1"])
    escolhido = None
    for c, (a, b) in zip(projeto["v1"], pos):
        if a <= t0 < b:
            escolhido = (c, a, b)                    # o último que cobre t0 (o que está entrando)
    if escolhido:
        c, a, b = escolhido
        fimp = min(t1, b)
        if c.get("congelado"):
            novo["v1"].append(dict(c, congelado=max(DURACAO_MINIMA, fimp - t0), transicao=None))
        else:
            z = c.get("zoom")
            if z:                                    # o zoom dinâmico "congela" no valor daquele instante
                u = min(1.0, max(0.0, (t0 - a) / max(0.05, b - a)))
                u = u * u * (3 - 2 * u) if z["suave"] else u
                zv = z["de"] + (z["para"] - z["de"]) * u
                z = dict(z, de=zv, para=zv)
            # keyframes (e a animação de entrada/saída, que já virou pontos): parados na pose daquele instante.
            # Antes o pedaço começava do ponto 0 — a capa de um clipe com animação de entrada saía preta.
            kf = c.get("kf") or []
            if kf:
                u0 = t0 - a
                kf = [dict({k: movimento.valor_em(kf, k, u0) for k in movimento.CAMPOS_V1}, t=0.0, curva="linear", suave=False)]
            novo["v1"].append(dict(c, ini=fonte_em(c, t0 - a), fim=fonte_em(c, fimp - a), transicao=None, zoom=z, _dur=None,
                                   kf=kf, anim=None, curva=c.get("curva"), fade_in=0, fade_out=0,
                                   pad_ini=0.0, pad_fim=0.0, _desloc=0.0, _cauda=0.0))
    for o in projeto["v2"]:
        d = dur(o)
        a, b = max(t0, o["inicio"]), min(t1, o["inicio"] + d)
        if b - a > 0.001:
            vel = o.get("vel", 1)
            # o "quanto já apareceu" do fade continua certo: guardamos o fade como se o clipe começasse antes
            parado = {k: movimento.valor_em(o["kf"], k, a - o["inicio"]) for k in movimento.CAMPOS} if o.get("kf") else {}
            novo["v2"].append(dict(o, ini=o["ini"] + (a - o["inicio"]) * vel, fim=o["ini"] + (b - o["inicio"]) * vel,
                                   inicio=a - t0, fade_in=0, fade_out=0, kf=[], **parado))
    novo["tx"] = [dict(t, inicio=t["inicio"] - t0) for t in projeto.get("tx", [])
                  if t["inicio"] < t1 and t["inicio"] + t["dur"] > t0]
    novo["fx"] = [dict(f, inicio=max(0.0, f["inicio"] - t0), dur=min(f["inicio"] + f["dur"], t1) - max(f["inicio"], t0),
                       kf=[], **({k: movimento.valor_em(f["kf"], k, max(0.0, t0 - f["inicio"])) for k in ("x", "y")}
                                 if f.get("kf") else {}))
                  for f in projeto.get("fx", []) if f["inicio"] < t1 and f["inicio"] + f["dur"] > t0]
    return novo


def capa(projeto: dict, fontes: Fontes, tempo: float, pasta: Path, nome_base: str) -> Path:
    """O quadro de `tempo` (já com faixas, formato e cor) salvo como JPG para miniatura.

    Em 16:9 sai em 1280×720, o tamanho recomendado para miniaturas do YouTube.
    """
    fontes = dict(fontes)
    projeto = normalizar(projeto, fontes)
    total = duracao_final(projeto)
    tempo = max(0.0, min(tempo, max(0.0, total - 0.1)))
    pedaco = fatiar(projeto, tempo, tempo + 0.2)
    if not pedaco["v1"]:
        raise ValueError("Não há imagem neste ponto da linha do tempo.")
    saida = nome_livre(pasta, f"{nome_base}_capa", ".jpg")
    ass = _preparar_textos(pedaco, fontes, pasta)
    try:
        cmd = montar_comando(pedaco, fontes, saida.resolve(), [], so_um_quadro=True, ass=ass)
        l, a = tamanho_final(pedaco, fontes)
        if abs(l / a - 16 / 9) < 0.02:
            cmd[-1:-1] = ["-s", "1280x720"]
        ffmpeg_utils._rodar(cmd, cwd=pasta)
    finally:
        _limpar_textos(pasta)
    registro.info("Capa salva: %s", saida)
    return saida


def quadro_exato(projeto: dict, fontes: Fontes, tempo: float, pasta_temp: Path) -> Path:
    """O quadro de `tempo` exatamente como vai sair (para conferir tela verde, cor por cor…).
    A estabilização não entra (ela precisa analisar o clipe inteiro)."""
    fontes = dict(fontes)
    projeto = normalizar(projeto, fontes)
    for c in projeto["v1"]:
        c["estab"] = 0
    total = duracao_final(projeto)
    tempo = max(0.0, min(tempo, max(0.0, total - 0.1)))
    pedaco = fatiar(projeto, tempo, tempo + 0.2)
    if not pedaco["v1"]:
        raise ValueError("Não há imagem neste ponto da linha do tempo.")
    pasta_temp.mkdir(parents=True, exist_ok=True)
    for velho in pasta_temp.glob("quadro_*.jpg"):
        velho.unlink(missing_ok=True)
    import time as _t
    saida = pasta_temp / f"quadro_{int(_t.time() * 1000)}.jpg"
    ass = _preparar_textos(pedaco, fontes, pasta_temp)
    try:
        ffmpeg_utils._rodar(montar_comando(pedaco, fontes, saida.resolve(), [], so_um_quadro=True, ass=ass),
                            cwd=pasta_temp)
    finally:
        _limpar_textos(pasta_temp)
    return saida


# ============================================== tira de quadros e onda do áudio
def tira_de_quadros(video: Path, duracao: float, destino: Path, quadros: int = 40, altura: int = 110) -> Path:
    """Uma imagem com N quadros lado a lado, para o fundo dos clipes na linha do tempo.

    Só os quadros-chave são decodificados (-skip_frame nokey): rápido até em vídeos longos.
    """
    if duracao > 90:
        try:
            return _tira_por_saltos(video, duracao, destino, quadros, altura)
        except Exception as exc:                                  # noqa: BLE001
            registro.info("Tira por saltos falhou (%s); lendo o vídeo inteiro.", exc)
    taxa = max(quadros / max(duracao, 0.1), 0.0005)
    for so_chave in (True, False):     # vídeo curto com um quadro-chave só: a 2ª tentativa decodifica tudo
        cmd = ["ffmpeg", "-y"] + (["-skip_frame", "nokey"] if so_chave else []) + ["-i", str(video), "-an",
               "-vf", f"fps={taxa:.6f},scale=-2:{altura},tile={quadros}x1",
               "-frames:v", "1", "-q:v", "4", str(destino)]
        try:
            ffmpeg_utils._rodar(cmd)
        except subprocess.CalledProcessError:
            if not so_chave:
                raise
        if destino.exists() and destino.stat().st_size > 0:
            break
    return destino


def _tira_por_saltos(video: Path, duracao: float, destino: Path, quadros: int, altura: int) -> Path:
    """Vídeos longos: em vez de ler o arquivo inteiro, pula direto para cada ponto e pega o quadro-chave
    mais perto (4 de cada vez). Lê cerca de 1 MB por miniatura em vez do arquivo todo (muito mais rápido
    em vídeos de meia hora ou mais, principalmente em HD comum)."""
    import shutil
    import tempfile
    from concurrent.futures import ThreadPoolExecutor
    pasta = Path(tempfile.mkdtemp(prefix="tira_", dir=destino.parent))
    try:
        def um(i: int) -> bool:
            saida = pasta / f"q_{i:03d}.jpg"
            cmd = ["ffmpeg", "-y", "-v", "error", "-skip_frame", "nokey", "-noaccurate_seek",
                   "-ss", f"{(i + 0.5) * duracao / quadros:.3f}", "-i", str(video), "-an", "-sn", "-dn",
                   "-frames:v", "1", "-vf", f"scale=-2:{altura}", "-q:v", "4", str(saida)]
            try:
                ffmpeg_utils._rodar(cmd)
            except subprocess.CalledProcessError:
                return False
            return saida.exists() and saida.stat().st_size > 0
        with ThreadPoolExecutor(max_workers=4) as grupo:
            certos = list(grupo.map(um, range(quadros)))
        if sum(certos) < quadros * 0.7:
            raise RuntimeError(f"só {sum(certos)} de {quadros} quadros")
        # um ponto que falhou (fim do arquivo, quadro estragado) usa o vizinho: a tira continua inteira
        for i, ok in enumerate(certos):
            if not ok:
                vizinho = next(j for j in sorted(range(quadros), key=lambda j: abs(j - i)) if certos[j])
                shutil.copyfile(pasta / f"q_{vizinho:03d}.jpg", pasta / f"q_{i:03d}.jpg")
        ffmpeg_utils._rodar(["ffmpeg", "-y", "-v", "error", "-i", str(pasta / "q_%03d.jpg"),
                             "-vf", f"tile={quadros}x1", "-frames:v", "1", "-q:v", "4", str(destino)])
        return destino
    finally:
        shutil.rmtree(pasta, ignore_errors=True)


def onda_do_audio(video: Path, destino: Path, largura: int = 1600, altura: int = 90) -> Path | None:
    """Desenho da onda sonora (dourado, fundo transparente), para ver onde há fala."""
    cmd = ["ffmpeg", "-y", "-i", str(video), "-vn", "-filter_complex",
           f"aformat=channel_layouts=mono,showwavespic=s={largura}x{altura}:colors=#C9A66B:scale=sqrt",
           "-frames:v", "1", str(destino)]
    try:
        ffmpeg_utils._rodar(cmd)
        return destino
    except subprocess.CalledProcessError:
        return None
