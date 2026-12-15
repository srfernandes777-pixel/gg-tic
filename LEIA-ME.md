# GG-TIC — Gerador de Legendas

## Instalar (uma vez)

No terminal do PyCharm, dentro desta pasta:

```
pip install -r requirements.txt
```

O FFmpeg precisa estar instalado (`winget install Gyan.FFmpeg`).

## Rodar

- `main.py`: a interface nova (HTML/CSS)
- `main_tkinter.py`: a interface antiga, guardada como reserva

## Atalho na Área de Trabalho (com a logo)

Rode **uma vez**:

```
python criar_atalho.py
```

Aparece um ícone **GG-TIC** na Área de Trabalho. Ele abre o programa direto,
sem o PyCharm e sem a janela preta do terminal. Se você mover a pasta do
projeto, rode o script de novo.

## Placa de vídeo

Ao abrir, o programa descobre sozinho qual placa o computador tem
(NVIDIA, AMD ou Intel) e testa se o FFmpeg consegue usá-la. O nome da placa
aparece na opção de saída, por exemplo "Queimar · Radeon RX 580". Se nenhuma
funcionar, a queima usa o processador. Isso vale para qualquer computador.

Para ver o resultado da detecção no terminal:

```
python -m legendas.hardware
```

## O menu de ateliês

Depois da logo, o GG-TIC abre o menu **"Escolha o seu ateliê"**:

- **I · Legendas**: tudo o que já existe (transcrever, revisar, estilos, karaokê, lote).
- **II · Vídeo**: cortar, mudar o formato, dar cor e tirar a capa (veja abaixo).

Dá para escolher com o mouse ou com o teclado: **← →** para escolher, **Enter** para abrir e **1**, **2**… como atalho.
O botão **← Ateliês** (no canto) volta ao menu. Durante uma transcrição ou queima ele avisa e não deixa sair, e se houver edições não salvas ele pergunta antes.

**Recentes:** embaixo dos cartões aparecem os últimos arquivos abertos (projetos `.ggtic`, vídeos
legendados e vídeos editados). Um clique abre direto no ateliê certo; o **×** tira da lista.
Arquivos que mudaram de lugar somem da lista sozinhos.

## Legendas: novidades da Fase H

- **Só áudio também:** o botão do vídeo aceita mp3, wav, m4a, aac, ogg, opus, flac e wma
  (podcast, entrevista, música). A prévia mostra a onda grande com a agulha; a legenda sai em
  `.srt`, `.ass` e `.txt` (não há imagem para queimar, então essas opções ficam desligadas).
  Também vale no lote.
- **Forma de onda:** a linha do tempo embaixo do player mostra o som, com as falas em
  tracinhos por baixo. Dá para ver na hora um trecho com fala e sem legenda (ou o contrário).
- **Corretor ortográfico (sem internet):** palavras fora do dicionário aparecem embaixo da fala
  com sugestões (um clique troca; Ctrl+Z desfaz), **ignorar** ou **+ dicionário** (o seu
  dicionário pessoal, guardado nas preferências). O botão **✎ N palavras para conferir** pula
  para a próxima. Nomes com Maiúscula no meio da frase, siglas e o seu **Vocabulário** nunca são
  marcados. Português, inglês e espanhol (`legendas/dicionarios/`, listas de palavras faladas
  do projeto FrequencyWords, MIT / CC BY-SA 4.0). Pega também os erros que viram duas palavras:
  *concerteza → com certeza*, *derrepente → de repente*.
- **Telas:** o botão ao lado de *Áreas seguras* mostra a legenda num celular, num computador e
  numa TV, cada um no tamanho que ocupa nos seus olhos, com o vídeo tocando junto e uma nota
  sobre a letra (*confortável*, *dá para ler*, *pequena demais*).
- **Modelos prontos** (capítulo III): **YouTube** (.srt para enviar, legenda embaixo),
  **Shorts**, **TikTok** e **Reels** (legenda queimada, na altura certa de cada app, karaokê
  ligado). As **Áreas seguras** passam a mostrar exatamente o que cada app cobre. Um Ctrl+Z
  desfaz o modelo inteiro.

## Vídeos 2K e 4K (e HDR de celular)

- A legenda queimada sai **na mesma resolução** do original (2K, 4K…), com o áudio copiado sem
  mexer, e a letra no tamanho certo para a resolução (no 4K, o dobro do 1080p).
- **Pela placa de vídeo**, a qualidade agora é *constante* (como no processador): um 4K recebe os
  Mbps de que precisa, em vez de um limite fixo pensado para 1080p. Na RX 580: `-rc cqp`, e o
  modo *quality* do codificador acima de 1080p.
- **Vídeo HEVC (H.265) continua HEVC** quando queimado pela placa (mais qualidade, arquivo
  menor). Se a placa não aceitar, ela tenta H.264 e, por fim, o processador.
- **HDR de celular** (PQ/HLG, 10 bits) é convertido para cores normais (SDR) antes da legenda,
  nos dois ateliês — senão as cores saem lavadas. Precisa do filtro `zscale` do FFmpeg (as versões
  *essentials* e *full* do gyan.dev têm); sem ele, o programa avisa no Registro.
- Pelo processador o 4K fica perfeito, mas demora (num i7 de 3ª geração, pode passar de 1 hora
  para 10 minutos de vídeo). Pela placa é bem mais rápido.

## Linux (Ubuntu, Linux Mint, Debian)

O GG-TIC roda também no Linux, com o mesmo visual e os mesmos recursos.

- **Instalar:** `gg-tic_amd64.deb` do site (dois cliques, ou `sudo apt install ./gg-tic_amd64.deb`).
  Funciona no Ubuntu 22.04+, Mint 21+ e Debian 12+. Tirar: `sudo apt remove gg-tic`.
- **A janela** é a do próprio sistema (GTK + WebKitGTK), e o vídeo toca pelo GStreamer.
- **Placa de vídeo:** NVIDIA pelo NVENC (com o driver da NVIDIA); **AMD e Intel pela VA-API**, o
  caminho padrão do Linux (driver Mesa, que já vem no sistema). Se a placa não aceitar, o processador
  assume, como no Windows.
- **Indicador:** CPU e RAM sempre; GPU nas AMD (pelo driver) e NVIDIA (pelo `nvidia-smi`).
- **Seus arquivos:** preferências, registro (`gg-tic.log`) e versões em `~/.local/state/gg-tic`;
  os modelos do Whisper em `~/.cache/huggingface`.
- **FFmpeg antigo** (Ubuntu 22.04 / Mint 21 vêm com o 4.4): as transições mais novas viram um
  esmaecer simples na exportação. No Ubuntu 24.04 / Mint 22 todas funcionam.
