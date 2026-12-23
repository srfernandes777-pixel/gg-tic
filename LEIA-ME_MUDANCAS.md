# Versão 2.5.0 — Curva de velocidade, animação de entrada e saída, cortar no ritmo, tocar ao contrário e efeitos de voz

- **Transições na prévia, iguais ao arquivo final:** o palco desenhava as transições com uma aproximação
  e muitas pareciam repetidas (as fatias, o vento e as suaves viravam uma cortina comum; outras viravam
  um simples dissolver). Agora a prévia mistura os dois clipes pixel a pixel com as mesmas contas do FFmpeg:
  as 58 aparecem do jeito que vão sair. Se o computador não deixar ler a imagem do vídeo, volta à aproximação.
- **Curva de velocidade (Vídeo 1, aba Clipe → Velocidade → ∿ Curva):** a velocidade muda dentro do
  mesmo clipe, de 0,1× a 10×. Modelos prontos (Montagem, Herói, Bala, Salto, Entrada rápida, Saída
  rápida) ou a sua: arraste os pontos, duplo clique cria um ponto (num ponto, volta a 1×), "Tirar o
  ponto", "Reta em 1×". Mostra a duração antes → depois e a agulha passando. O som acompanha sem mudar
  o tom. Os pontos ficam presos à imagem: dividir ou aparar o clipe não estraga a curva.
  O arquivo final usa as mesmas contas da prévia (legendas/curva_vel.py).
- **Animação de entrada e saída (Vídeo 1, aba Clipe → Animação):** o clipe chega e vai embora com
  movimento — Surgir, Aproximar, Afastar, pela esquerda/direita, de cima/de baixo, Girar, Quicar, Cair e
  Balançar. Miniaturas que se mexem ao passar o mouse, duração ajustável e "▶ Ver" (toca só o trecho).
  Funciona junto com os keyframes (o bloco de pontos agora se chama "Keyframes"). Ao dividir, a entrada
  fica no primeiro pedaço e a saída no segundo.
- **Cortar no ritmo da música:** ao pôr uma música, o GG-TIC ouve o ritmo sozinho (BPM e cada batida;
  o "1" de cada compasso maior). As batidas aparecem como pontinhos na faixa Música e viram ímã: cortes,
  bordas e a agulha grudam nelas. No clipe de música (aba Clipe → Ritmo): "Dividir nas batidas" (cada
  batida, a cada 2 ou a cada compasso) corta o Vídeo 1 no ritmo, e "Próxima batida ▸" leva a agulha.
  Música de 4 minutos: menos de 1 segundo para analisar; fica guardado para a próxima vez.
- **Tocar ao contrário (aba Clipe → Sentido):** imagem e som de trás para frente, no Vídeo 1 e nas
  sobreposições de vídeo. O GG-TIC grava uma cópia invertida só do trecho do clipe (em pedaços, sem
  pesar na memória; ~1 s para 8 s de vídeo) e o clipe passa a usá-la — prévia, cortes e exportação
  funcionam normalmente. Barra de progresso e "cancelar"; "↻ Voltar ao normal" acha o mesmo trecho no
  original (mesmo depois de aparar). As cópias ficam na pasta do programa ("ao_contrario"), então um
  projeto salvo continua abrindo; elas não aparecem na lista da Mídia.
- **Efeitos de voz (aba Clipe, em clipes com som, músicas e narrações):** Robô, Grave, Aguda, Monstro,
  Eco, Salão, Rádio, Telefone, Megafone e Coral. Ao escolher, já toca 8 s com o efeito exatamente como
  vai sair no arquivo ("▶ Ouvir com o efeito" repete). A troca de tom não muda a duração, e eco/coral não
  empurram o som dos clipes seguintes. A prévia normal toca a voz sem o efeito.
- **Revisão das ferramentas novas (correções):**
  - Com curva de velocidade, a prévia tocando escorregava até 0,07 s da imagem certa (o relógio usava a
    velocidade média). Agora usa a conta exata da curva: ~0,01 s.
  - Capa e "prévia exata" de um clipe com keyframes ou animação de entrada mostravam a pose do começo do
    clipe (com entrada "pela esquerda", a capa saía preta). Agora mostram a pose daquele instante.
  - Shorts de um clipe com curva de velocidade pegavam o trecho errado da fonte; com keyframes, a
    animação começava do ponto 0 do clipe; a animação de entrada/saída aparecia no meio do Short.
  - "Ouvir limpo" e "Ouvir com o efeito" num clipe com curva tocavam o trecho errado.
  - Palavras (aba Falas) e marcadores num clipe com curva ficavam fora do lugar.
  - Ao reabrir um projeto, as batidas da música voltam sozinhas (antes era preciso pedir de novo).
