import * as THREE from 'three';
import { rng, clamp, lerp, sstep, TAU } from './util.js';

let ANISO = 8;
export const setAniso = (a) => { ANISO = a; };

/** Tileable gradient-ish value noise, `f` cells across, `oct` octaves. */
export function fbm(size, f, oct = 4, seed = 1, gain = 0.5, fy = f) {
  const out = new Float32Array(size * size);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const cx = f << o, cy = fy << o, R = rng(seed * 977 + o * 131), g = new Float32Array(cx * cy);
    for (let i = 0; i < g.length; i++) g[i] = R();
    const X0 = new Int32Array(size), X1 = new Int32Array(size), TX = new Float32Array(size);
    for (let x = 0; x < size; x++) { const u = x / size * cx, i = Math.floor(u), t = u - i; X0[x] = i % cx; X1[x] = (i + 1) % cx; TX[x] = t * t * t * (t * (t * 6 - 15) + 10); }
    for (let y = 0; y < size; y++) {
      const v = y / size * cy, j = Math.floor(v), t0 = v - j, t = t0 * t0 * t0 * (t0 * (t0 * 6 - 15) + 10), a = (j % cy) * cx, b = ((j + 1) % cy) * cx;
      for (let x = 0, k = y * size; x < size; x++, k++) {
        const p = g[a + X0[x]], q = g[a + X1[x]], r = g[b + X0[x]], s = g[b + X1[x]], m = TX[x];
        const h = p + (q - p) * m; out[k] += amp * (h + (r + (s - r) * m - h) * t);
      }
    }
    tot += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

/** Tileable Worley; returns [F1, F2-F1] in cell units. */
export function worley(size, cells, seed = 3) {
  const R = rng(seed), px = new Float32Array(cells * cells), py = new Float32Array(cells * cells);
  for (let i = 0; i < px.length; i++) { px[i] = R(); py[i] = R(); }
  const f1 = new Float32Array(size * size), f2 = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size * cells, v = y / size * cells, i = Math.floor(u), j = Math.floor(v);
    let a = 9, b = 9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ci = i + di, cj = j + dj, k = ((cj + cells) % cells) * cells + ((ci + cells) % cells);
      const dx = ci + px[k] - u, dy = cj + py[k] - v, d = dx * dx + dy * dy;
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    a = Math.sqrt(a); b = Math.sqrt(b); f1[y * size + x] = a; f2[y * size + x] = b - a;
  }
  return [f1, f2];
}

