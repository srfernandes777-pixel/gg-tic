/* GG-TIC — as transições do FFmpeg ("xfade") desenhadas em JavaScript, pixel a pixel, com as mesmas
   contas do arquivo final. Servem para as miniaturas animadas do seletor de transições.
   P = progresso como no FFmpeg: 1 = só o clipe que sai (A), 0 = só o que entra (B). */
(function () {
  "use strict";
  const mix = (a, b, m) => a * m + b * (1 - m);
  const ss = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const f = Math.fround;                         // o FFmpeg faz as contas em float de 32 bits
  const frand = (x, y) => { const r = f(f(Math.sin(f(f(x * f(12.9898)) + f(y * f(78.233))))) * f(43758.545)); return f(r - Math.floor(r)); };
  const fract = (v) => v - Math.floor(v);

  // cada tipo devolve, para o pixel (x, y), a escolha: [índice em A ou -1, índice em B ou -1, peso de A]
  // (-1 = preto). Os tipos que misturam de outro jeito têm função própria em ESPECIAIS.
  function porPixel(tipo, W, H, P) {
    const i = (x, y) => y * W + x;
    const suave = (f) => (x, y) => [i(x, y), i(x, y), 1 - ss(0, 1, f(x, y))];
    const corte = (cond) => (x, y) => (cond(x, y) ? [i(x, y), -1, 1] : [-1, i(x, y), 0]);
    const desliza = (eixoX, z, cobre, revela) => (x, y) => {
      const n = eixoX ? W : H, v = (eixoX ? x : y) + Math.trunc(z), zz = ((v % n) + n) % n;
      const em = (k) => (eixoX ? i(k, y) : i(x, k));
      const dentro = v >= 0 && v < n;
      if (cobre) return dentro ? [-1, em(zz), 0] : [i(x, y), -1, 1];
      if (revela) return dentro ? [-1, i(x, y), 0] : [em(zz), -1, 1];
      return dentro ? [-1, em(zz), 0] : [em(zz), -1, 1];
    };
    const w2 = W / 2, h2 = H / 2, diag = Math.hypot(W / 2, H / 2), pc = (P - 0.5) * 3;
    const fatia = (f) => (x, y) => { const v = f(x, y); const s = ss(-0.5, 0, v - P * 1.5); return [i(x, y), i(x, y), s <= fract(10 * v) ? 1 : 0]; };
    const vento = (f, r) => (x, y) => [i(x, y), i(x, y), 1 - ss(0, -0.2, f(x, y) * 0.8 + 0.2 * r(x, y) - (1 - P) * 1.2)];
    const T = {
      wipeleft: corte((x) => !(x > Math.trunc(W * P))),
      wiperight: corte((x) => x > Math.trunc(W * (1 - P))),
      wipeup: corte((x, y) => !(y > Math.trunc(H * P))),
      wipedown: corte((x, y) => y > Math.trunc(H * (1 - P))),
      wipetl: corte((x, y) => y <= H * P && x <= W * P),
      wipetr: corte((x, y) => y <= H * P && x > W * (1 - P)),
      wipebl: corte((x, y) => y > H * (1 - P) && x <= W * P),
      wipebr: corte((x, y) => y > H * (1 - P) && x > W * (1 - P)),
      slideleft: desliza(true, -P * W), slideright: desliza(true, P * W),
      slideup: desliza(false, -P * H), slidedown: desliza(false, P * H),
      coverleft: desliza(true, -P * W, true), coverright: desliza(true, P * W, true),
      coverup: desliza(false, -P * H, true), coverdown: desliza(false, P * H, true),
      revealleft: desliza(true, -P * W, false, true), revealright: desliza(true, P * W, false, true),
      revealup: desliza(false, -P * H, false, true), revealdown: desliza(false, P * H, false, true),
      circlecrop: (x, y) => { const z = Math.pow(2 * Math.abs(P - 0.5), 3) * diag;
        return z < Math.hypot(x - W / 2, y - H / 2) ? [-1, -1, 0] : P < 0.5 ? [-1, i(x, y), 0] : [i(x, y), -1, 1]; },
      rectcrop: (x, y) => { const zw = Math.abs(P - 0.5) * W, zh = Math.abs(P - 0.5) * H;
        const dentro = Math.abs(x - W / 2) < zw && Math.abs(y - H / 2) < zh;
        return !dentro ? [-1, -1, 0] : P < 0.5 ? [-1, i(x, y), 0] : [i(x, y), -1, 1]; },
      radial: suave((x, y) => Math.atan2(x - W / 2, y - H / 2) - (P - 0.5) * (Math.PI * 2.5)),
      smoothleft: suave((x) => 1 + x / W - P * 2), smoothright: suave((x) => 1 + (W - 1 - x) / W - P * 2),
      smoothup: suave((x, y) => 1 + y / H - P * 2), smoothdown: suave((x, y) => 1 + (H - 1 - y) / H - P * 2),
      circleopen: (x, y) => [i(x, y), i(x, y), ss(0, 1, Math.hypot(x - W / 2, y - H / 2) / diag + pc)],
      circleclose: (x, y) => [i(x, y), i(x, y), ss(0, 1, 1 - Math.hypot(x - W / 2, y - H / 2) / diag + pc)],
      vertopen: suave((x) => 2 - Math.abs((x - w2) / w2) - P * 2), vertclose: suave((x) => 1 + Math.abs((x - w2) / w2) - P * 2),
      horzopen: suave((x, y) => 2 - Math.abs((y - h2) / h2) - P * 2), horzclose: suave((x, y) => 1 + Math.abs((y - h2) / h2) - P * 2),
      dissolve: (x, y) => (frand(x, y) * 2 + P * 2 - 1.5 >= 0.5 ? [i(x, y), -1, 1] : [-1, i(x, y), 0]),
      diagtl: suave((x, y) => 1 + (x / W) * (y / H) - P * 2), diagtr: suave((x, y) => 1 + ((W - 1 - x) / W) * (y / H) - P * 2),
      diagbl: suave((x, y) => 1 + (x / W) * ((H - 1 - y) / H) - P * 2), diagbr: suave((x, y) => 1 + ((W - 1 - x) / W) * ((H - 1 - y) / H) - P * 2),
      hlslice: fatia((x) => x / W), hrslice: fatia((x) => (W - 1 - x) / W),
      vuslice: fatia((x, y) => y / H), vdslice: fatia((x, y) => (H - 1 - y) / H),
      hlwind: vento((x) => 1 - x / W, (x, y) => frand(0, y)), hrwind: vento((x) => x / W, (x, y) => frand(0, y)),
      vuwind: vento((x, y) => 1 - y / H, (x) => frand(x, 0)), vdwind: vento((x, y) => y / H, (x) => frand(x, 0)),
      squeezeh: (x, y) => { const z = 0.5 + (y / H - 0.5) / P;
        return z < 0 || z > 1 ? [-1, i(x, y), 0] : [i(x, Math.round(z * (H - 1))), -1, 1]; },
      squeezev: (x, y) => { const z = 0.5 + (x / W - 0.5) / P;
        return z < 0 || z > 1 ? [-1, i(x, y), 0] : [i(Math.round(z * (W - 1)), y), -1, 1]; },
      zoomin: (x, y) => { const zf = ss(0.5, 1, P);
        const u = (x / W - 0.5) * zf + 0.5, v = (y / H - 0.5) * zf + 0.5;
        return [i(Math.ceil(u * (W - 1)), Math.ceil(v * (H - 1))), i(x, y), ss(0, 0.5, P)]; },
    };
    return T[tipo] || null;
  }

  // a, b, o: Uint8ClampedArray RGBA do mesmo tamanho (W × H)
  function desenhar(tipo, a, b, o, W, H, P) {
    P = Math.min(1, Math.max(0, P));
    const px = porPixel(tipo, W, H, P);
    const n = W * H;
    if (px) {
      for (let y = 0, k = 0; y < H; y++) for (let x = 0; x < W; x++, k++) {
        const [ia, ib, m] = px(x, y);
        for (let c = 0; c < 3; c++) {
          const va = ia < 0 ? 0 : a[ia * 4 + c], vb = ib < 0 ? 0 : b[ib * 4 + c];
          o[k * 4 + c] = mix(va, vb, m);
        }
        o[k * 4 + 3] = 255;
      }
      return o;
    }
    const fase = 0.2;
    for (let k = 0; k < n; k++) {
      const q = k * 4;
      if (tipo === "fadeblack" || tipo === "fadewhite") {
        const bg = tipo === "fadeblack" ? 0 : 255;
        for (let c = 0; c < 3; c++) o[q + c] = mix(mix(a[q + c], bg, ss(1 - fase, 1, P)), mix(bg, b[q + c], ss(fase, 1, P)), P);
      } else if (tipo === "fadegrays") {
        const ga = (a[q] + a[q + 1] + a[q + 2]) / 3, gb = (b[q] + b[q + 1] + b[q + 2]) / 3;
        for (let c = 0; c < 3; c++) o[q + c] = mix(mix(a[q + c], ga, ss(1 - fase, 1, P)), mix(gb, b[q + c], ss(fase, 1, P)), P);
      } else if (tipo === "distance") {
        let d = 0;
        for (let c = 0; c < 3; c++) d += ((a[q + c] - b[q + c]) / 255) ** 2;
        const perto = Math.sqrt(d) <= P ? 1 : 0;
        for (let c = 0; c < 3; c++) o[q + c] = mix(mix(a[q + c], b[q + c], perto), b[q + c], P);
      } else if (tipo === "fadefast" || tipo === "fadeslow") {
        for (let c = 0; c < 3; c++) {
          const d = Math.abs(a[q + c] - b[q + c]) / 255;
          o[q + c] = mix(a[q + c], b[q + c], Math.pow(P, tipo === "fadefast" ? 1 + Math.log(1 + d) : 1 + Math.log(2 - d)));
        }
      } else if (tipo === "pixelize") {
        const x = k % W, y = (k / W) | 0, d = Math.min(P, 1 - P), dist = Math.ceil(d * 50) / 50;
        const sq = (2 * dist * Math.min(W, H)) / 20;
        const sx = dist > 0 ? Math.min(Math.trunc((Math.floor(x / sq) + 0.5) * sq), W - 1) : x;
        const sy = dist > 0 ? Math.min(Math.trunc((Math.floor(y / sq) + 0.5) * sq), H - 1) : y;
        const s = (sy * W + sx) * 4;
        for (let c = 0; c < 3; c++) o[q + c] = mix(a[s + c], b[s + c], P);
      } else if (tipo === "hblur") {
        continue;                                   // feito linha a linha abaixo
      } else {                                      // "fade" e qualquer outro
        for (let c = 0; c < 3; c++) o[q + c] = mix(a[q + c], b[q + c], P);
      }
      o[q + 3] = 255;
    }
    if (tipo === "hblur") {
      const prog = P <= 0.5 ? P * 2 : (1 - P) * 2, tam = 1 + Math.trunc((W / 2) * prog);
      for (let y = 0; y < H; y++) for (let c = 0; c < 3; c++) {
        let s0 = 0, s1 = 0, cont = tam;
        const at = (x) => (y * W + x) * 4 + c;
        for (let x = 0; x < tam; x++) { s0 += a[at(x)]; s1 += b[at(x)]; }
        for (let x = 0; x < W; x++) {
          o[at(x)] = mix(s0 / cont, s1 / cont, P);
          o[(y * W + x) * 4 + 3] = 255;
          if (x + tam < W) { s0 += a[at(x + tam)] - a[at(x)]; s1 += b[at(x + tam)] - b[at(x)]; }
          else { s0 -= a[at(x)]; s1 -= b[at(x)]; cont--; }
        }
      }
    }
    return o;
  }
  /* ---------------------------------------------------------------- na placa de vídeo (WebGL)
     As mesmas contas, num "shader": a placa de vídeo calcula todos os pixels de uma vez e a imagem dos
     clipes nem passa pela memória do programa. Fica dezenas de vezes mais leve que a versão em JavaScript
     acima (que continua de reserva, para quando o WebGL não existir). */
  const TIPOS_GL = ["fade", "wipeleft", "wiperight", "wipeup", "wipedown", "slideleft", "slideright", "slideup", "slidedown",
    "circlecrop", "rectcrop", "distance", "fadeblack", "fadewhite", "radial", "smoothleft", "smoothright", "smoothup",
    "smoothdown", "circleopen", "circleclose", "vertopen", "vertclose", "horzopen", "horzclose", "dissolve", "pixelize",
    "diagtl", "diagtr", "diagbl", "diagbr", "hlslice", "hrslice", "vuslice", "vdslice", "hblur", "fadegrays", "wipetl",
    "wipetr", "wipebl", "wipebr", "squeezeh", "squeezev", "zoomin", "fadefast", "fadeslow", "hlwind", "hrwind", "vuwind",
    "vdwind", "coverleft", "coverright", "coverup", "coverdown", "revealleft", "revealright", "revealup", "revealdown"];
  const FRAG = `precision highp float;
uniform sampler2D ta, tb; uniform int tipo; uniform float P, W, H;
vec3 A(float x, float y) { return texture2D(ta, vec2((x + .5) / W, (y + .5) / H)).rgb; }
vec3 B(float x, float y) { return texture2D(tb, vec2((x + .5) / W, (y + .5) / H)).rgb; }
float ss(float e0, float e1, float x) { float t = clamp((x - e0) / (e1 - e0), 0., 1.); return t * t * (3. - 2. * t); }
float frand(float x, float y) { return fract(sin(x * 12.9898 + y * 78.233) * 43758.545); }
vec3 mx(vec3 a, vec3 b, float m) { return a * m + b * (1. - m); }
float tr(float z) { return z < 0. ? ceil(z) : floor(z); }
float md(float v, float n) { return mod(mod(v, n) + n, n); }
void main() {
  float x = floor(gl_FragCoord.x), y = H - 1. - floor(gl_FragCoord.y);
  vec3 a = A(x, y), b = B(x, y), o = mx(a, b, P);
  float diag = length(vec2(W / 2., H / 2.)), pc = (P - .5) * 3., w2 = W / 2., h2 = H / 2., f = 0.;
  float dc = length(vec2(x - W / 2., y - H / 2.));
  if (tipo == 1) o = !(x > floor(W * P)) ? a : b;
  else if (tipo == 2) o = x > floor(W * (1. - P)) ? a : b;
  else if (tipo == 3) o = !(y > floor(H * P)) ? a : b;
  else if (tipo == 4) o = y > floor(H * (1. - P)) ? a : b;
  else if (tipo >= 5 && tipo <= 8 || tipo >= 50 && tipo <= 57) {
    int k = tipo >= 54 ? tipo - 54 : tipo >= 50 ? tipo - 50 : tipo - 5;
    bool ex = k < 2; float n = ex ? W : H;
    float z = (k == 0 || k == 2) ? -P * n : P * n;
    float v = (ex ? x : y) + tr(z), zz = md(v, n);
    bool dentro = v >= 0. && v < n;
    vec3 sa = ex ? A(zz, y) : A(x, zz), sb = ex ? B(zz, y) : B(x, zz);
    if (tipo >= 54) o = dentro ? b : sa;            // revelar
    else if (tipo >= 50) o = dentro ? sb : a;       // cobrir
    else o = dentro ? sb : sa;                      // deslizar
  }
  else if (tipo == 9) { float z = pow(2. * abs(P - .5), 3.) * diag; o = z < dc ? vec3(0.) : (P < .5 ? b : a); }
  else if (tipo == 10) { float zw = abs(P - .5) * W, zh = abs(P - .5) * H;
    bool dentro = abs(x - W / 2.) < zw && abs(y - H / 2.) < zh; o = !dentro ? vec3(0.) : (P < .5 ? b : a); }
  else if (tipo == 11) { float pe = length(a - b) <= P ? 1. : 0.; o = mx(mx(a, b, pe), b, P); }
  else if (tipo == 12 || tipo == 13) { vec3 bg = vec3(tipo == 12 ? 0. : 1.); o = mx(mx(a, bg, ss(.8, 1., P)), mx(bg, b, ss(.2, 1., P)), P); }
  else if (tipo >= 14 && tipo <= 18 || tipo >= 21 && tipo <= 24 || tipo >= 27 && tipo <= 30) {
    if (tipo == 14) f = atan(x - W / 2., y - H / 2.) - (P - .5) * (3.14159265 * 2.5);
    else if (tipo == 15) f = 1. + x / W - P * 2.;
    else if (tipo == 16) f = 1. + (W - 1. - x) / W - P * 2.;
    else if (tipo == 17) f = 1. + y / H - P * 2.;
    else if (tipo == 18) f = 1. + (H - 1. - y) / H - P * 2.;
    else if (tipo == 21) f = 2. - abs((x - w2) / w2) - P * 2.;
    else if (tipo == 22) f = 1. + abs((x - w2) / w2) - P * 2.;
    else if (tipo == 23) f = 2. - abs((y - h2) / h2) - P * 2.;
    else if (tipo == 24) f = 1. + abs((y - h2) / h2) - P * 2.;
    else if (tipo == 27) f = 1. + (x / W) * (y / H) - P * 2.;
    else if (tipo == 28) f = 1. + ((W - 1. - x) / W) * (y / H) - P * 2.;
    else if (tipo == 29) f = 1. + (x / W) * ((H - 1. - y) / H) - P * 2.;
    else f = 1. + ((W - 1. - x) / W) * ((H - 1. - y) / H) - P * 2.;
    o = mx(a, b, 1. - ss(0., 1., f));
  }
  else if (tipo == 19) o = mx(a, b, ss(0., 1., dc / diag + pc));
  else if (tipo == 20) o = mx(a, b, ss(0., 1., 1. - dc / diag + pc));
  else if (tipo == 25) o = frand(x, y) * 2. + P * 2. - 1.5 >= .5 ? a : b;
  else if (tipo == 26) { float d = min(P, 1. - P), dist = ceil(d * 50.) / 50., sq = 2. * dist * min(W, H) / 20.;
    float sx = dist > 0. ? min(floor((floor(x / sq) + .5) * sq), W - 1.) : x;
    float sy = dist > 0. ? min(floor((floor(y / sq) + .5) * sq), H - 1.) : y;
    o = mx(A(sx, sy), B(sx, sy), P); }
  else if (tipo >= 31 && tipo <= 34) {
    float v = tipo == 31 ? x / W : tipo == 32 ? (W - 1. - x) / W : tipo == 33 ? y / H : (H - 1. - y) / H;
    float s = ss(-.5, 0., v - P * 1.5); o = s <= fract(10. * v) ? a : b; }
  else if (tipo == 35) { float pr = P <= .5 ? P * 2. : (1. - P) * 2., tam = 1. + floor(W / 2. * pr);
    float fim = min(x + tam, W), n = fim - x; vec3 sa = vec3(0.), sb = vec3(0.);
    for (int k = 0; k < 24; k++) { float xx = floor(x + (float(k) + .5) * n / 24.); sa += A(xx, y); sb += B(xx, y); }
    o = mx(sa / 24., sb / 24., P); }
  else if (tipo == 36) { float ga = (a.r + a.g + a.b) / 3., gb = (b.r + b.g + b.b) / 3.;
    o = mx(mx(a, vec3(ga), ss(.8, 1., P)), mx(vec3(gb), b, ss(.2, 1., P)), P); }
  else if (tipo == 37) o = (y <= H * P && x <= W * P) ? a : b;
  else if (tipo == 38) o = (y <= H * P && x > W * (1. - P)) ? a : b;
  else if (tipo == 39) o = (y > H * (1. - P) && x <= W * P) ? a : b;
  else if (tipo == 40) o = (y > H * (1. - P) && x > W * (1. - P)) ? a : b;
  else if (tipo == 41) { float z = P <= 0. ? -1. : .5 + (y / H - .5) / P; o = (z < 0. || z > 1.) ? b : A(x, floor(z * (H - 1.) + .5)); }
  else if (tipo == 42) { float z = P <= 0. ? -1. : .5 + (x / W - .5) / P; o = (z < 0. || z > 1.) ? b : A(floor(z * (W - 1.) + .5), y); }
  else if (tipo == 43) { float zf = ss(.5, 1., P), u = (x / W - .5) * zf + .5, v = (y / H - .5) * zf + .5;
    o = mx(A(ceil(u * (W - 1.)), ceil(v * (H - 1.))), b, ss(0., .5, P)); }
  else if (tipo == 44 || tipo == 45) { vec3 d = abs(a - b);
    vec3 e = tipo == 44 ? 1. + log(1. + d) : 1. + log(2. - d);
    vec3 m = vec3(pow(P, e.r), pow(P, e.g), pow(P, e.b)); o = a * m + b * (1. - m); }
  else if (tipo >= 46 && tipo <= 49) {
    float fv = tipo == 46 ? 1. - x / W : tipo == 47 ? x / W : tipo == 48 ? 1. - y / H : y / H;
    float r = tipo <= 47 ? frand(0., y) : frand(x, 0.);
    o = mx(a, b, 1. - ss(0., -.2, fv * .8 + .2 * r - (1. - P) * 1.2)); }
  gl_FragColor = vec4(o, 1.);
}`;
  function criarGL(canvas, opcoes = {}) {
    let gl;
    try { gl = canvas.getContext("webgl", { preserveDrawingBuffer: !!opcoes.preservar, premultipliedAlpha: false, antialias: false }); } catch { gl = null; }
    if (!gl) return null;
    const shader = (tipo, src) => { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    let prog;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, "attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }"));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (e) { console.warn("Transições na placa de vídeo indisponíveis:", e); return null; }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = [0, 1].map((i) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    });
    gl.uniform1i(gl.getUniformLocation(prog, "ta"), 0); gl.uniform1i(gl.getUniformLocation(prog, "tb"), 1);
    const u = { tipo: gl.getUniformLocation(prog, "tipo"), P: gl.getUniformLocation(prog, "P"), W: gl.getUniformLocation(prog, "W"), H: gl.getUniformLocation(prog, "H") };
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    return {
      // fonteA/fonteB: canvas, imagem ou vídeo do MESMO tamanho do canvas; carregar=false reaproveita as já enviadas
      desenhar(tipo, fonteA, fonteB, P, carregar = true) {
        const W = canvas.width, H = canvas.height;
        if (carregar) [fonteA, fonteB].forEach((f, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, f); });
        gl.viewport(0, 0, W, H);
        gl.uniform1i(u.tipo, Math.max(0, TIPOS_GL.indexOf(tipo)));
        gl.uniform1f(u.P, Math.min(1, Math.max(0, P))); gl.uniform1f(u.W, W); gl.uniform1f(u.H, H);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
    };
  }
  const api = { desenhar, criarGL, TIPOS_GL };
  if (typeof window !== "undefined") window.GGXfade = api;
  if (typeof module !== "undefined") module.exports = api;
})();
