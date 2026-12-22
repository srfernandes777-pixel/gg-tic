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
  const api = { desenhar };
  if (typeof window !== "undefined") window.GGXfade = api;
  if (typeof module !== "undefined") module.exports = api;
})();
