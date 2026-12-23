import { rng } from '../core/util.js';

export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Noise colours, impulse responses and plucked strings are computed once per context. */
export class Bank {
  constructor(ctx) {
    this.ctx = ctx; const sr = ctx.sampleRate, R = rng(77); this.sr = sr;
    const mk = (sec, ch, fn) => { const b = ctx.createBuffer(ch, Math.floor(sec * sr), sr); for (let c = 0; c < ch; c++) fn(b.getChannelData(c), c); return b; };
    const loopFade = (d, n = 4096) => { for (let i = 0; i < n; i++) { const k = i / n, j = d.length - n + i; d[j] = d[j] * Math.sqrt(1 - k) + d[i] * Math.sqrt(k); } };
    this.white = mk(5, 2, (d) => { for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1; });
    this.pink = mk(7, 2, (d) => { let a = 0, b = 0, c = 0; for (let i = 0; i < d.length; i++) { const w = R() * 2 - 1; a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; d[i] = (a + b + c + w * 0.1848) * 0.18; } loopFade(d); });
    this.brown = mk(9, 2, (d) => { let y = 0; for (let i = 0; i < d.length; i++) { y = y * 0.9965 + (R() * 2 - 1) * 0.06; d[i] = y; } loopFade(d, 9000); });
    // spray: sparse grains on a hiss bed, different in each ear
    this.grain = mk(6, 2, (d) => { let e = 0; for (let i = 0; i < d.length; i++) { if (R() < 0.0035) e = 0.35 + R() * 0.65; e *= 0.9965; d[i] = (R() * 2 - 1) * (0.16 + e) * 0.6; } loopFade(d); });
    // one second of freewheel at 24 clicks: playbackRate follows the hub
    this.free = mk(1, 1, (d) => { const n = 24; for (let k = 0; k < n; k++) { const a = Math.floor(k * d.length / n), g = k % 2 ? 0.7 : 1; for (let i = 0; i < 900 && a + i < d.length; i++) d[a + i] += g * Math.exp(-i / 70) * (Math.sin(i * 0.62) * 0.6 + (R() * 2 - 1) * 0.5); } });
    const ir = (sec, lp0, lp1, pre, early) => mk(sec + pre, 2, (d, c) => { let y = 0; const p = Math.floor(pre * sr); for (let i = p; i < d.length; i++) { const t = (i - p) / (d.length - p), env = Math.pow(1 - t, 1.6) * Math.exp(-5.2 * t), k = lp0 + (lp1 - lp0) * t; y += ((R() * 2 - 1) - y) * k; d[i] = y * env * Math.min(1, (i - p) / 500); } for (let e = 0; e < early; e++) { const i = p + Math.floor((0.007 + R() * 0.085) * sr); if (i < d.length) d[i] += (R() < 0.5 ? -1 : 1) * 0.42 * (1 - e / early); } });
    this.hall = ir(3.0, 0.55, 0.12, 0.018, 9); this.nave = ir(6.5, 0.42, 0.05, 0.045, 16); this.small = ir(0.7, 0.7, 0.3, 0.004, 12);
    this.pl = new Map();
  }
  /** Karplus-Strong string. */
  pluck(m, bright = 0.5) {
    const key = m + '/' + bright; let b = this.pl.get(key); if (b) return b; const sr = this.sr, f = mtof(m), N = sr / f, n = Math.floor(N), fr = N - n, len = Math.floor(sr * (m > 80 ? 1.8 : 2.8)), R = rng(m * 31 + 5); b = this.ctx.createBuffer(1, len, sr); const d = b.getChannelData(0), line = new Float32Array(n + 2);
    let y = 0; for (let i = 0; i <= n + 1; i++) { y += ((R() * 2 - 1) - y) * (0.18 + bright * 0.6); line[i] = y; } const pos = Math.max(1, Math.floor(n * 0.21)); const exc = line.slice(); for (let i = 0; i <= n + 1; i++) line[i] = exc[i] - 0.75 * exc[(i + n - pos) % n];
    const damp = Math.pow(0.001, 1 / (f * (m > 80 ? 1.7 : 3.4))); let i0 = 0, prev = 0; const L = n + 1; for (let i = 0; i < len; i++) { const a = line[i0], c = line[(i0 + 1) % L], v = a * (1 - fr) + c * fr; const o = (v * 0.62 + prev * 0.38) * damp; prev = v; d[i] = v; line[i0] = o; i0 = (i0 + 1) % L; }
    let pk = 0; for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs(d[i])); for (let i = 0; i < len; i++) d[i] *= 0.85 / pk * Math.min(1, (len - i) / 3000); this.pl.set(key, b); return b;
  }
}