- **Correção:** com giro animado (keyframes ou sobreposições), o arquivo final podia mostrar riscos e
  "fantasmas" nos cantos vazios da imagem. Agora o fundo girado fica limpo.
- O aviso de versão nova é conferido a cada abertura (antes, uma vez por dia: uma versão publicada
  no mesmo dia só aparecia no dia seguinte).

# Versão 2.4.0 — Keyframes, som mais limpo, 58 transições e atualização com um clique

- **Animação do clipe do Vídeo 1** (aba Clipe → Animação): posição, tamanho, giro, opacidade e volume
  que mudam com o tempo. Régua do clipe com os pontos ◆, botões ◀ ◆ ▶ ✕ e quatro curvas com desenho
  (linha reta, suave, acelerando, freando). Sem ◆, mexer num valor muda o clipe todo; depois do
  primeiro ◆, mexer em outro instante cria um ponto novo (como no CapCut).
- **Animar direto no palco:** com o clipe escolhido aparecem alças — arrastar o meio move (ímã no
  centro e nas bordas; Alt solta), os cantos mudam o tamanho, a bolinha de cima gira (Shift: 15 em 15°).
  Duplo clique volta ao normal. O **caminho** que a imagem percorre aparece tracejado, com os pontos.
- **Losangos da linha do tempo:** clique leva a agulha até o ponto; arrastar muda o instante dele.
- **Os pontos acompanham a edição:** dividir (S) reparte os pontos entre os dois pedaços sem mudar a
  animação; aparar o começo ou o fim e mudar a velocidade mantêm cada ponto no mesmo momento da imagem.
- Atalhos: **K** põe um ponto, **Alt+←/→** pula entre os pontos.
- As **sobreposições** também ganharam as quatro curvas.
- **Corrigido:** "Aparecer do preto", "Sumir no preto" e "Visível" do Vídeo 1 só apareciam na prévia;
  agora vão para o arquivo exportado.

## Som mais limpo
- **Limpar o som de tudo** (aba Som): redução de ruído, voz mais clara e tirar zumbido aplicados de uma
  vez em todos os clipes com fala (Vídeo 1, sobreposições com som e narrações). Mostra "misto" quando os
  clipes estão diferentes; "Ouvir limpo / Original" toca 8 s do clipe da agulha para comparar.
- **Tirar zumbido:** o "hum" grave de tomada, cabo ou lâmpada (60 Hz e harmônicas), também por clipe.
- **Narração não abaixa mais junto com a música:** a narração gravada no app vira 🎙 voz; a música
  abaixa debaixo dela e da fala do vídeo. Qualquer áudio da faixa Música pode ser marcado como
  "🎙 voz / narração" (locução, entrevista).

## Transições
- **58 transições** (todas as do FFmpeg): 16 novas — Dissolver rápido/lento, Canto ↗ e ↙, Vento nas quatro
  direções, Cobrir e Revelar nas quatro direções.
- **Seletor novo:** separado em Suaves, Deslizar, Cortinas, Formas e Fatias e vento; cada opção tem uma
  miniatura com o último quadro do clipe que sai e o primeiro do que entra. Passando o mouse, a miniatura
  anima. As miniaturas usam as mesmas contas do arquivo final (conferidas quadro a quadro com o FFmpeg).
- Num FFmpeg antigo que não tenha alguma delas, o arquivo sai com "Dissolver" no lugar (fica anotado no registro de diagnóstico).

## Atualizar com um clique
- O aviso de versão nova ganhou **Atualizar agora**: baixa o instalador aqui dentro (com barra de
  progresso e "cancelar"), confere a impressão digital SHA-256 publicada na versão e, no clique em
  **Instalar e reabrir**, fecha o GG-TIC, instala por cima e abre de novo sozinho (Windows).
  No Linux instala o .deb pelo sistema (pede a senha do computador).
- Só baixa do GitHub do projeto e do site da GGPD; se o arquivo não conferir, nada é instalado.
- A versão portátil (.zip) e quem roda pelo código-fonte continuam com "Baixar" pelo navegador.
- O versao.json agora traz também o SHA-256 do .deb.

# Versão 2.3.0 — Editar pelo texto, Shorts, capítulos e volume certo

## Correções da revisão antes de publicar
- **A biblioteca de estilos (Legendas) voltava vazia** desde a 2.1.1: a janela "Seus trabalhos" tinha uma
  função com o mesmo nome e passava por cima da dos estilos. Separadas (`desenharTrabalhos`).
