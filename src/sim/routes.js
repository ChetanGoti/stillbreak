import { clamp, lerp, sstep } from '../core/util.js';
import { makeWave } from '../core/waveFn.js';

const D2R = Math.PI / 180;
const ramp = (u, k = 0.2) => { // 0..1 with rounded ends and a straight middle
  u = clamp(u); const m = 1 / (1 - k);
  if (u < k) return m * u * u / (2 * k); if (u > 1 - k) return 1 - m * (1 - u) * (1 - u) / (2 * k);
  return m * (u - k / 2);
};

export const PLACES = [
  { s0: -20, s1: 160, name: 'Hanging Gardens', key: 'gardens' },
  { s0: 160, s1: 372, name: 'Glass Avenue', key: 'avenue' },
  { s0: 372, s1: 494, name: 'Drowned Cathedral', key: 'cathedral' },
  { s0: 494, s1: 686, name: 'Floating Express', key: 'express' },
  { s0: 686, s1: 756, name: 'Leviathan', key: 'leviathan' },
  { s0: 756, s1: 888, name: 'Inside the Wave', key: 'wave' },
  { s0: 888, s1: 1100, name: 'Inverted Harbor', key: 'harbor' },
];

/** Shared behaviour: colliders binned along s. */
class Route {
  constructor() { this.bins = new Map(); this.waveT = 0; this._g = { ok: false, y: 0, surf: '', hw: 0, seg: null }; }
  addCollider(s, x, r, h = 3, y = null) { const c = { s, x, r, h, y }; for (let k = Math.floor((s - r) / 8); k <= Math.floor((s + r) / 8); k++) { if (!this.bins.has(k)) this.bins.set(k, []); this.bins.get(k).push(c); } }
  near(s) { return this.bins.get(Math.floor(s / 8)) || EMPTY; }
}
const EMPTY = [];

export const S0 = -40, S1 = 1060, DS = 0.5;

export class StoryRoute extends Route {
  constructor() {
    super();
    this.kind = 'story';
    this.waveBase = 25.5;
    this.wave = makeWave([6.4, 8.8, 7.6, 0.8], [0.055, 0.30, 748, 892], [34, 1, 3.75, 3.15]);
    const wv = this.wave;
    // Open segments have real edges. `wall` segments are bounded by buildings.
    this.segs = [
      { s0: -16, s1: 60, hw: 7, surf: 'wet', y: () => 44 },
      { s0: 60, s1: 78, hw: 5.2, surf: 'tile', y: (s) => 44 + 3.0 * ((s - 60) / 18) ** 2 },
      { s0: 76, s1: 101, hw: 7.5, surf: 'canvas', y: (s) => 32.6 - 1.4 * Math.sin((s - 76) / 25 * Math.PI) },
      { s0: 99, s1: 148, hw: 6.2, surf: 'wet', y: (s) => 36 - 0.085 * (s - 99) + 0.9 * sstep(139, 148, s) },
      { s0: 146, s1: 166, hw: 7.5, surf: 'canvas', y: (s) => 23.0 - 1.2 * Math.sin((s - 146) / 20 * Math.PI) },
      { s0: 164, s1: 227, hw: 5.0, surf: 'stone', y: (s) => 25 * Math.pow(1 - clamp((s - 164) / 62), 1.35) },
      { s0: 227, s1: 372, hw: 8.0, wall: true, surf: 'street', y: () => 0, curb: 5.6 },
      { s0: 372, s1: 494, hw: 10.4, wall: true, surf: 'nave', y: () => 0 },
      { s0: 494, s1: 581, hw: 3.8, surf: 'stone', y: (s) => 28 * ramp((s - 494) / 86) },
      { s0: 580, s1: 636, hw: 2.7, surf: 'rail', y: (s) => 28 + 1.5 * sstep(0, 1, clamp((s - 624) / 12) * 0.5) * 2 * clamp((s - 624) / 12) },
      { s0: 645, s1: 690, hw: 2.7, surf: 'rail', y: () => 28 },
      { s0: 690, s1: 751, hw: 3.6, surf: 'stone', y: (s) => 28 + 4.2 * sstep(690, 742, s) + 0.6 * ((clamp((s - 742) / 9)) ** 2) },
      { s0: 744, s1: 896, hw: 7.6, surf: 'water', wave: true, y: (s, x) => this.waveBase + wv.height(s, x, this.waveT) },
      { s0: 880, s1: 930, hw: 5.2, surf: 'deck', y: (s) => 24.4 + 3.1 * sstep(880, 894, s) },
      { s0: 930, s1: 948, hw: 5.2, surf: 'deck', y: (s) => 27.5 + 4.6 * ((s - 930) / 18) ** 2 },
    ];
    this.lips = [
      { s: 78, v: 0, vy: 0 }, { s: 148, v: 0, vy: 0 }, { s: 636, v: 10.5, vy: 4.0 }, { s: 751, v: 7, vy: 1.5 }, { s: 948, v: 15, vy: 9.4, final: true },
    ];
    this.checkpoints = [4, 50, 106, 172, 232, 300, 378, 440, 500, 560, 590, 650, 700, 734, 900];
    // Integrate the centre line.
    const n = Math.round((S1 - S0) / DS) + 1; this.n = n;
    this.px = new Float64Array(n); this.pz = new Float64Array(n); this.th = new Float64Array(n);
    const head = (s) => D2R * (26 * sstep(500, 584, s) + 24 * sstep(676, 752, s));
    let x = 0, z = -S0; for (let i = 0; i < n; i++) { const s = S0 + i * DS, h = head(s + DS / 2); this.px[i] = x; this.pz[i] = z; this.th[i] = head(s); x += Math.sin(h) * DS; z -= Math.cos(h) * DS; }
    this.start = { s: 2, x: 0 };
  }
  frame(s, o = {}) {
    const u = clamp((s - S0) / DS, 0, this.n - 1.001), i = Math.floor(u), f = u - i;
    o.px = lerp(this.px[i], this.px[i + 1], f); o.pz = lerp(this.pz[i], this.pz[i + 1], f); o.th = lerp(this.th[i], this.th[i + 1], f);
    const over = s > S1 ? s - S1 : s < S0 ? s - S0 : 0; o.fx = Math.sin(o.th); o.fz = -Math.cos(o.th); o.px += o.fx * over; o.pz += o.fz * over; return o;
  }
  /** World position for (s, lateral x, y). */
  at(s, x, y, out) { const f = this.frame(s, _f); out.x = f.px - f.fz * x; out.y = y; out.z = f.pz + f.fx * x; return out; }
  project(px, pz, hint, o) {
    let s = hint;
    for (let k = 0; k < 4; k++) { const f = this.frame(s, _f), d = (px - f.px) * f.fx + (pz - f.pz) * f.fz; s += d; if (Math.abs(d) < 1e-4) break; }
    const f = this.frame(s, _f); o.s = s; o.x = (px - f.px) * -f.fz + (pz - f.pz) * f.fx; o.th = f.th; return o;
  }
  /** Highest rideable surface at or below yRef. */
  ground(s, x, yRef, g = this._g) {
    g.ok = false; g.y = -1e9; g.surf = ''; g.seg = null;
    for (const e of this.segs) {
      if (s < e.s0 || s > e.s1) continue;
      if (!e.wall && Math.abs(x) > e.hw) { if (!(e.wave && x < 0 && x > -8.4)) continue; }
      if (e.wall && Math.abs(x) > e.hw + 0.6) continue;
      let y = e.y(s, x); if (e.curb && Math.abs(x) > e.curb) y += 0.13 * clamp((Math.abs(x) - e.curb) / 0.25);
      if (y <= yRef + (e.wave ? 3.5 : 0.9) && y > g.y) { g.ok = true; g.y = y; g.surf = e.surf; g.hw = e.hw; g.seg = e; }
    }
    return g;
  }
  deckY(s) { let y = 1e9; let best = null; for (const e of this.segs) if (s >= e.s0 && s <= e.s1 && e.surf !== 'canvas') { const v = e.y(s, 0); if (best === null || v > y) { y = v; best = e; } } return best ? y : null; }
  checkpoint(s) { let c = this.checkpoints[0]; for (const k of this.checkpoints) if (k <= s - 1) c = k; return { s: c, x: 0 }; }
  inWave(s) { return s > 752 && s < 888; }
  place(s) { for (const p of PLACES) if (s < p.s1) return p; return PLACES[PLACES.length - 1]; }
}
const _f = {};

