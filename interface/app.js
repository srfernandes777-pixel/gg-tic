/* =====================================================================
   COMPORTAMENTO da tela — GG-TIC

   - Pedidos ao Python:   await api.nomeDoMetodo(...)   (ver legendas/ponte.py)
   - Avisos do Python:    chegam em  app.receber(evento)

   FASES (a classe do <body> mostra qual):
     preparar      → escolher vídeo e opções
     transcrevendo → o Whisper escuta; as falas chegam e já podem ser editadas
     revisar       → transcrição pronta; ajuste com calma e clique em Finalizar
     finalizando   → salvando o .srt (e queimando a legenda, se escolhido)

   Fora do programa (abrindo o index.html no navegador) entra o "modo de
   ensaio": um Python de mentira que simula tudo, para você mexer no visual.

   Mapa deste arquivo:
     1. utilidades          6. prévia ao vivo e player
     2. ícones              7. linha do tempo
     3. fases               8. avisos, placa de vídeo, abertura
     4. grupos de escolha   9. eventos do Python e botões
     5. falas (edição)     10. atalhos, início, modo de ensaio, conexão
   ===================================================================== */

const NOMES_MODELO = {
  tiny: ["Tiny", "veloz"], base: ["Base", "rápido"], small: ["Small", "preciso"],
  medium: ["Medium", "lento"], "large-v3-turbo": ["Turbo", "grande"], "large-v3": ["Large", "o maior"],
};
const NOMES_IDIOMA = { pt: "Português", en: "Inglês", es: "Espanhol", auto: "Detectar" };
const NOMES_SAIDA = { srt: "Não", gpu: "Placa de vídeo", cpu: "Processador" };
const NOMES_KARAOKE = { desligado: "Desligado", atual: "Palavra atual", preencher: "Preencher" };
const NOMES_ANIMACAO = { nenhuma: "Nenhuma", suave: "Suave", subir: "Subir", zoom: "Zoom", desfoque: "Desfoque", digitando: "Digitando" };
const ARQUIVOS = [["srt", ".srt", "Legenda simples (YouTube, Premiere, CapCut)"],
                  ["ass", ".ass", "Legenda com estilo e karaokê (VLC, Aegisub, mpv)"],
                  ["txt", ".txt", "Transcrição limpa, para ler ou publicar"]];
const FRASE_AMOSTRA = "o que foi dito";
// Regras de leitura usadas por editores profissionais de legenda
const LEITURA_MAX_CPS = 17;      // caracteres por segundo: acima disso, pouca gente consegue ler a tempo
const LEITURA_MIN_DUR = 0.83;    // segundos: menos que isso, a legenda "pisca" na tela
const LEITURA_ALVO_CPS = 15;     // ao esticar, mira nesta velocidade confortável

const $ = (id) => document.getElementById(id);

const estado = {
  fase: "preparar",
  modelo: null, idioma: null, estilo: null, saida: null,
  posicao: 9, posicaoMexida: false,   // altura da legenda (% a partir de baixo)
  guias: false,
  karaoke: "desligado",               // desligado · atual · preencher
  corDestaque: null,                  // null = a cor do estilo
  arquivos: new Set(["srt"]),         // quais arquivos salvar ao finalizar
  destino: null,                      // pasta onde salvar (null = a mesma pasta do vídeo)
  deslocamento: 0,                    // quanto a "sincronia geral" já moveu todas as legendas (s)
  modoLote: false,                    // escolhendo/rodando vários vídeos de uma vez
  lote: [],                           // [{ nome, caminho, info, problema, estado, mensagem, valor, pasta }]
  video: null,                        // { nome, caminho, url, info:{largura, altura, duracao}, limite }
  estilos: {},                        // id → dados visuais (de legendas/estilos.py)
  falas: [],                          // [{ id, inicio, fim, texto, palavras, original, origInicio, origFim, estrutural, el }]
                                      // palavras: [[inicio, fim, "palavra"], ...] (o tempo de cada palavra, p/ o karaokê)
  proximoId: 1,
  desfazer: [], refazer: [],          // fotos das falas (e das escolhas de estilo) para Ctrl+Z / Ctrl+Y
};
let api = null;


/* ====================================================== 1. utilidades */
function tempoCurto(s) {
  s = Math.max(0, s || 0);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}
function tempoLongo(s) {                         // 01:05.320
  s = Math.max(0, s || 0);
  const ms = Math.round(s * 1000);
  const m = Math.floor(ms / 60000), seg = Math.floor((ms % 60000) / 1000), resto = ms % 1000;
  return `${String(m).padStart(2, "0")}:${String(seg).padStart(2, "0")}.${String(resto).padStart(3, "0")}`;
}
function lerTempo(txt) {                         // aceita 1:05.32  ·  65,3  ·  0:01:05.320
  const partes = String(txt).trim().replace(",", ".").split(":");
  if (partes.some((p) => p === "" || isNaN(Number(p)))) return NaN;
  return partes.reduce((total, p) => total * 60 + Number(p), 0);
}
const ICONE = (nome) => `<svg class="ic" aria-hidden="true"><use href="#ic-${nome}"/></svg>`;   // v2.5.1: ícones desenhados
const escapar = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fichas = (t) => t.split(/\s+/).filter(Boolean);

// Sem os tempos reais, espalha as palavras pelo tempo da fala (igual a texto.estimar_palavras no Python)
function estimarPalavras(txt, inicio, fim) {
  const ws = fichas(txt);
  const total = ws.reduce((s, w) => s + w.length + 1, 0);
  let t = inicio;
  return ws.map((w) => { const d = (fim - inicio) * (w.length + 1) / total; const p = [t, t + d, w]; t += d; return p; });
}
const copiarPalavras = (ps) => (ps || []).map((p) => [...p]);

function registrar(texto, erro = false) {
  const agora = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const li = document.createElement("li");
  if (erro) li.classList.add("erro");
  li.innerHTML = `<time>${agora}</time><span></span>`;
  li.querySelector("span").textContent = texto;
  $("registro").appendChild(li);
  $("registro").scrollTop = $("registro").scrollHeight;
}
function mostrarStatus(texto, erro = false) {
  $("status").textContent = texto;
  $("status").classList.toggle("erro", erro);
}
function progresso(valor) { $("barra").style.width = `${Math.round(valor * 100)}%`; }
const digitando = () => ["TEXTAREA", "INPUT"].includes(document.activeElement?.tagName) &&
                        document.activeElement.type !== "range";


/* =========================================================== 2. ícones */
// Pequenos desenhos em SVG (traço fino), para não depender de fontes com símbolos.
const ICONES = {
  play:    '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
  pausa:   '<path d="M7 5h3.2v14H7zM13.8 5H17v14h-3.2z" fill="currentColor" stroke="none"/>',
  inicio:  '<path d="M9 4H6v16h3M20 12h-9M14 9l-3 3 3 3"/>',
  fim:     '<path d="M15 4h3v16h-3M4 12h9M10 9l3 3-3 3"/>',
  tesoura: '<circle cx="6" cy="6" r="2.6"/><circle cx="6" cy="18" r="2.6"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>',
  juntar:  '<path d="M12 20V9M8 13l4-4 4 4M5 4h14"/>',
  apagar:  '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  enfase:  '<path d="m12 3 2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
  ouvir:   '<path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
};
const icone = (nome) =>
  `<svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONES[nome]}</svg>`;


/* ============================================================ 3. fases */
// arquivo só de áudio: não há imagem para queimar a legenda
const queimaImpossivel = (el) => estado.soAudio && el.closest?.("#grupo-saida") && el.dataset.valor !== "srt";
function mudarFase(fase) {
  estado.fase = fase;
  const editor = ["transcrevendo", "revisar", "finalizando"].includes(fase);
  // troca só as classes da fase (as outras, como modo-leve e so-audio, ficam)
  const b = document.body.classList;
  [...b].filter((c) => c.startsWith("fase-") || c === "modo-editor" || c === "modo-lote").forEach((c) => b.remove(c));
  b.add(`fase-${fase}`);
  if (editor) b.add("modo-editor");
  if (estado.modoLote && !editor) b.add("modo-lote");
  atualizarSaidaVisual();

  const ocupado = fase === "transcrevendo" || fase === "finalizando" || fase === "lote";
  document.querySelectorAll(".pilula, .cartao-estilo, #btn-video, #btn-lote, #btn-lote-mais, #btn-lote-sair, #btn-modelos, " +
                            "#btn-abrir-legenda, #btn-legenda-achada, #vocabulario textarea, #vocabulario button, #vocabulario select")
    .forEach((el) => (el.disabled = ocupado || el.dataset.indisponivel === "sim" || queimaImpossivel(el)));
  $("cor-destaque").disabled = fase === "finalizando";
  if (fase !== "revisar") $("btn-pasta").hidden = true;
  $("btn-cancelar").disabled = !ocupado;
  $("btn-cancelar").hidden = !ocupado;
  document.querySelectorAll(".passo").forEach((b) => (b.disabled = fase === "finalizando"));
  $("destino").hidden = !(estado.video || (estado.modoLote && estado.lote.length));
  if (fase === "transcrevendo") marcarEtapa("audio");
  if (fase === "revisar") { marcarEtapa("revisao"); api?.ortografia_preparar?.(idiomaDaRevisao()); }
  if (fase === "transcrevendo") api?.ortografia_preparar?.(idiomaDaRevisao());
  document.body.classList.toggle("legenda-aberta", !!estado.legendaAberta && editor);
  if (fase === "finalizando") marcarEtapa("final");
  $("btn-novo").disabled = ocupado;
  $("altura").disabled = fase === "finalizando";
  estado.falas.forEach((f) => (f.el.querySelector("textarea").disabled = fase === "finalizando"));

  atualizarBotaoPrincipal();
  atualizarResumo();
  if (estado.atelie === "legendas") posicionarRecursos("legendas");
  requestAnimationFrame(ajustarQuadro);   // o layout mudou: recalcula o tamanho do vídeo
}

// Etapas na barra de resumo: anteriores ✓, a atual pulsando, as próximas apagadas
const ORDEM_ETAPAS = ["audio", "modelo", "escuta", "revisao", "final"];
function marcarEtapa(atual, problema = false) {
  const idx = atual === "concluido" ? ORDEM_ETAPAS.length : ORDEM_ETAPAS.indexOf(atual);
  document.querySelectorAll("#etapas li").forEach((li, i) => {
    li.className = i < idx ? "feita" : i === idx ? (problema ? "problema" : "atual") : "";
  });
  estado.etapa = atual;
}
// Durante a transcrição, a etapa sai do texto de progresso que o Python manda
function etapaPeloStatus(status) {
  if (estado.fase !== "transcrevendo") return;
  if (/^Extraindo/.test(status)) marcarEtapa("audio");
  else if (/^(Carregando|Baixando)/.test(status)) marcarEtapa("modelo");
  else if (/^Transcrevendo/.test(status)) marcarEtapa("escuta");
}

// "Salvar em": a pasta do vídeo, ou outra que você escolher
function pastaDoVideo() {
  if (estado.modoLote) return "a pasta de cada vídeo";
  const c = estado.video?.caminho || "";
  const i = Math.max(c.lastIndexOf("\\"), c.lastIndexOf("/"));
  return i > 0 ? c.slice(0, i) : c;
}
function atualizarDestino() {
  const propria = !estado.destino;
  $("destino-pasta").textContent = propria ? pastaDoVideo() : estado.destino;
  $("destino-pasta").title = propria ? "A mesma pasta do vídeo original" : estado.destino;
  $("btn-destino-video").hidden = propria;
  $("destino").hidden = !(estado.video || (estado.modoLote && estado.lote.length));
}
$("btn-destino").addEventListener("click", async () => {
  const pasta = await api?.escolher_destino?.();
  if (pasta) { estado.destino = pasta; atualizarDestino(); registrar(`Os arquivos serão salvos em: ${pasta}`); }
});
$("btn-destino-video").addEventListener("click", () => { estado.destino = null; atualizarDestino(); });

function atualizarBotaoPrincipal() {
  const b = $("btn-principal");
  const queimar = estado.saida !== "srt";
  const itens = ARQUIVOS.filter(([id]) => estado.arquivos.has(id)).map(([, nome]) => nome);
  if (queimar) itens.push("vídeo");
  const nada = !itens.length;
  if (estado.modoLote && (estado.fase === "preparar" || estado.fase === "lote")) {
    const n = estado.lote.filter((v) => !v.problema).length;   // os com problema são pulados
    b.textContent = estado.fase === "lote" ? "Processando o lote…" : `Processar ${plural(n, "vídeo", "vídeos")}`;
    b.dataset.dica = "Transcreve e salva todos os vídeos da lista, um depois do outro, com as mesmas escolhas.";
    b.disabled = estado.fase === "lote" || !n || (!estado.arquivos.size && estado.saida === "srt");
    return;
  }
  const textos = {
    preparar: "Transcrever",
    transcrevendo: "Escutando…",
    revisar: nada ? "Escolha o que salvar" : `Finalizar · ${itens.join(" + ")}`,
    finalizando: queimar ? "Queimando…" : "Salvando…",
  };
  b.textContent = textos[estado.fase];
  b.dataset.dica = {
    preparar: "Começa: ele escuta o vídeo e escreve as falas. Depois você revisa.",
    transcrevendo: "Escutando o vídeo… dá para acompanhar na barra.",
    revisar: "Salva os arquivos marcados (e queima no vídeo, se escolheu).",
    finalizando: "Gravando… pode demorar em vídeos longos.",
  }[estado.fase] || "";
  b.disabled = estado.fase === "transcrevendo" || estado.fase === "finalizando" ||
               (estado.fase === "revisar" && nada);
}

function atualizarResumo() {
  if (!estado.video) return;
  const [modelo] = NOMES_MODELO[estado.modelo] || [estado.modelo];
  const { largura, altura } = estado.video.info || {};
  const formato = largura && altura
    ? ` · ${largura}×${altura} ${altura > largura ? "· em pé" : largura === altura ? "· quadrado" : ""}` : "";
  const origem = estado.legendaAberta
    ? "legenda aberta (sem transcrever)" : `${modelo} · ${NOMES_IDIOMA[estado.idioma] || estado.idioma}`;
  $("resumo-texto").innerHTML = `<b></b> · ${origem}${formato}`;
  $("resumo-texto").querySelector("b").textContent = estado.video.nome;
  $("resumo-texto").title = estado.video.caminho || estado.video.nome;
}

function atualizarSaidaVisual() {
  document.body.classList.toggle("so-srt", estado.saida === "srt");
}


/* ================================================ 4. grupos de escolha */
// a explicação de cada opção (aparece ao parar o mouse em cima)
const DICAS_OPCAO = {
  "grupo-modelo": {
    tiny: "O mais leve: rápido até em computador simples, mas erra mais.",
    base: "Rápido e bom para fala clara. Ótimo para testar.",
    small: "Equilíbrio entre rapidez e acerto. O recomendado para a maioria.",
    medium: "Acerta mais nomes e falas difíceis, mas demora bem mais.",
    "large-v3-turbo": "Quase tão preciso quanto o maior e bem mais rápido. Pede placa de vídeo ou paciência.",
    "large-v3": "O mais preciso de todos e o mais lento. Para o resultado final de vídeos importantes.",
  },
  "grupo-idioma": {
    pt: "O vídeo é falado em português.", en: "O vídeo é falado em inglês.", es: "O vídeo é falado em espanhol.",
    auto: "Ele escuta o começo do vídeo e descobre o idioma sozinho. Escolher o idioma certo costuma acertar mais.",
  },
  "grupo-saida": {
    srt: "Só os arquivos de legenda; o vídeo não é alterado.",
    gpu: "Grava a legenda dentro de um novo vídeo usando a placa de vídeo (bem mais rápido).",
    cpu: "Grava a legenda dentro de um novo vídeo usando o processador (funciona em qualquer computador, mais lento).",
  },
  "grupo-karaoke": {
    desligado: "A frase aparece inteira, sem destaque.",
    atual: "Destaca a palavra que está sendo dita (precisa do .ass ou do vídeo queimado).",
    preencher: "A cor vai preenchendo as palavras conforme são ditas, como no karaokê.",
  },
  "grupo-animacao": {
    nenhuma: "A legenda só aparece e some, sem movimento.",
    suave: "Aparece e some esmaecendo.", subir: "Entra subindo um pouco.", zoom: "Entra crescendo de leve.",
    desfoque: "Entra saindo de um desfoque.", digitando: "As letras aparecem uma a uma, como se fossem digitadas.",
  },
};

function montarGrupo(containerId, valores, classe, conteudo, chave, padrao) {
  const container = $(containerId);
  container.innerHTML = "";
  valores.forEach((valor, i) => {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = classe;
    botao.dataset.valor = valor;
    botao.setAttribute("role", "radio");
    botao.innerHTML = conteudo(valor, i);
    const dica = DICAS_OPCAO[containerId]?.[valor];
    if (dica) botao.title = dica;
    botao.addEventListener("click", () => selecionar(containerId, botao, chave, valor));
    container.appendChild(botao);
    if (valor === padrao) selecionar(containerId, botao, chave, valor);
  });
}

function selecionar(containerId, botao, chave, valor) {
  if (["estilo", "karaoke", "animacao"].includes(chave) && estado[chave] !== valor && estado.falas?.length && estado[chave] != null)
    guardarParaDesfazer({ estilo: "estilo", karaoke: "karaokê", animacao: "animação" }[chave]);
  $(containerId).querySelectorAll("button").forEach((b) => {
    b.classList.remove("ativa");
    b.setAttribute("aria-checked", "false");
  });
  botao.classList.add("ativa");
  botao.setAttribute("aria-checked", "true");
  estado[chave] = valor;
  if (["estilo", "karaoke", "animacao"].includes(chave) && !restaurandoFoto && estado.plataforma) { estado.plataforma = null; marcarPlataforma?.(); }
  if (["estilo", "karaoke", "animacao"].includes(chave) && !restaurandoFoto && estado.ritmo) { estado.ritmo = null; marcarRitmo?.(); }
  if (chave === "saida") atualizarSaidaVisual();
  if (chave === "estilo") {
    // a altura acompanha o estilo, a não ser que você já tenha mexido nela
    if (!estado.posicaoMexida && estado.estilos[valor]) definirPosicao(estado.estilos[valor].posicao);
    aplicarEstiloTexto($("legenda-texto"), estado.estilos[valor]);
    atualizarCorDestaque();
    const be = $("btn-estilo-editar");
    if (be) be.innerHTML = `${ICONE("lapis")} ${estado.estilos[valor]?.proprio ? "editar" : "personalizar"}`;
  }
  if (chave === "animacao") { $("legenda-texto").dataset.fala = ""; $("legenda-texto").dataset.chave = ""; atualizarLegendaViva?.(); }
  if (chave === "karaoke") {
    $("seletor-cor").classList.toggle("apagado", valor === "desligado");
    $("legenda-texto").dataset.chave = "";
    atualizarLegendaViva();
  }
  atualizarBotaoPrincipal();
}

// Coloca os números do estilo como variáveis CSS (ver ".texto-legenda" no estilo.css)
function atualizarCorDestaque() {
  const cor = estado.corDestaque || estado.estilos[estado.estilo]?.cor_destaque || "#F2B84B";
  $("cor-destaque").value = cor;
  $("seletor-cor").style.setProperty("--cor", cor);
  $("legenda-texto").style.setProperty("--cor-destaque", cor);
}
$("cor-destaque").addEventListener("input", (e) => { if (estado.falas.length) guardarGesto("cor", "cor do destaque"); estado.corDestaque = e.target.value; atualizarCorDestaque(); });

// Pílulas que ligam/desligam (várias ao mesmo tempo): os arquivos a salvar
function montarArquivos() {
  const caixa = $("grupo-arquivos");
  caixa.innerHTML = "";
  for (const [id, nome, dica] of ARQUIVOS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pilula";
    b.dataset.valor = id;
    b.title = dica;
    const desenhar = () => {
      const ligado = estado.arquivos.has(id);
      b.setAttribute("aria-pressed", String(ligado));
      b.innerHTML = `<span class="marca-check">${ligado ? ICONE("certo") : ""}</span>${nome}`;
    };
    b.addEventListener("click", () => {
      estado.arquivos.has(id) ? estado.arquivos.delete(id) : estado.arquivos.add(id);
      desenhar();
      atualizarBotaoPrincipal();
    });
    desenhar();
    caixa.appendChild(b);
  }
}

function aplicarEstiloTexto(el, e, freio = null) {
  if (!el || !e) return;
  const v = {
    "--fonte": `"${e.fonte}"`, "--peso": e.peso, "--italico": e.italico ? "italic" : "normal",
    "--tam": e.tamanho, "--cor": e.cor, "--contorno": e.contorno, "--cor-contorno": e.cor_contorno,
    "--sombra": e.sombra, "--cor-sombra": e.cor_sombra, "--espacamento": e.espacamento,
    "--em": e.em, "--altura-linha": e.altura_linha,
    "--cor-enfase": e.cor_enfase || e.cor_destaque, "--cor-caixa": e.cor_caixa || "transparent",
    "--pad-caixa": Math.max(6, e.tamanho * 0.16),
  };
  if (freio !== null) v["--freio"] = freio;
  for (const [k, val] of Object.entries(v)) el.style.setProperty(k, val);
  el.classList.toggle("maiusculas", !!e.maiusculas);
  el.classList.toggle("caixa", !!e.caixa);
}


/* ================================================== 5. falas (edição) */
function novaFala(inicio, fim, texto, original = texto, palavras = null) {
  return { id: estado.proximoId++, inicio, fim, texto, original,
           palavras: palavras && palavras.length ? copiarPalavras(palavras) : estimarPalavras(texto, inicio, fim),
           origInicio: inicio, origFim: fim, estrutural: false, el: null };
}

// Mudou o início ou o fim: as palavras acompanham, na mesma proporção
function mudarTempo(fala, campo, valor) {
  const ai = fala.inicio, af = fala.fim;
  fala[campo] = Math.max(0, Math.round(valor * 1000) / 1000);
  if (af > ai && fala.fim > fala.inicio) {
    const escala = (fala.fim - fala.inicio) / (af - ai);
    fala.palavras = fala.palavras.map(([a, b, w]) => [fala.inicio + (a - ai) * escala, fala.inicio + (b - ai) * escala, w]);
  }
  atualizarTempos(fala);
}

function criarElemento(fala) {
  const li = document.createElement("li");
  li.className = "fala";
  li.innerHTML = `
    <div class="tempos">
      <input class="t-ini" tabindex="-1" spellcheck="false" title="Início (↑↓ ajusta 0,1 s · Shift = 1 s)">
      <input class="t-fim" tabindex="-1" spellcheck="false" title="Fim (↑↓ ajusta 0,1 s · Shift = 1 s)">
    </div>
    <textarea rows="1" spellcheck="true"></textarea>
    <button class="alerta" tabindex="-1" data-acao="auto" title="Divide em legendas menores, nos melhores pontos">
      Não cabe em 2 linhas · <u>dividir automaticamente</u></button>
    <button class="leitura" tabindex="-1" title="Estica o tempo na tela usando o espaço livre ao redor"></button>
    <div class="ferramentas">
      <button tabindex="-1" data-acao="tocar" title="Ouvir este trecho">${icone("ouvir")}<span>ouvir</span></button>
      <button tabindex="-1" data-acao="inicio" title="Início = ponto atual do vídeo">${icone("inicio")}<span>início aqui</span></button>
      <button tabindex="-1" data-acao="fim" title="Fim = ponto atual do vídeo">${icone("fim")}<span>fim aqui</span></button>
      <button tabindex="-1" data-acao="dividir" title="Dividir no cursor (Ctrl+Enter)">${icone("tesoura")}<span>dividir</span></button>
      <button tabindex="-1" data-acao="juntar" title="Juntar com a anterior (Alt+↑)">${icone("juntar")}<span>juntar</span></button>
      <button tabindex="-1" data-acao="enfase" title="Destacar a palavra (ou o trecho escolhido) com a cor de ênfase (Ctrl+B)">${icone("enfase")}<span>destacar</span></button>
      <button tabindex="-1" data-acao="apagar" title="Apagar esta fala">${icone("apagar")}<span>apagar</span></button>
    </div>`;
  fala.el = li;
  const area = li.querySelector("textarea");
  area.value = fala.texto;

  area.addEventListener("input", () => {
    guardarGesto(fala, "texto da fala");
    fala.texto = area.value;
    ajustarAltura(area);
    marcar(fala);
    atualizarLegendaViva();
  });
  area.addEventListener("focus", () => {
    area.dataset.antes = area.value;
    // com o vídeo parado, pula para esta fala: a prévia mostra exatamente o que você edita
    const v = $("video");
    if (v.paused && v.src && (v.currentTime < fala.inicio || v.currentTime >= fala.fim)) {
      v.currentTime = fala.inicio + 0.001;
    }
    atualizarLegendaViva();
  });
  area.addEventListener("blur", () => { reorganizarLinhas(fala); conferirOrtografiaDepois([fala]); });
  area.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {                       // desfaz a correção desta fala
      area.value = fala.original;
      area.dispatchEvent(new Event("input"));
    } else if (e.key === "Enter" && e.ctrlKey) {     // dividir no cursor
      e.preventDefault();
      dividir(fala, area.selectionStart);
    } else if (e.key.toLowerCase() === "b" && e.ctrlKey) {   // destacar
      e.preventDefault();
      alternarEnfase(fala);
    } else if (e.key === "ArrowUp" && e.altKey) {    // juntar com a anterior
      e.preventDefault();
      juntar(fala);
    }
  });

  for (const [classe, campo] of [["t-ini", "inicio"], ["t-fim", "fim"]]) {
    const inp = li.querySelector(`.${classe}`);
    inp.value = tempoLongo(fala[campo]);
    const aplicar = () => {
      const t = lerTempo(inp.value);
      if (isNaN(t)) { inp.classList.add("invalido"); return; }
      if (Math.abs(t - fala[campo]) < 0.0005) { atualizarTempos(fala); return; }
      guardarParaDesfazer("tempo da fala");
      mudarTempo(fala, campo, t);
    };
    inp.addEventListener("change", aplicar);
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { aplicar(); inp.blur(); }
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const passo = (e.shiftKey ? 1 : 0.1) * (e.key === "ArrowUp" ? 1 : -1);
        guardarGesto(`tempo:${estado.falas.indexOf(fala)}:${campo}`, "tempo da fala");
        mudarTempo(fala, campo, fala[campo] + passo);
        $("video").currentTime = fala[campo];
      }
    });
  }

  // clicar numa ferramenta não tira o cursor do texto (assim "dividir" sabe onde cortar)
  li.querySelector(".ferramentas").addEventListener("mousedown", (e) => e.preventDefault());
  li.querySelector(".alerta").addEventListener("click", () => autoDividir(fala));
  li.querySelector(".leitura").addEventListener("mousedown", (e) => e.preventDefault());
  li.querySelector(".leitura").addEventListener("click", () => esticar(fala));
  li.querySelector(".ferramentas").addEventListener("click", (e) => {
    const botao = e.target.closest("button");
    if (!botao) return;
    const v = $("video");
    switch (botao.dataset.acao) {
      case "tocar": tocarTrecho(fala); break;
      case "inicio": mudarTempo(fala, "inicio", v.currentTime); break;
      case "fim": mudarTempo(fala, "fim", v.currentTime); break;
      case "dividir": dividir(fala, area.selectionStart ?? Math.floor(area.value.length / 2)); break;
      case "juntar": juntar(fala); break;
      case "enfase": alternarEnfase(fala); break;
      case "apagar": apagar(fala); break;
    }
  });

  marcar(fala, false);
  return li;
}

function ajustarAltura(area) {
  area.style.height = "auto";
  area.style.height = `${area.scrollHeight}px`;
}

function marcar(fala, recontar = true) {
  const li = fala.el;
  const editada = fala.estrutural || fala.texto !== fala.original ||
                  Math.abs(fala.inicio - fala.origInicio) > 0.0005 || Math.abs(fala.fim - fala.origFim) > 0.0005;
  li.classList.toggle("editada", editada);
  li.classList.toggle("vazia", fala.texto.trim() === "");
  const limite = estado.video?.limite || 42;
  const linhas = fala.texto.split("\n").filter((l) => l.trim());
  li.classList.toggle("longa", linhas.length > 2 || linhas.some((l) => l.length > limite));
  // legibilidade: rápida demais para ler, ou passa rápido demais na tela
  const dur = fala.fim - fala.inicio;
  const chars = fala.texto.replace(/\s*\n\s*/g, " ").trim().length;
  const cps = dur > 0 ? chars / dur : Infinity;
  const rapida = chars > 0 && dur > 0 && (cps > LEITURA_MAX_CPS || dur < LEITURA_MIN_DUR);
  li.classList.toggle("rapida", rapida);
  if (rapida) {
    li.querySelector(".leitura").innerHTML = dur < LEITURA_MIN_DUR
      ? `Passa rápido demais na tela (${dur.toFixed(1).replace(".", ",")} s) · <u>esticar</u>`
      : `Rápida demais para ler (${Math.round(cps)} car/s) · <u>esticar</u>`;
  }
  const invalido = fala.fim <= fala.inicio;
  li.querySelectorAll(".tempos input").forEach((i) => i.classList.toggle("invalido", invalido));
  if (recontar) { contarFalas(); desenharSegmentos(); }
}

function atualizarTempos(fala) {
  fala.el.querySelector(".t-ini").value = tempoLongo(fala.inicio);
  fala.el.querySelector(".t-fim").value = tempoLongo(fala.fim);
  marcar(fala);
  atualizarLegendaViva();
}