- Com a lupa ligada e o mouse sobre o vídeo, Espaço agora para a gravação de narração (antes virava "mover a vista").
- Limpeza: imports sem uso no Python, variáveis sem uso no JS; os cursores antigos (pena.png, mao-*.png)
  saíram; o script que desenha os cursores foi para `ferramentas/` (não vai no instalador).

## Novas ferramentas
- **Cortar todas as pausas com um clique** (aba Falas → Limpeza rápida): escolha a partir de quanto é
  pausa (0,4 a 2 s) e quanto respiro deixar (0 a 0,5 s). Funciona **sem transcrever** (procura os
  silêncios no som) e, com as falas, usa o tempo exato das palavras e tira também “é”, “hã”, “hum”
  (e “tipo”, se marcar). Ctrl+Z desfaz tudo de uma vez.
- **Volume certo para cada plataforma** (Exportar → Volume): −14 LUFS (YouTube, Instagram, TikTok),
  −16 (podcast) ou −23 (TV). Vídeo baixo sobe, alto desce sem perder força, pico máximo −1,5 dB.
  Os presets YouTube, Shorts, Reels e TikTok já vêm com −14. (Conferido: um vídeo em −48 LUFS saiu em −14,0.)
- **Vários Shorts de um vídeo longo** (aba Falas → ▮ Shorts): acha de 3 a 5 trechos de 30 a 60 s
  que começam e terminam em frase inteira, com nota por fala corrida, começo forte (pergunta,
  exclamação) e picos de energia do som. Dá para ver cada um no palco, desmarcar e exportar todos
  de uma vez em 9:16, com legenda queimada (poucas palavras por vez), ritmo “Corte curto” e som em
  −14 LUFS. Os arquivos saem como “… - short 1.mp4”, “… - short 2.mp4”.
- **Capítulos do YouTube** (aba Falas → ☰ Capítulos): lista “00:00 Título” pronta para colar.
  Os marcadores com nome viram capítulos; o resto sai das maiores pausas, com o começo da frase como
  título. Segue as regras do YouTube (começa em 00:00, partes de 10 s ou mais) e avisa se faltar.

## Cursor novo: a pena da logo
- O cursor agora é **a pena da logo**: pluma dourada curvando para cima e bico de caneta-tinteiro com
  o furo de tinta verde. A ponta do bico é onde clica; sobre o que é clicável, aparece uma gota de tinta verde.
- **Família inteira no mesmo desenho dourado:** texto, aparar (↔), volume (↕), esticar (diagonais),
  mover, pegar/arrastar (mão) e conta-gotas. Nítidos em telas comuns e em 125%/150% (imagens 1x e 2x).
- Em **Desempenho → Cursor do mouse** dá para escolher: Pena da logo (padrão), Seta dourada ou Do sistema.
  O app lembra a escolha.

## Editor
- **Lupa da prévia:** a roda do mouse aproxima a VISTA onde o mouse está (até 800%), sem mudar o
  vídeo final; **Espaço + arrastar** (ou o botão do meio) move a vista, como no Photoshop. Espaço
  sozinho continua sendo play/pausa. O selo “⌕ 230% · voltar” volta a 100%. Ctrl + roda continua
  sendo o “Aproximar” do enquadramento.
- **Alças da moldura só depois de clicar no vídeo** (clicar fora ou Esc esconde).
- **Barra de ferramentas mais compacta** (botões de 30 px): sobra mais altura para o vídeo.
- **Régua da linha do tempo não treme mais:** numa certa altura da divisória a barra de rolagem
  aparecia e sumia sem parar; agora o espaço dela fica reservado.
- Miniaturas: vídeos curtos com um quadro-chave só não ficam mais sem tira.

## Menu
- **Cartões sempre no mesmo lugar**, com ou sem trabalhos.
- **“Seus trabalhos” virou um botão só**, com as últimas capas em leque e o último trabalho; abre a
  janela com todos. Na janela, cada projeto mostra a **capa** (a que você salvou na aba Capa ou, se
  não salvou, um quadro do vídeo), guardada a cada salvamento.
- **Artes dos cartões mais refinadas:** cantoneiras douradas, vinheta e faixa de cinema na tela das
  Legendas, **pena igual à da logo** (pluma dourada com bico de caneta-tinteiro e tinta verde) e a
  tesoura do Vídeo com lâminas e argolas como as da logo.

## Editar o vídeo pelo texto

