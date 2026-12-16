"""Estilos de legenda: fonte, cor, contorno, sombra e posição de cada "abordagem".

FONTE ÚNICA: estes mesmos números desenham
  - a legenda queimada no vídeo (arquivo .ass gerado por gerar_ass), e
  - a prévia ao vivo na tela (o app.js recebe estes valores e monta o CSS).
Por isso o que você vê no player é o que sai no vídeo.

MEDIDAS: tamanho, contorno, sombra e espaçamento estão em pixels de um vídeo
DEITADO de 1080 linhas (1920×1080). Para outros tamanhos, tudo é escalado.
Vídeos EM PÉ (Reels/Shorts) recebem um ajuste extra (ver fator_escala), senão
a letra ficaria gigante, porque o vídeo é muito mais alto do que largo.

CORES: escreva como no CSS ("#F2E8D5"). A transparência vai de 0 (opaco) a 255.

Para criar um estilo novo:
  1. Ponha a fonte .ttf numa pasta nova em  legendas/fontes_legenda/<id>/
     (o nome interno da fonte vai em `fonte`)
  2. Coloque a mesma fonte em .woff2 em  interface/fontes/  e registre no fontes.css
     (o nome vai em `fonte_web`)
  3. Acrescente um Estilo na lista ESTILOS abaixo. Pronto: a miniatura e a prévia
     aparecem sozinhas na tela.
"""

import math
import re
import struct
from dataclasses import asdict, dataclass, fields
from functools import lru_cache
from pathlib import Path

from . import config

PASTA_FONTES = config.recurso("legendas", "fontes_legenda")
REFERENCIA = 1080        # as medidas abaixo valem para um vídeo de 1080 linhas, deitado


@lru_cache(maxsize=None)
def metricas_fonte(pasta: Path) -> tuple[int, int, int]:
    """Lê do .ttf: unidades por "em", altura acima e abaixo da linha (usWinAscent/Descent).

    Por que isso importa: no .ass (e no FFmpeg), o TAMANHO da fonte é a altura da
    linha inteira (do topo do "Á" ao fundo do "g"). No CSS, o tamanho é o "em",
    uma régua menor. A proporção muda de fonte para fonte, então lemos do arquivo
    para a prévia na tela sair do mesmo tamanho que o vídeo.
    """
    try:
        dados = next(Path(pasta).glob("*.ttf")).read_bytes()
        n_tabelas = struct.unpack(">H", dados[4:6])[0]
        tabelas = {}
        for i in range(n_tabelas):
            reg = dados[12 + 16 * i: 28 + 16 * i]
            tabelas[reg[:4].decode("latin-1")] = struct.unpack(">I", reg[8:12])[0]
        upem = struct.unpack(">H", dados[tabelas["head"] + 18: tabelas["head"] + 20])[0]
        os2 = tabelas["OS/2"]
        acima, abaixo = struct.unpack(">HH", dados[os2 + 74: os2 + 78])
        if acima + abaixo:
            return upem, acima, abaixo
    except Exception:
        pass
    return 1000, 1000, 250          # valores típicos, se algo der errado


