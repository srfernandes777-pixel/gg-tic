<p align="center">
  <img src="recursos/gg-tic.png" width="96" alt="Logo do GG-TIC">
</p>

<h1 align="center">GG-TIC</h1>
<p align="center"><i>Legendas e edição de vídeo, gratuitas e no seu computador.</i></p>

<p align="center">
  <a href="https://ggpd.com.br/gg-tic"><b>⬇ Baixar para Windows</b></a> ·
  <a href="https://github.com/srfernandes777-pixel/gg-tic/releases">Todas as versões</a> ·
  <a href="CODE_SIGNING_POLICY.md">Code signing policy</a> ·
  <a href="PRIVACIDADE.md">Privacidade</a> ·
  <a href="https://link.mercadopago.com.br/apoieggpdeducacao">♥ Apoiar</a>
</p>

---

O GG-TIC tem dois ateliês:

- **Legendas:** transcreve a fala com o Whisper (no seu PC, sem internet), deixa revisar com a prévia
  ao lado, dar estilo, karaokê e animação, traduzir, e salvar em `.srt`, `.ass` e `.txt` ou queimar
  no vídeo (inclusive 2K e 4K, pela placa de vídeo). Faz vários vídeos em lote.
- **Vídeo:** editor com linha do tempo de várias faixas: cortes, formato para Shorts e Reels, cor,
  texto, 58 transições, keyframes, curva de velocidade, camadas, som separado da imagem, trocar o som pelo
  de outro vídeo, redução de ruído, narração, capa, remover fundo e borrar rostos com IA local. Exporta em
  MP4, MOV, MKV, AVI, WebM, GIF, MP3 e WAV.

**Os seus vídeos nunca saem do seu computador.** Sem conta, sem anúncios, sem estatísticas de uso.

## Baixar

<https://ggpd.com.br/gg-tic>, ou direto na
[última Release](https://github.com/srfernandes777-pixel/gg-tic/releases/latest).
Confira o download com o `SHA256SUMS.txt`.

- **Windows 10 e 11 (64 bits):** `GG-TIC-Instalador.exe` ou `GG-TIC-Portatil.zip`.
- **Ubuntu 22.04+, Linux Mint 21+ e Debian 12+:** `gg-tic_amd64.deb` — dois cliques, ou
  `sudo apt install ./gg-tic_amd64.deb`. As bibliotecas de IA (cerca de 200 MB) são baixadas na
  instalação. Para tirar: `sudo apt remove gg-tic`.

## Rodar pelo código

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python main.py
```

Precisa do [FFmpeg](https://ffmpeg.org/) no PATH ou na pasta `ffmpeg\` do projeto.

No Linux, use o Python do sistema com a janela GTK:

```bash
sudo apt install python3-venv python3-gi gir1.2-webkit2-4.1 ffmpeg gstreamer1.0-libav
python3 -m venv --system-site-packages .venv
.venv/bin/pip install -r linux/requirements-linux.txt
.venv/bin/python main.py
```
Detalhes de cada recurso no [LEIA-ME.md](LEIA-ME.md).

## Gerar o instalador

- **No seu PC:** instale o [Inno Setup 6](https://jrsoftware.org/isdl.php) e dê dois cliques em
  `construir_tudo.bat`. Sai tudo em `instalador\Saida\`.
- **No Linux:** `bash linux/construir_deb.sh` gera o `.deb` em `instalador/Saida/`.
- **No GitHub:** mude `VERSAO` em `legendas/config.py`, crie a tag (`git tag v2.0.1`,
  `git push origin v2.0.1`) e o GitHub Actions publica a Release sozinho. Passo a passo em
  [PUBLICAR.md](PUBLICAR.md).

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by
[SignPath Foundation](https://signpath.org). Detalhes, equipe e regras em
[CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md).

## Licença

Software livre sob a [GNU General Public License v3.0](LICENSE). Componentes de terceiros e suas
licenças em [TERCEIROS.md](TERCEIROS.md). Fornecido sem garantia.

## Apoie a Super Escola GGPD

O GG-TIC é e sempre será gratuito. A GGPD está juntando forças para abrir uma super escola
educacional que mistura diferentes artes, do domínio corporal das artes marciais à construção
digital da arte de programar. Se o GG-TIC ajudou você, considere
[apoiar pelo Mercado Pago](https://link.mercadopago.com.br/apoieggpdeducacao).

---

Feito por **Daniel Alves Fernandes** · [GGPD](https://ggpd.com.br) ·
[contato@ggpd.com.br](mailto:contato@ggpd.com.br)