- **Rodar pelo código:** veja o README.

## Licença, privacidade e publicação

- O GG-TIC é **software livre (GPL-3.0)**: `LICENSE`, `PRIVACIDADE.md` (LGPD) e `TERCEIROS.md`
  vão junto no programa e no instalador.
- No menu inicial: **♥ Apoiar** (doação para a Super Escola GGPD, pelo Mercado Pago) e **Sobre**
  (licença, privacidade, código-fonte e a opção *Procurar versão nova ao abrir*).
- Atualizações: o programa lê `https://ggpd.com.br/downloads/gg-tic/versao.json`.
- Para gerar e publicar (instalador, .zip, SHA-256, assinatura digital pela SignPath Foundation e
  a página do site), siga o **PUBLICAR.md**.

## Organização da tela

- **"← Ateliês" sempre no canto de cima, à esquerda**, nos dois ateliês e em todas as etapas.
  O indicador de CPU/GPU/RAM (com o **?** e a engrenagem) fica sempre em cima, à direita.
- **Editor de legendas na janela inteira.** O topo virou uma linha só (título, arquivo, etapas,
  Novo vídeo e o indicador), e o resto se arruma pelo formato do vídeo:
  - *vídeo deitado:* prévia grande à esquerda e, embaixo dela, os ajustes em duas colunas
    (aparência à esquerda; animação e saída à direita); as falas ocupam a direita inteira;
  - *vídeo em pé (Shorts, Reels, TikTok):* três colunas — prévia alta, falas e ajustes.
  - O botão **Finalizar** fica sempre à vista, preso embaixo dos ajustes.
- **Preparação:** em monitor Full HD tudo fica um pouco maior, os cartões de estilo esticam
  até a borda e o vocabulário já aparece aberto (há espaço sobrando na coluna da esquerda).
- **Modelos prontos:** no lugar do ▶ do YouTube, cada botão mostra o formato da tela
  (deitado ou em pé). O escolhido é o que fica com a borda dourada.
- **Barras de rolagem** finas, em ouro velho, que acendem com o mouse.
- As **explicações em itálico** ao lado dos rótulos ficaram maiores (16,5 px). Para mudar,
  troque `--nota-tam` no começo de `interface/estilo.css`.

## Lote completo, atualizações, tutorial e plugins (Fase M)

### Lote (vários vídeos)
- **+ adicionar** soma vídeos à fila (sem repetir); **↑ ↓** mudam a ordem e **×** tira da fila.
- **Pular vídeos que já têm legenda**: quem já tem o `.srt` ao lado fica de fora.
- **Traduzir também para…**: cada vídeo ganha um segundo `.srt` no outro idioma (ex.: `aula.en.srt`).
- **Ao terminar → desligar o computador**: desliga 2 minutos depois do fim, com o botão
  **Não desligar** na tela (ou `shutdown /a` no Executar).
- No fim fica um **relatório** (`relatório do lote ….csv`, abre no Excel) e, se algum deu
  erro, o botão **Tentar de novo os que deram erro**.
- O lote agora também usa o karaokê e a altura escolhidos (antes ficavam de fora).

### Atualizações
O GG-TIC (versão em `legendas/config.py` → `VERSAO`) lê, uma vez por dia e em segundo plano, um
arquivo pequeno no **seu site**. Para ligar, ponha o endereço em `ATUALIZACAO_URL` (no mesmo
`config.py`) — precisa ser `https://`. O arquivo é assim:

```json
{
  "versao": "2.1.0",
  "data": "2027-01-15",
  "notas": "Tradução mais rápida e 3 estilos novos.",
  "url": "https://seusite.com.br/gg-tic/GG-TIC-instalador-2.1.0.exe",
  "minima": "2.0.0"
}
```

Quando `versao` for maior que a do programa, aparece no canto do menu o aviso **Nova versão**
com **Baixar** (abre o `url` no navegador), *agora não* e *pular esta versão*. Nada é baixado
ou instalado sozinho. No rodapé do menu, **versão 2.0.0** procura na hora. Ao lançar uma
versão, mude `VERSAO` no `config.py` **e** `Versao` no `instalador/GG-TIC.iss`.

### Tutorial
Na primeira vez em cada tela (menu, Legendas, Vídeo), uma "lanterna" mostra as partes
principais, passo a passo (**→** / **Enter** avançam, **Esc** sai). Depois, é só clicar no
**?** (ao lado do indicador de CPU) ou em **Tutorial** no rodapé do menu. Os textos ficam em
`interface/tutorial.js` (fácil de mudar ou acrescentar passos).

### Plugins
Menu → **Plugins**. Um plugin é uma pasta com um `plugin.json` (o formato completo está no
começo de `legendas/plugins.py`) e pode trazer **estilos de legenda** (aparecem na Biblioteca),
**tons de cor** (aba Cor), **presets de exportação** e **listas de vocabulário** (com 🔌). Instale
um arquivo `.ggplugin` (um .zip da pasta) ou copie a pasta em **Abrir a pasta**. **criar um
exemplo** gera um plugin de exemplo para você ver e copiar.

Um plugin também pode ter **código** (`plugin.py`, com `ao_finalizar_legenda(video, arquivos)` e
`ao_exportar_video(arquivo)`), que roda depois de legendar ou exportar. Esse código fica
**bloqueado** até você clicar em *permitir…*, porque roda com as mesmas permissões do GG-TIC:
só permita de quem você confia. Erros num plugin vão para o diagnóstico e nunca travam o programa.

## Inteligência artificial — no seu computador (Fase L)

Nada do seu vídeo sai do computador. Cada recurso baixa o seu modelo **na primeira vez** (o
programa pergunta antes) e guarda em `%LOCALAPPDATA%\GG-TIC\ia`. Um trabalho de IA por vez; a
barra lilás embaixo do status mostra o andamento e tem **cancelar**. (`legendas/ia.py`)

- **Tirar o fundo (vídeo por cima):** aba Clipe → *✨ Tirar o fundo deste vídeo*. A IA
  (Robust Video Matting, 15 MB) recorta a pessoa quadro a quadro, lembrando dos anteriores para
  o contorno não tremer. Depois é só escolher *com o fundo* / *só a pessoa*. O recorte fica
  guardado em `GG-TIC\recortes` e vale para todos os clipes do mesmo vídeo (e na próxima vez que
  abrir). Leva alguns minutos por minuto de vídeo no processador; a exportação usa o vídeo
  original com a máscara da IA.