@dataclass
class Estilo:
    id: str
    nome: str
    descricao: str
    fonte: str                 # nome interno do .ttf (para o FFmpeg)
    fonte_web: str             # nome da fonte no CSS (para a prévia)
    peso_web: int
    italico: bool
    tamanho: float             # px num vídeo 1920×1080
    cor: str
    cor_contorno: str
    contorno: float
    cor_sombra: str
    sombra: float
    transp_contorno: int = 0
    transp_sombra: int = 120
    espacamento: float = 0.0
    posicao: float = 9.0       # altura padrão, em % da altura do vídeo, a partir de baixo
    cor_destaque: str = "#E8C47A"   # cor da palavra cantada/falada no karaokê
    # ---- Fase I: estilos próprios
    base: str = ""             # de qual estilo vem a fonte (pasta em fontes_legenda); "" = o próprio id
    maiusculas: bool = False   # TUDO EM MAIÚSCULAS (comum em Shorts e Reels)
    caixa: bool = False        # fundo em caixa atrás do texto (como na Netflix)
    cor_caixa: str = "#000000"
    transp_caixa: int = 90     # 0 = caixa opaca · 255 = invisível
    cor_enfase: str = ""       # cor das palavras *destacadas* ("" = a mesma do karaokê)
    proprio: bool = False      # criado por você (pode editar e apagar)

    @property
    def pasta_fonte(self) -> Path:
        return PASTA_FONTES / (self.base or self.id)

    @property
    def enfase(self) -> str:
        return self.cor_enfase or self.cor_destaque

    def para_tela(self) -> dict:
        """Os dados que a página usa para desenhar miniatura e prévia."""
        def rgba(hex_rgb: str, transp: int) -> str:
            h = hex_rgb.lstrip("#")
            r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
            return f"rgba({r},{g},{b},{round(1 - transp / 255, 3)})"
        upem, acima, abaixo = metricas_fonte(self.pasta_fonte)
        return {
            "id": self.id, "nome": self.nome, "descricao": self.descricao,
            # conversão do tamanho do .ass para o "em" do CSS (ver metricas_fonte)
            "em": round(upem / (acima + abaixo), 4),
            "altura_linha": round((acima + abaixo) / upem, 4),
            "fonte": self.fonte_web, "peso": self.peso_web, "italico": self.italico,
            "tamanho": self.tamanho, "cor": self.cor,
            "contorno": self.contorno, "cor_contorno": rgba(self.cor_contorno, self.transp_contorno),
            "sombra": self.sombra, "cor_sombra": rgba(self.cor_sombra, self.transp_sombra),
            "espacamento": self.espacamento, "posicao": self.posicao,
            "cor_destaque": self.cor_destaque,
            "base": self.base or self.id, "maiusculas": self.maiusculas, "caixa": self.caixa,
            "cor_caixa": rgba(self.cor_caixa, self.transp_caixa), "cor_enfase": self.enfase,
            "proprio": self.proprio,
            # os valores "crus", para o editor de estilos
            "editar": {k: v for k, v in asdict(self).items()},
        }


ESTILOS = [
    Estilo(
        id="filosofico", nome="Filosófico", descricao="Itálico de livro, tom de papel",
        fonte="Legenda Filosofico", fonte_web="Cormorant Garamond", peso_web=600, italico=True,
        tamanho=80, cor="#F2E8D5",
        cor_contorno="#1A1410", contorno=2.6, transp_contorno=40,
        cor_sombra="#000000", sombra=5, transp_sombra=110,
        cor_destaque="#F2B84B",
    ),
    Estilo(
        id="tecnologico", nome="Tecnológico", descricao="Geométrico, para jogos e tech",
        fonte="Legenda Tecnologico", fonte_web="Chakra Petch", peso_web=600, italico=False,
        tamanho=72, cor="#E9F7FF", espacamento=2,
        cor_contorno="#06121F", contorno=5.5,
        cor_sombra="#00C2FF", sombra=3, transp_sombra=150,
        cor_destaque="#39D0FF",
    ),
    Estilo(
        id="classico", nome="Clássico", descricao="Neutro e legível, para tudo",
        fonte="Legenda Classico", fonte_web="Inter", peso_web=600, italico=False,
        tamanho=64, cor="#FFFFFF",
        cor_contorno="#000000", contorno=5,
        cor_sombra="#000000", sombra=2.5, transp_sombra=140,
        cor_destaque="#FFE14D",
    ),
    Estilo(
        id="manuscrito", nome="Manuscrito", descricao="À mão, para músicas e escritas",
        fonte="Legenda Manuscrito", fonte_web="Caveat", peso_web=600, italico=False,
        tamanho=94, cor="#FFF4E0",
        cor_contorno="#2A1E14", contorno=3.3, transp_contorno=30,
        cor_sombra="#000000", sombra=4.5, transp_sombra=120,
        cor_destaque="#FFB38A",
    ),
]