- **Aba nova "Falas" no ateliê de Vídeo:** o GG-TIC escuta o vídeo (o mesmo Whisper das Legendas,
  no seu computador) e escreve tudo o que é dito, palavra por palavra, na ordem do vídeo final.
  - **Clique numa palavra** e a agulha vai até ela; tocando, a palavra dita fica acesa e o texto acompanha.
  - **Arraste para escolher** (ou Shift+clique) e aperte **Delete**: aquele pedaço sai do vídeo e o
    resto fecha o buraco. Os cortes caem no meio do silêncio entre as palavras, para não "comer" sílabas.
  - As palavras cortadas continuam no texto, **riscadas, no lugar de onde saíram**. Escolha e aperte
    **Enter** (ou "Restaurar") para devolver; devolvendo o buraco todo, os dois pedaços voltam a ser um clipe só.
  - **Tirar "é/hã"**: corta de uma vez as hesitações (marcadas em amarelo).
  - **Pausas**: os silêncios maiores que 0,8 s aparecem como ⏸ no texto; dá para cortar um por um
    ou encurtar todos (fica um respiro de 0,24 s).
  - O ✂ vermelho mostra onde o vídeo pula. Textos, sobreposições e músicas depois do corte andam junto.
  - Tudo desfaz com Ctrl+Z. A transcrição fica guardada: abrir de novo é instantâneo.
  - Novo módulo `legendas/falas.py`; na ponte, `edicao_falas` e `edicao_falas_cancelar`.

# Versão 2.2.1 — Narração sem janela no caminho, moldura livre do vídeo

- **Gravar narração:** a janela agora serve só para começar. Ao clicar na bolinha vermelha ela some;
  a contagem (3, 2, 1), o tempo gravado e um medidor pequeno ficam num selo no canto do palco,
  com o botão **■ Parar** (Espaço ou Esc também param). Nada cobre o vídeo nem a linha do tempo.
  Se desistir durante a contagem, a janela volta.
- **Narrar ouvindo o vídeo:** nova opção **"Ouvir o som do vídeo (use fone de ouvido)"**.
- **Vídeo sem picotes durante a gravação:** a janela borrada por cima do vídeo (pesada para a placa)
  saiu do caminho, e durante a gravação o vídeo não fica "corrigindo o passo" a toda hora (cada
  correção era um pulo que se ouvia como picote no som).
- **Moldura livre do Vídeo 1** (no lugar das cantoneiras de zoom): cantos esticam livre (Shift
  mantém a proporção), os lados esticam numa direção só, e com a imagem menor que o quadro dá para
  arrastar e posicionar em qualquer lugar. Encosta sozinha nas bordas e no centro (Alt solta). Fora
  da moldura fica preto, igual no arquivo exportado. Duplo clique volta ao quadro inteiro; Ctrl+Z desfaz.
- **Pílula de reprodução menor e meio transparente;** acende e sobe um pouco com o mouse em cima.
  O tempo fica escrito logo acima dela.
- **Ferramentas encostadas à esquerda:** as próximas funções vão ocupando o espaço para a direita.
- Saiu a dica "Puxe um canto para aumentar a imagem".

# Versão 2.2.0 — Todos os trabalhos, reprodução flutuante, medidores em coluna

- **Recentes no menu sem cortar:** a linha mostra só os que cabem inteiros e termina num botão
  **"Todos os trabalhos (N) →"**. Antes os itens passavam da beirada da janela e sumiam.
  O × de cada item agora aparece por cima, só ao passar o mouse, e cabem mais itens.
- **Biblioteca "Seus trabalhos"** (o botão acima, ou **Ctrl+O** no menu):
  - todos os recentes (agora até **100**, antes 10) e também os projetos `.ggtic` da pasta de
    projetos (`Documentos\GG-TIC\Projetos`) que não estão mais nos recentes;
  - **busca** pelo nome ou pela pasta (sem se importar com acentos), **filtros** Projetos ·
    Legendas · Vídeos e **ordem** por data ou por nome;
  - em cada item: **Abrir**, **mostrar na pasta** e **tirar da lista** (o arquivo continua no computador);
  - teclado: ↑ ↓ escolhe, Enter abre, Esc fecha; duplo clique também abre.
- No menu compacto (janelas mais baixas), a tesoura do cartão Vídeo não passa mais da borda.

## Reprodução, medidores e tamanho da imagem (4º lote de prints)

- **Pílula de reprodução flutuando embaixo do vídeo:** ▶ e o tempo saíram da barra de ferramentas
  (que ganhou espaço) e ficam numa pílula sobre o palco, com setas diferentes para cada passo:
  ‹ › um quadro · « » 5 s · ⋘ ⋙ 30 s. Segurando o botão, ele repete. O quadro do vídeo fica
  entre a dica (em cima) e a pílula (embaixo), sem nada por cima.