/* ===================================================== corretor ortográfico */
// Palavras que não estão no dicionário aparecem embaixo da fala, com sugestões.
// Nomes (Maiúscula no meio da frase) e o seu Vocabulário nunca são marcados.
const ortografia = { achados: new Map(), ignoradas: new Set(), pendentes: null, relogio: null };
function idiomaDaRevisao() {
  const i = estado.idioma === "auto" || !estado.idioma ? (estado.idiomaDetectado || "pt") : estado.idioma;
  return String(i).slice(0, 2);
}
function conferirOrtografiaDepois(falas = null) {
  if (falas === null) ortografia.pendentes = "todas";
  else if (ortografia.pendentes !== "todas") {
    ortografia.pendentes = ortografia.pendentes || new Set();
    falas.forEach((f) => ortografia.pendentes.add(f));
  }
  clearTimeout(ortografia.relogio);
  ortografia.relogio = setTimeout(() => {
    const p = ortografia.pendentes; ortografia.pendentes = null;
    conferirOrtografia(p === "todas" ? [...estado.falas] : [...p].filter((f) => estado.falas.includes(f)));
  }, 350);
}
async function conferirOrtografia(lista) {
  if (!api?.ortografia_conferir || !lista.length) return;
  const r = await api.ortografia_conferir(lista.map((f) => f.texto), idiomaDaRevisao(), $("vocab-texto").value);
  if (!Array.isArray(r)) return;
  lista.forEach((f, i) => { ortografia.achados.set(f.id, r[i] || []); desenharOrtografia(f); });
  contarOrtografia();
}
const suspeitas = (f) => (ortografia.achados.get(f.id) || []).filter((a) => !ortografia.ignoradas.has(a.palavra.toLowerCase()));
function desenharOrtografia(f) {
  if (!f.el) return;
  let box = f.el.querySelector(".ortografia");
  const lista = suspeitas(f);
  if (!lista.length) { box?.remove(); f.el.classList.remove("com-ortografia"); return; }
  if (!box) {
    box = document.createElement("div");
    box.className = "ortografia";
    box.addEventListener("mousedown", (e) => e.preventDefault());      // não tira o cursor do texto
    f.el.querySelector("textarea").after(box);
  }
  f.el.classList.add("com-ortografia");
  box.innerHTML = "";
  const vistas = new Set();
  lista.forEach((a) => {
    if (vistas.has(a.palavra.toLowerCase())) return;
    vistas.add(a.palavra.toLowerCase());
    const item = document.createElement("span");
    item.className = "orto-item";
    const s = document.createElement("s"); s.textContent = a.palavra; s.title = "Não está no dicionário";
    item.append(s);
    if (a.sugestoes.length) item.append(" → ");
    a.sugestoes.forEach((sug) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "orto-sug"; b.tabIndex = -1; b.textContent = sug;
      b.title = `Trocar “${a.palavra}” por “${sug}”`;
      b.addEventListener("click", () => corrigirPalavra(f, a, sug));
      item.append(b);
    });
    const ign = document.createElement("button");
    ign.type = "button"; ign.className = "orto-acao"; ign.tabIndex = -1; ign.textContent = "ignorar";
    ign.title = "Ignorar esta palavra nesta revisão";
    ign.addEventListener("click", () => ignorarPalavra(a.palavra));
    const add = document.createElement("button");
    add.type = "button"; add.className = "orto-acao"; add.tabIndex = -1; add.textContent = "+ dicionário";
    add.title = "Guardar no seu dicionário pessoal (nunca mais será marcada)";
    add.addEventListener("click", async () => { await api?.ortografia_adicionar?.(a.palavra); ignorarPalavra(a.palavra, true); });
    item.append(ign, add);
    box.append(item);
  });
}
function ignorarPalavra(p, guardada = false) {
  ortografia.ignoradas.add(p.toLowerCase());
  estado.falas.forEach(desenharOrtografia);
  contarOrtografia();
  mostrarStatus(guardada ? `“${p}” entrou no seu dicionário.` : `“${p}” ignorada nesta revisão.`);
}
function corrigirPalavra(f, a, sug) {
  const t = f.texto;
  // a palavra pode ter mudado de lugar (você digitou antes dela): procura perto de onde estava
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${a.palavra.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "gu");
  let melhor = null;
  for (const m of t.matchAll(re)) if (!melhor || Math.abs(m.index - a.inicio) < Math.abs(melhor - a.inicio)) melhor = m.index;
  if (melhor === null) return conferirOrtografia([f]);
  guardarParaDesfazer("correção ortográfica");
  f.texto = t.slice(0, melhor) + sug + t.slice(melhor + a.palavra.length);
  const area = f.el.querySelector("textarea");
  area.value = f.texto;
  ajustarAltura(area);
  marcar(f);
  ajustarFala(f);
  atualizarLegendaViva();
  conferirOrtografia([f]);
  mostrarStatus(`“${a.palavra}” → “${sug}”. Ctrl+Z desfaz.`);
}
function contarOrtografia() {
  const n = estado.falas.reduce((t, f) => t + suspeitas(f).length, 0);
  const b = $("btn-ortografia");
  b.hidden = !n || estado.fase === "finalizando";
  b.innerHTML = `${ICONE("lapis")} ${plural(n, "palavra para conferir", "palavras para conferir")}`;
}
$("btn-ortografia").addEventListener("click", () => {
  const atual = estado.falas.findIndex((f) => f.el?.contains(document.activeElement));
  const ordem = [...estado.falas.slice(atual + 1), ...estado.falas.slice(0, atual + 1)];
  const f = ordem.find((x) => suspeitas(x).length);
  if (!f) return;
  f.el.scrollIntoView({ block: "center", behavior: "smooth" });
  const area = f.el.querySelector("textarea");
  area.focus();
  const a = suspeitas(f)[0];
  area.setSelectionRange(a.inicio, a.fim);
});

// Quando você termina de editar, o Python reorganiza as linhas (mesma regra do vídeo final)
// e realinha o tempo de cada palavra ao texto novo (as que não mudaram mantêm o tempo exato)
async function reorganizarLinhas(fala) {
  const area = fala.el.querySelector("textarea");
  if (area.dataset.antes === area.value) return;
  await ajustarFala(fala);
}