- **Desfocar rostos:** num clipe do Vídeo 1, *✨ Desfocar os rostos* (detector de 1,2 MB).
  Cada rosto achado vira uma região de desfoque **que acompanha** o rosto (dá para mudar para
  pixelado, aumentar ou apagar).
- **Seguir um objeto (🎯):** numa sobreposição (um adesivo, uma seta) ou numa região de
  desfoque, ponha em cima do objeto, deixe a agulha ali e clique *Seguir daqui*. O GG-TIC
  segue o objeto até o fim do clipe (ou até ele sair de vista) e cria os pontos de animação.
  Não precisa baixar nada.
- **Traduzir a legenda (🌐 em Legendas, ao lado da sincronia):** NLLB-200 da Meta (~620 MB, 15
  idiomas na lista). *Salvar um .srt a mais* (ex.: `vídeo.en.srt`, ótimo para o YouTube) ou
  *Trocar o texto no editor* (Ctrl+Z volta). Os tempos não mudam. Revise nomes e gírias.

Se você instalar o `onnxruntime-directml` no lugar do `onnxruntime`, o recorte e os rostos usam
a placa de vídeo (RX 580) pelo DirectML; sem isso, tudo roda no processador.

## Vídeo: som limpo, narração, medidores, fila e versões (Fase K)

- **Limpar o som** (aba Clipe, em qualquer clipe com som: Vídeo 1, por cima, música ou
  narração): redução de ruído *leve / média / forte* (chiado, ventilador, rua) e **voz mais
  clara** (tira o grave embolado, realça a fala e equilibra o volume). **▶ Ouvir limpo** e
  **▶ Original** tocam 8 s a partir da agulha para comparar antes de exportar. No FFmpeg:
  `afftdn`, `highpass`, `equalizer` e `acompressor`.
- **Narração (🎙):** escolha o microfone, veja o medidor e clique no botão vermelho (contagem
  3-2-1; **Espaço** também começa e para). O vídeo toca junto, sem som, para você narrar em
  cima. A gravação vira um `.m4a` na pasta **GG-TIC narrações** (ao lado do vídeo) e entra na
  faixa Música no ponto da agulha, já com redução leve de ruído e voz mais clara. Se o Windows
  bloquear: *Configurações → Privacidade → Microfone → permitir apps da área de trabalho*.
- **Medidores (📊):** som em dB (com pico; acima de −1 dB avisa *alto demais*), histograma
  RGB, forma de onda do brilho e vetorscópio (com a linha do tom de pele). Leem a prévia;
  a *prévia exata* mostra o resultado final.
- **Exportação em segundo plano:** exportar não trava mais nada. Continue editando, abra outro
  projeto ou vá para Legendas; clicar em Exportar de novo põe na **fila** (uma por vez). O
  FFmpeg roda com prioridade *abaixo do normal* para a janela continuar leve. **Cancelar**
  para a exportação atual.
- **Versões (⟲):** cada *Salvar* guarda uma cópia datada, e o rascunho automático guarda uma a
  cada 5 minutos (se algo mudou); ficam as 40 mais novas de cada projeto. **Abrir** uma
  versão a carrega como projeto não salvo; *Salvar* grava por cima do arquivo de sempre.

## Vídeo: movimento, transições e tela cheia (Fase J)

- **Animação por pontos (keyframes) nas sobreposições:** escolha a sobreposição, ponha a agulha
  onde a animação começa e clique **◆ Ponto aqui** (aba Clipe → *Animação*). Ande com a agulha e
  mude o que quiser: arrastar no palco, a bolinha do tamanho, ou os controles *Horizontal*,
  *Vertical*, *Tamanho*, *Opacidade* e **Girar**. Cada mudança vira um ponto novo, e o GG-TIC anima
  entre eles (*suave*, que acelera e freia, ou *linha reta*). Os pontos aparecem como losangos no
  clipe da linha do tempo; **◀ ▶** pulam entre eles; **✕ Tirar este ponto** e **Tirar a animação**
  desfazem. No FFmpeg isso vira expressões do tempo (`legendas/movimento.py`).
- **Girar** sobreposições livremente (o canto fica transparente).
- **Câmera do Vídeo 1** (aba Clipe, num clipe do Vídeo 1): *aproximar devagar* (o famoso Ken
  Burns), *afastar devagar*, *zoom parado 1,2×*, ou do seu jeito: zoom no começo, zoom no fim e
  para onde mirar. **Girar** o clipe amplia o mínimo para não aparecer borda preta. Clipes com câmera
  mostram 🔍 / ⟳ na linha do tempo.
- **42 transições:** chegaram cortinas para cima e para baixo, versões suaves, porta e persiana
  (abre e fecha), íris, quadro, quatro diagonais, fatias, cinza, espremer e cantos.
- **Miniaturas maiores:** o botão **▤** ao lado de *encaixar* troca o tamanho das faixas
  (P, M, G). As tiras de quadros agora são feitas com 110 px de altura (mais nítidas).
- **Tela cheia com controles:** o **⛶** no canto do palco. Tocar, voltar e avançar 5 s, barra de
  posição e sair; os controles somem quando o mouse para. **Esc** sai.
- **Presets de exportação seus:** em *⚙ opções de exportação*, dê um nome e clique **★ Salvar
  opções atuais** (guarda codec, qualidade, qps, áudio, formato e resolução). Eles aparecem em todos
  os projetos; o **×** apaga.

## Legendas: estilos próprios, animações e destaque (Fase I)

- **Personalizar um estilo:** em *Estilo da legenda*, **✎ personalizar** abre o editor com a
  prévia ao lado (no quadro do vídeo, num fundo claro ou num fundo escuro). Dá para mudar fonte
  (uma das 4 do programa), tamanho, cor, itálico, **MAIÚSCULAS**, espaçamento, contorno, sombra,
  **caixa atrás do texto** (como nos streamings), a cor do karaokê, a cor da ênfase e a altura
  padrão. Os 4 estilos do programa não mudam: o seu vira um estilo novo (aparece com o selo
  *seu*). **+ novo** começa do zero.
- **Biblioteca:** 8 estilos prontos (Caixa preta, Amarelo de DVD, Shorts impacto, Neon, Podcast
  grande, Poema, Bilhete, Minimal) para acrescentar aos seus, e os seus para usar, editar,
  **exportar** num arquivo `.ggestilo` (para mandar a alguém) ou excluir. **Importar .ggestilo**
  traz o estilo de outra pessoa. Os seus estilos ficam nas preferências.
- **Animação** (capítulo III): *Nenhuma*, *Suave*, *Subir*, *Zoom*, *Desfoque* e *Digitando*
  (as letras aparecem uma a uma). A prévia mostra igual ao vídeo final. Com karaokê ligado,
  *Digitando* vira *Suave* (a palavra acesa já faz esse papel). Os modelos prontos também
  escolhem uma animação.