ESTILO_PADRAO = "filosofico"
FONTES_BASE = {e.id: e for e in ESTILOS}          # as 4 fontes que vão junto com o programa


# ====================================================== estilos próprios (Fase I)
# Ficam nas preferências (preferencias.json → "estilos_proprios"). Cada um usa uma das 4
# fontes do programa (campo "base"); o resto (cores, tamanho, contorno, caixa…) é seu.
_HEX = re.compile(r"^#[0-9A-Fa-f]{6}$")
_LIMITES = {"tamanho": (24, 160), "contorno": (0, 14), "sombra": (0, 14), "espacamento": (-4, 16),
            "posicao": (1, 90), "transp_contorno": (0, 255), "transp_sombra": (0, 255), "transp_caixa": (0, 255)}


def de_dict(d: dict, proprio: bool = True) -> Estilo:
    """Monta um Estilo a partir do que veio da tela (ou de um arquivo .ggestilo), conferindo tudo."""
    base = d.get("base") if d.get("base") in FONTES_BASE else "classico"
    b = FONTES_BASE[base]
    dados = asdict(b)
    for f in fields(Estilo):
        if f.name not in d or f.name in ("fonte", "fonte_web", "peso_web", "base", "proprio"):
            continue
        v = d[f.name]
        if f.type in ("float", float) or f.name in _LIMITES:
            try:
                v = float(v)
            except (TypeError, ValueError):
                continue
            lo, hi = _LIMITES.get(f.name, (-1e9, 1e9))
            v = max(lo, min(hi, v))
            if f.name.startswith("transp"):
                v = int(round(v))
        elif f.name.startswith("cor"):
            if not (isinstance(v, str) and (_HEX.match(v) or (f.name == "cor_enfase" and v == ""))):
                continue
            v = v.upper()
        elif f.name in ("italico", "maiusculas", "caixa"):
            v = bool(v)
        else:
            v = str(v)[:80]
        dados[f.name] = v
    nome = " ".join(str(d.get("nome") or "Meu estilo").split())[:40] or "Meu estilo"
    ident = str(d.get("id") or "")
    if not re.fullmatch(r"p_[a-z0-9_]{1,40}", ident):
        ident = "p_" + (re.sub(r"[^a-z0-9]+", "_", _sem_acento(nome).lower()).strip("_") or "estilo")[:30]
    dados.update(id=ident, nome=nome, base=base, proprio=proprio,
                 descricao=str(d.get("descricao") or f"Seu estilo · fonte {b.nome}")[:80])
    return Estilo(**dados)


def _sem_acento(t: str) -> str:
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", t) if unicodedata.category(c) != "Mn")


def proprios() -> list[Estilo]:
    from . import modelos                           # aqui dentro: evita import circular
    saida = []
    for d in modelos._ler_prefs().get("estilos_proprios", []):
        if isinstance(d, dict):
            try:
                saida.append(de_dict(d))
            except Exception:                       # noqa: BLE001
                continue
    return saida


def todos() -> list[Estilo]:
    return ESTILOS + proprios()


def salvar_proprio(d: dict, novo: bool = False) -> Estilo:
    """Grava (ou atualiza) um estilo seu. novo=True sempre cria um id novo (ex.: "Salvar como novo")."""
    from . import modelos
    if novo:
        d = {**d, "id": ""}
    e = de_dict(d)
    prefs = modelos._ler_prefs()
    lista = [x for x in prefs.get("estilos_proprios", []) if isinstance(x, dict)]
    ids = {x.get("id") for x in lista}
    if novo or e.id not in ids:                     # id novo: não pode repetir um que já existe
        base_id, n = e.id, 2
        while e.id in ids or any(x.id == e.id for x in ESTILOS):
            e.id = f"{base_id[:36]}_{n}"
            n += 1
        lista.append(asdict(e))
    else:
        lista = [asdict(e) if x.get("id") == e.id else x for x in lista]
    prefs["estilos_proprios"] = lista
    modelos._gravar_prefs(prefs)
    return e