function finish(t, { srgb = false, repeat = true } = {}) {
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = ANISO; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true; return t;
}
export function dataTex(size, fn, opt) {
  const d = new Uint8Array(size * size * 4), o = [0, 0, 0, 255];
  for (let y = 0, k = 0; y < size; y++) for (let x = 0; x < size; x++, k++) { o[3] = 255; fn(x, y, k, o); d[k * 4] = o[0]; d[k * 4 + 1] = o[1]; d[k * 4 + 2] = o[2]; d[k * 4 + 3] = o[3]; }
  return finish(new THREE.DataTexture(d, size, size), opt);
}
export function normalFrom(h, size, strength = 2) {
  return dataTex(size, (x, y, k, o) => {
    const l = h[y * size + (x + size - 1) % size], r = h[y * size + (x + 1) % size], d = h[((y + size - 1) % size) * size + x], u = h[((y + 1) % size) * size + x];
    let nx = (l - r) * strength, ny = (d - u) * strength; const L = 1 / Math.hypot(nx, ny, 1);
    o[0] = (nx * L * 0.5 + 0.5) * 255; o[1] = (ny * L * 0.5 + 0.5) * 255; o[2] = (L * 0.5 + 0.5) * 255;
  });
}
export function canvasTex(w, h, draw, opt = { srgb: true }) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: !!opt.read }); draw(g, w, h, c);
  return finish(new THREE.CanvasTexture(c), opt);
}
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function makeTextures() {
  const T = {}, S = 512;
  const n4 = fbm(S, 4, 6, 11), n8 = fbm(S, 8, 5, 12), n32 = fbm(S, 32, 4, 13), n64 = fbm(S, 64, 3, 14);
  const [w1, w2] = worley(S, 9, 5), [, wf2] = worley(S, 26, 8);
  const streak = fbm(S, 40, 3, 21, 0.55, 3), mott = fbm(S, 6, 6, 31, 0.62);

  // R: fbm  G: lace (cell walls)  B: fine lace  A: streaks along v
  T.noise = dataTex(S, (x, y, k, o) => {
    const warp = n4[k] * 0.5; const lace = 1 - clamp(w2[k] * 2.2 + (n32[k] - 0.5) * 0.7 + warp * 0.2);
    o[0] = clamp((mott[k] - 0.2) * 1.6) * 255; o[1] = clamp(lace) * 255; o[2] = clamp(1 - wf2[k] * 2.0 - (n64[k] - 0.5)) * 255; o[3] = clamp((streak[k] - 0.18) * 1.55) * 255;
  });
  // Water ripples: smooth fbm crests
  const wh = new Float32Array(S * S); for (let i = 0; i < wh.length; i++) wh[i] = 1 - Math.abs(n8[i] * 2 - 1) * 0.9 + n32[i] * 0.35 + (1 - w1[i]) * 0.3;
  T.waterN = normalFrom(wh, S, 5);
  T.rippleN = normalFrom(n8, S, 7);

  // Plaster: chalky, stained, hairline cracks
  { const [, c2] = worley(S, 5, 17);
    const h = new Float32Array(S * S);
    T.plaster = dataTex(S, (x, y, k, o) => {
      const stain = sstep(0.35, 0.72, n4[k]), crack = c2[k] < 0.016 + n32[k] * 0.012 ? 1 : 0, fine = n64[k] - 0.5;
      const run = sstep(0.5, 0.8, streak[k]) * 0.10;
      const b = 236 * (0.84 + 0.16 * stain - run + fine * 0.10 - crack * 0.16);
      o[0] = clamp(b, 0, 255); o[1] = clamp(b * (0.985 - 0.02 * (1 - stain)), 0, 255); o[2] = clamp(b * (0.955 - 0.05 * (1 - stain)), 0, 255);
      h[k] = n32[k] * 0.35 + n64[k] * 0.35 - crack * 0.5;
    }, { srgb: true });
    T.plasterN = normalFrom(h, S, 2.2); }

  // Flagstones / limestone / brick: running-bond with random widths
  const blocks = (size, rows, wMin, wMax, joint, seed, wobble) => {
    const R = rng(seed), id = new Float32Array(size * size), edge = new Float32Array(size * size), rh = size / rows, rowsX = [];
    for (let r = 0; r < rows; r++) { const xs = []; let x = R() * size; const start = x; while (x < start + size - wMin * size * 0.6) { xs.push(x); x += R.range(wMin, wMax) * size; } rowsX.push(xs.map((v) => [v, R()])); }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const k = y * size + x, wv = (n8[(y * S / size | 0) * S + (x * S / size | 0)] - 0.5) * wobble;
      const yy = (y + wv + size) % size, r = Math.floor(yy / rh) % rows, xs = rowsX[r]; const xw = x + wv;
      let best = -1, bd = 1e9, nd = 1e9;
      for (let i = 0; i < xs.length; i++) { const d = ((xw - xs[i][0]) % size + size) % size; if (d < bd) { bd = d; best = i; } const e = ((xs[i][0] - xw) % size + size) % size; if (e < nd) nd = e; }
      const ey = Math.min(yy - r * rh, (r + 1) * rh - yy); id[k] = xs[best][1]; edge[k] = clamp(Math.min(bd, nd, ey) / joint);
    }
    return { id, edge };
  };
  { const s = 1024, b = blocks(s, 7, 0.14, 0.30, 7, 41, 10), h = new Float32Array(s * s);
    T.paving = dataTex(s, (x, y, k, o) => {
      const m = (y >> 1) * S + (x >> 1), e = sstep(0.1, 0.8, b.edge[k]), v = b.id[k];
      const base = mix3([150, 134, 116], [196, 174, 146], v), g = 0.80 + 0.34 * n8[m] * 0.8 + (n64[m] - 0.5) * 0.22;
      const c = mix3([74, 66, 60], [base[0] * g, base[1] * g, base[2] * g], e); o[0] = clamp(c[0], 0, 255); o[1] = clamp(c[1], 0, 255); o[2] = clamp(c[2], 0, 255);
      h[k] = e * 0.9 + n32[m] * 0.25 + v * 0.22 + n64[m] * 0.10; o[3] = clamp(h[k] / 1.45) * 255;
    }, { srgb: true });
    T.pavingN = normalFrom(h, s, 3.0); }
  { const s = 1024, b = blocks(s, 8, 0.16, 0.30, 5, 43, 3), h = new Float32Array(s * s);
    T.stone = dataTex(s, (x, y, k, o) => {
      const m = (y >> 1) * S + (x >> 1), e = sstep(0, 0.9, b.edge[k]), v = b.id[k];
      const g = (0.86 + 0.14 * v) * (0.86 + 0.22 * n4[m]) + (n64[m] - 0.5) * 0.10, q = lerp(0.70, 1, e);
      o[0] = clamp(238 * g * q, 0, 255); o[1] = clamp(228 * g * q, 0, 255); o[2] = clamp(208 * g * q * (0.96 + 0.05 * v), 0, 255);
      h[k] = e * 0.8 + n32[m] * 0.25 + n64[m] * 0.15;
    }, { srgb: true });
    T.stoneN = normalFrom(h, s, 2.0); }

  // Barrel roof tiles: u across (4 tiles), v up the slope (4 courses)
  { const h = new Float32Array(S * S), R = rng(71), tone = Array.from({ length: 64 }, () => R());
    T.roof = dataTex(S, (x, y, k, o) => {
      const u = x / S * 8, v = y / S * 5, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
      const t = tone[(i * 7 + j * 13) % 64], arc = Math.sin(fu * Math.PI), lap = fv;
      h[k] = arc * 1.0 + (1 - lap) * 0.32 + n64[k] * 0.12;
      const sh = (0.42 + 0.58 * Math.sqrt(arc)) * (0.72 + 0.28 * sstep(0, 0.16, 1 - fv)) * (0.86 + 0.28 * n32[k]);
      const c = mix3([172, 84, 54], [214, 130, 88], t), lich = sstep(0.62, 0.8, n8[k]) * 0.45, d = mix3(c, [150, 142, 112], lich);
      o[0] = clamp(d[0] * sh * 1.1, 0, 255); o[1] = clamp(d[1] * sh * 1.1, 0, 255); o[2] = clamp(d[2] * sh * 1.1, 0, 255);
    }, { srgb: true });
    T.roofN = normalFrom(h, S, 6); }

  // Wood grain (grain along v)
  { const h = new Float32Array(S * S), g = fbm(S, 48, 4, 51, 0.55, 2);
    T.wood = dataTex(S, (x, y, k, o) => {
      const pl = Math.floor(x / S * 6), ed = Math.min(x / S * 6 - pl, pl + 1 - x / S * 6), v = g[k];
      const b = (0.70 + 0.5 * v) * (0.90 + 0.1 * ((pl * 37) % 7) / 7) * lerp(0.45, 1, clamp(ed * 24)); h[k] = v * 0.6 + clamp(ed * 24) * 0.6;
      o[0] = clamp(226 * b, 0, 255); o[1] = clamp(214 * b, 0, 255); o[2] = clamp(196 * b, 0, 255);
    }, { srgb: true });
    T.woodN = normalFrom(h, S, 2.2); }

  // Brushed / worn metal, corrugation, cloth
  T.metal = dataTex(S, (x, y, k, o) => { const b = 215 * (0.82 + 0.24 * n8[k] + 0.12 * (n64[k] - 0.5)), r = sstep(0.68, 0.82, n4[k]) * 0.35; o[0] = clamp(b * (1 - r * 0.2), 0, 255); o[1] = clamp(b * (1 - r * 0.45), 0, 255); o[2] = clamp(b * (1 - r * 0.6), 0, 255); }, { srgb: true });
  { const h = new Float32Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S * 10 % 1; h[y * S + x] = clamp(sstep(0.05, 0.25, u) - sstep(0.55, 0.75, u)) * 1.0; } T.corrN = normalFrom(h, S, 6); }
  { const h = new Float32Array(S * S); for (let i = 0; i < h.length; i++) h[i] = Math.pow(1 - Math.abs(n8[i] * 2 - 1), 2) * 0.8 + n64[i] * 0.05; T.clothN = normalFrom(h, S, 4.5); }

  // Hull plating
  { const h = new Float32Array(S * S);
    T.hull = dataTex(S, (x, y, k, o) => {
      const u = x / S * 4, v = y / S * 4, row = Math.floor(v), uu = (u + (row % 2) * 0.5) % 1, e = Math.min(uu, 1 - uu, v % 1, 1 - v % 1) * 40;
      const st = sstep(0.5, 0.85, streak[k]), rust = sstep(0.60, 0.80, n4[k]) * st; const g = 0.86 + 0.16 * n8[k];
      const c = mix3([230 * g, 230 * g, 230 * g], [150, 86, 52], rust * 0.7); const j = lerp(0.75, 1, clamp(e)); o[0] = c[0] * j; o[1] = c[1] * j; o[2] = c[2] * j; h[k] = clamp(e) * 0.5 + n8[k] * 0.4;
    }, { srgb: true });
    T.hullN = normalFrom(h, S, 2.4); }

  // Whale skin
  { const h = new Float32Array(S * S), a = fbm(S, 10, 5, 81, 0.65), b2 = fbm(S, 24, 4, 82, 0.6);
    T.whale = dataTex(S, (x, y, k, o) => {
      const m = sstep(0.42, 0.62, a[k]) * 0.55 + sstep(0.5, 0.66, b2[k]) * 0.35, spot = sstep(0.70, 0.76, n32[k]) * 0.4;
      const c = mix3([92, 112, 128], [172, 192, 200], clamp(m + spot)); o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; h[k] = a[k] * 0.4 + b2[k] * 0.35 + n64[k] * 0.12;
    }, { srgb: true });
    T.whaleN = normalFrom(h, S, 2.0); }

  // Soft round sprites
  T.puff = canvasTex(128, 128, (g) => {
    const R = rng(5); g.clearRect(0, 0, 128, 128);
    for (let i = 0; i < 46; i++) { const a = R() * TAU, r = Math.sqrt(R()) * 34, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, q = 10 + R() * 20; const gr = g.createRadialGradient(x, y, 0, x, y, q); gr.addColorStop(0, 'rgba(255,255,255,.20)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  }, { srgb: false, repeat: false });

  Object.assign(T, facades(), clocks(), glassArt());
  return T;
}

// 4x4 bays of 3.0 x 3.3 m: albedo + emissive for distant buildings.
function facades() {
  const N = 1024, R = rng(907), lit = [];
  const shut = ['#4d6b5f', '#5b7a72', '#3f5a63', '#7a5b45', '#6a7f74'];
  const cells = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) cells.push({ i, j, c: R.pick(shut), open: R(), lit: R() < 0.2, arch: j % 2 === 1, bal: R() < 0.35 });
  const S = N / 4, W = S * 0.36, H = S * 0.56;
  const facade = canvasTex(N, N, (g) => {
    g.fillStyle = '#eee5d6'; g.fillRect(0, 0, N, N);
    for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '120,90,60' : '255,250,240'},${R() * 0.05})`; g.fillRect(R() * N, R() * N, 20 + R() * 90, 20 + R() * 160); }
    for (let j = 0; j < 4; j++) { g.fillStyle = 'rgba(110,86,64,.32)'; g.fillRect(0, (j + 1) * S - 7, N, 5); g.fillStyle = 'rgba(255,250,238,.6)'; g.fillRect(0, (j + 1) * S - 13, N, 6); }
    for (const c of cells) {
      const x = c.i * S + (S - W) / 2, y = c.j * S + S * 0.20;
      g.fillStyle = '#f8f0e2'; g.fillRect(x - 9, y - 11, W + 18, H + 20); g.fillStyle = 'rgba(80,60,44,.4)'; g.fillRect(x - 12, y + H + 8, W + 24, 6);
      g.fillStyle = c.lit ? '#e7a95c' : '#26343a'; g.fillRect(x, y, W, H);
      if (!c.lit) { g.fillStyle = 'rgba(150,190,196,.28)'; g.beginPath(); g.moveTo(x, y + H * 0.6); g.lineTo(x + W, y + H * 0.2); g.lineTo(x + W, y); g.lineTo(x, y); g.fill(); }
      g.fillStyle = '#efe4d0'; g.fillRect(x + W / 2 - 3, y, 6, H); g.fillRect(x, y + H * 0.38, W, 5);
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, y, W, 7);
      const closed = c.open > 0.72;
      for (const s of [0, 1]) {
        const sw = closed ? W / 2 : W * 0.46, sx = closed ? x + s * W / 2 : (s ? x + W + 6 : x - 6 - sw);
        g.fillStyle = 'rgba(40,28,20,.32)'; g.fillRect(sx + 4, y + 5, sw, H); g.fillStyle = c.c; g.fillRect(sx, y - 2, sw, H + 4);
        g.fillStyle = 'rgba(0,0,0,.26)'; for (let l = 6; l < H - 4; l += 8) g.fillRect(sx + 5, y + l, sw - 10, 3);
        g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(sx, y - 2, 3, H + 4);
      }
      if (c.bal) { g.fillStyle = '#4a4038'; g.fillRect(x - 26, y + H + 4, W + 52, 8); for (let b = 0; b <= 14; b++) g.fillRect(x - 24 + b * (W + 48) / 14, y + H * 0.58, 3, H * 0.44); g.fillRect(x - 26, y + H * 0.56, W + 52, 5); }
      if (c.lit) lit.push([x, y, W, H, closed]);
    }
  });
  const facadeE = canvasTex(N, N, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, N, N); for (const [x, y, w, h, cl] of lit) if (!cl) { const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#ffc070'); gr.addColorStop(1, '#b8622a'); g.fillStyle = gr; g.fillRect(x, y, w, h); g.fillStyle = '#000'; g.fillRect(x + w / 2 - 3, y, 6, h); g.fillRect(x, y + h * 0.38, w, 5); } });
  return { facade, facadeE };
}

function clocks() {
  const NUM = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  // Hour and minute hands are painted at 18:47. The second hand is geometry so it can tick.
  const face = (g, w, glow) => {
    const c = w / 2; g.clearRect(0, 0, w, w); g.save(); g.translate(c, c);
    const gr = g.createRadialGradient(0, 0, c * 0.1, 0, 0, c); gr.addColorStop(0, glow ? '#ffdca0' : '#fbf1d9'); gr.addColorStop(1, glow ? '#c77f38' : '#e2cfa4'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, c * 0.98, 0, TAU); g.fill();
    g.strokeStyle = '#3a2a1c'; g.lineWidth = c * 0.03; g.beginPath(); g.arc(0, 0, c * 0.93, 0, TAU); g.stroke(); g.lineWidth = c * 0.012; g.beginPath(); g.arc(0, 0, c * 0.60, 0, TAU); g.stroke();
    g.fillStyle = '#2b1e14'; g.font = `600 ${c * 0.21}px "Bodoni Moda", Didot, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 12; i++) { g.save(); g.rotate(i * TAU / 12); g.translate(0, -c * 0.75); g.fillText(NUM[i], 0, 0); g.restore(); }
    for (let i = 0; i < 60; i++) { g.save(); g.rotate(i * TAU / 60); g.fillRect(-c * (i % 5 ? 0.005 : 0.012), -c * 0.91, c * (i % 5 ? 0.01 : 0.024), c * 0.05); g.restore(); }
    const hand = (a, L, wd) => { g.save(); g.rotate(a); g.beginPath(); g.moveTo(-wd * 0.5, c * 0.14); g.lineTo(-wd, -L * 0.62); g.lineTo(0, -L); g.lineTo(wd, -L * 0.62); g.lineTo(wd * 0.5, c * 0.14); g.fill(); g.restore(); };
    hand((6 + 47 / 60) / 12 * TAU, c * 0.50, c * 0.042); hand((47 + 3 / 60) / 60 * TAU, c * 0.82, c * 0.026); g.beginPath(); g.arc(0, 0, c * 0.06, 0, TAU); g.fill(); g.restore();
  };
  return { clock: canvasTex(512, 512, (g, w) => face(g, w, false), { srgb: true, repeat: false }), clockLit: canvasTex(512, 512, (g, w) => face(g, w, true), { srgb: true, repeat: false }) };
}