- **Destacar palavras:** ponha o cursor numa palavra (ou escolha um trecho) e aperte **Ctrl+B**
  (ou ★ *destacar* nas ferramentas da fala). O texto fica entre `*asteriscos*` e sai com a cor de
  ênfase do estilo no vídeo e no `.ass`. No `.srt` e no `.txt` os asteriscos somem.

## Desempenho (Fase G)

No canto de cima fica o indicador **CPU · GPU · RAM** (no ateliê de Vídeo ele mora na barra da
linha do tempo). Fica laranja acima de 75% e vermelho acima de 92%. A GPU é lida dos mesmos
contadores do Gerenciador de Tarefas; se o Windows não deixar, aparece "—".

O **⚙** abre a janela **Desempenho**:

- **Modo Automático / Leve / Normal.** O Automático escolhe *Leve* em PCs com 4 núcleos ou
  8 GB de RAM (ou menos). O Leve tira animações e desfoques, deixa a prévia da tela verde mais
  simples, atualiza o indicador mais devagar e faz proxy de vídeos acima de 720p.
  **A exportação é idêntica nos dois modos.**
- **Proxy (cópia leve).** Vídeos 4K, 1440p, HEVC/AV1 do celular ou 60 qps ganham uma cópia
  pequena (540p, feita no processador, sem pressa, um por vez) só para a prévia. Na aba Mídia
  aparece o selo **proxy 40%** → **proxy**. O arquivo final sai sempre do **original**.
  *Sempre* faz proxy de tudo acima de 540p; *Nunca* desliga.
- **Mostrar o uso de CPU, GPU e RAM**: desligado, fica só o ⚙.

O indicador usa o `psutil` (`python -m pip install -r requirements.txt`). Sem ele, CPU e RAM
vêm direto do Windows.

## Desfazer, refazer e recuperação

**Ctrl + Z** desfaz e **Ctrl + Y** (ou **Ctrl + Shift + Z**) refaz, nos dois ateliês, e agora vale
para **tudo**:

- **Vídeo:** cortes, clipes, textos, música, e também formato, enquadramento, cor (ajustes,
  tons, curva, cor por cor), volumes da aba Som e opções de exportação. Arrastar um deslizante do
  começo ao fim conta como **um passo só**.
- **Legendas:** dividir, juntar, apagar, sincronia, tempos, o texto das falas (depois que você sai
  da caixa; dentro dela o Ctrl+Z é o do próprio texto), o estilo, o karaokê, a cor do destaque e a
  altura da legenda.

**Recuperação após falhas:** o ateliê de Vídeo já tinha o rascunho automático. Agora o de
Legendas também: durante a revisão (e a cada 5 falas novas durante a transcrição) tudo é guardado
a cada 20 s. Se o programa fechar sem querer, ao abrir de novo aparece o cartão **Continuar a
revisão** no capítulo *I · O vídeo*: um clique e as falas, o estilo e a altura voltam como
estavam. Depois de finalizar, o cartão deixa de aparecer. O **×** descarta o rascunho.

## Ateliê II · Vídeo

Abra um vídeo. **O original nunca é alterado**: o resultado sai como `<nome>_editado.mp4`
(se já existir, `<nome>_editado 2.mp4`, e assim por diante).

**A linha do tempo tem três faixas**
- **Vídeo 1**: a sequência principal. Os clipes ficam um depois do outro, sem buracos.
- **Sobreposição**: fotos, logos ou outro vídeo pequeno por cima, em qualquer momento.
- **Áudio**: o som de cada clipe do Vídeo 1, que anda junto com ele.

**Mídia** (aba Mídia): **＋ Adicionar vídeos, fotos ou logos**. Em cada arquivo, use **＋ no fim** para continuar o
Vídeo 1, ou **＋ por cima** para pôr na Sobreposição na posição da agulha. Uma foto entra com 5 s; para mudar,
arraste a borda dela.

**Editar na linha do tempo**
- **Escolher:** clique num clipe. **Ctrl+clique** soma outro, **Shift+clique** escolhe um intervalo, e arrastar
  no vazio desenha um laço. **Ctrl+A** escolhe tudo e **Esc** limpa a escolha.
- **Reorganizar:** arraste clipes do Vídeo 1 (um ou vários). Uma linha dourada mostra onde eles vão entrar.
- **Mover sobreposições:** arraste na faixa para mudar o momento, ou no palco para mudar o lugar.
  A bolinha muda o tamanho. A aba Clipe tem posição, tamanho, opacidade e "lugar rápido" (cantos e centro).
- **Aparar:** arraste a borda esquerda ou direita de um clipe. Enquanto você arrasta, o palco mostra o quadro exato.
- **Tempos precisos:** a aba **Clipe** tem campos de início, fim e duração. Digite `1:05,3`, ou use **↑/↓**
  (0,1 s; com Shift, 1 s).
- **S** divide na agulha (os clipes escolhidos, ou o do Vídeo 1). **Delete** remove, e no Vídeo 1 o resto fecha o buraco.
- **Ctrl+C / Ctrl+X / Ctrl+V** copiar, recortar e colar na agulha. Se a agulha estiver no meio de um clipe, ele é dividido.
  **Ctrl+D** duplica.
- **[** e **]** cortam tudo antes ou depois da agulha.
- **Ímã** (botão "encaixar" ou **N**): ao arrastar, prende nas bordas dos clipes, na agulha e nos marcadores.
- **Marcadores:** **M** marca a agulha. **,** e **.** pulam entre eles. Arraste um marcador para mover;
  com duplo clique você dá um nome a ele, ou apaga deixando o nome vazio.
- Cortar ou aparar no Vídeo 1 leva junto as sobreposições que vêm depois, para continuarem sobre a mesma imagem.
- **Segure A / D** para a agulha andar para trás / para frente na velocidade normal; solte e aperte **S** para cortar.
  O trio A-S-D fica junto no teclado: dá para achar o ponto e cortar sem tirar a mão.
- **Ctrl+Z** desfaz, **Ctrl+Shift+Z** refaz. **←/→** anda um quadro, **Shift+←/→** anda um segundo.
  **Ctrl+roda**, **+** ou **−** aproximam a linha do tempo.

