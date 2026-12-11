"""Quebra inteligente de linhas da legenda.

Regras (as mesmas que editores profissionais seguem):
  - no máximo 2 linhas por legenda;
  - um limite de caracteres por linha que depende do formato do vídeo
    (vídeo deitado cabe mais texto que um Reels/Shorts em pé);
  - as duas linhas com tamanhos parecidos;
  - de preferência quebrar depois de pontuação;
  - nunca deixar uma palavrinha "pendurada" no fim da linha
    ("o menino de / casa" é pior que "o menino / de casa").
"""

import difflib
import re
import unicodedata

# Palavras curtas que não devem ficar sozinhas no FIM de uma linha
# (artigos, preposições, conjunções). Português, inglês e espanhol.
CONECTIVOS = set("""
a o as os um uma uns umas de da do das dos em na no nas nos e ou que se por pra pro
para com sem ao aos à às num numa pelo pela pelos pelas mas nem já é
the an of to and or in on at for by with from
el la los las y en con del al un una por sin
""".split())

PONTUACAO_FORTE = (".", "!", "?", "…", ";", ":")
PONTUACAO_FRACA = (",", "—", "–", "-")


def limite_por_formato(largura: int, altura: int) -> int:
    """Quantos caracteres cabem numa linha, conforme o formato do vídeo."""
    if not largura or not altura:
        return 42
    proporcao = largura / altura
    if proporcao >= 1.3:     # 16:9, 4:3 (YouTube)
        return 42
    if proporcao >= 0.9:     # quadrado (feed do Instagram)
        return 32
    return 24                # 9:16 (Reels, TikTok, Shorts)


def _pontos(antes: str, depois: str, ultima_palavra: str, limite: int) -> float:
    """Quanto MENOR, melhor o ponto de quebra."""
    p = abs(len(antes) - len(depois))                  # equilíbrio entre as linhas
    if len(antes) > limite:
        p += 100 + (len(antes) - limite) * 5
    if len(depois) > limite:
        p += 100 + (len(depois) - limite) * 5
    if ultima_palavra.endswith(PONTUACAO_FORTE):
        p -= 14
    elif ultima_palavra.endswith(PONTUACAO_FRACA):
        p -= 9
    if ultima_palavra.lower().strip(",.;:!?…\"'") in CONECTIVOS:
        p += 18
    return p


def quebrar_linhas(texto: str, limite: int = 42) -> str:
    """Organiza o texto em até 2 linhas equilibradas.

    Se você mesmo já quebrou as linhas e todas cabem no limite, nada muda.
    """
    linhas = [l.strip() for l in texto.strip().split("\n") if l.strip()]
    if not linhas:
        return ""
    if len(linhas) <= 2 and all(len(l) <= limite for l in linhas):
        return "\n".join(linhas)

    corrido = re.sub(r"\s+", " ", " ".join(linhas))
    if len(corrido) <= limite:
        return corrido

    palavras = corrido.split(" ")
    melhor, melhor_pontos = corrido, float("inf")
    for i in range(1, len(palavras)):
        antes = " ".join(palavras[:i])
        depois = " ".join(palavras[i:])
        pontos = _pontos(antes, depois, palavras[i - 1], limite)
        if pontos < melhor_pontos:
            melhor, melhor_pontos = f"{antes}\n{depois}", pontos
    return melhor


# ====================================================== divisão por palavra
# O Whisper agrupa as falas do jeito dele. Em música (e em gente que fala rápido)
# os grupos ficam enormes: 10 segundos, 20 palavras. Com o tempo de CADA palavra,
# cortamos em legendas que cabem em 2 linhas, nos melhores pontos:
# pausas na voz, vírgulas e pontos, nunca depois de "de", "a", "que"...

def _junta(palavras) -> str:
    return " ".join(p[2].strip() for p in palavras if p[2].strip())