async function ajustarFala(fala) {
  if (!api?.ajustar) return;
  const r = await api.ajustar(fala.texto, fala.palavras, fala.inicio, fala.fim);
  if (!r) return;
  fala.palavras = r.palavras;
  const area = fala.el?.querySelector("textarea");
  if (area && r.texto !== fala.texto && document.activeElement !== area) {
    area.value = fala.texto = r.texto;
    ajustarAltura(area);
  }
  if (fala.el) marcar(fala);
  atualizarLegendaViva();
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function contarFalas() {
  const total = estado.falas.length;
  const editadas = estado.falas.filter((f) => f.el?.classList.contains("editada")).length;
  const rapidas = estado.falas.filter((f) => f.el?.classList.contains("rapida") && !f.el.classList.contains("longa")).length;
  $("contagem").textContent = total
    ? `${plural(total, "fala", "falas")}${editadas ? ` · ${plural(editadas, "editada", "editadas")}` : ""}` +
      `${rapidas ? ` · ${plural(rapidas, "rápida", "rápidas")}` : ""}` : "";
  $("revisao-vazia").hidden = total > 0;
  const longas = estado.falas.filter((f) => f.el?.classList.contains("longa")).length;
  $("btn-dividir-longas").hidden = !longas || estado.fase === "finalizando";
  $("btn-dividir-longas").textContent = `Dividir ${plural(longas, "fala longa", "falas longas")}`;
}

function adicionarFala(inicio, fim, texto, palavras = null) {
  const painel = $("painel-revisao");
  const noFim = painel.scrollHeight - painel.scrollTop - painel.clientHeight < 60;
  const fala = novaFala(inicio, fim, texto, texto, palavras);
  estado.falas.push(fala);
  $("falas").appendChild(criarElemento(fala));
  ajustarAltura(fala.el.querySelector("textarea"));
  conferirOrtografiaDepois([fala]);
  contarFalas();
  desenharSegmentos();
  if (noFim && !digitando()) painel.scrollTop = painel.scrollHeight;
}

// Redesenha a lista inteira (depois de dividir, juntar, apagar ou desfazer)
function renderizarFalas(focarId = null, cursor = 0) {
  estado.falas.sort((a, b) => a.inicio - b.inicio);
  const lista = $("falas");
  lista.innerHTML = "";
  for (const f of estado.falas) {
    lista.appendChild(criarElemento(f));
    if (estado.fase === "finalizando") f.el.querySelector("textarea").disabled = true;
  }
  estado.falas.forEach((f) => { desenharOrtografia(f); ajustarAltura(f.el.querySelector("textarea")); });
  conferirOrtografiaDepois();
  contarFalas();
  desenharSegmentos();
  if (focarId !== null) {
    const f = estado.falas.find((x) => x.id === focarId);
    if (f) {
      const area = f.el.querySelector("textarea");
      area.focus();
      area.setSelectionRange(cursor, cursor);
      f.el.scrollIntoView({ block: "nearest" });
    }
  }
  atualizarLegendaViva();
}

// Desfazer/refazer: falas, tempos, textos, sincronia E as escolhas de estilo, karaokê, cor e altura.
let restaurandoFoto = false;
function fotoAtual(descricao) {
  return {
    descricao,
    deslocamento: estado.deslocamento,
    falas: estado.falas.map(({ el, ...resto }) => ({ ...resto, palavras: copiarPalavras(resto.palavras) })),
    ui: { estilo: estado.estilo, karaoke: estado.karaoke, animacao: estado.animacao, corDestaque: estado.corDestaque,
          posicao: estado.posicao, posicaoMexida: estado.posicaoMexida, plataforma: estado.plataforma || null },
  };
}
function guardarParaDesfazer(descricao) {
  if (restaurandoFoto) return;
  estado.desfazer.push(fotoAtual(descricao));
  if (estado.desfazer.length > 60) estado.desfazer.shift();
  estado.refazer = [];
  marcarRascunhoLegendas();
}
// um gesto (arrastar a altura, escolher uma cor, digitar numa fala) = um passo só
let gestoAberto = null, relogioGestoLeg = null;
function guardarGesto(chave, descricao) {
  if (gestoAberto !== chave) { guardarParaDesfazer(descricao); gestoAberto = chave; }
  clearTimeout(relogioGestoLeg);
  relogioGestoLeg = setTimeout(() => (gestoAberto = null), 900);
}
function aplicarFoto(foto) {
  estado.falas = foto.falas.map((f) => ({ ...f, el: null }));
  estado.deslocamento = foto.deslocamento || 0;
  mostrarDeslocamento();
  if (foto.ui) {
    restaurandoFoto = true;
    try {
      estado.corDestaque = foto.ui.corDestaque;
      estado.posicaoMexida = foto.ui.posicaoMexida;
      for (const [grupo, chave] of [["grupo-estilo", "estilo"], ["grupo-karaoke", "karaoke"], ["grupo-animacao", "animacao"]]) {
        const b = [...$(grupo).querySelectorAll("button")].find((x) => x.dataset.valor === foto.ui[chave]);
        if (b && estado[chave] !== foto.ui[chave]) selecionar(grupo, b, chave, foto.ui[chave]);
      }
      definirPosicao(foto.ui.posicao);
      atualizarCorDestaque();
      estado.plataforma = foto.ui.plataforma || null;
      marcarPlataforma(); desenharGuias();
    } finally { restaurandoFoto = false; }
  }
  renderizarFalas();
  marcarRascunhoLegendas();
}
function desfazerUltima() {
  gestoAberto = null;
  const foto = estado.desfazer.pop();
  if (!foto) return mostrarStatus("Nada para desfazer.");
  estado.refazer.push(fotoAtual(foto.descricao));
  aplicarFoto(foto);
  mostrarStatus(`Desfeito: ${foto.descricao}. Ctrl+Y refaz.`);
}
function refazerUltima() {
  gestoAberto = null;
  const foto = estado.refazer.pop();
  if (!foto) return mostrarStatus("Nada para refazer.");
  estado.desfazer.push(fotoAtual(foto.descricao));
  aplicarFoto(foto);
  mostrarStatus(`Refeito: ${foto.descricao}.`);
}

function dividir(fala, cursor) {
  const texto = fala.texto;
  let pos = cursor;
  // cursor no começo ou no fim: divide no espaço mais perto do meio
  if (!pos || pos >= texto.length) {
    const meio = Math.floor(texto.length / 2);
    const esp = [...texto.matchAll(/\s/g)].map((m) => m.index);
    if (!esp.length) return mostrarStatus("Esta fala não tem onde ser dividida.");
    pos = esp.reduce((a, b) => (Math.abs(b - meio) < Math.abs(a - meio) ? b : a));
  } else if (/\S/.test(texto[pos - 1] || "") && /\S/.test(texto[pos] || "")) {
    // cursor no meio de uma palavra: vai para o espaço mais próximo, sem cortar a palavra
    const esq = texto.slice(0, pos).search(/\s\S*$/);
    const dirRel = texto.slice(pos).search(/\s/);
    const dir = dirRel < 0 ? -1 : pos + dirRel;
    if (esq < 0 && dir < 0) return mostrarStatus("Esta fala não tem onde ser dividida.");
    pos = esq < 0 ? dir : dir < 0 ? esq : (pos - esq <= dir - pos ? esq : dir);
  }
  const antes = texto.slice(0, pos).trim().replace(/\s*\n\s*/g, " ");
  const depois = texto.slice(pos).trim().replace(/\s*\n\s*/g, " ");
  if (!antes || !depois) return mostrarStatus("Coloque o cursor no ponto onde a fala deve ser dividida.");

  // tempo do corte: entre a última palavra de cá e a primeira de lá (se temos os tempos);
  // senão, o ponto atual do vídeo (se estiver dentro da fala); senão, proporcional ao texto
  const v = $("video");
  const k = fichas(antes).length;
  const pals = fala.palavras || [];
  const temTempos = pals.length === fichas(texto).length && k > 0 && k < pals.length;
  let corte = fala.inicio + (fala.fim - fala.inicio) * (antes.length / (antes.length + depois.length));
  if (temTempos) corte = (pals[k - 1][1] + pals[k][0]) / 2;
  else if (v.currentTime > fala.inicio + 0.2 && v.currentTime < fala.fim - 0.2) corte = v.currentTime;
  corte = Math.round(corte * 1000) / 1000;

  guardarParaDesfazer("divisão");
  const nova = novaFala(corte, fala.fim, depois, "", temTempos ? pals.slice(k) : null);
  nova.estrutural = true;
  fala.palavras = temTempos ? copiarPalavras(pals.slice(0, k)) : estimarPalavras(antes, fala.inicio, corte);
  fala.fim = corte;
  fala.texto = antes;
  fala.estrutural = true;
  estado.falas.splice(estado.falas.indexOf(fala) + 1, 0, nova);
  renderizarFalas(nova.id, 0);
  reorganizarDepois(fala);
  reorganizarDepois(nova);
  mostrarStatus("Fala dividida. Ctrl+Z desfaz.");
}

function juntar(fala) {
  const i = estado.falas.indexOf(fala);
  if (i <= 0) return mostrarStatus("Esta é a primeira fala: não há anterior para juntar.");
  const anterior = estado.falas[i - 1];
  guardarParaDesfazer("junção");
  const cursor = anterior.texto.trim().length + 1;
  anterior.texto = `${anterior.texto.trim()} ${fala.texto.trim()}`.replace(/\s*\n\s*/g, " ");
  anterior.palavras = [...copiarPalavras(anterior.palavras), ...copiarPalavras(fala.palavras)];
  anterior.fim = Math.max(anterior.fim, fala.fim);
  anterior.estrutural = true;
  estado.falas.splice(i, 1);
  renderizarFalas(anterior.id, cursor);
  reorganizarDepois(anterior);
  mostrarStatus("Falas juntadas. Ctrl+Z desfaz.");
}

async function reorganizarDepois(fala) {
  await ajustarFala(fala);
  const area = fala.el?.querySelector("textarea");
  if (area && area.value !== fala.texto) { area.value = fala.texto; ajustarAltura(area); marcar(fala); }
}

// Divide uma fala longa em legendas que cabem em 2 linhas (o planejador mora no Python:
// legendas/texto.py → segmentar, o mesmo usado durante a transcrição)
async function autoDividir(fala, guardar = true) {
  if (!api?.dividir_longa) return false;
  const pedacos = await api.dividir_longa(fala.texto, fala.inicio, fala.fim, fala.palavras);
  if (!pedacos || pedacos.length < 2) {
    if (guardar) mostrarStatus("Não deu para dividir esta fala automaticamente. Use o cursor + Ctrl+Enter.");
    return false;
  }
  if (guardar) guardarParaDesfazer("divisão automática");
  const novas = pedacos.map((p) => Object.assign(novaFala(p.inicio, p.fim, p.texto, "", p.palavras), { estrutural: true }));
  estado.falas.splice(estado.falas.indexOf(fala), 1, ...novas);
  if (guardar) {
    renderizarFalas(novas[0].id, 0);
    mostrarStatus(`Fala dividida em ${novas.length}. Ctrl+Z desfaz.`);
  }
  return true;
}

async function dividirTodasLongas() {
  const longas = estado.falas.filter((f) => f.el?.classList.contains("longa"));
  if (!longas.length) return;
  guardarParaDesfazer("divisão das falas longas");
  let feitas = 0;
  for (const f of longas) if (await autoDividir(f, false)) feitas++;
  renderizarFalas();
  mostrarStatus(`${plural(feitas, "fala longa dividida", "falas longas divididas")}. Ctrl+Z desfaz tudo de uma vez.`);
}
$("btn-dividir-longas").addEventListener("click", dividirTodasLongas);

// Sincronia geral: move TODAS as legendas (e as palavras do karaokê) de uma vez
function deslocarTudo(delta) {
  if (!estado.falas.length) return;
  const menor = Math.min(...estado.falas.map((f) => f.inicio));
  if (delta < 0 && menor + delta < 0) delta = -menor;          // nada antes do começo do vídeo
  if (Math.abs(delta) < 0.0005) return mostrarStatus("As legendas já começam no início do vídeo.");
  guardarParaDesfazer("sincronia geral");
  const r = (x) => Math.round(x * 1000) / 1000;
  for (const f of estado.falas) {
    f.inicio = r(f.inicio + delta); f.fim = r(f.fim + delta);
    f.origInicio = r(f.origInicio + delta); f.origFim = r(f.origFim + delta);   // não conta como "editada"
    f.palavras = f.palavras.map(([a, b, w]) => [r(a + delta), r(b + delta), w]);
    f.el.querySelector(".t-ini").value = tempoLongo(f.inicio);
    f.el.querySelector(".t-fim").value = tempoLongo(f.fim);
  }
  estado.deslocamento = r(estado.deslocamento + delta);
  mostrarDeslocamento();
  estado.falas.forEach((f) => marcar(f, false));
  contarFalas(); desenharSegmentos(); atualizarLegendaViva();
  mostrarStatus(`Todas as legendas ${delta > 0 ? "atrasadas" : "adiantadas"} ${Math.abs(delta).toFixed(1).replace(".", ",")} s. Ctrl+Z desfaz.`);
}
function mostrarDeslocamento() {
  const d = estado.deslocamento;
  $("deslocamento").textContent = Math.abs(d) < 0.0005 ? "" :
    `deslocamento total: ${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1).replace(".", ",")} s`;
}
document.querySelectorAll(".passo").forEach((b) =>
  b.addEventListener("click", () => deslocarTudo(Number(b.dataset.delta))));

// Fala rápida demais para ler: estica o tempo na tela, usando o espaço livre ao redor
function esticar(fala) {
  const i = estado.falas.indexOf(fala);
  const chars = fala.texto.replace(/\s*\n\s*/g, " ").trim().length;
  const dur = fala.fim - fala.inicio;
  let faltam = Math.max(LEITURA_MIN_DUR, chars / LEITURA_ALVO_CPS) - dur;
  if (faltam <= 0) return;
  const prox = estado.falas[i + 1], ant = estado.falas[i - 1];
  const depois = Math.max(0, (prox ? prox.inicio - 0.04 : fala.fim + 2) - fala.fim);
  const antes = Math.max(0, fala.inicio - (ant ? ant.fim + 0.04 : 0));
  if (depois + antes < 0.05) return mostrarStatus("Não há espaço livre ao redor desta fala. Divida, encurte o texto ou ajuste a vizinha.");
  guardarParaDesfazer("esticar fala");
  const r = (x) => Math.round(x * 1000) / 1000;
  const mais = Math.min(faltam, depois); fala.fim = r(fala.fim + mais); faltam -= mais;
  if (faltam > 0) fala.inicio = r(fala.inicio - Math.min(faltam, antes));
  atualizarTempos(fala);
  const cps = chars / (fala.fim - fala.inicio);
  mostrarStatus(cps > LEITURA_MAX_CPS
    ? `Esticada até onde havia espaço (${Math.round(cps)} car/s). Para ficar confortável, divida ou encurte.`
    : `Fala esticada: agora ${Math.round(cps)} car/s. Ctrl+Z desfaz.`);
}

function apagar(fala) {
  guardarParaDesfazer("fala apagada");
  estado.falas.splice(estado.falas.indexOf(fala), 1);
  renderizarFalas();
  mostrarStatus("Fala apagada. Ctrl+Z desfaz.");
}

function limparFalas() {
  estado.falas = [];
  estado.desfazer = []; estado.refazer = [];
  ortografia.achados.clear(); ortografia.ignoradas.clear(); contarOrtografia();
  estado.deslocamento = 0;
  mostrarDeslocamento();
  $("falas").innerHTML = "";
  contarFalas();
  desenharSegmentos();
}


/* ======================================= 6. prévia ao vivo e player */
let pararEm = null;          // fim do trecho quando você clica em "ouvir"

function falaNoTempo(t) {
  return estado.falas.find((f) => t >= f.inicio && t < f.fim && f.texto.trim());
}

function atualizarLegendaViva() {
  const v = $("video");
  const focada = estado.falas.find((f) => f.el && f.el.contains(document.activeElement));
  let fala = falaNoTempo(v.currentTime);
  if (!fala && focada && v.paused) fala = focada;   // editando com o vídeo parado
  desenharLegenda(fala, v.currentTime);

  // destaca a fala que está passando
  for (const f of estado.falas) f.el?.classList.toggle("atual", f === fala);
  document.querySelectorAll(".segmento").forEach((s) =>
    s.classList.toggle("atual", fala && Number(s.dataset.id) === fala.id));
  return fala;
}

// Desenha a legenda na prévia. Com o karaokê ligado, a palavra da vez (ou todas até
// ela, no modo "preencher") ganha a cor de destaque. É a mesma regra do vídeo final
// (legendas/estilos.py → _dialogos_karaoke).
function desenharLegenda(fala, t) {
  const el = $("legenda-texto");
  if (!fala) { el.textContent = ""; el.dataset.chave = ""; el.dataset.fala = ""; el.classList.remove("saindo"); return; }
  const txt = fala.texto.trim();
  const linhas = fichasEnfase(txt);
  const total = linhas.reduce((n, l) => n + l.length, 0);
  const pals = fala.palavras || [];
  const modo = estado.karaoke;
  const karaoke = modo !== "desligado" && pals.length === total;
  let atual = -1;
  if (karaoke) for (let i = 0; i < pals.length; i++) if (t >= pals[i][0]) atual = i;
  // máquina de escrever: as letras aparecem uma a uma (igual ao .ass)
  let mostrar = Infinity;
  if (estado.animacao === "digitando" && !karaoke) {
    const letras = linhas.reduce((n, l) => n + l.reduce((m, [w]) => m + w.length, 0) + Math.max(0, l.length - 1), 0);
    const frac = (t - fala.inicio) / Math.min(0.7, (fala.fim - fala.inicio) * 0.45);
    if (frac < 1) mostrar = Math.max(0, Math.floor(frac * letras));
  }
  const chave = `${fala.id}|${atual}|${modo}|${txt}|${mostrar}`;
  if (el.dataset.chave !== chave) {
    el.dataset.chave = chave;
    let k = 0, n = 0;
    const parte = (texto) => {                      // letras além de "mostrar" ficam invisíveis (mas ocupam lugar)
      if (n >= mostrar) { n += texto.length; return `<span class="oculto">${escapar(texto)}</span>`; }
      const resta = mostrar - n; n += texto.length;
      return texto.length <= resta ? escapar(texto) : escapar(texto.slice(0, resta)) + `<span class="oculto">${escapar(texto.slice(resta))}</span>`;
    };
    el.innerHTML = `<span class="corpo">${linhas.map((l) => l.map(([w, destacada], j) => {
      const acesa = karaoke && (modo === "atual" ? k === atual : k <= atual);
      k++;
      const espaco = j ? parte(" ") : "";
      const corpo = parte(w);
      return espaco + (acesa ? `<span class="destaque">${corpo}</span>` : destacada ? `<span class="enfase">${corpo}</span>` : corpo);
    }).join("")).join("\n")}</span>`;
  }
  // entrada: a animação recomeça quando a fala muda
  if (el.dataset.fala !== String(fala.id)) {
    el.dataset.fala = String(fala.id);
    el.classList.remove("anim-suave", "anim-subir", "anim-zoom", "anim-desfoque");
    const a = estado.animacao;
    if (["suave", "subir", "zoom", "desfoque"].includes(a) && t - fala.inicio < 0.3) {
      void el.offsetWidth;
      el.classList.add(`anim-${a}`);
    }
  }
  // saída: some suave nos últimos instantes
  el.classList.toggle("saindo", estado.animacao !== "nenhuma" && fala.fim - t < 0.13);
}

// "eu *amo* isso" → por linha, [palavra, destacada?] (a mesma regra de estilos.fichas_com_enfase)
function fichasEnfase(texto) {
  let aberto = false;
  return texto.split("\n").map((linha) => {
    const saida = [];
    for (const w of fichas(linha)) {
      if (w === "*") { aberto = !aberto; continue; }
      const abre = w.startsWith("*"), fecha = w.endsWith("*") && (w.length > 1 || !abre);
      const limpo = w.replace(/^\*+|\*+$/g, "");
      if (!limpo) continue;
      if (abre) aberto = true;
      saida.push([limpo, aberto]);
      if (fecha) aberto = false;
    }
    return saida;
  });
}

// Ctrl+B ou "destacar": põe (ou tira) *asteriscos* em volta da palavra do cursor ou do trecho escolhido
function alternarEnfase(fala) {
  const area = fala.el.querySelector("textarea");
  const t = area.value;
  let a = area.selectionStart ?? 0, b = area.selectionEnd ?? a;
  if (a === b) {                                    // sem seleção: a palavra do cursor
    while (a > 0 && !/\s/.test(t[a - 1])) a--;
    while (b < t.length && !/\s/.test(t[b])) b++;
  }
  while (a < b && /\s/.test(t[a])) a++;
  while (b > a && /\s/.test(t[b - 1])) b--;
  if (a === b) return mostrarStatus("Ponha o cursor numa palavra (ou escolha um trecho) para destacar.");
  const trecho = t.slice(a, b);
  const ja = trecho.startsWith("*") && trecho.endsWith("*") && trecho.length > 1;
  const novo = ja ? trecho.slice(1, -1) : `*${trecho.replace(/\*/g, "")}*`;
  guardarParaDesfazer(ja ? "tirar destaque" : "destaque");
  fala.texto = area.value = t.slice(0, a) + novo + t.slice(b);
  area.setSelectionRange(a, a + novo.length);
  ajustarAltura(area);
  marcar(fala);
  atualizarLegendaViva();
  mostrarStatus(ja ? "Destaque tirado." : "Destacado com a cor de ênfase do estilo. Ctrl+B de novo tira.");
}

// Calcula o tamanho do quadro para caber no palco com a proporção exata do vídeo
function ajustarQuadro() {
  const palco = $("palco"), quadro = $("quadro");
  if (!palco.clientWidth) return;
  const info = estado.video?.info || {};
  const v = $("video");
  const larg = info.largura || v.videoWidth || 16, alt = info.altura || v.videoHeight || 9;
  const proporcao = larg / alt;
  // vídeo em pé (Shorts, Reels…): o editor troca para três colunas, com o vídeo alto à esquerda
  const emPe = proporcao < 0.95;
  if (document.body.classList.contains("video-em-pe") !== emPe) {
    document.body.classList.toggle("video-em-pe", emPe);
    requestAnimationFrame(ajustarQuadro);
    return;
  }
  let w = palco.clientWidth, h = palco.clientHeight;
  if (w / h > proporcao) w = h * proporcao; else h = w / proporcao;
  quadro.style.width = `${Math.floor(w)}px`;
  quadro.style.height = `${Math.floor(h)}px`;
  // o mesmo "freio" de legendas/estilos.py (fator_escala) para vídeos em pé
  const freio = Math.min(1, Math.sqrt(proporcao / (16 / 9)));
  $("legenda-texto").style.setProperty("--freio", freio);
  desenharGuias();
}
// no próximo quadro: ajustar dentro do aviso de tamanho causava o "ResizeObserver loop" (o "Algo deu errado")
let quadroPedido = 0;
// v2.5.1: redesenha no quadro seguinte e só se o tamanho mudou DE VERDADE. Uma barra de rolagem que aparece e
// some (redesenho → barra → largura menor → redesenho → sem barra…) prendia a tela num redesenho sem fim.
function aoMudarTamanho(el, medida, fazer) {
  let feitos = [], pedido = 0;                       // últimos tamanhos já desenhados: [tamanho, quando]
  new ResizeObserver(() => {
    cancelAnimationFrame(pedido);
    pedido = requestAnimationFrame((agora) => {
      const m = medida(el);
      if (feitos.length && feitos[feitos.length - 1][0] === m) return;
      if (feitos.length > 2 && feitos[0][0] === feitos[2][0] && feitos[1][0] === m && agora - feitos[0][1] < 400) return;   // indo e voltando: para aqui
      feitos.push([m, agora]); feitos = feitos.slice(-3);
      fazer();
    });
  }).observe(el);
}
new ResizeObserver(() => { cancelAnimationFrame(quadroPedido); quadroPedido = requestAnimationFrame(ajustarQuadro); }).observe(document.body);

function tocarTrecho(fala) {
  const v = $("video");
  v.currentTime = fala.inicio;
  pararEm = fala.fim;
  v.play();
}

function alternarPlay() {
  const v = $("video");
  if (!v.src) return;
  pararEm = null;
  if (v.paused) v.play(); else v.pause();
}

function atualizarBotaoPlay() {
  $("btn-play").innerHTML = icone($("video").paused ? "play" : "pausa");
}

// Laço de animação: enquanto o vídeo toca, legenda e linha do tempo andam juntas
function quadroAQuadro() {
  const v = $("video");
  if (pararEm !== null && v.currentTime >= pararEm) { v.pause(); pararEm = null; }
  atualizarRelogio();
  const fala = atualizarLegendaViva();
  if (fala && !v.paused && !digitando()) fala.el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  if (!v.paused) requestAnimationFrame(quadroAQuadro);
}

// alguns áudios (ogg, opus) dizem "Infinity" no player: aí vale a duração lida pelo FFmpeg
function duracaoDoPlayer() {
  const d = $("video").duration;
  return Number.isFinite(d) && d > 0 ? d : estado.video?.info?.duracao || 0;
}
function atualizarRelogio() {
  const v = $("video");
  const dur = duracaoDoPlayer();
  $("tempo-atual").textContent = tempoLongo(v.currentTime);
  $("tempo-total").textContent = tempoCurto(dur);
  $("cabeca").style.left = dur ? `${(v.currentTime / dur) * 100}%` : "0";
  if (estado.soAudio) $("palco-audio-cabeca").style.left = dur ? `${(v.currentTime / dur) * 100}%` : "0";
}

/* ----- só áudio e forma de onda ----- */
function definirSoAudio(sim, video) {
  estado.soAudio = sim;
  document.body.classList.toggle("so-audio", sim);
  estado.onda = null;
  $("onda-linha").hidden = true;
  $("palco-audio-onda").removeAttribute("src");
  $("palco-audio").hidden = !sim;
  $("palco-audio-nome").textContent = sim ? video.nome : "";
  $("palco-audio-nome").title = sim ? (video.caminho || video.nome) : "";
  if (sim && estado.saida !== "srt") $("grupo-saida").querySelector('[data-valor="srt"]')?.click();
  $("grupo-saida").querySelectorAll(".pilula").forEach((el) => {
    el.disabled = el.dataset.indisponivel === "sim" || queimaImpossivel(el);
    if (queimaImpossivel(el)) el.title = "Arquivo só de áudio: não há imagem para queimar a legenda.";
  });
  if (sim) estado.guias = false, $("btn-guias")?.setAttribute("aria-pressed", "false"), desenharGuias?.();
}
function mostrarOnda(url) {
  estado.onda = url;
  $("onda-linha").src = url; $("onda-linha").hidden = false;
  if (estado.soAudio) $("palco-audio-onda").src = url;
}

function carregarVideo(url) {
  const v = $("video");
  const t = v.currentTime || 0;
  v.src = url;
  v.load();
  v.addEventListener("loadedmetadata", () => { if (t) v.currentTime = t; ajustarQuadro(); atualizarRelogio(); }, { once: true });
}

(function prepararPlayer() {
  const v = $("video");
  v.addEventListener("play", () => { atualizarBotaoPlay(); requestAnimationFrame(quadroAQuadro); });
  v.addEventListener("pause", () => { atualizarBotaoPlay(); atualizarRelogio(); atualizarLegendaViva(); });
  v.addEventListener("seeked", () => { atualizarRelogio(); atualizarLegendaViva(); });
  v.addEventListener("timeupdate", () => { if (v.paused) atualizarRelogio(); });
  v.addEventListener("error", async () => {
    if (!v.getAttribute("src")) return;
    // o player da janela não abre este formato: pedimos ao Python uma cópia leve
    if (api?.criar_previa && !estado.criandoPrevia) {
      estado.criandoPrevia = true;
      mostrarAvisoPalco("Este formato não abre no player.<br>Criando uma cópia leve só para a prévia…", 0);
      await api.criar_previa();
    }
  });
  $("btn-play").addEventListener("click", alternarPlay);
  atualizarBotaoPlay();
})();

function mostrarAvisoPalco(html, valor = null) {
  $("palco-aviso").hidden = !html;
  if (html) $("palco-aviso-texto").innerHTML = html;
  if (valor !== null) $("palco-barra").style.width = `${Math.round(valor * 100)}%`;
}

/* ----- altura da legenda e áreas seguras ----- */
function definirPosicao(p) {
  estado.posicao = Number(p);
  $("altura").value = p;
  $("altura-valor").textContent = `${Number(p).toFixed(Number(p) % 1 ? 1 : 0)}%`;
  $("legenda-viva").style.setProperty("--posicao", p);
  verificarAltura();
}
$("altura").addEventListener("input", (e) => { if (estado.plataforma) { estado.plataforma = null; marcarPlataforma(); }
  if (estado.falas.length) guardarGesto("altura", "altura da legenda"); estado.posicaoMexida = true; definirPosicao(e.target.value); });

function emPe() {
  const i = estado.video?.info;
  return i && i.altura > i.largura;
}

function verificarAltura() {
  const aviso = $("aviso-altura");
  if (emPe() && estado.posicao < 20) {
    aviso.textContent = "Em Reels, TikTok e Shorts, a parte de baixo fica coberta pela descrição. Suba a legenda para uns 20–30%.";
    aviso.hidden = false;
  } else if (estado.posicao > 80) {
    aviso.textContent = "Bem no alto: confira se não cobre o nome do canal ou o título.";
    aviso.hidden = false;
  } else {
    aviso.hidden = true;
  }
}

function desenharGuias() {
  const caixa = $("areas-seguras");
  caixa.hidden = !estado.guias;
  if (!estado.guias) return;
  const z = PLATAFORMAS[estado.plataforma]?.zonas;
  const nome = z ? PLATAFORMAS[estado.plataforma].nome : "";
  caixa.innerHTML = z && emPe()
    ? `<div class="zona" style="left:0;right:0;top:0;height:${z.topo}%"><span>${nome} · topo</span></div>
       <div class="zona" style="left:0;right:0;bottom:0;height:${z.baixo}%"><span>${nome} · descrição e música</span></div>
       <div class="zona" style="right:0;width:${z.direita}%;top:${z.botoesTopo}%;bottom:${z.baixo}%"><span>botões</span></div>`
    : emPe()
    ? `<div class="zona" style="left:0;right:0;top:0;height:11%"><span>topo · perfil e busca</span></div>
       <div class="zona" style="left:0;right:0;bottom:0;height:19%"><span>descrição e música</span></div>
       <div class="zona" style="right:0;width:15%;top:38%;bottom:19%"><span>botões</span></div>`
    : `<div class="moldura-segura"><span>área segura (5%)</span></div>`;
}
$("btn-guias").addEventListener("click", () => {
  estado.guias = !estado.guias;
  $("btn-guias").setAttribute("aria-pressed", String(estado.guias));
  desenharGuias();
});


/* ===================================== estilos: cartões, editor e biblioteca (Fase I) */
// Os 4 estilos do programa + os seus. Um estilo seu usa uma das 4 fontes ("base") e
// muda o resto: cores, tamanho, contorno, sombra, caixa, MAIÚSCULAS, ênfase.
function montarEstilos(lista, selecionado) {
  estado.estilos = {};
  lista.forEach((e) => (estado.estilos[e.id] = e));
  const alvo = estado.estilos[selecionado] ? selecionado : estado.estilos[estado.estilo] ? estado.estilo : lista[0].id;
  const antes = estado.estilo;
  estado.estilo = null;                             // força o selecionar (sem passo de desfazer)
  restaurandoFoto = true;
  try {
    montarGrupo("grupo-estilo", lista.map((e) => e.id), "cartao-estilo", (id) => {
      const e = estado.estilos[id];
      return `<span class="amostra"><span class="texto-legenda"><span class="corpo">${FRASE_AMOSTRA}</span></span></span>
              <strong></strong><span class="descricao"></span>${e.proprio ? '<i class="selo-proprio">seu</i>' : ""}`;
    }, "estilo", alvo);
  } finally { restaurandoFoto = false; }
  if (!estado.estilo) estado.estilo = antes;
  $("grupo-estilo").querySelectorAll(".cartao-estilo").forEach((b) => {
    const e = estado.estilos[b.dataset.valor];
    // na miniatura a frase aparece ampliada (×3,6) para dar para ver a letra; a prévia grande mostra o tamanho real
    aplicarEstiloTexto(b.querySelector(".texto-legenda"), e, 3.6);
    b.querySelector("strong").textContent = e.nome;
    b.querySelector(".descricao").textContent = e.descricao;
    Object.assign(b.querySelector("strong").style, { fontFamily: `"${e.fonte}"`, fontStyle: e.italico ? "italic" : "normal" });
  });
  $("btn-estilo-editar").innerHTML = `${ICONE("lapis")} ${estado.estilos[estado.estilo]?.proprio ? "editar" : "personalizar"}`;
}

// converte os valores "crus" do editor para o formato da tela (o mesmo de Estilo.para_tela no Python)
function estiloParaTela(cru) {
  const base = estado.estilos[cru.base] || Object.values(estado.estilos).find((e) => e.base === cru.base) || {};
  const rgba = (hex, transp) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${+(1 - transp / 255).toFixed(3)})`;
  };
  return {
    ...cru, fonte: base.fonte, peso: base.peso, em: base.em, altura_linha: base.altura_linha,
    cor_contorno: rgba(cru.cor_contorno, cru.transp_contorno), cor_sombra: rgba(cru.cor_sombra, cru.transp_sombra),
    cor_caixa: rgba(cru.cor_caixa, cru.transp_caixa), cor_enfase: cru.cor_enfase || cru.cor_destaque,
  };
}

const FONTES_EDITOR = [["classico", "Inter", "Clássico"], ["tecnologico", "Chakra Petch", "Tecnológico"],
                       ["filosofico", "Cormorant Garamond", "Filosófico"], ["manuscrito", "Caveat", "Manuscrito"]];
const editor = { cru: null, proprio: false, fundo: "video" };
function abrirEditorEstilo(novo = false) {
  const e = estado.estilos[estado.estilo] || Object.values(estado.estilos)[0];
  const cru = { ...e.editar };
  editor.proprio = !!e.proprio && !novo;
  if (!editor.proprio) { cru.nome = novo ? "Meu estilo" : `${e.nome} (meu)`; cru.id = ""; delete cru.descricao; }
  cru.base = cru.base || e.base || e.id;
  editor.cru = cru;
  $("titulo-estilo").textContent = editor.proprio ? `Editar “${e.nome}”` : novo ? "Novo estilo" : `Personalizar “${e.nome}”`;
  $("estilo-sub").textContent = editor.proprio
    ? "A prévia é exatamente o que sai no vídeo. Salvar muda este estilo; Salvar como novo cria outro."
    : "Os 4 estilos do programa não mudam: o seu vira um estilo novo, com o nome que você der.";
  $("btn-estilo-salvar").hidden = !editor.proprio;
  $("btn-estilo-excluir").hidden = !editor.proprio;
  $("btn-estilo-exportar").hidden = !editor.proprio;
  $("btn-estilo-copia").textContent = editor.proprio ? "Salvar como novo" : "Criar estilo";
  $("btn-estilo-copia").classList.toggle("dourado", !editor.proprio);
  desenharControlesEstilo();
  $("janela-estilo").hidden = false;
  desenharFundoEstilo();
  atualizarPreviaEstilo();
}
function desenharControlesEstilo() {
  const c = editor.cru, box = $("estilo-controles");
  box.innerHTML = "";
  const campo = (rotulo, conteudo, inteiro = false, valor = null) => {
    const d = document.createElement("label");
    d.className = "ec-campo" + (inteiro ? " inteiro" : "");
    d.innerHTML = `<span>${rotulo}${valor !== null ? "<output></output>" : ""}</span>`;
    d.append(conteudo);
    return d;
  };
  const mudar = () => atualizarPreviaEstilo();
  const deslizar = (chave, min, max, passo, fmt = (v) => v) => {
    const i = document.createElement("input");
    i.type = "range"; i.min = min; i.max = max; i.step = passo; i.value = c[chave];
    i.addEventListener("input", () => { c[chave] = Number(i.value); i.closest(".ec-campo").querySelector("output").textContent = fmt(c[chave]); mudar(); });
    return i;
  };
  const cor = (chave) => {
    const i = document.createElement("input");
    i.type = "color"; i.value = c[chave] || c.cor_destaque;
    i.addEventListener("input", () => { c[chave] = i.value.toUpperCase(); mudar(); });
    return i;
  };
  const opac = (chave) => {                          // transparência do .ass (0–255) mostrada como opacidade %
    const i = document.createElement("input");
    i.type = "range"; i.min = 0; i.max = 100; i.value = Math.round((1 - c[chave] / 255) * 100);
    i.title = "opacidade";
    i.addEventListener("input", () => { c[chave] = Math.round((1 - i.value / 100) * 255); mudar(); });
    return i;
  };
  const linha = (...els) => { const d = document.createElement("div"); d.className = "ec-linha"; d.append(...els); return d; };
  const chave = (rot, k) => {
    const l = document.createElement("label");
    l.className = "ec-chave";
    l.innerHTML = `<input type="checkbox" ${c[k] ? "checked" : ""}> ${rot}`;
    l.querySelector("input").addEventListener("change", (e) => { c[k] = e.target.checked; desenharControlesEstilo(); mudar(); });
    return l;
  };
  const nome = document.createElement("input");
  nome.type = "text"; nome.maxLength = 40; nome.value = c.nome;
  nome.addEventListener("input", () => (c.nome = nome.value));
  box.append(campo("Nome", nome, true));
  const fontes = document.createElement("div");
  fontes.className = "ec-fontes";
  FONTES_EDITOR.forEach(([id, familia, rot]) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = id === c.base ? "ativa" : "";
    b.innerHTML = `<span style="font-family:'${familia}'">Aa</span><small>${rot}</small>`;
    b.addEventListener("click", () => { c.base = id; desenharControlesEstilo(); mudar(); });
    fontes.append(b);
  });
  box.append(campo("Fonte", fontes, true));
  const px = (v) => `${Math.round(v)}`;
  const dec = (v) => String(+(+v).toFixed(1)).replace(".", ",");
  box.append(
    campo("Tamanho", deslizar("tamanho", 24, 160, 1, px), false, 1),
    campo("Altura padrão", deslizar("posicao", 1, 90, 0.5, (v) => `${dec(v)}%`), false, 1),
    campo("Cor do texto", linha(cor("cor"), chave("Itálico", "italico"), chave("MAIÚSCULAS", "maiusculas"))),
    campo("Espaçamento", deslizar("espacamento", -4, 16, 0.5, dec), false, 1),
  );
  if (!c.caixa) box.append(
    campo("Contorno", linha(deslizar("contorno", 0, 14, 0.1, dec), cor("cor_contorno"), opac("transp_contorno")), false, 1));
  box.append(
    campo("Sombra", linha(deslizar("sombra", 0, 14, 0.1, dec), cor("cor_sombra"), opac("transp_sombra")), false, 1),
    campo("Caixa atrás do texto", linha(chave("ligada", "caixa"), ...(c.caixa ? [cor("cor_caixa"), opac("transp_caixa")] : []))),
    campo("Cor do karaokê", linha(cor("cor_destaque"))),
    campo("Cor da ênfase (*palavra*)", linha(cor("cor_enfase"))),
  );
  box.querySelectorAll(".ec-campo").forEach((d) => {
    const r = d.querySelector("input[type=range]"), o = d.querySelector("output");
    if (r && o) r.dispatchEvent(new Event("input"));
  });
}
function atualizarPreviaEstilo() {
  const el = $("estilo-texto");
  const e = estiloParaTela(editor.cru);
  aplicarEstiloTexto(el, e);
  const q = $("estilo-quadro");
  const freio = 1;
  el.style.setProperty("--freio", freio);
  el.innerHTML = `<span class="corpo">Assim fica <span class="destaque">a sua</span>\nlegenda <span class="enfase">destacada</span></span>`;
  el.style.setProperty("--cor-destaque", e.cor_destaque);
  $("estilo-viva").style.setProperty("--posicao", e.posicao);
  q.className = `estilo-quadro ${editor.fundo === "video" ? "" : editor.fundo}`;
}
function desenharFundoEstilo() {
  const v = $("video"), c = $("estilo-fundo"), ctx = c.getContext("2d");
  c.width = 960; c.height = 540;
  try {
    if (v.videoWidth) {
      const k = Math.max(c.width / v.videoWidth, c.height / v.videoHeight);
      ctx.drawImage(v, (c.width - v.videoWidth * k) / 2, (c.height - v.videoHeight * k) / 2, v.videoWidth * k, v.videoHeight * k);
      return;
    }
  } catch { /* sem quadro */ }
  const g = ctx.createLinearGradient(0, 0, c.width, c.height);
  g.addColorStop(0, "#5a4632"); g.addColorStop(.55, "#2b2a2e"); g.addColorStop(1, "#1c2c3d");
  ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
}
$("estilo-fundos").querySelectorAll(".pilula").forEach((b) => b.addEventListener("click", () => {
  editor.fundo = b.dataset.valor;
  $("estilo-fundos").querySelectorAll(".pilula").forEach((x) => x.classList.toggle("ativa", x === b));
  atualizarPreviaEstilo();
}));
async function salvarEstiloEditor(novo) {
  if (!api?.estilos_salvar) return;
  const r = await api.estilos_salvar(editor.cru, novo);
  if (!r) return;
  guardarParaDesfazer("estilo");
  montarEstilos(r.estilos, r.estilo.id);
  if (!estado.posicaoMexida) definirPosicao(r.estilo.posicao);
  $("janela-estilo").hidden = true;
  if (!$("janela-biblioteca").hidden) desenharBiblioteca();
  mostrarStatus(`Estilo “${r.estilo.nome}” salvo e escolhido.`);
}
$("btn-estilo-editar").addEventListener("click", () => abrirEditorEstilo(false));
$("btn-estilo-novo").addEventListener("click", () => abrirEditorEstilo(true));
$("btn-estilo-salvar").addEventListener("click", () => salvarEstiloEditor(false));
$("btn-estilo-copia").addEventListener("click", () => salvarEstiloEditor(true));
$("btn-estilo-cancelar").addEventListener("click", () => ($("janela-estilo").hidden = true));
$("btn-estilo-excluir").addEventListener("click", () => excluirEstilo(editor.cru.id));
$("btn-estilo-exportar").addEventListener("click", () => exportarEstilo(editor.cru.id));
async function excluirEstilo(id) {
  const e = estado.estilos[id];
  if (!e || !await perguntar(`Excluir o estilo “${e.nome}”? Os vídeos já feitos não mudam.`, { perigo: true, sim: "Excluir" })) return;
  const lista = await api.estilos_remover(id);
  montarEstilos(lista, estado.estilo === id ? "classico" : estado.estilo);
  $("janela-estilo").hidden = true;
  if (!$("janela-biblioteca").hidden) desenharBiblioteca();
  mostrarStatus(`Estilo “${e.nome}” excluído.`);
}
async function exportarEstilo(id) {
  const r = await api?.estilos_exportar?.(id);
  if (r) mostrarStatus(`Estilo exportado: ${r.nome}`);
}

// biblioteca: os seus + os prontos
async function desenharBiblioteca() {
  const prontos = (await api?.estilos_biblioteca?.()) || [];
  const meus = Object.values(estado.estilos).filter((e) => e.proprio);
  const cartao = (e, botoes) => {
    const d = document.createElement("div");
    d.className = "bib-cartao";
    d.innerHTML = `<span class="amostra"><span class="texto-legenda"><span class="corpo">${FRASE_AMOSTRA}</span></span></span><b></b><small></small><div class="bib-botoes"></div>`;
    aplicarEstiloTexto(d.querySelector(".texto-legenda"), e, 3.6);
    d.querySelector("b").textContent = e.nome; d.querySelector("small").textContent = e.descricao;
    for (const [rot, fn, classe] of botoes) {
      const b = document.createElement("button");
      b.type = "button"; b.className = `botao-pequeno ${classe || ""}`; b.textContent = rot;
      b.addEventListener("click", fn);
      d.querySelector(".bib-botoes").append(b);
    }
    return d;
  };
  const caixaMeus = $("bib-meus"), caixaProntos = $("bib-prontos");
  caixaMeus.innerHTML = meus.length ? "" : '<p class="bib-vazio">Nenhum ainda. Use “+ novo” ou acrescente um dos prontos abaixo.</p>';
  meus.forEach((e) => caixaMeus.append(cartao(e, [
    ["Usar", () => { escolherEstilo(e.id); $("janela-biblioteca").hidden = true; }, "dourado"],
    ["Editar", () => { escolherEstilo(e.id); abrirEditorEstilo(false); }],
    ["Exportar", () => exportarEstilo(e.id)],
    ["Excluir", () => excluirEstilo(e.id), "perigo"],
  ])));
  caixaProntos.innerHTML = "";
  prontos.forEach((e) => caixaProntos.append(cartao(e, [
    ["Acrescentar aos meus", async () => {
      const r = await api.estilos_salvar(e.modelo, true);
      montarEstilos(r.estilos, r.estilo.id);
      desenharBiblioteca();
      mostrarStatus(`“${r.estilo.nome}” entrou nos seus estilos e foi escolhido.`);
    }, "dourado"],
  ])));
}
function escolherEstilo(id) {
  const b = [...$("grupo-estilo").querySelectorAll("button")].find((x) => x.dataset.valor === id);
  if (b) selecionar("grupo-estilo", b, "estilo", id);
}
$("btn-biblioteca").addEventListener("click", () => { $("janela-biblioteca").hidden = false; desenharBiblioteca(); });
$("btn-fechar-biblioteca").addEventListener("click", () => ($("janela-biblioteca").hidden = true));
$("btn-bib-importar").addEventListener("click", async () => {
  const r = await api?.estilos_importar?.();
  if (!r) return;
  montarEstilos(r.estilos, estado.estilo);
  desenharBiblioteca();
  if (r.novos.length) mostrarStatus(`Importado: ${r.novos.join(", ")}.`);
  if (r.ruins.length) avisar("Alguns arquivos não são estilos", r.ruins.join(", "), true);
});
for (const id of ["janela-estilo", "janela-biblioteca"]) {
  $(id).addEventListener("pointerdown", (e) => { if (e.target === $(id)) $(id).hidden = true; });
}
window.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  for (const id of ["janela-estilo", "janela-biblioteca"]) if (!$(id).hidden) { e.stopPropagation(); $(id).hidden = true; return; }
}, true);

/* ===================================== modelos prontos: YouTube, Shorts, TikTok, Reels */
// altura = onde a legenda fica (% a partir de baixo), longe do que cada app põe por cima do vídeo
const PLATAFORMAS = {
  youtube: { nome: "YouTube", emPe: false, estilo: "classico", posicao: 8, karaoke: "desligado", animacao: "suave", queimar: false, arquivos: ["srt"],
             zonas: null, dica: "Envie o .srt junto com o vídeo no YouTube Studio: quem assiste liga e desliga a legenda." },
  shorts:  { nome: "Shorts", emPe: true, estilo: "tecnologico", posicao: 30, karaoke: "atual", animacao: "zoom", queimar: true, arquivos: ["srt"],
             zonas: { topo: 10, baixo: 24, direita: 15, botoesTopo: 45 } },
  tiktok:  { nome: "TikTok", emPe: true, estilo: "tecnologico", posicao: 33, karaoke: "preencher", animacao: "subir", queimar: true, arquivos: ["srt"],
             zonas: { topo: 12, baixo: 28, direita: 16, botoesTopo: 40 } },
  reels:   { nome: "Reels", emPe: true, estilo: "classico", posicao: 28, karaoke: "atual", animacao: "suave", queimar: true, arquivos: ["srt"],
             zonas: { topo: 11, baixo: 22, direita: 14, botoesTopo: 48 } },
};
function aplicarPlataforma(id) {
  const p = PLATAFORMAS[id];
  if (!p) return;
  guardarParaDesfazer(`modelo ${p.nome}`);
  restaurandoFoto = true;                       // um passo só no Ctrl+Z
  try {
    estado.plataforma = id;
    for (const [grupo, chave] of [["grupo-estilo", "estilo"], ["grupo-karaoke", "karaoke"], ["grupo-animacao", "animacao"]]) {
      const b = [...$(grupo).querySelectorAll("button")].find((x) => x.dataset.valor === p[chave]);
      if (b && estado[chave] !== p[chave]) selecionar(grupo, b, chave, p[chave]);
    }
    estado.posicaoMexida = true;
    definirPosicao(p.posicao);
  } finally { restaurandoFoto = false; }
  // saída: queimar pela placa (ou processador) / só arquivos
  const saida = $("grupo-saida");
  const alvo = !p.queimar || estado.soAudio ? "srt"
    : [...saida.children].find((b) => b.dataset.valor === "gpu" && !b.disabled) ? "gpu" : "cpu";
  saida.querySelector(`[data-valor="${alvo}"]`)?.click();
  for (const b of $("grupo-arquivos").children)
    if (p.arquivos.includes(b.dataset.valor) !== estado.arquivos.has(b.dataset.valor) && b.dataset.valor === "srt") b.click();
  marcarPlataforma();
  if (p.zonas) { estado.guias = true; $("btn-guias").setAttribute("aria-pressed", "true"); }
  desenharGuias();
  const formato = estado.video?.info;
  const deitado = formato?.largura && formato.largura > formato.altura;
  let msg = `Modelo ${p.nome}: ${ESTILO_NOME(p.estilo)}, altura ${p.posicao}%, ${p.queimar && !estado.soAudio ? "legenda queimada" : "arquivo .srt"}.`;
  if (p.emPe && deitado) msg += " Este vídeo é deitado: para virar 9:16, use o formato no ateliê de Vídeo.";
  if (p.dica) msg += " " + p.dica;
  mostrarStatus(msg);
  registrar(msg);
}
const ESTILO_NOME = (id) => estado.estilos[id]?.nome || id;

/* ===================================== ritmo: quanto texto por vez + destaque + movimento + margem segura */
const RITMOS = {
  curto:    { nome: "Corte curto", estilo: "tecnologico", karaoke: "preencher", animacao: "zoom", destaque: "#FFD23F",
              posicao: { emPe: 30, deitado: 14 }, palavras: 3 },
  tutorial: { nome: "Tutorial", estilo: "classico", karaoke: "desligado", animacao: "suave", destaque: null,
              posicao: { emPe: 24, deitado: 8 }, longas: true },
  ensaio:   { nome: "Ensaio", estilo: "filosofico", karaoke: "desligado", animacao: "desfoque", destaque: null,
              posicao: { emPe: 20, deitado: 10 } },
};
// junta as palavras (com seus tempos) em blocos curtos; quebra também na pontuação
function reagruparEmBlocos(maxPalavras) {
  const novas = [];
  let mexeu = 0;
  for (const f of estado.falas) {
    const pal = (f.palavras || []).filter((p) => String(p[2] || "").trim());
    if (pal.length <= maxPalavras) { novas.push(f); continue; }
    let bloco = [];
    const fechar = () => {
      if (!bloco.length) return;
      const texto = bloco.map((p) => String(p[2]).trim()).join(" ");
      novas.push(Object.assign(novaFala(bloco[0][0], bloco[bloco.length - 1][1], texto, "", bloco), { estrutural: true }));
      bloco = [];
    };
    pal.forEach((p) => {
      bloco.push(p);
      if (bloco.length >= maxPalavras || /[.!?,;:…]$/.test(String(p[2]).trim())) fechar();
    });
    fechar();
    mexeu++;
  }
  if (mexeu) estado.falas = novas;
  return mexeu;
}
async function aplicarRitmo(id, depoisDaTranscricao = false) {
  const r = RITMOS[id];
  if (!r) return;
  estado.ritmo = id;
  marcarRitmo();
  if (!depoisDaTranscricao) guardarParaDesfazer(`ritmo ${r.nome}`);
  restaurandoFoto = true;                       // um passo só no Ctrl+Z
  try {
    for (const [grupo, chave] of [["grupo-estilo", "estilo"], ["grupo-karaoke", "karaoke"], ["grupo-animacao", "animacao"]]) {
      const b = [...$(grupo).querySelectorAll("button")].find((x) => x.dataset.valor === r[chave]);
      if (b && estado[chave] !== r[chave]) selecionar(grupo, b, chave, r[chave]);
    }
    const info = estado.video?.info;
    const emPe = info?.altura > info?.largura;
    estado.posicaoMexida = true;
    definirPosicao(emPe ? r.posicao.emPe : r.posicao.deitado);   // margem segura do formato
    if (r.destaque) { estado.corDestaque = r.destaque; $("cor-destaque").value = r.destaque; atualizarCorDestaque(); }
  } finally { restaurandoFoto = false; }
  let extra = "";
  if (estado.falas.length) {
    if (r.palavras) {
      const n = reagruparEmBlocos(r.palavras);
      if (n) { renderizarFalas(); extra = ` ${plural(n, "fala foi dividida", "falas foram divididas")} em blocos de até ${r.palavras} palavras.`; }
    } else if (r.longas) {
      await dividirTodasLongas();
    }
  } else if (r.palavras) {
    extra = ` Quando a transcrição terminar, as falas viram blocos de até ${r.palavras} palavras.`;
  }
  const msg = `Ritmo ${r.nome}: ${ESTILO_NOME(r.estilo)}, ${r.karaoke === "desligado" ? "sem karaokê" : "palavra em destaque"}, entrada "${r.animacao}".${extra} Ctrl+Z desfaz.`;
  mostrarStatus(msg);
  registrar(msg);
}
/* ===================================== kit visual (.ggkit): a identidade do canal num arquivo só */
function coletarKit() {
  return {
    legenda: { estilo_id: estado.estilo, karaoke: estado.karaoke, animacao: estado.animacao,
               cor_destaque: estado.corDestaque, posicao: estado.posicao, ritmo: estado.ritmo || null },
    video: window.atelieVideo?.estadoKit?.() || undefined,
  };
}
function avisoKit(texto, erro = false) {
  if (estado.atelie === "video") window.atelieVideo?.status?.(texto, erro);
  else mostrarStatus(texto, erro);
}
async function salvarKit() {
  if (!api?.kit_exportar) return;
  const r = await api.kit_exportar(coletarKit());
  if (!r) return;
  if (r.problema) return avisar(r.problema.titulo, r.problema.mensagem, true, r.problema.dica);
  avisoKit(`Kit salvo: ${r.nome} (${r.partes.map((p) => (p === "video" ? "vídeo" : p)).join(" + ")}). Mande o arquivo para quem quiser usar a mesma identidade.`);
}
async function usarKit(caminho) {
  if (!api?.kit_importar) return;
  const r = await api.kit_importar(caminho || null);
  if (!r) return;
  if (r.problema) return avisar(r.problema.titulo, r.problema.mensagem, true, r.problema.dica);
  const L = r.legenda || {};
  if (r.estilos?.length) montarEstilos(r.estilos, L.estilo_id || estado.estilo);
  if (estado.falas.length) guardarParaDesfazer(`kit ${r.nome}`);
  restaurandoFoto = true;
  try {
    for (const [grupo, chave, valor] of [["grupo-estilo", "estilo", L.estilo_id], ["grupo-karaoke", "karaoke", L.karaoke], ["grupo-animacao", "animacao", L.animacao]]) {
      const b = valor && [...$(grupo).querySelectorAll("button")].find((x) => x.dataset.valor === valor);
      if (b && estado[chave] !== valor) selecionar(grupo, b, chave, valor);
    }
    if (L.posicao != null) { estado.posicaoMexida = true; definirPosicao(L.posicao); }
    if (L.cor_destaque) { estado.corDestaque = L.cor_destaque; $("cor-destaque").value = L.cor_destaque; atualizarCorDestaque(); }
  } finally { restaurandoFoto = false; }
  estado.ritmo = L.ritmo || null;                    // o ritmo fica escolhido (não redivide as falas sozinho)
  marcarRitmo();
  const noVideo = window.atelieVideo?.aplicarKit?.(r.video);
  avisoKit(`Kit "${r.nome}" aplicado: legenda${r.video && Object.keys(r.video).length ? (noVideo ? " e vídeo" : "; a cor e o ritmo do vídeo valem para o próximo vídeo aberto no ateliê de Vídeo") : ""}.`);
}
document.querySelectorAll("[data-kit]").forEach((b) => b.addEventListener("click", () => (b.dataset.kit === "salvar" ? salvarKit() : usarKit())));
window.usarKit = usarKit;

function marcarRitmo() {
  $("grupo-ritmo").querySelectorAll(".pilula").forEach((b) => b.classList.toggle("ativa", b.dataset.valor === estado.ritmo));
}
$("grupo-ritmo").querySelectorAll(".pilula").forEach((b) => b.addEventListener("click", () => aplicarRitmo(b.dataset.valor)));
function marcarPlataforma() {
  $("grupo-plataforma").querySelectorAll(".pilula").forEach((b) => b.classList.toggle("ativa", b.dataset.valor === estado.plataforma));
}
$("grupo-plataforma").querySelectorAll(".pilula").forEach((b) => b.addEventListener("click", () => aplicarPlataforma(b.dataset.valor)));

/* ===================================== prévia em outras telas (celular, computador, TV) */
// Tamanho no olho: o que importa é o ângulo. Uma tela de L cm a D cm ocupa o mesmo que
// L × 60 / D cm a 60 cm daqui. 1 cm ≈ 37,8 px de CSS.
const POLEGADA = 2.54, PX_CM = 37.8, AQUI_CM = 60;
const TELAS = [
  { id: "celular", nome: "Celular", diag: 6.5, prop: 19.5 / 9, dist: 35, desc: "6,5″ a 35 cm" },
  { id: "computador", nome: "Computador", diag: 24, prop: 16 / 9, dist: 60, desc: "24″ a 60 cm" },
  { id: "tv", nome: "TV", diag: 50, prop: 16 / 9, dist: 250, desc: "50″ a 2,5 m" },
];
let telasRelogio = null;
function medidasTela(t, propVideo) {
  const emPeVideo = propVideo < 1;
  // celular gira para o vídeo; computador e TV ficam deitados
  const deitada = t.id !== "celular" || !emPeVideo;
  const longo = t.diag * POLEGADA * Math.cos(Math.atan(1 / t.prop)), curto = longo / t.prop;
  const tw = deitada ? longo : curto, th = deitada ? curto : longo;
  let vw = tw, vh = tw / propVideo;
  if (vh > th) { vh = th; vw = th * propVideo; }
  return { tw, th, vw, vh, deitada };
}
function abrirTelas() {
  const info = estado.video?.info || {};
  const v = $("video");
  const larg = info.largura || v.videoWidth || 16, alt = info.altura || v.videoHeight || 9;
  const prop = larg / alt;
  const grade = $("telas-grade");
  grade.innerHTML = "";
  $("janela-telas").hidden = false;
  const medidas = TELAS.map((t) => ({ t, m: medidasTela(t, prop) }));
  const eq = (cm, t) => cm * AQUI_CM / t.dist * PX_CM;           // cm na tela → px aqui, no mesmo ângulo
  const larguraTotal = medidas.reduce((s, { t, m }) => s + eq(m.tw, t) + 30, 0);
  const alturaMax = Math.max(...medidas.map(({ t, m }) => eq(m.th, t)));
  const caixa = grade.clientWidth || 1100;
  const k = Math.min(1, (caixa - 20) / larguraTotal, (window.innerHeight * 0.58) / alturaMax);
  const e = estado.estilos[estado.estilo] || {};
  const freio = Math.min(1, Math.sqrt(prop / (16 / 9)));
  const emFracao = (e.tamanho || 60) * freio / 1080;                // tamanho da letra / altura do vídeo
  medidas.forEach(({ t, m }) => {
    const card = document.createElement("div");
    card.className = `tela-mock ${t.id}${m.deitada ? " deitado" : ""}`;
    const moldura = document.createElement("div");
    moldura.className = "tela-moldura";
    moldura.style.width = `${eq(m.tw, t) * k}px`; moldura.style.height = `${eq(m.th, t) * k}px`;
    const quadro = document.createElement("div");
    quadro.className = "tela-quadro";
    quadro.style.width = `${eq(m.vw, t) * k}px`; quadro.style.height = `${eq(m.vh, t) * k}px`;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(2, Math.round(eq(m.vw, t) * k)); canvas.height = Math.max(2, Math.round(eq(m.vh, t) * k));
    const viva = $("legenda-viva").cloneNode(true);
    viva.removeAttribute("id"); viva.querySelector("#legenda-texto")?.removeAttribute("id");
    quadro.append(canvas, viva);
    moldura.append(quadro);
    // a letra no olho, em minutos de arco (1° = 60′)
    const letraCm = emFracao * m.vh;
    const arco = Math.atan(letraCm / t.dist) * 180 / Math.PI * 60;
    const nota = arco >= 28 ? ["bom", "confortável"] : arco >= 20 ? ["medio", "dá para ler"] : ["ruim", "pequena demais"];
    const leg = document.createElement("p");
    leg.className = "tela-legenda";
    leg.innerHTML = `<b>${t.nome}</b>${t.desc}<br>letra: <span class="${nota[0]}">${nota[1]}</span>`;
    leg.title = `A letra ocupa uns ${arco.toFixed(0)}′ (minutos de arco) no olho. Acima de 28′ é confortável; abaixo de 20′ cansa.`;
    card.append(moldura, leg);
    grade.append(card);
  });
  $("telas-dica").textContent = k < 1 ? `Tudo reduzido para caber (${Math.round(k * 100)}%), mantendo a proporção entre as telas.` : "";
  atualizarTelas();
  clearInterval(telasRelogio);
  telasRelogio = setInterval(atualizarTelas, 120);
}
function atualizarTelas() {
  if ($("janela-telas").hidden) return clearInterval(telasRelogio);
  const v = $("video"), orig = $("legenda-texto"), vivaOrig = $("legenda-viva");
  document.querySelectorAll(".tela-quadro").forEach((q) => {
    const c = q.querySelector("canvas"), ctx = c.getContext("2d");
    try {
      if (v.videoWidth) ctx.drawImage(v, 0, 0, c.width, c.height);
      else { ctx.fillStyle = "#0e0c0b"; ctx.fillRect(0, 0, c.width, c.height); }
    } catch { /* sem imagem ainda */ }
    const viva = q.querySelector(".legenda-viva"), txt = viva.querySelector(".texto-legenda");
    viva.style.cssText = vivaOrig.style.cssText;
    txt.style.cssText = orig.style.cssText;
    txt.className = orig.className;
    if (txt.innerHTML !== orig.innerHTML) txt.innerHTML = orig.innerHTML;
  });
}
function fecharTelas() { $("janela-telas").hidden = true; clearInterval(telasRelogio); }
$("btn-telas").addEventListener("click", abrirTelas);
$("btn-fechar-telas").addEventListener("click", fecharTelas);
$("btn-telas-tocar").addEventListener("click", alternarPlay);
$("janela-telas").addEventListener("pointerdown", (e) => { if (e.target === $("janela-telas")) fecharTelas(); });
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("janela-telas").hidden) { e.stopPropagation(); fecharTelas(); }
}, true);

/* =================================================== 7. linha do tempo */
function desenharSegmentos() {
  const caixa = $("segmentos");
  const dur = duracaoDoPlayer();
  if (!dur) { caixa.innerHTML = ""; return; }
  caixa.innerHTML = "";
  for (const f of estado.falas) {
    const s = document.createElement("div");
    s.className = "segmento" + (f.el?.classList.contains("editada") ? " editada" : "");
    s.dataset.id = f.id;
    s.style.left = `${(f.inicio / dur) * 100}%`;
    s.style.width = `${(Math.max(0, f.fim - f.inicio) / dur) * 100}%`;
    s.title = f.texto.replace(/\n/g, " ");
    caixa.appendChild(s);
  }
}

(function prepararLinhaDoTempo() {
  const linha = $("linha-tempo");
  let arrastando = false;
  const irPara = (e) => {
    const v = $("video");
    const dur = duracaoDoPlayer();
    if (!dur || !v.src) return;
    const r = linha.getBoundingClientRect();
    v.currentTime = Math.min(dur, Math.max(0, ((e.clientX - r.left) / r.width) * dur));
    pararEm = null;
    atualizarRelogio();
  };
  linha.addEventListener("mousedown", (e) => {
    arrastando = true;
    irPara(e);
    // clicou num tracinho? seleciona a fala correspondente
    const seg = e.target.closest(".segmento");
    if (seg) {
      const f = estado.falas.find((x) => x.id === Number(seg.dataset.id));
      f?.el?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  });
  window.addEventListener("mousemove", (e) => { if (arrastando) irPara(e); });
  window.addEventListener("mouseup", () => (arrastando = false));
})();


/* ===================================== 8. avisos, placa de vídeo, abertura */
let timerAviso = null;
function avisar(titulo, texto, erro = false, dica = "") {
  const aviso = $("aviso");
  $("aviso-titulo").textContent = titulo;
  $("aviso-texto").textContent = texto;
  $("aviso-dica").textContent = dica;
  $("aviso-dica").hidden = !dica;
  $("aviso-acao").hidden = !erro;
  aviso.classList.toggle("erro", erro);
  // v2.5.1: aviso bom ("Transcrição finalizada", "Projeto salvo"…) vai para o canto de baixo, menor, e
  // não cobre a barra de cima; problema continua no alto e no centro, onde não passa despercebido
  aviso.classList.toggle("discreto", !erro && !dica);
  aviso.hidden = false;
  requestAnimationFrame(() => aviso.classList.add("visivel"));
  clearTimeout(timerAviso);
  timerAviso = setTimeout(fecharAviso, erro ? 14000 : dica ? 6000 : 4500);
}
function fecharAviso() {
  const aviso = $("aviso");
  aviso.classList.remove("visivel");
  setTimeout(() => { if (!aviso.classList.contains("visivel")) aviso.hidden = true; }, 450);
}
$("aviso").addEventListener("click", fecharAviso);
$("aviso-acao").addEventListener("click", (e) => { e.stopPropagation(); api?.abrir_diagnostico?.(); });
$("btn-diagnostico").addEventListener("click", () => api?.abrir_diagnostico?.());

function aplicarHardware(hw) {
  window.ggPlaca = hw || null;                      // o ateliê de Vídeo também usa (exportar pela placa)
  const pilula = [...$("grupo-saida").children].find((b) => b.dataset.valor === "gpu");
  if (!pilula) return;
  if (!hw) {
    pilula.textContent = "Procurando placa…";
    pilula.classList.add("procurando");
    return;
  }
  pilula.classList.remove("procurando");
  if (hw.tem_gpu) {
    pilula.textContent = hw.nome;
    pilula.title = `Usa a placa ${hw.nome} (${hw.fabricante}) para queimar a legenda mais rápido.`;
    pilula.dataset.indisponivel = "";
    registrar(`Placa de vídeo pronta para uso: ${hw.nome} (${hw.fabricante}).`);
  } else {
    pilula.textContent = "Placa indisponível";
    pilula.title = "Nenhuma placa compatível foi encontrada. Use a opção do processador.";
    pilula.dataset.indisponivel = "sim";
    pilula.disabled = true;
    if (estado.saida === "gpu") pilula.parentElement.querySelector('[data-valor="cpu"]').click();
    registrar(hw.placas && hw.placas.length
      ? `Placa encontrada (${hw.placas.join(", ")}), mas o FFmpeg não consegue usá-la. A queima usará o processador.`
      : "Nenhuma placa de vídeo compatível encontrada. A queima usará o processador.");
  }
  if (estado.fase === "transcrevendo" || estado.fase === "finalizando") pilula.disabled = true;
}

const ABERTURA_MINIMA = 1800;
const inicioAbertura = Date.now();
function fecharAbertura() {
  const resta = Math.max(0, ABERTURA_MINIMA - (Date.now() - inicioAbertura));
  setTimeout(() => {
    $("abertura").classList.add("saindo");
    mostrarMenu();                       // a logo sai e o menu de ateliês entra
    setTimeout(() => $("abertura")?.remove(), 800);
  }, resta);
}


/* ======================================================= menu de ateliês
   Cada cartão tem data-modo="..." . "legendas" é a página principal; qualquer
   outro modo abre a <section id="secao-MODO"> correspondente. */
const menu = $("menu");
const cartoesModo = () => [...menu.querySelectorAll(".cartao-modo")];
estado.atelie = null;

function mostrarMenu() {
  carregarRecentes();
  posicionarRecursos(null);
  document.querySelectorAll(".secao-atelie").forEach((sec) => (sec.hidden = true));
  menu.hidden = false;
  menu.classList.remove("saindo", "entrar", "pronto");
  void menu.offsetWidth;               // reinicia as animações de entrada
  menu.classList.add("entrar");
  document.body.classList.add("menu-aberto");
  setTimeout(() => menu.classList.add("pronto"), 1800);
  tutorialSozinho(2000);
  estado.atelie = null;
  setTimeout(() => cartoesModo()[0]?.focus({ preventScroll: true }), 900);
}

// o indicador de CPU/GPU/RAM: sempre no alto, à direita. No Vídeo e no editor de legendas ele
// entra na barra do topo (não cobre nada); no menu e na preparação fica solto no canto.
function posicionarRecursos(modo = estado.atelie) {
  const r = $("recursos");
  if (modo === "video") $("av-slot-recursos").appendChild(r);
  else if (modo === "legendas" && document.body.classList.contains("modo-editor")) $("leg-slot-recursos").appendChild(r);
  else if (r.parentElement !== document.body) document.body.insertBefore(r, document.body.firstChild);
}
function tutorialSozinho(ms) {
  const ensaio = !$("selo-ensaio").hidden && !location.search.includes("tutorial");
  if (!ensaio) setTimeout(() => window.ggTutorial?.primeiraVez(), ms);
}
function entrarNoAtelie(modo) {
  tutorialSozinho(1000);
  posicionarRecursos(modo);
  estado.atelie = modo;
  menu.classList.add("saindo");
  document.body.classList.remove("menu-aberto");
  setTimeout(() => { menu.hidden = true; }, 650);
  document.querySelectorAll(".secao-atelie").forEach((sec) => (sec.hidden = sec.id !== `secao-${modo}`));
  if (modo === "legendas") requestAnimationFrame(ajustarQuadro);
}

// Sair do Ateliê de Legendas para o menu, sem perder trabalho sem querer
async function voltarAoMenu() {
  if (["transcrevendo", "finalizando", "lote"].includes(estado.fase)) {
    avisar("Há um trabalho em andamento", "Espere terminar ou clique em Cancelar antes de voltar ao menu.");
    return;
  }
  const editadas = estado.falas.some((f) => f.el?.classList.contains("editada"));
  if (estado.fase === "revisar" && editadas &&
      !await perguntar("Voltar ao menu? A revisão continua aberta aqui; nada é perdido enquanto o programa estiver aberto.")) return;
  $("video").pause();
  mostrarMenu();
}

cartoesModo().forEach((cartao, i) => {
  cartao.addEventListener("click", () => entrarNoAtelie(cartao.dataset.modo));
  // a luz dourada segue o mouse dentro do cartão
  cartao.addEventListener("pointermove", (e) => {
    const r = cartao.getBoundingClientRect();
    cartao.style.setProperty("--mx", `${e.clientX - r.left}px`);
    cartao.style.setProperty("--my", `${e.clientY - r.top}px`);
  });
  cartao.addEventListener("pointerenter", () => cartao.focus({ preventScroll: true }));  // um destaque por vez
  cartao.addEventListener("focus", () => { cartao.style.setProperty("--mx", "50%"); cartao.style.setProperty("--my", "30%"); });
});

document.querySelectorAll("[data-voltar]").forEach((b) => b.addEventListener("click", mostrarMenu));
document.querySelectorAll("[data-ir]").forEach((b) => b.addEventListener("click", () => entrarNoAtelie(b.dataset.ir)));
$("btn-menu").addEventListener("click", voltarAoMenu);
$("btn-menu").addEventListener("dblclick", (e) => e.preventDefault());

// F11: tela cheia (vale em qualquer parte do programa)
window.addEventListener("keydown", (e) => {
  if (e.key === "F11") { e.preventDefault(); api?.alternar_tela_cheia?.(); }
}, true);

// teclado no menu: ← → escolhem, Enter abre, 1/2/3 atalho direto
window.addEventListener("keydown", (e) => {
  if (menu.hidden || menu.classList.contains("saindo")) {
    return;
  }
  const lista = cartoesModo();
  const atual = lista.indexOf(document.activeElement);
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    e.preventDefault();
    const passo = e.key === "ArrowRight" ? 1 : -1;
    lista[(Math.max(atual, 0) + passo + lista.length) % lista.length].focus();
  } else if (/^[1-9]$/.test(e.key) && lista[Number(e.key) - 1]) {
    lista[Number(e.key) - 1].click();
  }
}, true);

// poeira dourada flutuando no fundo
(function semearPoeira() {
  const caixa = $("menu-poeira");
  for (let i = 0; i < 26; i++) {
    const g = document.createElement("span");
    g.className = "grao-ouro";
    const tam = 1 + Math.random() * 2.4;
    Object.assign(g.style, {
      left: `${Math.random() * 100}%`, width: `${tam}px`, height: `${tam}px`,
      animationDuration: `${14 + Math.random() * 18}s`, animationDelay: `${-Math.random() * 30}s`,
    });
    g.style.setProperty("--deriva", `${(Math.random() - 0.5) * 120}px`);
    g.style.setProperty("--brilho", (0.25 + Math.random() * 0.55).toFixed(2));
    caixa.appendChild(g);
  }
})();


/* ======================================== gerenciador de modelos (janela) */
const AVALIACAO = { folga: "roda com folga", ok: "dá conta", pesado: "pesado neste PC" };
let modelosAtuais = [];

async function abrirModelos() {
  $("janela-modelos").hidden = false;
  await listarModelos();
}
async function listarModelos() {
  const r = await api.modelos_listar();
  modelosAtuais = r.modelos;
  $("modelos-memoria").textContent = `Memória do PC: ${String(r.memoria_gb).replace(".", ",")} GB`;
  const lista = $("lista-modelos");
  lista.innerHTML = "";
  for (const m of r.modelos) {
    const li = document.createElement("li");
    li.className = "modelo-linha" + (m.padrao ? " padrao" : "");
    li.dataset.id = m.id;
    const tempo = m.min_por_10min < 1 ? "menos de 1 min" : `~${String(Math.round(m.min_por_10min * 10) / 10).replace(".", ",")} min`;
    const tamanho = m.baixado ? `no PC: ${formatarMb(m.no_disco_mb)}` : `download: ~${formatarMb(m.tamanho_mb)}`;
    li.innerHTML = `
      <div class="titulo"><b>${m.nome}</b><span>${m.descricao}</span></div>
      <div class="dados">
        <span class="avaliacao ${m.avaliacao}">${AVALIACAO[m.avaliacao]}</span>
        <span title="Quanto tempo leva para transcrever um vídeo de 10 minutos">${tempo} por 10 min de vídeo ${m.medido ? "(medido)" : "(estimativa)"}</span>
        <span>${tamanho}</span>
      </div>
      <div class="acoes-modelo"></div>`;
    const acoes = li.querySelector(".acoes-modelo");
    if (m.baixado) {
      acoes.innerHTML = m.padrao
        ? `<span class="nota-sempre">padrão ${ICONE("certo")}</span>`
        : `<button class="botao-pequeno" data-acao="padrao">Usar como padrão</button>`;
      acoes.innerHTML += `<button class="botao-pequeno perigo" data-acao="remover">Remover</button>`;
    } else if (r.baixando === m.id) {
      mostrarBaixando(li, 0, 0);
    } else {
      acoes.innerHTML = `<button class="botao-pequeno dourado" data-acao="baixar" ${r.baixando ? "disabled" : ""}>Baixar</button>`;
    }
    acoes.addEventListener("click", (e) => acaoModelo(m, e.target.closest("button")?.dataset.acao));
    lista.appendChild(li);
  }
}
const formatarMb = (mb) => (mb >= 1000 ? `${String(Math.round(mb / 100) / 10).replace(".", ",")} GB` : `${mb} MB`);

function mostrarBaixando(li, valor, mb) {
  li.querySelector(".acoes-modelo").innerHTML = `<button class="botao-pequeno perigo" data-acao="cancelar">Cancelar</button>`;
  let barra = li.querySelector(".baixando");
  if (!barra) {
    barra = document.createElement("div");
    barra.className = "baixando";
    barra.innerHTML = `<span class="pct"></span><div class="trilho"><div class="barra"></div></div>`;
    li.appendChild(barra);
  }
  barra.querySelector(".pct").textContent = `Baixando… ${Math.round(valor * 100)}% (${formatarMb(mb)})`;
  barra.querySelector(".barra").style.width = `${Math.round(valor * 100)}%`;
}

async function acaoModelo(m, acao) {
  if (!acao) return;
  if (acao === "baixar") {
    if (await api.modelos_baixar(m.id)) {
      const li = $("lista-modelos").querySelector(`[data-id="${m.id}"]`);
      mostrarBaixando(li, 0, 0);
      $("lista-modelos").querySelectorAll('[data-acao="baixar"]').forEach((b) => (b.disabled = true));
    }
  } else if (acao === "cancelar") {
    api.modelos_cancelar();
  } else if (acao === "remover") {
    if (!await perguntar(`Remover o modelo ${m.nome}? Ele será baixado de novo se você voltar a usá-lo.`, { perigo: true, sim: "Remover" })) return;
    const r = await api.modelos_remover(m.id);
    if (!r.ok) avisar("Não foi possível remover", r.mensagem, true);
    await listarModelos();
    await atualizarModelosNaTela();
  } else if (acao === "padrao") {
    await api.modelos_padrao(m.id);
    await listarModelos();
    await atualizarModelosNaTela(m.id);
  }
}

// Refaz as pílulas de modelo (os baixados + o padrão)
async function atualizarModelosNaTela(selecionar = null) {
  const r = await api.modelos_listar();
  const padrao = r.modelos.find((m) => m.padrao)?.id;
  const alvo = selecionar || (r.na_tela.includes(estado.modelo) ? estado.modelo : padrao);
  montarGrupo("grupo-modelo", r.na_tela, "pilula",
    (v) => { const [n, d] = NOMES_MODELO[v] || [v, ""]; return `${n}<small>${d}</small>`; }, "modelo", alvo);
}

$("btn-modelos").addEventListener("click", abrirModelos);
$("btn-fechar-modelos").addEventListener("click", () => { $("janela-modelos").hidden = true; atualizarModelosNaTela(); });
$("janela-modelos").addEventListener("click", (e) => { if (e.target === $("janela-modelos")) $("btn-fechar-modelos").click(); });


/* =================================================== lote (vários vídeos) */
const ESTADOS_LOTE = { aguardando: "aguardando", processando: "processando", pronto: "pronto ✓", erro: "erro",
                       cancelado: "cancelado", pulado: "não processado", problema: "com problema" };

function desenharFila() {
  const lista = $("fila");
  lista.innerHTML = "";
  estado.lote.forEach((v, i) => {
    const li = document.createElement("li");
    li.className = `item-fila ${v.estado}`;
    const { largura, altura, duracao } = v.info || {};
    const detalhe = v.mensagem || [duracao ? tempoCurto(duracao) : "", largura ? `${largura}×${altura}` : ""].filter(Boolean).join(" · ");
    li.innerHTML = `<span class="nome"></span>
      <span class="selo">${v.estado === "pronto" ? `<button class="link" data-i="${i}">abrir pasta</button>` : ""}
        <span class="estado">${v.estado === "processando" ? `${Math.round((v.valor || 0) * 100)}%` : ESTADOS_LOTE[v.estado]}</span></span>
      <span class="detalhe"></span>
      <div class="mini-trilho"><div style="width:${Math.round((v.valor || 0) * 100)}%"></div></div>`;
    li.querySelector(".nome").textContent = v.nome;
    li.querySelector(".nome").title = v.caminho || v.nome;   // nome completo no tooltip (a tela trunca)
    li.querySelector(".detalhe").textContent = detalhe;
    if (estado.fase === "preparar") {                 // mudar a ordem e tirar da fila
      const mover = document.createElement("span");
      mover.className = "mover";
      [["cima", -1, "Subir"], ["baixo", 1, "Descer"], ["fechar", 0, "Tirar da fila"]].forEach(([rot, dir, tit]) => {
        const b = document.createElement("button");
        b.type = "button"; b.innerHTML = ICONE(rot); b.title = tit; b.setAttribute("aria-label", tit);
        b.addEventListener("click", () => {
          if (dir === 0) estado.lote.splice(i, 1);
          else if (estado.lote[i + dir]) [estado.lote[i], estado.lote[i + dir]] = [estado.lote[i + dir], estado.lote[i]];
          if (!estado.lote.length) return $("btn-lote-sair").click();
          desenharFila(); atualizarBotaoPrincipal();
        });
        mover.append(b);
      });
      li.querySelector(".selo").prepend(mover);
    }
    li.querySelector(".link")?.addEventListener("click", () => api.abrir_pasta_de(v.pasta || v.caminho));
    lista.appendChild(li);
  });
  const prontos = estado.lote.filter((v) => v.estado === "pronto").length;
  const total = estado.lote.reduce((s, v) => s + (v.info?.duracao || 0), 0);
  $("fila-resumo").textContent = `${plural(estado.lote.length, "vídeo", "vídeos")} · ${tempoCurto(total)} no total` +
    (prontos ? ` · ${prontos} pronto${prontos > 1 ? "s" : ""}` : "");
}

async function escolherLote(somar = false, prontos = null) {
  if (!api) return;
  const itens = prontos || await api.escolher_videos();
  if (!itens?.length) return;
  const novos = itens.map((v) => ({ ...v, estado: v.problema ? "problema" : "aguardando",
                                    mensagem: v.problema ? `${v.problema.titulo}. ${v.problema.dica || ""}` : "" }));
  // "+ adicionar": soma à fila (sem repetir o mesmo arquivo)
  estado.lote = somar && estado.modoLote ? [...estado.lote, ...novos.filter((n) => !estado.lote.some((v) => v.caminho === n.caminho))] : novos;
  estado.modoLote = true;
  $("fila-fim").hidden = true;
  desenharFila();
  mudarFase("preparar");
  atualizarDestino();
  const comProblema = estado.lote.filter((v) => v.problema).length;
  mostrarStatus(comProblema
    ? `${plural(itens.length, "vídeo", "vídeos")} na fila; ${comProblema} com problema (será pulado).`
    : "Escolha as opções e clique em Processar. Cada vídeo é transcrito e finalizado sozinho.");
}
$("btn-lote").addEventListener("click", () => escolherLote(false));
$("btn-lote-mais").addEventListener("click", () => escolherLote(true));
$("btn-lote-sair").addEventListener("click", () => {
  estado.modoLote = false; estado.lote = [];
  mudarFase("preparar"); atualizarDestino();
  mostrarStatus(estado.video ? "Pronto para escutar." : "Escolha um vídeo para começar.");
});

async function iniciarLote() {
  const validos = estado.lote.filter((v) => !v.problema);
  if (!validos.length) return mostrarStatus("Nenhum vídeo da fila pode ser processado.", true);
  estado.lote.forEach((v) => { if (!v.problema) Object.assign(v, { estado: "aguardando", mensagem: "", valor: 0 }); });
  estado.loteIndices = estado.lote.map((v, i) => (v.problema ? -1 : i)).filter((i) => i >= 0);
  desenharFila();
  progresso(0);
  mudarFase("lote");
  const ok = await api.processar_lote({
    videos: validos.map((v) => v.caminho), modelo: estado.modelo, idioma: estado.idioma,
    estilo: estado.estilo, saida: estado.saida, arquivos: [...estado.arquivos], destino: estado.destino,
    vocabulario: $("vocab-texto").value, animacao: estado.animacao,
    pular_existentes: $("lote-pular").checked, traduzir_para: $("lote-traduzir").value, ao_terminar: $("lote-fim").value,
    karaoke: estado.karaoke === "desligado" ? null : { modo: estado.karaoke, cor: $("cor-destaque").value }, posicao: estado.posicao,
  });
  if (!ok) mudarFase("preparar");
}
// Fase M: opções do lote
async function prepararOpcoesLote() {
  const sel = $("lote-traduzir");
  sel.innerHTML = '<option value="">não traduzir</option>' + Object.entries(IDIOMAS_TRAD).map(([k, n]) => `<option value="${k}">${n}</option>`).join("");
}
$("lote-traduzir").addEventListener("change", async (e) => {
  if (!e.target.value) return;
  const m = ((await api?.ia_situacao?.()) || []).find((x) => x.id === "traducao");
  if (m && !m.baixado) {
    if (!await perguntar(`Traduzir precisa do tradutor (~${m.mb} MB, uma vez só). Baixar agora?`, { sim: "Baixar" })) { e.target.value = ""; return; }
    mostrarStatus("Baixando o tradutor…");
    if (!(await api.ia_baixar("traducao", "traducao"))) { e.target.value = ""; return mostrarStatus("Já tem um trabalho de IA rodando.", true); }
    const r = await esperarTraducao("baixar:traducao");
    if (!r) { e.target.value = ""; return; }
    mostrarStatus("Tradutor pronto. Cada vídeo do lote também ganha um .srt traduzido.");
  }
});
$("lote-fim").addEventListener("change", (e) => {
  if (e.target.value === "desligar") mostrarStatus("No fim do lote o computador desliga em 2 minutos (dá para cancelar na tela).");
});
$("btn-lote-relatorio").addEventListener("click", () => estado.loteRelatorio && api?.abrir_pasta_de?.(estado.loteRelatorio));
$("btn-lote-repetir").addEventListener("click", () => {
  estado.lote = estado.lote.filter((v) => ["erro", "cancelado", "pulado"].includes(v.estado) && !v.mensagem?.startsWith("Já tinha"));
  estado.lote.forEach((v) => Object.assign(v, { estado: "aguardando", mensagem: "", valor: 0 }));
  $("fila-fim").hidden = true;
  desenharFila(); atualizarBotaoPrincipal();
  mostrarStatus(`${plural(estado.lote.length, "vídeo voltou", "vídeos voltaram")} para a fila. Clique em Processar.`);
});
$("btn-nao-desligar").addEventListener("click", async () => {
  await api?.cancelar_desligamento?.();
  $("lote-desligando").hidden = true;
  mostrarStatus("Desligamento cancelado.");
});


/* ============================================= 9. eventos do Python */
const app = {
  receber(evento) {
    if (evento.tipo.startsWith("edicao_")) return window.atelieVideo?.receber(evento);
    if (evento.tipo.startsWith("atualizacao_")) return receberAtualizacao(evento);
    switch (evento.tipo) {
      case "log": {
        registrar(evento.texto, evento.texto.startsWith("Erro"));
        const lang = evento.texto.match(/Idioma detectado\/ativo: (\w+)/);
        if (lang) { estado.idiomaDetectado = lang[1]; api?.ortografia_preparar?.(lang[1]); }
        break;
      }
      case "progresso":
        progresso(evento.valor);
        mostrarStatus(evento.status);
        etapaPeloStatus(evento.status);
        break;
      case "segmento":
        adicionarFala(evento.inicio, evento.fim, evento.texto, evento.palavras);
        break;
      case "transcrito":
        mudarFase("revisar");
        if (estado.ritmo && RITMOS[estado.ritmo]?.palavras) aplicarRitmo(estado.ritmo, true);   // escolhido antes de transcrever
        salvarRascunhoLegendas();
        mostrarStatus(evento.status);
        avisar("Transcrição finalizada", `${estado.falas.length} falas prontas para revisar.`);
        break;
      case "hardware":
        aplicarHardware(evento);
        break;
      case "recursos":
        mostrarRecursos(evento);
        break;
      case "onda":
        mostrarOnda(evento.url);
        break;
      case "soltos":
        receberSoltos(evento.arquivos || []);
        break;
      case "traducao":
        receberTraducao(evento);
        break;
      case "modelo": {
        const li = $("lista-modelos").querySelector(`[data-id="${evento.id}"]`);
        if (evento.estado === "progresso") { if (li) mostrarBaixando(li, evento.valor, evento.mb); }
        else {
          if (evento.estado === "erro") avisar("Download não concluído", evento.mensagem, true);
          if (evento.estado === "pronto") registrar(`Modelo ${evento.id} pronto para uso.`);
          if (!$("janela-modelos").hidden) listarModelos();
          atualizarModelosNaTela();
        }
        break;
      }
      case "lote_item": {
        const v = estado.lote[estado.loteIndices?.[evento.i] ?? evento.i];
        if (v) {
          Object.assign(v, { estado: evento.estado, mensagem: evento.mensagem || "", valor: evento.valor ?? v.valor, pasta: evento.pasta || v.pasta });
          desenharFila();
        }
        break;
      }
      case "fim_lote":
        mudarFase("preparar");
        desenharFila();
        estado.loteRelatorio = evento.relatorio;
        $("fila-fim").hidden = false;
        $("btn-lote-relatorio").hidden = !evento.relatorio;
        $("btn-lote-repetir").hidden = !estado.lote.some((v) => v.estado === "erro" || v.estado === "cancelado");
        $("lote-desligando").hidden = !evento.desligando;
        progresso(evento.cancelado ? 0 : 1);
        if (evento.cancelado) {
          mostrarStatus(`Lote cancelado: ${evento.prontos} de ${evento.total} prontos.`);
          avisar("Lote cancelado", `${evento.prontos} de ${evento.total} vídeos ficaram prontos.`);
        } else {
          const txt = `${evento.prontos} de ${evento.total} vídeos prontos${evento.erros ? ` · ${evento.erros} com erro` : ""}.`;
          mostrarStatus(`Lote finalizado: ${txt}`, !!evento.erros);
          avisar("Lote finalizado", txt + (evento.erros ? " Veja os detalhes na fila." : ""), !!evento.erros);
        }
        break;
      case "previa":
        if (evento.estado === "progresso") {
          mostrarAvisoPalco("Criando uma cópia leve só para a prévia…", evento.valor);
        } else if (evento.estado === "pronta") {
          mostrarAvisoPalco(null);
          carregarVideo(evento.url);
          registrar("Prévia pronta. O vídeo final continua saindo do arquivo original.");
        } else {
          mostrarAvisoPalco("Não foi possível mostrar este vídeo no player.<br>A transcrição e a queima continuam funcionando.");
        }
        break;
      case "fim":
        mostrarStatus(evento.status, evento.erro);
        if (estado.fase === "transcrevendo") {
          const etapaParou = estado.etapa;
          if (estado.falas.length) {
            // parou no meio (erro ou Cancelar): o que já foi transcrito NÃO se perde
            const ate = tempoCurto(estado.falas[estado.falas.length - 1].fim);
            const n = plural(estado.falas.length, "fala", "falas");
            mudarFase("revisar");
            salvarRascunhoLegendas();
            marcarEtapa("escuta", true);
            mostrarStatus(`Transcrição ${evento.cancelado ? "interrompida" : "incompleta"}: ${n} até ${ate}. Dá para revisar e finalizar o que já foi feito.`, !!evento.erro);
            registrar(`Mantidas ${n} transcritas até ${ate}.`);
            if (evento.cancelado) avisar("Transcrição interrompida", `${n} até ${ate} foram mantidas para revisão.`);
          } else {
            progresso(0);
            mudarFase("preparar");
          }
          if (evento.erro && !estado.falas.length) marcarEtapa(etapaParou, true);
        } else {
          mudarFase("revisar");
          if (!evento.erro && !evento.cancelado) marcarEtapa("concluido");
          if (evento.erro) marcarEtapa("final", true);
        }
        if (evento.erro) {
          document.querySelector('[data-aba="registro"]').click();
          avisar(evento.titulo || "Algo deu errado", evento.mensagem || evento.status, true, evento.dica || "");
        } else if (!evento.cancelado) {
          const lista = (evento.arquivos || []).join(" · ");
          if (evento.queimou) avisar("Queima finalizada", lista || "O vídeo legendado foi salvo ao lado do original.");
          else avisar("Arquivos salvos", lista || "Na pasta do vídeo.");
          $("btn-pasta").hidden = false;
        }
        break;
    }
  },
};
window.app = app;

/* ----- abas ----- */
document.querySelectorAll(".aba").forEach((aba) => {
  aba.addEventListener("click", () => {
    document.querySelectorAll(".aba").forEach((a) => a.classList.toggle("ativa", a === aba));
    $("painel-revisao").hidden = aba.dataset.aba !== "revisao";
    $("registro").hidden = aba.dataset.aba !== "registro";
    $("btn-diagnostico").hidden = aba.dataset.aba !== "registro";
  });
});

/* ----- botões principais ----- */
$("btn-video").addEventListener("click", async () => {
  if (!api) return mostrarStatus("Ainda preparando… tente de novo em um instante.");
  const video = await api.escolher_video();
  if (!video) return;
  aplicarVideoEscolhido(video);
});

// Também usado pelo ateliê de Vídeo ("Legendar este vídeo")
function aplicarVideoEscolhido(video, veioDoAtelieVideo = false) {
  if (veioDoAtelieVideo && estado.fase !== "preparar") {
    const v = $("video");
    v.pause(); v.removeAttribute("src"); v.load();
    mostrarAvisoPalco(null);
    limparFalas();
    progresso(0);
    estado.legendaAberta = null;
    mudarFase("preparar");
  }
  if (veioDoAtelieVideo && estado.modoLote) $("btn-lote-sair")?.click();
  estado.video = video;
  definirSoAudio(!!video.info?.so_audio, video);
  $("btn-video").classList.add("tem-video");
  $("video-nome").textContent = video.nome;
  $("btn-video").title = video.caminho || video.nome;   // nome comprido: o inteiro aparece ao passar o mouse
  $("btn-video").title = video.caminho || video.nome;   // nome completo no tooltip (a tela trunca)
  const { largura, altura } = video.info || {};
  $("video-caminho").textContent = largura ? `${video.caminho}  ·  ${largura}×${altura}`
    : video.info?.so_audio ? `${video.caminho}  ·  só áudio · ${tempoCurto(video.info.duracao || 0)}` : video.caminho;
  registrar(`Vídeo escolhido: ${video.nome}`);
  mostrarLegendaPronta(video.legenda);
  verificarAltura();
  atualizarDestino();
  if (veioDoAtelieVideo !== true) carregarRecentes();
  if (video.problema) {                 // o Python já percebeu um problema neste arquivo
    const p = video.problema;
    registrar(`${p.titulo}. ${p.mensagem}`, true);
    if (p.dica) registrar(`Dica: ${p.dica}`);
    mostrarStatus(p.titulo, true);
    avisar(p.titulo, p.mensagem, true, p.dica);
  } else {
    mostrarStatus(veioDoAtelieVideo === true ? "Vídeo editado pronto para escutar." : "Pronto para escutar.");
  }
}
window.aplicarVideoEscolhido = aplicarVideoEscolhido;

$("btn-principal").addEventListener("click", async () => {
  if (!api) return;
  if (estado.modoLote && estado.fase === "preparar") return iniciarLote();
  if (estado.fase === "preparar") {
    if (!estado.video) return mostrarStatus("Escolha um vídeo primeiro.", true);
    limparFalas();
    progresso(0);
    estado.criandoPrevia = false;
    estado.legendaAberta = null;
    mudarFase("transcrevendo");
    carregarVideo(estado.video.url);
    mostrarStatus("Começando…");
    const ok = await api.transcrever({ modelo: estado.modelo, idioma: estado.idioma, vocabulario: $("vocab-texto").value });
    if (!ok) mudarFase("preparar");

  } else if (estado.fase === "revisar") {
    $("video").pause();
    progresso(0);
    mudarFase("finalizando");
    const falas = estado.falas.map((f) => ({ inicio: f.inicio, fim: f.fim, texto: f.texto, palavras: f.palavras }));
    const karaoke = estado.karaoke === "desligado" ? null : { modo: estado.karaoke, cor: $("cor-destaque").value };
    const ok = await api.finalizar({
      falas, saida: estado.saida, estilo: estado.estilo, posicao: estado.posicao,
      arquivos: [...estado.arquivos], karaoke, destino: estado.destino, animacao: estado.animacao,
    });
    if (!ok) mudarFase("revisar");
  }
});

$("btn-cancelar").addEventListener("click", () => api && api.cancelar());
$("btn-pasta").addEventListener("click", () => api?.abrir_pasta && api.abrir_pasta());

$("btn-novo").addEventListener("click", async () => {
  const editadas = estado.falas.some((f) => f.el?.classList.contains("editada"));
  if (editadas && !await perguntar("Começar outro vídeo? As edições que ainda não foram finalizadas serão perdidas.")) return;
  const v = $("video");
  v.pause();
  v.removeAttribute("src");
  v.load();
  mostrarAvisoPalco(null);
  limparFalas();
  progresso(0);
  mostrarStatus("Escolha um vídeo para começar.");
  mudarFase("preparar");
  oferecerRascunhoLegendas();
});


/* ================================ legenda pronta: abrir .srt sem transcrever */
function mostrarLegendaPronta(nomeVizinha) {
  $("legenda-pronta").hidden = !estado.video;
  $("legenda-achada").hidden = !nomeVizinha;
  $("legenda-achada-nome").textContent = nomeVizinha || "";
  $("legenda-achada-nome").title = nomeVizinha || "";
}

async function abrirLegenda(vizinha) {
  if (!api?.abrir_legenda || !estado.video) return;
  const r = await api.abrir_legenda(vizinha);
  if (!r) return;
  if (r.problema) {
    mostrarStatus(r.problema.titulo, true);
    avisar(r.problema.titulo, r.problema.mensagem, true, r.problema.dica);
    return;
  }
  limparFalas();
  progresso(0);
  estado.criandoPrevia = false;
  carregarVideo(estado.video.url);
  estado.legendaAberta = r.nome;
  mudarFase("revisar");          // primeiro o editor aparece (as caixas de texto medem a altura certa)
  r.falas.forEach((f) => adicionarFala(f.inicio, f.fim, f.texto, f.palavras));
  salvarRascunhoLegendas();
  $("painel-revisao").scrollTop = 0;
  registrar(`Legenda aberta: ${r.nome} (${plural(r.falas.length, "fala", "falas")}). Nada foi transcrito.`);
  mostrarStatus(`${r.nome} aberta no editor. Revise e finalize.`);
  avisar("Legenda aberta", `${plural(r.falas.length, "fala pronta", "falas prontas")} para revisar.`);
  if (r.depois_do_fim) {
    const txt = `${plural(r.depois_do_fim, "fala começa", "falas começam")} depois do fim do vídeo. ` +
                "Talvez a legenda seja de outro vídeo, ou precise da sincronia geral.";
    registrar(txt, true);
    avisar("Confira a sincronia", txt, true);
  }
}
$("btn-legenda-achada").addEventListener("click", () => abrirLegenda(true));
$("btn-abrir-legenda").addEventListener("click", () => abrirLegenda(false));


/* ================================================ desempenho: indicador e modo leve */
let desempenho = null;
function aplicarDesempenho(d) {
  desempenho = d;
  document.body.classList.toggle("modo-leve", d.efetivo === "leve");
  $("recursos").hidden = false;
  document.body.classList.toggle("so-engrenagem", !d.indicador);
  for (const [id, chave] of [["desempenho-modo", "modo"], ["desempenho-proxy", "proxy"]])
    $(id).querySelectorAll(".pilula").forEach((b) => b.classList.toggle("ativa", b.dataset.valor === d[chave]));
  $("desempenho-indicador").checked = d.indicador;
  const m = d.maquina || {};
  $("desempenho-maquina").textContent = `Este computador: ${m.nucleos || "?"} núcleos · ${String(m.ram_gb || "?").replace(".", ",")} GB de RAM.`;
  $("desempenho-nota-modo").textContent = d.modo === "auto"
    ? `Automático escolhe Leve com 4 núcleos ou 8 GB de RAM (ou menos). Aqui: ${d.efetivo === "leve" ? "Leve" : "Normal"}.`
    : d.modo === "leve" ? "Leve: menos animações, prévia da tela verde mais simples, indicador mais lento e cópia leve para vídeos acima de 720p."
    : "Normal: tudo ligado. A exportação é igual nos dois modos.";
  $("desempenho-efetivo").textContent = d.efetivo === "leve" ? "Modo leve ativo" : "Modo normal ativo";
}
async function iniciarDesempenho() {
  const d = await api?.desempenho_ler?.();
  if (d) aplicarDesempenho(d);
}
async function mudarDesempenho(novo) {
  const d = await api?.desempenho_salvar?.(novo);
  if (d) aplicarDesempenho(d);
}
for (const [id, chave] of [["desempenho-modo", "modo"], ["desempenho-proxy", "proxy"]])
  $(id).querySelectorAll(".pilula").forEach((b) => b.addEventListener("click", () => mudarDesempenho({ [chave]: b.dataset.valor })));
$("desempenho-indicador").addEventListener("change", (e) => mudarDesempenho({ indicador: e.target.checked }));
$("btn-desempenho").addEventListener("click", () => { $("janela-desempenho").hidden = false; });
$("btn-fechar-desempenho").addEventListener("click", () => { $("janela-desempenho").hidden = true; });
$("janela-desempenho").addEventListener("pointerdown", (e) => { if (e.target === $("janela-desempenho")) $("janela-desempenho").hidden = true; });
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("janela-desempenho").hidden) { e.stopPropagation(); $("janela-desempenho").hidden = true; }
}, true);
function mostrarRecursos(r) {
  for (const k of ["cpu", "gpu", "ram"]) {
    const el = document.querySelector(`#recursos [data-r="${k}"]`);
    const v = r[k];
    el.querySelector("b").textContent = v == null ? "—" : `${v}%`;
    el.classList.toggle("alto", v != null && v >= 75 && v < 92);
    el.classList.toggle("muito", v != null && v >= 92);
  }
}