/**
 * A reverb made of eight delay lines that feed each other. Convolution works in bursts, and in live play one burst can make the audio thread
 * miss its deadline until the sound dies. This costs the same small amount in every block.
 * The feedback matrix keeps energy and every line loses some, so it cannot run away.
 */
export class Room {
  constructor(V, out, { t60, pre, lines, tone, level }) {
    const c = V.c, dl = (s) => { const n = c.createDelay(Math.max(0.2, s)); n.delayTime.value = s; return n; }; this.in = V.g(1, null); this.out = V.g(level, out); const start = dl(pre); this.in.connect(start);
    let x = start; for (const [s, k] of [[0.0053, 0.62], [0.0091, 0.6], [0.0137, 0.55]]) { const v = V.g(1, null), d = dl(s), y = V.g(1, null); x.connect(v); v.connect(d); d.connect(y); d.connect(V.g(k, v)); v.connect(V.g(-k, y)); x = y; } // smear each hit before it starts to circulate
    const L = V.pan(-0.85, this.out), R = V.pan(0.85, this.out), sum = V.g(-2 / lines.length, null);
    lines.forEach((s, i) => { const d = dl(s), f = c.createBiquadFilter(), g = V.g(Math.pow(10, -3 * s / t60), null), into = V.g(1, d); f.type = 'lowpass'; f.frequency.value = tone; f.Q.value = -3.0103; d.connect(f); f.connect(g); g.connect(into); g.connect(sum); sum.connect(into); x.connect(V.g(i % 4 < 2 ? 0.5 : -0.5, into)); g.connect(i % 2 ? R : L); });
  }
}

/** Voices. Every method takes an absolute start time. */
export class Voices {
  constructor(ctx, bank) { this.c = ctx; this.b = bank; this.grp = null; this.open = 0; }
  /**
   * Live play. A finished sound stays wired in, and is still computed, until the browser collects garbage, which can take many seconds:
   * thousands of dead nodes then slow the audio thread until it fails. So everything one call makes is unplugged when its last source ends.
   */
  goLive() { this.live = true; const base = ['constructor', 'g', 'f', 'pan', 'src', 'osc', 'env', 'goLive', 'voice', 'own', 'ends']; for (const k of Object.getOwnPropertyNames(Voices.prototype)) if (!base.includes(k)) { const f = this[k]; this[k] = (...a) => this.voice(() => f.apply(this, a)); } }
  voice(fn) { if (!this.live || this.grp) return fn(); this.grp = { nodes: [], left: 0 }; try { return fn(); } finally { this.grp = null; } }
  own(n) { if (this.grp) { this.grp.nodes.push(n); this.open++; } return n; }
  ends(n) { const q = this.grp; if (!q) return n; q.left++; this.open++; n.onended = () => { n.disconnect(); this.open--; if (--q.left === 0) { for (const x of q.nodes) x.disconnect(); this.open -= q.nodes.length; } }; return n; }
  g(v, out) { const n = this.own(this.c.createGain()); n.gain.value = v; if (out) n.connect(out); return n; }
  f(type, fr, q, out) { const n = this.own(this.c.createBiquadFilter()); n.type = type; n.frequency.value = fr; n.Q.value = q; if (this.live) for (const k of [n.frequency, n.Q, n.gain, n.detune]) k.automationRate = 'k-rate'; if (out) n.connect(out); return n; } // live, sweeps move once per block: recomputing a filter for every sample is most of its cost
  pan(p, out) { const n = this.own(this.c.createStereoPanner()); n.pan.value = p; n.connect(out); return n; }
  src(buf, t, dur, out, rate = 1, off = 0) { const n = this.ends(this.c.createBufferSource()); n.buffer = buf; n.playbackRate.value = rate; n.connect(out); n.start(t, off); if (dur) n.stop(t + dur); return n; }
  osc(type, fr, t, dur, out, det = 0) { const n = this.ends(this.c.createOscillator()); n.type = type; n.frequency.setValueAtTime(fr, t); n.detune.value = det; if (this.live) n.detune.automationRate = 'k-rate'; n.connect(out); n.start(t); n.stop(t + dur); return n; }
  env(p, t, a, pk, d, end = 0.0001) { p.setValueAtTime(0.0001, t); p.linearRampToValueAtTime(pk, t + a); p.exponentialRampToValueAtTime(Math.max(end, 0.0001), t + a + d); }

