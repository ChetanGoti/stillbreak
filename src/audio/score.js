import { clamp } from '../core/util.js';

// The Stillbreak motif: a fourth that climbs, hangs, and is not allowed to land until the end.
const MOTIF = [[0, 69], [6, 74], [8, 76], [12, 77], [16, 76], [22, 72], [24, 74], [32, 69], [38, 72], [40, 77], [44, 79], [48, 76], [54, 74], [56, 72], [60, 67], [64, 70], [70, 74], [72, 77], [76, 81], [80, 79], [86, 77], [88, 74], [96, 69], [102, 74], [104, 76], [108, 77], [112, 81], [118, 79], [120, 76], [124, 73]];
const CH = [ // bass, chord
  [38, [62, 65, 69, 76]], [34, [62, 65, 69, 72]], [33, [60, 65, 69, 72]], [36, [60, 64, 67, 74]],
  [31, [58, 62, 65, 69]], [34, [58, 62, 65, 74]], [33, [62, 65, 69, 74]], [33, [61, 64, 69, 76]]];
const FIN = [[34, [62, 65, 69, 74]], [36, [64, 67, 72, 76]], [38, [62, 65, 69, 76]], [38, [62, 66, 69, 76]]];
const HARP = [0, 2, 1, 3, 4, 2, 5, 3, 6, 4, 5, 3, 4, 2, 3, 1];
//               pad  harp str  brass bass drum perc spic motif
const ARR = {
  gardens:   { pad: 0.9, harp: 0.9, str: 0.45, brass: 0.0, bass: 0.35, drum: 0.0, perc: 0.35, spic: 0.0, motif: 0.8 },
  avenue:    { pad: 0.5, harp: 0.7, str: 0.55, brass: 0.35, bass: 1.0, drum: 1.0, perc: 0.8, spic: 0.45, motif: 0.8 },
  cathedral: { pad: 1.0, harp: 0.9, str: 0.95, brass: 0.25, bass: 0.55, drum: 0.18, perc: 0.35, spic: 0.0, motif: 1.0 },
  express:   { pad: 0.4, harp: 0.6, str: 0.65, brass: 0.6, bass: 1.0, drum: 1.0, perc: 1.0, spic: 0.9, motif: 0.7 },
  leviathan: { pad: 1.0, harp: 0.35, str: 0.22, brass: 0.0, bass: 0.0, drum: 0.0, perc: 0.0, spic: 0.0, motif: 0.35, heart: 1 },
  wave:      { pad: 0.8, harp: 1.0, str: 0.85, brass: 0.75, bass: 1.0, drum: 0.75, perc: 0.9, spic: 0.6, motif: 1.0 },
  harbor:    { pad: 0.7, harp: 0.8, str: 1.0, brass: 1.0, bass: 1.0, drum: 1.0, perc: 1.0, spic: 0.9, motif: 1.0 },
  finale:    { pad: 1.1, harp: 1.0, str: 0.9, brass: 0.7, bass: 0.5, drum: 0.0, perc: 0.0, spic: 0.0, motif: 1.0 },
};