/* ================================================ traduzir a legenda (Fase L, IA no seu computador) */
const IDIOMAS_TRAD = { pt: "Português", en: "Inglês", es: "Espanhol", fr: "Francês", de: "Alemão", it: "Italiano",
  ja: "Japonês", ko: "Coreano", zh: "Chinês", ru: "Russo", ar: "Árabe", hi: "Hindi", nl: "Holandês", pl: "Polonês", tr: "Turco" };
const trad = { modo: "srt", rodando: false, falas: null };
function abrirTraducao() {
  if (!estado.falas.length) return mostrarStatus("Abra ou transcreva uma legenda primeiro.", true);
  for (const id of ["trad-origem", "trad-destino"]) {
    $(id).innerHTML = Object.entries(IDIOMAS_TRAD).map(([k, n]) => `<option value="${k}">${n}</option>`).join("");
  }
  const origem = idiomaDaRevisao();
  $("trad-origem").value = IDIOMAS_TRAD[origem] ? origem : "pt";
  $("trad-destino").value = origem === "en" ? "pt" : "en";
  $("trad-estado").textContent = "";
  $("trad-trilho").hidden = true;
  $("janela-traduzir").hidden = false;
  api?.ia_situacao?.().then((l) => {
    const m = (l || []).find((x) => x.id === "traducao");
    $("trad-modelo").textContent = m && !m.baixado ? `Na primeira vez baixa o tradutor (~${m.mb} MB).` : "";
  });
}
$("trad-modo").querySelectorAll(".pilula").forEach((b) => b.addEventListener("click", () => {
  trad.modo = b.dataset.valor;
  $("trad-modo").querySelectorAll(".pilula").forEach((x) => x.classList.toggle("ativa", x === b));
}));
async function traduzirAgora() {
  if (trad.rodando) return;
  const origem = $("trad-origem").value, destino = $("trad-destino").value;
  if (origem === destino) return ($("trad-estado").textContent = "Escolha dois idiomas diferentes.");
  const lista = (await api?.ia_situacao?.()) || [];
  const m = lista.find((x) => x.id === "traducao");
  if (!m) return ($("trad-estado").textContent = "A tradução não está disponível nesta versão.");
  trad.rodando = true;
  $("trad-ir").disabled = true;
  $("trad-trilho").hidden = false;
  try {
    if (!m.baixado) {
      $("trad-estado").textContent = `Baixando o tradutor (~${m.mb} MB, uma vez só)…`;
      if (!(await api.ia_baixar("traducao", "traducao"))) throw new Error("ocupado");
      const r = await esperarTraducao("baixar:traducao");
      if (!r) return;
    }
    trad.falas = estado.falas.map((f) => ({ inicio: f.inicio, fim: f.fim, texto: f.texto }));
    $("trad-estado").textContent = "Traduzindo…";
    if (!(await api.ia_traduzir(trad.falas.map((f) => f.texto.replace(/\*/g, "")), origem, destino))) throw new Error("ocupado");
    const r = await esperarTraducao("traduzir");
    if (!r) return;
    const textos = r.resultado;
    if (trad.modo === "trocar") {
      guardarParaDesfazer(`tradução para ${IDIOMAS_TRAD[destino]}`);
      estado.falas.forEach((f, i) => { if (textos[i] != null) f.texto = textos[i]; });
      estado.idiomaDetectado = destino;
      renderizarFalas();
      estado.falas.forEach((f) => ajustarFala(f));
      $("trad-estado").textContent = `Pronto em ${r.segundos} s. As falas agora estão em ${IDIOMAS_TRAD[destino]} (Ctrl+Z volta).`;
    } else {
      const s = await api.legendas_salvar_traducao(trad.falas.map((f, i) => ({ ...f, texto: textos[i] ?? "" })), destino);
      $("trad-estado").textContent = s ? `Pronto em ${r.segundos} s: ${s.nome} salvo ao lado do vídeo.` : "Não consegui salvar.";
      if (s) registrar(`Tradução salva: ${s.nome}`);
    }
  } catch (erro) {
    $("trad-estado").textContent = String(erro?.message) === "ocupado" ? "Já tem um trabalho de IA rodando. Espere terminar." : String(erro?.message || erro);
  } finally {
    trad.rodando = false;
    $("trad-ir").disabled = false;
  }
}
const tradEspera = new Map();
function esperarTraducao(tarefa) { return new Promise((res) => tradEspera.set(tarefa, res)); }
function receberTraducao(e) {
  if (e.etapa === "progresso") { $("trad-barra").style.width = `${Math.round(e.valor * 100)}%`; return; }
  const res = tradEspera.get(e.tarefa);
  tradEspera.delete(e.tarefa);
  if (!e.ok) $("trad-estado").textContent = e.cancelado ? "Cancelado." : `${e.problema?.titulo || "Algo deu errado"}: ${e.problema?.mensagem || ""}`;
  res?.(e.ok ? e : null);
}
$("btn-traduzir").addEventListener("click", abrirTraducao);
$("trad-ir").addEventListener("click", traduzirAgora);
$("trad-fechar").addEventListener("click", () => { if (trad.rodando) api?.ia_cancelar?.(); $("janela-traduzir").hidden = true; });