- **Medidores como no desenho:** coluna estreita fixa no canto com o **dB alto, do tamanho da coluna**,
  e as guias Histograma · Onda · Vetor em cima. O medidor escolhido abre num **cartão flutuante ao lado**,
  com cantoneiras e "cor da prévia ⓘ". Clicar de novo na mesma guia esconde o cartão (fica só o som).
- **Alças nos cantos do vídeo:** puxar um canto aumenta a imagem dentro do quadro; o formato final
  não muda. Funciona também no formato "Original" (e a exportação agora respeita esse aumento).
  Duplo clique num canto volta ao tamanho normal; Ctrl+Z desfaz.
- **Linhas de volume e transparência mais finas:** fio de 1 px que some nas pontas, um pontinho
  para pegar e o valor escrito em itálico ao lado.
- **Miniaturas muito mais rápidas em vídeos longos:** em vez de ler o arquivo inteiro, o programa
  pula direto para cada ponto (4 de cada vez). Lê cerca de 1 MB por miniatura em vez do vídeo todo:
  num vídeo de 15 min, ~40 MB em vez de ~800 MB. A onda do som agora é feita **ao mesmo tempo**
  que as miniaturas, e não depois delas.

## Correções

- **A tela "andava" para o lado** quando CPU/GPU/RAM chegavam a números altos: os números têm
  largura fixa (o painel não cresce) e a página nunca rola na horizontal.
- **Cabeça da agulha** da linha do tempo não fica mais escondida atrás da régua.
- **Brilho do botão Trocar** aparece inteiro (era cortado pela caixa do nome do arquivo).
- **Divisória entre o palco e a linha do tempo:** sem o ícone (as agulhas já mostram); continua
  arrastável, com um fio discreto.
- **"Algo deu errado. Veja o Registro." sem motivo em Legendas:** um aviso inofensivo do navegador
  ("ResizeObserver loop", ao redimensionar a janela) era tratado como erro. Agora vai só para o
  arquivo de registro, e o ajuste do quadro da prévia espera o próximo quadro (o aviso nem acontece).
  Quando é um erro de verdade, a mensagem mostra um pedaço do motivo.

## Legendas: dicas

- **Dicas perto do mouse:** em rótulos e áreas largas a dica nasce onde o mouse está, e não no meio
  do elemento (lá longe).
- **Todas as opções explicadas:** cada modelo (Tiny a Large), idioma, animação, karaokê, queimar no
  vídeo (placa de vídeo × processador), Vocabulário, Arquivos e o botão principal (que muda conforme a fase).
- **Vocabulário de exemplo:** na primeira vez a caixa já vem com *WhatsApp, YouTube, Instagram,
  TikTok, Wi-Fi* (palavras que ele costuma errar). Dá para apagar; depois vale o que você deixou.

## Linha do tempo: fade, transparência e volume direto no clipe

- **Fade in / fade out no próprio clipe:** nos cantos de cima de cada clipe há uma alça (triângulo).
  Arraste para dentro: o clipe **aparece do preto** (canto esquerdo) ou **some no preto** (direito);
  um triângulo escuro mostra a duração. No Vídeo 1 o som acompanha (afade). Duplo clique tira.
  Vale também para sobreposições e músicas. Até 5 s no Vídeo 1 (ou metade do clipe).
- **Linha de transparência no vídeo:** uma linha fina no clipe (aparece no hover); arraste para baixo
  e o vídeo vai ficando transparente sobre o preto, inclusive nas miniaturas. Nas sobreposições ela
  mexe na opacidade que já existia. Duplo clique volta a 100%.
- **Linha de volume no som:** no Áudio (som do Vídeo 1) e na Música, arraste a linha: 100% no meio,
  até 200% em cima, mudo embaixo; mostra % e dB e "gruda" em 100%. Duplo clique volta a 100%.
