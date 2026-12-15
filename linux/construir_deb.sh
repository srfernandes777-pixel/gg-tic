#!/bin/bash
# GG-TIC: gera o pacote .deb (Ubuntu, Linux Mint, Debian).
#   bash linux/construir_deb.sh            → instalador/Saida/gg-tic_amd64.deb
# Precisa só do dpkg-deb (já vem em qualquer Ubuntu/Mint/Debian).
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
VERSAO=$(sed -n 's/^VERSAO *= *"\([^"]*\)".*/\1/p' "$RAIZ/legendas/config.py")
SAIDA="$RAIZ/instalador/Saida"
# nome fixo: o link "última versão" do site sempre aponta para o mesmo arquivo
PACOTE="$SAIDA/gg-tic_amd64.deb"
TMP="$(mktemp -d)"
R="$TMP/gg-tic"
trap 'rm -rf "$TMP"' EXIT
echo ">> GG-TIC $VERSAO · montando o .deb"

# ---------------------------------------------------------------- arquivos do programa
APP="$R/usr/lib/gg-tic"
mkdir -p "$APP"
cp "$RAIZ/main.py" "$RAIZ/LICENSE" "$RAIZ/PRIVACIDADE.md" "$RAIZ/TERCEIROS.md" "$APP/"
cp -r "$RAIZ/legendas" "$RAIZ/interface" "$RAIZ/recursos" "$APP/"
cp "$RAIZ/linux/requirements-linux.txt" "$RAIZ/linux/preparar.sh" "$APP/"
find "$APP" -name "__pycache__" -type d -prune -exec rm -rf {} +
find "$APP" -name "*.pyc" -delete
chmod 755 "$APP/preparar.sh"

install -Dm755 "$RAIZ/linux/gg-tic" "$R/usr/bin/gg-tic"
install -Dm644 "$RAIZ/linux/gg-tic.desktop" "$R/usr/share/applications/gg-tic.desktop"
for n in 32 48 64 128 256; do
    install -Dm644 "$RAIZ/linux/icones/$n.png" "$R/usr/share/icons/hicolor/${n}x${n}/apps/gg-tic.png"
done
install -Dm644 "$RAIZ/linux/icones/256.png" "$R/usr/share/pixmaps/gg-tic.png"

DOC="$R/usr/share/doc/gg-tic"
mkdir -p "$DOC"
cp "$RAIZ/PRIVACIDADE.md" "$RAIZ/TERCEIROS.md" "$DOC/"
cat > "$DOC/copyright" <<COPY
Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/
Upstream-Name: GG-TIC
Upstream-Contact: Daniel Alves Fernandes <contato@ggpd.com.br>
Source: https://github.com/srfernandes777-pixel/gg-tic

Files: *
Copyright: 2026 Daniel Alves Fernandes
License: GPL-3+
 O texto completo está em /usr/share/common-licenses/GPL-3 e em
 /usr/lib/gg-tic/LICENSE. Componentes de terceiros: /usr/share/doc/gg-tic/TERCEIROS.md
COPY

# ---------------------------------------------------------------- controle do pacote
mkdir -p "$R/DEBIAN"
TAM=$(du -sk "$R/usr" | cut -f1)
cat > "$R/DEBIAN/control" <<CTRL
Package: gg-tic
Version: $VERSAO
Section: video
Priority: optional
Architecture: amd64
Maintainer: Daniel Alves Fernandes <contato@ggpd.com.br>
Installed-Size: $TAM
Depends: python3 (>= 3.10), python3-venv, python3-gi, gir1.2-gtk-3.0, gir1.2-webkit2-4.1, ffmpeg, gstreamer1.0-libav, gstreamer1.0-plugins-good
Recommends: zenity, xdg-utils, pciutils, mesa-va-drivers | va-driver-all
Homepage: https://ggpd.com.br/gg-tic
Description: Legendas automáticas e editor de vídeo, no seu computador
 O GG-TIC transcreve a fala com o Whisper (sem internet, no seu PC), deixa
 revisar com a prévia ao lado, dar estilo, karaokê e animação, traduzir e
 gravar a legenda no vídeo. Tem também um editor de vídeo com linha do tempo.
 .
 Na instalação, as bibliotecas de IA (cerca de 200 MB) são baixadas uma vez.
CTRL

cat > "$R/DEBIAN/postinst" <<'POST'
#!/bin/sh
set -e
APP=/usr/lib/gg-tic
if [ "$1" = "configure" ]; then
    ESPERADO=$(sha256sum "$APP/requirements-linux.txt" | cut -d' ' -f1)
    if [ -x "$APP/venv/bin/python" ] && [ "$(cat "$APP/venv/.pronto" 2>/dev/null)" = "$ESPERADO" ]; then
        echo "GG-TIC: bibliotecas já instaladas."
    else
        echo "GG-TIC: baixando as bibliotecas de IA (cerca de 200 MB, só desta vez)…"
        if ! "$APP/preparar.sh" "$APP/venv" > /var/log/gg-tic-instalacao.log 2>&1; then
            rm -rf "$APP/venv"
            echo "GG-TIC: não consegui baixar agora (sem internet?). Elas serão baixadas na primeira vez que você abrir o programa." >&2
        fi
    fi
    if [ -x "$APP/venv/bin/python" ]; then
        "$APP/venv/bin/python" -m compileall -q "$APP/main.py" "$APP/legendas" >/dev/null 2>&1 || true
    fi
    command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q /usr/share/applications || true
    command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q -t /usr/share/icons/hicolor || true
fi
exit 0
POST

cat > "$R/DEBIAN/prerm" <<'PRE'
#!/bin/sh
set -e
if [ "$1" = "remove" ] || [ "$1" = "purge" ]; then
    rm -rf /usr/lib/gg-tic/venv
fi
find /usr/lib/gg-tic -name "__pycache__" -type d -prune -exec rm -rf {} + 2>/dev/null || true
exit 0
PRE

cat > "$R/DEBIAN/postrm" <<'POSTRM'
#!/bin/sh
set -e
if [ "$1" = "remove" ] || [ "$1" = "purge" ]; then
    rm -rf /usr/lib/gg-tic
    rm -f /var/log/gg-tic-instalacao.log
    command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q /usr/share/applications || true
fi
exit 0
POSTRM
chmod 755 "$R/DEBIAN/postinst" "$R/DEBIAN/prerm" "$R/DEBIAN/postrm"

mkdir -p "$SAIDA"
dpkg-deb --root-owner-group -Zxz --build "$R" "$PACOTE" >/dev/null
echo ">> Pronto: $PACOTE ($(du -h "$PACOTE" | cut -f1))"
