import { Bank, Room, Voices } from './synth.js';
import { StoryScore, RiptideScore } from './score.js';
import { clamp, lerp, rng, sstep } from '../core/util.js';
import { WHEEL_R } from '../sim/sim.js';

/** A plain description of one instant of the ride: everything the mix listens to. */
export function telemetry(app) {
  const S = app.sim, r = S.route, w = S.surf === 'water' && !S.air; return { t: app.time, kind: r.kind, place: r.place(S.s).key, s: S.s, x: S.x, v: S.v, speed: S.speed, air: S.air, airT: S.airT, surf: S.surf, steer: S.steer, yr: S.yawRate, lean: S.lean, mode: S.mode, comp: S.comp, pedal: S.pedalling, final: S.final, water: w, wave: r.inWave(S.s) ? 1 : 0, open: r.wave.open(S.s, r.waveT), near: r.kind === 'riptide' ? 1 : sstep(715, 765, S.s) * (1 - sstep(890, 940, S.s)), wake: S.wake, burn: S.burning, boost: S.boost, slide: S.driftOn && !S.air ? clamp(Math.abs(S.driftAng) / 0.7) : 0 };
}

const LEVEL = 0.62;
/** Matched to the two measured spaces the films use: same loudness, same length, same warmth. */
export const HALL = { t60: 2.55, pre: 0.018, tone: 11000, level: 0.155, lines: [0.0311, 0.0373, 0.0427, 0.0491, 0.0553, 0.0631, 0.0719, 0.0797] };
export const NAVE = { t60: 5.6, pre: 0.045, tone: 8500, level: 0.43, lines: [0.0473, 0.0587, 0.0679, 0.0773, 0.0887, 0.1013, 0.1151, 0.1297] };
export class Sound {
  constructor(ctx, { score = 'story', offline = false, solo = null } = {}) {
    this.ctx = ctx; this.offline = offline; this.bank = new Bank(ctx); this.V = new Voices(ctx, this.bank); if (!offline) this.V.goLive(); this.R = rng(404); const V = this.V, g = (v, o) => V.g(v, o);
    this.master = g(LEVEL, null); const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 1.6; comp.attack.value = 0.02; comp.release.value = 0.22; comp.knee.value = 8; const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -2.5; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08; lim.knee.value = 0; this.master.connect(comp); comp.connect(lim); this.out = lim; lim.connect(ctx.destination);
    this.userM = g(1, this.master); this.userS = g(1, this.master); this.musicVol = g(1, this.userM); this.musicLP = V.f('lowpass', Math.min(19000, ctx.sampleRate * 0.45), 0.5, this.musicVol); this.sfx = g(0.85, this.userS); this.solo = solo;
    const conv = (b, o) => { const c = ctx.createConvolver(); c.buffer = b; c.connect(o); return c; };
    if (offline) { this.hall = conv(this.bank.hall, g(0.85, this.musicLP)); this.nave = conv(this.bank.nave, this.naveG = g(0.9, this.userS)); this.hallFx = conv(this.bank.hall, g(0.8, this.sfx)); }
    else {
      // Live play never uses a convolver: see Room. Music and effects share the hall.
      this.room = new Room(V, this.master, HALL); this.hall = g(0.85, this.room.in); this.hallFx = g(0.68, this.room.in); this.naveR = new Room(V, this.naveG = g(0.9, this.userS), NAVE); this.nave = g(1, this.naveR.in);
    }
    this.sfxNave = g(0, this.nave);
    this.duckG = g(1, this.musicLP); const bus = (v, wet, dk) => { const b = g(v, null); b.connect(dk ? this.duckG : this.musicLP); if (wet) b.connect(g(wet, this.hall)); return b; };
    this.bus = { pad: bus(1, 0.45, true), harp: bus(0.95, 0.42, false), str: bus(0.85, 0.40, true), brass: bus(0.72, 0.95, true), bass: bus(0.92, 0, true), kick: bus(0.95, 0.03, false), perc: bus(0.85, 0.16, false), duck: (t, a) => { const p = this.duckG.gain; p.cancelScheduledValues(t); p.setValueAtTime(1 - a, t); p.setTargetAtTime(1, t + 0.05, 0.075); } }; this.music = score; this.setScore(score, 0);
    // continuous layers
    const loop = (buf, type, f, q, out, rate = 1) => { const a = g(0, out || this.sfx), k = V.f(type, f, q, a), s = V.src(buf, 0, 0, k, rate); s.loop = true; return { g: a.gain, f: k.frequency, r: s.playbackRate, n: a }; }; const pan = (p) => V.pan(p, this.sfx), B = this.bank;
    this.L = { wind: loop(B.pink, 'bandpass', 500, 0.5), air: loop(B.white, 'highpass', 5200, 0.4), tire: loop(B.pink, 'bandpass', 420, 0.8), wet: loop(B.white, 'bandpass', 5200, 0.7), rail: loop(B.brown, 'bandpass', 170, 1.4), free: loop(B.free, 'highpass', 1500, 0.7), chain: loop(B.free, 'bandpass', 2600, 2.4), break1: loop(B.brown, 'lowpass', 130, 0.4, null, 0.8), break2: loop(B.pink, 'lowpass', 520, 0.5, pan(-0.35)), break3: loop(B.pink, 'bandpass', 1500, 0.5, pan(0.15), 0.9), hiss: loop(B.white, 'bandpass', 6400, 2.6), sprL: loop(B.grain, 'bandpass', 3100, 0.55, pan(-0.75)), sprR: loop(B.grain, 'bandpass', 3400, 0.55, pan(0.75), 0.94), room: loop(B.pink, 'lowpass', 260, 0.5, this.sfxNave), city: loop(B.pink, 'lowpass', 340, 0.4), roar: loop(B.brown, 'lowpass', 240, 0.7, null, 1.3), burn: loop(B.pink, 'bandpass', 850, 0.6), whine: loop(B.white, 'bandpass', 1900, 22), rush: loop(B.white, 'highpass', 2600, 0.4), skid: loop(B.white, 'bandpass', 1750, 7), scrub: loop(B.pink, 'bandpass', 950, 0.8, null, 1.2) };
    for (const k of ['tire', 'free', 'wet']) this.L[k].n.connect(this.sfxNave); if (solo === 'music') { this.sfx.disconnect(); this.naveG.disconnect(); } if (solo === 'sfx') this.musicVol.disconnect(); this.n = 0; this.t0 = null; this.next = 0;
  }
  setScore(kind, t) { this.music = kind; this.score = kind === 'riptide' ? new RiptideScore(this.V, this.bus) : new StoryScore(this.V, this.bus); this.n = 0; this.t0 = null; }
  /** Player volume controls sit after the mix, so they never change its balance or its ducking. */
  /** Safety net for slower machines. `lost` is the share of sound that came too late: give up the nave first, then the hall. */
  relieve(lost) { if (this.offline || lost < 0.04 || this.light === 2) return; this.light = (this.light || 0) + 1; if (this.light === 1) { this.nave.disconnect(); this.naveR.out.disconnect(); this.nave.connect(this.hallFx); } else { this.hall.disconnect(); this.hallFx.disconnect(); this.room.out.disconnect(); } }
  duckVol(music, sfx, t) { this.userM.gain.setTargetAtTime(music, t, 0.03); this.userS.gain.setTargetAtTime(sfx, t, 0.03); if (!this.offline) { this.hall.gain.setTargetAtTime(0.85 * music, t, 0.03); this.hallFx.gain.setTargetAtTime(0.68 * sfx, t, 0.03); } }
  /** Schedule the score up to `until`. In films the clock starts at 0, live it starts at the first call. */
  sequence(now, until, st) { if (this.t0 === null) { this.t0 = this.offline ? 0.0 : now + 0.08; this.n = 0; } const S = this.score.s16; let guard = 0; while (this.t0 + this.n * S < until && guard++ < 64) { const t = this.t0 + this.n * S; if (t > now - 0.05) this.score.step(this.n, Math.max(t, now), st); this.n++; } }
  /** Follow the ride. `t` is the context time this state belongs to. */
  update(st, t, dt = 1 / 60) {
    const L = this.L, set = (p, v, tc = 0.05) => p.setTargetAtTime(v, t, tc), v = clamp(st.speed / 17, 0, 1.3), live = st.mode !== 'broken', gr = live && !st.air, stone = gr && st.surf !== 'water', w = live && st.water, nave = st.place === 'cathedral' ? 1 : 0; const rail = stone && st.surf === 'rail', wetS = stone && (st.surf === 'wet' || st.surf === 'street' || st.surf === 'nave');
    set(L.wind.g, (0.05 + 0.34 * v * v) * (st.air ? 1.35 : 1) * (nave ? 0.5 : 1), 0.12); set(L.wind.f, 320 + 620 * v + (st.air ? 260 : 0), 0.15); set(L.air.g, (0.004 + 0.026 * v * v) * (st.air ? 1.5 : 1), 0.15); set(L.city.g, 0.10 * (1 - nave) * (1 - st.near), 0.5);
    set(L.tire.g, stone ? 0.30 * Math.min(1, v * 1.3) * (rail ? 0.5 : 1) : 0, stone ? 0.03 : 0.012); set(L.tire.f, 260 + 420 * v + (st.surf === 'tile' ? 300 : 0), 0.05); set(L.wet.g, wetS ? 0.085 * v + Math.abs(st.steer) * 0.03 * v : 0, wetS ? 0.04 : 0.015); set(L.rail.g, rail ? 0.75 * v : 0, 0.03);
    const coast = (1 - st.pedal) * (w ? 0.25 : 1); set(L.free.g, live ? 0.11 * coast * clamp(st.speed / 3) * (st.air ? 1.5 : 1) : 0, 0.05); set(L.free.r, clamp(st.speed / (Math.PI * 2 * WHEEL_R) * 2.0, 0.2, 30) * 0.18 + 0.2, 0.06); set(L.chain.g, stone ? 0.018 * st.pedal : 0, 0.05); set(L.chain.r, 0.35 + v * 0.7, 0.1);
    const N = st.near * (st.air && st.near ? 0.62 : 1), op = 1 - 0.35 * st.open; set(L.break1.g, 0.46 * N * op + 0.03, 0.18); set(L.break2.g, 0.20 * N * op + 0.015, 0.18); set(L.break2.f, 360 + 420 * op * N, 0.2); set(L.break3.g, 0.05 * N * (0.5 + 0.5 * st.open), 0.2);
    set(L.hiss.g, w ? 0.085 * v : 0, w ? 0.03 : 0.010); set(L.hiss.f, 5200 + 2400 * v, 0.08); const c = clamp(st.lean * 1.5, -1, 1), sp = w ? 0.09 * v + 0.26 * v * Math.abs(c) : 0; set(L.sprL.g, sp * (1 + 0.85 * c), w ? 0.05 : 0.02); set(L.sprR.g, sp * (1 - 0.85 * c), w ? 0.05 : 0.02); set(L.sprL.f, 2500 + 1500 * v, 0.1); set(L.sprR.f, 2700 + 1500 * v, 0.1);
    set(this.sfxNave.gain, nave ? 0.75 : 0, 0.35); set(L.room.g, 0.3 * nave, 0.4); set(this.musicLP.frequency, st.mode !== 'ride' ? 620 : st.kind === 'riptide' && st.surf !== 'water' && !st.air ? 5200 : Math.min(19000, this.ctx.sampleRate * 0.45), st.mode !== 'ride' ? 0.10 : 0.06); set(this.musicVol.gain, st.mode !== 'ride' ? 0.72 : 1, 0.12);
    // nitro and drift: at rest these six layers are exactly zero
    const b = live ? st.boost || 0 : 0, ov = live ? clamp((st.v - 20) / 24) : 0; set(L.roar.g, b * 0.36, st.burn ? 0.02 : 0.12); set(L.roar.f, 170 + 260 * b, 0.1); set(L.burn.g, b * 0.24, st.burn ? 0.02 : 0.10); set(L.burn.f, 620 + 900 * ov, 0.15); set(L.whine.g, b * 0.26, 0.08); set(L.whine.f, 1500 + 3300 * ov, 0.12); set(L.rush.g, ov * 0.10 + b * 0.03, 0.12);
    const sl = live ? st.slide || 0 : 0; set(L.skid.g, stone ? sl * 0.95 : 0, 0.03); set(L.skid.f, 1500 + 420 * sl + 130 * Math.sin(t * 23) + 90 * Math.sin(t * 61), 0.02); set(L.scrub.g, sl * (w ? 0.55 : 0.80), 0.04); set(L.scrub.f, w ? 2400 : 950, 0.05);
    if (rail) { const k = Math.floor(st.s / 9); if (k !== this.railK) { this.railK = k; for (const d of [0, 0.97 / Math.max(4, st.speed)]) { this.V.noise(t + d, 0.07, 0.30, this.sfx, { f0: 900, f1: 300, q: 1.4 }); this.V.tom(t + d, 47, 0.10, this.sfx, 0); } } }
    // hidden droplets while the wake is active
    if (live && st.surf !== 'water' && this.R() < dt * (0.8 + 4 * st.wake * v)) this.V.drop(t + this.R() * 0.02, 0.018 + this.R() * 0.02, nave ? this.sfxNave : this.hallFx, this.R() * 1.6 - 0.8, 900 + this.R() * 2600);
  }
  splash(t, k, side = 0) { const V = this.V; V.noise(t, 0.42 + 0.5 * k, 0.50 * k + 0.14, this.sfx, { buf: 'pink', f0: 2600, f1: 380, q: 0.5, fk: 0.7, pan: side }); V.noise(t + 0.02, 0.9 + k * 0.6, 0.20 * k + 0.05, this.sfx, { f0: 3800, f1: 1900, type: 'highpass', q: 0.3, a: 0.04, pan: -side || 0.2 }); V.kick(t, 0.55 * k + 0.1, this.sfx, { f0: 110, f1: 38, d: 0.35 + 0.2 * k, sw: 0.13, click: 0.05 }); const n = Math.round(5 + 16 * k); for (let i = 0; i < n; i++) V.drop(t + 0.12 + this.R() * 0.85, 0.014 + this.R() * 0.03, this.hallFx, this.R() * 1.8 - 0.9, 800 + this.R() * 2400); }
  event(e, t) { this.V.voice(() => this.play(e, t)); }
  play(e, t) {
    const V = this.V, F = this.sfx, k = clamp(e.k ?? 0.5), R = this.R; switch (e.type) {
      case 'takeoff': if (e.surf === 'water') V.noise(t, 0.35, 0.22, F, { f0: 1600, f1: 6500, q: 0.6 }); else { V.noise(t, 0.11, 0.34, F, { f0: 700, f1: 6800, q: 1.3, a: 0.03 }); V.noise(t + 0.05, 0.16, 0.10, F, { f0: 7800, f1: 5200, q: 2.2, a: 0.004 }); for (let i = 0; i < 5; i++) V.drop(t + 0.06 + R() * 0.3, 0.02, this.hallFx, R() - 0.5, 1200 + R() * 1800); } break;
      case 'hop': V.noise(t, 0.09, 0.16, F, { buf: 'pink', f0: 500, f1: 1600, q: 0.8 }); break;
      case 'land': if (!e.water) { V.kick(t, 0.40 + 0.55 * k, F, { f0: 125, f1: 44, d: 0.22 + 0.2 * k, sw: 0.06, click: 0.25 }); V.noise(t, 0.13 + 0.1 * k, 0.22 + 0.25 * k, F, { buf: 'pink', f0: 900, f1: 260, q: 0.6 }); V.noise(t + 0.015, 0.05, 0.10, F, { f0: 3200, q: 2.5 }); V.noise(t + 0.02, 0.4, 0.09 * k, F, { f0: 5200, type: 'highpass', q: 0.3 }); } break;
      case 'splash': this.splash(t, k, clamp((e.x || 0) / 8, -0.4, 0.4)); break;
      case 'bounce': V.kick(t, 0.6, F, { f0: 75, f1: 120, d: 0.35, sw: 0.2, click: 0 }); V.noise(t, 0.3, 0.22, F, { buf: 'pink', f0: 300, f1: 900, q: 0.8 }); break;
      case 'trick': V.noise(t, Math.min(0.9, e.dur * 0.8), 0.12, F, { buf: 'pink', f0: 420, f1: 1500, q: 1.1, a: 0.18 }); break;
      case 'scrape': V.noise(t, 0.2, 0.22 * k + 0.05, F, { f0: 2100, f1: 900, q: 1.8 }); break;
      case 'tip': V.noise(t, 0.5, 0.18, F, { buf: 'pink', f0: 1200, f1: 300, q: 0.8, a: 0.1 }); break;
      case 'shatter': { V.kick(t, 0.95, F, { f0: 88, f1: 30, d: 0.7, sw: 0.18, click: 0.12 }); V.noise(t, 0.35, 0.34, F, { buf: 'pink', f0: 1500, f1: 200, q: 0.5 }); const g = V.g(0.075, F); let q = t + 0.05; for (let i = 0; i < 24; i++) { const f = 1500 * Math.pow(0.885, i) * (i % 3 === 1 ? 1.5 : i % 3 === 2 ? 0.75 : 1), h = V.g(0, V.pan(R() * 1.4 - 0.7, g)); h.gain.setValueAtTime(1 - i / 32, q); h.gain.setValueAtTime(0, q + 0.017); V.osc('square', f, q, 0.02, h); q += 0.019 + i * 0.0013; }
        // the restart sound climbs to meet the respawn, always 1.5 s after the break
        for (let i = 0; i < 9; i++) { const a = t + 0.95 + i * 0.061; V.stab(a, [57 + [0, 5, 7, 12, 17, 19, 24, 29, 31][i]], 0.05 + i * 0.016, F, 2400 + i * 300, 0.12); } V.noise(t + 0.9, 0.62, 0.16, F, { f0: 500, f1: 7000, q: 1.2, a: 0.56 }); break; }
      case 'respawn': V.kick(t, 0.5, F, { f0: 140, f1: 52, d: 0.25 }); V.noise(t, 0.5, 0.12, F, { f0: 7000, type: 'highpass', q: 0.4 }); V.harp(t, 81, 0.25, this.hallFx, 0, 0.8); break;
      case 'pulse': V.kick(t, 0.9, F, { f0: 70, f1: 27, d: 1.8, sw: 0.5, click: 0 }); V.noise(t, 1.9, 0.18, F, { f0: 300, f1: 5200, q: 0.8, a: 0.5, fk: 0.5 }); for (let i = 0; i < 14; i++) V.drop(t + 0.1 + i * 0.09 + R() * 0.05, 0.03, this.hallFx, R() * 1.8 - 0.9, 700 + i * 160); [62, 69, 74, 76].forEach((m, i) => V.harp(t + i * 0.05, m, 0.2, this.hallFx, (i - 1.5) * 0.4, 0.5)); break;
      case 'bell': V.bell(t, 50, 0.40 * (e.k ?? 0.8), e.nave === false ? this.hallFx : this.nave, 7); V.bell(t, 50, 0.12, F, 4); break;
      case 'whale': { const L = e.L || 30, d = e.d || 40, a = clamp(24 / d, 0.25, 1) * 0.55; V.whale(t, a, this.hallFx, { f: 3000 / (L + 6) + 14, d: 3.8 }); V.whale(t + 0.05, a * 0.35, F, { f: 3000 / (L + 6) + 14, d: 3.6 }); if (L > 30) V.whale(t + 2.5, a * 0.5, this.hallFx, { f: 118, d: 2.8, up: 1.2, end: 1.55 }); break; }
      case 'jet': { V.noise(t, 7.5, 0.50, F, { buf: 'pink', f0: 1500, f1: 190, q: 0.45, a: 2.6 }); V.noise(t, 7.0, 0.55, F, { buf: 'brown', type: 'lowpass', f0: 420, f1: 110, q: 0.5, a: 2.9 }); const g = V.g(0, F), o = V.osc('sawtooth', 1180, t, 6, V.f('bandpass', 1300, 6, g)); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.035, t + 2.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 5.5); o.frequency.setValueAtTime(1180, t + 1.8); o.frequency.exponentialRampToValueAtTime(640, t + 4.2); break; }
      case 'thud': { const a = clamp(e.k) * clamp(26 / ((e.d ?? 14) + 8)); V.kick(t, 0.55 * a, F, { f0: e.big ? 70 : 140, f1: e.big ? 30 : 60, d: e.big ? 0.8 : 0.2, click: 0.1 }); V.noise(t, e.big ? 0.5 : 0.12, 0.22 * a, this.hallFx, { buf: 'pink', f0: e.big ? 500 : 1500, f1: 200, q: 0.6 }); break; }
      case 'tick': V.noise(t, 0.03, 0.12, this.hallFx, { f0: 3000, q: 5 }); V.noise(t + 0.004, 0.05, 0.10, F, { f0: 1100, q: 6 }); break;
      case 'beads': { const n = 7; for (let i = 0; i < n; i++) V.drop(t + R() * 0.22, 0.03 + R() * 0.03, this.hallFx, R() * 1.6 - 0.8, 1400 + R() * 3000); V.noise(t, 0.28, 0.13, F, { f0: 5200, type: 'highpass', q: 0.4 }); break; }
      case 'blocks': for (let i = 0; i < 3; i++) V.noise(t + R() * 0.05, 0.03, 0.08 * k + 0.02, F, { f0: 700 + R() * 1800, q: 4, pan: R() * 1.2 - 0.6 }); break;
      case 'nitro': V.kick(t, 1, F, { f0: 150, f1: 42, d: 0.8, sw: 0.2, click: 0.35 }); V.noise(t, 0.07, 0.42, F, { f0: 3600, type: 'highpass', q: 0.4 }); V.noise(t, 0.9, 0.52, F, { buf: 'pink', f0: 380, f1: 4600, q: 0.7, a: 0.05, fk: 0.5 }); V.noise(t, 1.3, 0.55, F, { buf: 'brown', type: 'lowpass', f0: 900, f1: 120, q: 0.5 }); break;
      case 'nitroEnd': V.noise(t, 0.34, 0.24, F, { f0: 4200, f1: 1100, q: 1.1 }); V.noise(t + 0.03, 0.5, 0.18, F, { buf: 'pink', f0: 900, f1: 220, q: 0.7 }); for (const d of [0.10, 0.19, 0.31]) V.kick(t + d + R() * 0.03, 0.26, F, { f0: 170, f1: 62, d: 0.10, click: 0.4 }); break;
      case 'nitroEmpty': for (const d of [0, 0.07]) V.noise(t + d, 0.025, 0.14, F, { f0: 2300, q: 6 }); break;
      case 'nitroFull': [76, 81].forEach((m, i) => V.harp(t + i * 0.07, m, 0.20, this.hallFx, 0.3, 0.8)); break;
      case 'boom': V.kick(t, 1, F, { f0: 110, f1: 40, d: 1.1, sw: 0.32, click: 0.1 }); V.noise(t, 1.5, 0.55, this.hallFx, { buf: 'brown', type: 'lowpass', f0: 700, f1: 90, q: 0.5 }); V.noise(t, 0.5, 0.24, F, { f0: 7000, f1: 1200, q: 0.5 }); break;
      case 'drift': case 'driftSwitch': V.noise(t, 0.16, 0.16, F, { f0: 1500, f1: 2300, q: 7 }); break;
      case 'driftUp': V.harp(t, 62 + [0, 4, 7, 9, 12, 16, 19, 21][Math.min(7, e.mul - 1)], 0.26, this.hallFx, 0.35, 0.8); break;
      case 'driftBank': [62, 69, 74, 78].forEach((m, i) => V.harp(t + i * 0.055, m, 0.26, this.hallFx, (i - 1.5) * 0.3, 0.75)); V.stab(t, [50, 57, 62], 0.10, F, 2400, 0.3); break;
      case 'driftLost': [57, 51].forEach((m, i) => V.stab(t + i * 0.13, [m], 0.10, F, 900, 0.25)); break;
      case 'surge': V.noise(t, 2.6, 0.7, F, { buf: 'brown', type: 'lowpass', f0: 90, f1: 420, q: 0.5, a: 0.9 }); V.kick(t, 0.9, F, { f0: 60, f1: 24, d: 2.2, sw: 0.7, click: 0 }); break;
    } }
}