**Transições, velocidade e quadro congelado**
- **Transição:** passe o mouse no Vídeo 1 e clique no **◇** entre dois clipes (ou aperte **T** perto do corte).
  São 16 tipos: dissolver, preto, branco, grão, deslizar (4 direções), zoom, cortina (2 direções), relógio,
  círculo abre e fecha, pixels e borrão. A duração vai de 0,1 a 3 s.
  **▶ Ver** toca o trecho, e **Usar em todos os cortes** aplica a mesma transição em todos.
  Na linha do tempo, a transição aparece como uma faixa dourada listrada, onde os dois clipes se misturam;
  por isso o vídeo fica um pouco mais curto. O som também se mistura (crossfade).
- **Velocidade:** escolha o clipe e, na aba **Clipe**, use 0,25× a 4×. O som acompanha sem mudar o tom.
  O clipe encolhe ou estica na linha do tempo, e as sobreposições que vêm depois andam junto.
- **Congelar quadro:** **F** (ou ❄) congela o quadro da agulha por 2 s. Se a agulha estiver no meio do
  clipe, ele é dividido. Para mudar a duração, arraste as bordas ou use a aba Clipe. O quadro congelado fica sem som.
- A prévia das transições é feita na tela e é aproximada. O arquivo final usa o filtro `xfade` do FFmpeg.

**Textos e títulos** (faixa **Texto**, a de cima)
- **Ｔ Texto** (na barra ou na aba Mídia) cria um texto na agulha e já abre a aba Clipe para você escrever.
  Para quebrar a linha, use **Enter**.
- **Modelos prontos:** Título, Subtítulo, Rodapé (com caixa), Citação, Gamer e Escrita (máquina de escrever).
  Eles mudam só o visual: o seu texto e o tempo continuam iguais.
- **Fonte** (as 4 dos estilos de legenda), tamanho, cor, alinhamento, contorno, sombra, ou caixa atrás da letra.
- **Entrada e saída:** suave, subir, descer, da esquerda, da direita, zoom, desfoque e máquina de escrever
  (esta só na entrada), cada uma com a sua duração. **▶ Ver animação** toca o trecho.
- No palco: **arraste** para mover, use a **bolinha** para mudar o tamanho e dê **duplo clique** para editar.
  O "lugar rápido" põe o texto nos cantos, no centro ou no rodapé.
- Os textos ficam **por cima de tudo** e não são afetados pela aba Cor: a cor que você escolhe é a que sai.
  No arquivo final, quem desenha é a mesma ferramenta das legendas (libass), com as mesmas fontes.

**Logos, marca d'água e Picture-in-Picture** (faixa Sobreposição)
- Na aba Mídia, cada foto tem o botão **marca d'água**: ela vai para o canto, discreta (55%), do começo ao fim.
- Na aba Clipe de uma sobreposição há atalhos: **Picture-in-Picture** (vídeo pequeno no canto, com moldura
  branca), **Marca d'água** e **Tela cheia**. Também há controles de **Aparecer** e **Sumir** suaves,
  **Moldura** e a cor dela.
- Clipes que se encavalam no tempo ficam em sub-linhas da faixa, então nenhum fica escondido.

**Som e música**
- **Música:** na aba Mídia, **＋ Adicionar** também aceita mp3, wav, m4a, ogg, flac… Cada música tem
  **＋ música na agulha**, e ela vai para a faixa **Música**, embaixo. Um vídeo pode emprestar só o som:
  use **♪ só o som**.
- **Cortar a faixa de som:** na faixa Música, arraste para mudar o momento, puxe as bordas para cortar,
  use **S** para dividir e **Delete** para remover. Copiar, colar e duplicar também funcionam.
  Na aba Clipe ficam o volume, **aparecer** e **sumir** suaves, e **Esticar até o fim do vídeo**.
- **Som original de cada clipe:** clique no bloco da faixa **Áudio** (ou no clipe do Vídeo 1). Na aba Clipe,
  em "Som do clipe", ficam o volume (0 a 200%), **sem som** e aparecer/sumir suaves.
  Um clipe silenciado fica cinza na faixa.
- **Som dos vídeos de cima:** na aba Clipe da sobreposição, use "Som do vídeo". Começa mudo (0%).
- **Aba Som (volumes gerais):** Original, Música e Por cima, cada um de 0 a 200%,
  **Tirar todo o áudio original**, e **Abaixar a música quando houver fala** (ducking), com a intensidade.
- No arquivo final, um limitador evita que o som estoure. A prévia não passa de 100% e o "abaixar na fala"
  é aproximado; no arquivo final, quem faz isso é o FFmpeg (`sidechaincompress`).

**Tela verde, máscaras, desfoque e estabilização**
- **Tela verde:** na aba Clipe de uma sobreposição, use **Tela verde → tirar o fundo**. Ajuste **Alcance** e
  **Suavidade**. Também dá para pegar a cor com **💧 pegar do palco**: clique no fundo, no palco.
  **Tirar o reflexo da cor** limpa o verde ou azul que sobra na pele e no cabelo. A prévia já mostra o fundo removido.
- **Máscara:** na mesma aba, **◯ círculo** ou **▢ cantos redondos**, com borda suave. É ótimo para
  Picture-in-Picture redondo ou logo arredondado.
- **Desfocar uma região:** o botão **◌ Desfocar** cria uma região na agulha (rosto, placa, tela de celular…).
  Arraste no palco, use a bolinha para mudar o tamanho, e escolha **desfocar** ou **pixelar**, oval ou retângulo,
  e a força. Ela fica na faixa Sobreposição, com o próprio tempo: dá para cortar, mover e duplicar.
- **Estabilizar:** escolha o clipe do Vídeo 1 e, na aba Clipe, use leve, médio ou forte. Isso só aparece no arquivo
  final: antes de exportar, o programa analisa os tremores ("Analisando tremores…"). Com o FFmpeg completo
  (Gyan full ou essentials), ele usa o vidstab, de 2 passadas. Se faltar, usa o `deshake`, mais simples.

**Projetos: salvar e continuar depois**
- **Salvar** (Ctrl+S) grava um arquivo `.ggtic` ao lado do vídeo: todas as faixas, cortes, textos, cores,
  sons e as opções de exportação. **Salvar como** é Ctrl+Shift+S, e **Abrir projeto** é Ctrl+O
  (ou o link na tela inicial do ateliê).
- O projeto guarda **onde estão** os vídeos, fotos e músicas, não uma cópia deles. Se algum mudou de pasta,
  ao abrir o programa avisa e deixa você procurar o arquivo. Os clipes voltam para o lugar.
- **Rascunho automático:** a cada 20 s, se algo mudou, o programa guarda um rascunho. Se o programa fechar
  sem salvar, ao entrar no ateliê aparece **Continuar de onde parou**.