  kick(t, v, out, o = {}) { const g = this.g(0, out); this.env(g.gain, t, 0.002, v, o.d || 0.32); const s = this.osc('sine', o.f0 || 150, t, 0.6, g); s.frequency.exponentialRampToValueAtTime(o.f1 || 46, t + (o.sw || 0.09)); const c = this.g(0, out); this.env(c.gain, t, 0.001, v * (o.click ?? 0.35), 0.02); this.src(this.b.white, t, 0.04, this.f('bandpass', 2600, 0.8, c), 1, 0.3); }
  tom(t, m, v, out, p = 0) { const q = this.pan(p, out), g = this.g(0, q), f = mtof(m); this.env(g.gain, t, 0.003, v, 0.55); const s = this.osc('sine', f * 1.7, t, 0.8, g); s.frequency.exponentialRampToValueAtTime(f, t + 0.07); const n = this.g(0, q); this.env(n.gain, t, 0.002, v * 0.35, 0.09); this.src(this.b.pink, t, 0.14, this.f('lowpass', 900, 0.5, n), 1, (m * 0.37) % 4); }
  clap(t, v, out, r = 0) { const f = this.f('bandpass', 1750, 0.9, out); for (const [d, k] of [[0, 0.6], [0.011, 0.75], [0.023, 1]]) { const g = this.g(0, f); this.env(g.gain, t + d, 0.001, v * k, d > 0.02 ? 0.15 : 0.012); this.src(this.b.white, t + d, 0.2, g, 1, 0.4 + r); } }
  snare(t, v, out) { this.clap(t, v * 0.7, out, 0.7); const g = this.g(0, out); this.env(g.gain, t, 0.001, v * 0.5, 0.12); const s = this.osc('triangle', 260, t, 0.2, g); s.frequency.exponentialRampToValueAtTime(170, t + 0.05); }
  hat(t, v, out, open, p = 0) { const q = this.pan(p, out), g = this.g(0, q); this.env(g.gain, t, 0.001, v, open ? 0.22 : 0.035); this.src(this.b.white, t, open ? 0.3 : 0.07, this.f('highpass', open ? 7600 : 8800, 0.7, g), 1, (t * 7.3) % 4); }
  shaker(t, v, out, p) { const q = this.pan(p, out), g = this.g(0, q); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.022); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075); this.src(this.b.white, t, 0.09, this.f('bandpass', 6200, 1.1, g), 1, (t * 3.1) % 4); }
  crash(t, v, out, d = 2.2) { const g = this.g(0, out); this.env(g.gain, t, 0.002, v, d); this.src(this.b.white, t, d + 0.1, this.f('highpass', 4200, 0.4, g), 1, 0.9); const g2 = this.g(0, out); this.env(g2.gain, t, 0.002, v * 0.5, d * 0.5); this.src(this.b.white, t, d, this.f('bandpass', 2800, 0.6, g2), 0.7, 1.3); }
  harp(t, m, v, out, p = 0, bright = 0.5) { const q = this.pan(p, out), g = this.g(v, q); this.src(this.b.pluck(m, bright), t, 0, g); }
  bass(t, m, dur, v, out, cut = 420, drive = 1) { const g = this.g(0, out), f = this.f('lowpass', cut, 3.2, g), fr = mtof(m); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.008); g.gain.setValueAtTime(v, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.04); f.frequency.setValueAtTime(cut * 2.6, t); f.frequency.exponentialRampToValueAtTime(cut, t + 0.13); const m1 = this.g(0.42 * drive, f); this.osc('sawtooth', fr, t, dur + 0.06, m1, -5); this.osc('sawtooth', fr, t, dur + 0.06, m1, 6); this.osc('sine', fr, t, dur + 0.06, this.g(0.75, g)); }
  strings(t, notes, dur, v, out, o = {}) { const g = this.g(0, out), f = this.f('lowpass', o.cut || 1500, 0.6, g), a = o.a ?? 0.45, r = o.r ?? 0.7; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + Math.max(a, dur)); g.gain.linearRampToValueAtTime(0.0001, t + Math.max(a, dur) + r); if (o.open) { f.frequency.setValueAtTime((o.cut || 1500) * 0.45, t); f.frequency.linearRampToValueAtTime(o.cut || 1500, t + dur); }
    const L = Math.max(a, dur) + r + 0.05, vg = this.g(5, null); this.osc('sine', 5.1, t, L, vg); notes.forEach((m, i) => { const q = this.pan(((i / Math.max(1, notes.length - 1)) - 0.5) * 1.1, f), k = this.g(0.17, q); for (const d of [-9, 1, 8]) { const s = this.osc('sawtooth', mtof(m), t, L, k, d + (i % 2 ? 2 : -2)); vg.connect(s.detune); } }); }
  spic(t, m, v, out, p = 0) { const q = this.pan(p, out), g = this.g(0, q), f = this.f('lowpass', 2300, 0.8, g); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17); for (const d of [-8, 7]) this.osc('sawtooth', mtof(m), t, 0.2, f, d); }
  brass(t, notes, dur, v, out, o = {}) { const g = this.g(0, out), f = this.f('lowpass', 300, 1.1, g), a = o.a ?? 0.14; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v * 0.86, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.45); f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(o.cut || 1350, t + a * 2.2); f.frequency.linearRampToValueAtTime((o.cut || 1350) * 0.6, t + dur + 0.3); notes.forEach((m, i) => { const q = this.pan((i % 2 ? 0.35 : -0.35), f), k = this.g(0.22, q); for (const d of [-5, 4]) { const s = this.osc('sawtooth', mtof(m), t, dur + 0.5, k); s.detune.setValueAtTime(d - 45, t); s.detune.linearRampToValueAtTime(d, t + 0.09); } }); }
  pad(t, notes, dur, v, out, o = {}) { const g = this.g(0, out), a = o.a ?? 0.9; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + Math.max(a, dur)); g.gain.linearRampToValueAtTime(0.0001, t + Math.max(a, dur) + 1.4); notes.forEach((m, i) => { const q = this.pan(i % 2 ? 0.6 : -0.6, g), L = Math.max(a, dur) + 1.45; this.osc('sine', mtof(m), t, L, this.g(0.20, q), 4); this.osc('triangle', mtof(m), t, L, this.g(0.10, q), -6); this.osc('sine', mtof(m + 12), t, L, this.g(0.045, q), 7); }); }
  stab(t, notes, v, out, cut = 2600, d = 0.24) { const g = this.g(0, out), f = this.f('lowpass', cut, 1.6, g); this.env(g.gain, t, 0.004, v, d); f.frequency.setValueAtTime(cut * 1.8, t); f.frequency.exponentialRampToValueAtTime(Math.max(200, cut * 0.35), t + d); notes.forEach((m, i) => { const q = this.pan(((i / Math.max(1, notes.length - 1)) - 0.5) * 1.3, f), k = this.g(0.2, q); for (const x of [-12, 0, 11]) this.osc('sawtooth', mtof(m), t, d + 0.1, k, x); }); }
  lead(t, m, dur, v, out, p = 0) { const q = this.pan(p, out), g = this.g(0, q), f = this.f('lowpass', 3400, 1.2, g); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(v * 0.45, t + 0.16); g.gain.setValueAtTime(v * 0.45, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.12); const k = this.g(0.26, f); for (const d of [-10, 0, 9]) this.osc('sawtooth', mtof(m), t, dur + 0.15, k, d); this.osc('square', mtof(m - 12), t, dur + 0.15, this.g(0.1, f)); }
  bell(t, m, v, out, d = 6) { const f = mtof(m); for (const [r, a, k] of [[0.5, 0.55, 1], [1, 0.9, 0.8], [1.19, 0.45, 0.55], [1.5, 0.28, 0.5], [2, 0.5, 0.38], [2.51, 0.24, 0.26], [2.66, 0.18, 0.22], [3.01, 0.2, 0.18], [4.17, 0.12, 0.1], [5.43, 0.08, 0.06]]) { const g = this.g(0, out); this.env(g.gain, t, 0.003, v * a * 0.4, d * k + 0.1); this.osc('sine', f * r * (1 + (r % 1) * 0.0007), t, d * k + 0.15, g); } }
  whale(t, v, out, o = {}) { const base = o.f || 92, D = o.d || 3.6, g = this.g(0, out), f1 = this.f('bandpass', base * 4, 2.2, g), f2 = this.f('lowpass', 900, 0.6, g); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + D * 0.18); g.gain.linearRampToValueAtTime(v * 0.75, t + D * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + D); for (const [ty, m, a, out2] of [['sine', 1, 0.8, f2], ['triangle', 2, 0.35, f1], ['sawtooth', 1, 0.10, f1], ['sine', 3.02, 0.14, f1]]) { const s = this.osc(ty, base * m, t, D + 0.05, this.g(a, out2)); const q = s.frequency; q.setValueAtTime(base * m * 0.82, t); q.linearRampToValueAtTime(base * m * (o.up || 1.42), t + D * 0.38); q.linearRampToValueAtTime(base * m * 1.12, t + D * 0.62); q.linearRampToValueAtTime(base * m * (o.end || 0.66), t + D); } }
  noise(t, dur, v, out, o = {}) { const g = this.g(0, o.pan ? this.pan(o.pan, out) : out), f = this.f(o.type || 'bandpass', o.f0 || 1000, o.q ?? 0.8, g); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + (o.a ?? 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); if (o.f1) { f.frequency.setValueAtTime(o.f0, t); f.frequency.exponentialRampToValueAtTime(o.f1, t + dur * (o.fk || 1)); } this.src(this.b[o.buf || 'white'], t, dur + 0.02, f, o.rate || 1, o.off ?? (t * 1.7) % 3); }
  drop(t, v, out, p, f = 1800) { const q = this.pan(p, out), g = this.g(0, q); this.env(g.gain, t, 0.002, v, 0.05); const s = this.osc('sine', f, t, 0.08, g); s.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.05); }
}