/* ================================================ Fase M: versão, atualizações e plugins */
async function iniciarFaseM() {
  prepararOpcoesLote();
  $("menu-versao").textContent = (await api?.versao?.()) || "";
  setTimeout(() => verificarAtualizacao(false), 4000);   // em segundo plano, sem atrasar a abertura
}
let atualizacao = null;
async function verificarAtualizacao(forcar) {
  const r = await api?.atualizacao_verificar?.(forcar);
  if (!r) return;
  atualizacao = r;
  $("menu-atualizacao").hidden = !r.nova;
  if (r.nova) {
    // instalável por aqui (o .exe/.deb oficial, programa instalado): "Atualizar agora"; senão, só o navegador
    $("atu-agora").hidden = !r.instalavel;
    $("atu-baixar").hidden = !!r.instalavel;
    $("atu-navegador").hidden = !r.instalavel;
    $("atu-versao").textContent = `GG-TIC ${r.versao}${r.data ? ` · ${r.data}` : ""}${r.obrigatoria ? " · recomendada" : ""}`;
    $("atu-notas").textContent = r.notas || "";
  } else if (forcar) {
    avisar(r.configurado ? (r.erro ? "Não deu para verificar" : "Você já tem a versão mais nova") : "Atualizações não configuradas",
      r.erro || (r.configurado ? `GG-TIC ${r.atual}.` : "O endereço do site ainda não foi definido (ATUALIZACAO_URL em legendas/config.py)."), !!r.erro);
  }
}
$("btn-atualizar").addEventListener("click", () => verificarAtualizacao(true));
$("atu-baixar").addEventListener("click", () => atualizacao?.url && api?.abrir_link?.(atualizacao.url));
$("atu-depois").addEventListener("click", () => ($("menu-atualizacao").hidden = true));
$("atu-navegador").addEventListener("click", () => atualizacao?.url && api?.abrir_link?.(atualizacao.url));
// ---- "Atualizar agora": baixa aqui dentro, confere o SHA-256 e instala com um clique
const MB = (b) => (b / 1048576).toFixed(b > 104857600 ? 0 : 1).replace(".", ",");
function estadoAtu(fase) {                     // "aviso" | "baixando" | "pronta"
  const caixa = $("menu-atualizacao");
  caixa.dataset.fase = fase;
  ["atu-agora", "atu-depois", "atu-pular", "atu-navegador"].forEach((id) => ($(id).hidden = fase !== "aviso" || (id === "atu-navegador" && !atualizacao?.instalavel) || (id === "atu-agora" && !atualizacao?.instalavel)));
  $("atu-baixar").hidden = fase !== "aviso" || !!atualizacao?.instalavel;
  $("atu-andamento").hidden = fase !== "baixando";
  $("atu-pronta").hidden = fase !== "pronta";
}
$("atu-agora").addEventListener("click", async () => {
  $("atu-barra").style.width = "0%"; $("atu-quanto").textContent = "Começando o download…";
  estadoAtu("baixando");
  const r = await api?.atualizacao_baixar?.();
  if (!r?.ok) { estadoAtu("aviso"); avisar("Não deu para atualizar por aqui", r?.erro || "Use “baixar pelo navegador”.", true); }
});
$("atu-cancelar").addEventListener("click", () => api?.atualizacao_cancelar?.());
$("atu-depois2").addEventListener("click", () => { $("menu-atualizacao").hidden = true; estadoAtu("aviso"); });
$("atu-instalar").addEventListener("click", async () => {
  const video = window.atelieVideo?._ev;
  const aviso = video?.naoSalvo ? "\n\nO projeto de vídeo tem mudanças não salvas: salve antes, ou elas se perdem." : "";
  if (!await perguntar(`O GG-TIC vai fechar, instalar a versão ${atualizacao?.versao || "nova"} e abrir de novo sozinho.${aviso}\n\nContinuar?`)) return;
  $("atu-pronta-texto").textContent = "Instalando… o GG-TIC fecha e abre de novo em instantes.";
  $("atu-instalar").disabled = true;
  const r = await api?.atualizacao_instalar?.();
  $("atu-instalar").disabled = false;
  if (!r?.ok) { $("atu-pronta-texto").textContent = "Baixada e conferida."; return avisar("Ainda não deu para instalar", r?.erro || "", true); }
  if (r.reabrir) { $("atu-pronta-texto").textContent = `Pronto: a versão ${atualizacao?.versao} foi instalada. Feche e abra o GG-TIC para usar.`; $("atu-instalar").hidden = true; }
  else if (r.manual) $("atu-pronta-texto").textContent = "Abri o instalador do sistema: confirme lá e depois abra o GG-TIC de novo.";
});
function receberAtualizacao(e) {
  if (e.tipo === "atualizacao_progresso") {
    const pc = e.total ? Math.min(100, (e.feito / e.total) * 100) : 0;
    $("atu-barra").style.width = `${pc.toFixed(1)}%`;
    $("atu-quanto").textContent = e.total ? `${MB(e.feito)} de ${MB(e.total)} MB` : `${MB(e.feito)} MB`;
  } else if (e.tipo === "atualizacao_pronta") {
    if (e.ok) { $("atu-pronta-texto").textContent = `Versão ${e.versao} baixada e conferida (SHA-256).`; $("atu-instalar").hidden = false; estadoAtu("pronta"); }
    else { estadoAtu("aviso"); if (!e.cancelado) avisar("O download não terminou", e.erro || "", true); }
  }
}
$("atu-pular").addEventListener("click", () => { api?.atualizacao_pular?.(atualizacao?.versao); $("menu-atualizacao").hidden = true; });

/* ======================================================= sobre e apoio ao projeto */
const SOBRE_ENSAIO = { versao: "2.5.1", autor: "Daniel Alves Fernandes · GGPD", licenca: "GPL-3.0",
  site: "https://ggpd.com.br/gg-tic", codigo: "https://github.com/srfernandes777-pixel/gg-tic",
  doacao: "https://link.mercadopago.com.br/apoieggpdeducacao", atualizacao_auto: true };
let sobre = SOBRE_ENSAIO;
async function abrirSobre() {
  sobre = (await api?.sobre?.()) || SOBRE_ENSAIO;
  $("sobre-versao").textContent = `versão ${sobre.versao}`;
  $("sobre-autor").textContent = sobre.autor;
  $("sobre-auto").checked = sobre.atualizacao_auto !== false;
  $("janela-sobre").hidden = false;
}
async function doar() {
  const url = (await api?.sobre?.())?.doacao || SOBRE_ENSAIO.doacao;
  if (api?.abrir_link) api.abrir_link(url); else window.open(url, "_blank", "noopener");
}
$("btn-sobre").addEventListener("click", abrirSobre);
$("btn-apoiar").addEventListener("click", doar);
$("sobre-doar").addEventListener("click", doar);
$("sobre-codigo").addEventListener("click", () => api?.abrir_link?.(sobre.codigo));
$("sobre-site").addEventListener("click", () => api?.abrir_link?.(sobre.site));
$("sobre-auto").addEventListener("change", async (e) => {
  const ligado = await api?.sobre_atualizacao_auto?.(e.target.checked);
  if (typeof ligado === "boolean") e.target.checked = ligado;
});
document.querySelectorAll("#janela-sobre [data-documento]").forEach((b) => b.addEventListener("click", async () => {
  const ok = await api?.abrir_documento?.(b.dataset.documento);
  if (ok === false) avisar("Arquivo não encontrado", "Os textos da licença ficam na pasta do programa e no site.", true);
}));
$("sobre-fechar").addEventListener("click", () => ($("janela-sobre").hidden = true));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("janela-sobre").hidden) { e.stopPropagation(); $("janela-sobre").hidden = true; }
}, true);
$("janela-sobre").addEventListener("pointerdown", (e) => { if (e.target === $("janela-sobre")) $("janela-sobre").hidden = true; });

async function abrirPlugins() {
  desenharPlugins((await api?.plugins_listar?.()) || []);
  $("janela-plugins").hidden = false;
}
function desenharPlugins(lista) {
  const ol = $("plugins-lista");
  ol.innerHTML = lista.length ? "" : '<li class="plugins-vazio">Nenhum plugin ainda. Instale um arquivo .ggplugin ou clique em "criar um exemplo" para ver como é.</li>';
  lista.forEach((p) => {
    const li = document.createElement("li");
    li.className = p.ativo ? "" : "desligado";
    li.innerHTML = `<div><b></b> <small class="pl-ver"></small><br><small class="pl-desc"></small></div><div class="pl-acoes"></div><div class="pl-contrib"></div>`;
    li.querySelector("b").textContent = p.nome;
    li.querySelector(".pl-ver").textContent = [p.versao && `v${p.versao}`, p.autor && `por ${p.autor}`].filter(Boolean).join(" · ");
    li.querySelector(".pl-desc").textContent = p.descricao;
    const c = p.contribui, partes = [];
    if (c.estilos) partes.push(`${c.estilos} estilo${c.estilos > 1 ? "s" : ""} (na Biblioteca)`);
    if (c.tons) partes.push(`${c.tons} ${c.tons > 1 ? "tons" : "tom"} de cor (aba Cor)`);
    if (c.presets) partes.push(`${c.presets} preset${c.presets > 1 ? "s" : ""} de exportação`);
    if (c.vocabularios) partes.push(`${c.vocabularios} lista${c.vocabularios > 1 ? "s" : ""} de vocabulário`);
    li.querySelector(".pl-contrib").textContent = partes.join(" · ") || "não traz nada além de código";
    const ac = li.querySelector(".pl-acoes");
    const chave = document.createElement("label");
    chave.className = "av-chave";
    chave.innerHTML = `<input type="checkbox" ${p.ativo ? "checked" : ""}><span></span>ligado`;
    chave.querySelector("input").addEventListener("change", async (e) => { desenharPlugins(await api.plugins_ligar(p.id, e.target.checked)); avisarRecarregar(); });
    const tirar = document.createElement("button");
    tirar.type = "button"; tirar.className = "link"; tirar.textContent = "remover";
    tirar.addEventListener("click", async () => { if (await perguntar(`Remover o plugin "${p.nome}"?`, { perigo: true, sim: "Remover" })) { desenharPlugins(await api.plugins_remover(p.id)); avisarRecarregar(); } });
    ac.append(chave, tirar);
    if (p.tem_codigo) {
      const cod = document.createElement("div");
      cod.className = "pl-codigo";
      cod.innerHTML = p.codigo_permitido
        ? `${ICONE("aviso")} O código deste plugin está <b>permitido</b>. <button class="link" type="button">bloquear</button>`
        : `Este plugin tem código (plugin.py), que está bloqueado. <button class="link" type="button">permitir…</button>`;
      cod.querySelector("button").addEventListener("click", async () => {
        if (!p.codigo_permitido && !await perguntar(`O código de "${p.nome}" vai rodar no seu computador com as mesmas permissões do GG-TIC ` +
            `(pode ler e gravar arquivos). Só permita se você confia em quem fez.\n\nPermitir?`)) return;
        desenharPlugins(await api.plugins_permitir_codigo(p.id, !p.codigo_permitido));
      });
      li.append(cod);
    }
    ol.append(li);
  });
}
function avisarRecarregar() {
  mostrarStatus("Plugins mudaram: estilos e vocabulários já valem; tons e presets aparecem ao reabrir o ateliê de Vídeo.");
  window.atelieVideo?.aoConectar?.();
  carregarVocabulario();
}
$("btn-plugins").addEventListener("click", abrirPlugins);
$("plugins-fechar").addEventListener("click", () => ($("janela-plugins").hidden = true));
$("plugins-pasta").addEventListener("click", () => api?.plugins_abrir_pasta?.());
$("plugins-exemplo").addEventListener("click", async () => { desenharPlugins(await api.plugins_exemplo()); avisarRecarregar(); });
$("plugins-instalar").addEventListener("click", async () => {
  const r = await api?.plugins_instalar?.();
  if (!r) return;
  if (r.problema) return avisar(r.problema.titulo, r.problema.mensagem, true);
  desenharPlugins(r.plugins);
  avisarRecarregar();
  avisar("Plugin instalado", `${r.plugin.nome} ${r.plugin.versao}`);
});
$("janela-plugins").addEventListener("pointerdown", (e) => { if (e.target === $("janela-plugins")) $("janela-plugins").hidden = true; });

/* ================================================ recentes (no menu) */
const ROTULO_RECENTE = { projeto: [ICONE("projeto"), "Projeto de vídeo"], legendas: [ICONE("legendas"), "Legendas"], video: [ICONE("video"), "Vídeo editado"] };
async function carregarRecentes() {
  const lista = (await api?.recentes_listar?.()) || [];
  desenharRecentes(lista);
}
let recentesAtuais = [];
function desenharRecentes(lista) {
  recentesAtuais = lista;
  const sec = $("menu-recentes");
  sec.classList.toggle("vazio", !lista.length);          // sem trabalhos: o lugar fica reservado (os cartões não pulam)
  $("rec-total").textContent = lista.length ? `· ${lista.length}` : "";
  const u = lista[0];
  $("rec-ultimo").textContent = u ? `Último: ${u.nome} · ${u.quando.slice(8, 10)}/${u.quando.slice(5, 7)} ${u.quando.slice(11)}` : "";
  // até 3 capas em leque; sem capa, um quadrinho com o ícone do tipo
  const capas = $("rec-capas");
  capas.innerHTML = "";
  lista.slice(0, 3).forEach((r, n) => {
    const el = document.createElement("span");
    el.className = `rec-capa c${n}`;
    if (r.miniatura) el.style.backgroundImage = `url("${r.miniatura}")`;
    else el.innerHTML = (ROTULO_RECENTE[r.tipo] || ["•"])[0];
    capas.appendChild(el);
  });
}
function caberRecentes() {}


