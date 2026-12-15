#!/bin/sh
# GG-TIC: prepara o ambiente Python com as bibliotecas (Whisper, IA, janela).
# Uso: preparar.sh PASTA_DO_AMBIENTE
# Roda na instalação (como administrador, em /usr/lib/gg-tic/venv) e, se aquela falhar
# (por exemplo, sem internet), na primeira vez que o GG-TIC abrir (na pasta do usuário).
set -e
APP=/usr/lib/gg-tic
VENV="$1"
REQ="$APP/requirements-linux.txt"
[ -n "$VENV" ] || { echo "uso: $0 PASTA" >&2; exit 2; }

echo "# Criando o ambiente do GG-TIC…"
rm -rf "$VENV"
mkdir -p "$(dirname "$VENV")"
# --system-site-packages: usa a janela (GTK/WebKit) do próprio sistema
python3 -m venv --system-site-packages "$VENV"
echo "# Baixando as bibliotecas (cerca de 200 MB, só desta vez)…"
"$VENV/bin/python" -m pip install --disable-pip-version-check --no-cache-dir -q --upgrade pip
# --ignore-installed: não reaproveita versões antigas que o sistema tenha (numpy etc.)
"$VENV/bin/python" -m pip install --disable-pip-version-check --no-cache-dir --ignore-installed -r "$REQ"
echo "# Conferindo…"
"$VENV/bin/python" -c "import faster_whisper, webview, onnxruntime, gi; gi.require_version('WebKit2', '4.1')"
sha256sum "$REQ" | cut -d' ' -f1 > "$VENV/.pronto"
echo "# Pronto!"