def _nota_do_corte(palavras, j: int, pausa_forte: float) -> float:
    """Quão bom é cortar logo depois da palavra j-1 (quanto MENOR, melhor)."""
    ultima = palavras[j - 1][2].strip()
    pausa = palavras[j][0] - palavras[j - 1][1]
    nota = -min(pausa, 1.0) * 4                 # pausa na voz: ótimo lugar para cortar
    if pausa >= pausa_forte:
        nota -= 12
    if ultima.endswith(PONTUACAO_FORTE):
        nota -= 3
    elif ultima.endswith(PONTUACAO_FRACA):
        nota -= 2
    if ultima.lower().strip(",.;:!?…\"'") in CONECTIVOS:
        nota += 3                               # nunca deixar "de", "a", "que" pendurado
    return nota


def segmentar(palavras, limite: int = 42, duracao_max: float = 6.0, pausa_forte: float = 0.8):
    """palavras: [(inicio, fim, "palavra"), ...]  →  [(inicio, fim, "texto", palavras_do_pedaço), ...]

    Planeja TODOS os cortes do trecho de uma vez (programação dinâmica):
      1. o menor número de legendas possível,
      2. com tamanhos parecidos (nada de sobrar um pedacinho no fim),
      3. cortando de preferência em pausas da voz e em pontuação.
    Cada legenda cabe em ~2 linhas e dura no máximo `duracao_max` segundos.
    """
    palavras = [p for p in palavras if p[2].strip()]
    n = len(palavras)
    if not n:
        return []
    max_letras = int(limite * 1.9)
    total = len(_junta(palavras))
    duracao = palavras[-1][1] - palavras[0][0]
    pedacos_min = max(1, -(-total // max_letras), -int(-duracao // duracao_max))
    ideal = total / pedacos_min

    # pausas longas são cortes obrigatórios: nenhuma legenda pode atravessá-las
    pausa_longa = [palavras[k + 1][0] - palavras[k][1] >= pausa_forte for k in range(n - 1)]

    def cabe(txt: str) -> bool:                    # testa a quebra de verdade, não só a conta de letras
        linhas = quebrar_linhas(txt, limite).split("\n")
        return len(linhas) <= 2 and all(len(l) <= limite for l in linhas)

    def custo(i: int, j: int) -> float:            # legenda com as palavras i..j-1
        txt = _junta(palavras[i:j])
        dur = palavras[j - 1][1] - palavras[i][0]
        if j - i > 1 and (len(txt) > max_letras or dur > duracao_max
                          or any(pausa_longa[i:j - 1]) or not cabe(txt)):
            return float("inf")
        return 10 + 6 * ((len(txt) - ideal) / max_letras) ** 2

    melhor = [0.0] + [float("inf")] * n
    origem = [0] * (n + 1)
    for j in range(1, n + 1):
        nota_fim = _nota_do_corte(palavras, j, pausa_forte) if j < n else 0.0
        for i in range(j):
            c = melhor[i] + custo(i, j) + nota_fim
            if c < melhor[j]:
                melhor[j], origem[j] = c, i

    cortes, j = [], n
    while j > 0:
        cortes.append((origem[j], j))
        j = origem[j]
    pedacos = [[palavras[i][0], palavras[j - 1][1], _junta(palavras[i:j]),
                [(a, b, c.strip()) for a, b, c in palavras[i:j]]] for i, j in reversed(cortes)]

    # deixa cada legenda um pouquinho mais na tela (até 0,3 s), sem invadir a próxima
    # (a última do trecho fica como está: o próximo trecho do Whisper pode começar logo)
    for k in range(len(pedacos) - 1):
        pedacos[k][1] = max(pedacos[k][1], min(pedacos[k][1] + 0.3, pedacos[k + 1][0]))
    return [tuple(x) for x in pedacos]


# ================================================= tempos de cada palavra
# O karaokê precisa saber QUANDO cada palavra é dita. O Whisper informa isso,
# mas você edita as falas. Estas funções mantêm os tempos coerentes com o texto.

def estimar_palavras(txt: str, inicio: float, fim: float) -> list[tuple]:
    """Sem os tempos reais: distribui as palavras pelo tempo da fala, conforme o tamanho."""
    fichas = txt.split()
    if not fichas:
        return []
    pesos = [len(w) + 1 for w in fichas]
    total, t, saida = sum(pesos), inicio, []
    for w, peso in zip(fichas, pesos):
        dur = (fim - inicio) * peso / total
        saida.append((round(t, 3), round(t + dur, 3), w))
        t += dur
    return saida


def _normal(palavra: str) -> str:
    """'Coração,' → 'coracao' (para comparar palavras ignorando acento e pontuação)."""
    p = unicodedata.normalize("NFD", palavra.lower())
    return "".join(c for c in p if c.isalnum())


def alinhar_palavras(novo_texto: str, palavras: list, inicio: float, fim: float) -> list[tuple]:
    """Depois que você edita o texto, devolve os tempos das palavras NOVAS.

    As palavras que continuam iguais (ignorando acento, maiúscula e pontuação)
    mantêm o tempo exato que o Whisper ouviu. As trocadas ou novas recebem um
    tempo estimado, entre as vizinhas que sobraram.
    """
    fichas = novo_texto.split()
    if not fichas:
        return []
    palavras = [tuple(p) for p in (palavras or []) if len(p) >= 3]
    if not palavras:
        return estimar_palavras(novo_texto, inicio, fim)

    tempos: list = [None] * len(fichas)
    comparador = difflib.SequenceMatcher(a=[_normal(p[2]) for p in palavras], b=[_normal(w) for w in fichas],
                                         autojunk=False)
    for op, a1, a2, b1, b2 in comparador.get_opcodes():
        # "equal": a mesma palavra · "replace" com a mesma quantidade: você TROCOU palavras
        # (ex.: "canhar" → "cantar"); nos dois casos, cada nova herda o tempo exato da antiga
        if op == "equal" or (op == "replace" and a2 - a1 == b2 - b1):
            for k in range(b2 - b1):
                antiga = palavras[a1 + k]
                tempos[b1 + k] = (antiga[0], antiga[1])

    # preenche os buracos (palavras trocadas/novas) entre os tempos conhecidos
    k = 0
    while k < len(fichas):
        if tempos[k] is not None:
            k += 1
            continue
        fim_buraco = k
        while fim_buraco < len(fichas) and tempos[fim_buraco] is None:
            fim_buraco += 1
        de = tempos[k - 1][1] if k > 0 else inicio
        ate = tempos[fim_buraco][0] if fim_buraco < len(fichas) else fim
        if ate - de < 0.12 * (fim_buraco - k):
            # sem espaço (palavra inserida entre duas coladas): as vizinhas emprestam metade do tempo
            if k > 0:
                a0, b0 = tempos[k - 1]
                de = (a0 + b0) / 2
                tempos[k - 1] = (a0, de)
            if fim_buraco < len(fichas):
                a1, b1 = tempos[fim_buraco]
                ate = (a1 + b1) / 2
                tempos[fim_buraco] = (ate, b1)
        if ate < de:
            ate = de
        for (a, b, _), j in zip(estimar_palavras(" ".join(fichas[k:fim_buraco]), de, ate), range(k, fim_buraco)):
            tempos[j] = (a, b)
        k = fim_buraco

    saida = []
    for w, (a, b) in zip(fichas, tempos):
        a, b = min(max(a, inicio), fim), min(max(b, inicio), fim)
        saida.append((round(a, 3), round(max(a, b), 3), w))
    return saida


def longa_demais(texto: str, limite: int = 42) -> bool:
    """True se, mesmo depois de quebrar, alguma linha passa do limite
    (sinal de que vale a pena DIVIDIR a fala em duas legendas)."""
    return any(len(l) > limite for l in quebrar_linhas(texto, limite).split("\n"))


if __name__ == "__main__":
    exemplos = [
        "O tempo não passa, quem passa somos nós e a gente nem percebe",
        "E cada palavra dita é uma pequena despedida de tudo aquilo",
        "eu fui na casa de praia do meu avô",
        "Curto.",
    ]
    for lim in (42, 24):
        print(f"--- limite {lim}")
        for e in exemplos:
            print(quebrar_linhas(e, lim).replace("\n", "  ⏎  "), "| longa" if longa_demais(e, lim) else "")
