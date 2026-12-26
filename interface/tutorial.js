/* =====================================================================
   GG-TIC · Tutorial interativo (Fase M)

   Uma "lanterna" que ilumina uma parte da tela por vez, com um cartão explicando.
   Cada tela tem o seu roteiro (menu, Legendas, Vídeo). Na primeira vez que você entra
   numa tela, ele aparece sozinho; depois, é só clicar no "?" (ao lado do indicador de CPU)
   ou em "Tutorial" no menu.

   Para mudar um texto ou acrescentar um passo: edite os ROTEIROS abaixo.
   Cada passo: { alvo: "seletor CSS", titulo, texto }. Passos com o alvo escondido são pulados.
   ===================================================================== */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);

  const ROTEIROS = {
    menu: [
      { alvo: ".cartoes-modo", titulo: "Dois ateliês", texto: "Legendas transcreve com o Whisper, revisa e queima a legenda. Vídeo corta, monta, dá cor, som e efeitos. Clique num cartão (ou aperte 1 ou 2)." },
      { alvo: "#menu-recentes", titulo: "Recentes", texto: "Os últimos projetos e vídeos que você abriu. Um clique e você volta de onde parou." },
      { alvo: "#recursos", titulo: "Seu computador agora", texto: "Uso de CPU, placa de vídeo e memória. A engrenagem liga o modo leve para PCs mais fracos, e o ? abre este tutorial na tela em que você estiver." },
      { alvo: ".menu-links", titulo: "Plugins e versão", texto: "Plugins trazem estilos, cores e presets prontos. Clicando na versão, o GG-TIC procura uma atualização no site." },
    ],
    legendas: [
      { alvo: "#btn-video", titulo: "1. O vídeo (ou o áudio)", texto: "Escolha o arquivo. Pode ser vídeo ou só áudio (podcast, entrevista, música)." },
      { alvo: "#btn-lote", titulo: "Vários de uma vez", texto: "No lote, o GG-TIC transcreve e salva um vídeo atrás do outro — e pode até traduzir e desligar o PC no fim." },
      { alvo: "#grupo-modelo", titulo: "2. A escuta", texto: "O modelo do Whisper: maior entende melhor, mas demora mais. Em \"gerenciar\" você baixa outros e vê quanto cada um leva neste PC." },
      { alvo: "#vocabulario", titulo: "Vocabulário", texto: "Nomes e termos que o Whisper costuma errar (Kratos, Nietzsche…). Ele passa a acertar." },
      { alvo: "#grupo-plataforma", titulo: "3. Modelos prontos", texto: "Um clique ajusta tudo para YouTube, Shorts, TikTok ou Reels: estilo, altura, karaokê, animação e saída." },
      { alvo: "#grupo-estilo", titulo: "Estilo da legenda", texto: "Escolha o visual. \"personalizar\" abre o editor (cores, caixa, MAIÚSCULAS) e \"biblioteca\" traz estilos prontos." },
      { alvo: "#btn-principal", titulo: "Começar", texto: "Transcrever! Depois você revisa fala por fala, com prévia ao vivo, corretor ortográfico e Ctrl+Z para tudo." },
      { alvo: "#painel-revisao", titulo: "Revisão", texto: "Clique numa fala para editar. Ctrl+Enter divide, Alt+↑ junta, Ctrl+B destaca uma palavra. Traduzir faz outra versão da legenda." },
    ],
    videoVazio: [
      { alvo: "#av-abrir", titulo: "Abra um vídeo", texto: "O primeiro vídeo vira a base do projeto. Depois você soma outros vídeos, fotos, logos e músicas." },
      { alvo: "#av-abrir-projeto-2", titulo: "…ou um projeto", texto: "Projetos (.ggtic) guardam tudo o que você fez. Se o programa fechar, o rascunho automático oferece continuar." },
    ],
    video: [
      { alvo: "#av-palco-area", titulo: "O palco", texto: "A prévia. Arraste sobreposições e textos aqui; a bolinha muda o tamanho. O botão do canto abre em tela cheia." },
      { alvo: ".av-abas", titulo: "As abas", texto: "Mídia (seus arquivos), Clipe (tudo do item escolhido: tempo, câmera, animação, IA), Som, Formato, Cor e Capa." },
      { alvo: "#av-linha", titulo: "A linha do tempo", texto: "Vídeo 1 é a sequência; por cima ficam logos e vídeos; embaixo, o som e a música. Arraste para mudar a ordem, puxe as bordas para cortar." },
      { alvo: ".av-ferramentas", titulo: "Ferramentas", texto: "Dividir (S), transição (T), texto, desfoque, congelar (F), marcador (M), 🎙 narração e 📊 medidores. Segure A ou D para andar com a agulha." },
      { alvo: "#av-versoes", titulo: "Salvar e versões", texto: "Ctrl+S salva o projeto. Cada salvamento guarda uma versão, e o relógio (Versões) volta a qualquer uma." },
      { alvo: "#av-abrir-exportar", titulo: "Exportar", texto: "Este botão abre o cartão de exportar. Sai o vídeo final, em segundo plano: você continua editando. A engrenagem escolhe YouTube, Shorts, WhatsApp ou os seus presets." },
    ],
  };

  let passos = [], atual = 0, nomeAtual = "";
  const visivel = (el) => el && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden";

  function roteiroDaTela() {
    if (!$("menu").hidden && !$("menu").classList.contains("saindo")) return "menu";
    if (!$("secao-video").hidden) return $("av-editor").hidden ? "videoVazio" : "video";
    return "legendas";
  }
  function abrir(nome = roteiroDaTela()) {
    nomeAtual = nome;
    passos = ROTEIROS[nome].filter((p) => visivel(document.querySelector(p.alvo)));
    if (!passos.length) return;
    atual = 0;
    $("tutorial").hidden = false;
    mostrar();
    try { localStorage.setItem(`gg_tutorial_${nome}`, "1"); } catch { /* ok */ }
  }
  function fechar() { $("tutorial").hidden = true; }
  function mostrar() {
    const p = passos[atual], el = document.querySelector(p.alvo);
    if (!visivel(el)) { if (atual < passos.length - 1) { atual++; return mostrar(); } return fechar(); }
    el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    requestAnimationFrame(() => {
      const r = el.getBoundingClientRect(), m = 8;
      Object.assign($("tut-buraco").style, { left: `${r.left - m}px`, top: `${r.top - m}px`, width: `${r.width + 2 * m}px`, height: `${r.height + 2 * m}px` });
      $("tut-passo").textContent = `${atual + 1} de ${passos.length}`;
      $("tut-titulo").textContent = p.titulo;
      $("tut-texto").textContent = p.texto;
      $("tut-voltar").disabled = atual === 0;
      $("tut-proximo").textContent = atual === passos.length - 1 ? "Entendi" : "Próximo →";
      // o cartão vai para baixo do alvo; se não couber, para cima; se não, ao lado
      const c = $("tut-cartao"), cw = c.offsetWidth, ch = c.offsetHeight, W = innerWidth, H = innerHeight;
      let x = Math.min(Math.max(12, r.left), W - cw - 12), y = r.bottom + 16;
      if (y + ch > H - 12) y = r.top - ch - 16;
      if (y < 12) { y = Math.min(Math.max(12, r.top), H - ch - 12); x = r.right + 16 + cw < W ? r.right + 16 : Math.max(12, r.left - cw - 16); }
      Object.assign(c.style, { left: `${x}px`, top: `${y}px` });
      $("tut-proximo").focus({ preventScroll: true });
    });
  }
  $("tut-proximo").addEventListener("click", () => { if (atual < passos.length - 1) { atual++; mostrar(); } else fechar(); });
  $("tut-voltar").addEventListener("click", () => { if (atual > 0) { atual--; mostrar(); } });
  $("tut-pular").addEventListener("click", fechar);
  window.addEventListener("keydown", (e) => {
    if ($("tutorial").hidden) return;
    if (e.key === "Escape") { e.stopPropagation(); fechar(); }
    else if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); $("tut-proximo").click(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); $("tut-voltar").click(); }
  }, true);
  window.addEventListener("resize", () => { if (!$("tutorial").hidden) mostrar(); });
  $("btn-ajuda").addEventListener("click", () => abrir());
  $("btn-tutorial-menu").addEventListener("click", () => abrir("menu"));

  // na primeira vez em cada tela, o tutorial aparece sozinho (uma vez só)
  function primeiraVez() {
    if (!$("tutorial").hidden || document.querySelector(".modal:not([hidden])")) return;
    const nome = roteiroDaTela();
    let visto = true;
    try { visto = !!localStorage.getItem(`gg_tutorial_${nome}`); } catch { /* sem armazenamento: não incomoda */ }
    if (!visto) abrir(nome);
  }
  window.ggTutorial = { abrir, fechar, primeiraVez, ROTEIROS };
})();