/* ============================ biblioteca: todos os trabalhos */
const bib = { itens: [], filtro: "todos", foco: 0, pasta: "" };
const dataCurta = (q) => (q ? `${q.slice(8, 10)}/${q.slice(5, 7)}/${q.slice(2, 4)} ${q.slice(11)}` : "");
async function abrirBiblioteca() {
  const r = (await api?.biblioteca_listar?.()) || { itens: recentesAtuais, pasta_projetos: "" };
  bib.itens = r.itens || []; bib.pasta = r.pasta_projetos || "";
  bib.foco = 0;
  $("janela-trabalhos").hidden = false;
  $("bib-busca").value = "";
  desenharTrabalhos();
  setTimeout(() => $("bib-busca").focus(), 30);
}
function fecharBiblioteca() { $("janela-trabalhos").hidden = true; $("rec-todos").focus?.(); }
function itensVisiveis() {
  const q = $("bib-busca").value.trim().toLowerCase();
  const semAcento = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const qq = semAcento(q);
  let l = bib.itens.filter((i) => (bib.filtro === "todos" || i.tipo === bib.filtro)
    && (!qq || semAcento(`${i.nome} ${i.pasta || ""}`.toLowerCase()).includes(qq)));
  if ($("bib-ordem").value === "nome") l = [...l].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  else l = [...l].sort((a, b) => (b.quando || "").localeCompare(a.quando || ""));
  return l;
}
function desenharTrabalhos() {
  const l = itensVisiveis();
  const ul = $("bib-lista");
  ul.innerHTML = "";
  bib.foco = Math.min(bib.foco, Math.max(0, l.length - 1));
  const n = { projeto: 0, legendas: 0, video: 0 };
  bib.itens.forEach((i) => (n[i.tipo] = (n[i.tipo] || 0) + 1));
  $("bib-sub").textContent = `${plural(bib.itens.length, "trabalho", "trabalhos")} · ${plural(n.projeto, "projeto", "projetos")}, `
    + `${plural(n.legendas, "legenda", "legendas")}, ${plural(n.video, "vídeo editado", "vídeos editados")}`;
  document.querySelectorAll(".bib-filtros button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.filtro === bib.filtro)));
  l.forEach((it, k) => {
    const [ic, rot] = ROTULO_RECENTE[it.tipo] || ["•", ""];
    const li = document.createElement("li");
    li.className = "bib-item" + (k === bib.foco ? " foco" : "");
    li.setAttribute("role", "option");
    li.setAttribute("aria-selected", String(k === bib.foco));
    li.innerHTML = `<span class="bib-capa${it.miniatura ? " com-imagem" : ""}" aria-hidden="true">${it.miniatura ? "" : ic}</span><span class="bib-nome"><b></b><small></small></span>`
      + `<span class="bib-quando"></span><span class="bib-acoes">`
      + `<button type="button" class="botao-pequeno dourado" data-a="abrir">Abrir</button>`
      + `<button type="button" class="link" data-a="pasta">mostrar na pasta</button>`
      + (it.da_pasta ? "" : `<button type="button" class="rec-tirar" data-a="tirar" title="Tirar da lista (o arquivo continua no computador)" aria-label="Tirar da lista">${ICONE("fechar")}</button>`)
      + `</span>`;
    if (it.miniatura) li.querySelector(".bib-capa").style.backgroundImage = `url("${it.miniatura}")`;
    li.querySelector("b").textContent = it.nome;
    li.querySelector("small").textContent = `${rot}${it.da_pasta ? " · na pasta de projetos" : ""} · ${it.pasta || ""}`;
    li.querySelector(".bib-quando").textContent = dataCurta(it.quando);
    li.title = it.caminho;
    li.addEventListener("dblclick", () => abrirDaBiblioteca(it));
    li.addEventListener("click", (e) => {
      const a = e.target.closest("[data-a]")?.dataset.a;
      if (a === "abrir") abrirDaBiblioteca(it);
      else if (a === "pasta") api?.recentes_mostrar?.(it.caminho);
      else if (a === "tirar") tirarDaBiblioteca(it);
      else { bib.foco = k; desenharTrabalhos(); }
    });
    ul.appendChild(li);
  });
  const vazio = $("bib-vazio");
  vazio.hidden = l.length > 0;
  vazio.textContent = bib.itens.length ? "Nada encontrado com essa busca." : "Ainda não há trabalhos. Abra um vídeo num dos ateliês para começar.";
  ul.querySelector(".foco")?.scrollIntoView({ block: "nearest" });
}
function abrirDaBiblioteca(it) { fecharBiblioteca(); abrirRecente(it); }
async function tirarDaBiblioteca(it) {
  desenharRecentes((await api?.recentes_remover?.(it.caminho)) || []);
  bib.itens = bib.itens.filter((x) => x !== it);
  desenharTrabalhos();
  if (it.tipo !== "legendas") window.atelieVideo?.tirouDaLista(it.caminho);     // se estava aberto no ateliê, fecha
}
$("rec-todos").addEventListener("click", abrirBiblioteca);
$("bib-fechar").addEventListener("click", fecharBiblioteca);
$("bib-pasta").addEventListener("click", () => api?.autosalvar_abrir_pasta?.());
$("bib-busca").addEventListener("input", () => { bib.foco = 0; desenharTrabalhos(); });
$("bib-ordem").addEventListener("change", desenharTrabalhos);
document.querySelectorAll(".bib-filtros button").forEach((b) => b.addEventListener("click", () => { bib.filtro = b.dataset.filtro; bib.foco = 0; desenharTrabalhos(); }));
$("janela-trabalhos").addEventListener("pointerdown", (e) => { if (e.target === $("janela-trabalhos")) fecharBiblioteca(); });
document.addEventListener("keydown", (e) => {
  if ($("janela-trabalhos").hidden) {
    // Ctrl+O no menu abre a biblioteca
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o" && !estado.atelie && !$("menu-recentes").hidden) { e.preventDefault(); abrirBiblioteca(); }
    return;
  }
  const l = itensVisiveis();
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fecharBiblioteca(); }
  else if (e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); bib.foco = Math.min(l.length - 1, bib.foco + 1); desenharTrabalhos(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); bib.foco = Math.max(0, bib.foco - 1); desenharTrabalhos(); }
  else if (e.key === "Enter" && l[bib.foco]) { e.preventDefault(); e.stopPropagation(); abrirDaBiblioteca(l[bib.foco]); }
}, true);
async function abrirRecente(r) {
  if (r.tipo === "legendas") {
    if (["transcrevendo", "finalizando", "lote"].includes(estado.fase)) {
      entrarNoAtelie("legendas");
      return avisar("Há um trabalho em andamento", "Espere terminar ou clique em Cancelar.");
    }
    const editadas = estado.falas.some((f) => f.el?.classList.contains("editada"));
    if (estado.fase === "revisar" && editadas && !await perguntar("Abrir outro vídeo? A revisão aberta será fechada (o rascunho automático continua guardado).", { sim: "Abrir" })) return;
    entrarNoAtelie("legendas");
    const x = await api.recentes_abrir(r.tipo, r.caminho);
    if (!x) return;
    if (x.problema) { carregarRecentes(); return avisar(x.problema.titulo, x.problema.mensagem, true, x.problema.dica); }
    aplicarVideoEscolhido(x.video, estado.fase !== "preparar" ? "recente" : false);
  } else {
    entrarNoAtelie("video");
    window.atelieVideo?.abrirRecente(r.tipo, r.caminho);
  }
}

/* ============================ dicas: no estilo do programa, em todo lugar
   Qualquer elemento com title (ou data-dica) ganha esta dica no lugar da caixinha do sistema.
   O title é guardado em data-dica na primeira vez (o sistema não mostra mais a dele). */
(() => {
  const dica = document.createElement("div");
  dica.className = "dica-gg"; dica.setAttribute("role", "tooltip");
  document.body.appendChild(dica);
  let alvo = null, relogio = 0, ponteiro = null;       // ponteiro: onde o mouse estava (para dicas de áreas largas)
  const esconder = () => { clearTimeout(relogio); alvo = null; dica.classList.remove("visivel"); };
  const texto = (el) => {
    if (el.hasAttribute("title")) {                   // o JS pode trocar o title depois: pega sempre o mais novo
      const t = el.getAttribute("title");
      if (t) { el.dataset.dica = t; if (!el.getAttribute("aria-label") && !el.textContent.trim()) el.setAttribute("aria-label", t); }
      el.removeAttribute("title");
    }
    return el.dataset.dica || "";
  };
  const mostrar = (el) => {
    const t = texto(el);
    if (!t) return;
    dica.innerHTML = "";
    t.split("\n").forEach((linha, i) => { if (i) dica.append(document.createElement("br")); dica.append(linha); });
    const tecla = el.dataset.acao && window.teclaDaAcao?.(el.dataset.acao);
    if (tecla) { const k = document.createElement("kbd"); k.textContent = tecla; dica.append(k); }
    dica.style.left = "0px"; dica.style.top = "0px";
    dica.classList.add("medindo");
    const r = el.getBoundingClientRect(), d = dica.getBoundingClientRect();
    dica.classList.remove("medindo");
    // elemento largo (um rótulo de linha inteira, um painel): a dica nasce perto do mouse, não no meio dele
    const largo = ponteiro && r.width > 220, alto = ponteiro && r.height > 70;
    const cx = largo ? ponteiro.x : r.left + r.width / 2;
    const baixo = alto ? ponteiro.y + 14 : r.bottom;
    const cima = alto ? ponteiro.y - 14 : r.top;
    dica.style.left = `${Math.max(8, Math.min(cx - (largo ? 18 : d.width / 2), innerWidth - d.width - 8))}px`;
    dica.style.top = `${baixo + 8 + d.height > innerHeight - 4 ? Math.max(4, cima - d.height - 8) : baixo + 8}px`;
    dica.classList.add("visivel");
  };
  document.addEventListener("pointerover", (e) => {
    const el = e.target.closest?.("[title], [data-dica]");
    if (el === alvo) return;
    esconder();
    if (!el || el.closest(".dica-gg")) return;
    texto(el);                                         // tira o title já: a caixinha do sistema nunca aparece
    alvo = el; ponteiro = { x: e.clientX, y: e.clientY };
    relogio = setTimeout(() => alvo === el && el.isConnected && mostrar(el), 320);
  }, true);
  document.addEventListener("pointermove", (e) => {
    if (alvo && !dica.classList.contains("visivel")) ponteiro = { x: e.clientX, y: e.clientY };
  }, { capture: true, passive: true });
  document.addEventListener("pointerdown", esconder, true);
  document.addEventListener("keydown", esconder, true);
  document.addEventListener("wheel", esconder, { capture: true, passive: true });
  addEventListener("blur", esconder);
  // teclado: a dica também aparece no foco (Tab)
  document.addEventListener("focusin", (e) => {
    const el = e.target.closest?.("[title], [data-dica]");
    if (!el || !el.matches(":focus-visible")) return;
    esconder(); alvo = el; ponteiro = null; relogio = setTimeout(() => alvo === el && mostrar(el), 500);
  });
  document.addEventListener("focusout", esconder);
})();

/* ============================ arrastar arquivos para dentro da janela
   A página só mostra o aviso e decide para onde vai; o caminho completo vem do Python
   (evento "soltos"), porque o navegador não entrega o caminho do arquivo. */
const soltar = { destino: null, profundidade: 0 };
function destinoDoSoltar(x) {
  if (estado.atelie) return estado.atelie;
  return x < innerWidth / 2 ? "legendas" : "video";   // no menu: metade esquerda = Legendas, direita = Vídeo
}
function avisoSoltar(x) {
  const el = $("aviso-soltar");
  const destino = destinoDoSoltar(x);
  if (soltar.destino === destino && !el.hidden) return;
  soltar.destino = destino;
  el.dataset.destino = destino;
  el.dataset.menu = estado.atelie ? "nao" : "sim";
  const temVideo = destino === "video" ? window.atelieVideo?.temVideo?.() : !!estado.video;
  $("aviso-soltar-texto").textContent = destino === "legendas"
    ? (estado.modoLote ? "Solte para somar à fila do lote" : "Solte o vídeo ou áudio para legendar · vários de uma vez vão para o lote")
    : (temVideo ? "Solte para adicionar à Mídia · um projeto .ggtic abre no lugar" : "Solte o vídeo para editar · os demais vão para a Mídia");
  $("aviso-soltar-titulo").textContent = destino === "legendas" ? "Ateliê de Legendas" : "Ateliê de Vídeo";
  el.hidden = false;
}
const temArquivos = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
addEventListener("dragenter", (e) => { if (!temArquivos(e)) return; e.preventDefault(); soltar.profundidade++; avisoSoltar(e.clientX); });
addEventListener("dragover", (e) => {
  if (!temArquivos(e)) return;
  e.preventDefault();                                  // sem isto o navegador abriria o arquivo no lugar do programa
  e.dataTransfer.dropEffect = "copy";
  avisoSoltar(e.clientX);
});
addEventListener("dragleave", (e) => {
  if (!temArquivos(e)) return;
  soltar.profundidade = Math.max(0, soltar.profundidade - 1);
  if (!soltar.profundidade || (e.clientX <= 0 && e.clientY <= 0)) $("aviso-soltar").hidden = true;
});
addEventListener("drop", (e) => {
  if (!temArquivos(e)) return;
  e.preventDefault();                                  // não para a propagação: o pywebview também escuta o drop
  soltar.destino = destinoDoSoltar(e.clientX);
  soltar.profundidade = 0;
  $("aviso-soltar").hidden = true;
  if (!api) mostrarStatus("Ainda preparando… tente de novo em um instante.");
});

async function receberSoltos(arquivos) {
  const destino = soltar.destino || estado.atelie || "legendas";
  soltar.destino = null;
  const kitSolto = arquivos.find((a) => /\.ggkit$/i.test(a.nome));
  if (kitSolto) return usarKit(kitSolto.caminho);
  const projeto = arquivos.find((a) => a.tipo === "projeto");
  if (projeto) return abrirRecente({ tipo: "projeto", caminho: projeto.caminho });
  const midia = arquivos.filter((a) => a.tipo === "video" || a.tipo === "audio");
  const ignorados = arquivos.length - midia.length - arquivos.filter((a) => a.tipo === "imagem").length;

  if (destino === "legendas") {
    if (!midia.length) return avisar("Arquivo não suportado", "Para legendar, solte um vídeo ou um áudio (mp4, mkv, mov, mp3, wav…).", true);
    if (midia.length > 1 || estado.modoLote) {
      if (["transcrevendo", "finalizando", "lote"].includes(estado.fase)) return avisar("Há um trabalho em andamento", "Espere terminar ou clique em Cancelar.");
      entrarNoAtelie("legendas");
      const itens = await api.lote_de_caminhos(midia.map((a) => a.caminho));
      if (itens?.length) await escolherLote(estado.modoLote, itens);
      return;
    }
    return abrirRecente({ tipo: "legendas", caminho: midia[0].caminho });
  }

  // ateliê de Vídeo
  const v = window.atelieVideo;
  if (!v) return;
  if (estado.atelie !== "video") entrarNoAtelie("video");
  const paraMidia = arquivos.filter((a) => ["video", "audio", "imagem"].includes(a.tipo));
  if (!v.temVideo()) {
    const principal = paraMidia.find((a) => a.tipo === "video");
    if (!principal) return avisar("Comece por um vídeo", "Solte primeiro um vídeo; fotos e músicas entram depois, na aba Mídia.", true);
    await v.abrirRecente("video", principal.caminho);
    const resto = paraMidia.filter((a) => a !== principal);
    if (resto.length && v.temVideo()) await v.importarCaminhos(resto.map((a) => a.caminho));
  } else if (paraMidia.length) {
    await v.importarCaminhos(paraMidia.map((a) => a.caminho));
  }
  if (ignorados > 0) mostrarStatus(`${ignorados === 1 ? "1 arquivo ignorado" : `${ignorados} arquivos ignorados`} (tipo não suportado).`);
}

/* ============================ rascunho da revisão: se o programa fechar, continua de onde parou */
let rascunhoLegMudou = false, falasNoRascunho = 0;
function marcarRascunhoLegendas() { rascunhoLegMudou = true; }
function salvarRascunhoLegendas() {
  if (!api?.legendas_rascunho || !estado.video || !estado.falas.length) return;
  rascunhoLegMudou = false;
  falasNoRascunho = estado.falas.length;
  api.legendas_rascunho({
    falas: estado.falas.map((f) => ({ inicio: f.inicio, fim: f.fim, texto: f.texto, original: f.original, palavras: f.palavras })),
    deslocamento: estado.deslocamento,
    ui: { estilo: estado.estilo, karaoke: estado.karaoke, animacao: estado.animacao, corDestaque: estado.corDestaque,
          posicao: estado.posicao, posicaoMexida: estado.posicaoMexida },
  });
}
setInterval(() => {
  if (estado.fase === "revisar" && rascunhoLegMudou) salvarRascunhoLegendas();
  // transcrevendo: guarda o que já saiu (uma queda de energia não leva tudo)
  else if (estado.fase === "transcrevendo" && estado.falas.length >= falasNoRascunho + 5) salvarRascunhoLegendas();
}, 20000);
async function oferecerRascunhoLegendas() {
  const info = await api?.legendas_rascunho_info?.();
  $("rec-legendas").hidden = !info;
  if (info) {
    $("rec-legendas-texto").textContent =
      `${info.video} · ${plural(info.falas, "fala", "falas")} · ${info.salvo_em}${info.existe ? "" : " · o vídeo mudou de lugar"}`;
  }
}
$("rec-legendas-descartar").addEventListener("click", async () => {
  if (!await perguntar("Descartar este rascunho? As falas guardadas serão apagadas.", { perigo: true, sim: "Descartar" })) return;
  await api?.legendas_rascunho_descartar?.();
  $("rec-legendas").hidden = true;
});
$("rec-legendas-abrir").addEventListener("click", async () => {
  if (!api?.legendas_recuperar) return;
  const r = await api.legendas_recuperar();
  if (!r) return;
  if (r.problema) return avisar(r.problema.titulo, r.problema.mensagem, true, r.problema.dica);
  if (estado.modoLote) $("btn-lote-sair")?.click();
  aplicarVideoEscolhido(r.video);
  limparFalas();
  progresso(0);
  estado.criandoPrevia = false;
  estado.legendaAberta = null;
  carregarVideo(r.video.url);
  mudarFase("revisar");
  estado.falas = r.falas.map((f) => novaFala(f.inicio, f.fim, f.texto, f.original ?? f.texto, f.palavras || null));
  estado.deslocamento = r.deslocamento || 0;
  mostrarDeslocamento();
  const ui = r.ui || {};
  if (ui.corDestaque) estado.corDestaque = ui.corDestaque;
  estado.posicaoMexida = !!ui.posicaoMexida;
  for (const [grupo, chave] of [["grupo-estilo", "estilo"], ["grupo-karaoke", "karaoke"], ["grupo-animacao", "animacao"]]) {
    const b = [...$(grupo).querySelectorAll("button")].find((x) => x.dataset.valor === ui[chave]);
    if (b) selecionar(grupo, b, chave, ui[chave]);
  }
  if (ui.posicao != null) definirPosicao(ui.posicao);
  atualizarCorDestaque();
  estado.desfazer = []; estado.refazer = [];
  renderizarFalas();
  $("painel-revisao").scrollTop = 0;
  $("rec-legendas").hidden = true;
  registrar(`Revisão recuperada: ${plural(estado.falas.length, "fala", "falas")} (salvas em ${r.salvo_em}).`);
  mostrarStatus("Revisão recuperada. Continue de onde parou.");
  avisar("Revisão recuperada", `${plural(estado.falas.length, "fala voltou", "falas voltaram")} para o editor.`);
});


/* ============================================================ vocabulário */
let vocabListas = {};
function resumoVocabulario() {
  const termos = [...new Set($("vocab-texto").value.split(/[\n,;]+/).map((t) => t.trim()).filter(Boolean)
    .map((t) => t.toLowerCase()))];
  const r = $("vocab-resumo");
  r.classList.toggle("ativo", termos.length > 0);
  const lista = $("vocab-listas").value;
  r.textContent = termos.length
    ? `${plural(termos.length, "termo ativo", "termos ativos")}${lista ? ` · ${lista}` : ""}`
    : "nomes e termos que ele costuma errar";
}
function desenharListas(dados, selecionar = "") {
  vocabListas = dados.listas || {};
  const sel = $("vocab-listas");
  sel.innerHTML = '<option value="">Listas salvas…</option>' +
    Object.keys(vocabListas).map((n) => `<option></option>`).join("");
  Object.keys(vocabListas).forEach((n, i) => { sel.options[i + 1].value = n; sel.options[i + 1].textContent = n; });
  sel.disabled = !Object.keys(vocabListas).length;
  sel.value = selecionar in vocabListas ? selecionar : "";
  $("btn-vocab-excluir").hidden = !sel.value;
  resumoVocabulario();
}
async function carregarVocabulario() {
  if (!api?.vocabulario_carregar) return;
  const dados = await api.vocabulario_carregar();
  $("vocab-texto").value = dados.atual || "";
  const igual = Object.keys(dados.listas || {}).find((n) => dados.listas[n] === dados.atual && dados.atual);
  desenharListas(dados, igual || "");
  if (dados.atual?.trim()) $("vocabulario").open = true;   // tinha vocabulário: mostra que está ativo
  // janela grande: a coluna da esquerda tem espaço de sobra, então o vocabulário já aparece aberto
  else if (innerWidth >= 1200 && innerHeight >= 900) $("vocabulario").open = true;
}
$("vocab-texto").addEventListener("input", () => {
  const sel = $("vocab-listas");
  if (sel.value && vocabListas[sel.value] !== $("vocab-texto").value) { sel.value = ""; $("btn-vocab-excluir").hidden = true; }
  resumoVocabulario();
});
$("vocab-listas").addEventListener("change", () => {
  const nome = $("vocab-listas").value;
  if (nome) $("vocab-texto").value = vocabListas[nome];
  $("btn-vocab-excluir").hidden = !nome;
  resumoVocabulario();
});
$("btn-vocab-salvar").addEventListener("click", () => {
  if (!$("vocab-texto").value.trim()) return mostrarStatus("Escreva alguns termos antes de salvar a lista.", true);
  $("vocab-form").hidden = false;
  $("vocab-nome").value = $("vocab-listas").value || "";
  $("vocab-nome").focus();
});
$("btn-vocab-cancelar").addEventListener("click", () => ($("vocab-form").hidden = true));
$("vocab-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nome = $("vocab-nome").value.trim();
  if (!nome) return $("vocab-nome").focus();
  if (nome in vocabListas && vocabListas[nome] !== $("vocab-texto").value &&
      !await perguntar(`Já existe uma lista “${nome}”. Substituir?`)) return;
  const dados = await api.vocabulario_salvar_lista(nome, $("vocab-texto").value);
  $("vocab-form").hidden = true;
  desenharListas(dados, nome);
  mostrarStatus(`Lista “${nome}” salva.`);
});
$("btn-vocab-excluir").addEventListener("click", async () => {
  const nome = $("vocab-listas").value;
  if (!nome || !await perguntar(`Excluir a lista “${nome}”? (Os termos continuam na caixa.)`, { perigo: true, sim: "Excluir" })) return;
  desenharListas(await api.vocabulario_remover_lista(nome));
  mostrarStatus(`Lista “${nome}” excluída.`);
});
$("btn-vocab-limpar").addEventListener("click", () => {
  $("vocab-texto").value = "";
  $("vocab-listas").value = "";
  $("btn-vocab-excluir").hidden = true;
  resumoVocabulario();
  $("vocab-texto").focus();
});


/* ========================================== 10. atalhos de teclado */
window.addEventListener("keydown", (e) => {
  if (estado.fase === "preparar" || estado.fase === "lote") return;
  if (!$("janela-modelos").hidden || !menu.hidden || estado.atelie !== "legendas") return;
  if (e.ctrlKey && e.code === "Space") { e.preventDefault(); alternarPlay(); return; }
  if (e.code === "Space" && !digitando()) { e.preventDefault(); alternarPlay(); return; }
  if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    e.preventDefault();
    const v = $("video");
    const passo = (e.shiftKey ? 0.1 : 1) * (e.key === "ArrowRight" ? 1 : -1);
    v.currentTime = Math.max(0, v.currentTime + passo);
    return;
  }
  const k = e.key.toLowerCase();
  if (e.ctrlKey && !digitando() && ((k === "z" && e.shiftKey) || k === "y")) { e.preventDefault(); refazerUltima(); return; }
  if (e.ctrlKey && k === "z" && !digitando()) { e.preventDefault(); desfazerUltima(); }
});


/* ============================================================== início */
async function iniciar() {
  const op = await api.opcoes();
  op.estilos.forEach((e) => (estado.estilos[e.id] = e));

  montarGrupo("grupo-modelo", op.modelos, "pilula",
    (v) => { const [n, d] = NOMES_MODELO[v] || [v, ""]; return `${n}<small>${d}</small>`; },
    "modelo", op.modelo_padrao);

  montarGrupo("grupo-idioma", op.idiomas, "pilula",
    (v) => NOMES_IDIOMA[v] || v, "idioma", op.idioma_padrao);

  montarEstilos(op.estilos, op.estilo_padrao);

  montarGrupo("grupo-saida", op.saidas, "pilula", (v) => NOMES_SAIDA[v] || v, "saida", op.saida_padrao);
  montarGrupo("grupo-karaoke", Object.keys(NOMES_KARAOKE), "pilula", (v) => NOMES_KARAOKE[v], "karaoke", "desligado");
  montarGrupo("grupo-animacao", Object.keys(NOMES_ANIMACAO), "pilula", (v) => NOMES_ANIMACAO[v], "animacao", "nenhuma");
  montarArquivos();
  atualizarCorDestaque();
  aplicarHardware(op.hardware);
  carregarVocabulario();
  carregarRecentes();
  oferecerRascunhoLegendas();
  iniciarDesempenho();
  window.atelieVideo?.aoConectar?.();
  iniciarFaseM();

  mudarFase("preparar");
  if (op.ffmpeg_ok) {
    registrar("Pronto. Escolha um vídeo para começar.");
    mostrarStatus("Escolha um vídeo para começar.");
  } else {
    registrar("Atenção: FFmpeg não encontrado. Instale antes de gerar legendas.", true);
    mostrarStatus("FFmpeg não encontrado. Veja o Registro.", true);
  }
}