- Os mesmos três ajustes também estão na aba **Clipe** do Vídeo 1 ("Aparecer do preto", "Sumir no
  preto", "Visível"), para quem prefere números.
- **Arquivo final igual à prévia:** fade e transparência do Vídeo 1 entram na exportação (FFmpeg
  `fade` e `lutyuv`). Conferido medindo o brilho do vídeo exportado: sobe do preto, fica na metade
  com 50% e volta ao preto no fim.
- **A bolinha da transição** (◇ entre dois clipes) e a faixa da transição agora ficam **na borda de
  cima** do clipe: o meio fica livre para aparar.

## Acabamento

- **Dicas no estilo do programa em todo o GG-TIC** (menu e os dois ateliês): no lugar da caixinha
  branca do sistema, a mesma dica escura com borda dourada, que também mostra o atalho atual quando
  existe. Funciona com o mouse e com o Tab.
- **Divisa** entre o vídeo e a linha do tempo: agora é um fio fino com uma agulha de duas pontas no
  meio (antes parecia uma barra de rolagem).

## Medidores em coluna

- Os medidores viraram uma **coluna em pé, encostada à direita do vídeo**: no alto, as guias
  **Histograma · Onda · Vetor** escolhem o segundo medidor; o de **som (dB) fica sempre aberto**
  e o escolhido aparece logo abaixo, os dois ao mesmo tempo. O programa lembra a guia.
- O vídeo se afasta para a coluna não cobri-lo, e o botão de **tela cheia** fica ao lado da coluna.

## Ajustes de tela (pedidos com prints)

- **Divisa arrastável no ateliê de Vídeo** (entre a barra de ferramentas e a linha do tempo):
  arraste para cima para ver mais faixas, para baixo para o vídeo ficar maior. O tamanho é lembrado;
  duplo clique volta ao automático; com a divisa selecionada, ↑ ↓ também mexem. Com a linha do tempo
  mais baixa que as faixas, ela rola e a régua dos tempos fica parada no alto.
- **Cartões do menu menores** (de ~535 para ~370 px de altura numa tela comum): arte menor e sem
  altura mínima. Sobra espaço para os Recentes (cabem mais itens) e para o resto.
- **Ateliê de Legendas mais limpo:** as explicações em itálico ao lado dos títulos (Modelo pronto,
  Ritmo, Estilo da legenda, Karaokê, Animação) saíram da tela e viraram dica ao parar o mouse sobre
  o título. O mesmo no ateliê de Vídeo (Ritmo, Tons).
- **Topo do ateliê de Vídeo em telas menores** (ou Windows com escala de 125%/150%): o indicador do
  projeto não cobre mais o botão "Trocar vídeo". O nome do arquivo é o que encolhe (com "…"); abaixo
  de ~1560 px os botões ficam curtos ("Trocar", "Abrir", "⟲", com o nome completo na dica) e abaixo
  de ~1360 px o botão de atalhos sai (continua no "?").
- **Barra de ferramentas numa linha só** de 1280 a 1920 px (antes quebrava em duas em torno de 1536):
  o modo compacto começa em 1700 px; abaixo de 1320 px a régua do zoom some (ficam − + e "ver tudo").

# Versão 2.1.0 — Exportar no topo, arrastar arquivos, salvamento automático, marcadores, ritmo, kit visual e blindagem

- O bloco de exportar saiu do pé da lateral, onde apertava as abas (Mídia, Clipe, Formato…) e escondia
  as opções. Agora é um botão **Exportar ▾** no topo, ao lado de Salvar, que abre um cartão com o
  resumo, a pasta de destino, as opções (⚙) e o botão Exportar vídeo.
- Durante a exportação, o próprio botão mostra "Exportando 42%" com uma barrinha, então dá para
  acompanhar com o cartão fechado. Ao terminar, o cartão abre sozinho com "Vídeo pronto"
  (Mostrar na pasta · Legendar este vídeo). Se der erro, também abre.
- O cartão fecha com Esc, com o × ou clicando fora. O atalho de exportar abre o cartão e já exporta.
- Os recados curtos (por exemplo, "Cópia leve pronta…") aparecem um instante sobre o palco quando
  o cartão está fechado.
- O progresso da IA (tirar fundo, rostos, rastrear) continua no pé da lateral, mas só aparece
  enquanto está rodando.
- A janela de opções de exportação (⚙) abre ao lado do cartão e rola se a tela for baixa.
- O tutorial aponta para o botão novo.

## Barra de ferramentas da linha do tempo (ateliê de Vídeo)

- Ícones próprios em traço fino, no estilo do programa, no lugar dos caracteres soltos e emojis
  (✂ ⇤ ⇥ Ｔ ◌ ❄ ◆ 🎙 📊 ↶ ↷ ▤): tesoura, lixeira, duplicar, "cortar antes/depois da agulha"
  (a parte que sai aparece tracejada), texto, desfoque pixelado, congelar, marcador, microfone,
  medidores, desfazer/refazer, ímã, miniaturas e zoom.
- Organizada em grupos: **Cortar** (dividir, remover, duplicar) · **Aparar** (antes, depois) ·
  **Inserir** (texto, desfocar, congelar, marcador, narração) · **Histórico** (desfazer, refazer) e,
  à direita, a **vista** (medidores, ímã, miniaturas, zoom).
- As etiquetas de tecla (S, Del, Ctrl D, [ ], F, M) saíram dos botões, onde ocupavam espaço.
  Agora uma **dica rápida** mostra o nome e o atalho que está valendo; se você trocar um atalho
  em ⌨, a dica acompanha.
- O "encaixar" virou o botão **ímã** (dourado quando ligado; a tecla N continua valendo).
- O zoom ganhou **−**, **+** e **ver o vídeo inteiro**, além da régua (Ctrl + roda continua funcionando).
- Correções: sem vídeo na linha do tempo, Dividir, Aparar, Texto, Desfocar, Congelar, Marcador e
  Narração ficam apagados (antes pareciam ativos e não faziam nada). Desfazer/Refazer apagados ficam
  visíveis como ícones, em vez de quase sumirem.
- Telas a partir de 1180 px: a barra cabe numa linha só; abaixo de 1700 px ficam só os ícones.

## Medidores: o de som (dB) em primeiro lugar

- O painel abre só com o medidor de **som em dB** (barras E/D, número grande e o pico, com o aviso
  "alto demais!").
- Histograma, forma de onda e vetorscópio continuam lá, num seletor **Imagem: — · Histograma ·
  Onda · Vetor**, um de cada vez. O programa lembra a escolha.
- Com "—" escolhido, a imagem nem é lida: os medidores ficam mais leves enquanto o vídeo toca.

## Marcadores automáticos (ateliê de Vídeo · novo módulo `legendas/momentos.py`)

- Botão novo no grupo **Inserir** da barra (ícone de onda com brilho): o programa ouve o som do Vídeo 1
  e marca na linha do tempo:
  - **pausas longas** (0,8 s ou mais), em azul, com a faixa do silêncio desenhada: bons lugares para cortar;
  - **picos de energia** (a voz ou a música bem mais forte que o normal daquele vídeo: risada, ênfase,
    refrão), em rubi: bons candidatos a destaque.
- As teclas `,` e `.` pulam entre eles (como nos marcadores normais). Ctrl+Z desfaz.
  Clicar de novo no botão tira só os automáticos; os seus marcadores ficam.
- A análise é uma passada do FFmpeg (silencedetect + ebur128), dezenas de vezes mais rápida que o tempo
  real, e fica guardada enquanto o programa está aberto. Silêncio no começo e no fim não conta como pausa.

## Presets de ritmo (Legendas e Vídeo)

- **Ateliê de Legendas**, linha nova **Ritmo** abaixo dos Modelos prontos:
  - **⚡ Corte curto:** blocos de até 3 palavras (usando o tempo de cada palavra; quebra também na
    pontuação), letra Tecnológica, palavra em destaque (karaokê "preencher", amarelo), entrada com zoom,
    altura segura (30% em pé, 14% deitado). Escolhido antes de transcrever, divide quando a transcrição termina.
  - **◧ Tutorial:** letra Clássica, sem karaokê, entrada suave, embaixo; divide só as falas longas demais.
  - **❦ Ensaio:** letra Filosófica, frases inteiras, entrada com desfoque, ritmo calmo.
- **Ateliê de Vídeo**, aba **Formato**, bloco **Ritmo**:
  - **Corte curto:** 9:16 e um zoom lento alternado em cada clipe (aproxima / afasta, 1 → 1,12);
  - **Tutorial:** formato original, câmera parada;
  - **Ensaio:** formato original e uma aproximação bem lenta (1 → 1,06).
- Tudo com Ctrl+Z (um passo só). Mexer no estilo, karaokê ou animação à mão desmarca o ritmo.

## Kit visual exportável (`.ggkit` · novo módulo `legendas/kit.py`)

- **"Kit visual: salvar kit · usar um kit"** abaixo do Ritmo, nos dois ateliês.
- O kit guarda num arquivo pequeno (JSON) a identidade do canal: o estilo de legenda completo (letra,
  cores, contorno, sombra, caixa, MAIÚSCULAS, ênfase), karaokê, animação, cor do destaque, altura e ritmo;
  e, se houver um vídeo aberto no ateliê de Vídeo, o tom de cor (inclusive níveis, curva e HSL), o
  formato e o ritmo de câmera. A pasta sugerida é `Documentos\GG-TIC\Kits`.
- **Usar um kit** aplica tudo de uma vez. O estilo vira um estilo seu (sem criar repetido se você já
  tem um igual; se for igual a um dos 4 do programa, usa o do programa). Se o ateliê de Vídeo ainda não
  tem vídeo aberto, a cor e o ritmo ficam guardados e entram no próximo vídeo aberto.
- **Arrastar um `.ggkit`** para a janela também aplica o kit.
- As letras são sempre uma das 4 fontes do GG-TIC, então o kit não leva arquivos de fonte e pode ser
  mandado por WhatsApp ou e-mail. Tudo o que vem de um kit é conferido antes de usar (valores fora do
  lugar, cores inválidas e campos estranhos são descartados).

## Blindagem contra erros (novo módulo `legendas/blindagem.py`)

- **Gravação segura (atômica):** preferências, projetos `.ggtic`, rascunhos de legendas e estilos
  exportados são gravados primeiro num arquivo temporário, forçados ao disco e só então trocados pelo
  antigo. Se a luz cair no meio, fica o arquivo anterior inteiro, nunca um pela metade.
- **Preferências com cópia de segurança:** o `preferencias.json` (atalhos, recentes, salvamento
  automático, vocabulário…) ganha um `.bak`. Se estragar mesmo assim, o programa separa o estragado
  como `.corrompido-<data>` e volta para a cópia, em vez de perder tudo. Várias partes do programa
  gravam nele ao mesmo tempo; agora uma trava evita que uma atropele a outra.
- **Checagem antes de começar** (`conferir_tarefa`): antes de transcrever, finalizar, exportar ou
  processar o lote, o programa confere se o vídeo (e cada arquivo usado na edição) ainda existe e pode
  ser lido, se a pasta de saída aceita gravar (teste real, que pega pastas protegidas e do OneDrive),
  se há espaço e se o FFmpeg está lá. O aviso aparece em 1 segundo, não depois de 20 minutos.
  No lote, um vídeo que sumiu da pasta só pula aquele item.
- **Limpeza automática ao abrir:** na pasta temporária `gg-tic`, saem arquivos pela metade de tarefas
  interrompidas, trechos do "ouvir limpo" e prévias exatas com mais de 1 dia, e caches (cópias leves,
  miniaturas, ondas) com mais de 30 dias; se o cache passar de 6 GB, saem os mais antigos.
  **Narrações nunca são apagadas.** Roda em segundo plano, sem atrasar a abertura.
- **Caminho de recursos num lugar só:** `config.recurso(...)` acha interface, fontes das legendas,
  dicionários e documentos do mesmo jeito pelo Python e no .exe/instalador. O `--verificar` agora
  confere também os dicionários, esse caminho e a pasta temporária.
- O que já existia e continua: o Whisper roda num processo separado; Cancelar encerra o FFmpeg e
  apaga o arquivo pela metade.

## Topo do ateliê de Vídeo com nome de arquivo comprido

- Um nome de arquivo grande (ex.: `02_65_6502_0_alarm_2026…mp4`) alargava o topo e empurrava a tela
  inteira para fora da janela, cortando as abas da direita. Agora o nome encurta com "…" (o nome
  inteiro aparece ao parar o mouse) e o topo nunca passa da largura da janela.

## Salvamento automático do projeto (ateliê de Vídeo)

- O projeto agora é **salvo sozinho a cada 20 segundos, quando algo mudou**. Um projeto novo vai para
  a pasta padrão **Documentos\GG-TIC\Projetos**, com o nome do vídeo (sem passar por cima de outro
  projeto: `nome (2).ggtic`…). Um projeto que você já salvou em outro lugar continua sendo salvo lá.
- **Indicador ao lado de Salvar:** um ponto e o nome do projeto. Dourado piscando = há mudanças;
  girando = salvando; verde = salvo (aparece "salvo automaticamente" por 3 s). Ao passar o mouse
  aparece a hora e o caminho.
- Clicando no indicador abre um cartão: ligar/desligar, **pasta dos projetos novos** (alterar · voltar
  para a padrão · abrir a pasta) e onde este projeto está.
- O rascunho de recuperação continua existindo, separado.
- Salvar (Ctrl+S) depois de um salvamento automático grava no mesmo arquivo, sem perguntar.

## Arrastar arquivos para dentro do programa

- Agora dá para **arrastar vídeos, áudios, fotos e projetos** do Explorador direto para a janela,
  sem passar pela janela "Abrir arquivo". Ao arrastar, um aviso mostra para onde o arquivo vai.
- **No menu:** soltar na metade esquerda abre no ateliê de Legendas; na direita, no de Vídeo.
- **Ateliê de Legendas:** um vídeo ou áudio abre para legendar; vários de uma vez vão para a fila
  do lote (ou somam à fila, se o lote já estiver aberto).
- **Ateliê de Vídeo:** sem vídeo aberto, o primeiro vídeo vira o principal e os demais vão para a
  Mídia; com vídeo aberto, tudo vai para a Mídia. Um projeto `.ggtic` abre no lugar.
- Arquivos de tipo não suportado são ignorados, com aviso.
- Por dentro: o caminho completo vem do pywebview (evento `drop` do DOM, `pywebviewFullPath`),
  ligado em `Ponte._ligar_soltar`; funciona no Windows (WebView2) e no Linux (GTK).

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