/** Story score, 112 BPM. 28 bars are exactly 60 seconds. */
export class StoryScore {
  constructor(v, out) { this.v = v; this.o = out; this.bpm = 112; this.s16 = 60 / 112 / 4; this.lv = { ...ARR.gardens, heart: 0 }; this.finBar = -1; this.first = true; }
  step(n, t, st) {
    const V = this.v, O = this.o, bar = Math.floor(n / 16), q = n % 16, S16 = this.s16, down = st.mode !== 'ride';
    const key = st.final ? 'finale' : st.place, A = ARR[key] || ARR.gardens, L = this.lv; const fast = 0.22; for (const k of ['pad', 'harp', 'str', 'brass', 'bass', 'drum', 'perc', 'spic', 'motif', 'heart']) { let w = A[k] || 0; if (down && (k === 'drum' || k === 'bass' || k === 'perc' || k === 'spic')) w = 0; L[k] += (w - L[k]) * (down ? 0.6 : fast); }
    if (st.final && this.finBar < 0 && q % 4 === 0) this.finN = n, this.finBar = bar; if (!st.final) this.finBar = -1; const fin = this.finBar >= 0, fb = fin ? Math.floor((n - this.finN) / 16) : 0, fq = fin ? (n - this.finN) % 16 : 0;
    const C = fin ? FIN[Math.min(3, fb)] : CH[bar % 8], q0 = fin ? fq === 0 : q === 0, I = clamp((st.speed - 5) / 11), barT = 16 * S16; const tones = [...C[1], ...C[1].map((m) => m + 12)].sort((a, b) => a - b);
    if (q0) { if (L.pad > 0.05) V.pad(t, C[1], barT * (fb >= 3 ? 2 : 0.95), 0.20 * L.pad, O.pad); if (L.str > 0.08) V.strings(t, [C[0] + 12, ...C[1]], barT * 0.92, 0.30 * L.str, O.str, { cut: 900 + 1300 * L.str * (0.5 + 0.5 * I), a: 0.35 }); if (L.brass > 0.12 && (bar % 2 === 0 || fin)) V.brass(t, [C[0] + 12, C[0] + 19, C[1][0]], barT * 0.7, 0.30 * L.brass, O.brass, { cut: 1000 + 700 * L.brass }); }
    if (fin && fq === 0 && fb === 0) { V.crash(t, 0.16, O.perc, 3.5); V.kick(t, 0.9, O.kick, { f0: 110, f1: 34, d: 1.2, sw: 0.2 }); }
    // harp figure
    if (L.harp > 0.05 && (q % 2 === 0 || L.harp > 0.65) && (!fin || fq % 2 === 0)) { const m = tones[HARP[q] % tones.length]; V.harp(t, m + (key === 'wave' && q % 8 > 4 ? 12 : 0), (0.13 + 0.07 * (q % 4 === 0)) * L.harp, O.harp, ((q % 5) - 2) * 0.22, 0.5); }
    // motif
    if (L.motif > 0.1) { const k = n % 128, h = fin ? null : MOTIF.find((e) => e[0] === k); if (h) { V.harp(t, h[1], 0.34 * L.motif, O.harp, 0.12, 0.7); V.harp(t + 0.012, h[1] + 12, 0.13 * L.motif, O.harp, -0.25, 0.7); if (L.drum > 0.4 || key === 'cathedral') V.lead(t, h[1] - 12, S16 * 2.5, 0.055 * L.motif, O.str, 0.1); } if (fin) { const FM = { 0: 69, 6: 74, 8: 76, 12: 77, 16: 79, 24: 76, 32: 81, 40: 77, 48: 76, 56: 74, 64: 78, 72: 81, 80: 86 }; const h2 = FM[n - this.finN]; if (h2) { V.harp(t, h2, 0.36, O.harp, 0, 0.75); V.harp(t + 0.015, h2 + 12, 0.16, O.harp, 0.3, 0.75); } } }
    if (L.bass > 0.06) { const pat = L.bass > 0.75 ? [1, 0, 0.55, 0.7, 0, 0.8, 0.5, 0, 1, 0, 0.6, 0.7, 0, 0.8, 0.6, 0.75] : [1, 0, 0, 0, 0, 0, 0.6, 0, 0.8, 0, 0, 0, 0, 0, 0.5, 0]; const a = pat[q]; if (a && !fin) V.bass(t, C[0] + (q === 14 || q === 5 ? 12 : 0), S16 * (L.bass > 0.75 ? 0.9 : 2.2), 0.30 * a * L.bass, O.bass, 210 + 420 * I * L.bass, 0.9); if (fq === 0 && fin) V.bass(t, C[0], barT * 0.95, 0.26, O.bass, 260, 0.6); }
    const half = key === 'wave'; if (L.drum > 0.1 && !fin) { const D = L.drum; if ((half ? [0, 6, 10] : [0, 6, 8, 14]).includes(q) && !(q === 14 && bar % 2)) { V.kick(t, 0.78 * D * (q === 0 ? 1 : 0.82), O.kick); O.duck(t, 0.42 * D); } if ((half ? [8] : [4, 12]).includes(q)) V.snare(t, 0.30 * D, O.perc); if (q % 2 === 0) V.hat(t, 0.055 * D * (q % 4 === 2 ? 1.5 : 0.8), O.perc, q === 14 && bar % 2 === 1, 0.2); }
    if (L.perc > 0.1 && !fin) { const P = L.perc; V.shaker(t, 0.045 * P * [1, 0.35, 0.65, 0.4][q % 4] * (0.6 + 0.4 * I), O.perc, q % 2 ? 0.4 : -0.4); const tm = { 0: 38, 3: 45, 6: 41, 10: 45, 11: 43, 14: 41 }[q]; if (tm && (bar % 2 || q < 8)) V.tom(t, tm, 0.26 * P, O.perc, q % 4 ? 0.35 : -0.3); if (bar % 4 === 3 && q >= 12 && P > 0.6) V.tom(t, 50 - (q - 12) * 3, 0.30 * P, O.perc, (q - 13.5) * 0.25); if (bar % 8 === 0 && q === 0 && L.drum > 0.5) V.crash(t, 0.11, O.perc); }
    if (L.spic > 0.1 && !fin) V.spic(t, tones[[0, 2, 1, 2, 3, 2, 1, 2][q % 8]] - 0, 0.10 * L.spic * (q % 4 === 0 ? 1.3 : 0.85), O.str, q % 2 ? 0.3 : -0.3);
    if (L.heart > 0.15) { if (q === 0 || q === 3) V.kick(t, (q ? 0.34 : 0.52) * L.heart, O.kick, { f0: 68, f1: 38, d: 0.42, sw: 0.12, click: 0.02 }); if (q === 8 && bar % 2 === 0) V.harp(t, C[1][3] + 12, 0.10, O.harp, 0.5, 0.3); }
  }
}