export const PERIOD = 2048;
/** Endless straight breaker. Everything repeats every PERIOD metres, so the origin can be rebased invisibly. */
export class RiptideRoute extends Route {
  constructor() {
    super();
    this.kind = 'riptide'; this.waveBase = 0; this.th = 14 * D2R;
    this.wave = makeWave([7.4, 10.8, 8.6, 0.6], [0.07, 0.42, -9e5, 9e5], [9, 0, 3.95, 2.75]);
    this.start = { s: -58, x: 0 }; this.fx = Math.sin(this.th); this.fz = -Math.cos(this.th); this.lips = [{ s: -14, v: 9, vy: 3.4 }];
    this.entry = true; // the approach pier exists until the rider is well past it
    const wv = this.wave;
    this.waterSeg = { hw: 8.6, surf: 'water', wave: true, y: (s, x) => wv.height(s, x, this.waveT) };
    this.pier = { s0: -120, s1: -14, hw: 3.6, surf: 'stone', y: (s) => 6.0 + 1.2 * clamp((s + 26) / 12) ** 2 };
  }
  frame(s, o = {}) { o.px = this.fx * s; o.pz = this.fz * s; o.th = this.th; o.fx = this.fx; o.fz = this.fz; return o; }
  at(s, x, y, out) { out.x = this.fx * s - this.fz * x; out.y = y; out.z = this.fz * s + this.fx * x; return out; }
  project(px, pz, hint, o) { o.s = px * this.fx + pz * this.fz; o.x = px * -this.fz + pz * this.fx; o.th = this.th; return o; }
  ground(s, x, yRef, g = this._g) {
    g.ok = false; g.y = -1e9; g.surf = ''; g.seg = null;
    if (this.entry && s >= this.pier.s0 && s <= this.pier.s1 && Math.abs(x) <= this.pier.hw) { const y = this.pier.y(s); if (y <= yRef + 0.9) { g.ok = true; g.y = y; g.surf = 'stone'; g.hw = 3.6; g.seg = this.pier; return g; } }
    if (x <= 8.6 && x > -10.2) { g.ok = true; g.y = this.waterSeg.y(s, x); g.surf = 'water'; g.hw = 8.6; g.seg = this.waterSeg; if (g.y > yRef + 3.5) { g.ok = false; } }
    return g;
  }
  deckY(s) { return this.wave.height(s, 0, this.waveT); }
  checkpoint(s) { return { s: this.entry && s < -14 ? -58 : s + 6, x: 0 }; }
  inWave(s) { return !(this.entry && s < -14); }
  place() { return { name: 'Riptide', key: 'riptide' }; }
}
