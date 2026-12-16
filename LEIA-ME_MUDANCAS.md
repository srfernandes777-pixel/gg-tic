# Versão 2.0.2 — acentos e menu

- **Acentos soltos nos títulos** ("ateliê", "Vídeo"): a fonte Cormorant Garamond desenha os acentos
  das minúsculas muito altos (o circunflexo chega quase à altura do "l") e o circunflexo fora do centro.
  Os arquivos `interface/fontes/cormorant-*.woff2` foram ajustados: acentos agudo, grave e circunflexo
  mais baixos e curtos, e os simétricos (^ ˇ) centralizados na letra. Til e trema já eram baixos.
  A licença SIL OFL permite essa modificação; o nome da família continua só no CSS.
- **Logo cortado no alto do menu:** o menu centralizava com `justify-content: center` e, quando a janela
  era mais baixa que o conteúdo, o topo saía da tela sem poder rolar. Agora centraliza com margens
  automáticas (rola normalmente quando falta espaço).
- **Recentes por cima das dicas de teclado:** o rodapé era `position: absolute` por cima do conteúdo.
  Agora fica no fluxo, sempre embaixo, e o menu encolhe por degraus (1080, 900 e 760 px de altura).
- O rodapé só aparece (sem subir) na animação de entrada, para não piscar a barra de rolagem.
- `?v=2.0.2` também nas fontes (`fontes.css`), para o WebView não reaproveitar a fonte antiga.

# GG-TIC — rodada de 15/12 (sobre as suas mudanças)

Esta versão parte do **seu zip** (com as suas correções: cache, botões maiores, narração,
nome comprido, miniaturas e zoom) e acrescenta o que está abaixo. Extraia por cima da pasta do
projeto. A pasta `ffmpeg\` não vem no zip: continue usando a sua.

## 1. Tela "crua" depois de instalar (fundo branco, letra padrão)

Na imagem, as cores e as fontes do tema sumiram, mas o resto da folha de estilo funcionou. Isso
acontece quando o WebView2 usa uma folha de estilo errada. Duas causas possíveis, as duas
corrigidas no `main.py`:

- **Cache velho:** a janela guarda os arquivos numa pasta fixa, e depois de atualizar podia
  misturar CSS antigo com HTML novo. Agora o `main.py` compara a "assinatura" da pasta
  `interface` com a da última abertura e, se mudou, **apaga só o cache** da janela antes de
  abrir (preferências e listas salvas ficam). Não precisa mais lembrar de trocar o `?v=`.
- **Tipo de arquivo errado no Windows:** em alguns PCs o registro do Windows diz que `.css` é
  "texto comum", e aí o WebView2 ignora o estilo. O `main.py` agora fixa os tipos certos, e o
  `--verificar` confere isso.

A sua proteção no `index.html` (esperar o estilo e tentar de novo) continua. Se a tela ainda
abrir crua, o programa grava no `gg-tic.log` o que recebeu de cada folha de estilo; mande esse
arquivo (botão Abrir diagnóstico) para descobrirmos a causa.

## 2. Aparar o começo de um clipe na linha do tempo

- Enquanto você arrasta a borda esquerda, ela **anda junto com o mouse**: o clipe encurta pelo
  começo e os clipes seguintes ficam parados.
- Ao soltar, o vão **fecha deslizando** até encostar.
- Depois, a escala da linha **desliza** até o novo tamanho, em vez de pular (antes o clipe
  "voltava" a ocupar a largura toda na hora e parecia ter encurtado só pelo fim).

## 3. Nome de vídeo comprido no ateliê de Legendas

A sua correção funcionou (nome cortado com "…"). Acrescentei: passando o mouse aparece o
caminho inteiro, e a linha "Estilo da legenda" não quebra mais palavra por palavra em janelas
médias.

## 4. Barra de rolagem piscando no menu (passando o mouse nos Recentes)

Os grãos de "poeira dourada" nascem um pouco abaixo da borda da tela. Como agora o menu pode
rolar, cada grão novo "esticava" a tela por um instante e a barra aparecia e sumia. Os grãos
agora são cortados na borda (`.menu-poeira`, `overflow: hidden`).

## 5. Erro do .NET no terminal ao fechar ("InvalidAsynchronousStateException")

Algum aviso em segundo plano (indicador de CPU, miniaturas) chegava enquanto a janela já estava
fechando. Agora a ponte para de falar com a página assim que a janela COMEÇA a fechar, e no
Windows o programa sai direto depois de salvar os registros.

## 6. Outros

- Erros de JavaScript da página agora também vão para o `gg-tic.log`.
- O `?v=` voltou para `2.0.0`, igual à `VERSAO`.

---

# Versão 2.0.1 — GG-TIC também no Linux

A versão subiu para **2.0.1** (`legendas/config.py`, `instalador/GG-TIC.iss` e os `?v=` do
`index.html`), porque a 2.0.0 já está publicada no GitHub. Para lançar: commit, `git tag v2.0.1`,
`git push origin v2.0.1`.

- **Pacote `.deb`** para Ubuntu 22.04+, Linux Mint 21+ e Debian 12+ (`linux/construir_deb.sh`).
  O GitHub monta, instala num Ubuntu 22.04 e num 24.04, confere e só então publica junto com o do
  Windows. Veja a parte 6 do PUBLICAR.md.
- **Janela:** GTK + WebKitGTK do sistema (o vídeo H.264 toca pelo GStreamer). Testei aqui num
  Ubuntu 24.04 com tela virtual: menu, Legendas, Vídeo, miniaturas, prévia tocando e instalação
  e remoção do `.deb`.
- **Placa de vídeo no Linux:** NVIDIA pelo NVENC; AMD (sua RX 580) e Intel pela **VA-API**.
  O comando do FFmpeg recebe sozinho os ajustes que a VA-API precisa.
- **Indicador de GPU** no Linux (AMD pelo driver, NVIDIA pelo nvidia-smi), aviso na barra de
  tarefas, desligar ao terminar o lote, microfone liberado na janela, textos de ajuda certos para
  cada sistema.
- **FFmpeg antigo:** transições que não existem nele viram um esmaecer, em vez de falhar.
- O site ganhou o botão de download do Linux e a pergunta "Como instalo no Linux?".

O que não deu para testar aqui: a placa de vídeo de verdade (VA-API/NVENC) e o microfone, que
dependem de um PC com Linux.