- Quando há mudanças não salvas, o botão Salvar fica dourado e o nome do projeto ganha um "•".
- No ateliê de Legendas, o "salvar" já existe de outro jeito: o GG-TIC sempre deixa o `.srt` ao lado do vídeo,
  e **Já tenho a legenda** reabre esse arquivo no editor.

**Exportação avançada** (o link **⚙** acima do botão Exportar, ou Ctrl+E para exportar)
- **Presets:** Automático, YouTube (1080p), Shorts · Reels · TikTok (9:16, 1080×1920, 30 qps),
  Instagram feed (4:5), WhatsApp (leve, 720p), Menor arquivo (H.265) e Mestre (qualidade máxima).
- **Quadros por segundo:** como o vídeo, 24, 25, 30, 50 ou 60.
- **Codec:** H.264 (abre em tudo) ou H.265 (cerca de metade do tamanho; usa a placa de vídeo se ela souber).
- **Qualidade:** constante (leve, boa, alta, máxima) ou taxa fixa em Mbps.
- **Áudio:** sem áudio, ou de 96 a 320 kbps.
- **Tamanho estimado:** com taxa fixa, é a conta exata. Com qualidade constante, é uma média ("≈"), porque
  depende do movimento da cena.

**Atalhos configuráveis** (botão **⌨** no topo do ateliê de Vídeo)
- Clique na tecla de uma ação e aperte a nova (pode usar Ctrl, Shift e Alt). Delete limpa e Esc cancela.
- Teclas repetidas em duas ações ficam em vermelho. **Voltar ao padrão** desfaz tudo.
- As teclas ficam salvas nas preferências do programa.

**Cor avançada** (aba Cor → Avançado)
- **Níveis:** preto, branco e gama.
- **Curva:** arraste os 3 pontos (sombras, meios, luzes) ou use as curvas prontas
  (contraste suave ou forte, mais claro, mais escuro, desbotado).
- **Matiz geral**, e **cor por cor**: matiz e saturação de vermelho, amarelo, verde, ciano, azul e magenta.
- A cor por cor só aparece na **Prévia exata deste quadro**: o FFmpeg faz o quadro da agulha igual ao arquivo
  final, e ela some quando você toca ou muda algo. O mesmo botão aparece na tela verde.

**Formato** (aba Formato)
- **9:16** para Shorts, Reels e TikTok, **1:1** e **4:5** para o feed, **16:9** para o YouTube.
- **Enquadrar:** arraste a imagem no palco para escolher o que aparece, e use a roda do mouse para aproximar.
- **Fundo desfocado:** o vídeo inteiro aparece no meio, com ele mesmo borrado atrás (nada fica de fora).
- Resolução **automática:** o lado menor fica entre 720 e 1080, sem inflar demais vídeos pequenos.

**Cor** (aba Cor)
- Oito tons prontos (Cinema, P&B, Quente, Frio…) e ajustes de brilho, contraste, saturação, temperatura e vinheta.
- **Segure "comparar"** para ver o original. **Duplo clique** num controle o zera.
- A prévia é feita na tela e é aproximada. O arquivo final usa os filtros do FFmpeg com as mesmas faixas.

**Capa** (aba Capa)
- Pare no quadro que quiser e salve. A capa sai com o formato e a cor escolhidos. Em 16:9, ela sai em 1280×720, o tamanho do YouTube.

**Depois de exportar**, o botão **Legendar este vídeo →** leva o resultado direto para o ateliê de Legendas.

Como o vídeo final é montado: cada trecho que fica vira uma entrada do FFmpeg com "pulo direto" (`-ss`), então
os pedaços cortados nem são lidos. Depois vêm `concat` → `crop`/`scale` (ou o fundo borrado) → `eq`/`colorbalance`/`vignette`.
Nos cortes, o áudio ganha 12 ms de suavização para não estalar. Usa a placa de vídeo quando existir; se ela recusar, segue pelo processador.

### Criar um ateliê novo (o terceiro estilo de edição, por exemplo)

1. Em `interface/index.html`, copie um `<button class="cartao-modo" ...>` e troque `data-modo="video"` por um nome novo (ex.: `data-modo="musica"`), o numeral, o título, a descrição e as tags.
2. Logo abaixo das outras seções, crie `<section id="secao-musica" class="secao-atelie" hidden>`, com um botão `data-voltar` para voltar ao menu.
3. Pronto: o `app.js` encontra os cartões sozinho, e as teclas **← →** e os números passam a incluir o novo ateliê.

Dica: se a ilustração do cartão usar gradientes (`<linearGradient>`), dê **ids únicos** a eles (ex.: `-m` no fim). Uma seção não pode usar gradientes de outro SVG que está escondido, porque eles somem junto.

## Como usar

1. **Escolha o vídeo**, o modelo e o idioma, e clique em **Transcrever**.
2. O programa vira um **editor**: o vídeo à esquerda e as falas à direita,
   chegando enquanto o Whisper escuta. Você já pode editar.
3. Ajuste o **estilo** e a **altura** vendo o resultado ao vivo no player.
4. **Finalizar** salva o `.srt` e, se escolhido, queima a legenda no vídeo.
   Dá para finalizar de novo depois, com outro estilo, sem transcrever outra vez.

### Vocabulário (nomes que o Whisper erra)

Em **II · A escuta**, abra **Vocabulário** e escreva os nomes e termos do vídeo, um por linha ou separados por vírgula
(personagens e lugares de jogos, filósofos, palavras inventadas das suas músicas).

- **Antes de ouvir**, a lista vai para o Whisper, que passa a preferir essas grafias.
- **Depois de ouvir**, o GG-TIC corrige palavras muito parecidas: *Cratos → Kratos*, *Nietsche → Nietzsche*, *dark soul → Dark Souls*.
  Ele só troca quando a primeira letra soa igual e quase todas as outras batem, então *ratos* não vira *Kratos*.
  Cada troca aparece no **Registro**.
- **Salvar como lista** guarda o vocabulário com um nome (ex.: "God of War", "Filosofia"). Depois é só escolher a lista.
- A caixa volta preenchida na próxima vez, e o **lote** usa o mesmo vocabulário.

Cuidado com palavras comuns: se você puser **Sol** como nome, todo "sol" vira "Sol".

### Abrir uma legenda pronta (sem transcrever)

Depois de escolher o vídeo:
- se já existir uma legenda com o mesmo nome ao lado dele (o GG-TIC sempre salva uma ao transcrever),
  aparece **"Já existe … ao lado deste vídeo"** com o botão **Abrir no editor**;
- **"Já tenho a legenda (.srt ou .vtt)"** abre qualquer outra legenda, até as feitas em outros programas.