function glassArt() {
  const PAL = ['#1c7f8c', '#2aa7a0', '#e9a23b', '#d8652c', '#24506f', '#f1cf74', '#7e3a2c', '#58b6a8', '#123f55'];
  const lancet = (seed) => canvasTex(256, 768, (g, w, h) => {
    const R = rng(seed); g.fillStyle = '#0b0c0d'; g.fillRect(0, 0, w, h);
    const cx = w / 2; let y = 14;
    while (y < h - 20) { const rh = 44 + R() * 30; if (R() < 0.42) {
      for (let r = 54; r > 6; r -= 16) { g.fillStyle = R.pick(PAL); g.beginPath(); g.arc(cx, y + 54, r, 0, TAU); g.fill(); g.lineWidth = 4; g.strokeStyle = '#0b0c0d'; g.stroke(); }
      for (const s of [-1, 1]) for (let q = 0; q < 2; q++) { g.fillStyle = R.pick(PAL); g.fillRect(cx + s * 88 - 26, y + q * 56 + 2, 52, 50); } y += 114;
    } else { const n = 2 + Math.floor(R() * 4), wv = (w - 28) / n; for (let i = 0; i < n; i++) { g.fillStyle = R.pick(PAL); g.beginPath(); if (R() < 0.5) { g.moveTo(14 + i * wv + 3, y + rh - 3); g.lineTo(14 + (i + 0.5) * wv, y + 3); g.lineTo(14 + (i + 1) * wv - 3, y + rh - 3); g.fill(); g.fillStyle = R.pick(PAL); g.beginPath(); g.moveTo(14 + i * wv + 4, y + 2); g.lineTo(14 + (i + 0.46) * wv, y + 2); g.lineTo(14 + i * wv + 4, y + rh - 8); } else g.rect(14 + i * wv + 3, y + 3, wv - 6, rh - 6); g.fill(); } y += rh; } }
    for (let k = 0; k < 500; k++) { g.fillStyle = `rgba(${R() < 0.6 ? '255,240,200' : '0,0,0'},${R() * 0.13})`; g.fillRect(R() * w, R() * h, 3 + R() * 16, 3 + R() * 16); }
  }, { srgb: true, repeat: false });
  const rose = canvasTex(1024, 1024, (g, w) => {
    const R = rng(77), c = w / 2; g.fillStyle = '#0b0c0d'; g.fillRect(0, 0, w, w); g.translate(c, c);
    const ring = (n, r0, r1, pal, inset = 0.12) => { for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU, d = TAU / n * (0.5 - inset * 0.5); g.fillStyle = R.pick(pal); g.beginPath(); g.arc(0, 0, r1, a - d, a + d); g.arc(0, 0, r0, a + d * 0.9, a - d * 0.9, true); g.fill(); const rm = (r0 + r1) / 2; g.fillStyle = R.pick(pal); g.beginPath(); g.arc(Math.cos(a) * rm, Math.sin(a) * rm, (r1 - r0) * 0.26, 0, TAU); g.fill(); g.lineWidth = 6; g.strokeStyle = '#0b0c0d'; g.stroke(); } };
    ring(32, 440, 500, ['#1c7f8c', '#24506f', '#e9a23b']); ring(16, 320, 430, ['#d8652c', '#e9a23b', '#f1cf74', '#2aa7a0']); ring(16, 190, 306, ['#1c7f8c', '#2aa7a0', '#58b6a8', '#24506f']); ring(8, 80, 176, ['#e9a23b', '#f1cf74', '#d8652c'], 0.16);
    g.fillStyle = '#ffe3a0'; g.beginPath(); g.arc(0, 0, 62, 0, TAU); g.fill();
  }, { srgb: true, repeat: false });
  return { glassA: lancet(3), glassB: lancet(9), glassC: lancet(24), rose };
}

export function signTex(text, { bg = '#2f4a44', fg = '#f2dfb4', font = 'Italiana', w = 1024, h = 160, size = 0.62, sub = '', border = true } = {}) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const R = rng(text.length * 31 + 7); for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(0,0,0,${R() * 0.06})`; g.fillRect(R() * w, R() * h, R() * 120, R() * 8); }
    if (border) { g.strokeStyle = fg; g.globalAlpha = 0.8; g.lineWidth = 3; g.strokeRect(12, 12, w - 24, h - 24); g.globalAlpha = 1; }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; let px = h * size;
    do { g.font = `${font === 'Bodoni Moda' ? '700 ' : ''}${px}px "${font}", Didot, serif`; px *= 0.94; } while (g.measureText(text).width > w * 0.86);
    g.fillText(text, w / 2, h * (sub ? 0.44 : 0.53)); if (sub) { g.font = `600 ${h * 0.16}px "Barlow Condensed", sans-serif`; g.fillText(sub, w / 2, h * 0.80); }
  }, { srgb: true, repeat: false });
}