def remover_proprio(id_estilo: str) -> None:
    from . import modelos
    prefs = modelos._ler_prefs()
    prefs["estilos_proprios"] = [x for x in prefs.get("estilos_proprios", []) if isinstance(x, dict) and x.get("id") != id_estilo]
    modelos._gravar_prefs(prefs)


# Biblioteca: estilos prontos para acrescentar aos seus com um clique
BIBLIOTECA = [
    {"nome": "Caixa preta", "descricao": "Fundo escuro atrás do texto, como nos streamings", "base": "classico",
     "tamanho": 58, "cor": "#FFFFFF", "contorno": 0, "sombra": 0, "caixa": True, "cor_caixa": "#000000",
     "transp_caixa": 70, "cor_destaque": "#FFD84D", "posicao": 8},
    {"nome": "Amarelo de DVD", "descricao": "O clássico amarelo com contorno preto", "base": "classico",
     "tamanho": 66, "cor": "#FFE14D", "contorno": 4.5, "cor_contorno": "#000000", "sombra": 3, "cor_destaque": "#FFFFFF"},
    {"nome": "Shorts impacto", "descricao": "MAIÚSCULAS grossas, contorno forte", "base": "tecnologico",
     "tamanho": 84, "cor": "#FFFFFF", "contorno": 8, "cor_contorno": "#000000", "sombra": 4, "maiusculas": True,
     "cor_destaque": "#FFE14D", "cor_enfase": "#FF4FA3", "posicao": 30},
    {"nome": "Neon", "descricao": "Brilho ciano, para jogos e noite", "base": "tecnologico",
     "tamanho": 74, "cor": "#E6FDFF", "contorno": 2.5, "cor_contorno": "#00D9FF", "transp_contorno": 40,
     "sombra": 6, "cor_sombra": "#00B7FF", "transp_sombra": 60, "cor_destaque": "#FF4FD8"},
    {"nome": "Podcast grande", "descricao": "Letra grande e calma, caixa suave", "base": "classico",
     "tamanho": 86, "cor": "#F7F3EA", "contorno": 0, "sombra": 0, "caixa": True, "cor_caixa": "#14110F",
     "transp_caixa": 40, "cor_destaque": "#F2B84B", "posicao": 14},
    {"nome": "Poema", "descricao": "Itálico de livro, sem caixa, sombra longa", "base": "filosofico",
     "tamanho": 88, "italico": True, "cor": "#FFF6E6", "contorno": 1.5, "cor_contorno": "#1A1410", "transp_contorno": 60,
     "sombra": 8, "transp_sombra": 90, "cor_destaque": "#F2B84B"},
    {"nome": "Bilhete", "descricao": "À mão, em papel claro", "base": "manuscrito",
     "tamanho": 96, "cor": "#2A1E14", "contorno": 0, "sombra": 0, "caixa": True, "cor_caixa": "#F4ECDC",
     "transp_caixa": 10, "cor_destaque": "#B4452F"},
    {"nome": "Minimal", "descricao": "Pequena, branca, só uma sombra", "base": "classico",
     "tamanho": 52, "cor": "#FFFFFF", "contorno": 0, "sombra": 3, "transp_sombra": 60, "cor_destaque": "#9FE3FF"},
]


def biblioteca() -> list[dict]:
    from . import plugins                            # estilos que vêm de plugins também aparecem aqui
    extras = plugins.contribuicoes()["estilos"]
    return [de_dict(d, proprio=False).para_tela() | {"modelo": {k: v for k, v in d.items() if k != "id"}}
            for d in BIBLIOTECA + extras]