/* ===================================================== modo de ensaio */
function criarApiDeEnsaio() {
  $("selo-ensaio").hidden = false;
  const vertical = location.search.includes("vertical");
  let timer = null;
  const frases = [
    "O tempo não passa, quem passa somos nós.",
    "E cada palavra dita é uma pequena despedida",
    "de tudo aquilo que a gente não soube dizer.",
    "Então eu escrevo,",
    "pra lembrar que um dia eu estive aqui.",
    "A memória é um rio que corre pra trás.",
    "E a gente insiste em chamar isso de saudade.",
  ];
  const parar = () => clearInterval(timer);
  // gerados de legendas/estilos.py (os mesmos números do programa de verdade)
  const estilosBase = [{"id": "filosofico", "nome": "Filosófico", "descricao": "Itálico de livro, tom de papel", "em": 0.7246, "altura_linha": 1.38, "fonte": "Cormorant Garamond", "peso": 600, "italico": true, "tamanho": 80, "cor": "#F2E8D5", "contorno": 2.6, "cor_contorno": "rgba(26,20,16,0.843)", "sombra": 5, "cor_sombra": "rgba(0,0,0,0.569)", "espacamento": 0.0, "posicao": 9.0, "cor_destaque": "#F2B84B", "base": "filosofico", "maiusculas": false, "caixa": false, "cor_caixa": "rgba(0,0,0,0.647)", "cor_enfase": "#F2B84B", "proprio": false, "editar": {"id": "filosofico", "nome": "Filosófico", "descricao": "Itálico de livro, tom de papel", "fonte": "Legenda Filosofico", "fonte_web": "Cormorant Garamond", "peso_web": 600, "italico": true, "tamanho": 80, "cor": "#F2E8D5", "cor_contorno": "#1A1410", "contorno": 2.6, "cor_sombra": "#000000", "sombra": 5, "transp_contorno": 40, "transp_sombra": 110, "espacamento": 0.0, "posicao": 9.0, "cor_destaque": "#F2B84B", "base": "", "maiusculas": false, "caixa": false, "cor_caixa": "#000000", "transp_caixa": 90, "cor_enfase": "", "proprio": false}}, {"id": "tecnologico", "nome": "Tecnológico", "descricao": "Geométrico, para jogos e tech", "em": 0.5513, "altura_linha": 1.814, "fonte": "Chakra Petch", "peso": 600, "italico": false, "tamanho": 72, "cor": "#E9F7FF", "contorno": 5.5, "cor_contorno": "rgba(6,18,31,1.0)", "sombra": 3, "cor_sombra": "rgba(0,194,255,0.412)", "espacamento": 2, "posicao": 9.0, "cor_destaque": "#39D0FF", "base": "tecnologico", "maiusculas": false, "caixa": false, "cor_caixa": "rgba(0,0,0,0.647)", "cor_enfase": "#39D0FF", "proprio": false, "editar": {"id": "tecnologico", "nome": "Tecnológico", "descricao": "Geométrico, para jogos e tech", "fonte": "Legenda Tecnologico", "fonte_web": "Chakra Petch", "peso_web": 600, "italico": false, "tamanho": 72, "cor": "#E9F7FF", "cor_contorno": "#06121F", "contorno": 5.5, "cor_sombra": "#00C2FF", "sombra": 3, "transp_contorno": 0, "transp_sombra": 150, "espacamento": 2, "posicao": 9.0, "cor_destaque": "#39D0FF", "base": "", "maiusculas": false, "caixa": false, "cor_caixa": "#000000", "transp_caixa": 90, "cor_enfase": "", "proprio": false}}, {"id": "classico", "nome": "Clássico", "descricao": "Neutro e legível, para tudo", "em": 0.6992, "altura_linha": 1.4302, "fonte": "Inter", "peso": 600, "italico": false, "tamanho": 64, "cor": "#FFFFFF", "contorno": 5, "cor_contorno": "rgba(0,0,0,1.0)", "sombra": 2.5, "cor_sombra": "rgba(0,0,0,0.451)", "espacamento": 0.0, "posicao": 9.0, "cor_destaque": "#FFE14D", "base": "classico", "maiusculas": false, "caixa": false, "cor_caixa": "rgba(0,0,0,0.647)", "cor_enfase": "#FFE14D", "proprio": false, "editar": {"id": "classico", "nome": "Clássico", "descricao": "Neutro e legível, para tudo", "fonte": "Legenda Classico", "fonte_web": "Inter", "peso_web": 600, "italico": false, "tamanho": 64, "cor": "#FFFFFF", "cor_contorno": "#000000", "contorno": 5, "cor_sombra": "#000000", "sombra": 2.5, "transp_contorno": 0, "transp_sombra": 140, "espacamento": 0.0, "posicao": 9.0, "cor_destaque": "#FFE14D", "base": "", "maiusculas": false, "caixa": false, "cor_caixa": "#000000", "transp_caixa": 90, "cor_enfase": "", "proprio": false}}, {"id": "manuscrito", "nome": "Manuscrito", "descricao": "À mão, para músicas e escritas", "em": 0.7758, "altura_linha": 1.289, "fonte": "Caveat", "peso": 600, "italico": false, "tamanho": 94, "cor": "#FFF4E0", "contorno": 3.3, "cor_contorno": "rgba(42,30,20,0.882)", "sombra": 4.5, "cor_sombra": "rgba(0,0,0,0.529)", "espacamento": 0.0, "posicao": 9.0, "cor_destaque": "#FFB38A", "base": "manuscrito", "maiusculas": false, "caixa": false, "cor_caixa": "rgba(0,0,0,0.647)", "cor_enfase": "#FFB38A", "proprio": false, "editar": {"id": "manuscrito", "nome": "Manuscrito", "descricao": "À mão, para músicas e escritas", "fonte": "Legenda Manuscrito", "fonte_web": "Caveat", "peso_web": 600, "italico": false, "tamanho": 94, "cor": "#FFF4E0", "cor_contorno": "#2A1E14", "contorno": 3.3, "cor_sombra": "#000000", "sombra": 4.5, "transp_contorno": 30, "transp_sombra": 120, "espacamento": 0.0, "posicao": 9.0, "cor_destaque": "#FFB38A", "base": "", "maiusculas": false, "caixa": false, "cor_caixa": "#000000", "transp_caixa": 90, "cor_enfase": "", "proprio": false}}];
  const bibliotecaEnsaio = [{"id": "p_caixa_preta", "nome": "Caixa preta", "descricao": "Fundo escuro atrás do texto, como nos streamings", "em": 0.6992, "altura_linha": 1.4302, "fonte": "Inter", "peso": 600, "italico": false, "tamanho": 58.0, "cor": "#FFFFFF", "contorno": 0, "cor_contorno": "rgba(0,0,0,1.0)", "sombra": 0, "cor_sombra": "rgba(0,0,0,0.451)", "espacamento": 0.0, "posicao": 8.0, "cor_destaque": "#FFD84D", "base": "classico", "maiusculas": false, "caixa": true, "cor_caixa": "rgba(0,0,0,0.725)", "cor_enfase": "#FFD84D", "proprio": false, "editar": {"id": "p_caixa_preta", "nome": "Caixa preta", "descricao": "Fundo escuro atrás do texto, como nos streamings", "fonte": "Legenda Classico", "fonte_web": "Inter", "peso_web": 600, "italico": false, "tamanho": 58.0, "cor": "#FFFFFF", "cor_contorno": "#000000", "contorno": 0, "cor_sombra": "#000000", "sombra": 0, "transp_contorno": 0, "transp_sombra": 140, "espacamento": 0.0, "posicao": 8.0, "cor_destaque": "#FFD84D", "base": "classico", "maiusculas": false, "caixa": true, "cor_caixa": "#000000", "transp_caixa": 70, "cor_enfase": "", "proprio": false}, "modelo": {"nome": "Caixa preta", "descricao": "Fundo escuro atrás do texto, como nos streamings", "base": "classico", "tamanho": 58, "cor": "#FFFFFF", "contorno": 0, "sombra": 0, "caixa": true, "cor_caixa": "#000000", "transp_caixa": 70, "cor_destaque": "#FFD84D", "posicao": 8}}, {"id": "p_amarelo_de_dvd", "nome": "Amarelo de DVD", "descricao": "O clássico amarelo com contorno preto", "em": 0.6992, "altura_linha": 1.4302, "fonte": "Inter", "peso": 600, "italico": false, "tamanho": 66.0, "cor": "#FFE14D", "contorno": 4.5, "cor_contorno": "rgba(0,0,0,1.0)", "sombra": 3.0, "cor_sombra": "rgba(0,0,0,0.451)", "espacamento": 0.0, "posicao": 9.0, "cor_destaque": "#FFFFFF", "base": "classico", "maiusculas": false, "caixa": false, "cor_caixa": "rgba(0,0,0,0.647)", "cor_enfase": "#FFFFFF", "proprio": false, "editar": {"id": "p_amarelo_de_dvd", "nome": "Amarelo de DVD", "descricao": "O clássico amarelo com contorno preto", "fonte": "Legenda Classico", "fonte_web": "Inter", "peso_web": 600, "italico": false, "tamanho": 66.0, "cor": "#FFE14D", "cor_contorno": "#000000", "contorno": 4.5, "cor_sombra": "#000000", "sombra": 3.0, "transp_contorno": 0, "transp_sombra": 140, "espacamento": 0.0, "posicao": 9.0, "cor_destaque": "#FFFFFF", "base": "classico", "maiusculas": false, "caixa": false, "cor_caixa": "#000000", "transp_caixa": 90, "cor_enfase": "", "proprio": false}, "modelo": {"nome": "Amarelo de DVD", "descricao": "O clássico amarelo com contorno preto", "base": "classico", "tamanho": 66, "cor": "#FFE14D", "contorno": 4.5, "cor_contorno": "#000000", "sombra": 3, "cor_destaque": "#FFFFFF"}}, {"id": "p_shorts_impacto", "nome": "Shorts impacto", "descricao": "MAIÚSCULAS grossas, contorno forte", "em": 0.5513, "altura_linha": 1.814, "fonte": "Chakra Petch", "peso": 600, "italico": false, "tamanho": 84.0, "cor": "#FFFFFF", "contorno": 8.0, "cor_contorno": "rgba(0,0,0,1.0)", "sombra": 4.0, "cor_sombra": "rgba(0,194,255,0.412)", "espacamento": 2, "posicao": 30.0, "cor_destaque": "#FFE14D", "base": "tecnologico", "maiusculas": true, "caixa": false, "cor_caixa": "rgba(0,0,0,0.647)", "cor_enfase": "#FF4FA3", "proprio": false, "editar": {"id": "p_shorts_impacto", "nome": "Shorts impacto", "descricao": "MAIÚSCULAS grossas, contorno forte", "fonte": "Legenda Tecnologico", "fonte_web": "Chakra Petch", "peso_web": 600, "italico": false, "tamanho": 84.0, "cor": "#FFFFFF", "cor_contorno": "#000000", "contorno": 8.0, "cor_sombra": "#00C2FF", "sombra": 4.0, "transp_contorno": 0, "transp_sombra": 150, "espacamento": 2, "posicao": 30.0, "cor_destaque": "#FFE14D", "base": "tecnologico", "maiusculas": true, "caixa": false, "cor_caixa": "#000000", "transp_caixa": 90, "cor_enfase": "#FF4FA3", "proprio": false}, "modelo": {"nome": "Shorts impacto", "descricao": "MAIÚSCULAS grossas, contorno forte", "base": "tecnologico", "tamanho": 84, "cor": "#FFFFFF", "contorno": 8, "cor_contorno": "#000000", "sombra": 4, "maiusculas": true, "cor_destaque": "#FFE14D", "cor_enfase": "#FF4FA3", "posicao": 30}}, {"id": "p_neon", "nome": "Neon", "descricao": "Brilho ciano, para jogos e noite", "em": 0.5513, "altura_linha": 1.814, "fonte": "Chakra Petch", "peso": 600, "italico": false, "tamanho": 74.0, "cor": "#E6FDFF", "contorno": 2.5, "cor_contorno": "rgba(0,217,255,0.843)", "sombra": 6.0, "cor_sombra": "rgba(0,183,255,0.765)", "espacamento": 2, "posicao": 9.0, "cor_destaque": "#FF4FD8", "base": "tecnologico", "maiusculas": false, "caixa": false, "cor_caixa": "rgba(0,0,0,0.647)", "cor_enfase": "#FF4FD8", "proprio": false, "editar": {"id": "p_neon", "nome": "Neon", "descricao": "Brilho ciano, para jogos e noite", "fonte": "Legenda Tecnologico", "fonte_web": "Chakra Petch", "peso_web": 600, "italico": false, "tamanho": 74.0, "cor": "#E6FDFF", "cor_contorno": "#00D9FF", "contorno": 2.5, "cor_sombra": "#00B7FF", "sombra": 6.0, "transp_contorno": 40, "transp_sombra": 60, "espacamento": 2, "posicao": 9.0, "cor_destaque": "#FF4FD8", "base": "tecnologico", "maiusculas": false, "caixa": false, "cor_caixa": "#000000", "transp_caixa": 90, "cor_enfase": "", "proprio": false}, "modelo": {"nome": "Neon", "descricao": "Brilho ciano, para jogos e noite", "base": "tecnologico", "tamanho": 74, "cor": "#E6FDFF", "contorno": 2.5, "cor_contorno": "#00D9FF", "transp_contorno": 40, "sombra": 6, "cor_sombra": "#00B7FF", "transp_sombra": 60, "cor_destaque": "#FF4FD8"}}, {"id": "p_podcast_grande", "nome": "Podcast grande", "descricao": "Letra grande e calma, caixa suave", "em": 0.6992, "altura_linha": 1.4302, "fonte": "Inter", "peso": 600, "italico": false, "tamanho": 86.0, "cor": "#F7F3EA", "contorno": 0, "cor_contorno": "rgba(0,0,0,1.0)", "sombra": 0, "cor_sombra": "rgba(0,0,0,0.451)", "espacamento": 0.0, "posicao": 14.0, "cor_destaque": "#F2B84B", "base": "classico", "maiusculas": false, "caixa": true, "cor_caixa": "rgba(20,17,15,0.843)", "cor_enfase": "#F2B84B", "proprio": false, "editar": {"id": "p_podcast_grande", "nome": "Podcast grande", "descricao": "Letra grande e calma, caixa suave", "fonte": "Legenda Classico", "fonte_web": "Inter", "peso_web": 600, "italico": false, "tamanho": 86.0, "cor": "#F7F3EA", "cor_contorno": "#000000", "contorno": 0, "cor_sombra": "#000000", "sombra": 0, "transp_contorno": 0, "transp_sombra": 140, "espacamento": 0.0, "posicao": 14.0, "cor_destaque": "#F2B84B", "base": "classico", "maiusculas": false, "caixa": true, "cor_caixa": "#14110F", "transp_caixa": 40, "cor_enfase": "", "proprio": false}, "modelo": {"nome": "Podcast grande", "descricao": "Letra grande e calma, caixa suave", "base": "classico", "tamanho": 86, "cor": "#F7F3EA", "contorno": 0, "sombra": 0, "caixa": true, "cor_caixa": "#14110F", "transp_caixa": 40, "cor_destaque": "#F2B84B", "posicao": 14}}, {"id": "p_poema", "nome": "Poema", "descricao": "Itálico de livro, sem caixa, sombra longa", "em": 0.7246, "altura_linha": 1.38, "fonte": "Cormorant Garamond", "peso": 600, "italico": true, "tamanho": 88.0, "cor": "#FFF6E6", "contorno": 1.5, "cor_contorno": "rgba(26,20,16,0.765)", "sombra": 8.0, "cor_sombra": "rgba(0,0,0,0.647)", "espacamento": 0.0, "posicao": 9.0, "cor_destaque": "#F2B84B", "base": "filosofico", "maiusculas": false, "caixa": false, "cor_caixa": "rgba(0,0,0,0.647)", "cor_enfase": "#F2B84B", "proprio": false, "editar": {"id": "p_poema", "nome": "Poema", "descricao": "Itálico de livro, sem caixa, sombra longa", "fonte": "Legenda Filosofico", "fonte_web": "Cormorant Garamond", "peso_web": 600, "italico": true, "tamanho": 88.0, "cor": "#FFF6E6", "cor_contorno": "#1A1410", "contorno": 1.5, "cor_sombra": "#000000", "sombra": 8.0, "transp_contorno": 60, "transp_sombra": 90, "espacamento": 0.0, "posicao": 9.0, "cor_destaque": "#F2B84B", "base": "filosofico", "maiusculas": false, "caixa": false, "cor_caixa": "#000000", "transp_caixa": 90, "cor_enfase": "", "proprio": false}, "modelo": {"nome": "Poema", "descricao": "Itálico de livro, sem caixa, sombra longa", "base": "filosofico", "tamanho": 88, "italico": true, "cor": "#FFF6E6", "contorno": 1.5, "cor_contorno": "#1A1410", "transp_contorno": 60, "sombra": 8, "transp_sombra": 90, "cor_destaque": "#F2B84B"}}, {"id": "p_bilhete", "nome": "Bilhete", "descricao": "À mão, em papel claro", "em": 0.7758, "altura_linha": 1.289, "fonte": "Caveat", "peso": 600, "italico": false, "tamanho": 96.0, "cor": "#2A1E14", "contorno": 0, "cor_contorno": "rgba(42,30,20,0.882)", "sombra": 0, "cor_sombra": "rgba(0,0,0,0.529)", "espacamento": 0.0, "posicao": 9.0, "cor_destaque": "#B4452F", "base": "manuscrito", "maiusculas": false, "caixa": true, "cor_caixa": "rgba(244,236,220,0.961)", "cor_enfase": "#B4452F", "proprio": false, "editar": {"id": "p_bilhete", "nome": "Bilhete", "descricao": "À mão, em papel claro", "fonte": "Legenda Manuscrito", "fonte_web": "Caveat", "peso_web": 600, "italico": false, "tamanho": 96.0, "cor": "#2A1E14", "cor_contorno": "#2A1E14", "contorno": 0, "cor_sombra": "#000000", "sombra": 0, "transp_contorno": 30, "transp_sombra": 120, "espacamento": 0.0, "posicao": 9.0, "cor_destaque": "#B4452F", "base": "manuscrito", "maiusculas": false, "caixa": true, "cor_caixa": "#F4ECDC", "transp_caixa": 10, "cor_enfase": "", "proprio": false}, "modelo": {"nome": "Bilhete", "descricao": "À mão, em papel claro", "base": "manuscrito", "tamanho": 96, "cor": "#2A1E14", "contorno": 0, "sombra": 0, "caixa": true, "cor_caixa": "#F4ECDC", "transp_caixa": 10, "cor_destaque": "#B4452F"}}, {"id": "p_minimal", "nome": "Minimal", "descricao": "Pequena, branca, só uma sombra", "em": 0.6992, "altura_linha": 1.4302, "fonte": "Inter", "peso": 600, "italico": false, "tamanho": 52.0, "cor": "#FFFFFF", "contorno": 0, "cor_contorno": "rgba(0,0,0,1.0)", "sombra": 3.0, "cor_sombra": "rgba(0,0,0,0.765)", "espacamento": 0.0, "posicao": 9.0, "cor_destaque": "#9FE3FF", "base": "classico", "maiusculas": false, "caixa": false, "cor_caixa": "rgba(0,0,0,0.647)", "cor_enfase": "#9FE3FF", "proprio": false, "editar": {"id": "p_minimal", "nome": "Minimal", "descricao": "Pequena, branca, só uma sombra", "fonte": "Legenda Classico", "fonte_web": "Inter", "peso_web": 600, "italico": false, "tamanho": 52.0, "cor": "#FFFFFF", "cor_contorno": "#000000", "contorno": 0, "cor_sombra": "#000000", "sombra": 3.0, "transp_contorno": 0, "transp_sombra": 60, "espacamento": 0.0, "posicao": 9.0, "cor_destaque": "#9FE3FF", "base": "classico", "maiusculas": false, "caixa": false, "cor_caixa": "#000000", "transp_caixa": 90, "cor_enfase": "", "proprio": false}, "modelo": {"nome": "Minimal", "descricao": "Pequena, branca, só uma sombra", "base": "classico", "tamanho": 52, "cor": "#FFFFFF", "contorno": 0, "sombra": 3, "transp_sombra": 60, "cor_destaque": "#9FE3FF"}}];
  const meusEnsaio = () => JSON.parse(localStorage.getItem("ensaio_estilos") || "[]");
  const listarEnsaio = () => [...estilosBase, ...meusEnsaio()];
  const estilos = estilosBase;
  const limite = vertical ? 24 : 42;
  let ensaioBaixando = null;
  let ensaioCancelar = false;
  let ensaioProjeto = null;
  const ensaioVocab = { atual: "WhatsApp, YouTube, Instagram, TikTok, Wi-Fi", listas: { "Filosofia": "Nietzsche, Schopenhauer, Heráclito\nKierkegaard", "God of War": "Kratos\nAtreus\nMímir\nYggdrasil" } };
  const ensaioModelos = [
    { id: "tiny", nome: "Tiny", descricao: "O mais rápido, mas erra bastante", tamanho_mb: 75, baixado: false, no_disco_mb: 0, min_por_10min: 1.5, medido: true, avaliacao: "folga", padrao: false },
    { id: "base", nome: "Base", descricao: "Rápido, bom para fala clara", tamanho_mb: 145, baixado: true, no_disco_mb: 141, min_por_10min: 2.5, medido: true, avaliacao: "folga", padrao: false },
    { id: "small", nome: "Small", descricao: "Equilíbrio entre qualidade e velocidade", tamanho_mb: 485, baixado: true, no_disco_mb: 484, min_por_10min: 4.8, medido: true, avaliacao: "folga", padrao: true },
    { id: "medium", nome: "Medium", descricao: "Mais preciso; bem mais lento", tamanho_mb: 1530, baixado: false, no_disco_mb: 0, min_por_10min: 13, medido: true, avaliacao: "pesado", padrao: false },
    { id: "large-v3-turbo", nome: "Large v3 Turbo", descricao: "Quase a precisão do Large, mais rápido que ele", tamanho_mb: 1620, baixado: false, no_disco_mb: 0, min_por_10min: 11, medido: true, avaliacao: "ok", padrao: false },
    { id: "large-v3", nome: "Large v3", descricao: "O mais preciso; muito lento sem placa NVIDIA", tamanho_mb: 3090, baixado: false, no_disco_mb: 0, min_por_10min: 26, medido: true, avaliacao: "pesado", padrao: false },
  ];
  const PLUGIN_ENSAIO = {"id": "exemplo-gg-tic", "nome": "Exemplo do GG-TIC", "versao": "1.0", "autor": "GG-TIC", "descricao": "Mostra o que um plugin pode trazer: um estilo, dois tons de cor, um preset e um vocabulário.", "estilos": [{"nome": "Lima", "base": "tecnologico", "tamanho": 78, "cor": "#E8FF6B", "contorno": 6, "cor_contorno": "#101408", "sombra": 3, "maiusculas": true, "cor_destaque": "#FFFFFF"}], "tons": [{"nome": "Pôr do sol", "cor": {"temperatura": 50, "saturacao": 18, "contraste": 8}}, {"nome": "Menta", "cor": {"temperatura": -20, "saturacao": -10, "brilho": 5}}], "presets": [{"nome": "Exemplo 720p leve", "resolucao": "720", "exp": {"qualidade": "boa", "audio_kbps": 128}}], "vocabularios": {"Exemplo: termos de vídeo": "GG-TIC\nchroma key\nKen Burns"}, "codigo": "plugin.py"};
  const PLUGIN_ENSAIO_INFO = {"id": "exemplo-gg-tic", "nome": "Exemplo do GG-TIC", "versao": "1.0", "autor": "GG-TIC", "descricao": "Mostra o que um plugin pode trazer: um estilo, dois tons de cor, um preset e um vocabulário.", "tem_codigo": true, "contribui": {"estilos": 1, "tons": 2, "presets": 1, "vocabularios": 1}};
  const apiEnsaio = {
    opcoes: async () => ({
      modelos: ["base", "small"], modelo_padrao: "small",
      idiomas: ["pt", "en", "es", "auto"], idioma_padrao: "pt",
      saidas: ["srt", "gpu", "cpu"], saida_padrao: "srt",
      estilos: listarEnsaio(), estilo_padrao: "filosofico",
      ffmpeg_ok: true,
      hardware: (setTimeout(() => app.receber({ tipo: "hardware", tem_gpu: true, nome: "Radeon RX 580",
                   fabricante: "AMD", placas: ["AMD Radeon RX 580 Series"] }), 2500), null),
    }),
    escolher_video: async () => (setTimeout(() => app.receber({ tipo: "onda", url: location.search.includes("audio") ? "ensaio/musica_onda.png" : "ensaio/edicao_onda.png" }), 600),
      location.search.includes("audio") ? {
      nome: "Entrevista — podcast.ogg", caminho: "E:\\Audios\\Entrevista — podcast.ogg", url: "ensaio/musica_ensaio.ogg",
      info: { largura: 0, altura: 0, duracao: 20, tem_audio: true, so_audio: true }, limite, legenda: null } : {
      nome: vertical ? "Sobre o tempo — Reels.mp4" : "Sobre o tempo — ensaio.mp4",
      caminho: "E:\\Videos\\Sobre o tempo.mp4",
      url: vertical ? "ensaio/amostra_em_pe.webm" : "ensaio/amostra_deitada.webm",
      info: vertical ? { largura: 1080, altura: 1920, duracao: 40 } : { largura: 1920, altura: 1080, duracao: 40 },
      limite,
      legenda: vertical ? "Sobre o tempo — Reels.srt" : "Sobre o tempo — ensaio.srt",
    }),
    abrir_legenda: async () => {
      let t = 0.6;
      const falas = frases.map((f) => {
        const ini = t, fim = t + 1.2 + f.length * 0.055; t = fim + 0.35;
        return { inicio: +ini.toFixed(3), fim: +fim.toFixed(3), texto: f, palavras: null };
      });
      return { nome: vertical ? "Sobre o tempo — Reels.srt" : "Sobre o tempo — ensaio.srt", falas, depois_do_fim: 0 };
    },
    // ----- ateliê de Vídeo (ensaio) -----
    edicao_abrir: async () => {
      setTimeout(() => app.receber({ tipo: "edicao_midia", fonte: "f1", tira: "ensaio/edicao_tira.jpg" }), 400);
      setTimeout(() => app.receber({ tipo: "edicao_midia", fonte: "f1", onda: "ensaio/edicao_onda.png" }), 700);
      return { id: "f1", nome: "Entre o silêncio e a palavra.mp4", caminho: "E:\\Videos\\Entre o silêncio e a palavra.mp4",
               pasta: "E:\\Videos", url: "ensaio/amostra_edicao.webm",
               info: { largura: 1920, altura: 1080, duracao: 30, tem_audio: true, fps: 24 } };
    },
    edicao_importar_caminhos: async () => apiEnsaio.edicao_importar(),
    biblioteca_listar: async () => {
      const tipos = ["projeto", "legendas", "video"], nomes = ["Entrevista com a mestra", "Aula 0", "Piloto", "Treino de kata", "Podcast ep. ", "Reels da semana "];
      const itens = Array.from({ length: 42 }, (_, i) => {
        const t = tipos[i % 3], d = new Date(Date.now() - i * 5.3e6);
        const q = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
        const nome = `${nomes[i % nomes.length]}${i}${t === "projeto" ? ".ggtic" : ".mp4"}`;
        // ensaio: projetos com uma "capa" desenhada (no app de verdade é a capa salva ou um quadro do vídeo)
        const cores = [["#6b4a2a", "#1d2836"], ["#2b4a5e", "#141b24"], ["#5a2e3a", "#1b1316"], ["#3f5a3a", "#121812"]][i % 4];
        const miniatura = t === "projeto" && i % 6 !== 4 ? "data:image/svg+xml;utf8," + encodeURIComponent(
          `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 90'><defs><linearGradient id='g' x2='1' y2='1'><stop stop-color='${cores[0]}'/><stop offset='1' stop-color='${cores[1]}'/></linearGradient></defs><rect width='160' height='90' fill='url(#g)'/><circle cx='118' cy='30' r='12' fill='#F0D49A' opacity='.6'/><path d='M0 70 C40 52 80 66 160 56 V90 H0Z' fill='#0d0b0a' opacity='.7'/></svg>`) : undefined;
        return { tipo: t, nome, caminho: `C:\\Users\\Você\\Vídeos\\${nome}`, pasta: "C:\\Users\\Você\\Vídeos", quando: q, da_pasta: i > 35, miniatura };
      });
      return { itens, pasta_projetos: "C:\\Users\\Você\\Documents\\GG-TIC\\Projetos" };
    },
    kit_exportar: async (d) => { apiEnsaio._kit = d; return { nome: "Meu canal.ggkit", caminho: "C:\\Users\\Você\\Documents\\GG-TIC\\Kits\\Meu canal.ggkit", partes: d.video ? ["legenda", "video"] : ["legenda"] }; },
    kit_importar: async () => ({ nome: "Canal GGPD", estilos: await apiEnsaio.estilos_listar?.(),
      legenda: { estilo_id: "filosofico", karaoke: "atual", animacao: "desfoque", cor_destaque: "#7FD1B9", posicao: 12, ritmo: "ensaio" },
      video: { cor: { contraste: 22, saturacao: -18, temperatura: 12, vinheta: 45 }, formato: "original", ritmo: "ensaio" } }),
    // ensaio: as falas do vídeo de exemplo (30 s), com hesitações e as mesmas pausas dos marcadores
    edicao_reverso: async (fid, ini, fim) => {        // ensaio: finge inverter (a "cópia" é o mesmo vídeo)
      let v = 0;
      const id = setInterval(() => {
        v = Math.min(1, v + 0.25);
        app.receber({ tipo: "edicao_reverso", etapa: "progresso", origem: fid, valor: v });
        if (v >= 1) {
          clearInterval(id);
          const f = window.atelieVideo?._ev?.fontes?.[fid] || {};
          app.receber({ tipo: "edicao_reverso", etapa: "fim", ok: true, origem: fid, ini, fim,
            fonte: { ...f, id: fid + "r", nome: (f.nome || "video") + " (ao contrário)", info: { ...(f.info || {}), duracao: fim - ini } } });
        }
      }, 150);
      return { ok: true };
    },
    edicao_reverso_cancelar: async () => {},
    edicao_situacao: async () => window.__situacao || null,
    edicao_fechar: async () => {},
    edicao_trocar_som: async (fid, som, a, b) => {      // ensaio: finge ouvir e gravar (a "cópia" é o mesmo vídeo)
      let v = 0;
      const id = setInterval(() => {
        v = Math.min(1, v + 0.2);
        const etapa = a == null ? "ouvindo" : "gravando";
        app.receber({ tipo: "edicao_troca_som", etapa, valor: v });
        if (v < 1) return;
        clearInterval(id);
        const f = window.atelieVideo?._ev?.fontes?.[fid] || {};
        app.receber(a == null ? { tipo: "edicao_troca_som", etapa: "encaixe", ...(window.__encaixe || { achou: true, a: 1, b: 1.25, cortes: false, fora: null }) }
          : { tipo: "edicao_troca_som", etapa: "fim", fonte: { ...f, id: `${fid}s${Date.now()}`, nome: (f.nome || "video").replace(/(\.\w+)$/, " (som trocado)$1") } });
      }, 120);
      return { ok: true };
    },
    edicao_trocar_som_cancelar: async () => {},
    edicao_batidas: async (fid) => {           // ensaio: 120 BPM, o "1" a cada 4
      await new Promise((r) => setTimeout(r, 400));
      const tempos = []; for (let t = 0.25; t < 600; t += 0.5) tempos.push(+t.toFixed(3));
      return { pronto: true, fonte: fid, bpm: 120, batidas: tempos, fortes: tempos.filter((_, i) => i % 4 === 0) };
    },
    edicao_falas: async (fid, modelo, soCache) => {
      const frases = [[0.4, "Toda história começa no silêncio, antes da primeira palavra."],
        [4.8, "É, hã, a gente às vezes tem pressa de preencher esse espaço."], [8.6, "Mas o silêncio também conta coisas."],
        [12.3, "Ele mostra o que a imagem sozinha não diz, sabe?"], [15.4, "Hum, repare na luz, repare no tempo de cada gesto."],
        [21.2, "E quando a palavra chega, ela chega inteira."], [25.0, "É isso. Até o próximo vídeo."]];
      const palavras = [];
      let fimAnt = 0;
      frases.forEach(([t0, frase]) => {
        t0 = Math.max(t0, fimAnt + 0.35);                 // sempre em ordem, com um respiro entre as frases
        frase.split(" ").forEach((p) => {
          const d = 0.12 + p.length * 0.035; palavras.push([+t0.toFixed(2), +(t0 + d).toFixed(2), p]); t0 += d + 0.07; fimAnt = t0;
        });
      });
      const r = { modelo: "small", idioma: "pt", palavras };
      if (apiEnsaio._falas?.[fid]) return { pronto: true, fonte: fid, ...r };
      if (soCache) return { nada: true, modelo: "small" };
      (apiEnsaio._falas ||= {})[fid] = true;
      [0.05, 0.12, 0.35, 0.6, 0.85, 1].forEach((v, i) => setTimeout(() => app.receber({ tipo: "edicao_falas", etapa: "progresso", fonte: fid, valor: v,
        texto: v < 0.1 ? "Separando o som…" : `Ouvindo as falas… ${Math.round(v * 100)}%` }), 250 + i * 260));
      setTimeout(() => app.receber({ tipo: "edicao_falas", etapa: "fim", fonte: fid, ok: true, ...r }), 1900);
      return { comecou: true, modelo: "small" };
    },
    edicao_falas_cancelar: async () => null,
    edicao_momentos: async (fids) => Object.fromEntries(fids.map((f) => [f, { pausas: [[3.2, 4.6], [11.0, 12.1], [19.4, 21.0]], picos: [{ t: 7.5, acima: 9 }, { t: 15.8, acima: 7 }, { t: 25.2, acima: 11 }] }])),
    autosalvar_info: async () => ({ ligado: apiEnsaio._auto ?? true, pasta: "C:\\Users\\Você\\Documents\\GG-TIC\\Projetos", padrao: true, projeto: null }),
    autosalvar_config: async (ligado) => { if (ligado !== null && ligado !== undefined) apiEnsaio._auto = ligado; return apiEnsaio.autosalvar_info(); },
    autosalvar_abrir_pasta: async () => null,
    edicao_autosalvar: async () => ({ nome: "Entre o silêncio e a palavra.ggtic", caminho: "C:\\Users\\Você\\Documents\\GG-TIC\\Projetos\\Entre o silêncio e a palavra.ggtic",
                                      pasta: "C:\\Users\\Você\\Documents\\GG-TIC\\Projetos", novo: true, hora: new Date().toTimeString().slice(0, 5) }),
    lote_de_caminhos: async () => apiEnsaio.escolher_videos(),
    edicao_importar: async (tipo) => {
      setTimeout(() => app.receber({ tipo: "edicao_midia", fonte: "f3", tira: "ensaio/em_pe_tira.jpg" }), 400);
      setTimeout(() => app.receber({ tipo: "edicao_midia", fonte: "f4", onda: "ensaio/musica_onda.png" }), 500);
      return [
        { id: "f2", nome: "logo GG-TIC.png", caminho: "E:\\Imagens\\logo GG-TIC.png", pasta: "E:\\Imagens",
          url: "imagens/logo.png", info: { largura: 512, altura: 512, duracao: 0, imagem: true } },
        { id: "f3", nome: "bastidores em pé.mp4", caminho: "E:\\Videos\\bastidores em pé.mp4", pasta: "E:\\Videos",
          url: "ensaio/amostra_em_pe.webm", info: { largura: 1080, altura: 1920, duracao: 40, tem_audio: false, fps: 15 } },
        { id: "f5", nome: "apresentador (tela verde).mp4", caminho: "E:\\Videos\\verde.mp4", pasta: "E:\\Videos",
          url: "ensaio/verde_ensaio.webm", info: { largura: 480, altura: 270, duracao: 10, tem_audio: false, fps: 24 } },
        { id: "f4", nome: "Trilha suave.ogg", caminho: "E:\\Musicas\\Trilha suave.ogg", pasta: "E:\\Musicas",
          url: "ensaio/musica_ensaio.ogg", info: { largura: 0, altura: 0, duracao: 20, tem_audio: true, so_audio: true } },
      ].filter((f) => !tipo || tipo === (f.info.so_audio ? "audio" : f.info.imagem ? "imagem" : "video"));
    },
    edicao_previa: async () => false,
    edicao_quadro: async () => ({ url: "ensaio/edicao_tira.jpg" }),
    edicao_salvar: async (tela, como) => { ensaioProjeto = JSON.parse(JSON.stringify(tela)); return { nome: "Entre o silêncio e a palavra.ggtic", caminho: "E:\\Videos\\Entre o silêncio e a palavra.ggtic" }; },
    edicao_rascunho: async () => true,
    edicao_rascunho_info: async () => ({ salvo_em: "2026-12-09 22:40:12", video: "Entre o silêncio e a palavra.mp4", clipes: 3 }),
    edicao_abrir_projeto: async () => {
      const f1 = await apiEnsaio.edicao_abrir();
      const outras = await apiEnsaio.edicao_importar();
      const tela = ensaioProjeto || { v1: [{ id: "c1", fonte: "f1", ini: 0, fim: 10 }, { id: "c2", fonte: "f1", ini: 14, fim: 22 },
        { id: "c3", fonte: "f3", ini: 0, fim: 6 }], v2: [], tx: [], a2: [], fx: [], marcadores: [], proximoId: 10 };
      return { tela, principal: "f1", nome: "Entre o silêncio e a palavra.ggtic",
               fontes: [f1, ...outras.filter((f) => f.id !== "f5")], faltando: [{ id: "f5", nome: "apresentador (tela verde).mp4", caminho: "E:\\Videos\\verde.mp4" }] };
    },
    edicao_procurar_fonte: async () => null,
    // ----- Fase M (ensaio)
    versao: async () => "2.5.1",
    atualizacao_verificar: async (forcar) => location.search.includes("atualizacao")
      ? { atual: "2.5.1", configurado: true, nova: true, versao: "2.6.0", data: "2027-03-15", url: "https://exemplo.com/GG-TIC.exe",
          notas: "Exemplo de aviso de versão nova (modo de ensaio).", instalavel: true }
      : { atual: "2.5.1", configurado: false, nova: false },
    atualizacao_pular: async () => {},
    atualizacao_baixar: async () => {
      let feito = 0; const total = 187 * 1048576;
      clearInterval(window._ensaioAtu);
      window._ensaioAtu = setInterval(() => {
        feito = Math.min(total, feito + total / 25);
        app.receber({ tipo: "atualizacao_progresso", feito, total });
        if (feito >= total) { clearInterval(window._ensaioAtu); app.receber({ tipo: "atualizacao_pronta", ok: true, versao: "2.6.0" }); }
      }, 120);
      return { ok: true };
    },
    atualizacao_cancelar: async () => { clearInterval(window._ensaioAtu); app.receber({ tipo: "atualizacao_pronta", ok: false, cancelado: true }); },
    atualizacao_instalar: async () => ({ ok: true, fechar: true }),
    abrir_link: async () => true,
    sobre: async () => SOBRE_ENSAIO,
    sobre_atualizacao_auto: async (v) => { SOBRE_ENSAIO.atualizacao_auto = !!v; return !!v; },
    abrir_documento: async () => true,
    cancelar_desligamento: async () => {},
    plugins_listar: async () => (localStorage.getItem("ensaio_plugin") ? [{ ...PLUGIN_ENSAIO_INFO, ativo: localStorage.getItem("ensaio_plugin") === "1",
      codigo_permitido: !!localStorage.getItem("ensaio_plugin_cod") }] : []),
    plugins_contribuicoes: async () => (localStorage.getItem("ensaio_plugin") === "1"
      ? { estilos: PLUGIN_ENSAIO.estilos, tons: PLUGIN_ENSAIO.tons.map((t) => ({ ...t, plugin: PLUGIN_ENSAIO.nome })),
          presets: PLUGIN_ENSAIO.presets.map((x, n) => ({ ...x, id: `pl_ex_${n}`, plugin: PLUGIN_ENSAIO.nome })), vocabularios: {} }
      : { estilos: [], tons: [], presets: [], vocabularios: {} }),
    plugins_exemplo: async () => { localStorage.setItem("ensaio_plugin", "1"); return apiEnsaio.plugins_listar(); },
    plugins_ligar: async (id, on) => { localStorage.setItem("ensaio_plugin", on ? "1" : "0"); return apiEnsaio.plugins_listar(); },
    plugins_permitir_codigo: async (id, on) => { on ? localStorage.setItem("ensaio_plugin_cod", "1") : localStorage.removeItem("ensaio_plugin_cod"); return apiEnsaio.plugins_listar(); },
    plugins_remover: async () => { localStorage.removeItem("ensaio_plugin"); return []; },
    plugins_instalar: async () => null,
    plugins_abrir_pasta: async () => {},
    // ----- Fase L (ensaio): a IA de mentirinha (mostra o fluxo)
    ia_situacao: async () => [{ id: "fundo", nome: "Recorte de pessoas (fundo)", mb: 15, baixado: !!window._iaFundo },
                              { id: "rostos", nome: "Detector de rostos", mb: 1.2, baixado: true },
                              { id: "traducao", nome: "Tradutor (NLLB-200)", mb: 620, baixado: !!window._iaTrad }],
    ia_cancelar: async () => {},
    ia_baixar: async (id, evento = "edicao_ia") => { let v = 0; const t = setInterval(() => { v += 0.25;
      app.receber({ tipo: evento, etapa: v >= 1 ? "fim" : "progresso", tarefa: `baixar:${id}`, valor: v, ok: true, resultado: id });
      if (v >= 1) { clearInterval(t); if (id === "fundo") window._iaFundo = 1; if (id === "traducao") window._iaTrad = 1; } }, 150); return true; },
    ia_remover_fundo: async (fid) => { setTimeout(() => app.receber({ tipo: "edicao_ia", etapa: "fim", tarefa: "fundo", ok: true, segundos: 42,
      resultado: { fonte: fid, url: "ensaio/verde_ensaio.webm" } }), 500); return true; },
    ia_rostos: async (fid, ini, fim) => { setTimeout(() => app.receber({ tipo: "edicao_ia", etapa: "fim", tarefa: "rostos", ok: true, segundos: 3,
      resultado: [{ inicio: ini + 1, fim: ini + 5, w: 0.12, h: 0.2, pontos: [{ t: ini + 1, x: 0.3, y: 0.4 }, { t: ini + 3, x: 0.5, y: 0.45 }, { t: ini + 5, x: 0.6, y: 0.4 }] }] }), 400); return true; },
    ia_rastrear: async (fid, ini, fim, caixa) => { setTimeout(() => app.receber({ tipo: "edicao_ia", etapa: "fim", tarefa: "rastrear", ok: true, segundos: 2,
      resultado: [0, 1, 2, 3].map((k) => ({ t: ini + k, x: caixa.x + 0.08 * k, y: caixa.y })) }), 400); return true; },
    ia_traduzir: async (textos) => { setTimeout(() => app.receber({ tipo: "traducao", etapa: "fim", tarefa: "traduzir", ok: true, segundos: 4,
      resultado: textos.map((t) => `[EN] ${t}`) }), 500); return true; },
    legendas_salvar_traducao: async (f, idioma) => ({ nome: `Sobre o tempo.${idioma}.srt`, caminho: "E:\\Videos" }),
    // ----- Fase K (ensaio)
    edicao_ouvir_limpo: async () => ({ url: "ensaio/musica_ensaio.ogg" }),
    narracao_iniciar: async () => (window._ensaioNarr = 0, "n1"),
    narracao_parte: async (id, b64) => { window._ensaioNarr += b64.length; return true; },
    narracao_fim: async () => ({ id: `fn${Date.now() % 1000}`, nome: "narração 2026-12-10 14-30-00.m4a", caminho: "E:\\Videos\\GG-TIC narrações\\narração.m4a",
      pasta: "E:\\Videos\\GG-TIC narrações", url: "ensaio/musica_ensaio.ogg",
      info: { largura: 0, altura: 0, duracao: 6, tem_audio: true, so_audio: true } }),
    narracao_descartar: async () => {},
    versoes_listar: async () => [
      { arquivo: "v3", quando: "10/12/2026 14:05:12", tipo: "auto", clipes: 4, textos: 2, sobre: 1, musicas: 1 },
      { arquivo: "v2", quando: "10/12/2026 13:58:40", tipo: "salvo", clipes: 3, textos: 1, sobre: 0, musicas: 1 },
      { arquivo: "v1", quando: "09/12/2026 22:41:03", tipo: "salvo", clipes: 3, textos: 0, sobre: 0, musicas: 0 }],
    versoes_abrir: async () => apiEnsaio.edicao_abrir_projeto(),
    // ----- Fase J (ensaio)
    presets_listar: async () => [...JSON.parse(localStorage.getItem("ensaio_presets") || "[]"), ...(await apiEnsaio.plugins_contribuicoes()).presets],
    presets_salvar: async (p) => { const l = (await apiEnsaio.presets_listar()).filter((x) => x.nome !== p.nome);
      l.push({ ...p, id: "u_" + p.nome.toLowerCase().replace(/\W+/g, "") }); localStorage.setItem("ensaio_presets", JSON.stringify(l)); return l; },
    presets_remover: async (id) => { const l = (await apiEnsaio.presets_listar()).filter((x) => x.id !== id); localStorage.setItem("ensaio_presets", JSON.stringify(l)); return l; },
    definir_tela_cheia: async () => true,
    // ----- Fase I (ensaio): estilos próprios
    estilos_listar: async () => listarEnsaio(),
    estilos_biblioteca: async () => bibliotecaEnsaio,
    estilos_salvar: async (cru, novo) => {
      const meus = meusEnsaio();
      let id = cru.id && !novo ? cru.id : "p_" + (cru.nome || "estilo").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_");
      while ((novo || !cru.id) && listarEnsaio().some((e) => e.id === id)) id += "_2";
      const editar = { ...estilosBase.find((e) => e.id === (cru.base || "classico")).editar, ...cru, id, proprio: true };
      const e = { ...estiloParaTela(editar), id, nome: cru.nome || "Meu estilo", descricao: cru.descricao || "Seu estilo",
                  base: editar.base, proprio: true, editar };
      const i = meus.findIndex((x) => x.id === id);
      if (i >= 0) meus[i] = e; else meus.push(e);
      localStorage.setItem("ensaio_estilos", JSON.stringify(meus));
      return { estilo: e, estilos: listarEnsaio() };
    },
    estilos_remover: async (id) => { localStorage.setItem("ensaio_estilos", JSON.stringify(meusEnsaio().filter((e) => e.id !== id))); return listarEnsaio(); },
    estilos_exportar: async (id) => ({ nome: `${id}.ggestilo`, caminho: "E:\\Estilos" }),
    estilos_importar: async () => null,
    // ----- Fase H (ensaio): corretor com um mini dicionário de erros
    ortografia_preparar: async () => true,
    ortografia_conferir: async (textos) => {
      const erros = { voce: ["você"], nao: ["não"], concerteza: ["com certeza"], escrevu: ["escreveu", "escrevi"], saudadi: ["saudade"] };
      const pessoal = JSON.parse(localStorage.getItem("ensaio_dic") || "[]").map((p) => p.toLowerCase());
      return textos.map((t) => [...t.matchAll(/\p{L}+/gu)].filter((m) => erros[m[0].toLowerCase()] && !pessoal.includes(m[0].toLowerCase()))
        .map((m) => ({ palavra: m[0], inicio: m.index, fim: m.index + m[0].length, sugestoes: erros[m[0].toLowerCase()] })));
    },
    ortografia_adicionar: async (p) => { const l = JSON.parse(localStorage.getItem("ensaio_dic") || "[]"); l.push(p); localStorage.setItem("ensaio_dic", JSON.stringify(l)); return l; },
    // ----- Fase G (ensaio): recentes, rascunho de legendas, desempenho -----
    recentes_listar: async () => JSON.parse(localStorage.getItem("ensaio_recentes") || "null") ?? [
      { tipo: "projeto", nome: "Entre o silêncio e a palavra.ggtic", caminho: "E:\\Videos\\Entre o silêncio e a palavra.ggtic", quando: "2026-12-09 22:41" },
      { tipo: "legendas", nome: "Sobre o tempo.mp4", caminho: "E:\\Videos\\Sobre o tempo.mp4", quando: "2026-12-09 18:02" },
      { tipo: "video", nome: "bastidores.mp4", caminho: "E:\\Videos\\bastidores.mp4", quando: "2026-12-08 10:15" }],
    recentes_remover: async (c) => {
      const l = (await apiEnsaio.recentes_listar()).filter((r) => r.caminho !== c);
      localStorage.setItem("ensaio_recentes", JSON.stringify(l)); return l;
    },
    recentes_abrir: async (tipo) => tipo === "projeto" ? { tipo, ...(await apiEnsaio.edicao_abrir_projeto()) }
      : tipo === "video" ? { tipo, fonte: await apiEnsaio.edicao_abrir() } : { tipo, video: await apiEnsaio.escolher_video() },
    legendas_rascunho: async (d) => { localStorage.setItem("ensaio_rascunho_leg", JSON.stringify({ ...d, salvo_em: new Date().toLocaleString("pt-BR") })); return true; },
    legendas_rascunho_info: async () => {
      const d = JSON.parse(localStorage.getItem("ensaio_rascunho_leg") || "null");
      return d ? { video: "Sobre o tempo — ensaio.mp4", existe: true, falas: d.falas.length, salvo_em: d.salvo_em } : null;
    },
    legendas_rascunho_descartar: async () => localStorage.removeItem("ensaio_rascunho_leg"),
    legendas_recuperar: async () => {
      const d = JSON.parse(localStorage.getItem("ensaio_rascunho_leg") || "null");
      return d ? { video: await apiEnsaio.escolher_video(), ...d } : { problema: { titulo: "Nada para recuperar", mensagem: "", dica: "" } };
    },
    desempenho_ler: async () => {
      const d = { modo: "auto", proxy: "auto", indicador: true, ...JSON.parse(localStorage.getItem("ensaio_desempenho") || "{}") };
      d.efetivo = d.modo === "auto" ? "normal" : d.modo; d.maquina = { nucleos: 8, ram_gb: 15.9 };
      if (!window._ensaioRecursos) window._ensaioRecursos = setInterval(() => app.receber({ tipo: "recursos",
        cpu: Math.round(8 + Math.random() * 30), gpu: Math.round(Math.random() * 12), ram: 54 + Math.round(Math.random() * 4) }), 2500);
      return d;
    },
    desempenho_salvar: async (n) => {
      const d = { ...JSON.parse(localStorage.getItem("ensaio_desempenho") || "{}"), ...n };
      localStorage.setItem("ensaio_desempenho", JSON.stringify(d)); return apiEnsaio.desempenho_ler();
    },
    atalhos_carregar: async () => JSON.parse(localStorage.getItem("ensaio_atalhos") || "{}"),
    atalhos_salvar: async (m) => { localStorage.setItem("ensaio_atalhos", JSON.stringify(m)); return true; },
    edicao_destino: async () => "E:\\Videos\\Editados",
    edicao_capa: async () => ({ nome: "Entre o silêncio e a palavra_capa.jpg", caminho: "E:\\Videos\\capa.jpg",
                                url: "ensaio/edicao_tira.jpg" }),
    edicao_exportar: async () => {
      // ensaio da fila: uma exportação por vez, as outras esperam
      window._ensaioFila = window._ensaioFila || [];
      const tarefa = { id: `e${Date.now()}`, estado: "na fila", valor: 0, nome: "Entre o silêncio e a palavra" };
      window._ensaioFila.push(tarefa);
      const enviar = () => app.receber({ tipo: "edicao_fila", fila: window._ensaioFila.filter((t) => ["na fila", "exportando"].includes(t.estado)) });
      const proxima = () => {
        const t = window._ensaioFila.find((x) => x.estado === "na fila");
        if (!t) return enviar();
        t.estado = "exportando"; enviar();
        const id = setInterval(() => {
          if (ensaioCancelar) { clearInterval(id); ensaioCancelar = false; t.estado = "feita";
            app.receber({ tipo: "edicao_fim", ok: false, cancelado: true, tarefa: t.id }); return proxima(); }
          t.valor = Math.min(1, t.valor + 0.07);
          app.receber({ tipo: "edicao_progresso", valor: t.valor, tarefa: t.id });
          if (t.valor >= 1) { clearInterval(id); t.estado = "feita";
            app.receber({ tipo: "edicao_fim", ok: true, nome: "Entre o silêncio e a palavra_editado.mp4",
                          caminho: "E:\\Videos\\Entre o silêncio e a palavra_editado.mp4", segundos: 4, tarefa: t.id });
            proxima(); }
        }, 280);
      };
      if (!window._ensaioFila.some((x) => x.estado === "exportando")) proxima(); else enviar();
      return tarefa.id;
    },
    edicao_cancelar_exportacao: async () => { ensaioCancelar = true; },
    edicao_legendar: async () => apiEnsaio.escolher_video(),
    vocabulario_carregar: async () => ({ atual: ensaioVocab.atual, listas: { ...ensaioVocab.listas } }),
    vocabulario_salvar_lista: async (nome, txt) => { ensaioVocab.listas[nome] = txt; ensaioVocab.atual = txt; return apiEnsaio.vocabulario_carregar(); },
    vocabulario_remover_lista: async (nome) => { delete ensaioVocab.listas[nome]; return apiEnsaio.vocabulario_carregar(); },
    quebrar: async (txt) => {
      // versão simplificada da regra do Python (legendas/texto.py), só para o ensaio
      const corrido = txt.replace(/\s+/g, " ").trim();
      if (corrido.length <= limite) return { texto: corrido };
      const p = corrido.split(" ");
      let melhor = corrido, nota = Infinity;
      for (let i = 1; i < p.length; i++) {
        const a = p.slice(0, i).join(" "), b = p.slice(i).join(" ");
        const n = Math.abs(a.length - b.length) + (/[,.;:!?]$/.test(p[i - 1]) ? -10 : 0);
        if (n < nota) { nota = n; melhor = `${a}\n${b}`; }
      }
      return { texto: melhor };
    },
    criar_previa: async () => false,
    abrir_pasta: async () => mostrarStatus("(ensaio) Aqui o gerenciador de arquivos abriria a pasta do vídeo."),
    modelos_listar: async () => ({
      memoria_gb: 16, baixando: ensaioBaixando, na_tela: ensaioModelos.filter((m) => m.baixado || m.padrao).map((m) => m.id),
      modelos: ensaioModelos,
    }),
    modelos_baixar: async (id) => {
      ensaioBaixando = id; let v = 0;
      const t = setInterval(() => {
        v += 0.12;
        if (v < 1) return app.receber({ tipo: "modelo", id, estado: "progresso", valor: v, mb: Math.round(v * 485) });
        clearInterval(t); ensaioBaixando = null;
        Object.assign(ensaioModelos.find((m) => m.id === id), { baixado: true, no_disco_mb: 484 });
        app.receber({ tipo: "modelo", id, estado: "pronto" });
      }, 300);
      return true;
    },
    modelos_cancelar: async () => {},
    modelos_remover: async (id) => { Object.assign(ensaioModelos.find((m) => m.id === id), { baixado: false, no_disco_mb: 0 }); return { ok: true }; },
    modelos_padrao: async (id) => ensaioModelos.forEach((m) => (m.padrao = m.id === id)),
    escolher_videos: async () => [
      { nome: "Gameplay — chefe final.mp4", caminho: "E:\\Videos\\Gameplay — chefe final.mp4", info: { largura: 1920, altura: 1080, duracao: 742 }, problema: null },
      { nome: "Música — Sobre o tempo.mp4", caminho: "E:\\Videos\\Música — Sobre o tempo.mp4", info: { largura: 1080, altura: 1920, duracao: 199 }, problema: null },
      { nome: "Gravação de tela (sem som).mp4", caminho: "E:\\Videos\\Gravação de tela.mp4", info: { largura: 1920, altura: 1080, duracao: 95 },
        problema: { titulo: "Este vídeo não tem áudio", mensagem: "Não há fala para transcrever.", dica: "Confira se o arquivo certo foi escolhido." } },
      { nome: "Poema lido — Ensaio III.mp4", caminho: "E:\\Videos\\Poema lido.mp4", info: { largura: 1920, altura: 1080, duracao: 312 }, problema: null },
    ],
    processar_lote: async (dados) => {
      let i = 0, v = 0;
      timer = setInterval(() => {
        v += 0.25;
        app.receber({ tipo: "lote_item", i, estado: "processando", valor: Math.min(v, 1), mensagem: v < 0.8 ? "Transcrevendo…" : "Salvando…" });
        app.receber({ tipo: "progresso", valor: (i + Math.min(v, 1)) / dados.videos.length, status: `Vídeo ${i + 1} de ${dados.videos.length} · Transcrevendo… · faltam ~${(dados.videos.length - i) * 2} min` });
        if (v >= 1) {
          app.receber({ tipo: "lote_item", i, estado: "pronto", valor: 1, mensagem: "42 falas · arquivo.srt", pasta: dados.videos[i] });
          i++; v = 0;
          if (i === dados.videos.length) { parar(); app.receber({ tipo: "fim_lote", prontos: i, erros: 0, total: i, cancelado: false }); }
        }
      }, 350);
      return true;
    },
    abrir_pasta_de: async () => mostrarStatus("(ensaio) Aqui o gerenciador de arquivos abriria a pasta."),
    escolher_destino: async () => "D:\\Legendas prontas",
    abrir_diagnostico: async () => mostrarStatus("(ensaio) Aqui o gerenciador de arquivos mostraria o arquivo gg-tic.log."),
    ajustar: async (txt, palavras, inicio, fim) => {
      // versão simplificada (o Python real mantém os tempos das palavras que não mudaram)
      const { texto } = await apiEnsaio.quebrar(txt);
      return { texto, palavras: estimarPalavras(texto, inicio, fim) };
    },
    dividir_longa: async (txt, inicio, fim) => {
      // versão simplificada (o Python real usa legendas/texto.py → segmentar):
      // corta ao meio, de novo e de novo, até cada pedaço caber em 2 linhas
      const cabe = (t) => t.length <= limite * 1.8;
      const partir = (palavras, ini, fi) => {
        const t = palavras.join(" ");
        if (cabe(t) || palavras.length < 2) return [{ inicio: ini, fim: fi, palavras }];
        const meio = Math.ceil(palavras.length / 2);
        const corte = ini + (fi - ini) * (palavras.slice(0, meio).join(" ").length / t.length);
        return [...partir(palavras.slice(0, meio), ini, corte), ...partir(palavras.slice(meio), corte, fi)];
      };
      const pedacos = partir(txt.replace(/\s+/g, " ").trim().split(" "), inicio, fim);
      return Promise.all(pedacos.map(async (p) => {
        const texto = (await apiEnsaio.quebrar(p.palavras.join(" "))).texto;
        return { inicio: p.inicio, fim: p.fim, texto, palavras: estimarPalavras(texto, p.inicio, p.fim) };
      }));
    },
    transcrever: async () => {
      let i = 0, t = 1.2;
      app.receber({ tipo: "log", texto: "Extraindo áudio mono 16 kHz com FFmpeg…" });
      timer = setInterval(async () => {
        const dur = 2 + frases[i].length / 18;
        const { texto } = await apiEnsaio.quebrar(frases[i]);   // o Python real já entrega as linhas organizadas
        app.receber({ tipo: "segmento", i: i + 1, inicio: t, fim: t + dur, texto, palavras: estimarPalavras(texto, t, t + dur) });
        t += dur + 0.4;
        i++;
        app.receber({ tipo: "progresso", valor: i / frases.length, status: `Transcrevendo… ${Math.round(i / frases.length * 100)}% do áudio` });
        if (i === frases.length) {
          parar();
          app.receber({ tipo: "transcrito", status: "Transcrição concluída. Revise o texto e finalize." });
        }
      }, 900);
      return true;
    },
    finalizar: async (dados) => {
      let p = 0;
      app.receber({ tipo: "log", texto: `Recebidas ${dados.falas.length} falas, estilo ${dados.estilo}, altura ${dados.posicao}%.` });
      timer = setInterval(() => {
        p += 0.2;
        app.receber({ tipo: "progresso", valor: p, status: `Queimando a legenda… ${Math.round(p * 100)}%` });
        if (p >= 1) {
          parar();
          const nomes = dados.arquivos.map((a) => (a === "txt" ? "Sobre o tempo_transcricao.txt" : `Sobre o tempo.${a}`));
          if (dados.saida !== "srt") nomes.push("Sobre o tempo_legendado.mp4");
          app.receber({ tipo: "fim", status: "Concluído.", erro: false, queimou: dados.saida !== "srt", arquivos: nomes });
        }
      }, 400);
      return true;
    },
    cancelar: async () => {
      if (estado.atelie === "video") { ensaioCancelar = true; return; }
      parar();
      if (estado.fase === "lote") {
        estado.lote.forEach((v, i) => { if (v.estado === "processando" || v.estado === "aguardando")
          app.receber({ tipo: "lote_item", i: estado.loteIndices.indexOf(i), estado: v.estado === "processando" ? "cancelado" : "pulado", mensagem: "" }); });
        return app.receber({ tipo: "fim_lote", prontos: estado.lote.filter((v) => v.estado === "pronto").length, erros: 0, total: estado.loteIndices.length, cancelado: true });
      }
      app.receber({ tipo: "log", texto: "Processo cancelado." });
      app.receber({ tipo: "fim", status: "Cancelado.", erro: false, cancelado: true });
    },
  };
  return apiEnsaio;
}