Ela entra direto na Revisão, com estilos, karaokê, sincronia geral e queima funcionando.
Itálicos, cores e posições do arquivo original são descartados, porque o estilo passa a vir do GG-TIC.
Linhas compridas demais para o formato do vídeo são reorganizadas. No karaokê, como a legenda de fora não traz
o tempo de cada palavra, ele é estimado pelo tamanho delas. Se alguma fala começar depois do fim do vídeo,
o programa avisa (talvez seja a legenda de outro vídeo).

### Editando as falas

- **Texto:** clique e corrija. Ao sair da fala, as linhas são reorganizadas
  sozinhas (no máximo 2 linhas, com o limite de caracteres do formato do vídeo).
  Se a fala não couber em 2 linhas, aparece um aviso sugerindo dividir.
- **Tempos:** clique no início ou no fim e digite (ex.: `01:05.320`), ou use
  ↑ ↓ para andar 0,1 s (com Shift, 1 s).
- **Ferramentas** (aparecem numa linha embaixo da fala que você está editando):
  ouvir · início aqui · fim aqui · dividir no cursor · juntar com a anterior · apagar.
- **Falas longas:** a transcrição já corta as falas compridas (comuns em música e
  em quem fala rápido) usando o tempo de cada palavra, de preferência nas pausas
  da voz e na pontuação. Se alguma ainda não couber em 2 linhas, ela ganha o botão
  **dividir automaticamente**, e o topo da lista mostra **Dividir N falas longas**
  para resolver todas de uma vez (Ctrl+Z desfaz).
- **Linha do tempo:** cada fala é um tracinho dourado. Clique para pular.
- **Áreas seguras:** mostra o que o Reels, TikTok e Shorts cobrem (vídeo em pé)
  ou a margem segura de 5% (vídeo deitado).

### Sincronia e legibilidade

- **Sincronia geral** (em cima da lista de falas): adianta ou atrasa **todas** as
  legendas de uma vez (−0,5 s · −0,1 · +0,1 · +0,5 s), quando o vídeo inteiro
  está entrando cedo ou tarde. O Ctrl+Z desfaz.
- **Avisos de leitura**: uma fala ganha um aviso dourado quando está **rápida
  demais para ler** (mais de 17 caracteres por segundo) ou **passa rápido demais
  na tela** (menos de 0,8 s). O botão **esticar** usa o espaço livre ao redor
  para deixá-la confortável (15 car/s).

### Etapas e resultados parciais

A barra do topo mostra em que etapa o trabalho está:
Áudio › Modelo › Transcrição › Revisão › Finalização.
Se a transcrição for cancelada ou der erro no meio, **as falas já transcritas
são mantidas** para revisar e finalizar.

### Onde os arquivos são salvos

Embaixo, ao lado do status: **Salvar em** mostra a pasta (por padrão, a mesma do
vídeo). **alterar** escolhe outra pasta; **pasta do vídeo** volta ao padrão.

### Karaokê (palavra por palavra)

Em **Karaokê**, escolha:
- **Palavra atual**: só a palavra que está sendo dita/cantada acende;
- **Preencher**: as palavras vão acendendo e ficam acesas até o fim da legenda.

A bolinha ao lado escolhe a **cor do destaque** (cada estilo já vem com uma).
A prévia mostra o efeito ao vivo, igual ao vídeo final.

O tempo de cada palavra vem do Whisper e **acompanha suas edições**:
- palavra corrigida ("canhar" → "cantar") herda o tempo exato da antiga;
- palavra nova ganha um tempo entre as vizinhas;
- dividir, juntar e mudar início/fim levam os tempos junto.

O karaokê aparece no **vídeo queimado** e no arquivo **.ass**. O `.srt` não
tem esse recurso (é texto simples).

### Exportação

Em **Arquivos**, marque quantos quiser:
- **.srt**: legenda simples, para enviar ao YouTube ou abrir no Premiere/CapCut;
- **.ass**: legenda com estilo, posição e karaokê (VLC, mpv, Aegisub);
- **.txt**: a transcrição limpa, em parágrafos, para a descrição do vídeo ou a letra.

Em **Queimar no vídeo**: Não · a sua placa de vídeo · Processador.
Um clique em **Finalizar** faz tudo. Depois, **Abrir pasta** mostra os arquivos.

### Atalhos

| Atalho | O que faz |
|---|---|
| Ctrl + Espaço | tocar / pausar (Espaço sozinho também, fora do texto) |
| Ctrl + Enter | dividir a fala no cursor |
| Alt + ↑ | juntar com a fala anterior |
| Alt + ← / → | voltar / avançar 1 s (com Shift, 0,1 s) |
| Esc | desfazer as correções da fala |
| Ctrl + Z (fora do texto) | desfazer (falas, tempos, texto, estilo, karaokê, cor, altura) |
| Ctrl + Y ou Ctrl + Shift + Z | refazer |
| Ctrl + B (no texto) | destacar a palavra / o trecho com a cor de ênfase |

Ao terminar a transcrição, uma cópia sem correções já fica salva como `.srt`,
por segurança. Ao finalizar, ela é substituída pela versão corrigida.

**A prévia é fiel ao vídeo final:** os dois usam os mesmos números de
`legendas/estilos.py`. Se algum vídeo não abrir no player (alguns `.mkv` e
vídeos H.265), o programa cria sozinho uma cópia leve só para a prévia. O vídeo
final continua saindo do original.

## Modelos do Whisper

Ao lado de **Modelo**, clique em **gerenciar**. A janela mostra todos os modelos
(Tiny, Base, Small, Medium, Large v3 Turbo e Large v3) com:
- o espaço que ocupam (ou o tamanho do download);
- quanto tempo levam para transcrever 10 minutos de vídeo **neste PC**;
- se o PC **roda com folga**, **dá conta** ou fica **pesado**.

No começo os tempos são estimativas. Depois de cada transcrição de verdade
(vídeos com mais de 20 s), o programa mede a velocidade real e as estimativas
de todos os modelos passam a usar essa medida.

Dá para **baixar** (com progresso e Cancelar), **remover** e escolher o modelo
**padrão**. As opções de Modelo na tela mostram os modelos já baixados.

## Vários vídeos de uma vez (lote)

Em **I · O vídeo**, clique em **Vários vídeos · em lote** e escolha quantos quiser.
Cada vídeo é transcrito e finalizado sozinho, um depois do outro, com o modelo,
idioma, estilo, arquivos e queima escolhidos na tela. A fila mostra o estado de
cada um (aguardando, %, pronto, erro). Um vídeo com problema não interrompe os
outros. O status mostra o progresso geral e o tempo restante.

