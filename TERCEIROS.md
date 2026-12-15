# Componentes de terceiros

O GG-TIC é distribuído sob a **GNU General Public License v3.0** (arquivo `LICENSE`).
Ele usa os componentes de código aberto abaixo, cada um com a sua licença. Agradecemos a todos os
autores.

## Incluídos no instalador

| Componente | Para quê | Licença |
|---|---|---|
| [Python](https://www.python.org/) | linguagem do programa | PSF License |
| [FFmpeg](https://ffmpeg.org/) (compilação de [gyan.dev](https://www.gyan.dev/ffmpeg/builds/)) | ler, cortar e gravar vídeo e áudio | **GPL-3.0** (ver abaixo) |
| [faster-whisper](https://github.com/SYSTRAN/faster-whisper) | transcrição | MIT |
| [CTranslate2](https://github.com/OpenNMT/CTranslate2) | motor da transcrição e da tradução | MIT |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) | IA local (fundo, rostos, filtro de silêncio) | MIT |
| [Silero VAD](https://github.com/snakers4/silero-vad) (dentro do faster-whisper) | detectar silêncio | MIT |
| [tokenizers](https://github.com/huggingface/tokenizers) · [huggingface_hub](https://github.com/huggingface/huggingface_hub) | baixar modelos e preparar texto | Apache-2.0 |
| [NumPy](https://numpy.org/) | cálculos | BSD-3-Clause |
| [pywebview](https://github.com/r0x0r/pywebview) | a janela do programa | BSD-3-Clause |
| [pythonnet](https://github.com/pythonnet/pythonnet) · clr_loader | ponte com o Windows | MIT |
| [srt](https://github.com/cdown/srt) | arquivos de legenda | MIT |
| [psutil](https://github.com/giampaolo/psutil) | indicador de CPU e RAM | BSD-3-Clause |
| [PyInstaller](https://pyinstaller.org/) (carregador) | empacotar o .exe | GPL-2.0 com exceção para o carregador |
| Fontes Cormorant Garamond, Inter, Caveat e Chakra Petch | interface e estilos de legenda | SIL Open Font License 1.1 (textos em `interface/fontes/`) |
| Microsoft Edge WebView2 | mostra a interface (já vem no Windows 10/11) | componente do sistema |

### No Linux

O pacote `.deb` não leva o FFmpeg nem a janela: o `apt` instala as versões do próprio sistema
(`ffmpeg`, GTK, WebKitGTK e GStreamer), com as licenças e o código-fonte da sua distribuição. As
bibliotecas Python da tabela acima são baixadas do PyPI na instalação.

### FFmpeg e o código-fonte (GPL) — instalador do Windows

O instalador leva os programas `ffmpeg.exe` e `ffprobe.exe` sem modificação, compilados por
gyan.dev com bibliotecas GPL (como x264 e x265). Pela GPL, você tem direito ao código-fonte:

- código-fonte do FFmpeg: <https://ffmpeg.org/download.html#get-sources> (use a mesma versão
  mostrada por `ffmpeg -version`);
- configuração da compilação: <https://www.gyan.dev/ffmpeg/builds/>;
- se preferir, peça uma cópia por até 3 anos em [contato@ggpd.com.br](mailto:contato@ggpd.com.br).

O código-fonte do próprio GG-TIC está em <https://github.com/srfernandes777-pixel/gg-tic>.

## Baixados só quando você usa o recurso

Estes modelos **não** vêm no instalador. São baixados direto das fontes originais na primeira vez
que você usa o recurso (veja `PRIVACIDADE.md`):

| Modelo | Recurso | Licença |
|---|---|---|
| [Whisper](https://github.com/openai/whisper) (versões convertidas pela [Systran](https://huggingface.co/Systran)) | transcrição | MIT |
| [NLLB-200 distilled 600M](https://huggingface.co/facebook/nllb-200-distilled-600M) (Meta) | tradução | **CC-BY-NC-4.0**: uso não comercial |
| [Robust Video Matting](https://github.com/PeterL1n/RobustVideoMatting) | remover fundo | GPL-3.0 |
| [Ultra-Light-Fast-Generic-Face-Detector-1MB](https://github.com/Linzaer/Ultra-Light-Fast-Generic-Face-Detector-1MB) | borrar rostos | MIT |

> **Atenção ao tradutor:** o modelo NLLB-200 tem licença **não comercial**. Você pode usá-lo para
> estudo e projetos pessoais. Para traduzir legendas de um trabalho comercial, confira a licença
> do modelo antes ou traduza de outro jeito.
