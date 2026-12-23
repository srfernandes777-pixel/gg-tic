/* =====================================================================
   ATELIÊ II · VÍDEO  —  linha do tempo com faixas
   ---------------------------------------------------------------------
   Faixas:
     Sobreposição (v2) → fotos, logos, outro vídeo pequeno, em qualquer momento
     Vídeo 1     (v1) → a sequência principal: um clipe depois do outro (sem buracos)
     Áudio       (a1) → o som de cada clipe do Vídeo 1 (anda junto com ele)

   Um clipe é um trecho de uma fonte (arquivo):  {id, fonte, ini, fim}
   Na sobreposição ele também tem: inicio (na sequência), x, y, escala, opacidade.

   O palco mostra o RESULTADO ao vivo, só com a página (um player por fonte).
   Ao exportar, o projeto vai para o Python (legendas/edicao.py), que monta
   o comando do FFmpeg com as mesmas contas.

   Usa de app.js: $, api, estado, avisar(), entrarNoAtelie(), mostrarMenu().
   ===================================================================== */
(() => {
  "use strict";

  const PROPORCOES = { "9:16": 9 / 16, "1:1": 1, "4:5": 4 / 5, "16:9": 16 / 9 };
  const DURACAO_FOTO = 5;
  const MINIMO = 0.1;                 // menor clipe possível (s)
  const TONS = [
    { nome: "Natural",   cor: {} },
    { nome: "Quente",    cor: { temperatura: 45, saturacao: 10 } },
    { nome: "Frio",      cor: { temperatura: -45, saturacao: -5, contraste: 5 } },
    { nome: "Cinema",    cor: { contraste: 22, saturacao: -18, temperatura: 12, vinheta: 45 } },
    { nome: "P&B",       cor: { saturacao: -100, contraste: 18 } },
    { nome: "Desbotado", cor: { contraste: -25, brilho: 8, saturacao: -35 } },
    { nome: "Vívido",    cor: { saturacao: 40, contraste: 12 } },
    { nome: "Noturno",   cor: { brilho: -12, temperatura: -30, saturacao: -20, vinheta: 55 } },
  ];
  const AJUSTES = [
    ["brilho", "Brilho", -100, 100], ["contraste", "Contraste", -100, 100],
    ["saturacao", "Saturação", -100, 100], ["temperatura", "Temperatura", -100, 100],
    ["vinheta", "Vinheta", 0, 100],
  ];
  // transições: [nome no FFmpeg (xfade), nome na tela, ícone], agrupadas como no seletor.
  // As 57 do FFmpeg; a miniatura de cada uma é desenhada com as mesmas contas do arquivo final (transicoes.js).
  const GRUPOS_TRANSICAO = [
    ["suaves", "Suaves", [
      ["fade", "Dissolver", "◐"], ["fadefast", "Dissolver rápido", "◓"], ["fadeslow", "Dissolver lento", "◒"],
      ["fadeblack", "Preto", "●"], ["fadewhite", "Branco", "○"], ["fadegrays", "Cinza", "◑"], ["dissolve", "Grão", "⁘"],
      ["distance", "Distância", "◇"], ["hblur", "Borrão", "≋"], ["pixelize", "Pixels", "▦"], ["zoomin", "Zoom", "⊕"]]],
    ["deslizar", "Deslizar", [
      ["slideleft", "Deslizar ←", "⇠"], ["slideright", "Deslizar →", "⇢"], ["slideup", "Subir", "⇡"], ["slidedown", "Descer", "⇣"],
      ["coverleft", "Cobrir ←", "⇤"], ["coverright", "Cobrir →", "⇥"], ["coverup", "Cobrir ↑", "⤒"], ["coverdown", "Cobrir ↓", "⤓"],
      ["revealleft", "Revelar ←", "↞"], ["revealright", "Revelar →", "↠"], ["revealup", "Revelar ↑", "↟"], ["revealdown", "Revelar ↓", "↡"],
      ["squeezeh", "Espremer ↕", "⇕"], ["squeezev", "Espremer ↔", "⇔"]]],
    ["cortinas", "Cortinas", [
      ["wipeleft", "Cortina ←", "◧"], ["wiperight", "Cortina →", "◨"], ["wipeup", "Cortina ↑", "⬒"], ["wipedown", "Cortina ↓", "⬓"],
      ["smoothleft", "Suave ←", "⇜"], ["smoothright", "Suave →", "⇝"], ["smoothup", "Suave ↑", "⤊"], ["smoothdown", "Suave ↓", "⤋"],
      ["wipetl", "Canto ↖", "◸"], ["wipetr", "Canto ↗", "◹"], ["wipebl", "Canto ↙", "◺"], ["wipebr", "Canto ↘", "◿"],
      ["diagtl", "Diagonal ↖", "◤"], ["diagtr", "Diagonal ↗", "◥"], ["diagbl", "Diagonal ↙", "◣"], ["diagbr", "Diagonal ↘", "◢"]]],
    ["formas", "Formas", [
      ["circleopen", "Círculo abre", "◎"], ["circleclose", "Círculo fecha", "◉"], ["circlecrop", "Íris", "◌"], ["rectcrop", "Quadro", "▢"],
      ["radial", "Relógio", "◔"], ["vertopen", "Porta abre", "▯"], ["vertclose", "Porta fecha", "▮"],
      ["horzopen", "Persiana abre", "▭"], ["horzclose", "Persiana fecha", "▬"]]],
    ["fatias", "Fatias e vento", [
      ["hlslice", "Fatias ←", "⫷"], ["hrslice", "Fatias →", "⫸"], ["vuslice", "Fatias ↑", "⩚"], ["vdslice", "Fatias ↓", "⩛"],
      ["hlwind", "Vento ←", "≺"], ["hrwind", "Vento →", "≻"], ["vuwind", "Vento ↑", "⋏"], ["vdwind", "Vento ↓", "⋎"]]],
  ];
  const TRANSICOES = GRUPOS_TRANSICAO.flatMap((g) => g[2]);
  const nomeTransicao = (t) => (TRANSICOES.find((x) => x[0] === t) || [t, t])[1];
  const iconeTransicao = (t) => (TRANSICOES.find((x) => x[0] === t) || [t, t, "◇"])[2];
  const VELOCIDADES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];
  const corZerada = () => ({ brilho: 0, contraste: 0, saturacao: 0, temperatura: 0, vinheta: 0,
    niveis: { preto: 0, branco: 1, gama: 1 }, curva: [0.25, 0.5, 0.75], matiz: 0,
    hsl: { r: { h: 0, s: 0 }, y: { h: 0, s: 0 }, g: { h: 0, s: 0 }, c: { h: 0, s: 0 }, b: { h: 0, s: 0 }, m: { h: 0, s: 0 } } });

  const palco = $("av-palco");
  const ev = {
    fontes: {},                      // id → {id, nome, url, info, tira, onda, pasta}
    principal: null,                 // id da fonte aberta primeiro (nome do arquivo final)
    v1: [], v2: [], tx: [], a2: [], fx: [], marcadores: [],
    // volumes gerais (aba Som): 1 = 100%
    som: { original: 1, mudo: false, musica: 1, sobre: 1, abaixar: false, quanto: 0.6 },
    sel: new Set(),                  // ids dos clipes escolhidos
    ultimoClicado: null,
    T: 0,                            // a agulha (segundos da sequência)
    tocando: false,
    historico: [], refazer: [],
    area: null,                      // copiar/colar: {v1: [...], v2: [...]}
    formato: "original", preenchimento: "cortar",
    enq: { x: 0.5, y: 0.5, zoom: 1 },
    cor: corZerada(),
    resolucao: "auto",
    destino: null,
    exportando: false, exportado: null, mudou: false,
    escala: 1,
  };
  let proximoId = 1;
  // narração (Fase K): fica aqui em cima porque o renderizar() consulta "silencio"
  const narr = { stream: null, rec: null, partes: [], ctx: null, an: null, raf: 0, inicioT: 0, gravando: false, silencio: false, relogio: 0, contagem: 0 };
  const novoId = () => `c${proximoId++}`;

  /* ------------------------------------------------------- utilidades */
  const relogio = (s, decimos = true) => {
    s = Math.max(0, s || 0);
    const m = Math.floor(s / 60), r = s - m * 60;
    const seg = decimos ? r.toFixed(1).padStart(4, "0") : String(Math.floor(r)).padStart(2, "0");
    return `${String(m).padStart(2, "0")}:${seg}`;
  };
  // "1:05.3", "65.3", "65,3" → segundos
  function lerTempo(txt) {
    txt = String(txt).trim().replace(",", ".");
    if (!txt) return NaN;
    const partes = txt.split(":").map(Number);
    if (partes.some(isNaN)) return NaN;
    return partes.reduce((acc, p) => acc * 60 + p, 0);
  }
  const limitar = (x, a, b) => Math.max(a, Math.min(b, x));
  const par = (n) => Math.max(2, Math.round(n / 2) * 2);
  // quanto o clipe ocupa NA SEQUÊNCIA (velocidade e quadro congelado mudam isso)
  const dur = (c) => c.congelado ? c.congelado : c.curva ? tabelaCurva(c).dur : (c.fim - c.ini) / (c.vel || 1);
  // com curva de velocidade, "vel" é a média (serve às contas aproximadas); o tempo exato vem de fonteNoClipe
  const vel = (c) => c.curva ? (c.fim - c.ini) / Math.max(0.001, dur(c)) : c.vel || 1;
  const fonte = (c) => ev.fontes[c.fonte];
  // invertido: mostra o nome do vídeo original (a cópia tem um nome técnico)
  const nomeDoClipe = (c) => (c.reverso && ev.fontes[c.reverso.fonte] ? `${ev.fontes[c.reverso.fonte].nome} ⇆` : fonte(c).nome);
  const ehTexto = (c) => c.texto != null;
  const ehFoto = (c) => ehTexto(c) || c.regiao === true || !!fonte(c)?.info?.imagem;      // texto se comporta como foto (sem fonte)
  const limiteFonte = (c) => ehFoto(c) ? 3600 : fonte(c).info.duracao;
  const escapar = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
  function status(texto, erro = false) {
    $("av-status").textContent = texto || "";
    $("av-status").classList.toggle("erro", erro);
    // com o cartão de exportar fechado, o recado aparece um instante sobre o palco
    const r = $("av-recado");
    if (!r) return;
    clearTimeout(status.relogio);
    if (!texto || !$("av-cartao-exportar").hidden) { r.classList.remove("visivel"); return; }
    r.textContent = texto;
    r.classList.toggle("erro", erro);
    r.classList.add("visivel");
    status.relogio = setTimeout(() => r.classList.remove("visivel"), erro ? 9000 : 6000);
  }
  /* o cartão de exportar (abre pelo botão do topo) */
  function cartaoExportar(abrir = $("av-cartao-exportar").hidden) {
    $("av-cartao-exportar").hidden = !abrir;
    $("av-abrir-exportar").setAttribute("aria-expanded", String(abrir));
    if (abrir) { $("av-recado")?.classList.remove("visivel"); $("av-abrir-exportar").classList.remove("pronto"); }
  }
  $("av-abrir-exportar").addEventListener("click", () => cartaoExportar());
  $("av-exp-fechar").addEventListener("click", () => cartaoExportar(false));
  document.addEventListener("pointerdown", (e) => {
    if (!$("av-cartao-exportar").hidden && !e.target.closest(".av-exp-ancora") && !e.target.closest(".av-pop, .janela, .modal, [role=dialog]:not(#av-cartao-exportar)"))
      cartaoExportar(false);
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("av-cartao-exportar").hidden) { e.stopPropagation(); cartaoExportar(false); $("av-abrir-exportar").focus(); }
  }, true);

  // onde cada clipe do Vídeo 1 começa na sequência. Uma transição faz o clipe
  // começar ANTES do fim do anterior (os dois se misturam). Mesmas contas de edicao.posicoes().
  const durTransicao = (i) => (i > 0 && ev.v1[i].transicao) ? ev.v1[i].transicao.dur : 0;
  function posicoes() {
    let fim = 0;
    return ev.v1.map((c, i) => { const a = fim - durTransicao(i); const p = { c, i, a, b: a + dur(c) }; fim = p.b; return p; });
  }
  const total = () => { const ps = posicoes(); return ps.length ? ps[ps.length - 1].b : 0; };
  function clipeEm(t) {                     // numa transição, o clipe que está ENTRANDO
    const ps = posicoes();
    let achado = null;
    ps.forEach((p) => { if (t >= p.a && t < p.b) achado = p; });
    return achado || ps[ps.length - 1] || null;
  }
  const ativosEm = (t) => posicoes().filter((p) => t >= p.a && t < p.b);
  // segundo da FONTE que aparece no segundo t da sequência
  /* ---- animação de entrada e saída (v2.4.1): modelo pronto por cima dos keyframes (soma posição e giro,
     multiplica tamanho e opacidade). Mesmas contas de legendas/movimento.py (delta_animacao). */
  const ANIMACOES_CLIPE = [
    ["surgir", "Surgir"], ["aproximar", "Aproximar"], ["afastar", "Afastar"], ["esquerda", "Pela esquerda"],
    ["direita", "Pela direita"], ["cima", "De cima"], ["baixo", "De baixo"], ["girar", "Girar"],
    ["quicar", "Quicar"], ["cair", "Cair"], ["balancar", "Balançar"],
  ];
  const _suave = (e) => 1 - (1 - e) ** 3;
  const _volta = (e) => { const k = 1.70158; return 1 + (k + 1) * (e - 1) ** 3 + k * (e - 1) ** 2; };
  const _pulo = (e) => { const n = 7.5625, d = 2.75;
    if (e < 1 / d) return n * e * e;
    if (e < 2 / d) { e -= 1.5 / d; return n * e * e + 0.75; }
    if (e < 2.5 / d) { e -= 2.25 / d; return n * e * e + 0.9375; }
    e -= 2.625 / d; return n * e * e + 0.984375; };
  function deltaAnimacao(tipo, e) {
    e = limitar(e, 0, 1);
    const q = _suave(e), d = { dx: 0, dy: 0, s: 1, r: 0, o: 1 };
    switch (tipo) {
      case "surgir": d.o = e; break;
      case "aproximar": d.s = 0.6 + 0.4 * q; d.o = Math.min(1, e * 2); break;
      case "afastar": d.s = 1.35 - 0.35 * q; d.o = Math.min(1, e * 2); break;
      case "esquerda": d.dx = -(1 - q); break;
      case "direita": d.dx = 1 - q; break;
      case "cima": d.dy = -(1 - q); break;
      case "baixo": d.dy = 1 - q; break;
      case "girar": d.r = -200 * (1 - q); d.s = 0.3 + 0.7 * q; d.o = Math.min(1, e * 2); break;
      case "quicar": d.s = Math.max(0.02, _volta(e)); d.o = Math.min(1, e * 3); break;
      case "cair": d.dy = -(1 - _pulo(e)) * 0.8; break;
      case "balancar": d.r = 18 * Math.sin(e * Math.PI * 3) * (1 - e); d.s = 0.85 + 0.15 * q; d.o = Math.min(1, e * 3); break;
    }
    return d;
  }
  const durAnim = (c, lado) => Math.min(c.anim?.[lado]?.dur || 0.5, Math.min(3, dur(c) / 2));
  function animacaoEm(c, u) {
    const d = { dx: 0, dy: 0, s: 1, r: 0, o: 1 }, D = dur(c);
    for (const lado of ["entrada", "saida"]) {
      const a = c.anim?.[lado];
      if (!a) continue;
      const da = durAnim(c, lado);
      let k = null;
      if (lado === "entrada" && u < da) k = deltaAnimacao(a.tipo, u / da);
      else if (lado === "saida" && u > D - da) k = deltaAnimacao(a.tipo, (D - u) / da);
      if (!k) continue;
      d.dx += k.dx; d.dy += k.dy; d.r += k.r; d.s *= k.s; d.o *= k.o;
    }
    return d;
  }
  // o valor que aparece na tela: keyframes + animação de entrada/saída
  function valorFinalV1(c, campo, u) {
    const v = valorV1(c, campo, u);
    if (!c.anim || campo === "vol") return v;
    const d = animacaoEm(c, u);
    if (campo === "x") return limitar(v + d.dx, -0.5, 1.5);
    if (campo === "y") return limitar(v + d.dy, -0.5, 1.5);
    if (campo === "escala") return limitar(v * d.s, 0.05, 3);
    if (campo === "rot") return v + d.r;
    if (campo === "opacidade") return limitar(v * d.o, 0, 1);
    return v;
  }
  const tempoFonte = (c, inicio, t) => c.congelado ? c.ini : c.curva ? fonteNoClipe(c, t - inicio) : c.ini + (t - inicio) * vel(c);

  /* ---- curva de velocidade (v2.4.1): pontos {s: segundo DA FONTE, v: velocidade}. Presos à imagem, então
     aparar ou dividir não mexe neles. Entre pontos a velocidade muda suave (cosseno). Mesmas contas de
     legendas/curva_vel.py — a prévia e o arquivo final andam juntos. */
  const CURVA_MIN = 0.1, CURVA_MAX = 10, CURVA_PASSOS = 400;
  function velCurvaEm(pts, s) {
    if (s <= pts[0].s) return pts[0].v;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (s <= b.s) { const u = (1 - Math.cos(Math.PI * ((s - a.s) / Math.max(1e-9, b.s - a.s)))) / 2; return a.v + (b.v - a.v) * u; }
    }
    return pts[pts.length - 1].v;
  }
  const cacheCurva = new WeakMap();
  function tabelaCurva(c) {
    const chave = `${c.ini}|${c.fim}|${c.curva.map((q) => q.s + ":" + q.v).join(",")}`;
    const ja = cacheCurva.get(c);
    if (ja && ja.chave === chave) return ja;
    const ds = (c.fim - c.ini) / CURVA_PASSOS, S = new Float64Array(CURVA_PASSOS + 1), O = new Float64Array(CURVA_PASSOS + 1);
    S[0] = c.ini;
    for (let j = 0; j < CURVA_PASSOS; j++) {
      S[j + 1] = c.ini + (j + 1) * ds;
      O[j + 1] = O[j] + ds / velCurvaEm(c.curva, c.ini + (j + 0.5) * ds);
    }
    const t = { chave, S, O, dur: O[CURVA_PASSOS] };
    cacheCurva.set(c, t);
    return t;
  }
  function interpTabela(xs, ys, x) {
    const n = xs.length - 1;
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n]) return ys[n];
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
    return ys[lo] + (ys[hi] - ys[lo]) * ((x - xs[lo]) / Math.max(1e-12, xs[hi] - xs[lo]));
  }
  const fonteNoClipe = (c, u) => { const t = tabelaCurva(c); return interpTabela(t.O, t.S, u); };   // u: s desde o começo do clipe
  const clipeNaFonte = (c, s) => { const t = tabelaCurva(c); return interpTabela(t.S, t.O, s); };
  // segundo da fonte → segundos desde o começo do clipe (com curva, a conta exata)
  const saidaDaFonte = (c, s) => (c.curva ? clipeNaFonte(c, s) : (s - c.ini) / vel(c));
  const velInstante = (c, u) => (c.curva ? velCurvaEm(c.curva, fonteNoClipe(c, u)) : vel(c));
  // nenhuma transição pode ser maior que os clipes que ela junta
  function ajustarTransicoes() {
    ev.v1.forEach((c, i) => {
      if (!c.transicao) return;
      if (i === 0) return;
      const d = Math.min(c.transicao.dur, dur(ev.v1[i - 1]) - 0.05, dur(c) - 0.05);
      if (d < 0.1) c.transicao = null; else c.transicao.dur = +d.toFixed(3);
    });
  }
  const ativoV2 = (o, t) => t >= o.inicio && t < o.inicio + dur(o);
  const todos = () => [...ev.v1, ...ev.v2, ...ev.tx, ...ev.a2, ...ev.fx];
  const achar = (id) => todos().find((c) => c.id === id);
  const faixaDe = (id) => ev.v1.some((c) => c.id === id) ? "v1" : ev.v2.some((c) => c.id === id) ? "v2"
    : ev.tx.some((c) => c.id === id) ? "tx" : ev.fx.some((c) => c.id === id) ? "fx" : "a2";
  const camada = (f) => ({ v1: ev.v1, v2: ev.v2, tx: ev.tx, a2: ev.a2, fx: ev.fx })[f];
  const livres = () => [...ev.v2, ...ev.tx, ...ev.a2, ...ev.fx];   // as faixas "soltas" (com início próprio)
  const ehFx = (c) => c.regiao === true;              // região de desfoque/pixelado
  const temSom = (c) => !!fonte(c)?.info?.tem_audio && !fonte(c)?.info?.imagem;

  /* ============================================= abrir e importar */
  // a tira/onda são geradas em thread no Python e podem chegar ANTES de a
  // fonte ser registrada aqui (principalmente quando já estão em cache no
  // disco e a resposta é instantânea): guarda o aviso e aplica no registro,
  // senão as miniaturas da linha do tempo somem sem deixar rastro
  const midiaPendente = {};
  const GG_TIC_MINIATURAS_V3 = "2.0.2";   // marcador: confirma que esta versão entrou
  window.GG_TIC_MINIATURAS_V3 = GG_TIC_MINIATURAS_V3;
  // confere se a imagem da tira/onda realmente carrega; se falhar, tenta
  // uma vez com endereço novo e avisa no console (antes falhava em silêncio)
  function conferirMidia(f, tipo, url) {
    if (!url || url.startsWith("data:")) return;
    const img = new Image();
    img.onerror = () => {
      if (!url.includes("tentativa=2")) {
        const nova = url + (url.includes("?") ? "&" : "?") + "tentativa=2";
        if (ev.fontes[f.id]?.[tipo] === url) ev.fontes[f.id][tipo] = nova;
        conferirMidia(f, tipo, nova);
        desenharLinha(); desenharMidias();
      } else {
        console.warn(`GG-TIC: ${tipo} de "${f.nome}" não carregou (${url})`);
        status(`Miniaturas de "${f.nome}" não carregaram — veja o diagnóstico.`, true);
      }
    };
    img.src = url;
  }
  function registrarFonte(f) {
    const pend = midiaPendente[f.id] || {};
    delete midiaPendente[f.id];
    // aviso pendente de OUTRO arquivo com o mesmo id (projeto anterior) é descartado
    const pendOk = !pend.caminho || !f.caminho || pend.caminho === f.caminho;
    ev.fontes[f.id] = { ...f,
      tira: f.tira || (pendOk ? pend.tira : null) || ev.fontes[f.id]?.tira || null,
      onda: f.onda || (pendOk ? pend.onda : null) || ev.fontes[f.id]?.onda || null };
    conferirMidia(ev.fontes[f.id], "tira", ev.fontes[f.id].tira);
    conferirMidia(ev.fontes[f.id], "onda", ev.fontes[f.id].onda);
    desenharMidias();
    // música (só som): o ritmo fica pronto em segundo plano — também ao reabrir um projeto salvo
    if (f.info?.so_audio) setTimeout(() => procurarBatidas(f.id, true), 300);
  }

  async function abrir() {
    if (!api?.edicao_abrir) return;
    if (ev.naoSalvo && !confirm("Abrir outro vídeo? As mudanças que não foram salvas no projeto serão perdidas.")) return;
    const f = await api.edicao_abrir();
    aplicarAbertura(f);
  }
  function aplicarAbertura(f) {
    if (!f) return;
    setTimeout(() => { if ($("selo-ensaio").hidden || location.search.includes("tutorial")) window.ggTutorial?.primeiraVez(); }, 1200);
    if (f.problema) return avisar(f.problema.titulo, f.problema.mensagem, true, f.problema.dica);
    pausar();
    limparPlayers();
    ev.fontes = {};
    registrarFonte(f);
    ev.principal = f.id;
    ev.v1 = [{ id: novoId(), fonte: f.id, ini: 0, fim: f.info.duracao }];
    ev.v2 = []; ev.tx = []; ev.a2 = []; ev.fx = []; ev.marcadores = []; ev.sel.clear();
    ev.historico = []; ev.refazer = [];
    ev.enq = { x: 0.5, y: 0.5, zoom: 1 };
    ev.T = 0; ev.exportado = null; ev.mudou = false; ev.destino = null;
    nomeProjeto = null; autoSalvar.projeto = null; ultimaHora = ""; marcarNaoSalvo(false);
    $("av-pronto").hidden = true; $("av-capa-salva").hidden = true;
    $("av-nome").textContent = f.nome;
    $("av-nome").title = f.caminho || f.nome;   // nome completo no tooltip (a tela trunca)
    const { largura, altura, duracao: d } = f.info;
    $("av-info").textContent = `${largura}×${altura} · ${relogio(d, false)}${altura > largura ? " · em pé" : ""}`;
    $("av-destino-nome").textContent = f.pasta;
    $("av-arquivo").hidden = false;
    $("av-vazio").hidden = true;
    $("av-editor").hidden = false;
    escolherFormato("original", false);
    ritmoVideo = null;
    document.querySelectorAll("#av-ritmos button").forEach((b) => b.classList.remove("ativo"));
    status("");
    aviso(null);
    tudo();
    irPara(0);
    if (kitPendente) { const k = kitPendente; setTimeout(() => { if (aplicarKit(k)) status("O kit visual escolhido antes foi aplicado a este vídeo (Ctrl+Z desfaz)."); }, 50); }
  }
  $("av-abrir").addEventListener("click", abrir);
  $("av-trocar").addEventListener("click", abrir);

  async function importarCaminhos(caminhos) {
    if (!api?.edicao_importar_caminhos) return;
    let novas = [];
    try { novas = await api.edicao_importar_caminhos(caminhos); }
    catch (erro) { return avisar("Não consegui adicionar", String(erro?.message || erro), true); }
    novas.forEach(registrarFonte);
    if (novas.length) {
      status(`${novas.length === 1 ? "1 arquivo adicionado" : `${novas.length} arquivos adicionados`} à Mídia.`);
      abrirAba("midia");
    }
  }
  $("av-importar").addEventListener("click", async () => {
    if (!api?.edicao_importar) return;
    let novas = [];
    try { novas = await api.edicao_importar(); }
    catch (erro) { return avisar("Não consegui abrir a janela de arquivos", String(erro?.message || erro), true); }
    novas.forEach(registrarFonte);
    if (novas.length) status(`${novas.length === 1 ? "1 arquivo adicionado" : `${novas.length} arquivos adicionados`} à Mídia.`);
  });

  function desenharMidias() {
    const lista = $("av-midias");
    lista.innerHTML = "";
    // as cópias invertidas não aparecem (também depois de reabrir o projeto: reconhece pelo clipe)
    const invertidas = new Set([...ev.v1, ...ev.v2].filter((c) => c.reverso).map((c) => c.fonte));
    Object.values(ev.fontes).filter((f) => !f.reverso && !invertidas.has(f.id)).forEach((f) => {
      const li = document.createElement("li");
      li.className = "av-midia";
      li.dataset.fonte = f.id;
      const i = f.info;
      const desc = i.so_audio ? `música · ${relogio(i.duracao, false)}`
        : i.imagem ? `foto · ${i.largura}×${i.altura}` : `${relogio(i.duracao, false)} · ${i.largura}×${i.altura}${i.tem_audio ? "" : " · sem áudio"}`;
      li.innerHTML = i.so_audio
        ? `<span class="av-midia-mini som">♪</span><span><b></b><small>${desc}</small></span>
           <span class="av-midia-acoes"><button class="botao-pequeno" data-acao="musica">＋ música na agulha</button></span>`
        : `<span class="av-midia-mini"></span><span><b></b><small>${desc}</small></span>
        <span class="av-midia-acoes"><button class="botao-pequeno" data-acao="fim">＋ no fim</button>
        <button class="botao-pequeno" data-acao="cima">＋ por cima</button>
        ${i.imagem ? '<button class="botao-pequeno" data-acao="marca" title="No canto, discreta, do começo ao fim">marca d\'água</button>' : ""}
        ${!i.imagem && i.tem_audio ? '<button class="botao-pequeno" data-acao="musica" title="Usar só o som deste vídeo, na faixa Música">♪ só o som</button>' : ""}</span>`;
      li.querySelector("b").textContent = f.nome;
      li.title = f.caminho || f.nome;
      const mini = f.info.imagem ? f.url : f.info.so_audio ? f.onda : f.tira;
      if (mini) li.querySelector(".av-midia-mini").style.backgroundImage = `url("${mini}")`;
      li.querySelector('[data-acao="fim"]')?.addEventListener("click", () => adicionarNoFim(f.id));
      li.querySelector('[data-acao="cima"]')?.addEventListener("click", () => adicionarPorCima(f.id));
      li.querySelector('[data-acao="musica"]')?.addEventListener("click", () => adicionarMusica(f.id));
      li.querySelector('[data-acao="marca"]')?.addEventListener("click", () => marcaDagua(f.id));
      lista.appendChild(li);
      if (f.proxy != null) marcarProxy(f);
    });
  }

  function clipeNovo(fid) {
    const f = ev.fontes[fid];
    return { id: novoId(), fonte: fid, ini: 0, fim: f.info.imagem ? DURACAO_FOTO : f.info.duracao };
  }
  function adicionarNoFim(fid) {
    guardar();
    const c = clipeNovo(fid);
    ev.v1.push(c);
    selecionar([c.id]);
    depoisDeMudar();
    status(`“${ev.fontes[fid].nome}” entrou no fim do Vídeo 1.`);
  }
  function adicionarPorCima(fid) {
    if (!ev.v1.length) return adicionarNoFim(fid);
    guardar();
    const c = clipeNovo(fid);
    const sobra = Math.max(MINIMO, total() - ev.T);
    c.fim = Math.min(c.fim, c.ini + Math.min(sobra, ev.fontes[fid].info.imagem ? DURACAO_FOTO : sobra));
    Object.assign(c, { inicio: ev.T >= total() - MINIMO ? 0 : ev.T, x: 0.5, y: 0.5, opacidade: 1,
                       escala: ev.fontes[fid].info.imagem ? 0.3 : 0.4 });
    ev.v2.push(c);
    selecionar([c.id]);
    depoisDeMudar();
    abrirAba("clipe");
    status(`“${ev.fontes[fid].nome}” entrou na sobreposição. Arraste no palco para posicionar.`);
  }

  /* ============================================= players (prévia) */
  // Vídeo 1: DOIS players por fonte, alternados (clipes vizinhos nunca usam o mesmo),
  // assim uma transição entre dois trechos do mesmo vídeo mostra os dois ao mesmo tempo.
  // Sobreposição: um elemento por clipe.
  const base = new Map(), sobre = new Map();
  const chave = (c, i) => `${c.fonte}|${i % 2}`;
  function playerBase(c, i) {
    const k = chave(c, i);
    if (base.has(k)) return base.get(k);
    const f = ev.fontes[c.fonte];
    let el;
    if (f.info.imagem) { el = new Image(); el.src = f.url; el.draggable = false; }
    else {
      el = document.createElement("video");
      if (/^https?:/.test(f.url)) el.crossOrigin = "anonymous";   // o medidor de som e os de cor leem o áudio/imagem
      el.preload = "auto"; el.playsInline = true; el.src = f.url;
      el.addEventListener("error", () => pedirPrevia(c.fonte));
      el.addEventListener("loadeddata", () => { if (!ev.tocando) mostrarQuadro(); desenharTons(); }, { once: true });
    }
    el.dataset.fonte = c.fonte;
    el.className = "av-oculto";
    $("av-base").appendChild(el);
    base.set(k, el);
    desenharPalco();
    return el;
  }
  function playerSobre(c) {
    let el = sobre.get(c.id);
    const f0 = fonte(c), url = c.sem_fundo && f0.info.previa_alfa ? f0.info.previa_alfa : f0.url;
    if (el && el.dataset.fonte === c.fonte && el.dataset.url === url) return el;
    el?.remove();
    const f = { ...f0, url };
    const cruzado = /^https?:/.test(f.url);            // vídeos do servidor local: permite ler os pixels
    if (f.info.imagem) { el = new Image(); if (cruzado) el.crossOrigin = "anonymous"; el.src = f.url; el.draggable = false; }
    else {
      el = document.createElement("video");
      if (cruzado) el.crossOrigin = "anonymous";
      el.preload = "auto"; el.muted = true; el.playsInline = true; el.src = f.url;
      el.addEventListener("error", () => pedirPrevia(c.fonte));
    }
    el.dataset.fonte = c.fonte;
    el.dataset.url = url;
    el.dataset.clipe = c.id;
    el.className = "av-oculto";
    el.addEventListener("pointerdown", (e) => moverSobreposicao(e, c.id));
    $("av-sobre").appendChild(el);
    sobre.set(c.id, el);
    return el;
  }
  function limparPlayers() {
    base.forEach((el) => el.remove()); sobre.forEach((el) => el.remove());
    base.clear(); sobre.clear();
  }
  const ehVideo = (el) => el instanceof HTMLVideoElement;
  // tocando: só corrige se escorregou. Gravando narração, tolera mais: cada correção é um "pulo"
  // que se ouve como picote no som do vídeo (quem narra ouvindo o vídeo percebe na hora)
  const folgaSync = () => (narr.gravando ? 0.8 : 0.25);
  function ajustarTempo(el, t, tolerancia = 0.04) {
    if (ehVideo(el) && el.readyState >= 1 && !el.seeking && Math.abs(el.currentTime - t) > tolerancia) el.currentTime = t;
  }

  let pedindoPrevia = false;
  async function pedirPrevia(fid) {
    if (pedindoPrevia || ev.fontes[fid]?.previa) return;
    pedindoPrevia = true;
    aviso("Este formato não abre no player da janela.<br>Criando uma cópia leve só para a prévia…");
    if (!(await api?.edicao_previa?.(fid))) { pedindoPrevia = false; aviso("Não foi possível mostrar este vídeo aqui.<br>Exportar continua funcionando."); }
  }
  function aviso(html, fracao) {
    const a = $("av-aviso-palco");
    a.hidden = !html;
    if (html) a.innerHTML = html + (fracao != null ? `<br><b>${Math.round(fracao * 100)}%</b>` : "");
  }

  /* ----------------------------------------------- o quadro do instante ev.T */
  // Mostra os clipes ativos (1, ou 2 durante uma transição), sincroniza os players
  // e desenha o efeito da transição só com CSS. Serve parado e tocando.
  function renderizar(tocando) {
    const ativos = ativosEm(ev.T);
    if (!ativos.length && ev.v1.length) ativos.push(posicoes()[ev.v1.length - 1]);
    const usados = new Map();                       // elemento → {p}
    ativos.forEach((p) => usados.set(playerBase(p.c, p.i), p));
    base.forEach((el) => {
      const p = usados.get(el);
      el.classList.toggle("av-oculto", !p);
      limparEfeito(el);
      if (!p) { if (ehVideo(el) && !el.paused) el.pause(); return; }
      movimentoBase(el, p);
      // transparência e aparecer/sumir no preto (o fundo do Vídeo 1 é preto: escurecer = ficar transparente)
      const luz = (p.c.opacidade ?? 1) * fadeImagem(p, ev.T) * valorFinalV1(p.c, "opacidade", ev.T - p.a);
      if (luz < 0.999) el.style.filter = `brightness(${luz.toFixed(3)})`;
      if (!ehVideo(el)) return;
      const alvo = tempoFonte(p.c, p.a, ev.T);
      if (tocando && !p.c.congelado) {
        el.playbackRate = limitar(velInstante(p.c, ev.T - p.a), 0.0625, 16);   // a curva muda o ritmo a cada quadro
        if (el.paused) { ajustarTempo(el, alvo, 0.02); el.play().catch(() => {}); }
        else ajustarTempo(el, alvo, folgaSync());          // só corrige se escorregou
      } else {
        if (!el.paused) el.pause();
        ajustarTempo(el, alvo);
      }
      // volume: o do clipe × o geral × aparecer/sumir suave (a prévia não passa de 100%)
      el.muted = ev.som.mudo || !!p.c.mudo;
      el.volume = limitar((p.c.vol ?? 1) * ev.som.original * fadeSom(p, ev.T) * valorV1(p.c, "vol", ev.T - p.a), 0, 1);
    });
    if (ativos.length === 2) efeitoTransicao(ativos[0], ativos[1]);
    else { $("av-veu").style.opacity = 0; $("av-trans-palco").hidden = true; }
    sincronizarSobre(tocando);
    desenharFundo();
    agulha();
    if (abaAtual === "falas") marcarFalaAtual();
    atualizarGizmo();
    if (paraEm != null && ev.tocando && ev.T >= paraEm) { paraEm = null; pausar(); }
    if (narr.silencio && narr.gravando) [...base.values(), ...sobre.values(), ...sons.values()].forEach((m) => { if (ehVideo(m) || m.tagName === "AUDIO") m.muted = true; });
  }
  const mostrarQuadro = () => renderizar(false);

  function limparEfeito(el) {
    el.style.opacity = ""; el.style.transform = ""; el.style.clipPath = ""; el.style.filter = "";
    el.style.webkitMaskImage = ""; el.style.zIndex = ""; el.style.transformOrigin = "";
  }
  /* ---- transição exata na prévia: os dois clipes são copiados (do jeito que estão no palco) para
     canvas pequenos e misturados com as mesmas contas do "xfade" do FFmpeg (transicoes.js). Assim cada uma
     das 58 aparece como vai sair no arquivo. Se o navegador não deixar ler os pixels, volta à aproximação. */
  const TRANS_LARGURA = 640;
  const transA = document.createElement("canvas"), transB = document.createElement("canvas");
  let transFalhou = false, transImg = null;
  function transicaoExata(tipo, k, sai, entra) {
    const cv = $("av-trans-palco");
    if (transFalhou || !window.GGXfade || !cv) return false;
    const caixa = $("av-v1").getBoundingClientRect();
    if (caixa.width < 4 || caixa.height < 4) return false;
    const W = Math.min(TRANS_LARGURA, Math.round(caixa.width)), H = Math.max(2, Math.round((W * caixa.height) / caixa.width));
    for (const c of [cv, transA, transB]) if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    // um vídeo ainda buscando o quadro sairia preto: espera (quando ele chegar, a prévia se redesenha)
    const pronto = (el) => (el.tagName === "VIDEO" ? el.readyState >= 2 && !el.seeking : el.tagName === "IMG" ? el.complete && el.naturalWidth > 0 : true);
    const atrasados = [sai, entra].filter((el) => !pronto(el));
    if (atrasados.length) {
      atrasados.forEach((el) => { if (el.tagName === "VIDEO" && !el._esperaTrans) { el._esperaTrans = true;
        const volta = () => { el._esperaTrans = false; if (!ev.tocando) mostrarQuadro(); };
        el.addEventListener("seeked", volta, { once: true }); el.addEventListener("loadeddata", volta, { once: true }); } });
      return !cv.hidden;                             // mantém o último quadro desenhado, se havia um
    }
    // desenha cada camada com a mesma geometria do palco (posição, tamanho, giro, espelho, zoom),
    // em unidades de layout do #av-v1 (a moldura pode escalar o conjunto inteiro na tela)
    const v1 = $("av-v1"), e = W / Math.max(1, v1.offsetWidth), fundo = $("av-fundo");
    const desenharComo = (g, el) => {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") return;
      const m = cs.transform && cs.transform !== "none" ? new DOMMatrix(cs.transform) : null;
      const [ox, oy] = (cs.transformOrigin || "0 0").split(" ").map((v) => parseFloat(v) || 0);
      g.setTransform(e, 0, 0, e, 0, 0);
      g.translate(el.offsetLeft + ox, el.offsetTop + oy);
      if (m) g.transform(m.a, m.b, m.c, m.d, m.e, m.f);
      g.translate(-ox, -oy);
      g.filter = cs.filter && cs.filter !== "none" ? cs.filter : "none";       // a cor/luz do clipe
      g.globalAlpha = limitar(parseFloat(cs.opacity), 0, 1);
      if (g.globalAlpha > 0) g.drawImage(el, 0, 0, el.offsetWidth, el.offsetHeight);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.filter = "none";
    };
    const pinta = (alvo, el) => {
      const g = alvo.getContext("2d", { willReadFrequently: true });
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.filter = "none";
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      if (fundo?.width) desenharComo(g, fundo);
      desenharComo(g, el);
      return g.getImageData(0, 0, W, H).data;
    };
    try {
      const A = pinta(transA, sai), B = pinta(transB, entra);
      const g = cv.getContext("2d");
      if (!transImg || transImg.width !== W || transImg.height !== H) transImg = g.createImageData(W, H);
      GGXfade.desenhar(tipo, A, B, transImg.data, W, H, 1 - k);
      g.putImageData(transImg, 0, 0);
      cv.hidden = false;
      return true;
    } catch (erro) {                                  // imagem de outra origem: o canvas fica "sujo"
      transFalhou = true;
      console.warn("Transição exata indisponível, usando a aproximada:", erro);
      cv.hidden = true;
      return false;
    }
  }
  // as transições na prévia (exatas quando dá; a aproximação por CSS fica de reserva)
  function efeitoTransicao(pSai, pEntra) {
    const t = pEntra.c.transicao;
    const k = limitar((ev.T - pEntra.a) / t.dur, 0, 1);
    const sai = playerBase(pSai.c, pSai.i), entra = playerBase(pEntra.c, pEntra.i);
    const pw = palco.clientWidth, ph = palco.clientHeight;
    const em = (el) => ({ x: -parseFloat(el.style.left || 0), y: -parseFloat(el.style.top || 0) });   // onde o palco está dentro do elemento
    sai.style.zIndex = 1; entra.style.zIndex = 2;
    if (ehVideo(sai)) sai.volume *= 1 - k;            // o som também se mistura
    if (ehVideo(entra)) entra.volume *= k;
    const veu = $("av-veu");
    veu.style.opacity = 0;
    if (transicaoExata(t.tipo, k, sai, entra)) return;
    $("av-trans-palco").hidden = true;
    switch (t.tipo) {
      case "fadeblack": case "fadewhite":
        veu.style.background = t.tipo === "fadeblack" ? "#000" : "#fff";
        veu.style.opacity = 1 - Math.abs(2 * k - 1);
        entra.style.opacity = k < 0.5 ? 0 : 1;
        break;
      case "slideleft": case "slideright": {
        const s = t.tipo === "slideleft" ? 1 : -1;
        entra.style.transform = `translateX(${s * (1 - k) * pw}px)`;
        sai.style.transform = `translateX(${-s * k * pw}px)`;
        break;
      }
      case "slideup": case "slidedown": {
        const s = t.tipo === "slideup" ? 1 : -1;
        entra.style.transform = `translateY(${s * (1 - k) * ph}px)`;
        sai.style.transform = `translateY(${-s * k * ph}px)`;
        break;
      }
      case "coverleft": case "coverright": case "coverup": case "coverdown": {     // o novo entra por cima
        const s = { coverleft: [1, 0], coverright: [-1, 0], coverup: [0, 1], coverdown: [0, -1] }[t.tipo];
        entra.style.transform = `translate(${s[0] * (1 - k) * pw}px, ${s[1] * (1 - k) * ph}px)`;
        break;
      }
      case "revealleft": case "revealright": case "revealup": case "revealdown": {  // o velho sai e revela o novo
        const s = { revealleft: [-1, 0], revealright: [1, 0], revealup: [0, -1], revealdown: [0, 1] }[t.tipo];
        sai.style.zIndex = 3;
        sai.style.transform = `translate(${s[0] * k * pw}px, ${s[1] * k * ph}px)`;
        break;
      }
      case "zoomin": {
        const o = em(sai);
        sai.style.zIndex = 3;
        sai.style.transformOrigin = `${o.x + pw / 2}px ${o.y + ph / 2}px`;
        sai.style.transform = `scale(${1 + k * 1.2})`;
        sai.style.opacity = 1 - k;
        break;
      }
      case "wipeleft": case "wiperight": case "hlwind": case "hrwind": {
        const o = em(entra);
        const visivel = k * pw;
        entra.style.clipPath = t.tipo === "wipeleft" || t.tipo === "hlwind"
          ? `inset(0 0 0 ${o.x + pw - visivel}px)`
          : `inset(0 calc(100% - ${o.x + visivel}px) 0 0)`;
        break;
      }
      case "circleopen": case "circleclose": {
        const r = Math.hypot(pw, ph) / 2;
        const alvo = t.tipo === "circleopen" ? entra : sai;
        const o = em(alvo);
        if (t.tipo === "circleclose") sai.style.zIndex = 3;
        alvo.style.clipPath = `circle(${(t.tipo === "circleopen" ? k : 1 - k) * r}px at ${o.x + pw / 2}px ${o.y + ph / 2}px)`;
        break;
      }
      case "radial": {
        const o = em(entra);
        entra.style.webkitMaskImage = `conic-gradient(from 0deg at ${o.x + pw / 2}px ${o.y + ph / 2}px, #000 ${k * 360}deg, transparent 0)`;
        break;
      }
      case "pixelize": case "hblur": {
        const borrao = Math.sin(Math.PI * k) * (t.tipo === "hblur" ? 10 : 6);
        sai.style.filter = entra.style.filter = `blur(${borrao}px)`;
        entra.style.opacity = k;
        break;
      }
      case "wipeup": case "wipedown": case "smoothup": case "smoothdown": case "vuslice": case "vdslice": case "vuwind": case "vdwind": {
        const o = em(entra), cima = ["wipeup", "smoothup", "vuslice", "vuwind"].includes(t.tipo);
        entra.style.clipPath = cima ? `inset(${o.y + ph * (1 - k)}px 0 0 0)` : `inset(0 0 calc(100% - ${o.y + ph * k}px) 0)`;
        break;
      }
      case "smoothleft": case "smoothright": case "hlslice": case "hrslice": {
        const o = em(entra), esq = t.tipo === "smoothleft" || t.tipo === "hlslice";
        entra.style.clipPath = esq ? `inset(0 0 0 ${o.x + pw * (1 - k)}px)` : `inset(0 calc(100% - ${o.x + pw * k}px) 0 0)`;
        break;
      }
      case "vertopen": case "vertclose": case "horzopen": case "horzclose": {
        const abre = t.tipo.endsWith("open"), vert = t.tipo.startsWith("vert");
        const alvo = abre ? entra : sai, o = em(alvo), f = abre ? k : 1 - k;
        if (!abre) sai.style.zIndex = 3;
        alvo.style.clipPath = vert
          ? `inset(0 calc(100% - ${o.x + pw / 2 + f * pw / 2}px) 0 ${o.x + pw / 2 - f * pw / 2}px)`
          : `inset(${o.y + ph / 2 - f * ph / 2}px 0 calc(100% - ${o.y + ph / 2 + f * ph / 2}px) 0)`;
        break;
      }
      case "circlecrop": case "rectcrop": {
        const alvo = k < 0.5 ? sai : entra, o = em(alvo), f = k < 0.5 ? 1 - 2 * k : 2 * k - 1;
        if (k < 0.5) { sai.style.zIndex = 3; entra.style.opacity = 0; }
        alvo.style.clipPath = t.tipo === "circlecrop"
          ? `circle(${f * Math.hypot(pw, ph) / 2}px at ${o.x + pw / 2}px ${o.y + ph / 2}px)`
          : `inset(${o.y + ph / 2 * (1 - f)}px calc(100% - ${o.x + pw / 2 * (1 + f)}px) calc(100% - ${o.y + ph / 2 * (1 + f)}px) ${o.x + pw / 2 * (1 - f)}px)`;
        break;
      }
      case "diagtl": case "diagtr": case "diagbl": case "diagbr": case "wipetl": case "wipetr": case "wipebl": case "wipebr": {
        const o = em(entra), f = k * 2;
        const c = { diagtl: [0, 0], wipetl: [0, 0], diagtr: [1, 0], wipetr: [1, 0], diagbl: [0, 1], wipebl: [0, 1], diagbr: [1, 1], wipebr: [1, 1] }[t.tipo];
        const X = (u) => `${o.x + (c[0] ? pw - u * pw : u * pw)}px`, Y = (u) => `${o.y + (c[1] ? ph - u * ph : u * ph)}px`;
        entra.style.clipPath = `polygon(${X(0)} ${Y(0)}, ${X(f)} ${Y(0)}, ${X(0)} ${Y(f)})`;
        break;
      }
      case "fadegrays": {
        sai.style.filter = `grayscale(${Math.min(1, k * 2)})`;
        entra.style.filter = `grayscale(${Math.min(1, 2 - k * 2)})`;
        entra.style.opacity = limitar(k * 2 - 0.5, 0, 1);
        break;
      }
      case "squeezeh": case "squeezev": {
        const o = em(sai);
        sai.style.zIndex = 3;
        sai.style.transformOrigin = `${o.x + pw / 2}px ${o.y + ph / 2}px`;
        sai.style.transform = t.tipo === "squeezeh" ? `scaleX(${1 - k})` : `scaleY(${1 - k})`;
        break;
      }
      default:                                      // dissolver e as demais
        entra.style.opacity = k;
    }
  }

  /* ----------------------------------------------- movimento (Fase J): zoom, giro e keyframes */
  const CAMPOS_MOV = ["x", "y", "escala", "opacidade", "rot"];
  // curva do trecho que CHEGA num ponto (igual a movimento.py): reta, suave, entrada (acelera), saída (freia)
  const CURVAS_KF = [["linear", "Linha reta", "M2 18 L18 2"], ["suave", "Suave", "M2 18 C 10 18, 10 2, 18 2"],
                  ["entrada", "Acelerando", "M2 18 C 14 18, 16 12, 18 2"], ["saida", "Freando", "M2 18 C 4 8, 6 2, 18 2"]];
  const curvaDe = (p) => (["linear", "suave", "entrada", "saida"].includes(p.curva) ? p.curva : p.suave === false ? "linear" : "suave");
  const aplicarCurva = (u, c) => (c === "suave" ? u * u * (3 - 2 * u) : c === "entrada" ? u * u : c === "saida" ? u * (2 - u) : u);
  /* ---- keyframes do Vídeo 1 (v2.4): o quadro inteiro do clipe anima — posição do centro (x, y), tamanho
     (1 = enche o quadro), giro, opacidade (sobre o preto) e o volume do som. Sem pontos = tudo no padrão. */
  const CAMPOS_V1 = ["x", "y", "escala", "opacidade", "rot", "vol"];
  const PADRAO_V1 = { x: 0.5, y: 0.5, escala: 1, opacidade: 1, rot: 0, vol: 1 };
  const valorV1 = (c, campo, u) => (c.kf?.length ? valorEm(c.kf, campo, u) ?? PADRAO_V1[campo] : PADRAO_V1[campo]);
  // mexer num valor: sem pontos, o clipe inteiro fica com aquele valor (um ponto só, parado);
  // com pontos, cria (ou atualiza) o ponto do instante da agulha — como no CapCut
  function definirV1(c, campo, v, u) {
    c.kf = c.kf || [];
    // sem ◆: o valor vale para o clipe todo (um ponto "fixo", sem losango)
    if (!c.kf.length) { c.kf.push({ t: 0, curva: "suave", fixo: true, ...PADRAO_V1, [campo]: v }); return; }
    if (c.kf.length === 1 && c.kf[0].fixo) { c.kf[0][campo] = v; return; }
    let i = c.kf.findIndex((p) => Math.abs(p.t - u) < 0.04);
    if (i < 0) {
      const novo = { t: +u.toFixed(3), curva: curvaDe(c.kf[c.kf.length - 1]) };
      CAMPOS_V1.forEach((k) => (novo[k] = valorV1(c, k, u)));
      c.kf.push(novo); c.kf.sort((a, b) => a.t - b.t); i = c.kf.indexOf(novo); pedirLinha();
    }
    c.kf[i][campo] = v;
  }
  // pontos "de verdade" (◆), sem contar o valor parado (fixo)
  const temPontosKf = (c) => !!c.kf?.length && !(c.kf.length === 1 && c.kf[0].fixo);
  const camposKf = (c) => (ev.v1.includes(c) ? CAMPOS_V1 : CAMPOS_MOV);
  function pontoNoInstante(c, u, campos) {
    const q = { t: u, curva: curvaDe(c.kf.find((k) => k.t >= u) || c.kf[c.kf.length - 1]) };
    campos.forEach((k) => (q[k] = valorEm(c.kf, k, u)));
    return q;
  }
  // o clipe passou a mostrar só o trecho [a, a + D] do tempo de antes: os pontos acompanham
  // (os que ficaram de fora viram um ponto na borda, com o valor daquele instante)
  function recortarKf(c, a, D, campos = camposKf(c)) {
    if (!temPontosKf(c)) return;
    const velhos = c.kf, e = 0.01;
    const dentro = velhos.filter((q) => q.t > a + e && q.t < a + D - e).map((q) => ({ ...q, t: +(q.t - a).toFixed(3) }));
    const ini = velhos.some((q) => q.t <= a + e) ? [{ ...pontoNoInstante(c, a, campos), t: 0 }] : [];
    const fim = velhos.some((q) => q.t >= a + D - e) ? [{ ...pontoNoInstante(c, a + D, campos), t: +D.toFixed(3) }] : [];
    c.kf = [...ini, ...dentro, ...fim];
  }
  const deslocarKf = (c, d) => { if (temPontosKf(c)) c.kf.forEach((q) => (q.t = +(q.t + d).toFixed(3))); };
  const esticarKf = (c, k) => { if (temPontosKf(c)) c.kf.forEach((q) => (q.t = +(q.t * k).toFixed(3))); };

  function pontoV1(c, u) {                              // ◆: guarda tudo como está neste instante
    c.kf = c.kf || [];
    const novo = { t: +u.toFixed(3), curva: c.kf.length ? curvaDe(c.kf[c.kf.length - 1]) : "suave" };
    CAMPOS_V1.forEach((k) => (novo[k] = valorV1(c, k, u)));
    if (c.kf.length === 1 && c.kf[0].fixo) c.kf = [];   // o valor parado vira o primeiro ◆ (neste instante)
    const i = c.kf.findIndex((p) => Math.abs(p.t - u) < 0.04);
    if (i >= 0) c.kf[i] = { ...c.kf[i], ...novo, t: c.kf[i].t };
    else { c.kf.push(novo); c.kf.sort((a, b) => a.t - b.t); }
    pedirLinha();
  }
  // o mesmo cálculo de legendas/movimento.py (valor_em): linha reta ou "suave" entre dois pontos
  function valorEm(kf, campo, u) {
    if (!kf.length) return 0;
    if (u <= kf[0].t) return kf[0][campo];
    for (let i = 0; i + 1 < kf.length; i++) {
      const a = kf[i], b = kf[i + 1];
      if (u < b.t) {
        const f = aplicarCurva((u - a.t) / Math.max(1e-6, b.t - a.t), curvaDe(b));
        return (a[campo] ?? 0) + ((b[campo] ?? 0) - (a[campo] ?? 0)) * f;
      }
    }
    return kf[kf.length - 1][campo];
  }
  // com pontos de animação: os valores "soltos" (x, y, escala…) seguem a agulha; se você mexer
  // num deles, o valor novo vira (ou atualiza) o ponto daquele instante
  function sincronizarMovimento(o) {
    if (!o.kf?.length) return;
    const u = limitar(ev.T - o.inicio, 0, dur(o));
    const mexeu = o._ultimo && CAMPOS_MOV.some((k) => Math.abs((o[k] ?? 0) - o._ultimo[k]) > 1e-6);
    if (mexeu) gravarPonto(o, u);
    else CAMPOS_MOV.forEach((k) => (o[k] = valorEm(o.kf, k, u)));
    o._ultimo = Object.fromEntries(CAMPOS_MOV.map((k) => [k, o[k] ?? 0]));
  }
  function gravarPonto(o, u) {
    o.kf = o.kf || [];
    const novo = { t: +u.toFixed(3), suave: o.kf.length ? o.kf[o.kf.length - 1].suave !== false : true };
    CAMPOS_MOV.forEach((k) => (novo[k] = o[k] ?? (k === "rot" ? 0 : 0)));
    const i = o.kf.findIndex((p) => Math.abs(p.t - u) < 0.04);
    if (i >= 0) o.kf[i] = { ...o.kf[i], ...novo, t: o.kf[i].t };
    else { o.kf.push(novo); o.kf.sort((a, b) => a.t - b.t); pedirLinha(); }
  }
  let linhaPedida = false;
  function pedirLinha() {                           // redesenha a linha do tempo uma vez (losangos novos)
    if (linhaPedida) return;
    linhaPedida = true;
    requestAnimationFrame(() => { linhaPedida = false; desenharLinha(); });
  }
  // zoom dinâmico + giro de um clipe do Vídeo 1, em CSS (as mesmas contas de movimento.filtros_v1)
  function cobertura(graus, W, H) {
    const a = (Math.abs(graus) % 180) * Math.PI / 180, s = Math.abs(Math.sin(a)), c = Math.abs(Math.cos(a));
    return Math.max((W * c + H * s) / W, (W * s + H * c) / H);
  }
  function zoomEm(c, u, d) {
    const z = c.zoom;
    if (!z) return 1;
    let f = limitar(u / Math.max(0.05, d), 0, 1);
    if (z.suave !== false) f = f * f * (3 - 2 * f);
    return z.de + (z.para - z.de) * f;
  }
  function movimentoBase(el, p) {
    const c = p.c, z = zoomEm(c, ev.T - p.a, p.b - p.a), r = c.rot || 0;
    const w = parseFloat(el.style.width) || 0, h = parseFloat(el.style.height) || 0;
    // keyframes: o quadro inteiro anda, cresce e gira em volta do CENTRO DO PALCO
    let fora = "";
    if (c.kf?.length || c.anim) {
      const u = ev.T - p.a, kx = valorFinalV1(c, "x", u), ky = valorFinalV1(c, "y", u), ks = valorFinalV1(c, "escala", u), kr = valorFinalV1(c, "rot", u);
      if (Math.abs(kx - 0.5) > 1e-4 || Math.abs(ky - 0.5) > 1e-4 || Math.abs(ks - 1) > 1e-4 || Math.abs(kr) > 0.01) {
        const pw = palco.clientWidth, ph = palco.clientHeight;
        const ox = pw / 2 - ((parseFloat(el.style.left) || 0) + w / 2), oy = ph / 2 - ((parseFloat(el.style.top) || 0) + h / 2);
        fora = `translate(${ox}px, ${oy}px) translate(${(kx - 0.5) * pw}px, ${(ky - 0.5) * ph}px) rotate(${kr}deg) scale(${ks}) translate(${-ox}px, ${-oy}px) `;
      }
    }
    if (Math.abs(z - 1) < 1e-4 && Math.abs(r) < 0.01) {
      if (fora) { el.style.transformOrigin = "50% 50%"; el.style.transform = fora; }
      return;
    }
    const fx = c.zoom?.x ?? 0.5, fy = c.zoom?.y ?? 0.5;
    const px = (fx - 0.5) * w, py = (fy - 0.5) * h;
    const info = fonte(c).info, k = Math.abs(r) > 0.01 ? cobertura(r, info.largura, info.altura) : 1;
    el.style.transformOrigin = "50% 50%";
    el.style.transform = `${fora}rotate(${r}deg) scale(${k}) translate(${px}px, ${py}px) scale(${z}) translate(${-px}px, ${-py}px)`;
  }


  // aparecer/sumir suave do som de um clipe do Vídeo 1
  function fadeImagem(p, t) {
    const u = t - p.a, d = p.b - p.a;
    let k = 1;
    if (p.c.fade_in) k = Math.min(k, u / p.c.fade_in);
    if (p.c.fade_out) k = Math.min(k, (d - u) / p.c.fade_out);
    return limitar(k, 0, 1);
  }
  function fadeSom(p, t) {
    const u = t - p.a, d = p.b - p.a;
    let k = 1;
    if (p.c.afade_in) k = Math.min(k, u / p.c.afade_in);
    if (p.c.afade_out) k = Math.min(k, (d - u) / p.c.afade_out);
    return limitar(k, 0, 1);
  }
  // Música: um elemento <audio> por clipe, sincronizado com a agulha
  const sons = new Map();
  function sincronizarMusica(tocando) {
    const vivos = new Set(ev.a2.map((m) => m.id));
    sons.forEach((el, id) => { if (!vivos.has(id)) { el.pause(); el.remove(); sons.delete(id); } });
    // abaixar na fala (aproximado na prévia): se há som original tocando agora, a música desce
    const p = clipeEm(ev.T);
    const falaVideo = p && temSom(p.c) && !p.c.mudo && !p.c.congelado && !ev.som.mudo;
    const falaNarr = ev.a2.some((m) => m.narracao && ativoV2(m, ev.T));
    const fala = ev.som.abaixar && (falaVideo || falaNarr);
    ev.a2.forEach((m) => {
      let el = sons.get(m.id);
      if (!el || el.dataset.fonte !== m.fonte) {
        el?.remove();
        el = document.createElement(fonte(m).info.so_audio ? "audio" : "video");
        if (/^https?:/.test(fonte(m).url)) el.crossOrigin = "anonymous";
        el.preload = "auto"; el.src = fonte(m).url; el.dataset.fonte = m.fonte;
        el.style.display = "none";
        document.body.appendChild(el);
        sons.set(m.id, el);
      }
      const ativo = ativoV2(m, ev.T);
      if (!ativo) { if (!el.paused) el.pause(); return; }
      el.volume = limitar(m.vol * ev.som.musica * fadeDe(m, ev.T) * (fala && !m.narracao ? 1 - ev.som.quanto : 1), 0, 1);
      const esperado = m.ini + (ev.T - m.inicio);
      if (tocando) {
        if (el.paused) { ajustarTempo(el, esperado, 0.01); el.play().catch(() => {}); }
        else ajustarTempo(el, esperado, folgaSync());
      } else { if (!el.paused) el.pause(); ajustarTempo(el, esperado); }
    });
  }

  function sincronizarSobre(tocando) {
    sincronizarMusica(tocando);
    const vivos = new Set(ev.v2.map((o) => o.id));
    sobre.forEach((el, id) => { if (!vivos.has(id)) { el.remove(); sobre.delete(id); } });
    ev.v2.forEach((o) => {
      const el = playerSobre(o);
      const ativo = ativoV2(o, ev.T);
      el.classList.toggle("av-oculto", !ativo);
      if (!ehVideo(el)) return;
      if (!ativo) { if (!el.paused) el.pause(); return; }
      const esperado = tempoFonte(o, o.inicio, ev.T);
      el.muted = !(o.som > 0 && ev.som.sobre > 0);
      el.volume = limitar((o.som || 0) * ev.som.sobre * fadeDe(o, ev.T), 0, 1);
      if (tocando) {
        el.playbackRate = vel(o);
        if (el.paused) { ajustarTempo(el, esperado, 0.01); el.play().catch(() => {}); }
        else ajustarTempo(el, esperado, folgaSync());
      } else {
        if (!el.paused) el.pause();
        ajustarTempo(el, esperado);
      }
    });
    posicionarSobre();
  }

  /* ----------------------------------------------- tocar */
  // O relógio é o próprio vídeo que está tocando (som e imagem ficam juntos);
  // em foto, quadro congelado ou troca de clipe, o relógio do computador assume.
  let ultimoQuadro = 0;
  function tocar() {
    if (!ev.v1.length) return;
    esconderExato();
    if (ev.T >= total() - 0.03) ev.T = 0;
    ev.tocando = true;
    iconeTocar(true);
    renderizar(true);
    ultimoQuadro = performance.now();
    requestAnimationFrame(laco);
  }
  function pausar() {
    ev.tocando = false;
    iconeTocar(false);
    base.forEach((el) => ehVideo(el) && el.pause());
    sobre.forEach((el) => ehVideo(el) && el.pause());
    sons.forEach((el) => el.pause());
  }
  function alternarTocar() { ev.tocando ? pausar() : tocar(); }

  function laco(agora) {
    if (!ev.tocando) return;
    const dt = Math.min(0.25, (agora - ultimoQuadro) / 1000);
    ultimoQuadro = agora;
    const ativos = ativosEm(ev.T);
    const relogioP = ativos.find((p) => !p.c.congelado && !ehFoto(p.c));
    const el = relogioP && playerBase(relogioP.c, relogioP.i);
    if (el && !el.paused && !el.seeking && !el.ended && el.readyState >= 3) {
      const t = relogioP.a + saidaDaFonte(relogioP.c, el.currentTime);
      ev.T = Math.abs(t - ev.T) < 0.5 ? Math.max(ev.T, t) : ev.T + dt;
    } else ev.T += dt;
    if (ev.T >= total()) { ev.T = total(); pausar(); mostrarQuadro(); return; }
    // deixa pronto o próximo clipe um pouco antes (troca sem engasgo)
    posicoes().forEach((p) => {
      if (p.a > ev.T && p.a - ev.T < 0.8) {
        const prox = playerBase(p.c, p.i);
        if (ehVideo(prox) && prox.paused) ajustarTempo(prox, p.c.ini, 0.05);
      }
    });
    renderizar(true);
    seguirAgulha();
    requestAnimationFrame(laco);
  }

  function irPara(t) {
    esconderExato();
    ev.T = limitar(t, 0, total());
    renderizar(ev.tocando);
    desenharPalco();
    if (!ev.tocando && [...ev.sel].some((id) => achar(id)?.kf?.length)) desenharInspetor();
    if (abaAtual === "capa") desenharCapa();
  }

  const iconeTocar = (tocando) => $("av-tocar").innerHTML = tocando
    ? '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>'
    : '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
  $("av-tocar").addEventListener("click", alternarTocar);
  /* passos da pílula: clique anda uma vez; segurando, repete (como as teclas) */
  document.querySelectorAll("#av-controle .av-passo").forEach((b) => {
    let relogio = 0, repete = 0;
    const passoUma = () => {
      const p = b.dataset.passo;
      if (p === "q") FAZER.quadroProx?.();
      else if (p === "-q") FAZER.quadroAnt?.();
      else irPara(limitar(ev.T + Number(p), 0, total()));
    };
    const parar = () => { clearTimeout(relogio); clearInterval(repete); };
    b.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      passoUma();
      relogio = setTimeout(() => { repete = setInterval(passoUma, b.classList.contains("lento") ? 70 : 180); }, 380);
    });
    ["pointerup", "pointerleave", "pointercancel"].forEach((t) => b.addEventListener(t, parar));
    b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); passoUma(); } });
  });

  /* ============================================= palco: formato e encaixe */
  function referencia() {
    const c = ev.v1[0];
    return (c ? fonte(c) : ev.fontes[ev.principal])?.info || { largura: 16, altura: 9 };
  }
  function proporcaoFinal() {
    const r = referencia();
    return ev.formato === "original" ? r.largura / r.altura : PROPORCOES[ev.formato];
  }
  // as mesmas contas de edicao.recorte()
  function recorte(w, h, alvo) {
    let cw, ch;
    if (w / h > alvo) { ch = h; cw = h * alvo; } else { cw = w; ch = w / alvo; }
    cw = Math.min(par(cw / ev.enq.zoom), w - (w % 2));
    ch = Math.min(par(ch / ev.enq.zoom), h - (h % 2));
    return { x: Math.round(limitar(ev.enq.x * w - cw / 2, 0, w - cw)),
             y: Math.round(limitar(ev.enq.y * h - ch / 2, 0, h - ch)), w: cw, h: ch };
  }
  function precisaDesfocar(info) {
    const alvo = proporcaoFinal();
    const mesma = Math.abs(info.largura / info.altura - alvo) < 0.01;
    return (ev.formato !== "original" && ev.preenchimento === "desfocar") || (ev.formato === "original" && !mesma);
  }
  function tamanhoFinal() {
    const r = referencia(), a = proporcaoFinal();
    let menor;
    if (ev.formato === "original") {
      if (ev.resolucao === "auto") return [par(r.largura), par(r.altura)];
      menor = Number(ev.resolucao);
    } else if (ev.resolucao !== "auto") menor = Number(ev.resolucao);
    else if (ev.preenchimento === "cortar") {
      const rc = recorte(r.largura, r.altura, a);
      menor = Math.max(720, Math.min(1080, Math.min(rc.w, rc.h)));
    } else menor = Math.max(720, Math.min(1080, Math.min(r.largura, r.altura)));
    return a >= 1 ? [par(menor * a), par(menor)] : [par(menor), par(menor / a)];
  }

  let palcoAnimRelogio = null;
  function desenharPalco(animar = false) {
    if (!ev.principal) return;
    const area = $("av-palco-area");
    const coluna = area.classList.contains("com-medidores") ? (parseFloat(getComputedStyle(area).paddingRight) || 0) : 0;
    const maxW = area.clientWidth - 40 - coluna, maxH = area.clientHeight - (area.classList.contains("cheia") ? 16 : 98);   // em cima a dica, embaixo a pílula de reprodução
    const a = proporcaoFinal();
    let pw = maxW, ph = pw / a;
    if (ph > maxH) { ph = maxH; pw = ph * a; }
    // animação só em mudança discreta (troca de formato/preenchimento): no
    // arrasto da janela o ResizeObserver chama sem animar, sem sensação de atraso
    const animando = animar && palco.clientWidth > 0 &&
      (Math.abs(pw - palco.clientWidth) > 2 || Math.abs(ph - palco.clientHeight) > 2);
    palco.classList.toggle("animando-tamanho", !!animando);
    clearTimeout(palcoAnimRelogio);
    if (animando) palcoAnimRelogio = setTimeout(() => {
      palco.classList.remove("animando-tamanho");
      posicionarSobre();                       // acerta caixa/textos no tamanho final
    }, 360);
    palco.style.width = `${pw}px`;
    palco.style.height = `${ph}px`;
    base.forEach((el) => {
      const info = ev.fontes[el.dataset.fonte].info, W = info.largura, H = info.altura;
      if (precisaDesfocar(info)) {
        const s = Math.min(pw / W, ph / H);
        Object.assign(el.style, { width: `${W * s}px`, height: `${H * s}px`, left: `${(pw - W * s) / 2}px`, top: `${(ph - H * s) / 2}px` });
      } else {
        const r = recorte(W, H, a), s = pw / r.w;
        Object.assign(el.style, { width: `${W * s}px`, height: `${H * s}px`, left: `${-r.x * s}px`, top: `${-r.y * s}px` });
      }
    });
    const p = clipeEm(ev.T);
    const escalavel = ev.preenchimento === "cortar" && p && !precisaDesfocar(fonte(p.c).info);
    const arrastavel = escalavel && (ev.formato !== "original" || ev.enq.zoom > 1.001);
    palco.classList.toggle("arrastavel", !!arrastavel);
    palco.classList.toggle("escalavel", !!escalavel && !livres().some((o) => ev.sel.has(o.id)));
    $("av-dica-palco").textContent = livres().some((o) => ev.sel.has(o.id))
      ? "Arraste no palco para mover · a bolinha muda o tamanho · duplo clique num texto para editar"
      : "";
    posicionarSobre(pw, ph);                   // tamanho final, mesmo durante a animação
    desenharFundo();
    aplicarCaixa();
  }
  new ResizeObserver(() => desenharPalco()).observe($("av-palco-area"));

  // fundo desfocado: o clipe ativo, ampliado, num canvas atrás
  const fundo = $("av-fundo");
  function desenharFundo() {
    const p = clipeEm(ev.T);
    const el = p && base.get(chave(p.c, p.i));
    const ligado = !!(el && precisaDesfocar(fonte(p.c).info));
    fundo.classList.toggle("ligado", ligado);
    if (!ligado) return;
    const w0 = ehVideo(el) ? el.videoWidth : el.naturalWidth, h0 = ehVideo(el) ? el.videoHeight : el.naturalHeight;
    if (!w0) return;
    const cw = fundo.clientWidth, ch = fundo.clientHeight;
    if (fundo.width !== cw) fundo.width = cw;
    if (fundo.height !== ch) fundo.height = ch;
    const s = Math.max(cw / w0, ch / h0);
    fundo.getContext("2d").drawImage(el, (cw - w0 * s) / 2, (ch - h0 * s) / 2, w0 * s, h0 * s);
  }

  // sobreposições: posição, tamanho e opacidade no palco
  // quanto do "aparecer/sumir suave" já passou (0 a 1)
  function fadeDe(o, t) {
    const u = t - o.inicio, d = dur(o);
    let k = 1;
    if (o.fade_in) k = Math.min(k, u / o.fade_in);
    if (o.fade_out) k = Math.min(k, (d - u) / o.fade_out);
    return limitar(k, 0, 1);
  }
  function posicionarSobre(pw = palco.clientWidth, ph = palco.clientHeight) {
    ev.v2.forEach((o) => {
      sincronizarMovimento(o);
      const el = sobre.get(o.id);
      if (!el) return;
      el.style.transform = o.rot ? `rotate(${o.rot}deg)` : "";
      const info = fonte(o).info;
      const w = o.escala * pw, h = w * info.altura / info.largura;
      const b = (o.borda?.largura || 0) * w;          // moldura: por fora, como o "pad" do FFmpeg
      Object.assign(el.style, { width: `${w}px`, height: `${h}px`, left: `${o.x * pw - w / 2}px`,
                                top: `${o.y * ph - h / 2}px`, opacity: o.opacidade * fadeDe(o, ev.T),
                                boxShadow: b && !o.mascara?.forma ? `0 0 0 ${b}px ${o.borda.cor}` : "" });
      el.style.webkitMaskImage = mascaraCss(o);
      el.style.webkitMaskSize = "100% 100%";
      if (!o.chroma?.ligado) el.style.visibility = "";
    });
    atualizarTelasVerdes();
    desenharTextos(pw, ph);
    desenharFx(pw, ph);
    desenharCaixa(pw, ph);
  }
  // a caixa lilás em volta do item escolhido no palco (sobreposição ou texto)
  function desenharCaixa(pw = palco.clientWidth, ph = palco.clientHeight) {
    const cx = $("av-caixa");
    const id = ev.sel.size === 1 ? [...ev.sel][0] : null;
    const c = id && achar(id);
    let el = null;
    if (c && faixaDe(id) === "v2" && ativoV2(c, ev.T)) el = sobre.get(id);
    if (c && faixaDe(id) === "tx" && ativoV2(c, ev.T)) el = textosEl.get(id);
    if (c && faixaDe(id) === "fx" && ativoV2(c, ev.T)) el = fxEl.get(id);
    cx.hidden = !el;
    if (!el) return;
    const b = faixaDe(id) === "v2" ? (c.borda?.largura || 0) * c.escala * pw : 0;
    if (faixaDe(id) === "v2") {                // pelo modelo: acompanha preset/palco animando
      const info = fonte(c).info, w = c.escala * pw, h = w * info.altura / info.largura;
      Object.assign(cx.style, { left: `${c.x * pw - w / 2 - b}px`, top: `${c.y * ph - h / 2 - b}px`,
                                width: `${w + 2 * b}px`, height: `${h + 2 * b}px` });
      return;
    }
    const r = el.getBoundingClientRect(), pr = palco.getBoundingClientRect();
    Object.assign(cx.style, { left: `${r.left - pr.left - b}px`, top: `${r.top - pr.top - b}px`,
                              width: `${r.width + 2 * b}px`, height: `${r.height + 2 * b}px` });
  }

  /* ----------------------------------------------- textos no palco */
  // Mesmas contas de legendas/textos.py: tamanho = altura da linha ÷ altura do vídeo, etc.
  const textosEl = new Map();
  function infoFonte(id) {
    const e = estado.estilos?.[id] || {};
    return { familia: e.fonte || "Inter", peso: e.peso || 600, italico: !!e.italico, em: e.em || 0.82 };
  }
  const rgba = (hex, a) => {
    const h = (hex || "#000000").replace("#", "");
    return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
  };
  // o efeito de entrada/saída no instante u (segundos desde o começo do texto)
  function animacaoTexto(t, u, pw, ph, H) {
    const r = { op: 1, dx: 0, dy: 0, esc: 1, blur: 0, letras: null };
    const d = dur(t), din = t.entrada.dur, dout = t.saida.dur;
    let tipo = null, k = 1, entrando = true;
    if (t.entrada.tipo !== "nenhuma" && din > 0.01 && u < din) { tipo = t.entrada.tipo; k = u / din; }
    else if (t.saida.tipo !== "nenhuma" && dout > 0.01 && u > d - dout) { tipo = t.saida.tipo; k = (d - u) / dout; entrando = false; }
    if (!tipo) return r;
    k = limitar(k, 0, 1);
    const fade = () => (r.op = k);
    switch (tipo) {
      case "suave": fade(); break;
      case "subir": case "descer": case "esquerda": case "direita": {
        fade();
        const dx = { esquerda: -0.08 * pw, direita: 0.08 * pw }[tipo] || 0;
        const dy = { subir: 0.06 * ph, descer: -0.06 * ph }[tipo] || 0;
        r.dx = entrando ? dx * (1 - k) : -dx * (1 - k);
        r.dy = entrando ? dy * (1 - k) : -dy * (1 - k);
        break;
      }
      case "zoom": fade(); r.esc = entrando ? 0.7 + 0.3 * Math.pow(k, 0.6) : 1 + 0.3 * Math.pow(1 - k, 1.6); break;
      case "desfoque": fade(); r.blur = 18 * (1 - k) * (ph / H) * 0.6; break;
      case "maquina": r.letras = Math.floor(k * t.texto.replace(/\n/g, "").length); break;
    }
    return r;
  }
  function desenharTextos(pw = palco.clientWidth, ph = palco.clientHeight) {
    const camadaT = $("av-textos");
    const [, H] = ev.v1.length ? tamanhoFinal() : [0, 1080];
    const vivos = new Set(ev.tx.map((t) => t.id));
    textosEl.forEach((el, id) => { if (!vivos.has(id)) { el.remove(); textosEl.delete(id); } });
    ev.tx.forEach((t, ordem) => {
      let el = textosEl.get(t.id);
      if (!el) {
        el = document.createElement("div");
        el.className = "av-texto";
        el.dataset.clipe = t.id;
        el.addEventListener("pointerdown", (e) => moverSobreposicao(e, t.id));
        el.addEventListener("dblclick", () => { selecionar([t.id]); abrirAba("clipe"); setTimeout(() => $("av-campo-texto")?.focus(), 30); });
        camadaT.appendChild(el);
        textosEl.set(t.id, el);
      }
      const ativo = ativoV2(t, ev.T);
      el.hidden = !ativo;
      if (!ativo) return;
      const f = infoFonte(t.fonte);
      const fs = t.tamanho * ph;                       // altura da linha na tela
      const a = animacaoTexto(t, ev.T - t.inicio, pw, ph, H);
      // texto (com máquina de escrever: as letras que faltam ficam invisíveis, sem mexer no lugar das outras)
      let resta = a.letras == null ? Infinity : a.letras;
      const linhas = t.texto.split("\n").map((linha) => {
        const vis = linha.slice(0, Math.max(0, resta)), inv = linha.slice(Math.max(0, resta));
        resta -= linha.length;
        return `<div><span>${escapar(vis)}${inv ? `<i>${escapar(inv)}</i>` : ""}${linha ? "" : "&nbsp;"}</span></div>`;
      }).join("");
      if (el.dataset.html !== linhas) { el.innerHTML = linhas; el.dataset.html = linhas; }
      const caixa = t.caixa.ligada;
      const bord = caixa ? fs * 0.22 : t.contorno.largura * fs;
      const translado = { esquerda: "0%", centro: "-50%", direita: "-100%" }[t.alinhamento];
      Object.assign(el.style, {
        left: `${t.x * pw}px`, top: `${t.y * ph}px`, zIndex: 10 + ordem,
        transform: `translate(${translado}, -50%) translate(${a.dx}px, ${a.dy}px) scale(${a.esc})`,
        transformOrigin: { esquerda: "0% 50%", centro: "50% 50%", direita: "100% 50%" }[t.alinhamento],
        textAlign: { esquerda: "left", centro: "center", direita: "right" }[t.alinhamento],
        fontFamily: `"${f.familia}"`, fontWeight: f.peso, fontStyle: f.italico ? "italic" : "normal",
        fontSize: `${fs * f.em}px`, lineHeight: `${fs}px`, color: t.cor,
        opacity: a.op, filter: a.blur ? `blur(${a.blur}px)` : "",
      });
      el.style.setProperty("--borda", caixa ? "0px" : `${2 * bord}px`);
      el.style.setProperty("--cor-borda", t.contorno.cor);
      el.style.setProperty("--sombra", caixa || !t.sombra.dist ? "none"
        : `${t.sombra.dist * fs}px ${t.sombra.dist * fs}px 0 ${rgba(t.sombra.cor, t.sombra.opac)}`);
      el.style.setProperty("--caixa", caixa ? rgba(t.caixa.cor, t.caixa.opac) : "transparent");
      el.style.setProperty("--folga", caixa ? `${bord}px` : "0px");
    });
  }

  // arrastar uma sobreposição no palco
  function moverSobreposicao(e, id) {
    e.stopPropagation();
    e.preventDefault();
    const o = achar(id);
    if (!o) return;
    if (!ev.sel.has(id) || ev.sel.size !== 1) selecionar([id]);
    guardar();
    pausar();
    const x0 = e.clientX, y0 = e.clientY, ox = o.x, oy = o.y;
    const alvo = e.currentTarget;
    alvo.setPointerCapture(e.pointerId);
    const mover = (m) => {
      o.x = limitar(ox + (m.clientX - x0) / palco.clientWidth, -0.2, 1.2);
      o.y = limitar(oy + (m.clientY - y0) / palco.clientHeight, -0.2, 1.2);
      // ímã no centro e nas margens de 5%
      [[0.5, "x"], [0.5, "y"]].forEach(([v, k]) => { if (Math.abs(o[k] - v) < 0.012) o[k] = v; });
      posicionarSobre();
      desenharInspetor(true);
    };
    alvo.addEventListener("pointermove", mover);
    alvo.addEventListener("pointerup", () => { alvo.removeEventListener("pointermove", mover); marcarMudanca(); desenharInspetor(); }, { once: true });
  }
  // a bolinha da caixa: muda o tamanho
  $("av-caixa").querySelector(".av-alca").addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    e.preventDefault();
    const id = [...ev.sel][0], o = achar(id);
    if (!o || faixaDe(id) === "v1") return;
    guardar();
    const r = palco.getBoundingClientRect();
    const cx = r.left + o.x * r.width, cy = r.top + o.y * r.height;
    const texto = faixaDe(id) === "tx", regiao = faixaDe(id) === "fx";
    const d0 = Math.hypot(e.clientX - cx, e.clientY - cy), e0 = texto ? o.tamanho : regiao ? 1 : o.escala;
    const w0 = o.w, h0 = o.h;
    const alca = e.currentTarget;
    alca.setPointerCapture(e.pointerId);
    const mover = (m) => {
      const fator = Math.hypot(m.clientX - cx, m.clientY - cy) / Math.max(d0, 1);
      if (texto) o.tamanho = limitar(e0 * fator, 0.015, 0.5);
      else if (regiao) { o.w = limitar(w0 * fator, 0.02, 1); o.h = limitar(h0 * fator, 0.02, 1); }
      else o.escala = limitar(e0 * fator, 0.03, 1.5);
      posicionarSobre();
      desenharInspetor(true);
    };
    alca.addEventListener("pointermove", mover);
    alca.addEventListener("pointerup", () => { alca.removeEventListener("pointermove", mover); marcarMudanca(); desenharInspetor(); }, { once: true });
  });

  // arrastar o fundo do palco = enquadrar o Vídeo 1 / roda do mouse = aproximar
  let arraste = null;
  palco.addEventListener("pointerdown", (e) => {
    if (!palco.classList.contains("arrastavel")) {
      if (livres().some((o) => ev.sel.has(o.id))) { ev.sel.clear(); depoisDeSelecionar(); }
      return;
    }
    const p = clipeEm(ev.T);
    arraste = { x: e.clientX, y: e.clientY, enq: { ...ev.enq }, info: fonte(p.c).info };
    palco.setPointerCapture(e.pointerId);
    palco.classList.add("arrastando");
  });
  palco.addEventListener("pointermove", (e) => {
    if (!arraste) return;
    const { largura: W, altura: H } = arraste.info;
    const r = recorte(W, H, proporcaoFinal()), s = palco.clientWidth / r.w;
    ev.enq.x = limitar(arraste.enq.x - (e.clientX - arraste.x) / s / W, 0, 1);
    ev.enq.y = limitar(arraste.enq.y - (e.clientY - arraste.y) / s / H, 0, 1);
    prenderCentro();
    desenharPalco();
  });
  const soltar = () => { if (arraste) { arraste = null; palco.classList.remove("arrastando"); marcarMudanca(); } };
  palco.addEventListener("pointerup", soltar);
  palco.addEventListener("pointercancel", soltar);
  /* Lupa da prévia (só para ver detalhes; não muda o vídeo final):
     roda do mouse aproxima onde o mouse está; segurando Espaço (ou o botão do meio) e arrastando, move a vista.
     Ctrl + roda continua sendo o "Aproximar" do enquadramento. */
  const vista = { s: 1, x: 0, y: 0 };
  const areaLupa = $("av-palco-area");
  function aplicarVista() {
    palco.style.transformOrigin = "0 0";
    palco.style.transform = vista.s > 1.001 ? `translate(${vista.x}px, ${vista.y}px) scale(${vista.s})` : "";
    areaLupa.classList.toggle("com-lupa", vista.s > 1.001);
    $("av-lupa-valor").textContent = `${Math.round(vista.s * 100)}%`;
    $("av-lupa").hidden = vista.s <= 1.001;
    aplicarCaixa();
    atualizarGizmo();
  }
  function zerarVista() { vista.s = 1; vista.x = 0; vista.y = 0; aplicarVista(); }
  function prenderVista() {                         // não deixa a imagem fugir toda para fora da área
    const w = palco.offsetWidth * vista.s, h = palco.offsetHeight * vista.s;
    const folgaX = Math.max(0, (w - palco.offsetWidth) / 2 + palco.offsetWidth * 0.4), folgaY = Math.max(0, (h - palco.offsetHeight) / 2 + palco.offsetHeight * 0.4);
    const cx = -(w - palco.offsetWidth) / 2, cy = -(h - palco.offsetHeight) / 2;
    vista.x = limitar(vista.x, cx - folgaX, cx + folgaX); vista.y = limitar(vista.y, cy - folgaY, cy + folgaY);
  }
  areaLupa.addEventListener("wheel", (e) => {
    if (!ev.v1.length) return;
    e.preventDefault();
    if (e.ctrlKey) { if (palco.classList.contains("arrastavel")) definirZoom(ev.enq.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); return; }
    const r = palco.getBoundingClientRect();
    const Lx = r.left - vista.x, Ly = r.top - vista.y;           // onde o palco estaria sem a lupa
    const px = (e.clientX - Lx - vista.x) / vista.s, py = (e.clientY - Ly - vista.y) / vista.s;
    const s = limitar(vista.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 1, 8);
    if (s <= 1.001) return zerarVista();
    vista.x = e.clientX - Lx - s * px; vista.y = e.clientY - Ly - s * py; vista.s = s;
    prenderVista(); aplicarVista();
  }, { passive: false });
  let espaco = false, espacoMoveu = false, mao = null, mouseNaArea = false;
  areaLupa.addEventListener("pointerenter", () => (mouseNaArea = true));
  areaLupa.addEventListener("pointerleave", () => (mouseNaArea = false));
  window.addEventListener("keydown", (e) => {
    if (e.code !== "Space" || vista.s <= 1.001 || !mouseNaArea || narr.gravando || narr.contagem || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!espaco) { espaco = true; espacoMoveu = false; areaLupa.classList.add("mao"); }
  }, true);
  window.addEventListener("keyup", (e) => {
    if (e.code !== "Space" || !espaco) return;
    espaco = false; areaLupa.classList.remove("mao");
    if (!espacoMoveu && !mao) alternarTocar();             // Espaço tocado sem arrastar: continua sendo play/pausa
  }, true);
  areaLupa.addEventListener("pointerdown", (e) => {
    if (!(espaco || e.button === 1) || vista.s <= 1.001) return;
    e.preventDefault(); e.stopPropagation();
    mao = { x: e.clientX, y: e.clientY, vx: vista.x, vy: vista.y };
    areaLupa.setPointerCapture(e.pointerId); areaLupa.classList.add("mao", "puxando");
  }, true);
  areaLupa.addEventListener("pointermove", (e) => {
    if (!mao) return;
    espacoMoveu = true;
    vista.x = mao.vx + e.clientX - mao.x; vista.y = mao.vy + e.clientY - mao.y;
    prenderVista(); aplicarVista();
  });
  const soltarMao = () => { if (!mao) return; mao = null; areaLupa.classList.remove("puxando"); if (!espaco) areaLupa.classList.remove("mao"); };
  areaLupa.addEventListener("pointerup", soltarMao);
  areaLupa.addEventListener("pointercancel", soltarMao);
  $("av-lupa").addEventListener("click", zerarVista);

  /* Moldura do Vídeo 1: o retângulo onde a imagem aparece dentro do quadro final.
     Cantos esticam livre (Shift mantém a proporção), lados esticam numa direção, o meio move.
     Encosta sozinho nas bordas e no centro (Alt solta). Fora da moldura fica preto, como no arquivo. */
  const CAIXA_CHEIA = { x: 0, y: 0, w: 1, h: 1 };
  // as alças só aparecem depois de clicar no vídeo; clicar fora (ou Esc) esconde
  let molduraAtiva = false;
  palco.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || espaco) return;
    if (!livres().some((o) => ev.sel.has(o.id) && e.target.closest?.(`[data-livre="${o.id}"]`))) { molduraAtiva = true; aplicarCaixa(); }
  });
  document.addEventListener("pointerdown", (e) => {
    if (!molduraAtiva || e.target.closest?.("#av-palco, #av-moldura, .av-lado, .av-pop")) return;
    molduraAtiva = false; aplicarCaixa();
  }, true);
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && molduraAtiva) { molduraAtiva = false; aplicarCaixa(); } });
  const caixa = () => ev.enq.caixa || CAIXA_CHEIA;
  const caixaMexida = () => { const c = caixa(); return Math.abs(c.x) > 1e-3 || Math.abs(c.y) > 1e-3 || Math.abs(c.w - 1) > 1e-3 || Math.abs(c.h - 1) > 1e-3; };
  const moldura = $("av-moldura");
  function aplicarCaixa() {
    const c = caixa(), pw = palco.clientWidth, ph = palco.clientHeight;
    const lw = pw * (typeof vista === "object" ? vista.s : 1), lh = ph * (typeof vista === "object" ? vista.s : 1);   // tamanho na tela (com a lupa)
    $("av-v1").style.transform = caixaMexida() ? `translate(${c.x * pw}px, ${c.y * ph}px) scale(${c.w}, ${c.h})` : "";
    const pode = molduraAtiva && !gizmoClipe() && !!ev.v1.length && !livres().some((o) => ev.sel.has(o.id)) && !$("av-palco-area").classList.contains("cheia");
    moldura.hidden = !pode;
    if (!pode) return;
    moldura.classList.toggle("mexida", caixaMexida());
    const pai = moldura.offsetParent || palco.parentElement, ar = pai.getBoundingClientRect(), pr = palco.getBoundingClientRect();
    const ox = pr.left - ar.left - pai.clientLeft, oy = pr.top - ar.top - pai.clientTop;
    Object.assign(moldura.style, { left: `${ox + c.x * lw}px`, top: `${oy + c.y * lh}px`,
                                    width: `${c.w * lw}px`, height: `${c.h * lh}px` });
    $("av-mol-medida").textContent = caixaMexida() ? `${Math.round(c.w * 100)}% × ${Math.round(c.h * 100)}%` : "";
  }
  palco.addEventListener("transitionend", aplicarCaixa);

  /* ---- v2.4: animar direto no palco. Com um clipe do Vídeo 1 escolhido (e a agulha nele), aparece uma
     caixa com alças: arrastar o meio move, os cantos mudam o tamanho e a bolinha de cima gira.
     Cada gesto usa a mesma regra dos deslizantes: sem ◆ muda o clipe todo; com ◆ cria/atualiza o
     ponto deste instante. */
  const gizmo = $("av-gizmo");
  function gizmoClipe() {
    if (ev.tocando || $("av-palco-area").classList.contains("cheia")) return null;
    const c = ev.v1.find((x) => ev.sel.has(x.id));
    if (!c || ev.sel.size !== 1) return null;
    const p = posicoes().find((q) => q.c === c);
    if (!p || ev.T < p.a - 0.001 || ev.T > p.b + 0.001) return null;
    return p;
  }
  function geometriaGizmo(p) {                       // retângulo do clipe na tela (com a moldura e a lupa)
    const c = p.c, u = limitar(ev.T - p.a, 0, p.b - p.a), cx = caixa();
    const pr = palco.getBoundingClientRect(), pw = pr.width, ph = pr.height;
    const x = valorV1(c, "x", u), y = valorV1(c, "y", u), s = valorV1(c, "escala", u), r = valorV1(c, "rot", u);
    return { u, pr, pw: pw * cx.w, ph: ph * cx.h, ox: cx.x * pw, oy: cx.y * ph, x, y, s, r,
             cxTela: cx.x * pw + cx.w * x * pw, cyTela: cx.y * ph + cx.h * y * ph, w: cx.w * s * pw, h: cx.h * s * ph };
  }
  function atualizarGizmo() {
    const p = gizmoClipe();
    gizmo.hidden = !p;
    const semCaminho = !p || !temPontosKf(p.c) || p.c.kf.length < 2;
    $("av-caminho").toggleAttribute("hidden", semCaminho);           // é um <svg>: "hidden" só pelo atributo
    if (!p) return;
    const g = geometriaGizmo(p), pai = gizmo.offsetParent || palco.parentElement, ar = pai.getBoundingClientRect();
    const ox = g.pr.left - ar.left - pai.clientLeft, oy = g.pr.top - ar.top - pai.clientTop;
    if (!semCaminho) {
      // o caminho que o centro da imagem percorre: os pontos ◆ e o trajeto entre eles
      const cx = caixa(), pw = g.pr.width, ph = g.pr.height;
      const tela = (x, y) => [ox + cx.x * pw + cx.w * x * pw, oy + cx.y * ph + cx.h * y * ph];
      const D = p.b - p.a, n = 48, pts = [];
      for (let i = 0; i <= n; i++) { const u = (i / n) * D; pts.push(tela(valorV1(p.c, "x", u), valorV1(p.c, "y", u))); }
      const losangos = p.c.kf.map((q) => {
        const [x, y] = tela(q.x ?? 0.5, q.y ?? 0.5);
        const aqui = Math.abs(q.t - g.u) < 0.04;
        return `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" transform="rotate(45 ${x} ${y})" class="${aqui ? "aqui" : ""}"/>`;
      }).join("");
      $("av-caminho").innerHTML = `<polyline points="${pts.map((q) => q.join(",")).join(" ")}"/>${losangos}`;
    }
    Object.assign(gizmo.style, { left: `${ox + g.cxTela - g.w / 2}px`, top: `${oy + g.cyTela - g.h / 2}px`,
                                 width: `${g.w}px`, height: `${g.h}px`, transform: `rotate(${g.r}deg)` });
    gizmo.style.setProperty("--giz-rot", `${-g.r}deg`);           // a medida fica sempre de pé
    const temPonto = (p.c.kf || []).some((q) => !q.fixo && Math.abs(q.t - g.u) < 0.04);
    gizmo.classList.toggle("no-ponto", temPonto);
  }
  function medidaGizmo(g) {
    $("av-giz-medida").textContent = `${Math.round((g.x - 0.5) * 200)}% · ${Math.round((g.y - 0.5) * 200)}% · ${Math.round(g.s * 100)}% · ${Math.round(g.r)}°`;
  }
  function gestoGizmo(e, tipo) {
    const p = gizmoClipe();
    if (!p || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const c = p.c, g0 = geometriaGizmo(p), alvo = e.currentTarget;
    const centro = { x: g0.pr.left + g0.cxTela, y: g0.pr.top + g0.cyTela };
    const d0 = Math.max(8, Math.hypot(e.clientX - centro.x, e.clientY - centro.y));
    const a0 = Math.atan2(e.clientY - centro.y, e.clientX - centro.x);
    alvo.setPointerCapture(e.pointerId);
    guardar();
    gizmo.classList.add("mexendo");
    const mover = (m) => {
      const g = { ...g0 };
      if (tipo === "mover") {
        let x = g0.x + (m.clientX - e.clientX) / g0.pw, y = g0.y + (m.clientY - e.clientY) / g0.ph;
        if (!m.altKey) {                                   // ímã no centro e nas bordas do quadro
          const ima = (v, alvos, f) => { for (const a of alvos) if (Math.abs(v - a) < f) return a; return v; };
          x = ima(x, [0.5, g0.s / 2, 1 - g0.s / 2], 8 / g0.pw); y = ima(y, [0.5, g0.s / 2, 1 - g0.s / 2], 8 / g0.ph);
        }
        definirV1(c, "x", limitar(x, -0.5, 1.5), g0.u); definirV1(c, "y", limitar(y, -0.5, 1.5), g0.u);
        g.x = x; g.y = y;
      } else if (tipo === "tamanho") {
        let s = g0.s * Math.hypot(m.clientX - centro.x, m.clientY - centro.y) / d0;
        if (!m.altKey && Math.abs(s - 1) < 0.03) s = 1;
        s = limitar(s, 0.05, 3);
        definirV1(c, "escala", s, g0.u); g.s = s;
      } else {
        let r = g0.r + (Math.atan2(m.clientY - centro.y, m.clientX - centro.x) - a0) * 180 / Math.PI;
        r = ((r + 540) % 360) - 180;
        if (m.shiftKey) r = Math.round(r / 15) * 15; else if (!m.altKey && Math.abs(r) < 2) r = 0;
        definirV1(c, "rot", r, g0.u); g.r = r;
      }
      medidaGizmo(g);
      mostrarQuadro();
    };
    const fim = () => {
      alvo.removeEventListener("pointermove", mover);
      gizmo.classList.remove("mexendo");
      depoisDeMudar();
      desenharInspetor();
    };
    medidaGizmo(g0);
    alvo.addEventListener("pointermove", mover);
    alvo.addEventListener("pointerup", fim, { once: true });
    alvo.addEventListener("pointercancel", fim, { once: true });
  }
  $("av-giz-corpo").addEventListener("pointerdown", (e) => gestoGizmo(e, "mover"));
  gizmo.querySelectorAll(".av-giz-canto").forEach((el) => el.addEventListener("pointerdown", (e) => gestoGizmo(e, "tamanho")));
  gizmo.querySelector(".av-giz-girar").addEventListener("pointerdown", (e) => gestoGizmo(e, "girar"));
  $("av-giz-corpo").addEventListener("dblclick", () => {
    const p = gizmoClipe();
    if (!p) return;
    const u = limitar(ev.T - p.a, 0, p.b - p.a);
    guardar();
    ["x", "y"].forEach((k) => definirV1(p.c, k, 0.5, u)); definirV1(p.c, "escala", 1, u); definirV1(p.c, "rot", 0, u);
    depoisDeMudar(); desenharInspetor(); status("Posição, tamanho e giro voltaram ao normal neste instante.");
  });
  const imas = (v, alvos, folga) => { for (const a of alvos) if (Math.abs(v - a) < folga) return a - v; return 0; };
  function mexerMoldura(e, tipo) {
    e.stopPropagation(); e.preventDefault();
    const ini = { ...caixa() }, x0 = e.clientX, y0 = e.clientY, rp = palco.getBoundingClientRect(), pw = rp.width, ph = rp.height;
    const alvo = e.currentTarget;
    alvo.setPointerCapture(e.pointerId);
    guardar();
    moldura.classList.add("mexendo");
    const mover = (m) => {
      const dx = (m.clientX - x0) / pw, dy = (m.clientY - y0) / ph, folga = m.altKey ? 0 : 8 / pw, folgaY = m.altKey ? 0 : 8 / ph;
      let { x, y, w, h } = ini;
      if (tipo === "corpo") {
        x += dx; y += dy;
        x += imas(x, [0, (1 - w) / 2, 1 - w], folga);
        y += imas(y, [0, (1 - h) / 2, 1 - h], folgaY);
      } else {
        if (tipo.includes("e")) w = ini.w + dx;
        if (tipo.includes("w")) { x = ini.x + dx; w = ini.w - dx; }
        if (tipo.includes("s")) h = ini.h + dy;
        if (tipo.includes("n")) { y = ini.y + dy; h = ini.h - dy; }
        if (m.shiftKey && tipo.length === 2) {                   // canto com Shift: mantém a proporção
          const k = Math.max(w / ini.w, h / ini.h);
          const nw = ini.w * k, nh = ini.h * k;
          if (tipo.includes("w")) x = ini.x + ini.w - nw;
          if (tipo.includes("n")) y = ini.y + ini.h - nh;
          w = nw; h = nh;
        } else {
          if (tipo.includes("e")) w += imas(x + w, [0.5, 1], folga);
          if (tipo.includes("w")) { const d = imas(x, [0, 0.5], folga); x += d; w -= d; }
          if (tipo.includes("s")) h += imas(y + h, [0.5, 1], folgaY);
          if (tipo.includes("n")) { const d = imas(y, [0, 0.5], folgaY); y += d; h -= d; }
        }
        if (w < 0.05) { if (tipo.includes("w")) x -= 0.05 - w; w = 0.05; }
        if (h < 0.05) { if (tipo.includes("n")) y -= 0.05 - h; h = 0.05; }
        w = Math.min(w, 3); h = Math.min(h, 3);
      }
      // sempre sobra um pedaço visível para pegar de volta
      x = limitar(x, -w + 0.08, 0.92); y = limitar(y, -h + 0.08, 0.92);
      ev.enq.caixa = { x, y, w, h };
      aplicarCaixa();
    };
    const fim = () => {
      alvo.removeEventListener("pointermove", mover);
      moldura.classList.remove("mexendo");
      if (!caixaMexida()) delete ev.enq.caixa;
      marcarMudanca();
    };
    alvo.addEventListener("pointermove", mover);
    alvo.addEventListener("pointerup", fim, { once: true });
    alvo.addEventListener("pointercancel", fim, { once: true });
  }
  ["nw", "n", "ne", "e", "se", "s", "sw", "w"].forEach((tipo) => {
    const a = document.createElement("span");
    a.className = `av-mol-alca ${tipo}`;
    a.title = tipo.length === 2
      ? "Arraste para esticar a imagem · Shift mantém a proporção · Alt solta dos ímãs · duplo clique volta ao quadro inteiro"
      : "Arraste para esticar só para este lado · duplo clique volta ao quadro inteiro";
    a.addEventListener("pointerdown", (e) => mexerMoldura(e, tipo));
    moldura.appendChild(a);
  });
  $("av-mol-corpo").addEventListener("pointerdown", (e) => mexerMoldura(e, "corpo"));
  moldura.addEventListener("dblclick", () => { guardar(); delete ev.enq.caixa; aplicarCaixa(); marcarMudanca(); status("A imagem voltou a ocupar o quadro inteiro."); });

  function prenderCentro() {
    const info = referencia(), r = recorte(info.largura, info.altura, proporcaoFinal());
    ev.enq.x = limitar(ev.enq.x, r.w / 2 / info.largura, 1 - r.w / 2 / info.largura);
    ev.enq.y = limitar(ev.enq.y, r.h / 2 / info.altura, 1 - r.h / 2 / info.altura);
  }
  function definirZoom(z) {
    ev.enq.zoom = limitar(z, 1, 3);
    $("av-zoom").value = ev.enq.zoom;
    $("av-zoom-valor").textContent = `${ev.enq.zoom.toFixed(1).replace(".", ",")}×`;
    prenderCentro();
    desenharPalco();
    marcarMudanca();
  }
  $("av-zoom").addEventListener("input", (e) => definirZoom(Number(e.target.value)));
  $("av-centralizar").addEventListener("click", () => { ev.enq.x = ev.enq.y = 0.5; definirZoom(1); });

  /* ============================================= formato */
  /* ritmo: formato + movimento de câmera sutil em todos os clipes do Vídeo 1 (Ctrl+Z desfaz de uma vez) */
  const RITMOS_VIDEO = {
    curto:    { nome: "Corte curto", formato: "9:16", zoom: (i) => (i % 2 ? { de: 1.12, para: 1 } : { de: 1, para: 1.12 }) },
    tutorial: { nome: "Tutorial", formato: "original", zoom: () => null },
    ensaio:   { nome: "Ensaio", formato: "original", zoom: () => ({ de: 1, para: 1.06 }) },
  };
  let ritmoVideo = null, kitPendente = null;
  function estadoKit() {
    if (!ev.principal) return kitPendente;              // nada aberto: o que veio do último kit (se houver)
    return { cor: { ...ev.cor }, formato: ev.formato, ritmo: ritmoVideo };
  }
  // devolve true se aplicou agora; false se ficou guardado para o próximo vídeo aberto
  function aplicarKit(v) {
    if (!v || !Object.keys(v).length) return false;
    if (!ev.principal || !ev.v1.length) { kitPendente = v; return false; }
    kitPendente = null;
    guardar();
    if (v.cor) { ev.cor = { ...corZerada(), ...v.cor }; aplicarCor(); if (abaAtual === "cor") desenharCorAvancada(); }
    if (v.ritmo) aplicarRitmoVideo(v.ritmo, false);
    else if (v.formato) escolherFormato(v.formato);
    depoisDeMudar();
    return true;
  }
  function aplicarRitmoVideo(id, guardarAntes = true) {
    const r = RITMOS_VIDEO[id];
    if (!r || !ev.v1.length) return;
    ritmoVideo = id;
    if (guardarAntes) guardar();
    let n = 0;
    ev.v1.forEach((c, i) => {
      const z = r.zoom(i);
      const antes = c.zoom || {};
      c.zoom = z ? { x: antes.x ?? 0.5, y: antes.y ?? 0.5, suave: true, ...z } : null;
      n++;
    });
    escolherFormato(r.formato);
    document.querySelectorAll("#av-ritmos button").forEach((b) => b.classList.toggle("ativo", b.dataset.ritmo === id));
    depoisDeMudar();
    status(`Ritmo ${r.nome}: formato ${r.formato === "original" ? "original" : r.formato}, câmera ${r.zoom(0) ? "com movimento sutil" : "parada"} em ${n} clipe${n === 1 ? "" : "s"}. `
      + "Para as legendas do mesmo ritmo, escolha o Ritmo no ateliê de Legendas. Ctrl+Z desfaz.");
  }
  document.querySelectorAll("#av-ritmos button").forEach((b) => b.addEventListener("click", () => aplicarRitmoVideo(b.dataset.ritmo)));

  function escolherFormato(f, mudar = true) {
    ev.formato = f;
    document.querySelectorAll("#av-formatos button").forEach((b) => b.classList.toggle("ativo", b.dataset.formato === f));
    $("av-bloco-enquadrar").hidden = f === "original";
    $("av-zoom-linha").hidden = ev.preenchimento === "desfocar";
    $("av-centralizar").hidden = ev.preenchimento === "desfocar";
    prenderCentro();
    desenharPalco(mudar);
    if (mudar) marcarMudanca();
  }
  document.querySelectorAll("#av-formatos button").forEach((b) =>
    b.addEventListener("click", () => escolherFormato(b.dataset.formato)));
  const iconeOriginal = () => {
    const r = referencia();
    $("av-formatos").querySelector('[data-formato="original"] i').style.setProperty("--a", (r.largura / r.altura).toFixed(3));
  };
  function grupoPilulas(id, aoEscolher) {
    $(id).querySelectorAll(".pilula").forEach((b) => b.addEventListener("click", () => {
      $(id).querySelectorAll(".pilula").forEach((x) => x.classList.toggle("ativa", x === b));
      aoEscolher(b.dataset.valor);
    }));
  }
  grupoPilulas("av-preenchimento", (val) => { ev.preenchimento = val; escolherFormato(ev.formato); });
  grupoPilulas("av-resolucao", (val) => { ev.resolucao = val; resumo(); marcarMudanca(); });

  /* ============================================= cor */
  function filtroCss(cor) {
    const b = cor.brilho / 100, c = cor.contraste / 100, s = cor.saturacao / 100;
    return `brightness(${(1 + b * 0.32).toFixed(3)}) contrast(${(1 + c * 0.5).toFixed(3)}) saturate(${(1 + s).toFixed(3)})`;
  }
  const tinta = (t) => t > 0 ? "rgb(255, 150, 60)" : "rgb(70, 140, 255)";
  function aplicarCor() {
    $("av-camadas").style.filter = filtroCss(ev.cor) + filtroAvancado(ev.cor);
    esconderExato();
    const t = ev.cor.temperatura / 100;
    $("av-tinta").style.background = tinta(t);
    $("av-tinta").style.opacity = (Math.abs(t) * 0.55).toFixed(3);
    $("av-vinheta").style.opacity = (ev.cor.vinheta / 100).toFixed(3);
    AJUSTES.forEach(([k]) => {
      const linha = $(`av-aj-${k}`);
      linha.querySelector("input").value = ev.cor[k];
      linha.querySelector("output").textContent = ev.cor[k] > 0 && k !== "vinheta" ? `+${ev.cor[k]}` : ev.cor[k];
      linha.classList.toggle("mudado", ev.cor[k] !== 0);
    });
    const igual = (tom) => AJUSTES.every(([k]) => (tom.cor[k] || 0) === ev.cor[k]);
    document.querySelectorAll(".av-tom").forEach((el, i) => el.classList.toggle("ativo", igual(TONS[i])));
  }
  AJUSTES.forEach(([k, nome, min, max]) => {
    const linha = document.createElement("div");
    linha.className = "av-deslizante";
    linha.id = `av-aj-${k}`;
    linha.innerHTML = `<label for="av-in-${k}">${nome}</label>
      <input type="range" id="av-in-${k}" min="${min}" max="${max}" step="1" value="0"><output>0</output>`;
    const inp = linha.querySelector("input");
    inp.addEventListener("input", () => { ev.cor[k] = Number(inp.value); aplicarCor(); marcarMudanca(); });
    inp.addEventListener("dblclick", () => { ev.cor[k] = 0; aplicarCor(); marcarMudanca(); });
    $("av-ajustes").appendChild(linha);
  });
  function criarBotaoTom(tom) {
    const b = document.createElement("button");
    b.className = "av-tom";
    b.type = "button";
    b.innerHTML = `<canvas width="120" height="75"></canvas><span>${tom.nome}</span>`;
    b.addEventListener("click", () => {
      ev.cor = { ...ev.cor, brilho: 0, contraste: 0, saturacao: 0, temperatura: 0, vinheta: 0, ...tom.cor };
      aplicarCor(); marcarMudanca();
    });
    if (tom.plugin) b.title = `do plugin ${tom.plugin}`;
    $("av-tons").appendChild(b);
  }
  TONS.forEach(criarBotaoTom);
  const TONS_BASE = TONS.length;

  // um quadro do clipe ativo num canvas, com a cor (miniaturas dos tons)
  function desenharMini(canvas, cor) {
    const p = clipeEm(ev.T);
    const el = p && base.get(chave(p.c, p.i));
    if (!el) return;
    const w0 = ehVideo(el) ? el.videoWidth : el.naturalWidth, h0 = ehVideo(el) ? el.videoHeight : el.naturalHeight;
    if (!w0) return;
    const ctx = canvas.getContext("2d");
    ctx.save();
    ctx.filter = filtroCss(cor);
    const s = Math.max(canvas.width / w0, canvas.height / h0);
    ctx.drawImage(el, (canvas.width - w0 * s) / 2, (canvas.height - h0 * s) / 2, w0 * s, h0 * s);
    ctx.filter = "none";
    const t = (cor.temperatura || 0) / 100;
    if (t) {
      ctx.globalCompositeOperation = "soft-light";
      ctx.globalAlpha = Math.abs(t) * 0.55;
      ctx.fillStyle = tinta(t);
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
    if (cor.vinheta) {
      const g = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, Math.min(canvas.width, canvas.height) * 0.3,
                                         canvas.width / 2, canvas.height / 2, Math.hypot(canvas.width, canvas.height) / 2);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, `rgba(0,0,0,${(cor.vinheta / 100) * 0.85})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.restore();
  }
  function desenharTons() {
    if (abaAtual !== "cor") return;
    document.querySelectorAll(".av-tom canvas").forEach((c, i) => desenharMini(c, { ...corZerada(), ...TONS[i].cor }));
  }

  // prévia da capa: o palco inteiro (camadas + cor) copiado para um canvas
  function desenharCapa(alvo, largura = 600) {
    const c = alvo || $("av-capa-previa");
    const [l, a] = tamanhoFinal();
    c.width = largura; c.height = Math.round(largura * a / l);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, c.width, c.height);
    const pr = palco.getBoundingClientRect(), k = c.width / pr.width;
    ctx.filter = filtroCss(ev.cor);
    const desenhar = (el) => {
      if (el.classList.contains("av-oculto")) return;
      const r = el.getBoundingClientRect();
      ctx.globalAlpha = Number(el.style.opacity || 1);
      try { ctx.drawImage(el, (r.left - pr.left) * k, (r.top - pr.top) * k, r.width * k, r.height * k); } catch { /* ainda carregando */ }
      ctx.globalAlpha = 1;
    };
    if (fundo.classList.contains("ligado")) {
      ctx.filter = `${filtroCss(ev.cor)} blur(${Math.round(c.width / 40)}px) brightness(.88)`;
      const r = fundo.getBoundingClientRect();
      ctx.drawImage(fundo, (r.left - pr.left) * k, (r.top - pr.top) * k, r.width * k, r.height * k);
      ctx.filter = filtroCss(ev.cor);
    }
    $("av-base").childNodes.forEach(desenhar);
    $("av-sobre").childNodes.forEach(desenhar);
    ctx.filter = "none";
  }

  const comparar = $("av-comparar");
  const ligarComparar = (on) => palco.classList.toggle("comparando", on);
  comparar.addEventListener("pointerdown", () => ligarComparar(true));
  ["pointerup", "pointerleave", "pointercancel"].forEach((t) => comparar.addEventListener(t, () => ligarComparar(false)));
  $("av-zerar").addEventListener("click", () => { ev.cor = corZerada(); aplicarCor(); desenharCorAvancada(); marcarMudanca(); });

  /* ============================================= Falas: editar o vídeo pelo texto
     A transcrição (palavra por palavra, com o tempo de cada uma no ARQUIVO) é posta na ordem da
     linha do tempo. Palavras que estão dentro de um clipe do Vídeo 1 aparecem normais; as que
     ficaram de fora aparecem riscadas, no lugar de onde saíram. Apagar palavras = cortar aquele
     pedaço do clipe (o resto fecha o buraco, como no Delete). Restaurar = devolver o pedaço. */
  const falas = {};                                   // fid → { estado, valor, texto, palavras, idioma }
  const HESITACOES = new Set(["é", "éé", "ééé", "eh", "ehh", "hã", "hãã", "ãh", "ãã", "ah", "ahn", "hum", "hmm", "uhm", "um", "uh", "er", "erm"]);
  const limparPalavra = (t) => t.toLowerCase().replace(/[.,!?;:…"“”'()\-]/g, "").trim();
  // limpeza: pausa a partir de quanto, quanto silêncio deixar (respiro) e se "tipo" conta como vício
  const limpeza = (() => { try { return { min: 0.8, respiro: 0.2, tipo: false, ...JSON.parse(localStorage.getItem("gg-tic.limpeza") || "{}") }; } catch { return { min: 0.8, respiro: 0.2, tipo: false }; } })();
  const guardarLimpeza = () => { try { localStorage.setItem("gg-tic.limpeza", JSON.stringify(limpeza)); } catch { /* sem armazenamento */ } };
  let PAUSA_MIN = limpeza.min, FOLGA_PAUSA = limpeza.respiro / 2;
  const ehVicio = (t) => { const w = limparPalavra(t); return HESITACOES.has(w) || (limpeza.tipo && w === "tipo"); };
  let docFalas = [], selFalas = null, ancoraSel = null;
  const temFalas = (c) => !c.congelado && !ehFoto(c) && temSom(c);
  const fontesComFala = () => [...new Set(ev.v1.filter(temFalas).map((c) => c.fonte))];

  async function abrirFalas() {
    // o que já foi transcrito antes (cache em disco) aparece na hora
    for (const fid of fontesComFala()) {
      if (falas[fid]) continue;
      falas[fid] = { estado: "nada" };
      const r = await api?.edicao_falas?.(fid, null, true);
      if (r?.pronto) Object.assign(falas[fid], { estado: "pronto", palavras: r.palavras, idioma: r.idioma, modelo: r.modelo });
    }
    desenharFalas();
  }
  async function ouvirFalas() {
    const fid = fontesComFala().find((f) => falas[f]?.estado !== "pronto");
    if (!fid) return desenharFalas();
    falas[fid] = { estado: "ouvindo", valor: 0, texto: "Começando…" };
    desenharFalas();
    const r = await api?.edicao_falas?.(fid);
    if (r?.pronto) { Object.assign(falas[fid], { estado: "pronto", palavras: r.palavras, idioma: r.idioma }); return ouvirFalas(); }
    if (r?.problema) { falas[fid] = { estado: "nada" }; desenharFalas(); return avisar(r.problema.titulo, r.problema.mensagem, true, r.problema.dica); }
    if (r?.modelo) falas[fid].modelo = r.modelo;
  }
  function receberFalas(e) {
    const f = falas[e.fonte] || (falas[e.fonte] = {});
    if (e.etapa === "progresso") {
      Object.assign(f, { estado: "ouvindo", valor: e.valor, texto: e.texto });
      const barra = document.querySelector("#av-falas .av-falas-barra i"), txt = document.querySelector("#av-falas .av-falas-progresso span");
      if (barra && txt) { barra.style.width = `${Math.round(e.valor * 100)}%`; txt.textContent = e.texto; return; }
      if (abaAtual === "falas") desenharFalas();
      return;
    }
    if (e.ok) { Object.assign(f, { estado: "pronto", palavras: e.palavras, idioma: e.idioma, modelo: e.modelo }); ouvirFalas(); }
    else {
      f.estado = "nada";
      if (e.problema) avisar(e.problema.titulo, e.problema.mensagem, true, e.problema.dica);
      else status("Parei de ouvir as falas.");
      desenharFalas();
    }
  }

  // o "documento": as palavras na ordem do vídeo final, com as cortadas no lugar de onde saíram
  function montarDocFalas() {
    const ps = posicoes(), doc = [];
    const porFonte = {};
    ev.v1.forEach((c) => temFalas(c) && (porFonte[c.fonte] ||= []).push(c));
    const meio = (w) => (w[0] + w[1]) / 2;
    const coberta = (f, w) => porFonte[f].some((c) => meio(w) >= c.ini && meio(w) < c.fim);
    // cada palavra de fora fica "presa" a um clipe: depois do que termina logo antes dela, ou antes do primeiro
    const ancoras = new Map();                       // clipe id → { antes: [i...], depois: [i...] }
    Object.entries(porFonte).forEach(([f, clipes]) => {
      const P = falas[f]?.palavras;
      if (!P) return;
      P.forEach((w, i) => {
        if (coberta(f, w)) return;
        const m = meio(w);
        let anc = null;
        clipes.forEach((c) => { if (c.fim <= m + 1e-6 && (!anc || c.fim > anc.fim)) anc = c; });
        let lado = "depois";
        if (!anc) { anc = clipes.reduce((x, c) => (c.ini < x.ini ? c : x)); lado = "antes"; }
        const a = ancoras.get(anc.id) || { antes: [], depois: [] };
        a[lado].push(i); ancoras.set(anc.id, a);
      });
    });
    const cortada = (f, i, c, lado) => ({ tipo: "palavra", f, i, w: falas[f].palavras[i], cortada: true, ancora: c, lado });
    ps.forEach((p) => {
      const c = p.c;
      if (!temFalas(c)) { doc.push({ tipo: "marca", texto: ehFoto(c) ? "foto" : c.congelado ? "quadro parado" : "sem som", p }); return; }
      const P = falas[c.fonte]?.palavras;
      if (!P) { doc.push({ tipo: "marca", texto: "ainda sem texto", p }); return; }
      const anc = ancoras.get(c.id) || { antes: [], depois: [] };
      anc.antes.forEach((i) => doc.push(cortada(c.fonte, i, c, "antes")));
      doc.push({ tipo: "clipe", p });
      let ant = null;
      P.forEach((w, i) => {
        const m = meio(w);
        if (m < c.ini || m >= c.fim) return;
        if (ant && w[0] - ant[1] >= PAUSA_MIN) doc.push({ tipo: "pausa", f: c.fonte, a: ant[1], b: w[0], c, p });
        doc.push({ tipo: "palavra", f: c.fonte, i, w, c, p, t: p.a + Math.max(0, saidaDaFonte(c, Math.max(c.ini, w[0]))) });
        ant = w;
      });
      anc.depois.forEach((i) => doc.push(cortada(c.fonte, i, c, "depois")));
    });
    return doc;
  }

  function desenharFalas() {
    const caixa = $("av-falas");
    if (!caixa || abaAtual !== "falas") return;
    const fids = fontesComFala();
    if (!ev.v1.length || !fids.length) {
      caixa.innerHTML = `<p class="av-nota-longa">Abra um vídeo com falas. Aqui aparece tudo o que é dito, palavra por palavra:
        apague palavras para cortar aquele pedaço do vídeo.</p>`;
      return;
    }
    const ouvindo = fids.find((f) => falas[f]?.estado === "ouvindo");
    const faltam = fids.filter((f) => falas[f]?.estado !== "pronto");
    let topo = "";
    if (ouvindo) {
      const f = falas[ouvindo];
      topo = `<div class="av-falas-progresso"><span>${f.texto || "Ouvindo as falas…"}</span>
        <div class="av-falas-barra"><i style="width:${Math.round((f.valor || 0) * 100)}%"></i></div>
        <button type="button" class="link" id="av-falas-cancelar">cancelar</button></div>`;
    } else if (faltam.length) {
      topo = `<div class="av-falas-convite">
        <p><b>Edite o vídeo pelo texto.</b> O GG-TIC escuta o vídeo e escreve tudo o que é dito. Depois é só
        apagar palavras, frases ou pausas para cortar aqueles pedaços — como num editor de texto.</p>
        <button type="button" class="botao-pequeno dourado" id="av-falas-ouvir">Ouvir as falas${faltam.length > 1 ? ` (${faltam.length} vídeos)` : ""}</button>
        <small>Usa o modelo de transcrição das Legendas, no seu computador. Fica guardado: na próxima vez abre na hora.</small></div>`;
    }
    const opcoes = (lista, v) => lista.map((x) => `<option value="${x}"${Math.abs(x - v) < 1e-6 ? " selected" : ""}>${String(x).replace(".", ",")} s</option>`).join("");
    const temTexto = fids.some((f) => falas[f]?.estado === "pronto");
    topo = `<details class="av-limpeza" id="av-limpeza" ${temTexto && !limpeza.aberta ? "" : "open"}>
        <summary class="rotulo">Limpeza rápida · pausas e vícios</summary>
        <div class="av-limpeza-linha">Cortar pausas maiores que
          <select id="av-limpa-min" title="Silêncios a partir deste tamanho são cortados">${opcoes([0.4, 0.5, 0.6, 0.8, 1, 1.5, 2], limpeza.min)}</select>
          e deixar <select id="av-limpa-respiro" title="Quanto de silêncio sobra no lugar de cada pausa (metade antes, metade depois)">${opcoes([0, 0.1, 0.2, 0.3, 0.5], limpeza.respiro)}</select> de respiro</div>
        <label class="av-limpeza-linha${temTexto ? "" : " av-sem-texto"}" title="${temTexto ? "Corta também os é, hã, hum…" : "Precisa das falas transcritas (Ouvir as falas)"}"><input type="checkbox" id="av-limpa-vicios" ${temTexto ? "checked" : "disabled"}> e também os “é”, “hã”, “hum”
          <span class="av-limpa-tipo"><input type="checkbox" id="av-limpa-tipo" ${limpeza.tipo ? "checked" : ""} ${temTexto ? "" : "disabled"}> e “tipo”</span></label>
        <button type="button" class="botao-pequeno dourado" id="av-limpa-tudo">✂ Cortar todas as pausas</button>
        <small>${temTexto ? "Usa o tempo exato das palavras." : "Funciona já, sem transcrever: procura os silêncios no som."} Ctrl+Z desfaz tudo de uma vez.</small>
      </details>${topo}`;
    docFalas = temTexto ? montarDocFalas() : [];
    if (!docFalas.length) { caixa.innerHTML = topo; ligarFalas(); return; }
    const cortadas = docFalas.filter((d) => d.cortada).length;
    let html = "", anterior = null, primeiro = true;
    docFalas.forEach((d, k) => {
      if (d.tipo === "clipe") {
        if (!primeiro) html += `<i class="av-falas-tesoura" title="Aqui o vídeo pula (corte entre clipes)">✂</i>`;
        primeiro = false; return;
      }
      if (d.tipo === "marca") { html += `<span class="av-falas-marca">[${d.texto}]</span> `; primeiro = false; return; }
      if (d.tipo === "pausa") {
        html += `<span class="av-falas-pausa" data-k="${k}" title="Silêncio de ${(d.b - d.a).toFixed(1).replace(".", ",")} s — escolha e aperte Delete para encurtar">⏸ ${(d.b - d.a).toFixed(1).replace(".", ",")} s</span> `;
        return;
      }
      const w = d.w;
      // parágrafo novo: depois de um silêncio grande, ou de um ponto final seguido de pausa
      if (anterior && anterior.f === d.f && (w[0] - anterior.w[1] > 1.6 || (/[.?!…]$/.test(anterior.w[2]) && w[0] - anterior.w[1] > 0.7))) html += `<br class="av-falas-par">`;
      const hesita = !d.cortada && ehVicio(w[2]);
      html += `<span class="av-fala${d.cortada ? " cortada" : ""}${hesita ? " hesita" : ""}" data-k="${k}">${w[2].replace(/[<>&]/g, "")}</span> `;
      anterior = d;
    });
    caixa.innerHTML = `${topo}
      <div class="av-falas-ferr">
        <button type="button" class="botao-pequeno" id="av-falas-cortar" disabled title="Corta do vídeo as palavras escolhidas (Delete)">✂ Cortar</button>
        <button type="button" class="botao-pequeno" id="av-falas-restaurar" disabled title="Devolve ao vídeo as palavras riscadas escolhidas (Enter)">↺ Restaurar</button>
        <button type="button" class="botao-pequeno" id="av-falas-shorts" title="Acha de 3 a 5 trechos bons de 30 a 60 s e exporta todos em 9:16">▮ Shorts</button>
        <button type="button" class="botao-pequeno" id="av-falas-capitulos" title="Lista de capítulos (00:00 Título…) pronta para a descrição do YouTube">☰ Capítulos</button>
      </div>
      <p class="av-falas-ajuda">Clique numa palavra para ir até ela · arraste para escolher várias · <b>Delete</b> corta · riscadas já foram cortadas${cortadas ? ` (${cortadas})` : ""}</p>
      <div class="av-falas-texto" id="av-falas-texto" tabindex="0">${html}</div>`;
    ligarFalas();
    if (selFalas) pintarSelFalas();
    marcarFalaAtual(true);
  }

  /* ---------- capítulos do YouTube ----------
     Começa sempre em 00:00. Os marcadores viram capítulos (com o nome, se tiverem). Com as falas
     transcritas, o resto sai das maiores pausas (quando o assunto costuma mudar), com o começo da
     frase como título. O YouTube pede: pelo menos 3 capítulos, cada um com 10 s ou mais. */
  const tempoCapitulo = (t) => {
    const s = Math.floor(t), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`;
  };
  function tituloDaFrase(t) {
    const ws = docFalas.filter((d) => d.tipo === "palavra" && !d.cortada && d.t >= t - 0.05).slice(0, 7).map((d) => d.w[2]);
    if (!ws.length) return "";
    let txt = ws.join(" ").replace(/[.?!…].*$/, "").replace(/[,;:]+$/, "").trim();
    txt = txt.split(" ").filter((w, i) => i === 0 || !ehVicio(w)).join(" ");
    if (ws.length === 7 && !/[.?!]/.test(ws.join(" "))) txt += "…";
    return txt.charAt(0).toUpperCase() + txt.slice(1);
  }
  function capitulos() {
    const T = total(), minimo = T >= 600 ? 30 : 10;
    const pontos = [{ t: 0, nome: "" }];
    [...ev.marcadores].sort((a, b) => a.t - b.t).forEach((m) => { if (m.t >= minimo && T - m.t >= 10) pontos.push({ t: m.t, nome: m.nome || "", marcador: true }); });
    if (docFalas.length) {
      const vivas = docFalas.filter((d) => d.tipo === "palavra" && !d.cortada);
      const lacunas = [];
      for (let i = 1; i < vivas.length; i++) {
        const fimAnt = vivas[i - 1].t + (vivas[i - 1].w[1] - vivas[i - 1].w[0]) / vel(vivas[i - 1].c);
        const g = vivas[i].t - fimAnt;
        if (g > 0.35) lacunas.push({ t: vivas[i].t, g: g + (/[.?!…]$/.test(vivas[i - 1].w[2]) ? 0.6 : 0) });
      }
      const alvo = Math.max(3, Math.min(15, Math.round(T / 120)));
      const espaco = Math.max(minimo, T / (alvo * 1.6));
      lacunas.sort((a, b) => b.g - a.g).forEach((l) => {
        if (pontos.length >= alvo + ev.marcadores.length) return;
        if (l.t < espaco * 0.6 || T - l.t < minimo) return;
        if (pontos.some((p) => Math.abs(p.t - l.t) < espaco)) return;
        pontos.push({ t: l.t, nome: "" });
      });
    }
    pontos.sort((a, b) => a.t - b.t);
    let n = 0;
    return pontos.map((p) => ({ ...p, nome: p.nome || (p.t === 0 ? (tituloDaFrase(0) || "Introdução") : tituloDaFrase(p.t) || `Parte ${++n + 1}`) }));
  }
  function abrirCapitulos() {
    const lista = capitulos();
    if (lista.length && lista[0].t === 0 && !docFalas.length) lista[0].nome = "Introdução";
    $("cap-texto").value = lista.map((c) => `${tempoCapitulo(c.t)} ${c.nome}`).join("\n");
    const avisos = [];
    if (lista.length < 3) avisos.push("O YouTube só mostra capítulos a partir de 3. Ponha marcadores (tecla M) onde cada parte começa.");
    if (!docFalas.length) avisos.push("Com as falas transcritas (Ouvir as falas), os títulos saem do que é dito.");
    $("cap-aviso").textContent = avisos.join(" ");
    $("cap-sub").textContent = `${plural(lista.length, "capítulo", "capítulos")} para um vídeo de ${relogio(total(), false)}. Cole na descrição; dá para mudar os títulos aqui antes de copiar.`;
    $("janela-capitulos").hidden = false;
    $("cap-texto").focus();
  }
  $("cap-fechar").addEventListener("click", () => ($("janela-capitulos").hidden = true));
  $("janela-capitulos").addEventListener("pointerdown", (e) => { if (e.target === $("janela-capitulos")) $("janela-capitulos").hidden = true; });
  $("janela-capitulos").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); $("janela-capitulos").hidden = true; } });
  $("cap-copiar").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("cap-texto").value); }
    catch { $("cap-texto").select(); document.execCommand("copy"); }
    $("cap-copiar").textContent = "Copiado ✓"; setTimeout(() => ($("cap-copiar").textContent = "Copiar"), 1600);
  });

  /* ---------- vários Shorts de um vídeo longo ----------
     Junta as falas em frases, monta janelas de 30 a 60 s que começam e terminam em frase inteira e dá
     nota: fala corrida (sem buraco), começo forte (pergunta, exclamação), picos de energia do som e
     duração perto de 45 s. Escolhe as melhores sem sobrepor. Você aprova e ele exporta todas. */
  const SHORT = { min: 30, max: 60, ideal: 45 };
  let shorts = [], paraEm = null;
  function frasesFalas() {
    const vivas = docFalas.filter((d) => d.tipo === "palavra" && !d.cortada);
    const frases = [];
    let atual = null;
    vivas.forEach((d, i) => {
      const fim = d.t + (d.w[1] - d.w[0]) / vel(d.c);
      const ant = vivas[i - 1];
      const fimAnt = ant ? ant.t + (ant.w[1] - ant.w[0]) / vel(ant.c) : 0;
      if (!atual || (ant && (/[.?!…]$/.test(ant.w[2]) || d.t - fimAnt > 0.8))) { atual = { a: d.t, b: fim, ws: [] }; frases.push(atual); }
      atual.ws.push(d); atual.b = fim;
    });
    return frases.map((f) => ({ ...f, texto: f.ws.map((d) => d.w[2]).join(" ") }));
  }
  async function sugerirShorts() {
    const frases = frasesFalas(), T = total();
    // picos de energia do som (tempo do arquivo → linha do tempo)
    const picos = [];
    try {
      const m = (await api?.edicao_momentos?.(fontesComFala(), limpeza.min)) || {};
      posicoes().forEach((p) => (m[p.c.fonte]?.picos || []).forEach((k) => {
        if (k.t >= p.c.ini && k.t < p.c.fim) picos.push(p.a + saidaDaFonte(p.c, k.t));
      }));
    } catch { /* sem picos: segue só com as falas */ }
    const cands = [];
    for (let s = 0; s < frases.length; s++) {
      for (let e = s; e < frases.length; e++) {
        const a = Math.max(0, frases[s].a - 0.15), b = Math.min(T, frases[e].b + 0.25), d = b - a;
        if (d > SHORT.max) break;
        if (d < SHORT.min) continue;
        const ws = frases.slice(s, e + 1).flatMap((f) => f.ws);
        let buracos = 0;
        for (let i = 1; i < ws.length; i++) { const g = ws[i].t - (ws[i - 1].t + (ws[i - 1].w[1] - ws[i - 1].w[0]) / vel(ws[i - 1].c)); if (g > 0.6) buracos += g; }
        const ritmo = ws.length / d;
        const primeira = frases[s].texto, ultima = frases[e].texto;
        const motivos = [];
        let nota = 1 - Math.min(1, Math.abs(ritmo - 2.6) / 2.6);
        nota -= Math.min(0.6, buracos / d * 2);
        if (/\?$/.test(primeira)) { nota += 0.35; motivos.push("começa com pergunta"); }
        else if (/!$/.test(primeira)) { nota += 0.2; motivos.push("começo forte"); }
        if (ehVicio(frases[s].ws[0].w[2])) nota -= 0.25;
        const nPicos = picos.filter((t) => t >= a && t <= b).length;
        if (nPicos) { nota += Math.min(0.45, nPicos * 0.15); motivos.push(`${plural(nPicos, "pico", "picos")} de energia`); }
        if (/[.?!]$/.test(ultima)) nota += 0.15; else nota -= 0.2;
        nota -= Math.abs(d - SHORT.ideal) / 90;
        if (buracos / d < 0.05) motivos.push("fala corrida");
        cands.push({ a, b, d, nota, motivos, texto: primeira, s, e });
      }
    }
    const quantos = Math.max(3, Math.min(5, Math.round(T / 150)));
    const escolhidos = [];
    cands.sort((x, y) => y.nota - x.nota).forEach((c) => {
      if (escolhidos.length >= quantos) return;
      if (escolhidos.some((o) => c.a < o.b + 2 && c.b > o.a - 2)) return;
      escolhidos.push(c);
    });
    return escolhidos.sort((x, y) => x.a - y.a).map((c, i) => ({ ...c, n: i + 1, marcado: true }));
  }
  async function abrirShorts() {
    if (total() < SHORT.min + 15) return avisar("Vídeo curto demais para Shorts", `Este vídeo tem ${relogio(total(), false)}. Para tirar vários Shorts de 30 a 60 s, ele precisa ter pelo menos 1 minuto (o ideal é 3 ou mais).`, false);
    status("Procurando os melhores trechos…");
    shorts = await sugerirShorts();
    if (!shorts.length) return avisar("Não achei trechos bons", "Não encontrei trechos de 30 a 60 s com começo e fim de frase. Tente com um vídeo mais falado ou mais longo.", false);
    desenharShorts();
    $("janela-shorts").hidden = false;
  }
  function desenharShorts() {
    const ul = $("sh-lista");
    ul.innerHTML = "";
    shorts.forEach((s) => {
      const li = document.createElement("li");
      li.className = "sh-item" + (s.marcado ? " marcado" : "");
      li.innerHTML = `<label class="sh-marca"><input type="checkbox" ${s.marcado ? "checked" : ""}></label>
        <div class="sh-info"><b>Short ${s.n} · ${relogio(s.a, false)} – ${relogio(s.b, false)} <em>${Math.round(s.d)} s</em></b>
          <q></q><span class="sh-motivos">${s.motivos.map((m) => `<i>${m}</i>`).join("")}</span></div>
        <button type="button" class="botao-pequeno" title="Tocar este trecho no palco">▶ ver</button>`;
      li.querySelector("q").textContent = s.texto.length > 140 ? `${s.texto.slice(0, 140)}…` : s.texto;
      li.querySelector("input").addEventListener("change", (e) => { s.marcado = e.target.checked; li.classList.toggle("marcado", s.marcado); contarShorts(); });
      li.querySelector("button").addEventListener("click", () => { irPara(s.a); paraEm = s.b; if (!ev.tocando) alternarTocar(); });
      ul.appendChild(li);
    });
    $("sh-sub").textContent = `Achei ${plural(shorts.length, "trecho bom", "trechos bons")} de 30 a 60 s, começando e terminando em frase inteira. Desmarque o que não quiser.`;
    contarShorts();
  }
  function contarShorts() {
    const n = shorts.filter((s) => s.marcado).length;
    $("sh-exportar").textContent = n ? `Exportar ${plural(n, "Short", "Shorts")}` : "Exportar";
    $("sh-exportar").disabled = !n;
  }
  // o projeto de um Short: só o pedaço [A, B] da linha do tempo, em 9:16
  function projetoDoShort(s, comLegenda, comRitmo, comVolume) {
    const base = projeto(), A = s.a, B = s.b, ps = posicoes();
    const v1 = [];
    ps.forEach((p, i) => {
      if (p.b <= A || p.a >= B) return;
      const c = base.v1[i];
      // tempo exato da fonte (com curva de velocidade também) nas duas pontas do pedaço
      const u0 = Math.max(0, A - p.a), u1 = Math.min(B, p.b) - p.a;
      const ini = tempoFonte(p.c, 0, u0), fim = tempoFonte(p.c, 0, u1);
      if (fim - ini < 0.05) return;
      const z = comRitmo ? RITMOS_VIDEO.curto.zoom(v1.length) : c.zoom;
      // keyframes do pedaço: começam onde o Short começa (antes começavam do ponto 0 do clipe)
      const pedaco = { ...c, kf: (c.kf || []).map((q) => ({ ...q })) };
      if (pedaco.kf.length) recortarKf(pedaco, u0, u1 - u0, camposKf(pedaco));
      let anim = c.anim ? { ...c.anim } : null;              // entrada só se o Short pega o começo; saída, o fim
      if (anim && u0 > 0.01) delete anim.entrada;
      if (anim && p.b - p.a - u1 > 0.01) delete anim.saida;
      if (anim && !anim.entrada && !anim.saida) anim = null;
      v1.push({ ...pedaco, ini, fim, anim, transicao: v1.length ? c.transicao : null, zoom: z ? { x: 0.5, y: 0.5, suave: true, ...(c.zoom || {}), ...z } : null });
    });
    const recorta = (lista, comIni) => lista.filter((o) => o.inicio < B && o.inicio + (o.dur ?? (o.fim - o.ini) / (o.vel || 1)) > A).map((o) => {
      const d = o.dur ?? (o.fim - o.ini) / (o.vel || 1);
      const corteIni = Math.max(0, A - o.inicio), novo = { ...o, inicio: Math.max(0, o.inicio - A) };
      const durNova = Math.min(o.inicio + d, B) - Math.max(o.inicio, A);
      if (comIni) { novo.ini = o.ini + corteIni * (o.vel || 1); novo.fim = novo.ini + durNova * (o.vel || 1); }
      if ("dur" in o) novo.dur = durNova;
      return novo;
    });
    const tx = recorta(base.tx, false);
    if (comLegenda) {
      // poucas palavras por vez, grandes, no meio de baixo (o jeito dos Shorts)
      const ws = docFalas.filter((d) => d.tipo === "palavra" && !d.cortada && d.t >= A && d.t < B);
      let grupo = [];
      const fechar = (fimT) => {
        if (!grupo.length) return;
        const ini = grupo[0].t - A, fim = Math.max(ini + 0.3, Math.min(fimT, B) - A);
        tx.push({ texto: grupo.map((d) => d.w[2]).join(" ").replace(/[,;]$/, ""), inicio: r3(ini), dur: r3(fim - ini), fonte: "classico",
                  tamanho: 0.068, x: 0.5, y: 0.74, alinhamento: "centro", cor: "#FFFFFF", contorno: { cor: "#000000", largura: 0.09 },
                  sombra: { cor: "#000000", dist: 0.03, opac: 0.6 }, caixa: { ligada: false, cor: "#14110F", opac: 0.75 },
                  entrada: { tipo: "zoom", dur: 0.12 }, saida: { tipo: "nenhuma", dur: 0 } });
        grupo = [];
      };
      ws.forEach((d, i) => {
        const prox = ws[i + 1], fimD = d.t + (d.w[1] - d.w[0]) / vel(d.c);
        grupo.push(d);
        const letras = grupo.map((x) => x.w[2]).join(" ").length;
        if (!prox || grupo.length >= 3 || letras > 18 || /[.?!…,]$/.test(d.w[2]) || prox.t - fimD > 0.5) fechar(prox ? Math.min(prox.t, fimD + 0.4) : fimD + 0.3);
      });
    }
    return { ...base, v1, tx, a2: recorta(base.a2, true), v2: recorta(base.v2, true), fx: recorta(base.fx, false),
             formato: "9:16", preenchimento: "cortar",
             exportar: { ...base.exportar, fps: base.exportar.fps || 30, volume: comVolume ? -14 : (base.exportar.volume || 0) } };
  }
  async function exportarShorts() {
    const lista = shorts.filter((s) => s.marcado);
    if (!lista.length) return;
    $("janela-shorts").hidden = true;
    pausar();
    let ok = 0;
    for (const s of lista) {
      const p = projetoDoShort(s, $("sh-legenda").checked, $("sh-ritmo").checked, $("sh-volume").checked);
      if (await api.edicao_exportar(p, ev.destino, ` - short ${s.n}`)) ok++;
    }
    status(ok ? `${plural(ok, "Short entrou", "Shorts entraram")} na fila de exportação. Pode continuar editando.` : "Não consegui começar a exportação.", !ok);
  }
  $("sh-fechar").addEventListener("click", () => ($("janela-shorts").hidden = true));
  $("sh-exportar").addEventListener("click", exportarShorts);
  $("janela-shorts").addEventListener("pointerdown", (e) => { if (e.target === $("janela-shorts")) $("janela-shorts").hidden = true; });
  $("janela-shorts").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); $("janela-shorts").hidden = true; } });

  function ligarFalas() {
    $("av-falas-shorts")?.addEventListener("click", abrirShorts);
    $("av-falas-capitulos")?.addEventListener("click", abrirCapitulos);
    $("av-limpa-tudo")?.addEventListener("click", limparTudo);
    $("av-limpeza")?.addEventListener("toggle", (e) => { limpeza.aberta = e.target.open; guardarLimpeza(); });
    $("av-limpa-min")?.addEventListener("change", (e) => { limpeza.min = +e.target.value; PAUSA_MIN = limpeza.min; guardarLimpeza(); desenharFalas(); });
    $("av-limpa-respiro")?.addEventListener("change", (e) => { limpeza.respiro = +e.target.value; FOLGA_PAUSA = limpeza.respiro / 2; guardarLimpeza(); desenharFalas(); });
    $("av-limpa-tipo")?.addEventListener("change", (e) => { limpeza.tipo = e.target.checked; guardarLimpeza(); desenharFalas(); });
    $("av-falas-ouvir")?.addEventListener("click", ouvirFalas);
    $("av-falas-cancelar")?.addEventListener("click", () => api?.edicao_falas_cancelar?.());
    $("av-falas-cortar")?.addEventListener("click", cortarSelFalas);
    $("av-falas-restaurar")?.addEventListener("click", restaurarSelFalas);
    $("av-falas-hesita")?.addEventListener("click", () => {
      const ks = docFalas.map((d, k) => (d.tipo === "palavra" && !d.cortada && ehVicio(d.w[2]) ? k : -1)).filter((k) => k >= 0);
      cortarFalas(ks.map((k) => [k, k]), `${plural(ks.length, "hesitação cortada", "hesitações cortadas")}`);
    });
    $("av-falas-pausas")?.addEventListener("click", () => {
      const ks = docFalas.map((d, k) => (d.tipo === "pausa" ? k : -1)).filter((k) => k >= 0);
      cortarFalas(ks.map((k) => [k, k]), `${plural(ks.length, "pausa encurtada", "pausas encurtadas")}`);
    });
    const texto = $("av-falas-texto");
    if (!texto) return;
    let arrastando = false, moveu = false;
    texto.addEventListener("pointerdown", (e) => {
      const el = e.target.closest("[data-k]");
      if (!el || e.button !== 0) return;
      e.preventDefault(); texto.focus();
      const k = +el.dataset.k;
      if (e.shiftKey && ancoraSel != null) selFalas = [Math.min(ancoraSel, k), Math.max(ancoraSel, k)];
      else { ancoraSel = k; selFalas = [k, k]; }
      arrastando = true; moveu = false;
      pintarSelFalas();
    });
    texto.addEventListener("pointerover", (e) => {
      if (!arrastando) return;
      const el = e.target.closest("[data-k]");
      if (!el) return;
      const k = +el.dataset.k;
      if (k !== ancoraSel) moveu = true;
      selFalas = [Math.min(ancoraSel, k), Math.max(ancoraSel, k)];
      pintarSelFalas();
    });
    const fim = () => {
      if (!arrastando) return;
      arrastando = false;
      const d = selFalas && docFalas[selFalas[0]];
      // clique simples numa palavra que está no vídeo: a agulha vai até ela
      if (!moveu && d && d.t != null) { irPara(d.t); desenharPalco(); }
    };
    window.addEventListener("pointerup", fim);
    texto.addEventListener("keydown", (e) => {
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); e.stopPropagation(); cortarSelFalas(); }
      else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); restaurarSelFalas(); }
      else if (e.key === "Escape") { e.stopPropagation(); selFalas = null; pintarSelFalas(); }
    });
  }
  function pintarSelFalas() {
    const texto = $("av-falas-texto");
    if (!texto) return;
    texto.querySelectorAll(".escolhida").forEach((el) => el.classList.remove("escolhida"));
    let vivas = 0, riscadas = 0;
    if (selFalas) for (let k = selFalas[0]; k <= selFalas[1]; k++) {
      const d = docFalas[k];
      if (!d || (d.tipo !== "palavra" && d.tipo !== "pausa")) continue;
      texto.querySelector(`[data-k="${k}"]`)?.classList.add("escolhida");
      d.cortada ? riscadas++ : vivas++;
    }
    if ($("av-falas-cortar")) $("av-falas-cortar").disabled = !vivas;
    if ($("av-falas-restaurar")) $("av-falas-restaurar").disabled = !riscadas;
  }
  // durante a reprodução, a palavra que está sendo dita fica acesa (e o texto acompanha)
  let falaAcesa = -1;
  function marcarFalaAtual(forcar) {
    const texto = $("av-falas-texto");
    if (!texto) return;
    let achou = -1;
    for (let k = 0; k < docFalas.length; k++) {
      const d = docFalas[k];
      if (d.tipo !== "palavra" || d.cortada) continue;
      if (d.t <= ev.T + 0.02) achou = k; else break;
    }
    if (achou === falaAcesa && !forcar) return;
    texto.querySelector(".atual")?.classList.remove("atual");
    falaAcesa = achou;
    const el = achou >= 0 && texto.querySelector(`[data-k="${achou}"]`);
    if (!el) return;
    el.classList.add("atual");
    if (ev.tocando) {
      const r = el.getBoundingClientRect(), q = texto.getBoundingClientRect();
      if (r.top < q.top + 20 || r.bottom > q.bottom - 20) el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }

  function cortarSelFalas() {
    if (!selFalas) return status("Escolha palavras no texto (clique e arraste) para cortar.");
    cortarFalas([selFalas], null);
  }
  // cada intervalo [k0, k1] do documento vira um ou mais cortes (um por clipe tocado)
  function cortarFalas(intervalos, recado) {
    const cortes = [];
    intervalos.forEach(([k0, k1]) => {
      const grupos = new Map();
      for (let k = k0; k <= k1; k++) {
        const d = docFalas[k];
        if (!d || d.cortada || (d.tipo !== "palavra" && d.tipo !== "pausa")) continue;
        const g = grupos.get(d.c.id) || { c: d.c, p: d.p, itens: [] };
        g.itens.push(k); grupos.set(d.c.id, g);
      }
      grupos.forEach((g) => {
        const k0g = g.itens[0], k1g = g.itens[g.itens.length - 1], d0 = docFalas[k0g], d1 = docFalas[k1g], c = g.c;
        const vizinha = (k, passo) => { for (let j = k + passo; j >= 0 && j < docFalas.length; j += passo) {
          const d = docFalas[j]; if (d.tipo === "clipe" || d.cortada || d.c !== c) return null; if (d.tipo === "palavra") return d; } return null; };
        let a, b;
        if (d0.tipo === "pausa") a = d0.a + FOLGA_PAUSA;
        else { const v = vizinha(k0g, -1); a = v ? Math.max((v.w[1] + d0.w[0]) / 2, v.w[1]) : c.ini; }
        if (d1.tipo === "pausa") b = d1.b - FOLGA_PAUSA;
        else { const v = vizinha(k1g, 1); b = v ? Math.min((d1.w[1] + v.w[0]) / 2, v.w[0]) : c.fim; }
        a = limitar(a, c.ini, c.fim); b = limitar(b, c.ini, c.fim);
        if (b - a > 0.02) cortes.push({ c, a, b, t: g.p.a + saidaDaFonte(c, a) });
      });
    });
    aplicarCortes(cortes, recado);
  }
  // cortes = [{ c, a, b, t }] em tempo do arquivo (a..b dentro do clipe c, que começa em t na linha do tempo)
  function aplicarCortes(cortes, recado) {
    if (!cortes.length) return status("Nada para cortar aí (escolha palavras que ainda estão no vídeo).");
    guardar();
    let tirado = 0;
    cortes.sort((x, y) => y.t - x.t).forEach(({ c, a, b, t }) => {
      const sai = (b - a) / vel(c);
      tirado += sai;
      const i = ev.v1.indexOf(c);
      if (i < 0) return;
      if (a - c.ini < 0.05 && c.fim - b < 0.05) ev.v1.splice(i, 1);
      else if (a - c.ini < 0.05) { c.ini = b; c.transicao = i ? c.transicao : null; }
      else if (c.fim - b < 0.05) c.fim = a;
      else {
        const dir = { ...c, id: novoId(), transicao: null, ini: b, fade_in: 0, afade_in: 0 };
        c.fim = a; c.fade_out = 0; c.afade_out = 0;
        ev.v1.splice(i + 1, 0, dir);
      }
      empurrarSobreposicoes(t + sai - 0.001, -sai);
    });
    selFalas = null;
    depoisDeMudar();
    status(`${recado || "Cortado"} · ${relogio(tirado, true)} a menos no vídeo. Ctrl+Z desfaz.`);
  }

  // trechos em tempo do arquivo ([{ f, a, b }]) → cortes em todos os clipes do Vídeo 1 que mostram esse pedaço
  function cortarTrechosDaFonte(lista, recado) {
    const ps = posicoes(), cortes = [];
    lista.forEach(({ f, a, b }) => ps.forEach((p) => {
      const c = p.c;
      if (c.fonte !== f || !temFalas(c)) return;
      const x = Math.max(a, c.ini), y = Math.min(b, c.fim);
      if (y - x > 0.03) cortes.push({ c, a: x, b: y, t: p.a + (x - c.ini) / vel(c) });
    }));
    aplicarCortes(cortes, recado);
  }
  // um clique: corta TODAS as pausas (e, se pedir, os "é/hã/tipo"). Com as falas transcritas usa o tempo das
  // palavras; sem elas, usa a detecção de silêncio do som (não precisa transcrever)
  async function limparTudo() {
    const r = limpeza.respiro / 2, trechos = [];
    const fids = fontesComFala();
    const semTexto = fids.filter((f) => falas[f]?.estado !== "pronto");
    if (semTexto.length) {
      status("Procurando as pausas no som…");
      const m = (await api?.edicao_momentos?.(semTexto, limpeza.min)) || {};
      semTexto.forEach((f) => (m[f]?.pausas || []).forEach(([a, b]) => { if (b - a >= limpeza.min) trechos.push({ f, a: a + r, b: b - r }); }));
    }
    fids.filter((f) => falas[f]?.estado === "pronto").forEach((f) => {
      const P = falas[f].palavras;
      for (let i = 1; i < P.length; i++) if (P[i][0] - P[i - 1][1] >= limpeza.min) trechos.push({ f, a: P[i - 1][1] + r, b: P[i][0] - r });
      if ($("av-limpa-vicios")?.checked) P.forEach((w, i) => {
        if (!ehVicio(w[2])) return;
        const ant = P[i - 1], dep = P[i + 1];
        trechos.push({ f, a: ant ? Math.max((ant[1] + w[0]) / 2, ant[1]) : w[0] - 0.05, b: dep ? Math.min((w[1] + dep[0]) / 2, dep[0]) : w[1] + 0.05 });
      });
    });
    const n = trechos.length;
    if (!n) return status(`Nenhuma pausa maior que ${String(limpeza.min).replace(".", ",")} s encontrada.`);
    cortarTrechosDaFonte(trechos.filter((t) => t.b - t.a > 0.03), `${plural(n, "trecho limpo", "trechos limpos")} (pausas${$("av-limpa-vicios")?.checked ? " e vícios" : ""})`);
  }

  function restaurarSelFalas() {
    if (!selFalas) return;
    const itens = [];
    for (let k = selFalas[0]; k <= selFalas[1]; k++) if (docFalas[k]?.cortada) itens.push(k);
    if (!itens.length) return status("Escolha palavras riscadas para devolver ao vídeo.");
    // agrupa por (clipe-âncora, lado) e por sequência contínua
    const grupos = [];
    itens.forEach((k) => {
      const d = docFalas[k], g = grupos[grupos.length - 1];
      if (g && g.c === d.ancora && g.lado === d.lado && g.ks[g.ks.length - 1] === k - 1) g.ks.push(k);
      else grupos.push({ c: d.ancora, lado: d.lado, f: d.f, ks: [k] });
    });
    guardar();
    let devolvido = 0;
    grupos.reverse().forEach((g) => {
      const P = falas[g.f].palavras, c = g.c, i = ev.v1.indexOf(c);
      if (i < 0) return;
      const doGrupo = docFalas.filter((d) => d.cortada && d.ancora === c && d.lado === g.lado);   // todas as riscadas desse lugar
      const pri = docFalas[g.ks[0]].i, ult = docFalas[g.ks[g.ks.length - 1]].i;
      const antesI = P[pri - 1], depoisI = P[ult + 1];
      let a = antesI ? Math.max((antesI[1] + P[pri][0]) / 2, P[pri][0] - 0.25) : Math.max(0, P[pri][0] - 0.2);
      let b = depoisI ? Math.min((P[ult][1] + depoisI[0]) / 2, P[ult][1] + 0.25) : P[ult][1] + 0.2;
      const encostaNoClipe = g.lado === "depois" ? doGrupo[0] === docFalas[g.ks[0]] : doGrupo[doGrupo.length - 1] === docFalas[g.ks[g.ks.length - 1]];
      const pos = posicoes()[i];
      if (g.lado === "depois") {
        const prox = ev.v1[i + 1];
        const tudo = doGrupo[doGrupo.length - 1] === docFalas[g.ks[g.ks.length - 1]];
        if (encostaNoClipe && tudo && prox && prox.fonte === c.fonte && !prox.transicao && prox.ini >= c.fim - 0.01 && vel(prox) === vel(c) && Math.abs(prox.ini - b) < 2) {
          // devolveu o buraco inteiro entre dois pedaços do mesmo vídeo: eles voltam a ser um clipe só
          devolvido += (prox.ini - c.fim) / vel(c);
          empurrarSobreposicoes(pos.b - 0.001, (prox.ini - c.fim) / vel(c));
          c.fim = prox.fim; c.fade_out = prox.fade_out || 0; c.afade_out = prox.afade_out || 0;
          ev.v1.splice(i + 1, 1);
        } else if (encostaNoClipe) {
          b = prox && prox.fonte === c.fonte && prox.ini > c.fim ? Math.min(b, prox.ini) : b;
          devolvido += (b - c.fim) / vel(c); empurrarSobreposicoes(pos.b - 0.001, (b - c.fim) / vel(c)); c.fim = b;
        } else {
          const novo = { ...c, id: novoId(), ini: a, fim: b, transicao: null, fade_in: 0, fade_out: 0, afade_in: 0, afade_out: 0 };
          devolvido += (b - a) / vel(c); empurrarSobreposicoes(pos.b - 0.001, (b - a) / vel(c));
          ev.v1.splice(i + 1, 0, novo);
        }
      } else {
        if (encostaNoClipe) { a = Math.max(0, a); devolvido += (c.ini - a) / vel(c); empurrarSobreposicoes(pos.a - 0.001, (c.ini - a) / vel(c)); c.ini = a; }
        else {
          const novo = { ...c, id: novoId(), ini: a, fim: b, transicao: null, fade_in: 0, fade_out: 0, afade_in: 0, afade_out: 0 };
          devolvido += (b - a) / vel(c); empurrarSobreposicoes(pos.a - 0.001, (b - a) / vel(c));
          ev.v1.splice(i, 0, novo);
        }
      }
    });
    selFalas = null;
    depoisDeMudar();
    status(`Devolvido ao vídeo · ${relogio(devolvido, true)} a mais. Ctrl+Z desfaz.`);
  }

  /* ============================================= abas */
  let abaAtual = "formato";
  function abrirAba(nome) {
    abaAtual = nome;
    document.querySelectorAll(".av-aba").forEach((a) => a.classList.toggle("ativa", a.dataset.aba === nome));
    document.querySelectorAll(".av-painel").forEach((p) => (p.hidden = p.dataset.painel !== nome));
    if (nome === "cor") { desenharTons(); desenharCorAvancada(); }
    if (nome === "capa") desenharCapa();
    if (nome === "clipe") desenharInspetor();
    if (nome === "som") desenharSom();
    if (nome === "falas") abrirFalas();
  }
  document.querySelectorAll(".av-aba").forEach((aba) => aba.addEventListener("click", () => abrirAba(aba.dataset.aba)));

  /* ============================================= linha do tempo: desenho */
  const linha = $("av-linha"), trilha = $("av-trilha");
  const GUT = () => parseFloat(getComputedStyle(linha).getPropertyValue("--gut")) || 96;
  let pps = 50;                                     // pixels por segundo
  // Depois de aparar, a escala da linha não pula para o novo tamanho: ela desliza até lá.
  // Enquanto isso, ppsFixo segura os pixels por segundo de antes.
  let ppsFixo = null;
  // Aparando o COMEÇO de um clipe do Vídeo 1: enquanto o mouse arrasta, a borda esquerda anda
  // (o clipe encurta do começo, como se vê em qualquer editor) e os clipes seguintes ficam
  // parados. Ao soltar, tudo desliza para fechar o buraco. {idx, desloc} durante o arraste.
  let aparoVisual = null;
  const tx = (t) => t * pps;                        // tempo → x (dentro do conteúdo da faixa)
  function xTempo(clientX) {                        // posição do mouse → tempo
    const r = $("av-f-v1").getBoundingClientRect();
    return Math.max(0, (clientX - r.left) / pps);
  }

  function desenharLinha() {
    if (!ev.principal) return;
    const T = Math.max(total(), 1);
    const util = linha.clientWidth - GUT() - 24;
    pps = ppsFixo ?? (util / T) * ev.escala;
    trilha.style.width = `${GUT() + T * pps + 24}px`;

    // régua e marcadores
    const passos = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
    const passo = passos.find((p) => pps * p >= 70) || 900;
    let html = "";
    for (let t = 0; t <= T + 1e-6; t += passo) html += `<span style="left:${tx(t)}px">${relogio(t, passo < 1)}</span>`;
    $("av-regua").innerHTML = html;
    ev.marcadores.forEach((m) => {
      const el = document.createElement("div");
      el.className = `av-marco${m.auto ? ` auto-${m.auto}` : ""}`;
      el.style.left = `${tx(m.t)}px`;
      el.title = (m.auto === "pausa" ? "Pausa longa (bom lugar para cortar) · " : m.auto === "pico" ? "Pico de energia do som (bom para destaque) · " : "")
        + "Clique: ir · arraste: mover · duplo clique: dar nome ou apagar";
      // a pausa mostra a faixa inteira do silêncio
      const faixa = m.fim != null && m.fim > m.t ? `<s style="width:${Math.max(2, tx(m.fim) - tx(m.t))}px"></s>` : "";
      el.innerHTML = `${faixa}<i></i>${m.nome ? `<b>${escapar(m.nome)}</b>` : ""}`;
      el.addEventListener("pointerdown", (e) => arrastarMarcador(e, m));
      el.addEventListener("dblclick", (e) => { e.stopPropagation(); nomearMarcador(m); });
      $("av-regua").appendChild(el);
    });

    // Vídeo 1 + Áudio
    const f1 = $("av-f-v1"), fa = $("av-f-a1"), f2 = $("av-f-v2");
    f1.innerHTML = ""; fa.innerHTML = ""; f2.innerHTML = "";
    const ps = posicoes();
    ps.forEach(({ c, a }) => {
      f1.appendChild(blocoClipe(c, a, "v1"));
      fa.appendChild(blocoAudio(c, a));
    });
    // as junções entre clipes: uma transição (faixa dourada) ou um losango para criar uma
    ps.forEach((p) => {
      if (p.i === 0) return;
      const el = document.createElement("button");
      el.type = "button";
      if (p.c.transicao) {
        el.className = "av-trans";
        el.style.left = `${tx(p.a)}px`;
        el.style.width = `${Math.max(10, tx(p.c.transicao.dur))}px`;
        el.title = `${nomeTransicao(p.c.transicao.tipo)} · ${p.c.transicao.dur.toFixed(2).replace(".", ",")} s — clique para mudar`;
        el.innerHTML = `<span>${iconeTransicao(p.c.transicao.tipo)}</span>`;
      } else {
        el.className = "av-junta-t";
        el.style.left = `${tx(p.a)}px`;
        el.title = "Corte seco — clique para pôr uma transição";
        el.innerHTML = "<span>◇</span>";
      }
      el.addEventListener("pointerdown", (e) => e.stopPropagation());
      el.addEventListener("click", (e) => { e.stopPropagation(); abrirTransicao(p.i, el); });
      f1.appendChild(el);
    });
    // faixas soltas: clipes que se encavalam no tempo ganham uma "sub-linha" cada (nada fica escondido)
    const empilhar = (lista, cont, faixa, alturaLinha) => {
      const fins = [];
      [...lista].sort((a, b) => a.inicio - b.inicio).forEach((c) => {
        let linhaI = fins.findIndex((f) => f <= c.inicio + 0.001);
        if (linhaI < 0) { linhaI = fins.length; fins.push(0); }
        fins[linhaI] = c.inicio + dur(c);
        const el = blocoClipe(c, c.inicio, faixa);
        el.style.top = `${4 + linhaI * alturaLinha}px`;
        el.style.height = `${alturaLinha - 6}px`;
        el.style.bottom = "auto";
        cont.appendChild(el);
      });
      cont.parentElement.style.height = `${Math.max(1, fins.length) * alturaLinha + 6}px`;
    };
    empilhar([...ev.v2, ...ev.fx], f2, "v2", 40);
    const ft = $("av-f-tx");
    ft.innerHTML = "";
    empilhar(ev.tx, ft, "tx", 34);
    const fm = $("av-f-a2");
    fm.innerHTML = "";
    empilhar(ev.a2, fm, "a2", 36);
    agulha();
  }

  function fundoDoClipe(el, c) {
    const f = fonte(c);
    if (f.info.imagem) {
      el.classList.add("foto");
      el.style.backgroundImage = `url("${f.url}")`;
    } else if (c.congelado) {
      el.classList.add("congelado");
      if (f.tira) {                                  // o quadro parado, repetido
        el.style.backgroundImage = `url("${f.tira}")`;
        const largura = f.info.duracao * 60;
        el.style.backgroundSize = `${largura}px 100%`;
        el.style.backgroundPosition = `${-(c.ini / f.info.duracao) * largura}px 0`;
      }
    } else if (f.tira) {                             // a tira acompanha a velocidade
      el.style.backgroundImage = `url("${f.tira}")`;
      el.style.backgroundSize = `${f.info.duracao * pps / vel(c)}px 100%`;
      el.style.backgroundPosition = `${-c.ini * pps / vel(c)}px 0`;
    }
  }
  const selos = (c) => (c.congelado ? " · ❄" : "") + (c.reverso ? " · ⇆" : "") + (c.efeito_voz ? " · 🎚" : "") + (c.curva ? " · ∿ curva" : vel(c) !== 1 ? ` · ${String(vel(c)).replace(".", ",")}×` : "");
  function blocoClipe(c, inicio, faixa) {
    const el = document.createElement("div");
    el.className = "av-clipe" + (ev.sel.has(c.id) ? " escolhido" : "");
    el.dataset.id = c.id;
    el.style.left = `${tx(inicio)}px`;
    el.style.width = `${Math.max(3, dur(c) * pps - 2)}px`;
    if (ehTexto(c)) el.classList.add("texto");
    else if (ehFx(c)) el.classList.add("regiao");
    else if (faixa === "a2") {                        // música: a onda sonora no fundo
      el.classList.add("musica");
      const f = fonte(c);
      if (f.onda) {
        el.style.backgroundImage = `url("${f.onda}")`;
        el.style.backgroundSize = `${f.info.duracao * pps}px 100%`;
        el.style.backgroundPosition = `${-c.ini * pps}px 0`;
      }
    } else fundoDoClipe(el, c);
    el.innerHTML = `<span class="av-rot"><b></b> · ${relogio(dur(c))}${selos(c)}</span>
                    <i class="av-borda esq" title="Arraste para aparar o começo"></i>
                    <i class="av-borda dir" title="Arraste para aparar o fim"></i>`;
    const nome = ehTexto(c) ? `Ｔ ${c.texto.split("\n")[0] || "texto"}`
      : ehFx(c) ? (c.tipo === "pixel" ? "▦ pixelado" : "◌ desfoque") : (faixa === "a2" ? (c.narracao ? "🎙 " : "♪ ") : "") + nomeDoClipe(c);
    el.querySelector("b").textContent = nome;
    el.title = `${nome}\n${relogio(dur(c))}`;
    el.addEventListener("pointerdown", (e) => apertarClipe(e, c.id, faixa));
    el.addEventListener("dblclick", () => { irPara(faixa === "v1" ? posicoes().find((p) => p.c.id === c.id).a : c.inicio); abrirAba("clipe"); });
    el.querySelector(".esq").addEventListener("pointerdown", (e) => aparar(e, c.id, faixa, "esq"));
    el.querySelector(".dir").addEventListener("pointerdown", (e) => aparar(e, c.id, faixa, "dir"));
    if (!ehTexto(c) && !ehFx(c)) {
      alcasFade(el, c, faixa);
      if (faixa === "a2") linhaNivel(el, c, "vol");
      else linhaNivel(el, c, "opacidade");
    }
    // pontos de animação: losangos no clipe
    (c.kf?.length && !(c.kf.length === 1 && c.kf[0].fixo) ? c.kf : []).forEach((p) => {   // valor parado ("fixo"): sem losango
      const k = document.createElement("i");
      k.className = "av-kf";
      k.style.left = `${p.t * pps}px`;
      k.title = "Ponto de animação · clique para ir até ele · arraste para mudar o instante";
      k.addEventListener("pointerdown", (e) => arrastarPonto(e, c, faixa, p, k));
      el.append(k);
    });
    if (faixa === "v1" && (c.zoom || c.rot)) el.querySelector(".av-rot").append(c.zoom ? " · 🔍" : "", c.rot ? " · ⟳" : "");
    // batidas da música: pontinhos (os fortes maiores)
    const bat = faixa === "a2" && !c.narracao && ev.som.batidas !== false && fonte(c)?.batidas;
    if (bat && bat.tempos.length) {
      const fila = document.createElement("i");
      fila.className = "av-batidas";
      const passo = bat.tempos.length > 1 ? (bat.tempos[bat.tempos.length - 1] - bat.tempos[0]) / (bat.tempos.length - 1) : 1;
      const soFortes = passo * pps < 7;                 // muito juntas (linha do tempo afastada): só os fortes
      fila.innerHTML = bat.tempos.filter((s) => s >= c.ini && s <= c.fim)
        .map((s) => { const forte = bat.fortes.has(Math.round(s * 1000)); return soFortes && !forte ? "" : `<b class="${forte ? "forte" : ""}" style="left:${((s - c.ini) * pps).toFixed(1)}px"></b>`; }).join("");
      el.append(fila);
    }
    return el;
  }
  function arrastarPonto(e, c, faixa, ponto, el) {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    const inicio = faixa === "v1" ? posicoes().find((q) => q.c === c).a : c.inicio;
    const i = c.kf.indexOf(ponto), t0 = ponto.t;
    const minT = i > 0 ? c.kf[i - 1].t + 0.05 : 0, maxT = i < c.kf.length - 1 ? c.kf[i + 1].t - 0.05 : dur(c);
    let moveu = false;
    el.setPointerCapture(e.pointerId);
    const mover = (m) => {
      const dx = m.clientX - e.clientX;
      if (!moveu && Math.abs(dx) < 3) return;
      if (!moveu) { guardar(); moveu = true; }
      ponto.t = +limitar(t0 + dx / pps, minT, maxT).toFixed(3);
      el.style.left = `${ponto.t * pps}px`;
      irPara(inicio + ponto.t);
    };
    const fim = () => {
      el.removeEventListener("pointermove", mover);
      if (!moveu) { if (!ev.sel.has(c.id)) selecionar([c.id]); irPara(inicio + ponto.t); }
      else depoisDeMudar();
      desenharInspetor();
    };
    el.addEventListener("pointermove", mover);
    el.addEventListener("pointerup", fim, { once: true });
    el.addEventListener("pointercancel", fim, { once: true });
  }
  /* --- fade nos cantos de cima do clipe: arraste para dentro = aparecer do preto / sumir no preto --- */
  const LIMITE_FADE = { v1: 5, v2: 3, a2: 10 };
  function alcasFade(el, c, faixa) {
    const virgula = (n) => n.toFixed(1).replace(".", ",");
    ["in", "out"].forEach((lado) => {
      const chave = `fade_${lado}`;
      const area = document.createElement("s");
      area.className = `av-fade-area ${lado}`;
      const alca = document.createElement("i");
      alca.className = `av-fade ${lado}`;
      const pos = () => {
        const w = (c[chave] || 0) * pps;
        area.style.width = `${w}px`;
        alca.style[lado === "in" ? "left" : "right"] = `${Math.max(0, w - 5)}px`;
        alca.dataset.dica = c[chave] ? `${lado === "in" ? "Aparecer" : "Sumir"} ${virgula(c[chave])} s · duplo clique tira`
          : `Arraste para ${lado === "in" ? "aparecer suave (fade in)" : "sumir suave (fade out)"}`;
      };
      pos();
      alca.addEventListener("pointerdown", (e) => {
        e.stopPropagation(); e.preventDefault();
        alca.setPointerCapture(e.pointerId);
        guardar();
        const x0 = e.clientX, v0 = c[chave] || 0;
        const max = Math.min(LIMITE_FADE[faixa] || 5, dur(c) / 2);
        const mover = (m) => {
          const dx = (m.clientX - x0) * (lado === "in" ? 1 : -1);
          const v = Math.round(limitar(v0 + dx / pps, 0, max) * 10) / 10;
          c[chave] = v;
          if (faixa === "v1") c[`a${chave}`] = v;          // o som acompanha a imagem
          pos(); mostrarQuadro();
          status(`${lado === "in" ? "Aparecer" : "Sumir"}: ${v ? `${virgula(v)} s` : "sem fade"}`);
        };
        const soltar = () => { alca.removeEventListener("pointermove", mover); depoisDeMudar(); };
        alca.addEventListener("pointermove", mover);
        alca.addEventListener("pointerup", soltar, { once: true });
      });
      alca.addEventListener("dblclick", (e) => {
        e.stopPropagation(); guardar(); c[chave] = 0; if (faixa === "v1") c[`a${chave}`] = 0; depoisDeMudar();
      });
      el.append(area, alca);
    });
  }
  /* --- linha de nível: volume (0–200%, 100% no meio) ou transparência (100% no alto) --- */
  function linhaNivel(el, c, chave) {
    const ehVol = chave === "vol";
    const valor = () => (ehVol ? (c.vol ?? 1) : (c.opacidade ?? 1));
    const paraY = (v) => (ehVol ? 8 + (1 - v / 2) * 84 : 6 + (1 - v) * 86);          // % da altura
    const deY = (y) => (ehVol ? limitar((1 - (y - 8) / 84) * 2, 0, 2) : limitar(1 - (y - 6) / 86, 0, 1));
    const rotulo = (v) => ehVol
      ? (v <= 0.001 ? "mudo" : `${Math.round(v * 100)}% · ${v === 1 ? "0" : (20 * Math.log10(v)).toFixed(1).replace(".", ",")} dB`)
      : `${Math.round(v * 100)}% visível`;
    const linha = document.createElement("i");
    linha.className = `av-nivel ${ehVol ? "vol" : "opac"}`;
    linha.append(document.createElement("b"));                 // o pontinho de pegar
    const veu = ehVol ? null : document.createElement("s");      // as miniaturas escurecem junto
    if (veu) { veu.className = "av-veu-clipe"; el.append(veu); }
    const pos = () => {
      const v = valor();
      if (veu) veu.style.opacity = String(1 - v);
      linha.style.top = `${paraY(v)}%`;
      linha.classList.toggle("mexido", Math.abs(v - 1) > 0.001);
      linha.dataset.rot = rotulo(v);
      linha.dataset.dica = `${ehVol ? "Volume" : "Transparência"}: ${rotulo(v)} · arraste para cima/baixo · duplo clique volta a 100%`;
    };
    pos();
    linha.addEventListener("pointerdown", (e) => {
      e.stopPropagation(); e.preventDefault();
      linha.setPointerCapture(e.pointerId);
      guardar();
      linha.classList.add("arrastando");
      const r = el.getBoundingClientRect();
      const mover = (m) => {
        let v = deY((m.clientY - r.top) / r.height * 100);
        if (Math.abs(v - 1) < 0.05) v = 1;                // gruda em 100%
        v = Math.round(v * 100) / 100;
        if (ehVol) { c.vol = v; } else { c.opacidade = v; }
        pos(); mostrarQuadro();
        status(`${ehVol ? "Volume" : "Transparência"}: ${rotulo(v)}`);
      };
      const soltar = () => {
        linha.classList.remove("arrastando"); linha.removeEventListener("pointermove", mover);
        // pegar a linha também escolhe o clipe (antes, clicar no meio do clipe de áudio não o escolhia)
        if (!ev.sel.has(c.id) && !(e.ctrlKey || e.metaKey)) { ev.sel.clear(); ev.sel.add(c.id); ev.ultimoClicado = c.id; }
        depoisDeMudar();
      };
      linha.addEventListener("pointermove", mover);
      linha.addEventListener("pointerup", soltar, { once: true });
    });
    linha.addEventListener("dblclick", (e) => { e.stopPropagation(); guardar(); if (ehVol) c.vol = 1; else c.opacidade = 1; depoisDeMudar(); });
    el.append(linha);
  }
  function blocoAudio(c, inicio) {
    const el = document.createElement("div");
    const f = fonte(c);
    el.className = "av-clipe audio" + (ev.sel.has(c.id) ? " escolhido" : "") + (f.info.tem_audio && !f.info.imagem && !c.congelado ? "" : " mudo")
      + (c.mudo || ev.som.mudo ? " silenciado" : "");
    if ((c.vol ?? 1) !== 1 && !c.mudo) el.dataset.vol = `${Math.round((c.vol ?? 1) * 100)}%`;
    el.style.left = `${tx(inicio)}px`;
    el.style.width = `${Math.max(3, dur(c) * pps - 2)}px`;
    if (f.onda && f.info.tem_audio && !c.congelado) {
      el.style.backgroundImage = `url("${f.onda}")`;
      el.style.backgroundSize = `${f.info.duracao * pps / vel(c)}px 100%`;
      el.style.backgroundPosition = `${-c.ini * pps / vel(c)}px 0`;
    }
    el.dataset.aid = c.id;
    el.title = "O som deste clipe (anda junto com o vídeo) · arraste a linha para mudar o volume";
    if (f.info.tem_audio && !f.info.imagem && !c.congelado) linhaNivel(el, c, "vol");
    el.addEventListener("pointerdown", (e) => { e.stopPropagation(); clicarSelecao(e, c.id, "v1"); });
    return el;
  }

  function agulha() {
    $("av-agulha").style.left = `${GUT() + tx(ev.T)}px`;
    $("av-agora").textContent = relogio(ev.T);
    if (areaPalco.classList.contains("cheia")) {
      $("av-cheia-tempo").textContent = relogio(ev.T);
      $("av-cheia-total").textContent = relogio(total(), false);
      if (!arrastandoCheia) $("av-cheia-barra").value = total() ? Math.round(ev.T / total() * 1000) : 0;
      $("av-cheia-tocar").textContent = ev.tocando ? "❚❚" : "▶";
    }
  }

  /* ---- Fase J: prévia em tela cheia, com controles que somem quando o mouse para */
  const areaPalco = $("av-palco-area");
  let arrastandoCheia = false, ociosoRelogio = null;
  async function alternarTelaCheia() {
    if (document.fullscreenElement) return document.exitFullscreen().catch(() => {});
    try { await areaPalco.requestFullscreen(); } catch { return status("A tela cheia não abriu aqui.", true); }
    api?.definir_tela_cheia?.(true);
  }
  document.addEventListener("fullscreenchange", () => {
    const ligada = document.fullscreenElement === areaPalco;
    areaPalco.classList.toggle("cheia", ligada);
    if (!ligada) api?.definir_tela_cheia?.(false);
    acordarControles();
    desenharPalco();
    agulha();
  });
  function acordarControles() {
    areaPalco.classList.remove("ocioso");
    clearTimeout(ociosoRelogio);
    if (areaPalco.classList.contains("cheia")) ociosoRelogio = setTimeout(() => areaPalco.classList.add("ocioso"), 2500);
  }
  areaPalco.addEventListener("pointermove", acordarControles);
  $("av-botao-cheia").addEventListener("click", alternarTelaCheia);
  $("av-cheia-sair").addEventListener("click", () => document.exitFullscreen().catch(() => {}));
  $("av-cheia-tocar").addEventListener("click", () => { alternarTocar(); agulha(); });
  $("av-cheia-voltar").addEventListener("click", () => irPara(ev.T - 5));
  $("av-cheia-avancar").addEventListener("click", () => irPara(ev.T + 5));
  $("av-cheia-barra").addEventListener("input", (e) => { arrastandoCheia = true; irPara(Number(e.target.value) / 1000 * total()); });
  $("av-cheia-barra").addEventListener("change", () => (arrastandoCheia = false));

  /* ---- Fase J: tamanho das miniaturas na linha do tempo (P, M, G) */
  const TAMANHOS = ["p", "m", "g"];
  /* divisa: o usuário escolhe quanto da altura vai para a linha do tempo (lembrado entre as aberturas) */
  (() => {
    const editor = $("av-editor"), divisa = $("av-divisa"), linha = $("av-linha");
    const CHAVE = "gg_altura_linha";
    const limites = () => {
      const h = editor.getBoundingClientRect().height;
      return [120, Math.max(160, h - 300)];          // o vídeo nunca fica com menos de ~300 px
    };
    function aplicar(px, guardarValor = true) {
      if (px == null) {
        editor.classList.remove("linha-fixa");
        editor.style.removeProperty("--altura-linha");
        if (guardarValor) try { localStorage.removeItem(CHAVE); } catch { /* ok */ }
      } else {
        const [lo, hi] = limites();
        px = Math.round(Math.min(hi, Math.max(lo, px)));
        editor.classList.add("linha-fixa");
        editor.style.setProperty("--altura-linha", `${px}px`);
        if (guardarValor) try { localStorage.setItem(CHAVE, String(px)); } catch { /* ok */ }
      }
      divisa.setAttribute("aria-valuenow", String(Math.round(linha.getBoundingClientRect().height)));
      window.dispatchEvent(new Event("resize"));     // a prévia se reacomoda no espaço novo
    }
    let guardado = null;
    try { guardado = Number(localStorage.getItem(CHAVE)) || null; } catch { /* ok */ }
    if (guardado) requestAnimationFrame(() => aplicar(guardado, false));
    divisa.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      divisa.setPointerCapture(e.pointerId);
      const y0 = e.clientY, h0 = linha.getBoundingClientRect().height;
      divisa.classList.add("arrastando"); document.body.classList.add("arrastando-divisa");
      const mover = (m) => aplicar(h0 + (y0 - m.clientY), false);
      const soltar = () => {
        divisa.removeEventListener("pointermove", mover);
        divisa.classList.remove("arrastando"); document.body.classList.remove("arrastando-divisa");
        aplicar(linha.getBoundingClientRect().height);
      };
      divisa.addEventListener("pointermove", mover);
      divisa.addEventListener("pointerup", soltar, { once: true });
      divisa.addEventListener("pointercancel", soltar, { once: true });
    });
    divisa.addEventListener("dblclick", () => aplicar(null));
    divisa.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault(); e.stopPropagation();
      const h = linha.getBoundingClientRect().height;
      aplicar(h + (e.key === "ArrowUp" ? 40 : -40));
    });
    addEventListener("resize", () => { if (editor.classList.contains("linha-fixa") && !divisa.classList.contains("arrastando")) {
      const atual = parseFloat(editor.style.getPropertyValue("--altura-linha")); const [lo, hi] = limites();
      if (atual > hi || atual < lo) aplicar(atual, false);
    } });
  })();

  let tamFaixas = "m";
  try { tamFaixas = localStorage.getItem("gg_tam_faixas") || "m"; } catch { /* sem armazenamento */ }
  function aplicarTamFaixas() {
    TAMANHOS.forEach((t) => linha.classList.toggle(`faixas-${t}`, t === tamFaixas && t !== "m"));
    $("av-tam-faixas").querySelector("span").textContent = tamFaixas.toUpperCase();
    $("av-tam-faixas").dataset.dica = `Miniaturas ${{ p: "pequenas", m: "médias", g: "grandes" }[tamFaixas]} · clique para trocar (P · M · G)`;
  }
  $("av-tam-faixas").addEventListener("click", () => {
    tamFaixas = TAMANHOS[(TAMANHOS.indexOf(tamFaixas) + 1) % 3];
    try { localStorage.setItem("gg_tam_faixas", tamFaixas); } catch { /* ok */ }
    aplicarTamFaixas();
    desenharLinha();
  });
  aplicarTamFaixas();
  function seguirAgulha() {
    const x = GUT() + tx(ev.T);
    if (x < linha.scrollLeft + GUT() + 20 || x > linha.scrollLeft + linha.clientWidth - 40) {
      linha.scrollLeft = x - GUT() - linha.clientWidth * 0.25;
    }
  }

  // zoom da linha do tempo: ancora na agulha (se ela estiver visível e longe
  // das bordas) ou no centro da área visível, e desliza a escala até o alvo
  // em vez de saltar. Agulha colada no começo/fim não ancora: ancorar nela
  // fazia o clipe encolher grudado na parede, igual ao comportamento antigo.
  // No zoom mínimo (escala 1 = tudo cabe) a rolagem é 0 e o começo encosta na
  // parede esquerda — é o início da linha; a animação faz chegar lá deslizando.
  let escalaAnim = null;             // {alvo, refT, refX} enquanto desliza
  function definirEscala(e) {
    const alvo = limitar(e, 1, 40);
    $("av-escala").value = alvo;
    const xAgulha = GUT() + tx(ev.T) - linha.scrollLeft;
    const agulhaAncora = xAgulha > GUT() + 40 && xAgulha < linha.clientWidth - 40;
    const refT = agulhaAncora ? ev.T : (linha.scrollLeft + linha.clientWidth / 2 - GUT()) / pps;
    const refX = agulhaAncora ? xAgulha : linha.clientWidth / 2;
    if (escalaAnim) {                // já deslizando (arrasto do slider): só muda o destino
      Object.assign(escalaAnim, { alvo, refT, refX });
      return;
    }
    if (Math.abs(alvo - ev.escala) < 0.001) return;
    escalaAnim = { alvo, refT, refX };
    const passo = () => {
      if (!escalaAnim) return;
      const falta = escalaAnim.alvo - ev.escala;
      ev.escala = Math.abs(falta) < 0.002 ? escalaAnim.alvo : ev.escala + falta * 0.16;
      desenharLinha();
      linha.scrollLeft = GUT() + escalaAnim.refT * pps - escalaAnim.refX;
      if (ev.escala === escalaAnim.alvo) { escalaAnim = null; desenharLinha(); return; }
      requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  }
  // apertar na linha (arrastar clipe/agulha) cancela a animação do zoom na hora
  linha.addEventListener("pointerdown", () => {
    escalaAnim = null;
    if (ppsFixo !== null) { ppsFixo = null; desenharLinha(); }
  }, true);

  // depois de mudar o tamanho do Vídeo 1 (aparar), a linha não "pula" para caber de novo:
  // a escala desliza do tamanho antigo até o novo, e dá para ver o que encurtou
  function reencaixarSuave(ppsAntes) {
    const T = Math.max(total(), 1);
    const alvo = ((linha.clientWidth - GUT() - 24) / T) * ev.escala;
    if (!(ppsAntes > 0) || Math.abs(alvo - ppsAntes) < 0.5) { ppsFixo = null; desenharLinha(); return; }
    ppsFixo = ppsAntes;
    desenharLinha();
    const passo = () => {
      if (ppsFixo === null) return;
      const falta = alvo - ppsFixo;
      if (Math.abs(falta) < 0.3) { ppsFixo = null; desenharLinha(); return; }
      ppsFixo += falta * 0.18;
      desenharLinha();
      requestAnimationFrame(passo);
    };
    setTimeout(() => requestAnimationFrame(passo), 120);
  }
  $("av-escala").max = 40;
  $("av-escala").addEventListener("input", (e) => definirEscala(Number(e.target.value)));
  $("av-zoom-menos").addEventListener("click", () => definirEscala(ev.escala / 1.3));
  $("av-zoom-mais").addEventListener("click", () => definirEscala(ev.escala * 1.3));
  $("av-zoom-ajustar").addEventListener("click", () => definirEscala(1));
  linha.addEventListener("wheel", (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    definirEscala(ev.escala * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
  }, { passive: false });
  new ResizeObserver(() => desenharLinha()).observe(linha);

  /* ============================================= encaixe (ímã) */
  function pontosDeEncaixe(ignorar = new Set()) {
    const pts = [0, total(), ev.T, ...ev.marcadores.map((m) => m.t)];
    if (ev.som.batidas !== false) batidasNaSequencia().forEach((q) => pts.push(q.t));
    posicoes().forEach((p) => { if (!ignorar.has(p.c.id)) pts.push(p.a, p.b); });
    livres().forEach((o) => { if (!ignorar.has(o.id)) pts.push(o.inicio, o.inicio + dur(o)); });
    return pts;
  }
  function encaixar(t, pts) {
    if (!$("av-encaixe").checked) return { t, linha: null };
    const lim = 8 / pps;
    let melhor = null;
    pts.forEach((p) => { if (Math.abs(p - t) <= lim && (melhor == null || Math.abs(p - t) < Math.abs(melhor - t))) melhor = p; });
    return melhor == null ? { t, linha: null } : { t: melhor, linha: melhor };
  }
  function mostrarLinhaEncaixe(t) {
    const el = $("av-encaixe-linha");
    el.hidden = t == null;
    if (t != null) el.style.left = `${GUT() + tx(t)}px`;
  }

  /* ============================================= seleção */
  function selecionar(ids, somar = false) {
    if (!somar) ev.sel.clear();
    ids.forEach((id) => ev.sel.add(id));
    depoisDeSelecionar();
  }
  function depoisDeSelecionar() {
    aplicarCaixa();
    atualizarGizmo();
    document.querySelectorAll(".av-clipe[data-id]").forEach((el) => el.classList.toggle("escolhido", ev.sel.has(el.dataset.id)));
    document.querySelectorAll("#av-f-a1 .av-clipe").forEach((el, i) => el.classList.toggle("escolhido", ev.sel.has(ev.v1[i]?.id)));
    atualizarBotoes();
    desenharInspetor();
    desenharPalco();
  }
  function clicarSelecao(e, id, faixa) {
    if (e.ctrlKey || e.metaKey) {
      ev.sel.has(id) ? ev.sel.delete(id) : ev.sel.add(id);
    } else if (e.shiftKey && ev.ultimoClicado && faixaDe(ev.ultimoClicado) === faixa) {
      const lista = faixa === "v1" ? ev.v1 : [...camada(faixa)].sort((a, b) => a.inicio - b.inicio);
      const i0 = lista.findIndex((c) => c.id === ev.ultimoClicado), i1 = lista.findIndex((c) => c.id === id);
      lista.slice(Math.min(i0, i1), Math.max(i0, i1) + 1).forEach((c) => ev.sel.add(c.id));
    } else if (!ev.sel.has(id)) {
      ev.sel.clear(); ev.sel.add(id);
    }
    ev.ultimoClicado = id;
    depoisDeSelecionar();
  }

  /* ============================================= arrastar clipes */
  function apertarClipe(e, id, faixa) {
    if (e.button !== 0 || e.target.classList.contains("av-borda")) return;
    e.stopPropagation();
    const jaEscolhido = ev.sel.has(id) && !(e.ctrlKey || e.metaKey || e.shiftKey);
    if (!jaEscolhido) clicarSelecao(e, id, faixa);
    const x0 = e.clientX;
    let arrastando = false;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const mover = (m) => {
      if (!arrastando && Math.abs(m.clientX - x0) < 4) return;
      if (!arrastando) { arrastando = true; comecarArraste(faixa); }
      continuarArraste(m, x0, faixa);
    };
    const fim = (m) => {
      el.removeEventListener("pointermove", mover);
      if (arrastando) terminarArraste(m, x0, faixa);
      else if (jaEscolhido && ev.sel.size > 1) { ev.sel.clear(); ev.sel.add(id); depoisDeSelecionar(); }   // clique simples
    };
    el.addEventListener("pointermove", mover);
    el.addEventListener("pointerup", fim, { once: true });
  }

  let arr = null;
  function comecarArraste(faixa) {
    guardar();
    const ids = new Set(todos().filter((c) => ev.sel.has(c.id) && faixaDe(c.id) === faixa).map((c) => c.id));
    arr = { ids, faixa, v2: livres().map((o) => ({ id: o.id, inicio: o.inicio })) };
    document.querySelectorAll(".av-clipe[data-id]").forEach((el) => { if (ids.has(el.dataset.id)) el.classList.add("arrastando"); });
  }
  function continuarArraste(m, x0, faixa) {
    const dt = (m.clientX - x0) / pps;
    if (faixa === "v1") {
      // reorganizar: os escolhidos seguem o mouse; uma linha mostra onde vão entrar
      document.querySelectorAll("#av-f-v1 .av-clipe.arrastando").forEach((el) => (el.style.transform = `translateX(${m.clientX - x0}px)`));
      const t = xTempo(m.clientX);
      const resto = posicoes().filter((p) => !arr.ids.has(p.c.id));
      let idx = resto.filter((p) => (p.a + p.b) / 2 < t).length;
      // posição da linha: entre os clipes que ficam (contando sem os arrastados)
      let x = 0;
      resto.slice(0, idx).forEach((p) => (x += dur(p.c)));
      const ins = $("av-insercao");
      const r1 = $("av-f-v1").getBoundingClientRect(), rt = trilha.getBoundingClientRect();
      Object.assign(ins.style, { left: `${GUT() + tx(x)}px`, top: `${r1.top - rt.top + 2}px`, height: `${r1.height - 4}px` });
      ins.hidden = false;
      arr.indice = idx;
    } else {
      // sobreposição: anda no tempo (com ímã nas bordas)
      const escolhidos = arr.v2.filter((o) => arr.ids.has(o.id));
      const menor = Math.min(...escolhidos.map((o) => o.inicio));
      let d = Math.max(-menor, dt);
      const pts = pontosDeEncaixe(arr.ids);
      let melhor = null;
      escolhidos.forEach((o0) => {
        const o = achar(o0.id);
        [o0.inicio + d, o0.inicio + d + dur(o)].forEach((borda) => {
          const r = encaixar(borda, pts);
          if (r.linha != null && (melhor == null || Math.abs(r.t - borda) < Math.abs(melhor.ajuste))) melhor = { ajuste: r.t - borda, linha: r.linha };
        });
      });
      if (melhor) d += melhor.ajuste;
      mostrarLinhaEncaixe(melhor?.linha ?? null);
      escolhidos.forEach((o0) => {
        const o = achar(o0.id);
        o.inicio = Math.max(0, o0.inicio + d);
        const el = document.querySelector(`.av-clipe[data-id="${o.id}"]`);
        if (el) el.style.left = `${tx(o.inicio)}px`;
      });
    }
  }
  function terminarArraste(m, x0, faixa) {
    $("av-insercao").hidden = true;
    mostrarLinhaEncaixe(null);
    if (faixa === "v1" && arr.indice != null) {
      const movidos = ev.v1.filter((c) => arr.ids.has(c.id));
      const resto = ev.v1.filter((c) => !arr.ids.has(c.id));
      resto.splice(arr.indice, 0, ...movidos);
      const mudou = resto.some((c, i) => c !== ev.v1[i]);
      ev.v1 = resto;
      if (mudou) status(movidos.length > 1 ? `${movidos.length} clipes reorganizados.` : "Clipe reorganizado.");
    }
    arr = null;
    depoisDeMudar();
  }

  /* ----------------------------------------------- aparar pelas bordas */
  function aparar(e, id, faixa, lado) {
    e.stopPropagation();
    e.preventDefault();
    if (!ev.sel.has(id)) selecionar([id]);
    guardar();
    const c = achar(id);
    const orig = { ...c };
    const posA = faixa === "v1" ? posicoes().find((p) => p.c.id === id).a : c.inicio;
    const foto = ehFoto(c), lim = limiteFonte(c);
    const pts = pontosDeEncaixe(new Set([id]));
    const alvo = e.currentTarget;
    alvo.setPointerCapture(e.pointerId);
    pausar();
    const idxV1 = faixa === "v1" ? ev.v1.indexOf(c) : -1;
    const ppsAntes = pps;
    const mover = (m) => {
      let dt = (m.clientX - e.clientX) / pps;
      if (orig.congelado) {                       // quadro congelado: as bordas só mudam a duração
        c.congelado = limitar(orig.congelado + (lado === "dir" ? dt : -dt), MINIMO, 600);
      } else if (lado === "dir") {
        const r = encaixar(posA + dur(orig) + dt, pts);
        dt = r.t - posA - dur(orig);
        mostrarLinhaEncaixe(r.linha);
        c.fim = limitar(orig.fim + dt * vel(c), orig.ini + MINIMO, lim);
        previaAparar(c, c.fim - 1 / 30);
      } else if (faixa !== "v1") {
        const r = encaixar(orig.inicio + dt, pts);
        dt = r.t - orig.inicio;
        mostrarLinhaEncaixe(r.linha);
        if (foto) {
          dt = limitar(dt, -orig.inicio, dur(orig) - MINIMO);
          c.inicio = orig.inicio + dt; c.fim = orig.fim - dt;
        } else {
          dt = limitar(dt, Math.max(-orig.inicio, -orig.ini / vel(c)), dur(orig) - MINIMO);
          c.inicio = orig.inicio + dt; c.ini = orig.ini + dt * vel(c);
        }
        previaAparar(c, c.ini);
      } else {
        // Vídeo 1, começo: a borda esquerda acompanha o mouse; ao soltar, tudo encosta
        if (foto) c.fim = limitar(orig.fim - dt, MINIMO, lim);
        else c.ini = limitar(orig.ini + dt * vel(c), 0, orig.fim - MINIMO);
        previaAparar(c, c.ini);
      }
      // o que saiu do começo vira um vão visível só durante o arraste
      aparoVisual = faixa === "v1" && lado === "esq" ? { idx: idxV1, desloc: Math.max(0, dur(orig) - dur(c)) } : null;
      desenharLinhaRapida();
    };
    const fim = () => {
      alvo.removeEventListener("pointermove", mover);
      mostrarLinhaEncaixe(null);
      // pontos de animação: aparar o começo empurra o tempo deles; encurtar corta os que saíram
      if (!orig.congelado && temPontosKf(c)) {
        const tirouDoComeco = lado === "esq" ? dur(orig) - dur(c) : 0;
        if (tirouDoComeco > 0) recortarKf(c, tirouDoComeco, dur(c));
        else if (tirouDoComeco < 0) deslocarKf(c, -tirouDoComeco);
        else if (dur(c) < dur(orig)) recortarKf(c, 0, dur(c));
      }
      const finalizar = () => {
        if (faixa === "v1") {
          const delta = dur(c) - dur(orig);
          if (delta) empurrarSobreposicoes(posA + dur(orig) - 0.001, delta);
          if (delta) ppsFixo = ppsAntes;       // segura a escala; reencaixarSuave desliza depois
          irPara(lado === "dir" ? posA + dur(c) - 0.001 : posA);
        }
        depoisDeMudar();
        if (faixa === "v1" && dur(c) !== dur(orig)) reencaixarSuave(ppsAntes);
      };
      const vao = aparoVisual?.desloc || 0;
      aparoVisual = null;
      if (vao > 0) {                            // fecha o vão deslizando, depois termina
        trilha.classList.add("av-deslizando");
        requestAnimationFrame(() => {
          desenharLinhaRapida();
          setTimeout(() => { trilha.classList.remove("av-deslizando"); finalizar(); }, 240);
        });
      } else finalizar();
    };
    alvo.addEventListener("pointermove", mover);
    alvo.addEventListener("pointerup", fim, { once: true });
  }
  // enquanto apara, o palco mostra o quadro exato da borda
  function previaAparar(c, tFonte) {
    if (ehFoto(c)) { if (ehTexto(c)) { ev.T = c.inicio + Math.min(dur(c) - 0.01, Math.max(0, tFonte)); desenharTextos(); } return; }
    const el = faixaDe(c.id) === "v1" ? playerBase(c, ev.v1.indexOf(c)) : playerSobre(c);
    if (faixaDe(c.id) === "v1") {
      base.forEach((x) => x.classList.toggle("av-oculto", x !== el));
    }
    el.classList.remove("av-oculto");
    ajustarTempo(el, tFonte, 0.01);
  }
  // durante um arraste não dá para recriar os blocos (o mouse "perderia" o bloco que está segurando):
  // só reposiciona os que já existem
  function desenharLinhaRapida() {
    const lugar = (el, c, inicio) => {
      if (!el) return;
      el.style.left = `${tx(inicio)}px`;
      el.style.width = `${Math.max(3, dur(c) * pps - 2)}px`;
      if (!ehFoto(c) && !c.congelado) el.style.backgroundPosition = `${-c.ini * pps / vel(c)}px 0`;
      const rot = el.querySelector(".av-rot");
      if (rot) rot.lastChild && (rot.childNodes[1].textContent = ` · ${relogio(dur(c))}${selos(c)}`);
    };
    posicoes().forEach(({ c, i, a }) => {
      const x = a + (aparoVisual && i >= aparoVisual.idx ? aparoVisual.desloc : 0);
      lugar(document.querySelector(`#av-f-v1 .av-clipe[data-id="${c.id}"]`), c, x);
      lugar(document.querySelector(`#av-f-a1 .av-clipe[data-aid="${c.id}"]`), c, x);
    });
    livres().forEach((o) => lugar(document.querySelector(`.av-clipe[data-id="${o.id}"]`), o, o.inicio));
    document.querySelectorAll("#av-f-v1 .av-trans, #av-f-v1 .av-junta-t").forEach((el) => el.remove());
  }

  // cortes no Vídeo 1 movem junto as sobreposições que vêm depois (continuam sobre a mesma imagem)
  function empurrarSobreposicoes(aPartirDe, delta) {
    livres().forEach((o) => { if (o.inicio >= aPartirDe) o.inicio = Math.max(0, o.inicio + delta); });
  }

  /* ----------------------------------------------- clicar no vazio / laço de seleção */
  ["av-f-v1", "av-f-v2", "av-f-tx", "av-f-a1", "av-f-a2"].forEach((id) => $(id).addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !ev.principal) return;
    const r0 = trilha.getBoundingClientRect();
    const x0 = e.clientX, y0 = e.clientY;
    const somar = e.ctrlKey || e.metaKey;
    const antes = new Set(ev.sel);
    let laco = false;
    const caixa = $("av-laco");
    const alvo = e.currentTarget;
    alvo.setPointerCapture(e.pointerId);
    const mover = (m) => {
      if (!laco && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
      laco = true;
      const l = Math.min(x0, m.clientX), t = Math.min(y0, m.clientY), w = Math.abs(m.clientX - x0), h = Math.abs(m.clientY - y0);
      Object.assign(caixa.style, { left: `${l - r0.left}px`, top: `${t - r0.top}px`, width: `${w}px`, height: `${h}px` });
      caixa.hidden = false;
      ev.sel = new Set(somar ? antes : []);
      document.querySelectorAll(".av-clipe[data-id]").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.right > l && r.left < l + w && r.bottom > t && r.top < t + h) ev.sel.add(el.dataset.id);
      });
      document.querySelectorAll(".av-clipe[data-id]").forEach((el) => el.classList.toggle("escolhido", ev.sel.has(el.dataset.id)));
    };
    const fim = (m) => {
      alvo.removeEventListener("pointermove", mover);
      caixa.hidden = true;
      if (!laco) {                      // clique simples no vazio: tira a seleção e leva a agulha
        if (!somar) ev.sel.clear();
        irPara(xTempo(m.clientX));
      }
      depoisDeSelecionar();
    };
    alvo.addEventListener("pointermove", mover);
    alvo.addEventListener("pointerup", fim, { once: true });
  }));

  // régua: clicar/arrastar move a agulha (com ímã)
  $("av-regua").addEventListener("pointerdown", (e) => {
    if (e.target.closest(".av-marco") || !ev.principal) return;
    const alvo = e.currentTarget;
    alvo.setPointerCapture(e.pointerId);
    const pts = [0, total(), ...ev.marcadores.map((m) => m.t)];
    posicoes().forEach((p) => pts.push(p.a));
    const ir = (m) => irPara(encaixar(xTempo(m.clientX), pts).t);
    ir(e);
    // a mão "pega" a agulha: fecha os dedos e a cabeça da agulha cresce
    document.body.classList.add("pegando-agulha");
    $("av-agulha").classList.add("pegando");
    alvo.addEventListener("pointermove", ir);
    alvo.addEventListener("pointerup", () => {
      alvo.removeEventListener("pointermove", ir);
      document.body.classList.remove("pegando-agulha");
      $("av-agulha").classList.remove("pegando");
    }, { once: true });
  });

  /* ============================================= marcadores */
  function adicionarMarcador() {
    if (ev.marcadores.some((m) => Math.abs(m.t - ev.T) < 0.05)) return status("Já existe um marcador aqui.");
    guardar();
    ev.marcadores.push({ id: novoId(), t: ev.T, nome: "" });
    ev.marcadores.sort((a, b) => a.t - b.t);
    depoisDeMudar();
    status(`Marcador em ${relogio(ev.T)}. Duplo clique nele para dar um nome.`);
  }
  function nomearMarcador(m) {
    const nome = prompt("Nome do marcador (deixe vazio e confirme para apagar):", m.nome);
    if (nome === null) return;
    guardar();
    if (!nome.trim()) ev.marcadores = ev.marcadores.filter((x) => x !== m);
    else m.nome = nome.trim().slice(0, 40);
    depoisDeMudar();
  }
  function arrastarMarcador(e, m) {
    e.stopPropagation();
    const el = e.currentTarget;
    const x0 = e.clientX, t0 = m.t, f0 = m.fim;
    let moveu = false;
    el.setPointerCapture(e.pointerId);
    const mover = (mm) => {
      if (!moveu && Math.abs(mm.clientX - x0) < 4) return;
      if (!moveu) { moveu = true; guardar(); }
      m.t = limitar(t0 + (mm.clientX - x0) / pps, 0, total());
      if (f0 != null) m.fim = f0 + (m.t - t0);
      el.style.left = `${tx(m.t)}px`;
    };
    el.addEventListener("pointermove", mover);
    el.addEventListener("pointerup", () => {
      el.removeEventListener("pointermove", mover);
      if (moveu) { ev.marcadores.sort((a, b) => a.t - b.t); depoisDeMudar(); } else irPara(m.t);
    }, { once: true });
  }
  /* marcação inteligente: pausas longas e picos de energia do som (o Python analisa; aqui vira marcador) */
  async function marcarMomentos() {
    if (!api?.edicao_momentos || !ev.v1.length) return;
    const autos = ev.marcadores.filter((m) => m.auto);
    if (autos.length) {                               // segundo clique: tira os automáticos (os seus ficam)
      guardar();
      ev.marcadores = ev.marcadores.filter((m) => !m.auto);
      depoisDeMudar();
      $("av-momentos").classList.remove("ativo");
      return status(`${autos.length} marcadores automáticos removidos (os seus continuam).`);
    }
    const fids = [...new Set(ev.v1.filter((c) => !c.congelado).map((c) => c.fonte))];
    const botao = $("av-momentos");
    botao.disabled = true; botao.classList.add("trabalhando");
    status("Ouvindo o som para achar pausas e picos de energia…");
    let r = {};
    try { r = (await api.edicao_momentos(fids, 0.8)) || {}; }
    catch (erro) { status(`Não consegui analisar o som: ${erro?.message || erro}`, true); }
    finally { botao.disabled = false; botao.classList.remove("trabalhando"); }
    const novos = [];
    const virgula = (n) => n.toFixed(1).replace(".", ",");
    posicoes().forEach(({ c, a }) => {
      const m = r[c.fonte];
      if (!m || c.congelado) return;
      const paraT = (s) => a + (s - c.ini) / vel(c);
      m.pausas.forEach(([pi, pf]) => {
        const ini = Math.max(pi, c.ini), fim = Math.min(pf, c.fim);
        if (fim - ini < 0.6) return;                  // a pausa quase toda ficou fora deste clipe
        novos.push({ id: novoId(), t: paraT(ini), fim: paraT(fim), nome: `pausa ${virgula((fim - ini) / vel(c))} s`, auto: "pausa" });
      });
      m.picos.forEach((p) => {
        if (p.t >= c.ini && p.t < c.fim) novos.push({ id: novoId(), t: paraT(p.t), nome: "pico", auto: "pico" });
      });
    });
    const livres = novos.filter((n) => !ev.marcadores.some((m) => Math.abs(m.t - n.t) < 0.1));
    if (!livres.length) return status(Object.keys(r).length ? "Não achei pausas longas nem picos de energia neste som." : "Estes clipes não têm som para analisar.");
    guardar();
    ev.marcadores.push(...livres);
    ev.marcadores.sort((x, y) => x.t - y.t);
    depoisDeMudar();
    $("av-momentos").classList.add("ativo");
    const np = livres.filter((m) => m.auto === "pausa").length, nk = livres.length - np;
    status(`${np} pausa${np === 1 ? "" : "s"} e ${nk} pico${nk === 1 ? "" : "s"} marcados. As teclas , e . pulam entre eles; clique de novo no botão para tirar.`);
  }
  function pularMarcador(dir) {
    const lista = ev.marcadores.map((m) => m.t);
    const alvo = dir > 0 ? lista.find((t) => t > ev.T + 0.02) : [...lista].reverse().find((t) => t < ev.T - 0.02);
    if (alvo != null) irPara(alvo);
  }

  /* ============================================= operações */
  // desfazer/refazer de TUDO: clipes, textos, música, formato, enquadramento, cor, som e exportação.
  // Cada gesto (um arraste, um deslizante, um clique) vira um passo só.
  // (valores que só seguem a agulha — os de uma sobreposição animada — não contam como mudança)
  function semDerivados(k, v) {
    if (k[0] === "_") return undefined;
    if (this && Array.isArray(this.kf) && this.kf.length && CAMPOS_MOV.includes(k)) return undefined;
    return v;
  }
  const copia = () => JSON.stringify({ v1: ev.v1, v2: ev.v2, tx: ev.tx, a2: ev.a2, fx: ev.fx, m: ev.marcadores,
    formato: ev.formato, preenchimento: ev.preenchimento, enq: ev.enq, cor: ev.cor, som: ev.som,
    resolucao: ev.resolucao, exportar: ev.exportar }, semDerivados);
  let estadoBase = null, restaurando = false, relogioGesto = null;
  // grava o passo: o estado de antes vai para o histórico
  function confirmar() {
    clearTimeout(relogioGesto); relogioGesto = null;
    const s = copia();
    if (estadoBase == null || restaurando) { estadoBase = s; return; }
    if (s === estadoBase) return;
    ev.historico.push(estadoBase);
    if (ev.historico.length > 300) ev.historico.shift();
    ev.refazer = [];
    estadoBase = s;
    atualizarBotoes();
  }
  // deslizantes e arrastes: espera o gesto terminar (0,7 s parado) para gravar um passo
  function confirmarDepois() {
    clearTimeout(relogioGesto);
    relogioGesto = setTimeout(confirmar, 700);
    $("av-desfazer").disabled = false;
  }
  function guardar() { confirmar(); }                 // antes de uma operação: fecha o passo anterior
  function zerarHistorico() { ev.historico = []; ev.refazer = []; estadoBase = copia(); clearTimeout(relogioGesto); }
  function restaurar(txt) {
    const d = JSON.parse(txt);
    ev.v1 = d.v1; ev.v2 = d.v2; ev.tx = d.tx || []; ev.a2 = d.a2 || []; ev.fx = d.fx || []; ev.marcadores = d.m;
    if (d.formato) {
      ev.formato = d.formato; ev.preenchimento = d.preenchimento; ev.enq = d.enq;
      ev.cor = { ...corZerada(), ...d.cor }; ev.som = { ...ev.som, ...d.som };
      ev.resolucao = d.resolucao; ev.exportar = { ...EXPORT_PADRAO, ...d.exportar };
    }
    ev.sel = new Set([...ev.sel].filter((id) => achar(id)));
    sincronizarControles();
  }
  // depois de desfazer/abrir: botões e deslizantes mostram o estado atual
  function sincronizarControles() {
    document.querySelectorAll("#av-formatos button").forEach((b) => b.classList.toggle("ativo", b.dataset.formato === ev.formato));
    $("av-preenchimento").querySelectorAll(".pilula").forEach((b) => b.classList.toggle("ativa", b.dataset.valor === ev.preenchimento));
    $("av-resolucao").querySelectorAll(".pilula").forEach((b) => b.classList.toggle("ativa", b.dataset.valor === ev.resolucao));
    $("av-bloco-enquadrar").hidden = ev.formato === "original";
    $("av-zoom-linha").hidden = ev.preenchimento === "desfocar";
    $("av-centralizar").hidden = ev.preenchimento === "desfocar";
    $("av-zoom").value = ev.enq.zoom;
    $("av-zoom-valor").textContent = `${ev.enq.zoom.toFixed(1).replace(".", ",")}×`;
    aplicarCor();
    if (abaAtual === "cor") desenharCorAvancada();
    desenharSom();
    if (!popExp.hidden) desenharExportar();
  }
  function passo(de, para) {
    confirmar();
    if (!de.length) return;
    para.push(estadoBase);
    estadoBase = de.pop();
    restaurando = true;
    try { restaurar(estadoBase); depoisDeMudar(); } finally { restaurando = false; }
    estadoBase = copia();
    atualizarBotoes();
  }
  function desfazer() { passo(ev.historico, ev.refazer); }
  function refazerOp() { passo(ev.refazer, ev.historico); }

  // corta um clipe no segundo t da sequência: muda o clipe (lado esquerdo) e devolve o lado direito
  function partir(c, inicio, t) {
    const corte = t - inicio, resto = dur(c) - corte;
    const dir = { ...c, id: novoId(), transicao: null, kf: (c.kf || []).map((q) => ({ ...q })),
                  curva: c.curva ? c.curva.map((q) => ({ ...q })) : undefined,
                  anim: c.anim?.saida ? { saida: { ...c.anim.saida } } : undefined };
    if (c.anim) { if (c.anim.entrada) c.anim = { entrada: c.anim.entrada }; else delete c.anim; }
    // os pontos de animação se dividem junto: cada pedaço fica com os seus (e a animação continua igual)
    const campos = camposKf(c);
    recortarKf(c, 0, corte, campos); recortarKf(dir, corte, resto, campos);
    if (c.congelado) { c.congelado = corte; dir.congelado = resto; }
    else if (ehFoto(c)) { c.fim = c.ini + corte; dir.fim = dir.ini + resto; }
    else { const s = tempoFonte(c, 0, corte); c.fim = s; dir.ini = s; }
    // aparecer suave fica só no começo, sumir suave só no fim
    if (c.fade_out) { c.fade_out = 0; } if (dir.fade_in) dir.fade_in = 0;
    if (c.afade_out) { c.afade_out = 0; } if (dir.afade_in) dir.afade_in = 0;
    return dir;
  }

  // S: divide na agulha (os clipes escolhidos que ela atravessa; sem escolha, o do Vídeo 1)
  function dividir() {
    const t = ev.T;
    const p = clipeEm(t);
    const cruza1 = (q) => t - q.a >= MINIMO && q.b - t >= MINIMO;
    const cruza2 = (o) => t - o.inicio >= MINIMO && o.inicio + dur(o) - t >= MINIMO;
    let alvos = [
      ...posicoes().filter((q) => ev.sel.has(q.c.id) && cruza1(q)).map((q) => ({ faixa: "v1", q })),
      ...livres().filter((o) => ev.sel.has(o.id) && cruza2(o)).map((o) => ({ faixa: faixaDe(o.id), o })),
    ];
    if (!alvos.length && p && cruza1(p)) alvos = [{ faixa: "v1", q: p }];   // sem escolha: o clipe do Vídeo 1
    if (!alvos.length) return status("Leve a agulha para dentro de um clipe (longe das bordas) para dividir.");
    guardar();
    const novos = [];
    alvos.forEach((a) => {
      if (a.faixa === "v1") {
        const dir = partir(a.q.c, a.q.a, t);
        ev.v1.splice(ev.v1.indexOf(a.q.c) + 1, 0, dir);
        novos.push(dir.id);
      } else {
        const dir = partir(a.o, a.o.inicio, t);
        dir.inicio = t;
        camada(a.faixa).push(dir);
        novos.push(dir.id);
      }
    });
    ev.sel = new Set(novos);
    depoisDeMudar();
  }

  // Delete: remove os escolhidos (no Vídeo 1, o que vem depois "fecha o buraco")
  function remover() {
    if (!ev.sel.size) return status("Escolha um ou mais clipes para remover.");
    guardar();
    const ps = posicoes().filter((p) => ev.sel.has(p.c.id)).reverse();   // de trás para frente
    ps.forEach((p) => empurrarSobreposicoes(p.b - 0.001, -dur(p.c)));
    ev.v1 = ev.v1.filter((c) => !ev.sel.has(c.id));
    ev.v2 = ev.v2.filter((c) => !ev.sel.has(c.id));
    ev.tx = ev.tx.filter((c) => !ev.sel.has(c.id));
    ev.a2 = ev.a2.filter((c) => !ev.sel.has(c.id));
    ev.fx = ev.fx.filter((c) => !ev.sel.has(c.id));
    const n = ev.sel.size;
    ev.sel.clear();
    ev.T = Math.min(ev.T, total());
    depoisDeMudar();
    status(n > 1 ? `${n} clipes removidos.` : "Clipe removido.");
    if (!ev.v1.length) status("O Vídeo 1 ficou vazio: use a aba Mídia (＋ no fim) ou Ctrl+Z.", true);
  }

  // [ e ]: corta tudo do Vídeo 1 antes/depois da agulha
  function cortarLado(lado) {
    const t = ev.T, T = total();
    if ((lado === "antes" && t < MINIMO) || (lado === "depois" && T - t < MINIMO)) return;
    guardar();
    const novo = [];
    posicoes().forEach(({ c, a, b }) => {
      if (lado === "antes") {
        if (b <= t) return;
        if (a < t) { const dir = partir({ ...c }, a, t); novo.push(dir); } else novo.push(c);
      } else {
        if (a >= t) return;
        if (b > t) { const esq = { ...c }; partir(esq, a, t); novo.push(esq); } else novo.push(c);
      }
    });
    ev.v1 = novo.filter((c) => dur(c) >= 0.02);
    if (ev.v1[0]) ev.v1[0].transicao = null;
    if (lado === "antes") {
      livres().forEach((o) => {                     // tudo anda para trás junto com a imagem
        const fimO = o.inicio + dur(o);
        if (fimO <= t) o.fim = o.ini;               // some
        else if (o.inicio < t) { const dir = partir({ ...o }, o.inicio, t); Object.assign(o, dir, { id: o.id, inicio: 0 }); }
        else o.inicio -= t;
      });
      ev.v2 = ev.v2.filter((o) => dur(o) >= 0.02);
      ev.tx = ev.tx.filter((o) => dur(o) >= 0.02);
      ev.a2 = ev.a2.filter((o) => dur(o) >= 0.02);
      ev.fx = ev.fx.filter((o) => dur(o) >= 0.02);
      ev.marcadores = ev.marcadores.filter((m) => m.t >= t).map((m) => ({ ...m, t: m.t - t, ...(m.fim != null ? { fim: m.fim - t } : {}) }));
      ev.T = 0;
    } else {
      ev.v2 = ev.v2.filter((o) => o.inicio < t - 0.02);
      ev.tx = ev.tx.filter((o) => o.inicio < t - 0.02);
      ev.a2 = ev.a2.filter((o) => o.inicio < t - 0.02);
      ev.fx = ev.fx.filter((o) => o.inicio < t - 0.02);
      ev.marcadores = ev.marcadores.filter((m) => m.t <= t);
    }
    depoisDeMudar();
    irPara(ev.T);
  }

  // F: congela o quadro da agulha por 2 s (entra no meio do clipe, que é dividido)
  function congelar() {
    const t = ev.T;
    const p = clipeEm(t);
    if (!p) return;
    if (p.c.congelado || ehFoto(p.c)) return status("Leve a agulha para um trecho de vídeo para congelar o quadro.");
    guardar();
    const quadro = Math.min(tempoFonte(p.c, p.a, t), limiteFonte(p.c) - 0.05);
    const gelo = { id: novoId(), fonte: p.c.fonte, ini: quadro, fim: quadro, congelado: 2, vel: 1, transicao: null };
    let idx;
    if (t - p.a < MINIMO) idx = p.i;                       // bem no começo: antes do clipe
    else if (p.b - t < MINIMO) idx = p.i + 1;              // bem no fim: depois
    else { ev.v1.splice(p.i + 1, 0, partir(p.c, p.a, t)); idx = p.i + 1; }
    ev.v1.splice(idx, 0, gelo);
    empurrarSobreposicoes(t, 2);
    ev.sel = new Set([gelo.id]);
    depoisDeMudar();
    status("Quadro congelado por 2 s. Arraste a borda (ou use a aba Clipe) para mudar a duração.");
  }

  /* ----------------------------------------------- a janelinha de transição */
  const pop = document.createElement("div");
  pop.className = "av-pop";
  pop.hidden = true;
  document.body.appendChild(pop);
  let popIndice = -1;
  function abrirTransicao(i, ancora) {
    popIndice = i;
    desenharPop();
    pop.hidden = false;
    const r = ancora.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = `${limitar(r.left + r.width / 2 - w / 2, 10, innerWidth - w - 10)}px`;
    pop.style.top = `${Math.max(10, r.top - h - 10)}px`;
  }
  function fecharPop() { pop.hidden = true; popIndice = -1; cancelAnimationFrame(miniAnim); }
  let popGrupo = "todas";

  /* ---- miniaturas do seletor: o último quadro do clipe que sai e o primeiro do que entra (tirados da
     tira da linha do tempo), misturados com as mesmas contas do FFmpeg. Parada no meio; anima ao passar o mouse. */
  const MINI_W = 84, MINI_H = 48;
  const imagensMini = new Map();
  let miniAnim = 0;
  function carregarImagem(url) {
    if (!imagensMini.has(url)) imagensMini.set(url, new Promise((ok) => {
      const im = new Image(); im.crossOrigin = "anonymous";
      im.onload = () => ok(im); im.onerror = () => ok(null); im.src = url;
    }));
    return imagensMini.get(url);
  }
  function quadroFalso(quente) {                 // sem imagem do clipe: dois quadros de exemplo
    const cv = document.createElement("canvas"); cv.width = MINI_W; cv.height = MINI_H;
    const g = cv.getContext("2d");
    const fundo = g.createLinearGradient(0, 0, MINI_W, MINI_H);
    fundo.addColorStop(0, quente ? "#e2c48a" : "#1d3550"); fundo.addColorStop(1, quente ? "#8a5a2b" : "#0b1520");
    g.fillStyle = fundo; g.fillRect(0, 0, MINI_W, MINI_H);
    g.fillStyle = quente ? "rgba(255,244,214,.9)" : "rgba(160,205,235,.85)";
    g.beginPath();
    if (quente) g.arc(MINI_W * 0.68, MINI_H * 0.4, MINI_H * 0.2, 0, 7);
    else { g.moveTo(0, MINI_H); g.lineTo(MINI_W * 0.35, MINI_H * 0.45); g.lineTo(MINI_W * 0.6, MINI_H * 0.75); g.lineTo(MINI_W * 0.78, MINI_H * 0.55); g.lineTo(MINI_W, MINI_H); }
    g.fill();
    return g.getImageData(0, 0, MINI_W, MINI_H).data;
  }
  async function quadroDoClipe(c, noFim) {
    const f = fonte(c);
    try {
      if (!f || f.info?.so_audio) return null;
      const cv = document.createElement("canvas"); cv.width = MINI_W; cv.height = MINI_H;
      const g = cv.getContext("2d");
      const capa = (w, h) => { const e = Math.max(MINI_W / w, MINI_H / h); return [(MINI_W - w * e) / 2, (MINI_H - h * e) / 2, w * e, h * e]; };
      if (f.info?.imagem) {
        const im = await carregarImagem(f.url); if (!im) return null;
        g.drawImage(im, ...capa(im.naturalWidth, im.naturalHeight));
      } else {
        if (!f.tira || !f.info?.duracao) return null;
        const im = await carregarImagem(f.tira); if (!im) return null;
        const n = 40, lw = im.naturalWidth / n, t = c.congelado ? c.ini : noFim ? Math.max(c.ini, c.fim - 0.05) : c.ini;
        const k = limitar(Math.floor((t / f.info.duracao) * n), 0, n - 1);
        g.drawImage(im, k * lw, 0, lw, im.naturalHeight, ...capa(lw, im.naturalHeight));
      }
      return g.getImageData(0, 0, MINI_W, MINI_H).data;   // pode falhar (imagem de outra origem): fica o exemplo
    } catch { return null; }
  }
  async function miniaturasTransicao(c) {
    const meu = popIndice;
    const telas = [...pop.querySelectorAll(".av-pop-tipos button")];
    if (!window.GGXfade || !telas.length) return;
    let A = quadroFalso(true), B = quadroFalso(false);
    const desenha = (b, P) => {
      const cv = b.querySelector("canvas"), g = cv.getContext("2d");
      const img = g.createImageData(MINI_W, MINI_H);
      GGXfade.desenhar(b.dataset.tipo, A, B, img.data, MINI_W, MINI_H, P);
      g.putImageData(img, 0, 0);
    };
    const todas = () => telas.forEach((b) => desenha(b, 0.45));
    todas();                                            // na hora, com os quadros de exemplo
    // corte no meio da mesma tomada: os dois quadros são quase iguais e a miniatura não mostraria nada
    const ant = ev.v1[meu - 1];
    const mesmaTomada = ant && ant.fonte === c.fonte && Math.abs(c.ini - ant.fim) < 1.5;
    const [qa, qb] = mesmaTomada ? [null, null] : await Promise.all([quadroDoClipe(ant, true), quadroDoClipe(c, false)]);
    if (popIndice !== meu || pop.hidden) return;
    if (qa) A = qa;
    if (qb) B = qb;
    if (qa || qb) todas();
    telas.forEach((b) => {
      b.addEventListener("pointerenter", () => {
        cancelAnimationFrame(miniAnim);
        const t0 = performance.now();
        const passo = (agora) => {
          const u = ((agora - t0) % 1700) / 1700;           // 0,2 s parado em cada ponta
          desenha(b, 1 - limitar((u - 0.12) / 0.76, 0, 1));
          miniAnim = requestAnimationFrame(passo);
        };
        miniAnim = requestAnimationFrame(passo);
      });
      b.addEventListener("pointerleave", () => { cancelAnimationFrame(miniAnim); desenha(b, 0.45); });
    });
  }
  function desenharPop() {
    const c = ev.v1[popIndice];
    if (!c) return fecharPop();
    const t = c.transicao;
    const maximo = Math.max(0.1, Math.min(3, dur(ev.v1[popIndice - 1]) - 0.05, dur(c) - 0.05));
    const grupo = GRUPOS_TRANSICAO.some((g) => g[0] === popGrupo) ? popGrupo : "todas";
    const visiveis = GRUPOS_TRANSICAO.filter((g) => grupo === "todas" || g[0] === grupo);
    pop.innerHTML = `
      <button type="button" class="av-pop-fechar" title="Fechar (Esc)" aria-label="Fechar">×</button>
      <p class="av-pop-titulo">Transição <span>entre o clipe ${popIndice} e o ${popIndice + 1}</span>
        <em class="av-pop-atual">${t ? `${nomeTransicao(t.tipo)}` : "corte seco"}</em></p>
      <div class="av-pop-grupos" role="tablist">${[["todas", "Todas"], ...GRUPOS_TRANSICAO.map((g) => [g[0], g[1]])].map(([id, nome]) =>
        `<button type="button" data-grupo="${id}" class="${grupo === id ? "ativo" : ""}">${nome}</button>`).join("")}</div>
      <div class="av-pop-tipos">${visiveis.map(([, nome, lista]) => `
        ${grupo === "todas" ? `<p class="av-pop-secao">${nome}</p>` : ""}
        ${lista.map(([id, rot]) => `<button type="button" data-tipo="${id}" class="${t?.tipo === id ? "ativo" : ""}">
          <canvas width="${MINI_W}" height="${MINI_H}"></canvas><span>${rot}</span></button>`).join("")}`).join("")}</div>
      <div class="av-deslizante"><label>Duração</label>
        <input type="range" min="0.1" max="${maximo.toFixed(2)}" step="0.05" value="${t ? t.dur : Math.min(0.8, maximo)}">
        <output>${(t ? t.dur : Math.min(0.8, maximo)).toFixed(2).replace(".", ",")} s</output></div>
      <div class="av-pop-acoes">
        <button type="button" class="botao-pequeno" data-acao="ver">▶ Ver</button>
        <button type="button" class="botao-pequeno" data-acao="todos">Usar em todos os cortes</button>
        <button type="button" class="botao-pequeno perigo" data-acao="tirar" ${t ? "" : "disabled"}>Corte seco</button>
      </div>`;
    pop.querySelector(".av-pop-fechar").addEventListener("click", fecharPop);
    pop.querySelectorAll("[data-grupo]").forEach((b) => b.addEventListener("click", () => { popGrupo = b.dataset.grupo; desenharPop(); }));
    miniaturasTransicao(c);
    const ativa = pop.querySelector(".av-pop-tipos button.ativo");
    if (ativa) ativa.scrollIntoView({ block: "nearest" });
    const faixa = pop.querySelector("input");
    pop.querySelectorAll("[data-tipo]").forEach((b) => b.addEventListener("click", () => {
      guardar();
      c.transicao = { tipo: b.dataset.tipo, dur: Number(faixa.value) };
      depoisDeMudar(); desenharPop();
    }));
    let guardou = false;
    faixa.addEventListener("input", () => {
      pop.querySelector("output").textContent = `${Number(faixa.value).toFixed(2).replace(".", ",")} s`;
      if (!c.transicao) return;
      if (!guardou) { guardar(); guardou = true; }
      c.transicao.dur = Number(faixa.value);
      depoisDeMudar();
    });
    faixa.addEventListener("change", () => (guardou = false));
    pop.querySelector('[data-acao="ver"]').addEventListener("click", () => {
      const p = posicoes()[popIndice];
      irPara(Math.max(0, p.a - 1)); tocar();
    });
    pop.querySelector('[data-acao="todos"]').addEventListener("click", () => {
      const modelo = c.transicao || { tipo: "fade", dur: Number(faixa.value) };
      guardar();
      ev.v1.forEach((x, i) => { if (i > 0) x.transicao = { ...modelo }; });
      depoisDeMudar(); desenharPop();
      status(`${nomeTransicao(modelo.tipo)} em todos os ${ev.v1.length - 1} cortes.`);
    });
    pop.querySelector('[data-acao="tirar"]').addEventListener("click", () => {
      guardar(); c.transicao = null; depoisDeMudar(); desenharPop();
    });
  }
  document.addEventListener("pointerdown", (e) => {
    if (!pop.hidden && !pop.contains(e.target) && !e.target.closest(".av-trans, .av-junta-t")) fecharPop();
  });

  // copiar / recortar / colar / duplicar
  const clonar = (c) => JSON.parse(JSON.stringify(c));
  function copiar() {
    const v1 = ev.v1.filter((c) => ev.sel.has(c.id)).map(clonar);
    const v2 = ev.v2.filter((c) => ev.sel.has(c.id)).map(clonar);
    const tx = ev.tx.filter((c) => ev.sel.has(c.id)).map(clonar);
    const a2 = ev.a2.filter((c) => ev.sel.has(c.id)).map(clonar);
    const fx = ev.fx.filter((c) => ev.sel.has(c.id)).map(clonar);
    if (!v1.length && !v2.length && !tx.length && !a2.length && !fx.length) return false;
    const soltos = [...v2, ...tx, ...a2, ...fx];
    const menor = soltos.length ? Math.min(...soltos.map((o) => o.inicio)) : 0;
    soltos.forEach((o) => (o.inicio -= menor));    // guarda a distância entre eles
    ev.area = { v1, v2, tx, a2, fx };
    const n = v1.length + soltos.length;
    status(`${n === 1 ? "1 clipe copiado" : `${n} clipes copiados`}. Ctrl+V cola na agulha.`);
    return true;
  }
  function colar() {
    if (!ev.area) return status("Nada copiado ainda: escolha clipes e aperte Ctrl+C.");
    guardar();
    const novos = [];
    if (ev.area.v1.length) {
      // entra na agulha: se ela estiver no meio de um clipe, ele é dividido
      const t = ev.T;
      let idx = ev.v1.length;
      for (const q of posicoes()) {
        if (t <= q.a + 0.001) { idx = q.i; break; }
        if (t < q.b - 0.001) {
          ev.v1.splice(q.i + 1, 0, partir(q.c, q.a, t));
          idx = q.i + 1;
          break;
        }
      }
      const entra = ev.area.v1.map((c) => ({ ...clonar(c), id: novoId() }));
      ev.v1.splice(idx, 0, ...entra);
      const soma = entra.reduce((s, c) => s + dur(c), 0);
      empurrarSobreposicoes(t, soma);
      novos.push(...entra.map((c) => c.id));
    }
    [["v2", ev.v2], ["tx", ev.tx], ["a2", ev.a2], ["fx", ev.fx]].forEach(([k, lista]) => (ev.area[k] || []).forEach((o) => {
      const n = { ...clonar(o), id: novoId(), inicio: ev.T + o.inicio };
      lista.push(n);
      novos.push(n.id);
    }));
    ev.sel = new Set(novos);
    depoisDeMudar();
  }
  function duplicar() {
    const escolhidos1 = ev.v1.filter((c) => ev.sel.has(c.id));
    const escolhidos2 = livres().filter((c) => ev.sel.has(c.id));
    if (!escolhidos1.length && !escolhidos2.length) return status("Escolha um ou mais clipes para duplicar.");
    guardar();
    const novos = [];
    if (escolhidos1.length) {                       // as cópias entram logo depois do último escolhido
      const ultimo = Math.max(...escolhidos1.map((c) => ev.v1.indexOf(c)));
      const fimUltimo = posicoes()[ultimo].b;
      const copias = escolhidos1.map((c) => ({ ...clonar(c), id: novoId() }));
      ev.v1.splice(ultimo + 1, 0, ...copias);
      empurrarSobreposicoes(fimUltimo, copias.reduce((s, c) => s + dur(c), 0));
      novos.push(...copias.map((c) => c.id));
    }
    escolhidos2.forEach((o) => {
      const n = { ...clonar(o), id: novoId(), inicio: o.inicio + dur(o) };
      camada(faixaDe(o.id)).push(n);
      novos.push(n.id);
    });
    ev.sel = new Set(novos);
    depoisDeMudar();
  }

  $("av-dividir").addEventListener("click", dividir);
  $("av-remover").addEventListener("click", remover);
  $("av-duplicar").addEventListener("click", duplicar);
  $("av-antes").addEventListener("click", () => cortarLado("antes"));
  $("av-depois").addEventListener("click", () => cortarLado("depois"));
  $("av-marcador").addEventListener("click", adicionarMarcador);
  $("av-momentos").addEventListener("click", marcarMomentos);
  $("av-congelar").addEventListener("click", congelar);
  $("av-desfazer").addEventListener("click", desfazer);
  $("av-refazer").addEventListener("click", refazerOp);

  function atualizarBotoes() {
    $("av-desfazer").disabled = !ev.historico.length && !relogioGesto;
    $("av-refazer").disabled = !ev.refazer.length;
    $("av-remover").disabled = !ev.sel.size;
    $("av-duplicar").disabled = !ev.sel.size;
  }

  /* ============================================= inspetor (aba Clipe) */
  function campoTempo(rotulo, valor, aoMudar, desligado = false) {
    const l = document.createElement("label");
    l.className = "av-campo";
    l.innerHTML = `<span>${rotulo}</span><input type="text" spellcheck="false" ${desligado ? "disabled" : ""}>`;
    const inp = l.querySelector("input");
    inp.value = relogio(valor).replace(".", ",");
    const aplicar = () => {
      const t = lerTempo(inp.value);
      if (isNaN(t)) { inp.value = relogio(valor).replace(".", ","); return; }
      if (Math.abs(t - valor) < 0.001) return;
      guardar();
      aoMudar(t);
      depoisDeMudar();
    };
    inp.addEventListener("change", aplicar);
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); inp.blur(); }
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const passo = (e.shiftKey ? 1 : 0.1) * (e.key === "ArrowUp" ? 1 : -1);
        inp.value = relogio(Math.max(0, (lerTempo(inp.value) || 0) + passo)).replace(".", ",");
        aplicar();
      }
    });
    return l;
  }
  function deslizante(rotulo, valor, min, max, passo, formatar, aoMudar) {
    const linha = document.createElement("div");
    linha.className = "av-deslizante";
    linha.innerHTML = `<label>${rotulo}</label><input type="range" min="${min}" max="${max}" step="${passo}"><output></output>`;
    const inp = linha.querySelector("input"), out = linha.querySelector("output");
    inp.value = valor; out.textContent = formatar(valor);
    let guardou = false;
    inp.addEventListener("input", () => {
      if (!guardou) { guardar(); guardou = true; }
      aoMudar(Number(inp.value)); out.textContent = formatar(Number(inp.value));
      posicionarSobre(); marcarMudanca();
    });
    inp.addEventListener("change", () => (guardou = false));
    return linha;
  }

  function desenharInspetor(soValores = false) {
    if (abaAtual !== "clipe") return;
    const box = $("av-inspetor");
    if (soValores) {                               // arrastando no palco: só atualiza os números
      box.querySelectorAll("[data-ao-vivo]").forEach((el) => el.dispatchEvent(new Event("atualizar")));
      return;
    }
    box.innerHTML = "";
    const ids = [...ev.sel].filter((id) => achar(id));
    if (!ids.length) {
      box.innerHTML = `<p class="av-insp-titulo">Nenhum clipe escolhido</p>
        <p class="av-insp-sub">Clique num clipe da linha do tempo. Ctrl+clique soma, Shift+clique escolhe um intervalo,
        e arrastar no vazio desenha um laço.</p>
        <p class="rotulo">Atalhos <button class="link" type="button" onclick="document.getElementById('av-btn-atalhos').click()">mudar teclas</button></p>
        <ul class="av-atalhos">
          <li><kbd>Espaço</kbd> tocar · <kbd>←</kbd><kbd>→</kbd> um quadro · <kbd>Shift</kbd> 1 s</li>
          <li>Segure <kbd>A</kbd> / <kbd>D</kbd> para andar para trás / frente · <kbd>S</kbd> corta ali</li>
          <li><kbd>S</kbd> dividir · <kbd>Del</kbd> remover · <kbd>[</kbd> <kbd>]</kbd> cortar antes/depois</li>
          <li><kbd>Ctrl C</kbd> copiar · <kbd>Ctrl X</kbd> recortar · <kbd>Ctrl V</kbd> colar · <kbd>Ctrl D</kbd> duplicar</li>
          <li><kbd>Ctrl A</kbd> tudo · <kbd>Esc</kbd> nada · <kbd>Ctrl Z</kbd> desfazer</li>
          <li><kbd>M</kbd> marcador · <kbd>,</kbd> <kbd>.</kbd> pular entre marcadores · <kbd>N</kbd> ímã</li>
          <li><kbd>F</kbd> congelar quadro · <kbd>T</kbd> transição no corte mais perto · clique no ◇ entre dois clipes</li>
          <li>Arrastar um clipe do Vídeo 1 muda a ordem · <kbd>Ctrl</kbd>+roda aproxima a linha</li>
        </ul>`;
      if (ev.marcadores.length) {
        const t = document.createElement("p");
        t.className = "rotulo"; t.style.marginTop = "14px"; t.textContent = "Marcadores";
        const ul = document.createElement("ul");
        ul.className = "av-lista-marcas";
        ev.marcadores.forEach((m) => {
          const li = document.createElement("li");
          li.innerHTML = `<span>${relogio(m.t)}</span>`;
          li.append(m.nome || "sem nome");
          li.addEventListener("click", () => irPara(m.t));
          ul.appendChild(li);
        });
        box.append(t, ul);
      }
      return;
    }
    if (ids.length > 1) {
      const soma = ids.reduce((s, id) => s + dur(achar(id)), 0);
      box.innerHTML = `<p class="av-insp-titulo">${ids.length} clipes escolhidos</p>
        <p class="av-insp-sub">${relogio(soma)} no total. Arraste para mudar a ordem, ou use os botões.</p>`;
      box.appendChild(botoesClipe());
      return;
    }
    const c = achar(ids[0]), faixa = faixaDe(c.id), foto = ehFoto(c);
    if (faixa === "tx") return inspetorTexto(box, c);
    if (faixa === "a2") return inspetorMusica(box, c);
    if (faixa === "fx") return inspetorRegiao(box, c);
    const t = document.createElement("p");
    t.className = "av-insp-titulo"; t.textContent = nomeDoClipe(c);
    const sub = document.createElement("p");
    sub.className = "av-insp-sub";
    const campos = document.createElement("div");
    campos.className = "av-campos";
    if (faixa === "v1") {
      const p = posicoes().find((q) => q.c.id === c.id);
      sub.textContent = `Vídeo 1 · clipe ${p.i + 1} de ${ev.v1.length} · começa em ${relogio(p.a)}${foto ? " · foto" : ""}`;
      if (c.congelado) {
        sub.textContent += " · quadro congelado";
        campos.append(
          campoTempo("Quadro de", c.ini, (v) => (c.ini = c.fim = limitar(v, 0, limiteFonte(c) - 0.05))),
          campoTempo("Duração", dur(c), (v) => (c.congelado = limitar(v, MINIMO, 600))));
        box.append(t, sub, campos);
      } else {
        if (!foto) {
          campos.append(
            campoTempo("Início na fonte", c.ini, (v) => (c.ini = limitar(v, 0, c.fim - MINIMO))),
            campoTempo("Fim na fonte", c.fim, (v) => (c.fim = limitar(v, c.ini + MINIMO, limiteFonte(c)))));
        }
        campos.append(campoTempo("Duração", dur(c), (v) => (c.fim = limitar(c.ini + v * vel(c), c.ini + MINIMO, limiteFonte(c)))));
        box.append(t, sub, campos);
        if (!foto) box.append(seletorVelocidade(c, true), blocoReverso(c));
      }
      if (p.i > 0) box.append(seletorTransicao(c, p.i));
      const luz = document.createElement("div");
      luz.className = "av-ajustes";
      const seg = (v) => (v ? `${v.toFixed(1).replace(".", ",")} s` : "—");
      luz.append(
        deslizante("Aparecer do preto", c.fade_in || 0, 0, Math.min(5, dur(c) / 2), 0.1, seg, (v) => { c.fade_in = v; c.afade_in = v; }),
        deslizante("Sumir no preto", c.fade_out || 0, 0, Math.min(5, dur(c) / 2), 0.1, seg, (v) => { c.fade_out = v; c.afade_out = v; }),
        deslizante("Visível", c.opacidade ?? 1, 0, 1, 0.01, (v) => `${Math.round(v * 100)}%`, (v) => (c.opacidade = v)));
      box.append(luz);
      if (!foto && !c.congelado) box.append(blocoEstabilizar(c));
      box.append(blocoEntradaSaida(c, p));
      box.append(blocoAnimacaoV1(c, p));
      box.append(blocoCamera(c));
      if (!foto && !c.congelado) box.append(blocoIaRostos(c));
      if (temSom(c) && !c.congelado) box.append(blocoSomClipe(c));
    } else {
      sub.textContent = `Sobreposição${foto ? " · foto" : " · vídeo (sem som nesta versão)"}`;
      campos.append(
        campoTempo("Começa em", c.inicio, (v) => (c.inicio = limitar(v, 0, Math.max(0, total() - MINIMO)))),
        campoTempo("Duração", dur(c), (v) => (c.fim = limitar(c.ini + v * vel(c), c.ini + MINIMO, limiteFonte(c)))));
      if (!foto) campos.append(campoTempo("Início na fonte", c.ini, (v) => { const d = c.fim - c.ini; c.ini = limitar(v, 0, limiteFonte(c) - MINIMO); c.fim = Math.min(limiteFonte(c), c.ini + d); }));
      box.append(t, sub, campos);
      if (!foto) box.append(seletorVelocidade(c), blocoReverso(c));
      if (temSom(c)) {
        const ss = document.createElement("div");
        ss.className = "av-ajustes";
        ss.append(deslizante("Som do vídeo", c.som || 0, 0, 2, 0.01, (v) => v ? `${Math.round(v * 100)}%` : "mudo", (v) => (c.som = v)));
        box.append(ss, blocoLimpeza(c), blocoEfeitoVoz(c));
      }
      const ajustes = document.createElement("div");
      ajustes.className = "av-ajustes";
      const pct = (v) => `${Math.round(v * 100)}%`;
      const lx = deslizante("Horizontal", c.x, -0.2, 1.2, 0.005, pct, (v) => (c.x = v));
      const ly = deslizante("Vertical", c.y, -0.2, 1.2, 0.005, pct, (v) => (c.y = v));
      const le = deslizante("Tamanho", c.escala, 0.03, 1.5, 0.005, pct, (v) => (c.escala = v));
      const lo = deslizante("Opacidade", c.opacidade, 0, 1, 0.01, pct, (v) => (c.opacidade = v));
      const graus = (v) => `${Math.round(v)}°`;
      const lr = deslizante("Girar", c.rot || 0, -180, 180, 1, graus, (v) => (c.rot = v));
      [[lx, "x", pct], [ly, "y", pct], [le, "escala", pct], [lo, "opacidade", pct], [lr, "rot", graus]].forEach(([el, k, fmt]) => {
        el.dataset.aoVivo = "1";
        el.addEventListener("atualizar", () => { el.querySelector("input").value = c[k] || 0; el.querySelector("output").textContent = fmt(c[k] || 0); });
      });
      ajustes.append(lx, ly, le, lo, lr);
      const rp = document.createElement("p");
      rp.className = "rotulo"; rp.style.marginTop = "10px"; rp.textContent = "Lugar rápido";
      const grade = document.createElement("div");
      grade.className = "av-posicoes";
      const m = 0.04;                                // margem de 4% nas bordas
      [0, 1, 2].forEach((linhaI) => [0, 1, 2].forEach((col) => {
        const b = document.createElement("button");
        b.type = "button";
        b.title = ["em cima", "no meio", "embaixo"][linhaI] + ", " + ["à esquerda", "no centro", "à direita"][col];
        b.addEventListener("click", () => {
          guardar();
          const info = fonte(c).info, pw = palco.clientWidth, ph = palco.clientHeight;
          const w = c.escala, h = (c.escala * pw * info.altura / info.largura) / ph;
          c.x = [m + w / 2, 0.5, 1 - m - w / 2][col];
          c.y = [m + h / 2, 0.5, 1 - m - h / 2][linhaI];
          posicionarSobre(); marcarMudanca(); desenharInspetor();
        });
        grade.appendChild(b);
      }));
      box.append(ajustes, rp, grade, blocoMovimento(c));
      if (!foto) box.append(blocoIaSobre(c));
      box.append(blocoSeguir(c));
      // aparecer/sumir suave e moldura
      const ef = document.createElement("div");
      ef.className = "av-ajustes";
      const seg = (v) => `${v.toFixed(1).replace(".", ",")} s`;
      ef.append(
        deslizante("Aparecer", c.fade_in || 0, 0, Math.min(3, dur(c) / 2), 0.1, seg, (v) => (c.fade_in = v)),
        deslizante("Sumir", c.fade_out || 0, 0, Math.min(3, dur(c) / 2), 0.1, seg, (v) => (c.fade_out = v)),
        deslizante("Moldura", c.borda?.largura || 0, 0, 0.06, 0.002, (v) => v ? `${(v * 100).toFixed(1).replace(".", ",")}%` : "sem",
                   (v) => (c.borda = { cor: c.borda?.cor || "#FFFFFF", largura: v })));
      const corM = linhaCor("Cor da moldura", c.borda?.cor || "#FFFFFF", (v) => (c.borda = { largura: c.borda?.largura || 0.01, cor: v }));
      const ra = document.createElement("p");
      ra.className = "rotulo"; ra.style.marginTop = "10px"; ra.textContent = "Atalhos";
      const at = document.createElement("div");
      at.className = "av-insp-acoes";
      at.append(
        botao("Picture-in-Picture", () => aplicarPreset(c, "pip"), "Vídeo pequeno no canto, com moldura"),
        botao("Marca d'água", () => aplicarPreset(c, "marca"), "No canto, discreta, do começo ao fim"),
        botao("Tela cheia", () => aplicarPreset(c, "cheia"), "Cobrindo o vídeo inteiro"));
      box.append(blocoTelaVerde(c), blocoMascara(c));
      box.append(ef, corM, ra, at);
    }
    box.appendChild(botoesClipe());
  }

  /* ----------------------------------------------- som */
  const pctSom = (v) => v ? `${Math.round(v * 100)}%` : "mudo";
  const segs = (v) => v ? `${v.toFixed(1).replace(".", ",")} s` : "—";
  function blocoSomClipe(c) {
    const d = document.createElement("div");
    d.className = "av-bloco";
    const r = document.createElement("p");
    r.className = "rotulo"; r.textContent = "Som do clipe";
    const aj = document.createElement("div");
    aj.className = "av-ajustes"; aj.style.width = "100%";
    const vol = deslizante("Volume", c.vol ?? 1, 0, 2, 0.01, pctSom, (v) => (c.vol = v));
    const fi = deslizante("Aparecer", c.afade_in || 0, 0, Math.min(5, dur(c) / 2), 0.1, segs, (v) => (c.afade_in = v));
    const fo = deslizante("Sumir", c.afade_out || 0, 0, Math.min(5, dur(c) / 2), 0.1, segs, (v) => (c.afade_out = v));
    [vol, fi, fo].forEach((x) => x.querySelector("input").addEventListener("change", () => desenharLinha()));
    aj.append(vol, fi, fo);
    const mudo = grupoBotoes([[false, "♪ com som"], [true, "🔇 sem som"]], !!c.mudo, (v) => (c.mudo = v));
    d.append(r, mudo, aj, blocoLimpeza(c), blocoEfeitoVoz(c));
    return d;
  }
  // Fase K: tirar ruído e deixar a voz mais clara (afftdn + equalizador no FFmpeg)
  let somTeste = null;
  function blocoLimpeza(c) {
    const d = document.createElement("div");
    d.className = "av-limpeza";
    const r = document.createElement("p");
    r.className = "rotulo";
    r.innerHTML = `Limpar o som <span class="av-nota">chiado, ventilador, ruído de rua · ouça antes de exportar</span>`;
    const ruido = grupoBotoes([[0, "sem redução"], [1, "leve"], [2, "média"], [3, "forte"]], c.ruido || 0, (v) => (c.ruido = v));
    const voz = grupoBotoes([[false, "voz normal"], [true, "voz mais clara"]], !!c.voz, (v) => (c.voz = v));
    const zumbido = grupoBotoes([[false, "com zumbido"], [true, "tirar zumbido"]], !!c.zumbido, (v) => (c.zumbido = v));
    zumbido.title = "O “hum” grave de tomada, cabo ou lâmpada (60 Hz). Some sem mexer na voz.";
    const ouvir = (limpo) => async () => {
      somTeste?.pause();
      // a parte do clipe que está na agulha (ou o começo dele)
      const inicioSeq = faixaDe(c.id) === "v1" ? posicoes().find((p) => p.c.id === c.id).a : c.inicio;
      const u = limitar(ev.T - inicioSeq, 0, Math.max(0, dur(c) - 1));
      status(limpo ? "Preparando o trecho limpo…" : "Preparando o trecho original…");
      const r2 = await api?.edicao_ouvir_limpo?.(c.fonte, tempoFonte(c, 0, u), Math.min(8, dur(c) - u), limpo ? c.ruido || 0 : 0, limpo && !!c.voz, limpo && !!c.zumbido);
      if (!r2) return;
      if (r2.problema) return status(r2.problema.titulo, true);
      somTeste = new Audio(r2.url);
      somTeste.play().catch(() => {});
      status(limpo ? "Tocando 8 s COM a limpeza." : "Tocando 8 s SEM limpeza (para comparar).");
    };
    const ac = document.createElement("div");
    ac.className = "av-insp-acoes";
    ac.append(botao("▶ Ouvir limpo", ouvir(true), "8 segundos a partir da agulha, já com a limpeza"),
              botao("▶ Original", ouvir(false), "O mesmo trecho sem limpeza"),
              botao("■", () => somTeste?.pause(), "Parar"));
    d.append(r, ruido, voz, zumbido, ac);
    return d;
  }
  /* ---- Efeitos de voz (v2.4.1): o arquivo final usa os filtros de legendas/edicao.py (EFEITOS_VOZ).
     A prévia normal toca a voz sem efeito; "Ouvir com o efeito" gera 8 s exatos com o FFmpeg. */
  const EFEITOS_VOZ = [
    ["", "Nenhum", "∅"], ["robo", "Robô", "⚙"], ["grave", "Grave", "↓"], ["aguda", "Aguda", "↑"],
    ["monstro", "Monstro", "⇓"], ["eco", "Eco", "〰"], ["salao", "Salão", "⌂"], ["radio", "Rádio", "◫"],
    ["telefone", "Telefone", "☏"], ["megafone", "Megafone", "◁"], ["coral", "Coral", "≋"],
  ];
  function blocoEfeitoVoz(c) {
    const d = document.createElement("div");
    d.className = "av-efvoz";
    const atual = c.efeito_voz || "";
    d.innerHTML = `<p class="rotulo">Efeito de voz <span class="av-nota">${atual
      ? "a prévia toca sem o efeito · ouça com ele abaixo" : "robô, eco, rádio, voz grave ou aguda"}</span></p>
      <div class="av-efvoz-grade">${EFEITOS_VOZ.map(([id, nome, ic]) =>
        `<button type="button" data-ef="${id}" class="${atual === id ? "ativo" : ""}"><i>${ic}</i><span>${nome}</span></button>`).join("")}</div>`;
    const ouvir = async () => {
      somTeste?.pause();
      const inicioSeq = faixaDe(c.id) === "v1" ? posicoes().find((p) => p.c.id === c.id).a : c.inicio;
      const u = limitar(ev.T - inicioSeq, 0, Math.max(0, dur(c) - 1));
      status("Preparando 8 s com o efeito…");
      const r2 = await api?.edicao_ouvir_limpo?.(c.fonte, tempoFonte(c, 0, u), Math.min(8, dur(c) - u),
        c.ruido || 0, !!c.voz, !!c.zumbido, c.efeito_voz || null);
      if (!r2) return;
      if (r2.problema) return status(r2.problema.titulo, true);
      somTeste = new Audio(r2.url);
      somTeste.play().catch(() => {});
      status(`Tocando 8 s com o efeito “${EFEITOS_VOZ.find((x) => x[0] === (c.efeito_voz || ""))[1]}” (como vai sair no arquivo).`);
    };
    d.querySelectorAll("[data-ef]").forEach((b) => b.addEventListener("click", () => {
      guardar();
      if (b.dataset.ef) c.efeito_voz = b.dataset.ef; else delete c.efeito_voz;
      depoisDeMudar();
      if (b.dataset.ef) ouvir();                      // já toca para você ouvir como ficou
    }));
    if (atual) {
      const ac = document.createElement("div");
      ac.className = "av-insp-acoes";
      ac.append(botao("▶ Ouvir com o efeito", ouvir, "8 segundos a partir da agulha, já com o efeito"), botao("■", () => somTeste?.pause(), "Parar"));
      d.append(ac);
    }
    return d;
  }
  /* ---- Som de tudo: a mesma limpeza aplicada de uma vez em todos os clipes com fala (Vídeo 1,
     sobreposições com som e narrações). "Misto" quando os clipes estão diferentes. */
  function blocoLimpezaGeral() {
    const alvos = () => [...ev.v1.filter((c) => temSom(c) && !c.congelado), ...ev.v2.filter((o) => (o.som || 0) > 0 && temSom(o)), ...ev.a2.filter((m) => m.narracao)];
    const d = document.createElement("div");
    d.className = "av-limpeza av-limpeza-geral";
    const lista = alvos();
    const comum = (k, padrao) => { const vs = [...new Set(lista.map((c) => c[k] ?? padrao))]; return vs.length === 1 ? vs[0] : "misto"; };
    const aplicar = (k) => (v) => { guardar(); alvos().forEach((c) => (c[k] = v)); marcarMudanca(); desenharSom(); status(`Aplicado em ${plural(alvos().length, "clipe", "clipes")}.`); };
    const r = document.createElement("p");
    r.className = "rotulo";
    r.innerHTML = `Limpar o som de tudo <span class="av-nota">${lista.length ? `vale para ${plural(lista.length, "clipe", "clipes")} com fala (vídeo, sobreposições e narrações)` : "nenhum clipe com som ainda"}</span>`;
    const g = (opcoes, k, padrao) => {
      const el = grupoBotoes(opcoes, comum(k, padrao), aplicar(k));
      if (comum(k, padrao) === "misto") el.classList.add("misto");
      return el;
    };
    d.append(r,
      g([[0, "sem redução"], [1, "leve"], [2, "média"], [3, "forte"]], "ruido", 0),
      g([[false, "voz normal"], [true, "voz mais clara"]], "voz", false),
      g([[false, "com zumbido"], [true, "tirar zumbido"]], "zumbido", false));
    const p = clipeEm(ev.T);
    const ouvir = (limpo) => async () => {
      if (!p || !temSom(p.c)) return status("Leve a agulha para um clipe com som para ouvir.");
      somTeste?.pause();
      const c = p.c, u = limitar(ev.T - p.a, 0, Math.max(0, dur(c) - 1));
      status(limpo ? "Preparando o trecho limpo…" : "Preparando o trecho original…");
      const r2 = await api?.edicao_ouvir_limpo?.(c.fonte, tempoFonte(c, 0, u), Math.min(8, dur(c) - u), limpo ? c.ruido || 0 : 0, limpo && !!c.voz, limpo && !!c.zumbido);
      if (!r2) return;
      if (r2.problema) return status(r2.problema.titulo, true);
      somTeste = new Audio(r2.url); somTeste.play().catch(() => {});
      status(limpo ? "Tocando 8 s COM a limpeza (o clipe da agulha)." : "Tocando 8 s SEM limpeza (para comparar).");
    };
    const ac = document.createElement("div");
    ac.className = "av-insp-acoes";
    ac.append(botao("▶ Ouvir limpo", ouvir(true), "8 segundos a partir da agulha, já com a limpeza"),
              botao("▶ Original", ouvir(false), "O mesmo trecho sem limpeza"), botao("■", () => somTeste?.pause(), "Parar"));
    d.append(ac);
    if (!lista.length) d.querySelectorAll("button").forEach((b) => (b.disabled = true));
    return d;
  }
  function inspetorMusica(box, c) {
    const titulo = document.createElement("p");
    titulo.className = "av-insp-titulo"; titulo.textContent = `${c.narracao ? "🎙" : "♪"} ${fonte(c).nome}`;
    const sub = document.createElement("p");
    sub.className = "av-insp-sub";
    sub.textContent = (c.narracao ? "Narração" : "Música") + " · arraste para mudar o momento, puxe as bordas para cortar, S divide na agulha.";
    const campos = document.createElement("div");
    campos.className = "av-campos";
    campos.append(
      campoTempo("Começa em", c.inicio, (v) => (c.inicio = limitar(v, 0, Math.max(0, total() - MINIMO)))),
      campoTempo("Duração", dur(c), (v) => (c.fim = limitar(c.ini + v, c.ini + MINIMO, limiteFonte(c)))),
      campoTempo("Início na música", c.ini, (v) => { const d = c.fim - c.ini; c.ini = limitar(v, 0, limiteFonte(c) - MINIMO); c.fim = Math.min(limiteFonte(c), c.ini + d); }));
    const aj = document.createElement("div");
    aj.className = "av-ajustes";
    const vol = deslizante("Volume", c.vol, 0, 2, 0.01, pctSom, (v) => (c.vol = v));
    const fi = deslizante("Aparecer", c.fade_in || 0, 0, Math.min(10, dur(c) / 2), 0.1, segs, (v) => (c.fade_in = v));
    const fo = deslizante("Sumir", c.fade_out || 0, 0, Math.min(10, dur(c) / 2), 0.1, segs, (v) => (c.fade_out = v));
    aj.append(vol, fi, fo);
    const ouvir = botao("▶ Ouvir daqui", () => { irPara(c.inicio); tocar(); });
    const ate = botao("Esticar até o fim do vídeo", () => {
      guardar();
      c.fim = Math.min(limiteFonte(c), c.ini + (total() - c.inicio));
      depoisDeMudar();
    }, "Usa o resto da música até o vídeo acabar");
    const ac = document.createElement("div");
    ac.className = "av-insp-acoes"; ac.append(ouvir, ate);
    // é música ou é voz? A voz não abaixa com o "abaixar a música" — e faz a música abaixar
    const tipo = grupoBotoes([[false, "♪ música"], [true, "🎙 voz / narração"]], !!c.narracao, (v) => (c.narracao = v));
    tipo.title = "Marque como voz um áudio de fala (narração, locução, entrevista): a música abaixa debaixo dele.";
    box.append(titulo, sub, tipo, campos, aj);
    if (!c.narracao) box.append(blocoRitmo(c));
    box.append(blocoLimpeza(c), blocoEfeitoVoz(c), ac, botoesClipe());
  }
  function adicionarMusica(fid) {
    if (!ev.v1.length) return status("Abra um vídeo primeiro.");
    guardar();
    const f = ev.fontes[fid];
    const inicio = ev.T >= total() - MINIMO ? 0 : ev.T;
    const c = { id: novoId(), fonte: fid, ini: 0, fim: Math.min(f.info.duracao, total() - inicio), inicio, vel: 1,
                vol: 1, fade_in: 0, fade_out: Math.min(2, (total() - inicio) / 4) };
    ev.a2.push(c);
    ev.sel = new Set([c.id]);
    depoisDeMudar();
    abrirAba("clipe");
    status(`“${f.nome}” entrou na faixa Música. Volume e fades na aba Clipe; volumes gerais na aba Som.`);
    procurarBatidas(fid, true);                      // em segundo plano: o ritmo fica pronto para os cortes
  }

  /* ---- batidas da música (v2.4.1): o pulso vira pontos na faixa Música e um ímã para os cortes */
  async function procurarBatidas(fid, calado = false) {
    const f = ev.fontes[fid];
    if (!f || f.batidas || f.batidasBuscando) return;
    f.batidasBuscando = true;
    if (!calado) status("Ouvindo o ritmo da música…");
    desenharInspetor();
    const r = await api?.edicao_batidas?.(fid);
    if (!r) { f.batidasBuscando = false; return; }
    if (r.problema) { f.batidasBuscando = false; desenharInspetor(); if (!calado) status(r.problema.titulo, true); return; }
    if (r.pronto) receberBatidas({ fonte: fid, ok: true, ...r }, calado);
  }
  function receberBatidas(e, calado = false) {
    const f = ev.fontes[e.fonte];
    if (!f) return;
    f.batidasBuscando = false;
    if (!e.ok) { desenharInspetor(); return status(e.problema?.titulo || "Não consegui ouvir o ritmo desta música.", true); }
    f.batidas = { bpm: e.bpm || 0, tempos: e.batidas || [], fortes: new Set((e.fortes || []).map((t) => Math.round(t * 1000))) };
    desenharLinha(); desenharInspetor();
    if (!calado) status(f.batidas.tempos.length ? `${Math.round(f.batidas.bpm)} BPM · ${f.batidas.tempos.length} batidas marcadas na música.` : "Não achei um ritmo claro nesta música.");
  }
  // as batidas no tempo do vídeo (de todas as músicas da faixa Música)
  function batidasNaSequencia() {
    const lista = [];
    ev.a2.forEach((m) => {
      const b = !m.narracao && ev.fontes[m.fonte]?.batidas;
      if (!b) return;
      b.tempos.forEach((s) => { if (s >= m.ini - 1e-3 && s <= m.fim + 1e-3) lista.push({ t: m.inicio + (s - m.ini), forte: b.fortes.has(Math.round(s * 1000)) }); });
    });
    return lista.sort((a, b) => a.t - b.t);
  }
  function blocoRitmo(c) {
    const d = document.createElement("div");
    d.className = "av-bloco av-ritmo";
    const f = fonte(c), b = f.batidas;
    const nesta = b ? b.tempos.filter((s) => s >= c.ini && s <= c.fim).length : 0;
    d.innerHTML = `<p class="rotulo">Ritmo <span class="av-nota">${b ? (b.tempos.length ? `${Math.round(b.bpm)} BPM · ${plural(nesta, "batida", "batidas")} neste trecho`
      : "não achei um ritmo claro") : f.batidasBuscando ? "ouvindo a música…" : "as batidas viram pontos e ímã para os cortes"}</span></p>`;
    if (!b) {
      const ac = document.createElement("div");
      ac.className = "av-insp-acoes";
      const bt = botao(f.batidasBuscando ? "Ouvindo…" : "♫ Encontrar as batidas", () => procurarBatidas(c.fonte));
      bt.disabled = !!f.batidasBuscando;
      ac.append(bt);
      d.append(ac);
      return d;
    }
    if (!b.tempos.length) return d;
    const mostrar = document.createElement("label");
    mostrar.className = "av-chave";
    mostrar.innerHTML = `<input type="checkbox" ${ev.som.batidas !== false ? "checked" : ""}><span></span>Mostrar as batidas e grudar os cortes nelas`;
    mostrar.querySelector("input").addEventListener("change", (e) => { ev.som.batidas = e.target.checked; desenharLinha(); marcarMudanca(); });
    const r2 = document.createElement("p"); r2.className = "rotulo"; r2.textContent = "Dividir o Vídeo 1 no ritmo";
    let cada = 4;
    const grupo = grupoBotoes([[1, "cada batida"], [2, "a cada 2"], [4, "a cada compasso"]], cada, (v) => (cada = v));
    const ac = document.createElement("div");
    ac.className = "av-insp-acoes";
    ac.append(botao("✂ Dividir nas batidas", () => dividirNasBatidas(c, cada), "Corta os clipes do Vídeo 1 em cada batida escolhida, onde esta música toca"),
      botao("Próxima batida ▸", () => { const t = batidasNaSequencia().find((q) => q.t > ev.T + 0.01); if (t) irPara(t.t); }, "Leva a agulha até a próxima batida"));
    d.append(mostrar, r2, grupo, ac);
    return d;
  }
  function dividirNasBatidas(m, cada) {
    const b = fonte(m).batidas;
    if (!b?.tempos.length) return;
    // batidas desta música, no tempo do vídeo; "compasso" usa os tempos fortes, "a cada 2" parte de um forte
    const todas = b.tempos.filter((s) => s >= m.ini && s <= m.fim).map((s) => ({ t: m.inicio + (s - m.ini), forte: b.fortes.has(Math.round(s * 1000)) }));
    const primeiroForte = Math.max(0, todas.findIndex((q) => q.forte));
    const escolhidas = todas.filter((q, i) => cada === 1 ? true : cada === 4 ? q.forte : (i - primeiroForte) % 2 === 0);
    guardar();
    let feitos = 0;
    escolhidas.forEach(({ t }) => {
      const p = clipeEm(t);
      if (!p || t - p.a < MINIMO || p.b - t < MINIMO) return;
      const prox = ev.v1[p.i + 1];
      if (prox?.transicao && p.b - t < prox.transicao.dur + MINIMO) return;      // não corta dentro de uma transição
      const dir = partir(p.c, p.a, t);
      ev.v1.splice(p.i + 1, 0, dir);
      feitos++;
    });
    if (!feitos) { ev.historico.pop(); return status("Nenhuma batida caiu dentro de um clipe do Vídeo 1 (longe das bordas)."); }
    depoisDeMudar();
    status(`Vídeo 1 dividido em ${plural(feitos, "batida", "batidas")}. Agora é só apagar ou trocar os pedaços.`);
  }

  // aba Som: os volumes gerais
  function desenharSom() {
    const box = $("av-som");
    box.innerHTML = "";
    const pct = (v) => `${Math.round(v * 100)}%`;
    const mudar = (f) => (v) => { f(v); renderizar(ev.tocando); marcarMudanca(); };
    const orig = deslizante("Original", ev.som.original, 0, 2, 0.01, pct, mudar((v) => (ev.som.original = v)));
    const mus = deslizante("Música", ev.som.musica, 0, 2, 0.01, pct, mudar((v) => (ev.som.musica = v)));
    const sob = deslizante("Por cima", ev.som.sobre, 0, 2, 0.01, pct, mudar((v) => (ev.som.sobre = v)));
    const r = (t) => { const p = document.createElement("p"); p.className = "rotulo"; p.textContent = t; return p; };
    const mudo = document.createElement("label");
    mudo.className = "av-chave";
    mudo.innerHTML = `<input type="checkbox" ${ev.som.mudo ? "checked" : ""}><span></span>Tirar todo o áudio original`;
    mudo.querySelector("input").addEventListener("change", (e) => { ev.som.mudo = e.target.checked; renderizar(ev.tocando); desenharLinha(); marcarMudanca(); });
    const abaixar = document.createElement("label");
    abaixar.className = "av-chave";
    abaixar.innerHTML = `<input type="checkbox" ${ev.som.abaixar ? "checked" : ""}><span></span>Abaixar a música quando alguém falar (no vídeo ou na narração)`;
    abaixar.querySelector("input").addEventListener("change", (e) => { ev.som.abaixar = e.target.checked; desenharSom(); marcarMudanca(); });
    const quanto = deslizante("Quanto", ev.som.quanto, 0.2, 0.9, 0.05, pct, mudar((v) => (ev.som.quanto = v)));
    quanto.hidden = !ev.som.abaixar;
    const add = botao("♪ Adicionar música", async () => {
      const antes = new Set(Object.keys(ev.fontes));
      await $("av-importar").click();
    }, "mp3, wav, m4a, ogg, flac…");
    add.className = "botao-pequeno dourado av-importar";
    const nota = document.createElement("p");
    nota.className = "av-nota-longa";
    nota.innerHTML = `Volumes acima de 100% saem no arquivo final, mas a prévia vai até 100%. Um limitador
      no fim evita que o som estoure. O "abaixar" ouve a fala do vídeo e as narrações gravadas aqui (elas nunca
      abaixam junto com a música); na prévia ele é aproximado.`;
    const lista = document.createElement("div");
    lista.className = "av-ajustes";
    lista.append(orig, mus, sob);
    box.append(add, r("Volumes gerais"), lista, mudo, blocoLimpezaGeral(), r("Música"), abaixar, quanto, nota);
  }
  const botao = (rotulo, f, titulo = "") => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "botao-pequeno"; b.textContent = rotulo; b.title = titulo;
    b.addEventListener("click", f);
    return b;
  };
  function linhaCor(rotulo, valor, aoMudar) {
    const l = document.createElement("label");
    l.className = "av-linha-cor";
    l.innerHTML = `<span>${rotulo}</span><input type="color">`;
    const inp = l.querySelector("input");
    inp.value = valor;
    let guardou = false;
    inp.addEventListener("input", () => {
      if (!guardou) { guardar(); guardou = true; }
      aoMudar(inp.value); posicionarSobre(); marcarMudanca();
    });
    inp.addEventListener("change", () => { guardou = false; desenharLinha(); });
    return l;
  }
  function grupoBotoes(opcoes, atual, aoEscolher, classe = "av-escolhas") {
    const d = document.createElement("div");
    d.className = classe;
    opcoes.forEach(([valor, rotulo, estilo]) => {
      const b = document.createElement("button");
      b.type = "button"; b.innerHTML = rotulo; b.className = valor === atual ? "ativo" : "";
      if (estilo) b.style.cssText = estilo;
      b.addEventListener("click", () => { guardar(); aoEscolher(valor); depoisDeMudar(); });
      d.appendChild(b);
    });
    return d;
  }
  const ANIMS = [["nenhuma", "nenhuma"], ["suave", "suave"], ["subir", "subir"], ["descer", "descer"],
                 ["esquerda", "da esquerda"], ["direita", "da direita"], ["zoom", "zoom"], ["desfoque", "desfoque"],
                 ["maquina", "máquina de escrever"]];
  function inspetorTexto(box, c) {
    const titulo = document.createElement("p");
    titulo.className = "av-insp-titulo"; titulo.textContent = "Texto";
    const sub = document.createElement("p");
    sub.className = "av-insp-sub"; sub.textContent = "Duplo clique no texto do palco também abre aqui. Arraste para mover; a bolinha muda o tamanho.";
    const area = document.createElement("textarea");
    area.id = "av-campo-texto"; area.className = "av-campo-texto"; area.rows = 3; area.value = c.texto;
    area.spellcheck = true;
    let guardou = false;
    area.addEventListener("input", () => {
      if (!guardou) { guardar(); guardou = true; }
      c.texto = area.value; posicionarSobre(); marcarMudanca();
    });
    area.addEventListener("change", () => { guardou = false; desenharLinha(); });

    const rotulo = (txt) => { const p = document.createElement("p"); p.className = "rotulo"; p.textContent = txt; return p; };
    const modelos = grupoBotoes(Object.entries(MODELOS_TEXTO).map(([k, m]) => [k, m.nome]), null,
                                (k) => aplicarModeloTexto(c, k), "av-escolhas av-modelos");
    const fontes = grupoBotoes(Object.keys(estado.estilos || {}).map((id) => {
      const f = infoFonte(id);
      return [id, estado.estilos[id].nome, `font-family:"${f.familia}";font-weight:${f.peso};font-style:${f.italico ? "italic" : "normal"};font-size:15px`];
    }), c.fonte, (v) => (c.fonte = v));
    const alinhar = grupoBotoes([["esquerda", "⟸ esquerda"], ["centro", "centro"], ["direita", "direita ⟹"]], c.alinhamento,
                                (v) => (c.alinhamento = v));
    const pct = (v) => `${Math.round(v * 100)}%`;
    const tam = deslizante("Tamanho", c.tamanho, 0.015, 0.3, 0.001, (v) => `${(v * 100).toFixed(1).replace(".", ",")}%`, (v) => (c.tamanho = v));
    tam.dataset.aoVivo = "1";
    tam.addEventListener("atualizar", () => { tam.querySelector("input").value = c.tamanho; tam.querySelector("output").textContent = `${(c.tamanho * 100).toFixed(1).replace(".", ",")}%`; });
    const corT = linhaCor("Cor da letra", c.cor, (v) => (c.cor = v));

    const borda = document.createElement("div");
    borda.className = "av-ajustes";
    borda.append(
      deslizante("Contorno", c.contorno.largura, 0, 0.2, 0.005, pct, (v) => (c.contorno.largura = v)),
      linhaCor("Cor do contorno", c.contorno.cor, (v) => (c.contorno.cor = v)),
      deslizante("Sombra", c.sombra.dist, 0, 0.2, 0.005, pct, (v) => (c.sombra.dist = v)),
      deslizante("Opac. sombra", c.sombra.opac, 0, 1, 0.01, pct, (v) => (c.sombra.opac = v)),
      linhaCor("Cor da sombra", c.sombra.cor, (v) => (c.sombra.cor = v)));
    const caixa = grupoBotoes([[false, "só a letra"], [true, "letra com caixa"]], c.caixa.ligada, (v) => (c.caixa.ligada = v));
    const caixaAj = document.createElement("div");
    caixaAj.className = "av-ajustes";
    if (c.caixa.ligada) {
      caixaAj.append(linhaCor("Cor da caixa", c.caixa.cor, (v) => (c.caixa.cor = v)),
                     deslizante("Opac. caixa", c.caixa.opac, 0, 1, 0.01, pct, (v) => (c.caixa.opac = v)));
      borda.hidden = true;
    }

    const seg = (v) => `${v.toFixed(1).replace(".", ",")} s`;
    const ent = grupoBotoes(ANIMS, c.entrada.tipo, (v) => (c.entrada.tipo = v), "av-escolhas av-pequenas");
    const entD = deslizante("Duração", c.entrada.dur, 0, Math.min(3, dur(c)), 0.1, seg, (v) => (c.entrada.dur = v));
    const sai = grupoBotoes(ANIMS.filter(([k]) => k !== "maquina"), c.saida.tipo, (v) => (c.saida.tipo = v), "av-escolhas av-pequenas");
    const saiD = deslizante("Duração", c.saida.dur, 0, Math.min(3, dur(c)), 0.1, seg, (v) => (c.saida.dur = v));
    const ver = botao("▶ Ver animação", () => { irPara(c.inicio); tocar(); });

    const campos = document.createElement("div");
    campos.className = "av-campos";
    campos.append(
      campoTempo("Começa em", c.inicio, (v) => (c.inicio = limitar(v, 0, Math.max(0, total() - MINIMO)))),
      campoTempo("Duração", dur(c), (v) => (c.fim = limitar(v, MINIMO, 3600))));

    const grade = document.createElement("div");
    grade.className = "av-posicoes";
    [0, 1, 2].forEach((li) => [0, 1, 2].forEach((col) => {
      const b = document.createElement("button");
      b.type = "button";
      b.title = ["em cima", "no meio", "embaixo"][li] + ", " + ["à esquerda", "no centro", "à direita"][col];
      b.addEventListener("click", () => {
        guardar();
        c.alinhamento = ["esquerda", "centro", "direita"][col];
        c.x = [0.06, 0.5, 0.94][col];
        c.y = [0.12, 0.5, 0.86][li];
        depoisDeMudar();
      });
      grade.appendChild(b);
    }));

    box.append(titulo, sub, area, rotulo("Modelos prontos"), modelos, rotulo("Fonte"), fontes, tam, corT,
               rotulo("Alinhamento e lugar"), alinhar, grade, rotulo("Acabamento"), caixa, caixaAj, borda,
               rotulo("Entrada"), ent, entD, rotulo("Saída"), sai, saiD, ver, rotulo("Tempo"), campos, botoesClipe());
  }

  // modelos de texto (só o visual; o texto e o tempo continuam os seus)
  const MODELOS_TEXTO = {
    titulo:   { nome: "Título", fonte: "filosofico", tamanho: 0.12, x: 0.5, y: 0.45, alinhamento: "centro", cor: "#F2E8D5",
                contorno: { cor: "#1A1410", largura: 0.03 }, sombra: { cor: "#000000", dist: 0.05, opac: 0.55 }, caixa: { ligada: false },
                entrada: { tipo: "zoom", dur: 0.8 }, saida: { tipo: "suave", dur: 0.6 } },
    subtitulo:{ nome: "Subtítulo", fonte: "classico", tamanho: 0.055, x: 0.5, y: 0.6, alinhamento: "centro", cor: "#FFFFFF",
                contorno: { cor: "#000000", largura: 0.06 }, sombra: { cor: "#000000", dist: 0.03, opac: 0.5 }, caixa: { ligada: false },
                entrada: { tipo: "subir", dur: 0.5 }, saida: { tipo: "suave", dur: 0.4 } },
    rodape:   { nome: "Rodapé", fonte: "classico", tamanho: 0.045, x: 0.06, y: 0.84, alinhamento: "esquerda", cor: "#FFFFFF",
                contorno: { cor: "#000000", largura: 0 }, sombra: { cor: "#000000", dist: 0, opac: 0 },
                caixa: { ligada: true, cor: "#14110F", opac: 0.8 }, entrada: { tipo: "esquerda", dur: 0.5 }, saida: { tipo: "suave", dur: 0.4 } },
    citacao:  { nome: "Citação", fonte: "filosofico", tamanho: 0.07, x: 0.5, y: 0.5, alinhamento: "centro", cor: "#F2E8D5",
                contorno: { cor: "#1A1410", largura: 0.02 }, sombra: { cor: "#000000", dist: 0.04, opac: 0.6 }, caixa: { ligada: false },
                entrada: { tipo: "desfoque", dur: 1.0 }, saida: { tipo: "suave", dur: 0.8 } },
    gamer:    { nome: "Gamer", fonte: "tecnologico", tamanho: 0.09, x: 0.5, y: 0.5, alinhamento: "centro", cor: "#E9F7FF",
                contorno: { cor: "#06121F", largura: 0.08 }, sombra: { cor: "#00C2FF", dist: 0.05, opac: 0.6 }, caixa: { ligada: false },
                entrada: { tipo: "zoom", dur: 0.4 }, saida: { tipo: "suave", dur: 0.3 } },
    escrita:  { nome: "Escrita", fonte: "manuscrito", tamanho: 0.1, x: 0.5, y: 0.5, alinhamento: "centro", cor: "#FFF4E0",
                contorno: { cor: "#2A1E14", largura: 0.035 }, sombra: { cor: "#000000", dist: 0.045, opac: 0.5 }, caixa: { ligada: false },
                entrada: { tipo: "maquina", dur: 1.5 }, saida: { tipo: "suave", dur: 0.5 } },
  };
  function aplicarModeloTexto(c, k) {
    const m = clonar(MODELOS_TEXTO[k]);
    delete m.nome;
    m.caixa = { cor: "#14110F", opac: 0.75, ...m.caixa };
    Object.assign(c, m);
  }
  function novoTexto() {
    if (!ev.v1.length) return status("Abra um vídeo primeiro.");
    guardar();
    const inicio = ev.T >= total() - MINIMO ? 0 : ev.T;
    const c = { id: novoId(), texto: "Escreva aqui", inicio, ini: 0, fim: Math.min(3, total() - inicio), vel: 1 };
    aplicarModeloTexto(c, "titulo");
    ev.tx.push(c);
    ev.sel = new Set([c.id]);
    depoisDeMudar();
    abrirAba("clipe");
    setTimeout(() => { const a = $("av-campo-texto"); if (a) { a.focus(); a.select(); } }, 30);
  }
  $("av-texto").addEventListener("click", novoTexto);
  $("av-novo-texto").addEventListener("click", novoTexto);

  // atalhos de sobreposição
  function aplicarPreset(c, tipo) {
    guardar();
    const info = fonte(c).info;
    const pw = palco.clientWidth, ph = palco.clientHeight;
    const ajustarCanto = (esc, margem = 0.04) => {
      c.escala = esc;
      const h = (esc * pw * info.altura / info.largura) / ph;
      c.x = 1 - margem - esc / 2; c.y = 1 - margem - h / 2;
    };
    if (tipo === "pip") { ajustarCanto(0.32); c.borda = { cor: "#FFFFFF", largura: 0.012 }; c.opacidade = 1; c.fade_in = c.fade_out = 0.3; }
    else if (tipo === "marca") {
      ajustarCanto(0.12, 0.03); c.opacidade = 0.55; c.borda = { cor: "#FFFFFF", largura: 0 };
      c.inicio = 0;
      if (ehFoto(c)) c.fim = c.ini + total();
      c.fade_in = c.fade_out = 0;
    } else if (tipo === "cheia") {
      const aFinal = proporcaoFinal(), aInfo = info.largura / info.altura;
      c.escala = aInfo >= aFinal ? 1 : aInfo / aFinal;
      c.x = 0.5; c.y = 0.5; c.borda = { cor: "#FFFFFF", largura: 0 };
    }
    // desliza até o canto/tamanho do preset; a classe sai logo depois para o
    // arrasto manual e os keyframes não ganharem atraso
    const el = sobre.get(c.id), cx = $("av-caixa");
    if (el) {
      el.classList.add("animando-preset");
      cx.classList.add("animando-preset");
      setTimeout(() => { el.classList.remove("animando-preset"); cx.classList.remove("animando-preset"); posicionarSobre(); }, 340);
    }
    depoisDeMudar();
  }
  function marcaDagua(fid) {
    if (!ev.v1.length) return;
    adicionarPorCima(fid);
    const c = ev.v2[ev.v2.length - 1];
    aplicarPreset(c, "marca");
    ev.historico.pop();                              // um "desfazer" só para as duas coisas
    status("Marca d'água no canto, do começo ao fim. Ajuste na aba Clipe.");
  }
  // velocidade: o trecho da fonte é o mesmo; muda quanto tempo ele ocupa
  function seletorVelocidade(c, comCurva = false) {
    const d = document.createElement("div");
    d.className = "av-bloco av-vel";
    const curvaPossivel = comCurva && !c.congelado && !ehFoto(c);
    const modo = curvaPossivel && (c.curva || modoVelocidade.get(c.id) === "curva") ? "curva" : "normal";
    d.innerHTML = `<p class="rotulo">Velocidade <span class="av-nota">${modo === "curva" ? "muda dentro do clipe; o som acompanha" : "o som acompanha, sem mudar o tom"}</span></p>
      ${curvaPossivel ? `<div class="av-vel-modo" role="tablist">
        <button type="button" data-modo="normal" class="${modo === "normal" ? "ativo" : ""}">Normal</button>
        <button type="button" data-modo="curva" class="${modo === "curva" ? "ativo" : ""}">∿ Curva</button></div>` : ""}
      ${modo === "normal" ? `<div class="av-velocidades">${VELOCIDADES.map((v) =>
        `<button type="button" data-v="${v}" class="${!c.curva && vel(c) === v ? "ativo" : ""}">${String(v).replace(".", ",")}×</button>`).join("")}</div>` : ""}`;
    d.querySelectorAll("[data-modo]").forEach((b) => b.addEventListener("click", () => {
      modoVelocidade.set(c.id, b.dataset.modo);
      desenharInspetor();
    }));
    d.querySelectorAll("[data-v]").forEach((b) => b.addEventListener("click", () => {
      const nova = Number(b.dataset.v);
      if (nova === vel(c) && !c.curva) return;
      guardar();
      const p = posicoes().find((q) => q.c.id === c.id);
      const antes = dur(c);
      delete c.curva;                                        // velocidade fixa tira a curva
      c.vel = nova;
      esticarKf(c, dur(c) / antes);                          // os pontos ficam no mesmo momento da imagem
      if (p) empurrarSobreposicoes(p.b - 0.001, dur(c) - antes);
      depoisDeMudar();
    }));
    if (modo === "curva") d.append(editorCurva(c));
    return d;
  }
  const modoVelocidade = new Map();

  /* ---- tocar ao contrário (v2.4.1): o Python grava o trecho invertido; o clipe passa a usar essa cópia.
     c.reverso guarda de onde veio, para "Voltar ao normal" achar o mesmo trecho no original. */
  let reversoEmCurso = null;                       // { id do clipe, valor }
  function blocoReverso(c) {
    const d = document.createElement("div");
    d.className = "av-bloco av-reverso";
    if (c.congelado) return d;
    const fazendo = reversoEmCurso?.id === c.id;
    d.innerHTML = `<p class="rotulo">Sentido <span class="av-nota">${c.reverso ? "tocando ao contrário" : "imagem e som de trás para frente"}</span></p>`;
    const ac = document.createElement("div");
    ac.className = "av-insp-acoes";
    if (fazendo) {
      const pc = Math.round((reversoEmCurso.valor || 0) * 100);
      ac.innerHTML = `<div class="av-reverso-barra"><i style="width:${pc}%"></i></div><span class="av-nota">invertendo… ${pc}%</span>`;
      ac.append(botao("cancelar", () => api?.edicao_reverso_cancelar?.()));
    } else if (c.reverso) {
      ac.append(botao("↻ Voltar ao normal", () => desfazerReverso(c), "O clipe volta a tocar para a frente, no mesmo trecho"));
    } else {
      const b = botao("⇆ Tocar ao contrário", () => inverter(c), "Grava uma cópia invertida só deste trecho (leva alguns segundos)");
      b.disabled = !!reversoEmCurso;
      ac.append(b);
    }
    d.append(ac);
    return d;
  }
  async function inverter(c) {
    if (reversoEmCurso) return;
    reversoEmCurso = { id: c.id, valor: 0, fonte: c.fonte, ini: c.ini, fim: c.fim };
    desenharInspetor();
    status("Invertendo o clipe… dá para continuar editando enquanto isso.");
    const r = await api?.edicao_reverso?.(c.fonte, c.ini, c.fim);
    if (!r || r.problema) { reversoEmCurso = null; desenharInspetor(); if (r?.problema) status(r.problema.titulo, true); }
  }
  function receberReverso(e) {
    if (!reversoEmCurso) return;
    if (e.etapa === "progresso") {
      reversoEmCurso.valor = e.valor;
      const barra = document.querySelector(".av-reverso-barra i"), txt = barra?.parentElement.nextElementSibling;
      if (barra) { barra.style.width = `${Math.round(e.valor * 100)}%`; txt.textContent = `invertendo… ${Math.round(e.valor * 100)}%`; }
      return;
    }
    const pedido = reversoEmCurso;
    reversoEmCurso = null;
    if (!e.ok) { desenharInspetor(); return status(e.cancelado ? "Inversão cancelada." : e.problema?.titulo || "Não consegui inverter o clipe.", !e.cancelado); }
    const c = achar(pedido.id);
    registrarFonte(e.fonte);
    ev.fontes[e.fonte.id].reverso = true;
    desenharMidias();
    // o clipe pode ter mudado enquanto invertia: só troca se ainda é o mesmo trecho
    if (!c || c.fonte !== pedido.fonte || Math.abs(c.ini - pedido.ini) > 1e-3 || Math.abs(c.fim - pedido.fim) > 1e-3) {
      desenharInspetor();
      return status("O clipe mudou enquanto eu invertia; toque em “Tocar ao contrário” de novo.");
    }
    guardar();
    const L = Math.min(c.fim - c.ini, e.fonte.info.duracao || c.fim - c.ini);
    // curva de velocidade: o segundo s do original vira (fim − s) na cópia invertida
    if (c.curva) c.curva = c.curva.map((q) => ({ s: +(c.fim - q.s).toFixed(4), v: q.v })).sort((a, b) => a.s - b.s);
    c.reverso = { fonte: c.fonte, ini: c.ini, fim: c.fim };
    c.fonte = e.fonte.id; c.ini = 0; c.fim = L;
    depoisDeMudar();
    status("Pronto: o clipe toca ao contrário (imagem e som).");
  }
  function desfazerReverso(c) {
    const r = c.reverso;
    if (!r || !ev.fontes[r.fonte]) return status("Não achei o vídeo original deste clipe na Mídia.", true);
    guardar();
    // o trecho usado da cópia invertida [ini, fim] corresponde, no original, a [r.fim − fim, r.fim − ini]
    const ini = r.fim - c.fim, fim = r.fim - c.ini;
    if (c.curva) c.curva = c.curva.map((q) => ({ s: +(r.fim - q.s).toFixed(4), v: q.v })).sort((a, b) => a.s - b.s);
    c.fonte = r.fonte; c.ini = Math.max(0, ini); c.fim = fim;
    delete c.reverso;
    depoisDeMudar();
    status("O clipe voltou a tocar para a frente.");
  }

  // modelos prontos, como no CapCut: [posição no clipe (0–1), velocidade]
  const MODELOS_CURVA = [
    ["montagem", "Montagem", [[0, 1], [0.25, 3], [0.45, 0.5], [0.6, 0.5], [0.8, 3], [1, 1]]],
    ["heroi", "Herói", [[0, 2.5], [0.38, 2.5], [0.48, 0.3], [0.62, 0.3], [0.72, 2.5], [1, 2.5]]],
    ["bala", "Bala", [[0, 3], [0.42, 3], [0.5, 0.15], [0.58, 3], [1, 3]]],
    ["salto", "Salto", [[0, 1], [0.4, 1], [0.5, 6], [0.6, 1], [1, 1]]],
    ["entrada", "Entrada rápida", [[0, 5], [0.3, 1], [1, 1]]],
    ["saida", "Saída rápida", [[0, 1], [0.7, 1], [1, 5]]],
  ];
  const yDaVel = (v) => 1 - (Math.log10(limitar(v, CURVA_MIN, CURVA_MAX)) + 1) / 2;   // 0 = 10×, 1 = 0,1×
  const velDoY = (y) => Math.pow(10, (1 - limitar(y, 0, 1)) * 2 - 1);
  const fmtVel = (v) => `${(v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2)).replace(".", ",").replace(/,0$/, "")}×`;
  function caminhoCurva(pts, L, W, H, passos = 60) {           // pts em posição 0–1
    const abs = pts.map(([p, v]) => ({ s: p * L, v }));
    let dd = "";
    for (let k = 0; k <= passos; k++) {
      const p = k / passos, v = velCurvaEm(abs, p * L);
      dd += `${k ? "L" : "M"}${(p * W).toFixed(1)},${(yDaVel(v) * H).toFixed(1)}`;
    }
    return dd;
  }
  // aplica uma curva nova (pontos em posição 0–1) guardando no tempo da fonte; null tira a curva
  function aplicarCurvaVel(c, rel, juntar = false) {
    if (!juntar) guardar();
    const p = posicoes().find((q) => q.c.id === c.id);
    const antes = dur(c), L = c.fim - c.ini;
    if (rel) { c.curva = rel.map(([q, v]) => ({ s: +(c.ini + q * L).toFixed(4), v: +limitar(v, CURVA_MIN, CURVA_MAX).toFixed(3) })); c.vel = 1; }
    else delete c.curva;
    esticarKf(c, dur(c) / antes);
    if (p) empurrarSobreposicoes(p.b - 0.001, dur(c) - antes);
    depoisDeMudar();
  }
  function curvaRelativa(c) {                    // os pontos dentro do clipe, em posição 0–1 (as pontas sempre existem)
    const L = c.fim - c.ini;
    const dentro = c.curva.filter((q) => q.s > c.ini + 1e-3 && q.s < c.fim - 1e-3).map((q) => [(q.s - c.ini) / L, q.v]);
    return [[0, velCurvaEm(c.curva, c.ini)], ...dentro, [1, velCurvaEm(c.curva, c.fim)]];
  }
  function editorCurva(c) {
    const caixa = document.createElement("div");
    caixa.className = "av-curvavel";
    const L = c.fim - c.ini, natural = L;                 // a 1×, o clipe duraria L
    const modelos = document.createElement("div");
    modelos.className = "av-curva-modelos";
    modelos.innerHTML = MODELOS_CURVA.map(([id, nome, pts]) => `<button type="button" data-m="${id}" title="${nome}">
        <svg viewBox="0 0 60 26" preserveAspectRatio="none"><line x1="0" x2="60" y1="13" y2="13" class="meio"/>
        <path d="${caminhoCurva(pts, 1, 60, 26, 40)}"/></svg><span>${nome}</span></button>`).join("");
    modelos.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => {
      const m = MODELOS_CURVA.find((x) => x[0] === b.dataset.m);
      rolarParaCurva = true;
      aplicarCurvaVel(c, m[2].map((q) => [...q]));
      status(`Curva “${m[1]}” aplicada. Arraste os pontos para ajustar.`);
    }));
    caixa.append(modelos);
    if (!c.curva) {
      const dica = document.createElement("p");
      dica.className = "av-nota av-curva-dica";
      dica.textContent = "Escolha um modelo para começar, ou crie a sua: toque em “Personalizada”.";
      const pers = botao("∿ Personalizada", () => { rolarParaCurva = true; aplicarCurvaVel(c, [[0, 1], [0.5, 1], [1, 1]]); }, "Começa reta em 1× com três pontos para você arrastar");
      caixa.append(dica, pers);
      return caixa;
    }
    // ---- o gráfico: x = o clipe do começo ao fim (na imagem), y = velocidade (0,1× a 10×, em escala de "vezes")
    const W = 300, H = 132;
    let pts = curvaRelativa(c), escolhido = curvaEscolhida.get(c.id) ?? -1;
    if (escolhido >= pts.length) escolhido = -1;
    const escolher = (k) => { escolhido = k; curvaEscolhida.set(c.id, k); };
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.classList.add("av-curva-grafico");
    svg.innerHTML = [10, 5, 2, 1, 0.5, 0.2, 0.1].map((v) => `<line class="${v === 1 ? "meio" : "grade"}" x1="0" x2="${W}" y1="${yDaVel(v) * H}" y2="${yDaVel(v) * H}"/>
      <text x="3" y="${Math.min(H - 2, Math.max(9, yDaVel(v) * H - 2))}">${fmtVel(v)}</text>`).join("")
      + `<path class="area"/><path class="linha"/><line class="agulha" y1="0" y2="${H}"/><g class="pontos"></g>`;
    const info = document.createElement("p");
    info.className = "av-curva-info";
    const desenhar = () => {
      const abs = pts.map(([q, v]) => ({ s: q * L, v }));
      let dd = "";
      for (let k = 0; k <= 120; k++) { const q = k / 120; dd += `${k ? "L" : "M"}${(q * W).toFixed(1)},${(yDaVel(velCurvaEm(abs, q * L)) * H).toFixed(1)}`; }
      svg.querySelector(".linha").setAttribute("d", dd);
      svg.querySelector(".area").setAttribute("d", `${dd}L${W},${yDaVel(1) * H}L0,${yDaVel(1) * H}Z`);
      svg.querySelector(".pontos").innerHTML = pts.map(([q, v], k) =>
        `<circle data-k="${k}" cx="${q * W}" cy="${yDaVel(v) * H}" r="${k === escolhido ? 6 : 4.5}" class="${k === escolhido ? "escolhido" : ""}"/>`).join("");
      // duração resultante (mesma conta do arquivo)
      let o = 0; const n = 400, ds = L / n;
      for (let j = 0; j < n; j++) o += ds / velCurvaEm(abs, (j + 0.5) * ds);
      const v = escolhido >= 0 ? pts[escolhido][1] : null;
      info.innerHTML = `<span>${natural.toFixed(1).replace(".", ",")} s → <b>${o.toFixed(1).replace(".", ",")} s</b></span>`
        + (v != null ? `<span class="av-curva-ponto">ponto: <b>${fmtVel(v)}</b></span>` : `<span class="av-nota">arraste os pontos · duplo clique cria</span>`);
      // a agulha, se estiver dentro deste clipe
      const pc = posicoes().find((q) => q.c.id === c.id), ag = svg.querySelector(".agulha");
      if (pc && ev.T >= pc.a && ev.T <= pc.b) {
        const xq = (fonteNoClipe(c, ev.T - pc.a) - c.ini) / L;
        ag.setAttribute("x1", xq * W); ag.setAttribute("x2", xq * W); ag.removeAttribute("hidden");
      } else ag.setAttribute("hidden", "");
    };
    const posicaoDe = (e) => {
      const r = svg.getBoundingClientRect();
      return [limitar((e.clientX - r.left) / r.width, 0, 1), limitar((e.clientY - r.top) / r.height, 0, 1)];
    };
    svg.addEventListener("pointerdown", (e) => {
      const alvo = e.target.closest("circle");
      if (!alvo) { escolher(-1); desenhar(); return; }
      e.preventDefault();
      const k = Number(alvo.dataset.k);
      escolher(k);
      svg.setPointerCapture(e.pointerId);
      const mover = (m) => {
        const [x, y] = posicaoDe(m);
        let v = velDoY(y);
        if (Math.abs(Math.log10(v)) < 0.03) v = 1;                     // "gruda" no 1×
        const q = k === 0 ? 0 : k === pts.length - 1 ? 1 : limitar(x, pts[k - 1][0] + 0.02, pts[k + 1][0] - 0.02);
        pts[k] = [q, v];
        desenhar();
      };
      const soltar = () => {
        svg.removeEventListener("pointermove", mover); svg.removeEventListener("pointerup", soltar);
        aplicarCurvaVel(c, pts.map((q) => [...q]));
      };
      svg.addEventListener("pointermove", mover); svg.addEventListener("pointerup", soltar);
      desenhar();
    });
    svg.addEventListener("dblclick", (e) => {
      if (e.target.closest("circle")) {                              // duplo clique no ponto: volta a 1×
        const k = Number(e.target.closest("circle").dataset.k);
        pts[k] = [pts[k][0], 1];
      } else {
        const [x] = posicaoDe(e);
        if (pts.some(([q]) => Math.abs(q - x) < 0.03)) return;
        const abs = pts.map(([q, v]) => ({ s: q * L, v }));
        pts.push([x, velCurvaEm(abs, x * L)]);
        pts.sort((a, b) => a[0] - b[0]);
        escolher(pts.findIndex(([q]) => q === x));
      }
      aplicarCurvaVel(c, pts.map((q) => [...q]));
    });
    const acoes = document.createElement("div");
    acoes.className = "av-insp-acoes";
    const tirarPonto = botao("✕ Tirar o ponto", () => {
      if (escolhido <= 0 || escolhido >= pts.length - 1) return status("Escolha um ponto do meio (as pontas ficam).");
      pts.splice(escolhido, 1); escolher(-1);
      aplicarCurvaVel(c, pts.map((q) => [...q]));
    }, "Tira o ponto escolhido (as pontas ficam)");
    acoes.append(tirarPonto, botao("↺ Reta em 1×", () => aplicarCurvaVel(c, [[0, 1], [1, 1]]), "Volta tudo para a velocidade normal, mantendo a curva para editar"),
      botao("Tirar a curva", () => { modoVelocidade.set(c.id, "normal"); aplicarCurvaVel(c, null); }, "Volta à velocidade fixa (1×)"));
    caixa.append(svg, info, acoes);
    desenhar();
    if (rolarParaCurva) { rolarParaCurva = false; requestAnimationFrame(() => caixa.scrollIntoView({ block: "nearest", behavior: "smooth" })); }
    // a agulha acompanha enquanto toca (só a linha; o resto só muda quando você mexe)
    const acompanhar = () => {
      if (!caixa.isConnected) return;
      const pc = posicoes().find((q) => q.c.id === c.id), ag = svg.querySelector(".agulha");
      if (pc && ev.T >= pc.a && ev.T <= pc.b && c.curva) {
        const xq = (fonteNoClipe(c, ev.T - pc.a) - c.ini) / L;
        ag.setAttribute("x1", xq * W); ag.setAttribute("x2", xq * W); ag.removeAttribute("hidden");
      } else ag.setAttribute("hidden", "");
      requestAnimationFrame(acompanhar);
    };
    requestAnimationFrame(acompanhar);
    return caixa;
  }
  const curvaEscolhida = new Map();
  let rolarParaCurva = false;                       // depois de escolher um modelo, mostra o gráfico inteiro
  function seletorTransicao(c, i) {
    const d = document.createElement("div");
    d.className = "av-bloco";
    d.innerHTML = `<p class="rotulo">Entrada</p>
      <button type="button" class="botao-pequeno av-entrada">${c.transicao
        ? `${iconeTransicao(c.transicao.tipo)} ${nomeTransicao(c.transicao.tipo)} · ${c.transicao.dur.toFixed(2).replace(".", ",")} s`
        : "◇ Corte seco — escolher transição"}</button>`;
    d.querySelector("button").addEventListener("click", (e) => abrirTransicao(i, e.currentTarget));
    return d;
  }
  function botoesClipe() {
    const d = document.createElement("div");
    d.className = "av-insp-acoes";
    [["Duplicar", duplicar], ["Copiar", copiar], ["Remover", remover]].forEach(([nome, f]) => {
      const b = document.createElement("button");
      b.className = "botao-pequeno" + (nome === "Remover" ? " perigo" : "");
      b.type = "button"; b.textContent = nome;
      b.addEventListener("click", f);
      d.appendChild(b);
    });
    return d;
  }

  /* ============================================= capa */
  $("av-salvar-capa").addEventListener("click", async () => {
    if (!ev.principal) return;
    pausar();
    $("av-salvar-capa").disabled = true;
    const r = await api.edicao_capa(projeto(), ev.T, ev.destino);
    $("av-salvar-capa").disabled = false;
    if (r.problema) return avisar(r.problema.titulo, r.problema.mensagem, true, r.problema.dica);
    $("av-capa-img").src = r.url;
    $("av-capa-nome").textContent = r.nome;
    $("av-capa-salva").hidden = false;
    $("av-capa-salva").dataset.caminho = r.caminho;
    avisar("Capa salva", r.nome);
  });
  $("av-capa-pasta").addEventListener("click", () => api?.abrir_pasta_de?.($("av-capa-salva").dataset.caminho));

  /* ============================================= Fase E */
  /* ---- tela verde na prévia: o vídeo é desenhado num canvas e a cor escolhida vira transparência.
          As contas imitam o "chromakey" do FFmpeg (distância na parte de cor, U e V). */
  const telas = new Map();                          // id do clipe → {canvas, trabalho}
  function uvDe(hex) {
    const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return [-0.169 * r - 0.331 * g + 0.5 * b + 128, 0.5 * r - 0.419 * g - 0.081 * b + 128];
  }
  function desenharTelaVerde(o, el) {
    let t = telas.get(o.id);
    if (!t) {
      const canvas = document.createElement("canvas");
      canvas.className = "av-chroma";
      canvas.style.pointerEvents = "none";
      $("av-sobre").appendChild(canvas);
      t = { canvas, ctx: canvas.getContext("2d", { willReadFrequently: true }) };
      telas.set(o.id, t);
    }
    const w0 = ehVideo(el) ? el.videoWidth : el.naturalWidth, h0 = ehVideo(el) ? el.videoHeight : el.naturalHeight;
    if (!w0) return;
    const leve = document.body.classList.contains("modo-leve");
    const larg = Math.min(leve ? 240 : 480, w0), alt = Math.round(larg * h0 / w0);
    if (t.canvas.width !== larg) { t.canvas.width = larg; t.canvas.height = alt; }
    Object.assign(t.canvas.style, { left: el.style.left, top: el.style.top, width: el.style.width, height: el.style.height, transform: el.style.transform,
                                    opacity: el.style.opacity, boxShadow: el.style.boxShadow, webkitMaskImage: el.style.webkitMaskImage,
                                    display: el.classList.contains("av-oculto") ? "none" : "block" });
    if (el.classList.contains("av-oculto")) return;
    if (leve && ev.tocando && (t.n = (t.n || 0) + 1) % 2) return;   // modo leve: metade dos quadros ao tocar
    try {
      t.ctx.drawImage(el, 0, 0, larg, alt);
      const img = t.ctx.getImageData(0, 0, larg, alt), d = img.data;
      const [ku, kv] = uvDe(o.chroma.cor);
      const sim = o.chroma.semelhanca, suave = o.chroma.suavidade, verde = parseInt(o.chroma.cor.slice(3, 5), 16) >= parseInt(o.chroma.cor.slice(5, 7), 16);
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const u = -0.169 * r - 0.331 * g + 0.5 * b + 128, v = 0.5 * r - 0.419 * g - 0.081 * b + 128;
        const dif = Math.hypot(u - ku, v - kv) / 255 / Math.SQRT2 * 2;
        let a = dif < sim ? 0 : suave > 0.001 ? Math.min(1, (dif - sim) / suave) : 1;
        d[i + 3] = a * 255;
        if (o.chroma.despill && a > 0) {           // tira o reflexo verde (ou azul) que sobra
          if (verde && g > (r + b) / 2) d[i + 1] = (r + b) / 2;
          if (!verde && b > (r + g) / 2) d[i + 2] = (r + g) / 2;
        }
      }
      t.ctx.putImageData(img, 0, 0);
      el.style.visibility = "hidden";              // mostra o canvas no lugar do vídeo
    } catch {
      el.style.visibility = "";                    // sem permissão de ler os pixels: mostra o vídeo normal
    }
  }
  function atualizarTelasVerdes() {
    const vivos = new Set(ev.v2.filter((o) => o.chroma?.ligado).map((o) => o.id));
    telas.forEach((t, id) => { if (!vivos.has(id)) { t.canvas.remove(); telas.delete(id); const el = sobre.get(id); if (el) el.style.visibility = ""; } });
    ev.v2.forEach((o) => { if (o.chroma?.ligado && sobre.get(o.id)) desenharTelaVerde(o, sobre.get(o.id)); });
  }

  // máscara na prévia (CSS)
  function mascaraCss(o) {
    const m = o.mascara;
    if (!m?.forma) return "";
    const s = Math.round((1 - (m.suave || 0) * 2) * 100);
    if (m.forma === "elipse") return `radial-gradient(closest-side, #000 ${s}%, transparent 100%)`;
    // cantos arredondados: um retângulo com bordas redondas (a suavidade fica só no arquivo final)
    const el = sobre.get(o.id);
    const lado = el ? Math.min(parseFloat(el.style.width), parseFloat(el.style.height)) : 100;
    const r = (m.raio || 0) * lado;
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100' preserveAspectRatio='none'><rect width='100%' height='100%' rx='${r}' ry='${r}'/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  function blocoTelaVerde(c) {
    const d = document.createElement("div");
    d.className = "av-bloco";
    const r = document.createElement("p"); r.className = "rotulo"; r.textContent = "Tela verde";
    const lig = grupoBotoes([[false, "desligada"], [true, "tirar o fundo"]], !!c.chroma?.ligado, (v) => {
      c.chroma = { cor: "#00FF00", semelhanca: 0.25, suavidade: 0.08, despill: true, ...(c.chroma || {}), ligado: v };
    });
    d.append(r, lig);
    if (c.chroma?.ligado) {
      const aj = document.createElement("div");
      aj.className = "av-ajustes"; aj.style.width = "100%";
      const pct = (v) => `${Math.round(v * 100)}%`;
      aj.append(
        linhaCor("Cor do fundo", c.chroma.cor, (v) => (c.chroma.cor = v)),
        deslizante("Alcance", c.chroma.semelhanca, 0.01, 0.6, 0.005, pct, (v) => (c.chroma.semelhanca = v)),
        deslizante("Suavidade", c.chroma.suavidade, 0, 0.4, 0.005, pct, (v) => (c.chroma.suavidade = v)));
      const atalhos = document.createElement("div");
      atalhos.className = "av-insp-acoes";
      atalhos.append(
        botao("verde", () => { guardar(); c.chroma.cor = "#00FF00"; depoisDeMudar(); }),
        botao("azul", () => { guardar(); c.chroma.cor = "#0047BB"; depoisDeMudar(); }),
        botao("💧 pegar do palco", () => pegarCor(c), "Clique no fundo da sobreposição, no palco"));
      const desp = document.createElement("label");
      desp.className = "av-chave";
      desp.innerHTML = `<input type="checkbox" ${c.chroma.despill ? "checked" : ""}><span></span>Tirar o reflexo da cor (pele e cabelo)`;
      desp.querySelector("input").addEventListener("change", (e) => { guardar(); c.chroma.despill = e.target.checked; depoisDeMudar(); });
      d.append(atalhos, aj, desp, botao("Prévia exata deste quadro", previaExata, "O FFmpeg faz este quadro igual ao arquivo final"));
    }
    return d;
  }
  // conta-gotas: o próximo clique no palco pega a cor daquele ponto da sobreposição
  function pegarCor(c) {
    const el = sobre.get(c.id);
    if (!el || el.classList.contains("av-oculto")) return status("Leve a agulha para um momento em que a sobreposição aparece.");
    status("Clique no fundo (verde/azul) da sobreposição, no palco.");
    palco.classList.add("pegando-cor");
    const pegar = (e) => {
      e.stopPropagation(); e.preventDefault();
      palco.classList.remove("pegando-cor");
      palco.removeEventListener("pointerdown", pegar, true);
      const r = el.getBoundingClientRect();
      const w0 = ehVideo(el) ? el.videoWidth : el.naturalWidth, h0 = ehVideo(el) ? el.videoHeight : el.naturalHeight;
      const x = (e.clientX - r.left) / r.width * w0, y = (e.clientY - r.top) / r.height * h0;
      try {
        const cv = document.createElement("canvas"); cv.width = 1; cv.height = 1;
        const ctx = cv.getContext("2d");
        ctx.drawImage(el, x, y, 1, 1, 0, 0, 1, 1);
        const [rr, gg, bb] = ctx.getImageData(0, 0, 1, 1).data;
        guardar();
        c.chroma.cor = "#" + [rr, gg, bb].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
        depoisDeMudar();
        status(`Cor do fundo: ${c.chroma.cor}`);
      } catch { status("Não consegui ler a cor deste vídeo; escolha a cor na caixinha.", true); }
    };
    palco.addEventListener("pointerdown", pegar, true);
  }
  function blocoMascara(c) {
    const d = document.createElement("div");
    d.className = "av-bloco";
    const r = document.createElement("p"); r.className = "rotulo"; r.textContent = "Máscara";
    const formas = grupoBotoes([["", "nenhuma"], ["elipse", "◯ círculo"], ["arredondado", "▢ cantos redondos"]], c.mascara?.forma || "",
                               (v) => (c.mascara = v ? { raio: 0.15, suave: 0, ...(c.mascara || {}), forma: v } : null));
    d.append(r, formas);
    if (c.mascara?.forma) {
      const aj = document.createElement("div");
      aj.className = "av-ajustes"; aj.style.width = "100%";
      const pct = (v) => `${Math.round(v * 100)}%`;
      if (c.mascara.forma === "arredondado") aj.append(deslizante("Cantos", c.mascara.raio, 0, 0.5, 0.01, pct, (v) => (c.mascara.raio = v)));
      aj.append(deslizante("Borda suave", c.mascara.suave, 0, 0.3, 0.01, pct, (v) => (c.mascara.suave = v)));
      d.append(aj);
      if (c.borda?.largura) {
        const n = document.createElement("p"); n.className = "av-nota-longa";
        n.textContent = "Com máscara, a moldura não é usada.";
        d.append(n);
      }
    }
    return d;
  }

  function blocoEstabilizar(c) {
    const d = document.createElement("div");
    d.className = "av-bloco";
    const r = document.createElement("p"); r.className = "rotulo";
    r.innerHTML = `Estabilizar <span class="av-nota">só no arquivo final: ele analisa os tremores antes de exportar</span>`;
    d.append(r, grupoBotoes([[0, "desligado"], [1, "leve"], [2, "médio"], [3, "forte"]], c.estab || 0, (v) => (c.estab = v)));
    return d;
  }

  /* ---- Fase J: pontos de animação (keyframes) de uma sobreposição */
  function blocoMovimento(c) {
    const d = document.createElement("div");
    d.className = "av-bloco av-movimento";
    const kf = c.kf || [];
    const r = document.createElement("p"); r.className = "rotulo";
    r.innerHTML = `Animação <span class="av-nota">${kf.length
      ? "mexa a posição, o tamanho, o giro ou a opacidade em outro instante: vira um ponto novo"
      : "marque um ponto, ande com a agulha e mude o que quiser: o GG-TIC anima entre os pontos"}</span>`;
    const u = limitar(ev.T - c.inicio, 0, dur(c));
    const aqui = kf.findIndex((p) => Math.abs(p.t - u) < 0.04);
    const acoes = document.createElement("div");
    acoes.className = "av-insp-acoes";
    const ir = (dir) => {
      const alvo = dir < 0 ? [...kf].reverse().find((p) => p.t < u - 0.04) : kf.find((p) => p.t > u + 0.04);
      if (alvo) irPara(c.inicio + alvo.t);
    };
    acoes.append(
      botao(aqui >= 0 ? "◆ Ponto aqui (já existe)" : "◆ Ponto aqui", () => { guardar(); gravarPonto(c, u); c._ultimo = null; depoisDeMudar(); },
            "Guarda a posição, o tamanho, o giro e a opacidade deste instante"),
      botao("◀", () => ir(-1), "Ponto anterior"), botao("▶", () => ir(1), "Próximo ponto"));
    if (aqui >= 0) acoes.append(botao("✕ Tirar este ponto", () => { guardar(); c.kf.splice(aqui, 1); c._ultimo = null; depoisDeMudar(); }));
    d.append(r, acoes);
    if (kf.length) {
      const lista = document.createElement("div");
      lista.className = "av-kf-lista";
      kf.forEach((p, i) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = i === aqui ? "ativo" : "";
        b.textContent = `◆ ${relogio(c.inicio + p.t)}`;
        b.title = `x ${Math.round(p.x * 100)}% · y ${Math.round(p.y * 100)}% · tamanho ${Math.round(p.escala * 100)}% · giro ${Math.round(p.rot)}°`;
        b.addEventListener("click", () => irPara(c.inicio + p.t));
        lista.append(b);
      });
      d.append(lista, grupoBotoes([[true, "suave (acelera e freia)"], [false, "linha reta"]], kf[kf.length - 1].suave !== false,
        (v) => c.kf.forEach((p) => (p.suave = v))));
      d.append(botao("Tirar a animação", () => { guardar(); c.kf = []; c._ultimo = null; depoisDeMudar(); status("Animação tirada: ficou parado como está agora."); }));
    }
    return d;
  }
  function clipeDoPonto() {
    const id = [...ev.sel][0];
    const c = id && achar(id);
    if (c && ev.v1.includes(c)) { const p = posicoes().find((q) => q.c === c); return { c, v1: true, u: limitar(ev.T - p.a, 0, p.b - p.a), a: p.a }; }
    if (c && c.inicio != null && !ehTexto(c) && !ehFx(c)) return { c, v1: false, u: limitar(ev.T - c.inicio, 0, dur(c)), a: c.inicio };
    const p = clipeEm(ev.T);
    return p ? { c: p.c, v1: true, u: ev.T - p.a, a: p.a } : null;
  }
  function andarPonto(dir) {
    const alvo = clipeDoPonto();
    const kf = alvo?.c.kf || [];
    const q = dir < 0 ? [...kf].reverse().find((k) => k.t < alvo.u - 0.04) : kf.find((k) => k.t > alvo.u + 0.04);
    if (q) { pausar(); irPara(alvo.a + q.t); desenharInspetor(); }
  }
  /* ---- v2.4: Animação do clipe do Vídeo 1 (keyframes, como no CapCut)
     Uma régua do clipe com os pontos (◆), os botões de ponto e navegação, as curvas e os valores do
     instante da agulha. Mexer num valor com pontos = cria/atualiza o ponto deste instante. */
  /* ---- Animação de entrada e saída: miniaturas que se mexem com a mesma conta da prévia */
  let ladoAnim = "entrada";
  function blocoEntradaSaida(c, p) {
    const d = document.createElement("div");
    d.className = "av-bloco av-es";
    const lado = ladoAnim, atual = c.anim?.[lado];
    const nome = (t) => ANIMACOES_CLIPE.find((a) => a[0] === t)?.[1] || "";
    d.innerHTML = `<p class="rotulo">Animação <span class="av-nota">o clipe chega e vai embora com movimento</span></p>
      <div class="av-vel-modo av-es-lado" role="tablist">
        <button type="button" data-lado="entrada" class="${lado === "entrada" ? "ativo" : ""}">Entrada${c.anim?.entrada ? " ·" : ""}</button>
        <button type="button" data-lado="saida" class="${lado === "saida" ? "ativo" : ""}">Saída${c.anim?.saida ? " ·" : ""}</button></div>
      <div class="av-es-grade">
        <button type="button" data-tipo="" class="${!atual ? "ativo" : ""}"><i class="av-es-palco"><b class="nenhuma">∅</b></i><span>Nenhuma</span></button>
        ${ANIMACOES_CLIPE.map(([id, n]) => `<button type="button" data-tipo="${id}" class="${atual?.tipo === id ? "ativo" : ""}">
          <i class="av-es-palco"><b></b></i><span>${n}</span></button>`).join("")}</div>`;
    d.querySelectorAll("[data-lado]").forEach((b) => b.addEventListener("click", () => { ladoAnim = b.dataset.lado; desenharInspetor(); }));
    // miniatura: a mesma conta, num quadradinho; parada no meio do movimento, anima passando o mouse
    const pose = (b, e) => {
      const t = b.dataset.tipo; if (!t) return;
      const k = deltaAnimacao(t, lado === "entrada" ? e : 1 - e);
      const q = b.querySelector("b");
      q.style.transform = `translate(${k.dx * 100}%, ${k.dy * 100}%) rotate(${k.r}deg) scale(${k.s})`;
      q.style.opacity = k.o;
    };
    let anim = 0;
    const parado = lado === "entrada" ? 0.3 : 0.7;     // parada no meio do movimento, para dar para reconhecer
    d.querySelectorAll(".av-es-grade button").forEach((b) => {
      pose(b, parado);
      b.addEventListener("pointerenter", () => {
        cancelAnimationFrame(anim);
        const t0 = performance.now();
        const passo = (agora) => { const u = ((agora - t0) % 1400) / 1400; pose(b, limitar(u / 0.75, 0, 1)); anim = requestAnimationFrame(passo); };
        anim = requestAnimationFrame(passo);
      });
      b.addEventListener("pointerleave", () => { cancelAnimationFrame(anim); pose(b, parado); });
      b.addEventListener("click", () => {
        guardar();
        const tipo = b.dataset.tipo;
        c.anim = { ...(c.anim || {}) };
        if (tipo) c.anim[lado] = { tipo, dur: c.anim[lado]?.dur || 0.5 };
        else delete c.anim[lado];
        if (!c.anim.entrada && !c.anim.saida) delete c.anim;
        depoisDeMudar();
        if (tipo) verAnimacao(c, lado);
        status(tipo ? `${lado === "entrada" ? "Entrada" : "Saída"}: ${nome(tipo)}.` : `Sem animação de ${lado === "entrada" ? "entrada" : "saída"}.`);
      });
    });
    if (atual) {
      const seg = (v) => `${v.toFixed(1).replace(".", ",")} s`;
      const lim = Math.max(0.1, Math.min(3, dur(c) / 2));
      const desl = deslizante("Duração", Math.min(atual.dur, lim), 0.1, lim, 0.1, seg, (v) => { atual.dur = v; });
      desl.querySelector("input").addEventListener("change", () => verAnimacao(c, lado));
      const ac = document.createElement("div");
      ac.className = "av-insp-acoes";
      ac.append(botao("▶ Ver", () => verAnimacao(c, lado), "Toca o pedaço do clipe com a animação"));
      d.append(desl, ac);
    }
    return d;
  }
  // toca só o trecho da animação (e um pouquinho em volta) para você ver como ficou
  let relogioVer = 0;
  function verAnimacao(c, lado) {
    const p = posicoes().find((q) => q.c.id === c.id);
    if (!p || !c.anim?.[lado]) return;
    const da = durAnim(c, lado);
    const ini = lado === "entrada" ? p.a : Math.max(p.a, p.b - da - 0.35);
    const fim = lado === "entrada" ? Math.min(p.b, p.a + da + 0.35) : p.b - 0.02;
    clearTimeout(relogioVer);
    if (ev.tocando) pausar();
    ev.T = ini; mostrarQuadro();
    tocar();
    relogioVer = setTimeout(() => { if (ev.tocando) pausar(); }, (fim - ini) * 1000);
  }
  function blocoAnimacaoV1(c, p) {
    const d = document.createElement("div");
    d.className = "av-bloco av-anim";
    const kf = c.kf || [], D = p.b - p.a, u = limitar(ev.T - p.a, 0, D);
    const temPontos = kf.length > 1 || (kf.length === 1 && !kf[0].fixo);
    const aqui = temPontos ? kf.findIndex((q) => Math.abs(q.t - u) < 0.04) : -1;
    const r = document.createElement("p"); r.className = "rotulo";
    r.innerHTML = `Keyframes <span class="av-nota">${temPontos
      ? `${plural(kf.length, "ponto", "pontos")} · mexa num valor em outro instante e ele vira um ponto novo`
      : "posição, tamanho, giro, opacidade e volume que mudam com o tempo"}</span>`;
    d.append(r);
    // a régua do clipe: os pontos e a agulha
    const regua = document.createElement("div");
    regua.className = "av-anim-regua";
    regua.title = "Clique para levar a agulha até aqui";
    regua.innerHTML = `<i class="av-anim-agulha" style="left:${(u / D) * 100}%"></i>`;
    if (temPontos) kf.forEach((q, i) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = `av-anim-ponto${i === aqui ? " ativo" : ""}`;
      b.style.left = `${(q.t / D) * 100}%`;
      b.title = `◆ ${relogio(p.a + q.t)} · clique para ir até ele`;
      b.addEventListener("click", (e) => { e.stopPropagation(); irPara(p.a + q.t); desenharInspetor(); });
      regua.append(b);
    });
    regua.addEventListener("click", (e) => {
      const rr = regua.getBoundingClientRect();
      irPara(p.a + limitar((e.clientX - rr.left) / rr.width, 0, 1) * D); desenharInspetor();
    });
    d.append(regua);
    // ponto aqui · anterior · próximo · tirar
    const ir = (dir) => {
      const alvo = dir < 0 ? [...kf].reverse().find((q) => q.t < u - 0.04) : kf.find((q) => q.t > u + 0.04);
      if (alvo) { irPara(p.a + alvo.t); desenharInspetor(); }
    };
    const acoes = document.createElement("div");
    acoes.className = "av-anim-acoes";
    acoes.append(
      botao("◀", () => ir(-1), "Ponto anterior (Alt+←)"),
      botao(aqui >= 0 ? "◆ Ponto aqui ✓" : "◆ Ponto aqui", () => { guardar(); pontoV1(c, u); depoisDeMudar(); },
            "Guarda posição, tamanho, giro, opacidade e volume deste instante (K)"),
      botao("▶", () => ir(1), "Próximo ponto (Alt+→)"));
    if (aqui >= 0) acoes.append(botao("✕", () => { guardar(); c.kf.splice(aqui, 1); if (c.kf.length === 1) c.kf[0].t = 0; depoisDeMudar(); }, "Tirar este ponto"));
    d.append(acoes);
    // valores do instante
    const aj = document.createElement("div");
    aj.className = "av-ajustes av-anim-valores";
    const pct = (v) => `${Math.round(v * 100)}%`, graus = (v) => `${String(+v.toFixed(1)).replace(".", ",")}°`;
    const varia = (k) => kf.length > 1 && Math.max(...kf.map((q) => q[k] ?? PADRAO_V1[k])) - Math.min(...kf.map((q) => q[k] ?? PADRAO_V1[k])) > 1e-4;
    const linha = (rot, campo, min, max, passo, fmt) => {
      const el = deslizante(`${varia(campo) ? '<b class="av-anim-mexe" title="Este valor muda com o tempo">◆</b> ' : ""}${rot}`,
                            valorV1(c, campo, u), min, max, passo, fmt, (v) => { definirV1(c, campo, v, u); mostrarQuadro(); });
      el.querySelector("input").addEventListener("change", () => desenharInspetor());
      return el;
    };
    aj.append(
      linha("Horizontal", "x", -0.5, 1.5, 0.005, (v) => `${Math.round((v - 0.5) * 200)}%`),
      linha("Vertical", "y", -0.5, 1.5, 0.005, (v) => `${Math.round((v - 0.5) * 200)}%`),
      linha("Tamanho", "escala", 0.05, 3, 0.01, pct),
      linha("Girar", "rot", -180, 180, 0.5, graus),
      linha("Opacidade", "opacidade", 0, 1, 0.01, pct));
    if (temSom(c) && !c.congelado) aj.append(linha("Volume", "vol", 0, 2, 0.01, pct));
    d.append(aj);
    // curvas: do trecho que chega no ponto daqui (ou de todos, se a agulha não está num ponto)
    if (kf.length > 1) {
      const atual = aqui > 0 ? curvaDe(kf[aqui]) : curvaDe(kf[kf.length - 1]);
      const cv = document.createElement("div");
      cv.className = "av-anim-curvas";
      cv.innerHTML = `<span>${aqui > 0 ? "Curva até este ponto" : "Curva de todos os trechos"}</span>`;
      CURVAS_KF.forEach(([id, nome, caminho]) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = id === atual ? "ativo" : ""; b.title = nome;
        b.innerHTML = `<svg viewBox="0 0 20 20"><path d="${caminho}"/></svg>`;
        b.addEventListener("click", () => {
          guardar();
          if (aqui > 0) kf[aqui].curva = id; else kf.forEach((q) => (q.curva = id));
          kf.forEach((q) => (q.suave = curvaDe(q) !== "linear"));
          depoisDeMudar(); desenharInspetor();
        });
        cv.append(b);
      });
      d.append(cv);
    }
    if (kf.length) d.append(botao("Tirar a animação", () => { guardar(); c.kf = []; depoisDeMudar(); desenharInspetor(); status("Animação tirada: o clipe voltou ao normal."); }));
    return d;
  }

  /* ---- Fase J: câmera do Vídeo 1 (zoom dinâmico e giro) */
  function blocoCamera(c) {
    const d = document.createElement("div");
    d.className = "av-bloco av-camera";
    const r = document.createElement("p"); r.className = "rotulo";
    r.innerHTML = `Câmera <span class="av-nota">zoom que anda (Ken Burns), zoom parado e girar sem bordas</span>`;
    const z = c.zoom || { de: 1, para: 1, x: 0.5, y: 0.5, suave: true };
    const usar = (novo) => { c.zoom = novo && (Math.abs(novo.de - 1) > 1e-3 || Math.abs(novo.para - 1) > 1e-3) ? novo : null; };
    d.append(r, grupoBotoes([
      ["nada", "nenhum"], ["entrar", "aproximar devagar"], ["sair", "afastar devagar"], ["parado", "zoom parado 1,2×"],
    ], !c.zoom ? "nada" : z.de < z.para ? "entrar" : z.de > z.para ? "sair" : "parado", (v) => {
      const base = { x: z.x, y: z.y, suave: true };
      usar({ nada: null, entrar: { ...base, de: 1, para: 1.3 }, sair: { ...base, de: 1.3, para: 1 }, parado: { ...base, de: 1.2, para: 1.2 } }[v]);
    }));
    const aj = document.createElement("div");
    aj.className = "av-ajustes";
    const vz = (v) => `${v.toFixed(2).replace(".", ",")}×`, pct = (v) => `${Math.round(v * 100)}%`;
    const muda = (f) => (v) => { const n = { ...(c.zoom || z) }; f(n, v); usar(n); mostrarQuadro(); };
    aj.append(
      deslizante("Zoom no começo", z.de, 1, 3, 0.01, vz, muda((n, v) => (n.de = v))),
      deslizante("Zoom no fim", z.para, 1, 3, 0.01, vz, muda((n, v) => (n.para = v))),
      deslizante("Mira horizontal", z.x, 0, 1, 0.01, pct, muda((n, v) => (n.x = v))),
      deslizante("Mira vertical", z.y, 0, 1, 0.01, pct, muda((n, v) => (n.y = v))),
      deslizante("Girar", c.rot || 0, -180, 180, 0.5, (v) => `${String(+v.toFixed(1)).replace(".", ",")}°`, (v) => { c.rot = v; mostrarQuadro(); }));
    d.append(aj);
    return d;
  }

  /* ============================================= Fase L: inteligência artificial (no seu computador) */
  const iaEspera = new Map();                        // tarefa → resolve (quando o Python avisa que acabou)
  let iaSituacao = null;
  async function situacaoIa() { iaSituacao = (await api?.ia_situacao?.()) || []; return iaSituacao; }
  function esperarIa(tarefa) { return new Promise((res) => iaEspera.set(tarefa, res)); }
  function mostrarIa(texto, valor) {
    $("av-ia").hidden = texto == null;
    if (texto != null) $("av-ia-texto").textContent = texto;
    if (valor != null) $("av-ia-barra").style.width = `${Math.round(valor * 100)}%`;
  }
  $("av-ia-cancelar").addEventListener("click", () => { api?.ia_cancelar?.(); mostrarIa("Cancelando…"); });
  const NOMES_IA = { fundo: "Tirando o fundo", rostos: "Procurando rostos", rastrear: "Seguindo o objeto" };
  function receberIa(e) {
    if (e.etapa === "progresso") {
      const baixando = e.tarefa.startsWith("baixar:");
      mostrarIa(`${baixando ? "Baixando o modelo" : NOMES_IA[e.tarefa] || "IA"}… ${Math.round(e.valor * 100)}%`, e.valor);
      return;
    }
    mostrarIa(null);
    const res = iaEspera.get(e.tarefa);
    iaEspera.delete(e.tarefa);
    if (!e.ok) {
      if (e.cancelado) status("Cancelado.");
      else if (e.problema) avisar(e.problema.titulo, e.problema.mensagem, true, e.problema.dica);
    }
    res?.(e.ok ? e : null);
  }
  // baixa o modelo na primeira vez (pergunta antes)
  async function garantirModelo(id) {
    const m = (await situacaoIa()).find((x) => x.id === id);
    if (!m) return false;
    if (m.baixado) return true;
    if (!confirm(`Para isso o GG-TIC precisa baixar o modelo "${m.nome}" (${String(m.mb).replace(".", ",")} MB), uma vez só.\nTudo roda no seu computador; nada do seu vídeo sai daqui.\n\nBaixar agora?`)) return false;
    if (!(await api.ia_baixar(id))) { status("Já tem um trabalho de IA rodando.", true); return false; }
    mostrarIa("Baixando o modelo…", 0);
    return !!(await esperarIa(`baixar:${id}`));
  }
  async function rodarIa(tarefa, chamada) {
    if (!(await chamada())) { status("Já tem um trabalho de IA rodando. Espere ou cancele.", true); return null; }
    mostrarIa(`${NOMES_IA[tarefa]}…`, 0);
    return esperarIa(tarefa);
  }
  // ---- coordenadas: fonte (0–1 do quadro original) ↔ palco (0–1 do quadro final)
  function fonteParaPalco(info, xs, ys) {
    const A = proporcaoFinal(), W = info.largura, H = info.altura;
    if (precisaDesfocar(info)) {
      const as = W / H;
      return as > A ? { x: xs, y: 0.5 + (ys - 0.5) * (A / as), kx: 1, ky: A / as }
                    : { x: 0.5 + (xs - 0.5) * (as / A), y: ys, kx: as / A, ky: 1 };
    }
    const r = recorte(W, H, A);
    return { x: (xs * W - r.x) / r.w, y: (ys * H - r.y) / r.h, kx: W / r.w, ky: H / r.h };
  }
  function palcoParaFonte(info, xp, yp) {
    const A = proporcaoFinal(), W = info.largura, H = info.altura;
    if (precisaDesfocar(info)) {
      const as = W / H;
      return as > A ? { x: xp, y: 0.5 + (yp - 0.5) / (A / as), kx: 1, ky: as / A } : { x: 0.5 + (xp - 0.5) / (as / A), y: yp, kx: A / as, ky: 1 };
    }
    const r = recorte(W, H, A);
    return { x: (r.x + xp * r.w) / W, y: (r.y + yp * r.h) / H, kx: r.w / W, ky: r.h / H };
  }
  // ---- 1) tirar o fundo de um vídeo por cima
  function blocoIaSobre(c) {
    const d = document.createElement("div");
    d.className = "av-bloco av-ia-bloco";
    const f = fonte(c);
    const r = document.createElement("p"); r.className = "rotulo";
    r.innerHTML = `✨ Tirar o fundo (IA) <span class="av-nota">recorta a pessoa, sem tela verde · roda no seu computador</span>`;
    d.append(r);
    if (f.info.previa_alfa) {
      d.append(grupoBotoes([[false, "com o fundo"], [true, "só a pessoa"]], !!c.sem_fundo, (v) => (c.sem_fundo = v)));
    } else {
      d.append(botao("✨ Tirar o fundo deste vídeo", async () => {
        if (!(await garantirModelo("fundo"))) return;
        const r2 = await rodarIa("fundo", () => api.ia_remover_fundo(c.fonte));
        if (!r2) return;
        f.info.matte = true; f.info.previa_alfa = r2.resultado.url;
        guardar(); c.sem_fundo = true; depoisDeMudar();
        status(`Fundo tirado em ${relogio(r2.segundos, false)}. Os outros clipes deste vídeo também podem usar (sem refazer).`);
      }, "A primeira vez leva alguns minutos (o vídeo inteiro é analisado); depois fica guardado"));
    }
    return d;
  }
  // ---- 2) desfocar rostos de um clipe do Vídeo 1
  function blocoIaRostos(c) {
    const d = document.createElement("div");
    d.className = "av-bloco av-ia-bloco";
    const r = document.createElement("p"); r.className = "rotulo";
    r.innerHTML = `✨ Rostos (IA) <span class="av-nota">acha os rostos deste clipe e põe um desfoque que segue cada um</span>`;
    d.append(r, botao("✨ Desfocar os rostos", async () => {
      if (!(await garantirModelo("rostos"))) return;
      const r2 = await rodarIa("rostos", () => api.ia_rostos(c.fonte, c.ini, c.fim));
      if (!r2) return;
      const trilhas = r2.resultado || [];
      if (!trilhas.length) return status("Nenhum rosto encontrado neste clipe.");
      const p = posicoes().find((q) => q.c.id === c.id), info = fonte(c).info, v = vel(c);
      const seq = (ts) => p.a + (ts - c.ini) / v;
      guardar();
      trilhas.forEach((tr) => {
        const inicio = limitar(seq(tr.inicio), 0, total() - MINIMO), fim = limitar(seq(tr.fim) + 0.3, inicio + MINIMO, total());
        const pts = tr.pontos.map((q) => {
          const g = fonteParaPalco(info, q.x, q.y);
          return { t: +(seq(q.t) - inicio).toFixed(3), x: g.x, y: g.y, escala: 1, opacidade: 1, rot: 0, suave: false };
        });
        const g0 = fonteParaPalco(info, 0.5, 0.5);
        ev.fx.push({ id: novoId(), regiao: true, inicio, ini: 0, fim: fim - inicio, vel: 1, x: pts[0].x, y: pts[0].y,
                     w: limitar(tr.w * g0.kx * 1.45, 0.03, 1), h: limitar(tr.h * g0.ky * 1.45, 0.03, 1),
                     forma: "elipse", tipo: "desfoque", forca: 0.75, kf: pts.length > 1 ? pts : [] });
      });
      depoisDeMudar();
      status(`${trilhas.length} rosto${trilhas.length > 1 ? "s" : ""} com desfoque que acompanha. Confira na prévia; cada um vira uma região (dá para mudar ou apagar).`);
    }, "Procura rostos em todo o clipe (8 vezes por segundo)"));
    return d;
  }
  // ---- 3) seguir um objeto (sobreposição ou região)
  function blocoSeguir(c) {
    const d = document.createElement("div");
    d.className = "av-bloco av-ia-bloco";
    const r = document.createElement("p"); r.className = "rotulo";
    const regiao = faixaDe(c.id) === "fx";
    r.innerHTML = `🎯 Seguir um objeto <span class="av-nota">${regiao
      ? "ponha a região em cima do objeto e clique: ela anda com ele"
      : "ponha isto em cima do objeto (ex.: um adesivo na bola) e clique: vira uma animação que segue"}</span>`;
    d.append(r, botao("🎯 Seguir daqui", async () => {
      const p = clipeEm(ev.T);
      if (!p || ehFoto(p.c)) return status("Ponha a agulha num trecho de vídeo do Vídeo 1.", true);
      const info = fonte(p.c).info, v = vel(p.c);
      const u0 = ev.T - c.inicio;
      if (u0 < 0 || u0 > dur(c)) return status("Ponha a agulha dentro do tempo deste item.", true);
      const atual = { x: c.x, y: c.y };
      const larg = regiao ? c.w : c.escala * 0.7, alt = regiao ? c.h : c.escala * 0.7 * (fonte(c).info.altura / fonte(c).info.largura) * proporcaoFinal();
      const s0 = palcoParaFonte(info, atual.x, atual.y);
      const caixa = { x: s0.x, y: s0.y, w: limitar(larg * s0.kx, 0.01, 1), h: limitar(alt * s0.ky, 0.01, 1) };
      const tsIni = p.c.ini + (ev.T - p.a) * v;
      const tsFim = Math.min(p.c.fim, p.c.ini + (Math.min(c.inicio + dur(c), p.b) - p.a) * v);
      const r2 = await rodarIa("rastrear", () => api.ia_rastrear(p.c.fonte, tsIni, tsFim, caixa));
      if (!r2) return;
      const pts = r2.resultado || [];
      if (pts.length < 2) return status("Não consegui seguir: o objeto precisa ter contraste e aparecer bem no começo.", true);
      guardar();
      const base = { escala: c.escala ?? 1, opacidade: c.opacidade ?? 1, rot: c.rot || 0 };
      c.kf = pts.map((q) => {
        const g = fonteParaPalco(info, q.x, q.y);
        return { ...base, t: +(p.a + (q.t - p.c.ini) / v - c.inicio).toFixed(3), x: g.x, y: g.y, suave: false };
      });
      c._ultimo = null;
      depoisDeMudar();
      const ate = c.inicio + c.kf[c.kf.length - 1].t;
      status(`Seguindo até ${relogio(ate)}${ate < Math.min(c.inicio + dur(c), p.b) - 0.3 ? " (aí o objeto saiu de vista ou mudou demais)" : ""}. São ${c.kf.length} pontos de animação.`);
    }, "Funciona dentro do clipe do Vídeo 1 que está na agulha"));
    return d;
  }

  /* ---- desfoque/pixelado de regiões */
  const fxEl = new Map();
  function novaRegiao(tipo = "desfoque") {
    if (!ev.v1.length) return status("Abra um vídeo primeiro.");
    guardar();
    const inicio = ev.T >= total() - MINIMO ? 0 : ev.T;
    const f = { id: novoId(), regiao: true, inicio, ini: 0, fim: Math.min(4, total() - inicio), vel: 1,
                x: 0.5, y: 0.45, w: 0.22, h: 0.28, forma: "elipse", tipo, forca: 0.6 };
    ev.fx.push(f);
    ev.sel = new Set([f.id]);
    depoisDeMudar();
    abrirAba("clipe");
    status("Arraste a região no palco até o que quer esconder; a bolinha muda o tamanho.");
  }
  function desenharFx(pw = palco.clientWidth, ph = palco.clientHeight) {
    const camadaF = $("av-fx");
    const vivos = new Set(ev.fx.map((f) => f.id));
    fxEl.forEach((el, id) => { if (!vivos.has(id)) { el.remove(); fxEl.delete(id); } });
    ev.fx.forEach((f) => {
      sincronizarMovimento(f);
      let el = fxEl.get(f.id);
      if (!el) {
        el = document.createElement("div");
        el.className = "av-regiao";
        el.addEventListener("pointerdown", (e) => moverSobreposicao(e, f.id));
        camadaF.appendChild(el);
        fxEl.set(f.id, el);
      }
      const ativo = ativoV2(f, ev.T);
      el.hidden = !ativo;
      if (!ativo) return;
      const w = f.w * pw, h = f.h * ph;
      const borrao = f.tipo === "pixel" ? 6 + 10 * f.forca : (4 + 46 * f.forca) * (ph / (tamanhoFinal()[1] || 1080)) * 1.2;
      Object.assign(el.style, { left: `${f.x * pw - w / 2}px`, top: `${f.y * ph - h / 2}px`, width: `${w}px`, height: `${h}px`,
                                borderRadius: f.forma === "elipse" ? "50%" : "2px",
                                backdropFilter: `blur(${borrao.toFixed(1)}px)${f.tipo === "pixel" ? " contrast(1.1)" : ""}`,
                                webkitBackdropFilter: `blur(${borrao.toFixed(1)}px)` });
      el.classList.toggle("pixel", f.tipo === "pixel");
    });
  }
  function inspetorRegiao(box, c) {
    const titulo = document.createElement("p");
    titulo.className = "av-insp-titulo"; titulo.textContent = c.tipo === "pixel" ? "▦ Pixelado" : "◌ Desfoque";
    const sub = document.createElement("p"); sub.className = "av-insp-sub";
    sub.textContent = "Esconde um pedaço da imagem (rosto, placa, tela…). Arraste no palco; a bolinha muda o tamanho.";
    const pct = (v) => `${Math.round(v * 100)}%`;
    const tipo = grupoBotoes([["desfoque", "desfocar"], ["pixel", "pixelar"]], c.tipo, (v) => (c.tipo = v));
    const forma = grupoBotoes([["elipse", "◯ oval"], ["retangulo", "▭ retângulo"]], c.forma, (v) => (c.forma = v));
    const aj = document.createElement("div"); aj.className = "av-ajustes";
    const lw = deslizante("Largura", c.w, 0.02, 1, 0.005, pct, (v) => (c.w = v));
    const lh = deslizante("Altura", c.h, 0.02, 1, 0.005, pct, (v) => (c.h = v));
    [[lw, "w"], [lh, "h"]].forEach(([el, k]) => {
      el.dataset.aoVivo = "1";
      el.addEventListener("atualizar", () => { el.querySelector("input").value = c[k]; el.querySelector("output").textContent = pct(c[k]); });
    });
    aj.append(deslizante("Força", c.forca, 0.05, 1, 0.01, pct, (v) => (c.forca = v)), lw, lh);
    const campos = document.createElement("div"); campos.className = "av-campos";
    campos.append(
      campoTempo("Começa em", c.inicio, (v) => (c.inicio = limitar(v, 0, Math.max(0, total() - MINIMO)))),
      campoTempo("Duração", dur(c), (v) => (c.fim = limitar(v, MINIMO, 3600))));
    const nota = document.createElement("p"); nota.className = "av-nota-longa";
    nota.textContent = "Na prévia o pixelado aparece como um desfoque forte; no arquivo final ele sai em quadradinhos.";
    const r = (t) => { const p = document.createElement("p"); p.className = "rotulo"; p.textContent = t; return p; };
    box.append(titulo, sub, r("Efeito"), tipo, forma, aj, r("Tempo"), campos, nota, blocoSeguir(c), botoesClipe());
  }
  $("av-desfocar").addEventListener("click", () => novaRegiao());

  /* ---- cor avançada: níveis + curva viram UMA tabela (igual a efeitos.curva_de_cor no Python) */
  function curvaDeCor(x, n, curva) {
    let v = n.branco - n.preto < 1e-6 ? 0 : limitar((x - n.preto) / (n.branco - n.preto), 0, 1);
    v = Math.pow(v, 1 / n.gama);
    const pts = [[0, 0], [0.25, curva[0]], [0.5, curva[1]], [0.75, curva[2]], [1, 1]];
    for (let i = 0; i < 4; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      if (v <= x1) return y0 + (y1 - y0) * (v - x0) / (x1 - x0);
    }
    return 1;
  }
  // a prévia usa um filtro SVG (feComponentTransfer) com essa tabela
  const svgNS = "http://www.w3.org/2000/svg";
  const svgFiltro = document.createElementNS(svgNS, "svg");
  svgFiltro.setAttribute("width", "0"); svgFiltro.setAttribute("height", "0");
  svgFiltro.style.position = "absolute";
  svgFiltro.innerHTML = `<filter id="av-curva" color-interpolation-filters="sRGB"><feComponentTransfer>
      <feFuncR type="table"/><feFuncG type="table"/><feFuncB type="table"/></feComponentTransfer></filter>`;
  document.body.appendChild(svgFiltro);
  function filtroAvancado(cor) {
    if (!cor.niveis) return "";
    const neutro = cor.niveis.preto === 0 && cor.niveis.branco === 1 && cor.niveis.gama === 1 &&
                   cor.curva.every((v, i) => v === [0.25, 0.5, 0.75][i]);
    let f = "";
    if (!neutro) {
      const tabela = Array.from({ length: 17 }, (_, i) => curvaDeCor(i / 16, cor.niveis, cor.curva).toFixed(4)).join(" ");
      svgFiltro.querySelectorAll("feFuncR, feFuncG, feFuncB").forEach((fn) => fn.setAttribute("tableValues", tabela));
      f += " url(#av-curva)";
    }
    if (cor.matiz) f += ` hue-rotate(${cor.matiz}deg)`;
    return f;
  }

  const CURVAS = [["neutra", [0.25, 0.5, 0.75]], ["contraste suave", [0.2, 0.5, 0.8]], ["contraste forte", [0.14, 0.5, 0.86]],
                  ["mais claro", [0.33, 0.62, 0.85]], ["mais escuro", [0.17, 0.39, 0.66]], ["desbotado", [0.32, 0.53, 0.72]]];
  const NOMES_HSL = [["r", "vermelho", "#E0524F"], ["y", "amarelo", "#E8C547"], ["g", "verde", "#5BBE5B"],
                     ["c", "ciano", "#4CC6D2"], ["b", "azul", "#4D74E0"], ["m", "magenta", "#C55BC9"]];
  let corHsl = "r";
  function desenharCorAvancada() {
    const box = $("av-cor-avancada");
    if (!box) return;
    box.innerHTML = "";
    const r = (t, nota) => { const p = document.createElement("p"); p.className = "rotulo"; p.innerHTML = t + (nota ? ` <span class="av-nota">${nota}</span>` : ""); return p; };
    const mudar = (f) => (v) => { f(v); aplicarCor(); desenharEditorCurva(); marcarMudanca(); };
    // níveis
    const niv = document.createElement("div"); niv.className = "av-ajustes";
    const dec = (v) => v.toFixed(2).replace(".", ",");
    niv.append(
      deslizante("Preto", ev.cor.niveis.preto, 0, 0.4, 0.005, dec, mudar((v) => (ev.cor.niveis.preto = v))),
      deslizante("Branco", ev.cor.niveis.branco, 0.6, 1, 0.005, dec, mudar((v) => (ev.cor.niveis.branco = v))),
      deslizante("Gama", ev.cor.niveis.gama, 0.3, 3, 0.01, dec, mudar((v) => (ev.cor.niveis.gama = v))));
    // curva: editor com 3 pontos arrastáveis
    const editor = document.createElement("div");
    editor.className = "av-curva";
    editor.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" id="av-curva-svg">
        <path class="grade" d="M25 0V100M50 0V100M75 0V100M0 25H100M0 50H100M0 75H100"/>
        <path class="diagonal" d="M0 100L100 0"/><path class="linha" id="av-curva-linha"/></svg>
        <i data-p="0"></i><i data-p="1"></i><i data-p="2"></i>`;
    editor.querySelectorAll("i").forEach((ponto) => ponto.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      const k = Number(ponto.dataset.p);
      guardar();
      ponto.setPointerCapture(e.pointerId);
      const mover = (m) => {
        const rr = editor.getBoundingClientRect();
        ev.cor.curva[k] = +limitar(1 - (m.clientY - rr.top) / rr.height, 0, 1).toFixed(3);
        aplicarCor(); desenharEditorCurva(); marcarMudanca();
      };
      ponto.addEventListener("pointermove", mover);
      ponto.addEventListener("pointerup", () => ponto.removeEventListener("pointermove", mover), { once: true });
    }));
    const presets = grupoBotoes(CURVAS.map(([nome, v]) => [nome, nome]), (CURVAS.find(([, v]) => v.every((x, i) => x === ev.cor.curva[i])) || [""])[0],
                                (nome) => { ev.cor.curva = [...CURVAS.find(([n]) => n === nome)[1]]; aplicarCor(); }, "av-escolhas av-pequenas");
    // matiz geral
    const mat = document.createElement("div"); mat.className = "av-ajustes";
    mat.append(deslizante("Matiz geral", ev.cor.matiz, -180, 180, 1, (v) => `${v > 0 ? "+" : ""}${Math.round(v)}°`, mudar((v) => (ev.cor.matiz = v))));
    // cor por cor
    const chips = document.createElement("div"); chips.className = "av-hsl";
    NOMES_HSL.forEach(([k, nome, cor]) => {
      const b = document.createElement("button");
      b.type = "button"; b.title = nome; b.style.background = cor;
      const v = ev.cor.hsl[k];
      b.className = (k === corHsl ? "ativo" : "") + (v.h || v.s ? " mudado" : "");
      b.addEventListener("click", () => { corHsl = k; desenharCorAvancada(); });
      chips.appendChild(b);
    });
    const hs = document.createElement("div"); hs.className = "av-ajustes";
    const nomeAtual = NOMES_HSL.find(([k]) => k === corHsl)[1];
    hs.append(
      deslizante(`Matiz (${nomeAtual})`, ev.cor.hsl[corHsl].h, -60, 60, 1, (v) => `${v > 0 ? "+" : ""}${Math.round(v)}°`, (v) => { ev.cor.hsl[corHsl].h = v; marcarMudanca(); esconderExato(); }),
      deslizante(`Saturação (${nomeAtual})`, ev.cor.hsl[corHsl].s, -1, 1, 0.01, (v) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}%`, (v) => { ev.cor.hsl[corHsl].s = v; marcarMudanca(); esconderExato(); }));
    hs.querySelectorAll("input").forEach((i) => i.addEventListener("change", () => desenharCorAvancada()));
    box.append(r("Níveis"), niv, r("Curva", "arraste os 3 pontos"), editor, presets, r("Matiz"), mat,
               r("Cor por cor", "só aparece na prévia exata"), chips, hs,
               botao("Prévia exata deste quadro", previaExata, "O FFmpeg faz este quadro igual ao arquivo final"));
    desenharEditorCurva();
  }
  // os controles da cor mudam o projeto inteiro: guardam no "desfazer" uma vez por gesto
  function desenharEditorCurva() {
    const linha = $("av-curva-linha");
    if (!linha) return;
    const pts = Array.from({ length: 33 }, (_, i) => `${(i / 32) * 100} ${100 - curvaDeCor(i / 32, ev.cor.niveis, ev.cor.curva) * 100}`);
    linha.setAttribute("d", "M" + pts.join("L"));
    document.querySelectorAll(".av-curva i").forEach((ponto) => {
      const k = Number(ponto.dataset.p);
      ponto.style.left = `${[25, 50, 75][k]}%`;
      ponto.style.top = `${100 - ev.cor.curva[k] * 100}%`;
    });
  }

  /* ---- prévia exata: o FFmpeg faz o quadro da agulha (igual ao arquivo final) */
  async function previaExata() {
    if (!api?.edicao_quadro || !ev.v1.length) return;
    pausar();
    status("Fazendo a prévia exata…");
    const r = await api.edicao_quadro(projeto(), ev.T);
    if (r.problema) return avisar(r.problema.titulo, r.problema.mensagem, true, r.problema.dica);
    const img = $("av-exato");
    img.src = r.url;
    img.hidden = false;
    $("av-exato-selo").hidden = false;
    status("Prévia exata deste quadro. Ela some quando você toca ou muda algo.");
  }
  function esconderExato() {
    const img = $("av-exato");
    if (img && !img.hidden) { img.hidden = true; $("av-exato-selo").hidden = true; }
  }

  /* ============================================= projeto e resumo */
  const r3 = (n) => +n.toFixed(3);
  const projeto = () => ({
    v1: ev.v1.map((c, i) => ({ fonte: c.fonte, ini: r3(c.ini), fim: r3(c.fim), vel: c.curva ? 1 : vel(c),
                               curva: c.curva ? c.curva.map((q) => ({ s: r3(q.s), v: r3(q.v) })) : null,
                               anim: c.anim ? JSON.parse(JSON.stringify(c.anim)) : null,
                               vol: r3(c.vol ?? 1), mudo: !!c.mudo, estab: c.estab || 0, afade_in: r3(c.afade_in || 0), afade_out: r3(c.afade_out || 0),
                               congelado: c.congelado ? r3(c.congelado) : null,
                               zoom: c.zoom ? { ...c.zoom } : null, rot: r3(c.rot || 0), ruido: c.ruido || 0, voz: !!c.voz, zumbido: !!c.zumbido, efeito_voz: c.efeito_voz || null,
                               // imagem: aparecer/sumir no preto e transparência (faltavam: o arquivo saía sem eles)
                               fade_in: r3(c.fade_in || 0), fade_out: r3(c.fade_out || 0), opacidade: r3(c.opacidade ?? 1),
                               kf: (c.kf || []).map((q) => ({ ...q })),                // keyframes do clipe (v2.4)
                               transicao: i > 0 && c.transicao ? { tipo: c.transicao.tipo, dur: r3(c.transicao.dur) } : null })),
    a2: ev.a2.map((m) => ({ fonte: m.fonte, ini: r3(m.ini), fim: r3(m.fim), inicio: r3(m.inicio), vol: r3(m.vol),
                            fade_in: r3(m.fade_in || 0), fade_out: r3(m.fade_out || 0), ruido: m.ruido || 0, voz: !!m.voz,
                            zumbido: !!m.zumbido, narracao: !!m.narracao, efeito_voz: m.efeito_voz || null })),
    som: { ...ev.som },
    fx: ev.fx.map((f) => ({ inicio: r3(f.inicio), dur: r3(dur(f)), x: r3(f.x), y: r3(f.y), w: r3(f.w), h: r3(f.h),
                            forma: f.forma, tipo: f.tipo, forca: r3(f.forca), kf: (f.kf || []).map((p) => ({ ...p })) })),
    tx: ev.tx.map((t) => ({ texto: t.texto, inicio: r3(t.inicio), dur: r3(dur(t)), fonte: t.fonte, tamanho: r3(t.tamanho),
                            x: r3(t.x), y: r3(t.y), alinhamento: t.alinhamento, cor: t.cor, contorno: { ...t.contorno },
                            sombra: { ...t.sombra }, caixa: { ...t.caixa }, entrada: { ...t.entrada }, saida: { ...t.saida } })),
    v2: ev.v2.map((o) => ({ fonte: o.fonte, ini: r3(o.ini), fim: r3(o.fim), inicio: r3(o.inicio), vel: vel(o),
                            fade_in: o.fade_in || 0, fade_out: o.fade_out || 0, borda: o.borda || null, som: r3(o.som || 0),
                            chroma: o.chroma?.ligado ? { ...o.chroma } : null, mascara: o.mascara?.forma ? { ...o.mascara } : null,
                            x: r3(o.x), y: r3(o.y), escala: r3(o.escala), opacidade: r3(o.opacidade), rot: r3(o.rot || 0),
                            ruido: o.ruido || 0, voz: !!o.voz, zumbido: !!o.zumbido, efeito_voz: o.efeito_voz || null, sem_fundo: !!o.sem_fundo,
                            kf: (o.kf || []).map((p) => ({ ...p })) })),
    formato: ev.formato, preenchimento: ev.preenchimento,
    enquadramento: { ...ev.enq }, cor: clonar(ev.cor), resolucao: ev.resolucao, exportar: { ...ev.exportar },
  });
  function resumo() {
    if (!ev.principal) return;
    const T = total();
    const [l, a] = ev.v1.length ? tamanhoFinal() : [0, 0];
    const partes = [`${l}×${a}`, `${ev.v1.length} clipe${ev.v1.length === 1 ? "" : "s"}`];
    if (ev.v2.length) partes.push(`${ev.v2.length} por cima`);
    if (ev.tx.length) partes.push(`${ev.tx.length} texto${ev.tx.length > 1 ? "s" : ""}`);
    if (ev.a2.length) partes.push(`${ev.a2.length} música${ev.a2.length > 1 ? "s" : ""}`);
    $("av-resumo").innerHTML = `${relogio(T, false)} <i>· ${partes.join(" · ")}</i>`;
    $("av-tempo-final").textContent = ev.marcadores.length ? `${ev.marcadores.length} marcador${ev.marcadores.length > 1 ? "es" : ""}` : "";
    $("av-total").textContent = relogio(T, false);
    $("av-exportar").disabled = T < 0.05;
    // sem nada na linha do tempo, as ferramentas que agem na agulha ficam apagadas (antes pareciam ativas)
    for (const id of ["av-dividir", "av-antes", "av-depois", "av-texto", "av-desfocar", "av-congelar", "av-marcador", "av-narrar"])
      $(id).disabled = T < 0.05;
    $("av-momentos").disabled = T < 0.05;
    $("av-momentos").classList.toggle("ativo", ev.marcadores.some((m) => m.auto));
  }
  function marcarMudanca() {
    ev.mudou = true;
    if (!restaurando && estadoBase != null) confirmarDepois();
    rascunhoMudou = true;
    if (typeof marcarNaoSalvo === "function" && ev.principal) marcarNaoSalvo(true);
    resumoExportar?.();
    if (!ev.exportando) $("av-pronto").hidden = true;
    resumo();
    if (abaAtual === "capa") desenharCapa();
  }
  function depoisDeMudar() {
    esconderExato();
    if (abaAtual === "falas") queueMicrotask(desenharFalas);
    ajustarTransicoes();
    ev.T = Math.min(ev.T, total());
    if (!pop.hidden && popIndice >= ev.v1.length) fecharPop();
    iconeOriginal();
    desenharLinha();
    desenharPalco();
    mostrarQuadro();
    resumo();
    atualizarBotoes();
    desenharInspetor();
    marcarMudanca();
    confirmar();                                     // operações viram um passo na hora
  }

  /* ============================================= exportar */
  $("av-destino").addEventListener("click", async () => {
    const pasta = await api?.edicao_destino?.();
    if (pasta) { ev.destino = pasta; $("av-destino-nome").textContent = pasta; }
  });
  // Fase K: exportar em segundo plano. Cada clique entra numa fila; dá para continuar editando.
  let inicioExport = 0;
  ev.fila = [];
  $("av-exportar").addEventListener("click", async () => {
    if (!ev.principal) return;
    pausar();
    const p = projeto();
    if (!p.v1.length) return status("O Vídeo 1 está vazio.", true);
    const id = await api.edicao_exportar(p, ev.destino);
    if (!id) return status("Não consegui começar a exportação.", true);
    status(ev.exportando ? "Entrou na fila: começa quando a exportação atual terminar. Pode continuar editando."
                         : "Exportando em segundo plano: pode continuar editando.");
  });
  $("av-cancelar").addEventListener("click", () => { api?.edicao_cancelar_exportacao?.(); $("av-fila").textContent = "Cancelando…"; });
  function mostrarFila(fila) {
    const antes = ev.exportando;
    ev.fila = fila || [];
    ev.exportando = ev.fila.length > 0;
    const atual = ev.fila.find((t) => t.estado === "exportando");
    if (atual && (!antes || atual.id !== mostrarFila.atual)) { inicioExport = Date.now(); mostrarFila.atual = atual.id; $("av-progresso-barra").style.width = "0"; }
    $("av-progresso").hidden = !ev.exportando;
    $("av-fila").hidden = !ev.exportando;
    $("av-cancelar").hidden = !ev.exportando;
    $("av-exportar").textContent = ev.exportando ? "Exportar de novo (fila)" : "Exportar vídeo";
    $("av-abrir-exportar").classList.toggle("exportando", ev.exportando);
    if (!ev.exportando) { $("av-btn-exportar-texto").textContent = "Exportar"; $("av-btn-prog").style.width = "0"; }
    if (ev.exportando) $("av-pronto").hidden = true;
    textoFila(atual?.valor || 0);
    resumo();
  }
  function textoFila(valor) {
    if (!ev.exportando) return;
    const passou = (Date.now() - inicioExport) / 1000;
    const resta = valor > 0.03 ? passou / valor - passou : null;
    const espera = ev.fila.filter((t) => t.estado === "na fila").length;
    $("av-fila").textContent = `Exportando ${Math.round(valor * 100)}%${resta != null ? ` · falta ${relogio(resta, false)}` : ""}`
      + (espera ? ` · mais ${espera} na fila` : "") + " · pode continuar editando";
    $("av-btn-exportar-texto").textContent = `Exportando ${Math.round(valor * 100)}%`;
    $("av-btn-prog").style.width = `${(valor * 100).toFixed(1)}%`;
  }
  function terminarExport() { mostrarFila([]); }
  $("av-pronto-pasta").addEventListener("click", () => ev.exportado && api?.abrir_pasta_de?.(ev.exportado));

  /* ============================================= levar para Legendas */
  $("av-legendar").addEventListener("click", async () => {
    if (!ev.exportado || !api?.edicao_legendar) return;
    if (["transcrevendo", "finalizando", "lote"].includes(estado.fase)) {
      return avisar("Legendas está ocupado", "Espere o trabalho em Legendas terminar.");
    }
    if (estado.fase === "revisar" && !confirm("Abrir este vídeo em Legendas? A revisão que está aberta lá será fechada.")) return;
    const video = await api.edicao_legendar(ev.exportado);
    if (!video) return;
    pausar();
    window.aplicarVideoEscolhido?.(video, true);
    entrarNoAtelie("legendas");
  });

  /* ============================================= sair */
  $("av-voltar").addEventListener("click", () => {
    pausar();
    mostrarMenu();
  });

  /* ============================================= teclado (atalhos configuráveis) */
  // Cada ação tem uma tecla. A tecla vira um texto: "ctrl+shift+z", "espaço", "s", "arrowleft"…
  const ACOES = [
    ["tocar", "Tocar / pausar", "espaço"], ["dividir", "Dividir na agulha", "s"], ["remover", "Remover escolhidos", "delete"],
    ["duplicar", "Duplicar", "ctrl+d"], ["copiar", "Copiar", "ctrl+c"], ["recortar", "Recortar", "ctrl+x"], ["colar", "Colar", "ctrl+v"],
    ["desfazer", "Desfazer", "ctrl+z"], ["refazer", "Refazer", "ctrl+shift+z"], ["tudo", "Escolher tudo", "ctrl+a"],
    ["antes", "Cortar antes da agulha", "["], ["depois", "Cortar depois da agulha", "]"],
    ["marcador", "Marcador", "m"], ["marcaAnt", "Marcador anterior", ","], ["marcaProx", "Próximo marcador", "."],
    ["ponto", "Ponto de animação (keyframe) na agulha", "k"], ["pontoAnt", "Ponto de animação anterior", "alt+arrowleft"],
    ["pontoProx", "Próximo ponto de animação", "alt+arrowright"],
    ["congelar", "Congelar quadro", "f"], ["transicao", "Transição no corte mais perto", "t"], ["ima", "Ligar/desligar ímã", "n"],
    ["texto", "Novo texto", ""], ["desfocar", "Nova região de desfoque", ""],
    ["andarEsq", "Andar para trás (segurar)", "a"], ["andarDir", "Andar para frente (segurar)", "d"],
    ["quadroAnt", "Um quadro para trás", "arrowleft"], ["quadroProx", "Um quadro para frente", "arrowright"],
    ["segAnt", "1 segundo para trás", "shift+arrowleft"], ["segProx", "1 segundo para frente", "shift+arrowright"],
    ["inicio", "Ir para o começo", "home"], ["fim", "Ir para o fim", "end"],
    ["aproximar", "Aproximar a linha do tempo", "+"], ["afastar", "Afastar a linha do tempo", "-"],
    ["salvar", "Salvar projeto", "ctrl+s"], ["salvarComo", "Salvar como", "ctrl+shift+s"], ["abrirProj", "Abrir projeto", "ctrl+o"],
    ["exportar", "Exportar", "ctrl+e"],
  ];
  const PADRAO = Object.fromEntries(ACOES.map(([id, , t]) => [id, t]));
  let atalhos = { ...PADRAO };
  (async () => {
    try { const salvos = await api?.atalhos_carregar?.(); if (salvos) atalhos = { ...PADRAO, ...salvos }; } catch { /* usa o padrão */ }
  })();
  const NOMES_TECLA = { " ": "espaço", arrowleft: "←", arrowright: "→", arrowup: "↑", arrowdown: "↓", delete: "Delete",
                        backspace: "Backspace", home: "Home", end: "End", espaço: "Espaço", enter: "Enter", tab: "Tab" };
  function comboDe(e) {
    let k = e.key.toLowerCase();
    if (k === " " || e.code === "Space") k = "espaço";
    if (["control", "shift", "alt", "meta"].includes(k)) return null;
    if (k === "=") k = "+";
    const partes = [];
    if (e.ctrlKey || e.metaKey) partes.push("ctrl");
    if (e.shiftKey && k.length > 1) partes.push("shift");            // Shift só conta com teclas "nomeadas"…
    if (e.shiftKey && /^[a-z0-9]$/.test(k)) partes.push("shift");    // …e com letras/números
    if (e.altKey) partes.push("alt");
    partes.push(k);
    return partes.join("+");
  }
  const mostrarCombo = (c) => !c ? "—" : c.split("+").map((x) => ({ ctrl: "Ctrl", shift: "Shift", alt: "Alt" }[x]
    || NOMES_TECLA[x] || (x.length === 1 ? x.toUpperCase() : x))).join(" + ");

  // a dica (no estilo do programa) é a mesma em todo o GG-TIC: ver app.js → "dicas". Daqui só sai o atalho atual.
  window.teclaDaAcao = (acao) => (atalhos[acao] ? mostrarCombo(atalhos[acao]) : "");

  const FAZER = {
    tocar: alternarTocar, dividir, remover, duplicar, copiar, recortar: () => { if (copiar()) remover(); }, colar,
    desfazer, refazer: refazerOp, tudo: () => selecionar(todos().map((c) => c.id)),
    antes: () => cortarLado("antes"), depois: () => cortarLado("depois"),
    marcador: adicionarMarcador, marcaAnt: () => pularMarcador(-1), marcaProx: () => pularMarcador(1),
    congelar, ima: () => { $("av-encaixe").checked = !$("av-encaixe").checked; status(`Ímã ${$("av-encaixe").checked ? "ligado" : "desligado"}.`); },
    transicao: () => {
      const ps = posicoes().slice(1);
      if (!ps.length) return;
      const p = ps.reduce((m, q) => Math.abs(q.a - ev.T) < Math.abs(m.a - ev.T) ? q : m);
      const el = [...document.querySelectorAll("#av-f-v1 .av-trans, #av-f-v1 .av-junta-t")][p.i - 1];
      if (el) abrirTransicao(p.i, el);
    },
    texto: novoTexto, desfocar: () => novaRegiao(),
    // keyframes: no clipe escolhido (ou no clipe do Vídeo 1 debaixo da agulha)
    ponto: () => {
      const alvo = clipeDoPonto();
      if (!alvo) return status("Escolha um clipe para pôr um ponto de animação.");
      guardar();
      if (alvo.v1) pontoV1(alvo.c, alvo.u); else { gravarPonto(alvo.c, alvo.u); alvo.c._ultimo = null; }
      depoisDeMudar(); desenharInspetor();
      status(`◆ Ponto de animação em ${relogio(ev.T)}. Mude a posição, o tamanho, o giro ou a opacidade em outro instante.`);
    },
    pontoAnt: () => andarPonto(-1), pontoProx: () => andarPonto(1),
    quadroAnt: () => { pausar(); irPara(ev.T - 1 / 30); }, quadroProx: () => { pausar(); irPara(ev.T + 1 / 30); },
    segAnt: () => { pausar(); irPara(ev.T - 1); }, segProx: () => { pausar(); irPara(ev.T + 1); },
    inicio: () => irPara(0), fim: () => irPara(total()),
    aproximar: () => definirEscala(ev.escala * 1.3), afastar: () => definirEscala(ev.escala / 1.3),
    salvar: () => salvarProjeto(false), salvarComo: () => salvarProjeto(true), abrirProj: () => abrirProjeto(false),
    exportar: () => { cartaoExportar(true); $("av-exportar").click(); },
  };

  window.addEventListener("keydown", (e) => {
    if (estado?.atelie !== "video" || $("av-editor").hidden && !(e.ctrlKey && e.key.toLowerCase() === "o")) return;
    if (gravandoTecla) return;                                    // a janela de atalhos está esperando uma tecla
    if (!$("av-atalhos").hidden) { if (e.key === "Escape") fecharAtalhos(); return; }
    if (e.target.closest?.("input[type=text], textarea, select")) return;
    if (e.key === "Escape") { if (!pop.hidden) return fecharPop(); if (!popExp.hidden) return fecharExportar(); ev.sel.clear(); depoisDeSelecionar(); return; }
    const combo = comboDe(e);
    if (!combo) return;
    if (/arrow/.test(combo) && e.target.matches?.("input[type=range]")) return;
    let acao = Object.keys(atalhos).find((a) => atalhos[a] === combo);
    if (!acao && combo === "backspace") acao = Object.keys(atalhos).find((a) => atalhos[a] === "delete");
    if (!acao && combo === "ctrl+y") acao = "refazer";
    if (!acao) return;
    if (!ev.principal && acao !== "abrirProj") return;
    e.preventDefault();
    if (acao === "andarEsq" || acao === "andarDir") return comecarAndar(acao === "andarEsq" ? -1 : 1, e);
    FAZER[acao]?.();
  });

  // A / D seguradas: a agulha anda na velocidade normal do vídeo (para trás ou para frente).
  // Junto com o S (dividir), dá para achar o ponto e cortar sem tirar a mão do teclado.
  let andando = null;
  function comecarAndar(sentido, e) {
    if (e.repeat || andando) return;                  // o Windows repete a tecla: ignora as repetições
    pausar();
    andando = { sentido, ultimo: performance.now(), tecla: e.key.toLowerCase() };
    $("av-agulha").classList.add("pegando");
    const passo = (agora) => {
      if (!andando) return;
      const dt = Math.min(0.1, (agora - andando.ultimo) / 1000);
      andando.ultimo = agora;
      const novo = limitar(ev.T + dt * andando.sentido, 0, total());
      if (novo !== ev.T) { ev.T = novo; renderizar(false); seguirAgulha(); }
      requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  }
  function pararAndar() {
    if (!andando) return;
    andando = null;
    $("av-agulha").classList.remove("pegando");
    irPara(ev.T);                                     // acerta o quadro exato onde parou
  }
  window.addEventListener("keyup", (e) => { if (andando && e.key.toLowerCase() === andando.tecla) pararAndar(); });
  window.addEventListener("blur", pararAndar);

  // ---- a janela de atalhos
  let gravandoTecla = null;
  function abrirAtalhos() {
    desenharAtalhos();
    $("av-atalhos").hidden = false;
  }
  function fecharAtalhos() { $("av-atalhos").hidden = true; gravandoTecla = null; }
  function desenharAtalhos() {
    const lista = $("av-atalhos-lista");
    lista.innerHTML = "";
    const usados = {};
    Object.entries(atalhos).forEach(([a, c]) => { if (c) (usados[c] = usados[c] || []).push(a); });
    ACOES.forEach(([id, nome]) => {
      const li = document.createElement("li");
      const c = atalhos[id];
      const conflito = c && usados[c]?.length > 1;
      li.innerHTML = `<span>${nome}</span><button type="button" class="av-tecla${conflito ? " conflito" : ""}${atalhos[id] !== PADRAO[id] ? " mudada" : ""}"></button>`;
      const b = li.querySelector("button");
      b.textContent = gravandoTecla === id ? "aperte a tecla…" : mostrarCombo(c);
      b.title = conflito ? "Esta tecla também está em outra ação" : "Clique e aperte a nova tecla (Esc cancela, Delete limpa)";
      b.addEventListener("click", () => { gravandoTecla = id; desenharAtalhos(); });
      lista.appendChild(li);
    });
  }
  window.addEventListener("keydown", (e) => {
    if (!gravandoTecla) return;
    e.preventDefault(); e.stopPropagation();
    if (e.key === "Escape") { gravandoTecla = null; return desenharAtalhos(); }
    if (e.key === "Delete" || e.key === "Backspace") { atalhos[gravandoTecla] = ""; }
    else { const c = comboDe(e); if (!c) return; atalhos[gravandoTecla] = c; }
    gravandoTecla = null;
    api?.atalhos_salvar?.(atalhos);
    desenharAtalhos();
    desenharInspetor();
  }, true);
  $("av-atalhos-padrao").addEventListener("click", () => { atalhos = { ...PADRAO }; api?.atalhos_salvar?.(atalhos); desenharAtalhos(); });
  $("av-atalhos-fechar").addEventListener("click", fecharAtalhos);
  $("av-btn-atalhos").addEventListener("click", abrirAtalhos);
  $("av-atalhos").addEventListener("pointerdown", (e) => { if (e.target === $("av-atalhos")) fecharAtalhos(); });

  /* ============================================= projetos: salvar, abrir e rascunho */
  ev.naoSalvo = false;
  let nomeProjeto = null, principalOriginal = null;
  function estadoTela() {
    return { v1: ev.v1, v2: ev.v2, tx: ev.tx, a2: ev.a2, fx: ev.fx, marcadores: ev.marcadores,
             formato: ev.formato, preenchimento: ev.preenchimento, enq: ev.enq, cor: ev.cor, som: ev.som,
             resolucao: ev.resolucao, exportar: ev.exportar, T: ev.T, proximoId, principal: ev.principal };
  }
  const semExtensao = (n) => String(n || "").replace(/\.ggtic$/i, "");
  let autoSalvar = { ligado: true, pasta: "", projeto: null }, ultimaHora = "";
  function marcarNaoSalvo(sim = true) {
    ev.naoSalvo = sim;
    $("av-salvar").classList.toggle("pendente", sim);
    const chip = $("av-salvo");
    $("av-projeto-nome").textContent = nomeProjeto ? semExtensao(nomeProjeto) : "não salvo";
    chip.dataset.estado = sim ? "pendente" : nomeProjeto ? "salvo" : "vazio";
    chip.title = sim
      ? (autoSalvar.ligado ? "Há mudanças · o salvamento automático guarda em instantes (clique para ver)" : "Há mudanças não salvas (Ctrl+S)")
      : `Salvo${ultimaHora ? ` às ${ultimaHora}` : ""} · ${autoSalvar.projeto || nomeProjeto || ""}`;
    if (!$("av-salvo-cartao").hidden) desenharCartaoSalvo();
  }
  /* indicador + cartão do salvamento automático */
  function desenharCartaoSalvo() {
    const sit = $("av-salvo-situacao");
    sit.innerHTML = "";
    if (!ev.principal) sit.textContent = "Abra um vídeo para começar.";
    else if (ev.naoSalvo) sit.textContent = autoSalvar.ligado ? "Há mudanças: o projeto é salvo sozinho em instantes." : "Há mudanças não salvas. Use Salvar (Ctrl+S).";
    else if (autoSalvar.projeto) {
      const b = document.createElement("b"); b.textContent = `Salvo${ultimaHora ? ` às ${ultimaHora}` : ""}`;
      sit.append(b, ` · ${autoSalvar.projeto}`);
    } else sit.textContent = "Nada para salvar ainda.";
    $("av-autosalvar").checked = autoSalvar.ligado;
    $("av-salvo-pasta").textContent = autoSalvar.pasta;
    $("av-salvo-padrao").hidden = !!autoSalvar.padrao;
  }
  async function carregarAutoSalvar() {
    try { const i = await api?.autosalvar_info?.(); if (i) autoSalvar = { ...i, projeto: i.projeto || autoSalvar.projeto }; } catch { /* mantém */ }
  }
  function cartaoSalvo(abrir = $("av-salvo-cartao").hidden) {
    $("av-salvo-cartao").hidden = !abrir;
    $("av-salvo").setAttribute("aria-expanded", String(abrir));
    if (abrir) { desenharCartaoSalvo(); carregarAutoSalvar().then(desenharCartaoSalvo); }
  }
  $("av-salvo").addEventListener("click", () => cartaoSalvo());
  $("av-salvo-fechar").addEventListener("click", () => cartaoSalvo(false));
  document.addEventListener("pointerdown", (e) => {
    if (!$("av-salvo-cartao").hidden && !e.target.closest(".av-salvo-ancora")) cartaoSalvo(false);
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("av-salvo-cartao").hidden) { e.stopPropagation(); cartaoSalvo(false); }
  }, true);
  $("av-autosalvar").addEventListener("change", async (e) => {
    autoSalvar = (await api?.autosalvar_config?.(e.target.checked)) || { ...autoSalvar, ligado: e.target.checked };
    desenharCartaoSalvo(); marcarNaoSalvo(ev.naoSalvo);
  });
  $("av-salvo-alterar").addEventListener("click", async () => {
    autoSalvar = (await api?.autosalvar_config?.(null, true)) || autoSalvar; desenharCartaoSalvo();
  });
  $("av-salvo-padrao").addEventListener("click", async () => {
    autoSalvar = (await api?.autosalvar_config?.(null, false, true)) || autoSalvar; desenharCartaoSalvo();
  });
  $("av-salvo-abrir").addEventListener("click", () => api?.autosalvar_abrir_pasta?.());
  carregarAutoSalvar();
  // miniatura para a lista de trabalhos: a capa salva, ou o quadro que está no palco
  function guardarMiniatura(caminho) {
    if (!api?.projeto_miniatura || !caminho) return;
    let imagem = null;
    try { const c = document.createElement("canvas"); desenharCapa(c, 360); imagem = c.toDataURL("image/jpeg", 0.8); } catch { imagem = null; }
    const capa = $("av-capa-salva").hidden ? null : $("av-capa-salva").dataset.caminho || null;
    api.projeto_miniatura(caminho, imagem, capa).catch?.(() => {});
  }
  let salvandoAuto = false;
  async function salvarSozinho() {
    if (salvandoAuto || !autoSalvar.ligado || !ev.naoSalvo || !ev.principal || !api?.edicao_autosalvar) return;
    salvandoAuto = true;
    $("av-salvo").dataset.estado = "salvando";
    let r = null;
    try { r = await api.edicao_autosalvar(estadoTela()); } catch { r = null; }
    salvandoAuto = false;
    if (!r) { marcarNaoSalvo(ev.naoSalvo); return; }
    if (r.problema) { $("av-salvo").dataset.estado = "erro"; $("av-salvo").title = `${r.problema.titulo}: ${r.problema.mensagem}`; return; }
    nomeProjeto = r.nome; ultimaHora = r.hora; autoSalvar.projeto = r.caminho;
    marcarNaoSalvo(false);
    guardarMiniatura(r.caminho);
    const chip = $("av-salvo");
    $("av-projeto-nome").textContent = "salvo automaticamente";
    chip.classList.add("recem");
    setTimeout(() => { chip.classList.remove("recem"); if (!ev.naoSalvo) $("av-projeto-nome").textContent = semExtensao(nomeProjeto); }, 3000);
    if (r.novo) status(`Projeto guardado sozinho em ${r.pasta} (${r.nome}). Clique no indicador ao lado de Salvar para mudar a pasta.`);
  }
  async function salvarProjeto(como) {
    if (!api?.edicao_salvar || !ev.principal) return;
    let r;
    try { r = await api.edicao_salvar(estadoTela(), como); }
    catch (erro) { return avisar("Não consegui salvar", String(erro?.message || erro), true, "Veja o diagnóstico; o rascunho automático continua guardando."); }
    if (!r) return;
    if (r.problema) return avisar(r.problema.titulo, r.problema.mensagem, true, r.problema.dica);
    nomeProjeto = r.nome; ultimaHora = new Date().toTimeString().slice(0, 5); autoSalvar.projeto = r.caminho;
    marcarNaoSalvo(false);
    guardarMiniatura(r.caminho);
    status(`Projeto salvo: ${r.nome}`);
  }
  async function abrirProjeto(rascunho) {
    if (!api?.edicao_abrir_projeto) return;
    if (ev.naoSalvo && !confirm("Abrir outro projeto? As mudanças que não foram salvas serão perdidas.")) return;
    let r;
    try { r = await api.edicao_abrir_projeto(rascunho); }
    catch (erro) { return avisar("Não consegui abrir o projeto", String(erro?.message || erro), true); }
    aplicarProjeto(r, rascunho);
  }
  function aplicarProjeto(r, rascunho) {
    if (!r) return;
    if (r.problema) return avisar(r.problema.titulo, r.problema.mensagem, true, r.problema.dica);
    pausar();
    limparPlayers();
    ev.fontes = {};
    r.fontes.forEach(registrarFonte);
    carregarTela(r.tela, r.principal);
    nomeProjeto = r.nome; ultimaHora = ""; autoSalvar.projeto = rascunho ? null : (r.caminho || r.nome);
    marcarNaoSalvo(!!rascunho);
    if (r.faltando.length) procurarFaltando(r.faltando);
    else status(rascunho ? "Rascunho recuperado: continue de onde parou." : `Projeto aberto: ${r.nome}`);
  }
  function carregarTela(t, principal) {
    const lista = (x) => Array.isArray(x) ? x : [];
    ev.v1 = lista(t.v1); ev.v2 = lista(t.v2); ev.tx = lista(t.tx); ev.a2 = lista(t.a2); ev.fx = lista(t.fx);
    ev.marcadores = lista(t.marcadores);
    ev.formato = t.formato || "original"; ev.preenchimento = t.preenchimento || "cortar";
    ev.enq = t.enq || { x: 0.5, y: 0.5, zoom: 1 };
    ev.cor = { ...corZerada(), ...(t.cor || {}) };
    ev.som = { ...ev.som, ...(t.som || {}) };
    ev.resolucao = t.resolucao || "auto";
    ev.exportar = { ...EXPORT_PADRAO, ...(t.exportar || {}) };
    proximoId = Math.max(Number(t.proximoId) || 1, proximoId);
    principalOriginal = principal || principalOriginal;
    const video = Object.values(ev.fontes).find((f) => f.info.largura && !f.info.imagem);
    ev.principal = principal && ev.fontes[principal] ? principal : video?.id || null;
    ev.sel.clear(); ev.historico = []; ev.refazer = [];
    ev.exportado = null; ev.mudou = true;
    $("av-pronto").hidden = true;
    // clipes cujo arquivo sumiu ficam guardados até você procurar o arquivo
    const f = ev.fontes[ev.principal];
    if (f) {
      $("av-nome").textContent = f.nome;
      $("av-nome").title = f.caminho || f.nome;
      $("av-info").textContent = `${f.info.largura}×${f.info.altura} · ${relogio(f.info.duracao, false)}`;
      $("av-destino-nome").textContent = f.pasta;
    }
    $("av-arquivo").hidden = false; $("av-vazio").hidden = true; $("av-editor").hidden = false;
    document.querySelectorAll("#av-formatos button").forEach((b) => b.classList.toggle("ativo", b.dataset.formato === ev.formato));
    $("av-preenchimento").querySelectorAll(".pilula").forEach((b) => b.classList.toggle("ativa", b.dataset.valor === ev.preenchimento));
    $("av-resolucao").querySelectorAll(".pilula").forEach((b) => b.classList.toggle("ativa", b.dataset.valor === ev.resolucao));
    $("av-bloco-enquadrar").hidden = ev.formato === "original";
    ev.T = Math.min(Number(t.T) || 0, total());
    tudo();
    irPara(ev.T);
    resumoExportar();
  }
  // arquivos que mudaram de lugar: pergunta um por um
  async function procurarFaltando(faltando) {
    let achados = 0;
    for (const f of faltando) {
      const ok = confirm(`O arquivo “${f.nome}” não está mais em:\n${f.caminho}\n\nQuer procurar onde ele está agora?`);
      if (!ok) continue;
      const r = await api.edicao_procurar_fonte(f.id, f.nome);
      if (r && !r.problema) { registrarFonte(r); achados++; }
    }
    const naoAchados = faltando.length - achados;
    const sem = (c) => c.fonte && !ev.fontes[c.fonte];
    const perdidos = [...ev.v1, ...ev.v2, ...ev.a2].filter(sem).length;
    ev.v1 = ev.v1.filter((c) => !sem(c)); ev.v2 = ev.v2.filter((c) => !sem(c)); ev.a2 = ev.a2.filter((c) => !sem(c));
    const alvo = ev.fontes[principalOriginal] ? principalOriginal : ev.principal;
    if (!alvo && !Object.values(ev.fontes).some((f) => f.info.largura)) {
      avisar("Projeto sem vídeo", "Nenhum vídeo do projeto foi encontrado.", true); return;
    }
    carregarTela(estadoTela(), alvo);
    if (perdidos) status(`${perdidos} clipe(s) ficaram de fora porque o arquivo não foi encontrado.`, true);
    else if (naoAchados) status(`Projeto aberto. ${naoAchados} arquivo(s) da Mídia não foram encontrados (nenhum clipe usava).`);
    else status("Projeto aberto com todos os arquivos.");
  }
  // rascunho automático: a cada 20 s, se algo mudou
  let rascunhoMudou = false;
  setInterval(() => {
    salvarSozinho();                                  // projeto de verdade, na pasta padrão (se ligado)
    if (!rascunhoMudou || !ev.principal) return;
    rascunhoMudou = false;
    api?.edicao_rascunho?.(estadoTela());
  }, 20000);
  async function oferecerRascunho() {
    const info = await api?.edicao_rascunho_info?.();
    const card = $("av-rascunho");
    card.hidden = !info || !info.clipes;
    if (!card.hidden) {
      $("av-rascunho-texto").textContent = `${info.video || "projeto"} · ${info.clipes} clipe${info.clipes > 1 ? "s" : ""} · ${info.salvo_em}`;
    }
  }
  $("av-salvar").addEventListener("click", () => salvarProjeto(false));
  $("av-abrir-projeto").addEventListener("click", () => abrirProjeto(false));
  $("av-abrir-projeto-2").addEventListener("click", () => abrirProjeto(false));
  $("av-rascunho-abrir").addEventListener("click", () => abrirProjeto(true));
  // oferece o rascunho sempre que o ateliê aparece sem vídeo aberto
  new MutationObserver(() => { if (!$("secao-video").hidden && !ev.principal) oferecerRascunho(); })
    .observe($("secao-video"), { attributes: true, attributeFilter: ["hidden"] });

  /* ============================================= exportação avançada */
  const EXPORT_PADRAO = { preset: "auto", fps: 0, codec: "h264", modo: "qualidade", qualidade: "alta", mbps: 8, audio_kbps: 192, volume: 0 };
  ev.exportar = { ...EXPORT_PADRAO };
  const PRESETS = {
    auto:     { nome: "Automático", desc: "do jeito que está, boa qualidade", exp: {} },
    youtube:  { nome: "YouTube", desc: "1080p, alta qualidade, som em −14 LUFS", resolucao: "1080", exp: { qualidade: "alta", audio_kbps: 192, volume: -14 } },
    shorts:   { nome: "Shorts · Reels · TikTok", desc: "em pé 9:16, 1080×1920, 30 qps", formato: "9:16", resolucao: "1080",
                exp: { fps: 30, qualidade: "alta", audio_kbps: 192, volume: -14 } },
    insta:    { nome: "Instagram feed", desc: "4:5, 1080×1350, 30 qps", formato: "4:5", resolucao: "1080",
                exp: { fps: 30, qualidade: "alta", audio_kbps: 192, volume: -14 } },
    whatsapp: { nome: "WhatsApp (leve)", desc: "720p, ~2,5 Mbps", resolucao: "720",
                exp: { fps: 30, modo: "bitrate", mbps: 2.5, audio_kbps: 128 } },
    menor:    { nome: "Menor arquivo", desc: "H.265: metade do tamanho", exp: { codec: "h265", qualidade: "boa", audio_kbps: 128 } },
    mestre:   { nome: "Mestre", desc: "qualidade máxima, para guardar", exp: { qualidade: "maxima", audio_kbps: 320 } },
  };
  const popExp = document.createElement("div");
  popExp.className = "av-pop av-pop-exportar";
  popExp.hidden = true;
  document.body.appendChild(popExp);
  function fecharExportar() { popExp.hidden = true; }
  function abrirExportar() {
    api?.presets_listar?.().then((l) => { presetsSeus = l || []; if (!popExp.hidden) desenharExportar(); }).catch(() => {});
    desenharExportar();
    popExp.hidden = false;
    // abre ao lado do cartão de exportar (que fica no alto da tela), sem cobrir o cartão
    const r = $("av-opcoes-exportar").getBoundingClientRect();
    const c = $("av-cartao-exportar").getBoundingClientRect();
    const w = popExp.offsetWidth, h = popExp.offsetHeight;
    const esquerda = c.width && c.left - w - 12 >= 10 ? c.left - w - 12 : Math.max(10, r.right - w);
    popExp.style.left = `${esquerda}px`;
    popExp.style.top = `${Math.max(10, Math.min(r.top - 24, innerHeight - h - 10))}px`;
  }
  function aplicarPresetExportar(id) {
    const p = PRESETS[id];
    ev.exportar = { ...EXPORT_PADRAO, ...p.exp, preset: id };
    if (p.formato && p.formato !== ev.formato) { escolherFormato(p.formato); status(`O formato mudou para ${p.formato}. Ajuste o enquadramento no palco, se precisar.`); }
    if (p.resolucao) { ev.resolucao = p.resolucao; $("av-resolucao").querySelectorAll(".pilula").forEach((b) => b.classList.toggle("ativa", b.dataset.valor === ev.resolucao)); }
    marcarMudanca();
  }
  let presetsSeus = [];
  api?.presets_listar?.().then((l) => { presetsSeus = l || []; resumoExportar(); }).catch(() => {});
  function aplicarPresetSeu(p) {
    ev.exportar = { ...EXPORT_PADRAO, ...p.exp, preset: p.id };
    if (p.formato && p.formato !== ev.formato) escolherFormato(p.formato);
    if (p.resolucao) { ev.resolucao = p.resolucao; $("av-resolucao").querySelectorAll(".pilula").forEach((b) => b.classList.toggle("ativa", b.dataset.valor === ev.resolucao)); }
    marcarMudanca();
  }
  function chips(opcoes, atual, aoEscolher) {
    const d = document.createElement("div");
    d.className = "av-escolhas av-pequenas";
    opcoes.forEach(([v, rot]) => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = rot; b.className = v === atual ? "ativo" : "";
      b.addEventListener("click", () => { aoEscolher(v); ev.exportar.preset = "personalizado"; marcarMudanca(); desenharExportar(); });
      d.appendChild(b);
    });
    return d;
  }
  function desenharExportar() {
    const x = ev.exportar;
    popExp.innerHTML = `<button type="button" class="av-pop-fechar" title="Fechar (Esc)" aria-label="Fechar">×</button>
      <p class="av-pop-titulo">Exportação <span>presets e opções</span></p>`;
    popExp.querySelector(".av-pop-fechar").addEventListener("click", fecharExportar);
    const pr = document.createElement("div");
    pr.className = "av-presets";
    Object.entries(PRESETS).forEach(([id, p]) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = x.preset === id ? "ativo" : "";
      b.innerHTML = `<b>${p.nome}</b><span>${p.desc}</span>`;
      b.addEventListener("click", () => { aplicarPresetExportar(id); desenharExportar(); });
      pr.appendChild(b);
    });
    const r = (t) => { const e = document.createElement("p"); e.className = "rotulo"; e.textContent = t; return e; };
    // Fase J: os seus presets (as opções de agora, com um nome)
    const seus = document.createElement("div");
    seus.className = "av-presets-seus";
    presetsSeus.forEach((p) => {
      const caixa = document.createElement("span");
      caixa.className = "av-preset-seu" + (x.preset === p.id ? " ativo" : "");
      const usar = document.createElement("button");
      usar.type = "button"; usar.textContent = `★ ${p.nome}`;
      usar.addEventListener("click", () => { aplicarPresetSeu(p); desenharExportar(); });
      caixa.append(usar);
      if (p.plugin) usar.title = `do plugin ${p.plugin}`;
      else {
        const tirar = document.createElement("button");
        tirar.type = "button"; tirar.textContent = "×"; tirar.title = "Apagar este preset";
        tirar.addEventListener("click", async () => { presetsSeus = (await api?.presets_remover?.(p.id)) || []; desenharExportar(); });
        caixa.append(tirar);
      }
      seus.append(caixa);
    });
    const form = document.createElement("div");
    form.className = "av-salvar-preset";
    form.innerHTML = `<input type="text" maxlength="40" placeholder="Nome (ex.: Canal da igreja)"><button type="button" class="botao-pequeno">★ Salvar opções atuais</button>`;
    form.querySelector("button").addEventListener("click", async () => {
      const nome = form.querySelector("input").value.trim();
      if (!nome) return form.querySelector("input").focus();
      const exp = { ...ev.exportar }; delete exp.preset;
      presetsSeus = (await api?.presets_salvar?.({ nome, exp, formato: ev.formato, resolucao: ev.resolucao })) || presetsSeus;
      const novo = presetsSeus.find((p) => p.nome === nome);
      if (novo) ev.exportar.preset = novo.id;
      resumoExportar(); desenharExportar();
      status(`Preset “${nome}” salvo: aparece aqui em todos os projetos.`);
    });
    form.querySelector("input").addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") form.querySelector("button").click(); });
    const qual = x.modo === "qualidade"
      ? chips([["leve", "leve"], ["boa", "boa"], ["alta", "alta"], ["maxima", "máxima"]], x.qualidade, (v) => (x.qualidade = v))
      : (() => {
          const l = document.createElement("div"); l.className = "av-deslizante";
          l.innerHTML = `<label>Mbps</label><input type="range" min="0.5" max="50" step="0.5" value="${x.mbps}"><output>${String(x.mbps).replace(".", ",")}</output>`;
          l.querySelector("input").addEventListener("input", (e) => { x.mbps = Number(e.target.value); x.preset = "personalizado";
            l.querySelector("output").textContent = String(x.mbps).replace(".", ","); resumoExportar(); popExp.querySelector(".av-estimativa").textContent = estimativa(); });
          return l;
        })();
    const est = document.createElement("p");
    est.className = "av-estimativa"; est.textContent = estimativa();
    popExp.append(pr, r("Seus presets"), seus, form,
      r("Quadros por segundo"), chips([[0, "como o vídeo"], [24, "24"], [25, "25"], [30, "30"], [50, "50"], [60, "60"]], x.fps, (v) => (x.fps = v)),
      r("Codec"), chips([["h264", "H.264 (abre em tudo)"], ["h265", "H.265 (menor)"]], x.codec, (v) => (x.codec = v)),
      r("Qualidade"), chips([["qualidade", "qualidade constante"], ["bitrate", "taxa fixa (Mbps)"]], x.modo, (v) => (x.modo = v)), qual,
      r("Áudio"), chips([[0, "sem áudio"], [96, "96"], [128, "128"], [192, "192"], [256, "256"], [320, "320 kbps"]], x.audio_kbps, (v) => (x.audio_kbps = v)),
      r("Volume"), chips([[0, "como está"], [-14, "−14 LUFS · YouTube, Insta, TikTok"], [-16, "−16 · podcast"], [-23, "−23 · TV"]], x.volume || 0, (v) => (x.volume = v)),
      est);
  }
  // tamanho estimado: com taxa fixa é conta; com qualidade constante, uma média para vídeos comuns
  const BPP = { leve: 0.05, boa: 0.09, alta: 0.16, maxima: 0.26 };
  function estimativa() {
    if (!ev.v1.length) return "";
    const x = ev.exportar, [l, a] = tamanhoFinal(), d = total();
    const fps = x.fps || fonte(ev.v1[0])?.info?.fps || 30;
    const video = x.modo === "bitrate" ? x.mbps * 1e6 : BPP[x.qualidade] * l * a * fps * (x.codec === "h265" ? 0.55 : 1);
    const mb = (video + (x.audio_kbps || 0) * 1000) * d / 8 / 1e6;
    const txt = mb >= 1000 ? `${(mb / 1000).toFixed(1).replace(".", ",")} GB` : `${Math.max(1, Math.round(mb))} MB`;
    return `${x.modo === "bitrate" ? "" : "≈ "}${txt} · ${l}×${a} · ${Math.round(fps)} qps · ${x.codec === "h265" ? "H.265" : "H.264"}`
      + (x.modo === "bitrate" ? "" : " (varia com o movimento da cena)");
  }
  function resumoExportar() {
    const el = $("av-opcoes-exportar");
    if (!el) return;
    const p = PRESETS[ev.exportar.preset] || presetsSeus.find((x) => x.id === ev.exportar.preset);
    el.textContent = `⚙ ${p ? (PRESETS[ev.exportar.preset] ? "" : "★ ") + p.nome : "Personalizado"}`;
    $("av-estimativa-curta").textContent = ev.v1.length ? estimativa().split(" ·")[0] : "";
  }
  $("av-opcoes-exportar").addEventListener("click", (e) => { e.stopPropagation(); popExp.hidden ? abrirExportar() : fecharExportar(); });
  document.addEventListener("pointerdown", (e) => {
    if (!popExp.hidden && !popExp.contains(e.target) && e.target !== $("av-opcoes-exportar")) fecharExportar();
  });

  /* ============================================= avisos do Python */
  function receber(e) {
    switch (e.tipo) {
      case "edicao_falas": receberFalas(e); break;
      case "edicao_batidas": receberBatidas(e); break;
      case "edicao_reverso": receberReverso(e); break;
      case "edicao_midia": {
        const f = ev.fontes[e.fonte];
        if (!f) {                      // chegou antes do registro: guarda p/ registrarFonte
          const pend = midiaPendente[e.fonte] || (midiaPendente[e.fonte] = {});
          pend.caminho = e.caminho || pend.caminho;
          if (e.tira) pend.tira = e.tira;
          if (e.onda) pend.onda = e.onda;
          break;
        }
        if (e.caminho && f.caminho && e.caminho !== f.caminho) break;  // aviso de projeto anterior
        if (e.tira) { f.tira = e.tira; conferirMidia(f, "tira", e.tira); }
        if (e.onda) { f.onda = e.onda; conferirMidia(f, "onda", e.onda); }
        desenharLinha();
        desenharMidias();
        break;
      }
      case "edicao_recusadas":
        avisar("Alguns arquivos ficaram de fora", `Não encontrei imagem em: ${e.nomes.join(", ")}`, true);
        break;
      case "edicao_ia":
        receberIa(e);
        break;
      case "edicao_proxy": {
        const f = ev.fontes[e.fonte];
        if (!f) break;
        if (e.estado === "progresso") { f.proxy = e.valor; marcarProxy(f); }
        else if (e.estado === "pronta") {
          f.proxy = "pronto"; marcarProxy(f);
          if (!f.previa) trocarUrl(f, e.url);
          status(`Cópia leve de “${f.nome}” pronta: a prévia fica mais suave. O arquivo final sai do original.`);
        } else { f.proxy = null; marcarProxy(f); }
        break;
      }
      case "edicao_previa":
        if (e.estado === "progresso") aviso("Criando uma cópia leve só para a prévia…", e.valor);
        else if (e.estado === "pronta") {
          aviso(null);
          pedindoPrevia = false;
          const f = ev.fontes[e.fonte];
          if (f) { trocarUrl(f, e.url); f.previa = true; }
        } else { pedindoPrevia = false; aviso("Não foi possível mostrar este vídeo aqui.<br>Exportar continua funcionando."); }
        break;
      case "edicao_etapa":
        if (e.texto) { $("av-fila").hidden = false; $("av-fila").textContent = e.texto; }
        break;
      case "edicao_progresso": {
        $("av-progresso-barra").style.width = `${(e.valor * 100).toFixed(1)}%`;
        textoFila(e.valor);
        break;
      }
      case "edicao_fila":
        mostrarFila(e.fila);
        break;
      case "edicao_fim":
        if (e.ok) {
          ev.exportado = e.caminho;
          ev.mudou = false;
          $("av-pronto-nome").textContent = e.nome;
          $("av-pronto").hidden = false;
          status(`Pronto em ${relogio(e.segundos, false)}.`);
          $("av-abrir-exportar").classList.add("pronto");
          cartaoExportar(true);                      // mostra "Vídeo pronto" com os botões de pasta e de legendar
          avisar("Vídeo pronto", e.nome);
        } else if (e.cancelado) {
          status("Exportação cancelada. Nada foi salvo.");
        } else if (e.problema) {
          cartaoExportar(true);
          status(e.problema.titulo, true);
          avisar(e.problema.titulo, e.problema.mensagem, true, e.problema.dica);
        }
        break;
    }
  }

  function tudo() {
    iconeOriginal();
    desenharPalco();
    desenharLinha();
    aplicarCor();
    resumo();
    zerarHistorico();
    atualizarBotoes();
    desenharMidias();
  }

  // troca o arquivo que a prévia usa (cópia leve/proxy); a exportação continua usando o original
  function trocarUrl(f, url) {
    const tocava = ev.tocando;
    if (tocava) pausar();
    f.url = url;
    base.forEach((el, k) => { if (el.dataset.fonte === f.id) { el.remove(); base.delete(k); } });
    sobre.forEach((el, id) => { if (el.dataset.fonte === f.id) { el.remove(); sobre.delete(id); } });
    desenharPalco(); mostrarQuadro();
    if (tocava) setTimeout(tocar, 150);
  }
  function marcarProxy(f) {
    const li = document.querySelector(`.av-midia[data-fonte="${f.id}"]`);
    if (!li) return;
    let selo = li.querySelector(".av-selo-proxy");
    if (!selo) { selo = document.createElement("span"); selo.className = "av-selo-proxy"; li.querySelector("small")?.after(selo); }
    selo.hidden = f.proxy == null;
    selo.textContent = f.proxy === "pronto" ? "proxy" : `proxy ${Math.round((f.proxy || 0) * 100)}%`;
    selo.title = f.proxy === "pronto" ? "A prévia usa uma cópia leve; o arquivo final sai do original."
      : "Criando uma cópia leve só para a prévia…";
  }

  /* ============================================= Fase K: narração no microfone */
  async function abrirNarracao() {
    if (!ev.v1.length) return status("Abra um vídeo primeiro.");
    if (!navigator.mediaDevices?.getUserMedia) return avisar("Sem microfone", "Esta janela não tem acesso ao microfone.", true);
    pausar();
    $("narrar-onde").textContent = relogio(ev.T);
    $("janela-narrar").hidden = false;
    $("narrar-estado").textContent = "Pronto para gravar";
    await prepararMic($("narrar-mic").value || undefined);
    try {
      const lista = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
      const sel = $("narrar-mic"), atual = sel.value;
      sel.innerHTML = "";
      lista.forEach((d, i) => { const o = document.createElement("option"); o.value = d.deviceId; o.textContent = d.label || `Microfone ${i + 1}`; sel.append(o); });
      if (atual) sel.value = atual;
    } catch { /* sem lista */ }
  }
  async function prepararMic(id) {
    pararMic();
    // Microfone "cru" por padrão: o tratamento de chamada (eco/ruído/ganho) abafa a voz,
    // tipo ligação. Quem quiser liga em "Limpar o som já na gravação"; a limpeza fina
    // continua disponível depois, na aba Clipe. 48 kHz é o ideal (sem exigir: se o
    // microfone não oferecer, o sistema escolhe a taxa dele).
    const limpar = $("narrar-limpar")?.checked === true;
    try {
      narr.stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: id ? { exact: id } : undefined,
        sampleRate: { ideal: 48000 }, channelCount: { ideal: 1 },
        echoCancellation: limpar, noiseSuppression: limpar, autoGainControl: limpar } });
    } catch (erro) {
      $("narrar-estado").textContent = "Sem acesso ao microfone";
      $("narrar-dica").textContent = /Linux/.test(navigator.userAgent) && !/Windows/.test(navigator.userAgent)
        ? "No Linux: Configurações → Som → Entrada — confira se o microfone está ligado e escolhido."
        : "No Windows: Configurações → Privacidade → Microfone → deixe os apps da área de trabalho usarem.";
      return;
    }
    narr.ctx = narr.ctx || new AudioContext();
    narr.ctx.resume?.();
    const src = narr.ctx.createMediaStreamSource(narr.stream);
    narr.an = narr.ctx.createAnalyser(); narr.an.fftSize = 1024;
    src.connect(narr.an);
    const buf = new Float32Array(narr.an.fftSize);
    const medir = () => {
      if (!narr.an) return;
      narr.an.getFloatTimeDomainData(buf);
      let pico = 0; for (const v of buf) pico = Math.max(pico, Math.abs(v));
      const db = 20 * Math.log10(pico || 1e-6);                 // -60 dB … 0 dB → 0 … 100%
      const w = `${limitar((db + 60) / 60 * 100, 0, 100)}%`;
      if (!$("janela-narrar").hidden) $("narrar-nivel").style.width = w;
      else if (narr.gravando) $("av-grav-nivel").style.width = w;
      narr.raf = requestAnimationFrame(medir);
    };
    medir();
  }
  function pararMic() {
    cancelAnimationFrame(narr.raf);
    narr.stream?.getTracks().forEach((t) => t.stop());
    narr.stream = null; narr.an = null;
  }
  // A janela serve só para começar: ao clicar na bolinha ela some e a contagem e o tempo
  // aparecem num selo no canto do palco (a edição fica livre e nada cobre o vídeo).
  const selo = (texto, gravando) => {
    $("av-gravando").hidden = false;
    $("av-gravando").classList.toggle("ao-vivo", !!gravando);
    $("av-grav-tempo").textContent = texto;
  };
  function gravarOuParar() {
    if (narr.gravando || narr.contagem) return pararGravacao();
    if (!narr.stream) return prepararMic($("narrar-mic").value || undefined);
    $("janela-narrar").hidden = true;
    let n = 3;
    selo(`Começa em ${n}`);
    narr.contagem = setInterval(() => {
      n -= 1;
      if (n > 0) { selo(`Começa em ${n}`); return; }
      clearInterval(narr.contagem); narr.contagem = 0;
      comecarGravacao();
    }, 700);
  }
  function comecarGravacao() {
    const tipo = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"].find((t) => window.MediaRecorder?.isTypeSupported?.(t));
    try { narr.rec = new MediaRecorder(narr.stream, tipo ? { mimeType: tipo, audioBitsPerSecond: 160000 } : undefined); }
    catch { return avisar("Não deu para gravar", "O gravador de áudio não abriu nesta janela.", true); }
    narr.partes = [];
    narr.tipo = tipo || "audio/webm";
    narr.rec.ondataavailable = (e) => e.data.size && narr.partes.push(e.data);
    narr.rec.onstop = enviarGravacao;
    narr.inicioT = ev.T;
    narr.gravando = true;
    $("narrar-gravar").classList.add("gravando");
    narr.rec.start(1000);
    const t0 = Date.now();
    selo("00:00", true);
    narr.relogio = setInterval(() => ($("av-grav-tempo").textContent = relogio((Date.now() - t0) / 1000, false)), 250);
    // com fone, dá para narrar ouvindo o vídeo; sem fone, o som do vídeo vazaria no microfone
    narr.silencio = !$("narrar-ouvir").checked;
    if ($("narrar-tocar").checked) tocar();
  }
  function pararGravacao() {
    if (narr.contagem) {                                   // desistiu durante a contagem: volta para a janela
      clearInterval(narr.contagem); narr.contagem = 0;
      $("av-gravando").hidden = true;
      $("janela-narrar").hidden = false; $("narrar-estado").textContent = "Pronto para gravar"; return;
    }
    if (!narr.gravando) return;
    narr.gravando = false;
    clearInterval(narr.relogio);
    $("av-gravando").classList.remove("ao-vivo");
    $("av-grav-tempo").textContent = "Guardando…";
    $("narrar-gravar").classList.remove("gravando");
    pausar();
    narr.silencio = false;
    mostrarQuadro();
    narr.rec.stop();
    $("narrar-estado").textContent = "Guardando…";
  }
  async function enviarGravacao() {
    const blob = new Blob(narr.partes, { type: narr.tipo });
    const id = await api?.narracao_iniciar?.(narr.tipo.includes("ogg") ? "ogg" : "webm");
    if (!id) { $("av-gravando").hidden = true; pararMic(); status("Não consegui guardar a narração.", true); return; }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    for (let i = 0; i < bytes.length; i += 393216) {            // pedaços de 384 KB (em base64)
      let bin = "";
      const pedaco = bytes.subarray(i, i + 393216);
      for (let j = 0; j < pedaco.length; j += 0x8000) bin += String.fromCharCode.apply(null, pedaco.subarray(j, j + 0x8000));
      await api.narracao_parte(id, btoa(bin));
    }
    const f = await api.narracao_fim(id);
    $("av-gravando").hidden = true;
    pararMic();                                           // o microfone só fica aberto enquanto precisa
    if (!f || f.problema) { status("A narração não foi guardada.", true); return f?.problema && avisar(f.problema.titulo, f.problema.mensagem, true, f.problema.dica); }
    registrarFonte(f);
    guardar();
    const inicio = limitar(narr.inicioT, 0, Math.max(0, total() - MINIMO));
    // Entra "crua", sem redução de ruído nem voz mais clara: somadas ao tratamento do
    // microfone, abafavam a narração. Quem quiser, liga na aba Clipe.
    const c = { id: novoId(), fonte: f.id, ini: 0, fim: Math.min(f.info.duracao, total() - inicio), inicio, vel: 1, vol: 1,
                fade_in: 0, fade_out: 0, ruido: 0, voz: false, narracao: true };
    ev.a2.push(c);
    ev.sel = new Set([c.id]);
    depoisDeMudar();
    $("narrar-estado").textContent = `Pronto: ${relogio(f.info.duracao)} gravados`;
    status(`Narração na faixa Música, em ${relogio(inicio)}, sem limpeza automática. Se precisar, redução de ruído e voz mais clara ficam na aba Clipe.`);
  }
  function fecharNarracao() {
    if (narr.gravando) pararGravacao();
    pararMic();
    $("janela-narrar").hidden = true;
  }
  $("av-narrar").addEventListener("click", abrirNarracao);
  $("narrar-gravar").addEventListener("click", gravarOuParar);
  $("narrar-fechar").addEventListener("click", fecharNarracao);
  $("narrar-mic").addEventListener("change", (e) => prepararMic(e.target.value));
  $("narrar-limpar").addEventListener("change", () => { if (!narr.gravando) prepararMic($("narrar-mic").value || undefined); });
  $("av-grav-parar").addEventListener("click", pararGravacao);
  window.addEventListener("keydown", (e) => {
    // gravando (janela já fechada): Espaço ou Esc param
    if ($("janela-narrar").hidden && (narr.gravando || narr.contagem)) {
      if (e.code === "Space" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); pararGravacao(); }
      return;
    }
    if ($("janela-narrar").hidden) return;
    if (e.code === "Space") { e.preventDefault(); e.stopPropagation(); gravarOuParar(); }
    else if (e.key === "Escape") { e.stopPropagation(); fecharNarracao(); }
  }, true);

  /* ============================================= Fase K: medidores de som e de cor */
  const mon = { ligado: false, ctx: null, divisor: null, esq: null, dir: null, ligados: new WeakSet(), ultimo: 0, pico: -90, picoT: 0, nivel: [-90, -90] };
  function alternarMonitores() {
    mon.ligado = !mon.ligado;
    $("av-monitores").hidden = !mon.ligado;
    $("av-btn-monitores").classList.toggle("ativo", mon.ligado);
    $("av-palco-area").classList.toggle("com-medidores", mon.ligado);   // o vídeo se afasta para a coluna não cobrir
    desenharPalco(true);
    if (mon.ligado) {
      if (!mon.ctx) {
        mon.ctx = new AudioContext();
        mon.divisor = mon.ctx.createChannelSplitter(2);
        mon.esq = mon.ctx.createAnalyser(); mon.dir = mon.ctx.createAnalyser();
        mon.esq.fftSize = mon.dir.fftSize = 2048;
        mon.divisor.connect(mon.esq, 0); mon.divisor.connect(mon.dir, 1);
      }
      mon.ctx.resume?.();
      requestAnimationFrame(laçoMonitores);
    }
  }
  // o som de cada player passa pelo medidor (e segue para a caixa de som do mesmo jeito)
  function ligarAoMedidor(el) {
    if (!mon.ctx || mon.ligados.has(el) || !el.src) return;
    let outraOrigem = false;
    try { outraOrigem = new URL(el.src, location.href).origin !== location.origin; } catch { /* ok */ }
    if (outraOrigem && el.crossOrigin !== "anonymous") return;   // sem permissão: o som ficaria mudo
    try {
      const fonteSom = mon.ctx.createMediaElementSource(el);
      fonteSom.connect(mon.ctx.destination);
      fonteSom.connect(mon.divisor);
      mon.ligados.add(el);
    } catch { mon.ligados.add(el); }
  }
  const bufMon = new Float32Array(2048);
  function nivelDb(an) {
    an.getFloatTimeDomainData(bufMon);
    let pico = 0; for (const v of bufMon) pico = Math.max(pico, Math.abs(v));
    return 20 * Math.log10(pico || 1e-6);
  }
  function laçoMonitores(agora) {
    if (!mon.ligado) return;
    requestAnimationFrame(laçoMonitores);
    [...base.values(), ...sobre.values(), ...sons.values()].forEach((el) => (ehVideo(el) || el.tagName === "AUDIO") && ligarAoMedidor(el));
    // som: cai devagar (como um VU), o pico fica 1,5 s
    const l = nivelDb(mon.esq), r = nivelDb(mon.dir);
    mon.nivel = [Math.max(l, mon.nivel[0] - 1.2), Math.max(r, mon.nivel[1] - 1.2)];
    const maior = Math.max(l, r);
    if (maior >= mon.pico || agora - mon.picoT > 1500) { mon.pico = maior; mon.picoT = agora; }
    desenharVu();
    if (agora - mon.ultimo < (ev.tocando ? 90 : 250)) return;          // a imagem: ~11 vezes por segundo
    mon.ultimo = agora;
    desenharEscopos();
  }
  function desenharVu() {
    const c = $("av-mon-vu"), g = c.getContext("2d");
    // o medidor ocupa toda a altura da coluna (acompanha o tamanho da janela)
    const alturaVista = Math.round(c.clientHeight || 0);
    if (alturaVista > 40 && Math.abs(c.height - alturaVista) > 2) c.height = alturaVista;
    const H = c.height, W = c.width, topo = 6, util = H - topo - 4;
    g.clearRect(0, 0, W, H);
    const y = (db) => topo + util - limitar((db + 60) / 60, 0, 1) * util;
    mon.nivel.forEach((db, i) => {
      const x = 14 + i * 22, alto = topo + util - y(db);
      const grad = g.createLinearGradient(0, topo + util, 0, topo);
      grad.addColorStop(0, "#3E8E6A"); grad.addColorStop(0.75, "#C9A66B"); grad.addColorStop(0.92, "#D9534F");
      g.fillStyle = "#1a1714"; g.fillRect(x, topo, 16, util);
      g.fillStyle = grad; g.fillRect(x, topo + util - alto, 16, alto);
    });
    g.fillStyle = "#8a7d6a"; g.font = "9px sans-serif"; g.textBaseline = "middle";
    (util < 140 ? [0, -12, -48] : [0, -6, -12, -24, -48]).forEach((db) => { g.fillRect(56, y(db), 5, 1); g.fillText(String(db), 64, y(db)); });   // coluna baixa: menos marcas
    g.fillStyle = "#F2E8D5"; g.fillRect(11, y(mon.pico), 41, 2);
    const db = Math.max(...mon.nivel);
    $("av-mon-db").textContent = db < -59 ? "— dB" : `${db.toFixed(1).replace(".", ",")} dB`;
    $("av-mon-pico").textContent = mon.pico < -59 ? "pico —" : `pico ${mon.pico.toFixed(1).replace(".", ",")} dB${mon.pico > -1 ? " · alto demais!" : ""}`;
  }
  const amostra = document.createElement("canvas"); amostra.width = 160; amostra.height = 90;
  // qual medidor de imagem aparece (um só, ou nenhum). Lembrado entre as aberturas.
  let escopo = "nada";
  try { escopo = localStorage.getItem("gg-tic.medidor-imagem") || "hist"; } catch { /* ok */ }
  function escolherEscopo(nome) {
    if (nome === escopo && nome !== "nada" && escolherEscopo.pronto) nome = "nada";   // clicar de novo esconde o cartão
    escolherEscopo.pronto = true;
    escopo = nome;
    try { localStorage.setItem("gg-tic.medidor-imagem", nome); } catch { /* ok */ }
    document.querySelectorAll(".av-mon-escolha button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.escopo === nome)));
    document.querySelectorAll(".av-mon-escopo").forEach((d) => (d.hidden = d.dataset.escopo !== nome));
    $("av-mon-cartao").hidden = nome === "nada";
    mon.ultimo = 0;
  }
  document.querySelectorAll(".av-mon-escolha button").forEach((b) => b.addEventListener("click", () => escolherEscopo(b.dataset.escopo)));
  escolherEscopo(escopo);
  function desenharEscopos() {
    if (escopo === "nada") return;                        // só o som: nem lê a imagem (mais leve)
    const p = clipeEm(ev.T), el = p && base.get(chave(p.c, p.i));
    const g = amostra.getContext("2d", { willReadFrequently: true });
    let dados;
    try {
      g.filter = filtroCss(ev.cor);
      g.drawImage(el, 0, 0, amostra.width, amostra.height);
      dados = g.getImageData(0, 0, amostra.width, amostra.height).data;
    } catch { return; }                                   // sem imagem ainda (ou sem permissão de leitura)
    if (escopo === "hist") {
    // histograma RGB
    const hR = new Uint32Array(256), hG = new Uint32Array(256), hB = new Uint32Array(256);
    for (let i = 0; i < dados.length; i += 4) { hR[dados[i]]++; hG[dados[i + 1]]++; hB[dados[i + 2]]++; }
    const ch = $("av-mon-hist"), gh = ch.getContext("2d");
    gh.clearRect(0, 0, 256, ch.height);
    const max = Math.max(...hR, ...hG, ...hB) || 1;
    gh.globalCompositeOperation = "lighter";
    [[hR, "rgba(230,70,70,.8)"], [hG, "rgba(70,200,90,.8)"], [hB, "rgba(80,120,240,.8)"]].forEach(([h, cor]) => {
      gh.fillStyle = cor;
      for (let x = 0; x < 256; x++) { const a = Math.sqrt(h[x] / max) * ch.height; gh.fillRect(x, ch.height - a, 1, a); }
    });
    gh.globalCompositeOperation = "source-over";
    return;
    }
    if (escopo === "onda") {
    // forma de onda do brilho: cada coluna da imagem, de 0 (embaixo) a 100% (em cima)
    const co = $("av-mon-onda"), go = co.getContext("2d"), H = co.height;
    go.fillStyle = "#050505"; go.fillRect(0, 0, co.width, H);
    go.fillStyle = "rgba(255,255,255,.08)";
    [0.25, 0.5, 0.75].forEach((f) => go.fillRect(0, H * f, co.width, 1));
    go.fillStyle = "rgba(160,255,170,.22)";
    const W0 = amostra.width, k = co.width / W0;
    for (let i = 0, n = 0; i < dados.length; i += 4, n++) {
      const luz = 0.2126 * dados[i] + 0.7152 * dados[i + 1] + 0.0722 * dados[i + 2];
      go.fillRect((n % W0) * k, H - 2 - luz / 255 * (H - 4), k, 1.2);
    }
    return;
    }
    // vetorscópio: a cor de cada ponto (U, V) num círculo
    const cv = $("av-mon-vetor"), gv = cv.getContext("2d"), R = cv.width / 2;
    gv.fillStyle = "#050505"; gv.fillRect(0, 0, cv.width, cv.height);
    gv.strokeStyle = "rgba(255,255,255,.12)";
    gv.beginPath(); gv.arc(R, R, R - 2, 0, Math.PI * 2); gv.moveTo(R, 0); gv.lineTo(R, cv.height); gv.moveTo(0, R); gv.lineTo(cv.width, R); gv.stroke();
    // linha do tom de pele (≈ 123°)
    gv.strokeStyle = "rgba(242,184,75,.35)"; gv.beginPath(); gv.moveTo(R, R);
    gv.lineTo(R + Math.cos(-2.15) * (R - 4), R + Math.sin(-2.15) * (R - 4)); gv.stroke();
    for (let i = 0; i < dados.length; i += 8) {
      const r = dados[i], gg = dados[i + 1], b = dados[i + 2];
      const u = -0.169 * r - 0.331 * gg + 0.5 * b, v = 0.5 * r - 0.419 * gg - 0.081 * b;
      gv.fillStyle = `rgba(${r},${gg},${b},.55)`;
      gv.fillRect(R + u / 128 * (R - 4) * 1.6, R - v / 128 * (R - 4) * 1.6, 1.4, 1.4);
    }
  }
  $("av-btn-monitores").addEventListener("click", alternarMonitores);
  $("av-mon-fechar").addEventListener("click", alternarMonitores);

  /* ============================================= Fase K: versões do projeto */
  async function abrirVersoes() {
    const lista = (await api?.versoes_listar?.()) || [];
    const ol = $("versoes-lista");
    ol.innerHTML = lista.length ? "" : '<li class="versoes-vazio">Ainda não há versões. Elas aparecem quando você salva (Ctrl+S) e, sozinhas, a cada 5 minutos de edição.</li>';
    lista.forEach((v) => {
      const li = document.createElement("li");
      const partes = [`${v.clipes} clipe${v.clipes === 1 ? "" : "s"}`];
      if (v.sobre) partes.push(`${v.sobre} por cima`);
      if (v.textos) partes.push(`${v.textos} texto${v.textos === 1 ? "" : "s"}`);
      if (v.musicas) partes.push(`${v.musicas} música${v.musicas === 1 ? "" : "s"}`);
      li.innerHTML = `<b></b><span></span><i class="${v.tipo === "auto" ? "auto" : ""}">${v.tipo === "auto" ? "automática" : "salva"}</i>`;
      li.querySelector("b").textContent = v.quando;
      li.querySelector("span").textContent = partes.join(" · ");
      const b = document.createElement("button");
      b.type = "button"; b.className = "botao-pequeno"; b.textContent = "Abrir";
      b.addEventListener("click", () => abrirVersao(v));
      li.append(b);
      ol.append(li);
    });
    $("versoes-onde").textContent = nomeProjeto ? `Projeto: ${nomeProjeto}` : "Projeto ainda não salvo (versões pelo vídeo principal)";
    $("janela-versoes").hidden = false;
  }
  async function abrirVersao(v) {
    if (ev.naoSalvo && !confirm(`Abrir a versão de ${v.quando}? As mudanças de agora que não foram salvas ficam só nas versões automáticas.`)) return;
    const r = await api?.versoes_abrir?.(v.arquivo);
    if (!r) return;
    if (r.problema) return avisar(r.problema.titulo, r.problema.mensagem, true, r.problema.dica);
    $("janela-versoes").hidden = true;
    aplicarProjeto(r, true);
    nomeProjeto = r.nome || nomeProjeto;
    marcarNaoSalvo(true);
    status(`Versão de ${v.quando} aberta. Salvar (Ctrl+S) grava por cima do projeto; Ctrl+Z não volta para antes dela.`);
  }
  $("av-versoes").addEventListener("click", abrirVersoes);
  $("versoes-fechar").addEventListener("click", () => ($("janela-versoes").hidden = true));
  for (const id of ["janela-versoes", "janela-narrar"]) {
    $(id).addEventListener("pointerdown", (e) => { if (e.target === $(id) && !narr.gravando) { id === "janela-narrar" ? fecharNarracao() : ($(id).hidden = true); } });
  }

  // menu → Recentes: abre um projeto ou um vídeo direto no ateliê
  async function abrirRecente(tipo, caminho) {
    if (!api?.recentes_abrir) return;
    if (ev.naoSalvo && !confirm("Abrir outro arquivo? As mudanças que não foram salvas no projeto serão perdidas.")) return;
    let r;
    try { r = await api.recentes_abrir(tipo, caminho); }
    catch (erro) { return avisar("Não consegui abrir", String(erro?.message || erro), true); }
    if (!r) return;
    if (r.problema) return avisar(r.problema.titulo, r.problema.mensagem, true, r.problema.dica);
    if (tipo === "projeto") aplicarProjeto(r, false);
    else aplicarAbertura(r.fonte);
  }

  // chamado quando a ponte com o Python fica pronta (e quando os plugins mudam)
  async function aoConectar() {
    try { const salvos = await api?.atalhos_carregar?.(); if (salvos) atalhos = { ...PADRAO, ...salvos }; } catch { /* padrão */ }
    try { presetsSeus = (await api?.presets_listar?.()) || []; resumoExportar(); } catch { /* ok */ }
    try {
      const c = await api?.plugins_contribuicoes?.();
      TONS.splice(TONS_BASE);
      $("av-tons").querySelectorAll(".av-tom").forEach((b, i) => { if (i >= TONS_BASE) b.remove(); });
      (c?.tons || []).forEach((t) => { TONS.push(t); criarBotaoTom(t); });
      if (abaAtual === "cor") desenharTons();
    } catch { /* ok */ }
  }

  window.atelieVideo = { receber, abrirRecente, aoConectar, importarCaminhos, estadoKit, aplicarKit, status, temVideo: () => !$("av-editor").hidden, temMudancas: () => ev.mudou, ocupado: () => ev.exportando, _ev: ev, projeto, _redesenhar: () => { desenharLinha(); mostrarQuadro(); desenharInspetor(); }, _shorts: () => shorts.map((s) => projetoDoShort(s, true, true, true)), _short: (a, b) => projetoDoShort({ a, b }, false, false, false) };
})();