No lote não há revisão: se quiser corrigir algum vídeo, abra-o depois no modo
normal (um vídeo só).

## Instalador (.exe), para usar sem Python ou instalar em outro PC

1. No terminal do PyCharm, na pasta do projeto:
   ```
   pip install pyinstaller
   python construir_exe.py
   ```
   Use `python construir_exe.py --com-ffmpeg` para levar o FFmpeg junto, aí o
   outro PC não precisa instalar nada.
2. Teste: `dist\GG-TIC\GG-TIC.exe --verificar`. Abre um relatório que deve
   terminar com **TUDO CERTO**.
3. Instale o **Inno Setup** (gratuito: jrsoftware.org), abra
   `instalador\GG-TIC.iss` e clique em **Compile**. O instalador aparece em
   `instalador\Saida\GG-TIC-Instalador-1.0.exe`.

O instalador não pede senha de administrador, cria atalhos (Menu Iniciar e,
se marcado, Área de Trabalho) e aparece em "Adicionar ou remover programas".
No Menu Iniciar fica também **Verificar instalação do GG-TIC**.

Sobre levar o FFmpeg junto: a versão do Gyan é licença GPL. Para uso próprio
não há o que fazer. Se for **distribuir publicamente**, inclua um aviso de que
o pacote contém o FFmpeg (GPL) e onde obter o código-fonte dele (ffmpeg.org).

## Quando algo dá errado

- O programa explica o problema com uma **dica do que fazer** (vídeo sem áudio,
  arquivo corrompido, disco cheio, arquivo aberto em outro programa, sem internet
  para baixar o modelo, falta de memória...).
- Vídeos com problema são avisados **logo ao escolher**, antes de transcrever.
- **Cancelar** para na hora: o Whisper roda num processo separado, que é encerrado
  imediatamente. Nada fica rodando escondido.
- Os detalhes técnicos vão para o **registro de diagnóstico**, o arquivo
  `gg-tic.log`, em `%LOCALAPPDATA%\GG-TIC\` (cole isso na barra do Explorador).
  O botão **Abrir diagnóstico** (no aviso de erro e na aba Registro) mostra o arquivo.
  Se precisar de ajuda, é esse arquivo que você manda.

## Como as peças se encaixam

```
interface/index.html   →  O QUE aparece na tela
interface/estilo.css   →  COMO aparece (cores, fontes, espaços)
interface/app.js       →  O QUE acontece ao clicar
legendas/ponte.py      →  liga a página ao Python
legendas/pipeline.py   →  o trabalho de verdade (transcrever, depois finalizar)
legendas/estilos.py    →  os estilos de legenda (fonte, cor, contorno, sombra)
legendas/hardware.py   →  detecta a placa de vídeo
legendas/texto.py      →  quebra inteligente de linhas e divisão de falas longas
legendas/servidor_video.py → entrega o vídeo ao player da janela
legendas/trabalhador.py → roda o Whisper num processo separado (cancelamento imediato)
legendas/erros.py      →  transforma erros técnicos em mensagens claras
legendas/diagnostico.py → o registro de diagnóstico (gg-tic.log)
legendas/modelos.py    →  gerenciador de modelos (baixar, remover, velocidade medida)
legendas/vocabulario.py → a caixa de vocabulário (hotwords + correção de grafias parecidas)
legendas/importar.py   →  abre legendas prontas (.srt / .vtt)
legendas/edicao.py     →  ateliê de Vídeo: cortes, formato, cor, capa → comando do FFmpeg
legendas/textos.py     →  textos do ateliê de Vídeo → .ass com animações (libass)
legendas/efeitos.py    →  tela verde, máscaras, desfoque de regiões, estabilização, cor avançada
legendas/movimento.py  →  keyframes, zoom dinâmico (Ken Burns) e rotação → expressões do FFmpeg
legendas/ia.py         →  IA local: tirar o fundo, rostos, seguir objetos e traduzir
legendas/plugins.py    →  plugins (estilos, tons, presets, vocabulário e ganchos de código)
legendas/atualizacao.py → procura uma versão nova no seu site
interface/tutorial.js  →  o tutorial interativo (os textos de cada passo)
legendas/projeto.py    →  projetos do ateliê de Vídeo (.ggtic) e rascunho automático
legendas/rascunho_legendas.py → rascunho automático da revisão de legendas
legendas/recentes.py   →  a lista de Recentes do menu
legendas/recursos.py   →  indicador de CPU/GPU/RAM, modo leve e quando fazer proxy
legendas/ortografia.py →  corretor ortográfico (dicionários em legendas/dicionarios/)
interface/video.js     →  ateliê de Vídeo: linha do tempo, palco, abas
interface/video.css    →  o visual do ateliê de Vídeo
construir_exe.py       →  gera o GG-TIC.exe (PyInstaller)
instalador/GG-TIC.iss  →  script do instalador (Inno Setup)
recursos/gg-tic.ico    →  o ícone da janela e do atalho
legendas/fontes_legenda/  →  as fontes que o FFmpeg usa para queimar a legenda
```

## Criar um estilo de legenda novo

(Para cores, tamanho, caixa etc., use o editor de estilos na tela, sem programar. Esta seção é
para acrescentar uma **fonte** nova ao programa.)

O passo a passo está no topo de `legendas/estilos.py`. Em resumo: a fonte `.ttf`
numa pasta em `legendas/fontes_legenda/`, a mesma fonte em `.woff2` em
`interface/fontes/`, e um bloco novo na lista `ESTILOS`. A miniatura e a prévia
aparecem sozinhas.

## Para aprender mexendo (o jeito mais divertido)

1. Dê dois cliques em `interface/index.html`. Ele abre no navegador em
   **modo de ensaio**: um Python de mentira simula o trabalho, com um vídeo
   de amostra. Acrescente `?vertical` no fim do endereço para ensaiar com um
   vídeo em pé.
2. Abra `interface/estilo.css` no PyCharm.
3. Mude algo no bloco `:root` lá no topo. Por exemplo, troque `--ouro: #C9A66B;`
   por `--ouro: #8FA8C9;` (um azul de luar).
4. Salve e aperte **F5** no navegador. Pronto, já mudou.

No navegador, aperte **F12** e clique na setinha do canto (ou Ctrl+Shift+C):
passe o mouse sobre qualquer parte da tela e ele mostra qual regra do CSS
desenha aquilo. Dá até para editar ali e ver ao vivo antes de salvar.

## Ideias de exercícios

- Trocar a epígrafe no `index.html`
- Deixar o título maior ou menor (`h1` no CSS)
- Criar um tema claro, papel e tinta: inverter `--tinta` e `--papel`