def obter(id_estilo: str) -> Estilo:
    for e in todos():
        if e.id == id_estilo:
            return e
    return FONTES_BASE[ESTILO_PADRAO]


# =============================================================== escala
def fator_escala(largura: int, altura: int) -> float:
    """Quanto multiplicar as medidas de referência para ESTE vídeo.

    Deitado (16:9): proporcional à altura.  1080p → 1.0 ; 720p → 0.67 ; 4K → 2.0
    Em pé (9:16): a altura sozinha deixaria a letra enorme; usamos a raiz da
    proporção como freio, o que dá uma letra confortável para celular.
    """
    if not largura or not altura:
        return 1.0
    freio = min(1.0, math.sqrt((largura / altura) / (16 / 9)))
    return (altura / REFERENCIA) * freio


# =========================================================== arquivo .ass
def _cor_ass(hex_rgb: str, transp: int = 0) -> str:
    """'#F2E8D5' → '&H00D5E8F2'  (o .ass guarda as cores ao contrário: BGR)."""
    h = hex_rgb.lstrip("#")
    return f"&H{transp:02X}{h[4:6]}{h[2:4]}{h[0:2]}".upper()


def _tempo_ass(segundos: float) -> str:
    cs = max(0, round(segundos * 100))
    h, cs = divmod(cs, 360000)
    m, cs = divmod(cs, 6000)
    s, cs = divmod(cs, 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def _texto_ass(texto: str) -> str:
    # { } e \ têm significado especial no .ass; trocamos por equivalentes seguros
    texto = texto.replace("\\", "/").replace("{", "(").replace("}", ")")
    return texto.replace("\r", "").replace("\n", "\\N")


MODOS_KARAOKE = ("atual", "preencher")
ANIMACOES = ("nenhuma", "suave", "subir", "zoom", "desfoque", "digitando")
ENFASE = re.compile(r"\*")


def limpar_marcas(texto: str) -> str:
    """Tira os asteriscos do *destaque* (para o .srt e o .txt, que não têm cor)."""
    return re.sub(r" {2,}", " ", texto.replace("*", "")).replace(" \n", "\n").strip()


def fichas_com_enfase(texto: str) -> list[list[tuple[str, bool]]]:
    """'eu *amo* isso\nde *verdade mesmo*' → por linha, [(palavra, destacada?)] sem os asteriscos."""
    aberto = False
    linhas = []
    for linha in texto.split("\n"):
        saida = []
        for w in linha.split():
            abre = w.startswith("*")
            fecha = w.endswith("*") and (len(w) > 1 or not abre)
            if w == "*":
                aberto = not aberto
                continue
            limpo = w.strip("*")
            if not limpo:
                continue
            if abre:
                aberto = True
            saida.append((limpo, aberto))
            if fecha:
                aberto = False
        linhas.append(saida)
    return linhas


def _cor_texto_ass(hex_rgb: str) -> str:
    return "&H" + _cor_ass(hex_rgb)[4:] + "&"          # "&HBBGGRR&" (para \1c)


def _montar(linhas, estilo: "Estilo", acesa=None, cor_karaoke: str = "") -> list[tuple[str, str]]:
    """Peças do texto: ("txt", palavra) / ("tag", "{...}") / ("br", "\\N") / ("esp", " ")."""
    base, enf, kar = _cor_texto_ass(estilo.cor), _cor_texto_ass(estilo.enfase), _cor_texto_ass(cor_karaoke or estilo.cor_destaque)
    pecas, k = [], 0
    for n, linha in enumerate(linhas):
        if n:
            pecas.append(("br", "\\N"))
        for j, (w, destacada) in enumerate(linha):
            if j:
                pecas.append(("esp", " "))
            cor = kar if (acesa is not None and acesa(k)) else enf if destacada else None
            w_ass = _texto_ass(w.upper() if estilo.maiusculas else w)
            if cor:
                pecas += [("tag", f"{{\\1c{cor}}}"), ("txt", w_ass), ("tag", f"{{\\1c{base}}}")]
            else:
                pecas.append(("txt", w_ass))
            k += 1
    return pecas


def _juntar(pecas, digitar_ms: float = 0) -> str:
    """Junta as peças. Com digitar_ms, cada letra aparece no seu tempo (máquina de escrever)."""
    if not digitar_ms:
        return "".join(v for _, v in pecas)
    letras = sum(len(v) for t, v in pecas if t in ("txt", "esp"))
    passo, n, saida = digitar_ms / max(1, letras), 0, []
    for t, v in pecas:
        if t in ("txt", "esp"):
            for c in v:
                a = round(n * passo)
                saida.append(f"{{\\alpha&HFF&\\t({a},{a + 1},\\alpha&H00&)}}{c}")
                n += 1
        else:
            saida.append(v)
    return "".join(saida)


def _animacao(tipo: str, entrada: bool, saida: bool, x: float, y: float, altura: int) -> str:
    """As marcas do .ass que fazem a legenda entrar e sair (a prévia imita com CSS)."""
    if tipo not in ANIMACOES or tipo == "nenhuma":
        return ""
    fi, fo = {"suave": (180, 150), "subir": (150, 120), "zoom": (110, 100), "desfoque": (120, 120),
              "digitando": (0, 120)}[tipo]
    tags = f"\\fad({fi if entrada else 0},{fo if saida else 0})" if (entrada or saida) else ""
    if entrada and tipo == "subir":
        d = round(altura * 0.035)
        tags += f"\\move({x:.0f},{y + d:.0f},{x:.0f},{y:.0f},0,220)"
    elif tipo == "subir":
        tags += f"\\pos({x:.0f},{y:.0f})"
    elif entrada and tipo == "zoom":
        tags += "\\fscx72\\fscy72\\t(0,170,\\fscx100\\fscy100)"
    elif entrada and tipo == "desfoque":
        tags += "\\blur9\\t(0,230,\\blur0)"
    return f"{{{tags}}}" if tags else ""


def _dialogos_karaoke(inicio: float, fim: float, texto: str, palavras: list, modo: str, cor: str,
                      estilo: "Estilo" = None, anim: str = "nenhuma", xy=(0, 0), altura: int = 1080) -> list[str]:
    """Uma linha de diálogo para cada palavra: a fala inteira aparece o tempo todo,
    e a palavra da vez (ou todas até ela, no modo "preencher") ganha a cor de destaque.

    Só a COR muda (sem aumentar a palavra): aumentar empurraria as outras palavras
    e a linha ficaria "tremendo" a cada palavra.
    """
    estilo = estilo or FONTES_BASE[ESTILO_PADRAO]
    linhas = fichas_com_enfase(texto)
    total = sum(len(l) for l in linhas)
    if anim == "digitando":
        anim = "suave"                              # com karaokê, a palavra acesa já faz esse papel
    if not palavras or len(palavras) != total:
        a = _animacao(anim, True, True, *xy, altura)
        return [f"Dialogue: 0,{_tempo_ass(inicio)},{_tempo_ass(fim)},GG,,0,0,0,,{a}{_juntar(_montar(linhas, estilo))}"]

    def montar(atual: int) -> str:
        acesa = (lambda k: k == atual) if modo == "atual" else (lambda k: k <= atual)
        return _juntar(_montar(linhas, estilo, acesa, cor))

    pedacos = []
    primeira = max(inicio, palavras[0][0])
    if primeira - inicio >= 0.01:                     # antes da primeira palavra: nada aceso
        pedacos.append((inicio, primeira, montar(-1)))
    for k, p in enumerate(palavras):
        ini = max(inicio, p[0]) if k else primeira
        prox = palavras[k + 1][0] if k + 1 < len(palavras) else fim
        fi = min(fim, max(prox, ini))
        if fi - ini >= 0.01:
            pedacos.append((ini, fi, montar(k)))
    n = len(pedacos)
    return [f"Dialogue: 0,{_tempo_ass(a)},{_tempo_ass(b)},GG,,0,0,0,,{_animacao(anim, i == 0, i == n - 1, *xy, altura)}{t}"
            for i, (a, b, t) in enumerate(pedacos)]


def gerar_ass(falas: list, estilo: Estilo, largura: int, altura: int, posicao: float | None = None,
              karaoke: dict | None = None, animacao: str = "nenhuma") -> str:
    """Monta o conteúdo do .ass na resolução exata do vídeo.

    falas: lista de (inicio_s, fim_s, texto) ou (inicio_s, fim_s, texto, palavras)
           (palavras entre *asteriscos* saem com a cor de ênfase do estilo)
    posicao: altura da legenda em % a partir de baixo (None = a do estilo)
    karaoke: {"modo": "atual" | "preencher", "cor": "#RRGGBB"}  ou None (desligado)
    animacao: como a legenda entra e sai (ver ANIMACOES)
    """
    modo = (karaoke or {}).get("modo")
    cor_destaque = (karaoke or {}).get("cor") or estilo.cor_destaque
    largura, altura = largura or 1920, altura or 1080
    k = fator_escala(largura, altura)
    pos = estilo.posicao if posicao is None else posicao
    margem_v = round(altura * pos / 100)
    margem_h = round(largura * 0.05)
    xy = (largura / 2, altura - margem_v)           # onde fica a base da legenda (alinhamento 2)

    if estilo.caixa:                                 # BorderStyle 3: caixa atrás de cada linha
        borda, contorno, cor_contorno = 3, round(max(6.0, estilo.tamanho * 0.16) * k, 2), _cor_ass(estilo.cor_caixa, estilo.transp_caixa)
    else:
        borda, contorno, cor_contorno = 1, round(estilo.contorno * k, 2), _cor_ass(estilo.cor_contorno, estilo.transp_contorno)
    estilo_linha = ",".join(str(v) for v in [
        "GG", estilo.fonte, round(estilo.tamanho * k, 2),
        _cor_ass(estilo.cor), "&H000000FF", cor_contorno,
        _cor_ass(estilo.cor_sombra, estilo.transp_sombra),
        0, -1 if estilo.italico else 0, 0, 0,          # negrito, itálico, sublinhado, riscado
        100, 100, round(estilo.espacamento * k, 2), 0,  # escala X/Y, espaçamento, ângulo
        borda, contorno, round(estilo.sombra * k, 2),
        2, margem_h, margem_h, margem_v, 1,             # alinhamento 2 = embaixo, centralizado
    ])

    linhas = [
        "[Script Info]",
        "; Gerado pelo GG-TIC",
        "ScriptType: v4.00+",
        f"PlayResX: {largura}",
        f"PlayResY: {altura}",
        "WrapStyle: 0",
        "ScaledBorderAndShadow: yes",
        "YCbCr Matrix: None",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, "
        "Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        f"Style: {estilo_linha}",
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    for fala in falas:
        inicio, fim, texto = fala[0], fala[1], fala[2]
        palavras = fala[3] if len(fala) > 3 else None
        if modo in MODOS_KARAOKE and palavras:
            linhas.extend(_dialogos_karaoke(inicio, fim, texto, palavras, modo, cor_destaque, estilo, animacao, xy, altura))
        else:
            digitar = min(700.0, (fim - inicio) * 450) if animacao == "digitando" else 0
            corpo = _juntar(_montar(fichas_com_enfase(texto), estilo), digitar)
            linhas.append(f"Dialogue: 0,{_tempo_ass(inicio)},{_tempo_ass(fim)},GG,,0,0,0,,"
                          f"{_animacao(animacao, True, True, *xy, altura)}{corpo}")
    return "\n".join(linhas) + "\n"