/* ======================================= erros nunca ficam em silêncio */
function mostrarErro(msg) {
  registrar(`Erro na tela: ${msg}`, true);
  const curto = String(msg || "").replace(/^Uncaught\s+/, "").slice(0, 70);
  mostrarStatus(`Algo deu errado${curto ? ` (${curto})` : ""}. Veja o Registro.`, true);
}
// avisos do navegador que não são erros de verdade (nada parou de funcionar): só vão para o arquivo de registro
const ERRO_INOFENSIVO = /ResizeObserver loop|Script error\.?$|AbortError|The play\(\) request was interrupted/i;
const avisosVistos = new Set();
window.addEventListener("error", (e) => {
  if (ERRO_INOFENSIVO.test(e.message || "")) {      // uma vez por sessão: repetido, enchia o registro e apagava o que importa
    if (!avisosVistos.has(e.message)) { avisosVistos.add(e.message); api?.registrar_pagina?.("info", `Aviso do navegador: ${e.message}`); }
    return;
  }
  mostrarErro(e.message);
  api?.registrar_pagina?.("aviso", `Erro de JS: ${e.message} (${e.filename || "?"}:${e.lineno || "?"})`);
});
window.addEventListener("unhandledrejection", (e) => {
  const msg = e.reason && e.reason.message || e.reason;
  if (ERRO_INOFENSIVO.test(String(msg || "")) || e.reason?.name === "AbortError") return;
  mostrarErro(msg);
  api?.registrar_pagina?.("aviso", `Promessa rejeitada: ${msg}`);
});

// Se a tela abrir "crua" (sem as cores do tema), deixa no gg-tic.log o que o WebView2
// recebeu de cada folha de estilo, para dar para descobrir a causa.
function conferirEstilo() {
  const raiz = getComputedStyle(document.documentElement);
  if (raiz.getPropertyValue("--tinta").trim()) return;
  const folhas = [...document.styleSheets].map((f) => {
    let regras = "?";
    try { regras = f.cssRules.length; } catch { /* outra origem */ }
    return `${f.href || "(inline)"} regras=${regras}`;
  });
  api?.registrar_pagina?.("aviso", `Estilo não aplicou. Folhas: ${folhas.join(" | ")} · ${navigator.userAgent}`);
}


/* ================================== quem está do outro lado? */
// O pywebview monta a ponte em DUAS etapas: primeiro cria window.pywebview
// (vazio) e só depois coloca os comandos dentro de window.pywebview.api.
let conectado = false;
function conectar(qual) {
  if (conectado) return;
  conectado = true;
  api = qual;
  setTimeout(conferirEstilo, 4000);   // depois da nova tentativa do index.html
  iniciar().finally(fecharAbertura);
}
const pronto = () => window.pywebview && window.pywebview.api &&
                     typeof window.pywebview.api.opcoes === "function";
window.addEventListener("pywebviewready", () => { if (pronto()) conectar(window.pywebview.api); });
const inicioEspera = Date.now();
const espera = setInterval(() => {
  if (conectado) return clearInterval(espera);
  if (pronto()) {
    clearInterval(espera);
    conectar(window.pywebview.api);
  } else if (!window.pywebview && Date.now() - inicioEspera > 2500) {
    clearInterval(espera);
    conectar(criarApiDeEnsaio());
  }
}, 100);

/* ============================ perguntas no estilo do GG-TIC (no lugar da caixa "127.0.0.1 diz")
   perguntar(texto, { titulo, sim, nao, perigo }) → Promise<boolean>. Enter = sim, Esc = não. */
function perguntar(texto, op = {}) {
  if (window.__perguntaAuto != null) return Promise.resolve(!!window.__perguntaAuto);   // só nos testes automáticos
  return new Promise((resolve) => {
    const fundo = document.createElement("div");
    fundo.className = "modal modal-pergunta";
    // o título é a pergunta: "Abrir outro vídeo? As mudanças…" → título "Abrir outro vídeo?" e o resto embaixo
    let linhas = String(texto).split("\n\n"), titulo = op.titulo;
    if (!titulo) {
      const m = linhas[0].match(/^([^?\n]{3,70}\?)\s+([\s\S]+)$/);
      if (m) { titulo = m[1]; linhas[0] = m[2]; }
      else if (linhas.length > 1 && linhas[linhas.length - 1].length < 90) titulo = linhas.pop();
      else if (/^[^?\n]{3,90}\?$/.test(linhas[0])) { titulo = linhas.shift(); }
      else titulo = "Confirmar";
    }
    if (!linhas.length) linhas = [""];
    fundo.innerHTML = `<div class="modal-caixa" role="alertdialog" aria-modal="true">
      <p class="pergunta-selo">GG-TIC</p>
      <h2></h2><div class="pergunta-texto"></div>
      <div class="acoes-modal">
        <button type="button" class="botao-pequeno" data-r="0"></button>
        <button type="button" class="botao-pequeno ${op.perigo ? "perigo" : "dourado"}" data-r="1"></button>
      </div></div>`;
    fundo.querySelector("h2").textContent = titulo;
    fundo.querySelector(".pergunta-texto").innerHTML = linhas.map((t) => `<p>${t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])).replace(/\n/g, "<br>")}</p>`).join("");
    fundo.querySelector('[data-r="1"]').textContent = op.sim || "Sim";
    fundo.querySelector('[data-r="0"]').textContent = op.nao || "Cancelar";
    const fechar = (r) => { document.removeEventListener("keydown", tecla, true); fundo.remove(); resolve(r); };
    const tecla = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fechar(false); }
      else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); fechar(true); }
    };
    fundo.addEventListener("click", (e) => { const b = e.target.closest("[data-r]"); if (b) fechar(b.dataset.r === "1"); else if (e.target === fundo) fechar(false); });
    document.addEventListener("keydown", tecla, true);
    document.body.appendChild(fundo);
    fundo.hidden = false;
    setTimeout(() => fundo.querySelector('[data-r="1"]').focus(), 30);
  });
}
window.perguntar = perguntar;
// pedirTexto(texto, valorInicial, { titulo, sim }) → Promise<string | null> (null = cancelou)
function pedirTexto(texto, valor = "", op = {}) {
  return new Promise((resolve) => {
    const fundo = document.createElement("div");
    fundo.className = "modal modal-pergunta";
    fundo.innerHTML = `<div class="modal-caixa" role="dialog" aria-modal="true">
      <p class="pergunta-selo">GG-TIC</p><h2></h2><div class="pergunta-texto"><p></p></div>
      <input type="text" class="pergunta-campo" spellcheck="false">
      <div class="acoes-modal"><button type="button" class="botao-pequeno" data-r="0">Cancelar</button>
        <button type="button" class="botao-pequeno dourado" data-r="1"></button></div></div>`;
    fundo.querySelector("h2").textContent = op.titulo || "Nome";
    fundo.querySelector(".pergunta-texto p").textContent = texto;
    fundo.querySelector('[data-r="1"]').textContent = op.sim || "OK";
    const campo = fundo.querySelector("input");
    campo.value = valor || "";
    const fechar = (r) => { fundo.remove(); resolve(r ? campo.value : null); };
    fundo.addEventListener("click", (e) => { const b = e.target.closest("[data-r]"); if (b) fechar(b.dataset.r === "1"); else if (e.target === fundo) fechar(false); });
    campo.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); fechar(true); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fechar(false); } });
    document.body.appendChild(fundo);
    fundo.hidden = false;
    setTimeout(() => { campo.focus(); campo.select(); }, 30);
  });
}
window.pedirTexto = pedirTexto;

/* ============================ cursor do mouse (Desempenho → Cursor) */
(function cursorDoMouse() {
  // "joias-pena" (padrão), "joias-seta" ou "sistema". Quem tinha escolhido os antigos vai para o par Joias.
  const MIGRAR = { pena: "joias-pena", seta: "joias-seta" };
  const aplicar = (v) => {
    document.documentElement.classList.toggle("cursor-joias-seta", v === "joias-seta");
    document.documentElement.classList.toggle("cursor-sistema", v === "sistema");
    document.querySelectorAll("#escolha-cursor .pilula").forEach((b) => b.classList.toggle("ativa", b.dataset.valor === v));
  };
  let atual = "joias-pena";
  try { atual = localStorage.getItem("gg-tic.cursor") || "joias-pena"; } catch { /* sem armazenamento */ }
  atual = MIGRAR[atual] || atual;
  if (!["joias-pena", "joias-seta", "sistema"].includes(atual)) atual = "joias-pena";
  aplicar(atual);
  document.querySelectorAll("#escolha-cursor .pilula").forEach((b) => b.addEventListener("click", () => {
    atual = b.dataset.valor; aplicar(atual);
    try { localStorage.setItem("gg-tic.cursor", atual); } catch { /* sem armazenamento */ }
  }));
  // carrega todas as imagens já na abertura: sem isso, no PRIMEIRO uso (ex.: pegar a agulha) o navegador
  // mostra a mão do Windows enquanto busca o desenho
  ["seta", "seta-clique", "pena-logo", "pena-logo-clique", "mira", "mover", "norte-sul", "leste-oeste",
   "diagonal-1", "diagonal-2", "texto", "mao", "mao-fechada", "linha"].forEach((n) => {
    for (const s of ["", "@2x"]) { const im = new Image(); im.decoding = "sync"; im.src = `cursores/joias/${n}${s}.png`; }
  });
})();

/* v2.5.1: esmaecer as bordas das colunas que rolam (o usuário vê que há mais embaixo/em cima) */
(() => {
  const marcar = (el) => {
    el.classList.toggle("rola-cima", el.scrollTop > 2);
    el.classList.toggle("rola-baixo", el.scrollTop + el.clientHeight < el.scrollHeight - 2);
  };
  document.querySelectorAll(".capitulo-obra").forEach((el) => {
    el.addEventListener("scroll", () => marcar(el), { passive: true });
    new ResizeObserver(() => marcar(el)).observe(el);
    new MutationObserver(() => marcar(el)).observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class"] });
    marcar(el);
  });
})();