/**
 * Render a captured ride to a stereo buffer. `log` holds {st, ev:[...]} for every film frame.
 * Notes are added in half-second slices while the context is paused, so the graph only ever holds what is sounding.
 */
export async function renderAudio(log, { fps = 60, score, sr = 48000, solo = null } = {}) {
  const T = log.length / fps, ctx = new OfflineAudioContext(2, Math.round(T * sr), sr), S = new Sound(ctx, { score, offline: true, solo }), Q = 128 / sr, SL = Math.round(0.5 / Q) * Q; let i = 0;
  const fill = (to) => { for (; i < log.length && i / fps < to; i++) { const t = i / fps, f = log[i]; S.update(f.st, t); for (const e of f.ev) S.event(e, t + 0.001); S.sequence(t, t + 1 / fps, f.st); } };
  S.master.gain.setValueAtTime(0.0001, 0); S.master.gain.linearRampToValueAtTime(LEVEL, 0.05); S.master.gain.setValueAtTime(LEVEL, T - 0.35); S.master.gain.linearRampToValueAtTime(0.0001, T - 0.005);
  fill(SL * 1.2); for (let k = 1; k * SL < T - Q; k++) ctx.suspend(k * SL).then(() => { fill((k + 1.2) * SL); ctx.resume(); }); return ctx.startRendering();
}