const RC = [[30, [66, 69, 73, 78]], [26, [66, 69, 74, 78]], [33, [64, 69, 73, 76]], [28, [64, 68, 71, 76]]]; // F#m D A E
const RM = [[0, 73], [3, 78], [6, 80], [10, 81], [16, 80], [19, 76], [22, 78], [32, 73], [35, 76], [38, 81], [42, 83], [48, 80], [51, 78], [54, 76], [58, 71]];
/** Riptide score, 144 BPM. 36 bars are exactly 60 seconds. */
export class RiptideScore {
  constructor(v, out) { this.v = v; this.o = out; this.bpm = 144; this.s16 = 60 / 144 / 4; this.lv = { e: 0.35 }; this.wasDown = false; this.full = -99; this.on = false; }
  step(n, t, st) {
    const V = this.v, O = this.o, bar = Math.floor(n / 16), q = n % 16, S16 = this.s16; const down = st.mode !== 'ride', surf = st.kind === 'riptide' && st.surf === 'water', glide = st.kind === 'story' && st.place !== 'wave';
    if (this.wasDown && !down) { this.full = n; V.crash(t, 0.20, O.perc, 2.8); V.kick(t, 0.9, O.kick, { f0: 120, f1: 38, d: 0.8 }); } this.wasDown = down; if (surf && !this.on) { this.on = true; this.full = n; V.crash(t, 0.20, O.perc, 2.8); V.kick(t, 0.95, O.kick, { f0: 120, f1: 38, d: 0.9 }); }
    const E = down ? 0 : surf ? 1 : glide ? 0.62 : this.on ? 0.8 : 0.4; this.lv.e += (E - this.lv.e) * (down ? 0.8 : 0.45); const e = this.lv.e, C = RC[Math.floor(bar / 1) % 4], barT = 16 * S16, tones = [...C[1], ...C[1].map((m) => m + 12)], drums = !down && (this.on || bar >= 2);
    if (q === 0) { V.pad(t, C[1], barT * 0.95, 0.15 + (down ? 0.08 : 0), O.pad, { a: 0.3 }); if (e > 0.5) V.strings(t, [C[0] + 24, ...C[1]], barT * 0.9, 0.20 * e, O.str, { cut: 1400 + 1600 * e, a: 0.12, r: 0.25 }); if (bar % 8 === 0 && drums) V.crash(t, 0.13, O.perc); }
    if (down) { if (q === 0 || q === 8) V.kick(t, 0.32, O.kick, { f0: 70, f1: 40, d: 0.35, click: 0.05 }); if (q % 4 === 2) V.harp(t, tones[(q >> 1) % 8], 0.14, O.harp, 0.3, 0.3); return; }
    if (drums) { const half = glide; if (half ? q === 0 || q === 10 : q % 4 === 0) { V.kick(t, 0.80 * (0.6 + 0.4 * e), O.kick, { f0: 165, f1: 48, d: 0.24, sw: 0.07 }); O.duck(t, 0.62 * e); } if (half ? q === 8 : q % 8 === 4) { V.clap(t, 0.30 * (0.5 + 0.5 * e), O.perc); if (e > 0.8) V.snare(t, 0.16, O.perc); } if (q % 4 === 2) V.hat(t, 0.085 * e, O.perc, e > 0.8, 0.1); V.hat(t, 0.036 * e * (q % 2 ? 0.7 : 1), O.perc, false, q % 2 ? 0.45 : -0.45); if (bar % 8 === 7 && q >= 8) V.snare(t, 0.08 + 0.02 * (q - 8), O.perc); }
    else if (q % 4 === 0) V.kick(t, 0.36, O.kick, { f0: 90, f1: 42, d: 0.3, click: 0.1 });
    if (e > 0.3) { const bp = glide ? [1, 0, 0, 0.6, 0, 0, 0.8, 0, 0, 0, 0.8, 0, 0.6, 0, 0, 0] : [0, 0, 1, 0.7, 0, 0, 1, 0.7, 0, 0, 1, 0.7, 0, 0.6, 1, 0.8]; const a = bp[q]; if (a && this.on) V.bass(t, C[0] + (q === 13 ? 12 : 0), S16 * 0.92, 0.34 * a * (0.5 + 0.5 * e), O.bass, 240 + 560 * e, 1.1); else if (!this.on && q === 0) V.bass(t, C[0], barT * 0.9, 0.24, O.bass, 190, 0.7); }
    const ap = [0, 3, 1, 2, 4, 3, 5, 2, 6, 3, 5, 4, 7, 5, 3, 2][q]; if (e > 0.25) V.harp(t, tones[ap], (0.14 + (q % 4 === 0 ? 0.06 : 0)) * (0.55 + 0.45 * e), O.harp, ((q % 4) - 1.5) * 0.3, 0.8);
    if (e > 0.75 && [0, 3, 6, 10, 12].includes(q)) V.stab(t, C[1], 0.17 * e, O.str, 1500 + 900 * Math.sin(bar * 0.8 + 1), 0.2);
    const k = n % 64, h = RM.find((x) => x[0] === k); if (h) { if (e > 0.75) V.lead(t, h[1], S16 * 2.4, 0.13 * e, O.str, 0.06); V.harp(t, h[1], 0.26 * (0.5 + 0.5 * e), O.harp, -0.1, 0.8); if (n - this.full > 128 && e > 0.8) V.lead(t, h[1] + 12, S16 * 1.8, 0.05, O.str, -0.3); }
    if (e > 0.8 && bar % 4 === 0 && q === 0) V.brass(t, [C[0] + 12, C[0] + 19, C[0] + 24], barT * 1.5, 0.22, O.brass, { cut: 1500, a: 0.05 });
  }
}
