"""Número da versão do GG-TIC: conferir e subir em todos os lugares de uma vez.

O número aparece em quatro lugares, e esquecer um deles dá problema:
  - legendas/config.py   VERSAO = "x.y.z"         (o que o programa e o atualizador usam)
  - GG-TIC.iss           #define Versao "x.y.z"   (o instalador do Windows)
  - interface/index.html ?v=x.y.z                 (sem mudar, o WebView pode mostrar a tela velha do cache)
  - interface/app.js     versões do modo de ensaio

Uso (na pasta do projeto):
  python ferramentas/versao.py            mostra o número de cada lugar e avisa se algum está diferente
  python ferramentas/versao.py 2.5.1      troca o número em todos os lugares
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
FORMATO = re.compile(r"^\d+\.\d+\.\d+$")

# (arquivo, padrão com um grupo no número)
LUGARES = [
    ("legendas/config.py", r'^VERSAO = "(\d+\.\d+\.\d+)"'),
    ("GG-TIC.iss", r'#define Versao "(\d+\.\d+\.\d+)"'),
    ("interface/index.html", r"\?v=(\d+\.\d+\.\d+)"),
    ("interface/app.js", r'SOBRE_ENSAIO = \{ versao: "(\d+\.\d+\.\d+)"'),
    ("interface/app.js", r'versao: async \(\) => "(\d+\.\d+\.\d+)"'),
    ("interface/app.js", r'atual: "(\d+\.\d+\.\d+)"'),
]


def _arquivo(rel: str) -> Path:
    p = RAIZ / rel
    if not p.exists() and rel.endswith(".iss"):
        achados = list(RAIZ.glob("**/GG-TIC.iss"))
        if achados:
            return achados[0]
    return p


def ler() -> dict[str, set[str]]:
    """{arquivo: {números encontrados}}"""
    achado: dict[str, set[str]] = {}
    for rel, padrao in LUGARES:
        p = _arquivo(rel)
        texto = p.read_text(encoding="utf-8")
        achado.setdefault(rel, set()).update(re.findall(padrao, texto, re.M))
    return achado


def conferir() -> tuple[bool, str]:
    achado = ler()
    todos = set().union(*achado.values())
    vazios = [rel for rel, v in achado.items() if not v]
    linhas = [f"  {rel}: {', '.join(sorted(v)) or 'NÃO ENCONTRADO'}" for rel, v in achado.items()]
    ok = len(todos) == 1 and not vazios
    return ok, "\n".join(linhas)


def subir(nova: str) -> None:
    if not FORMATO.match(nova):
        raise SystemExit(f"Versão inválida: {nova!r} (use o formato 2.5.1)")
    for rel in dict.fromkeys(r for r, _ in LUGARES):
        p = _arquivo(rel)
        with open(p, encoding="utf-8", newline="") as f:      # mantém as quebras de linha do arquivo
            texto = f.read()
        novo = texto
        for r2, padrao in LUGARES:
            if r2 == rel:
                novo = re.sub(padrao, lambda m: m.group(0).replace(m.group(1), nova), novo, flags=re.M)
        if novo != texto:
            with open(p, "w", encoding="utf-8", newline="") as f:
                f.write(novo)
            print(f"  {rel}: ok")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        print(f"Trocando a versão para {sys.argv[1]}…")
        subir(sys.argv[1])
    ok, relatorio = conferir()
    print(relatorio)
    print("Tudo igual." if ok else "ATENÇÃO: os números não batem.")
    sys.exit(0 if ok else 1)
