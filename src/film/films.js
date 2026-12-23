import { clamp, lerp, sstep, track, wrapPi } from '../core/util.js';
import { newInput } from '../sim/sim.js';
import { telemetry } from '../audio/sound.js';

/** The pilot only ever touches the same inputs a player has. */
const steerTo = (S, x, gain = 0.16) => { const f = S.route.frame(S.s, _f), e = wrapPi(S.yaw - f.th), want = clamp((x - S.x) * gain, -0.55, 0.55); return clamp((want - e) * 3.2, -1, 1); };
const _f = {}, _k = [];
const CAM = ['dist', 'h', 'side', 'fov', 'look', 'yaw', 'pitch'];
const cam = (o, keys, x) => { track(keys, x, _k); CAM.forEach((n, i) => { o[n] = _k[i]; }); };

/* A shot: { mode, s, x, v, frames, lane(S,t), tricks:[[s or fn, name, turns]], hops:[[s, hold]], cam:[keys by s] | camT:[keys by t], also(S,t,I,o,app) } */
const STORY_CAM = [ // s, dist, h, side, fov, look, yaw, pitch
  [4, 4.5, 1.05, 0.9, 66, 1.65, -0.10, 0], [34, 4.7, 1.15, 0.8, 66, 1.25, 0.02, 0], [66, 5.0, 1.5, 0.5, 68, 0.5, 0.10, 0], [84, 6.0, 1.7, 0.3, 66, 0.1, 0.62, 0.02], [104, 6.6, 2.4, 0.1, 68, -0.5, 0.44, 0.06], [124, 5.6, 1.9, 0, 68, 0, 0.05, 0], [146, 5.4, 1.8, 0, 68, -0.1, 0, 0], [164, 6.6, 2.7, 0, 70, -0.6, -0.16, 0.05], [196, 5.6, 1.9, 0, 66, 0.1, 0, 0],
  [228, 5.0, 1.15, -0.5, 64, 0.8, 0.0, 0], [262, 4.7, 0.95, -0.9, 62, 0.95, 0.30, 0], [292, 4.8, 0.9, 0.5, 64, 1.15, -0.10, 0], [326, 4.7, 0.85, 0.9, 62, 0.95, -0.34, 0], [362, 5.0, 1.0, 0.2, 66, 1.3, 0, 0],
  [392, 5.2, 0.95, 0.2, 70, 1.8, 0.10, 0], [432, 5.0, 0.8, -0.6, 70, 1.7, 0.24, 0], [470, 5.2, 0.95, 0, 68, 1.4, -0.05, 0], [506, 5.5, 1.7, 0.2, 66, 0.4, 0, 0], [556, 5.6, 1.7, 0.7, 66, 0.35, -0.30, 0], [600, 5.4, 1.5, 0.9, 66, 0.4, 0.36, 0], [630, 5.6, 1.6, 0.6, 66, 0.3, 0.52, 0], [656, 6.2, 1.9, 0.4, 66, 0.1, 0.72, 0], [682, 5.4, 1.5, 0.6, 68, 1.0, 0.15, 0],
  [712, 5.4, 1.1, 0.9, 72, 2.0, -0.14, 0], [738, 5.8, 1.4, 0.8, 72, 1.3, 0.05, 0], [762, 6.4, 1.9, 0.9, 72, 0.3, 0.22, 0], [786, 5.2, 1.2, 1.2, 74, 0.8, 0.10, 0], [830, 4.9, 1.0, 1.3, 74, 0.9, -0.10, 0], [872, 5.2, 1.3, 0.8, 72, 0.8, 0.04, 0], [900, 5.5, 1.5, 0.4, 68, 1.0, 0.12, 0], [948, 5.8, 1.6, 0.2, 66, 1.1, 0, 0]];
const ORBIT = [[0, 5.8, 1.6, 0.2, 66, 1.0, 0.0, 0.0], [1.2, 6.0, 1.3, 0, 62, 0.5, 0.35, -0.02], [3.4, 5.6, 0.9, 0, 56, 0.2, 1.20, 0.0], [6.0, 5.2, 0.9, 0, 54, 0.15, 2.25, 0.03], [9, 5.6, 1.1, 0, 54, 0.1, 2.95, 0.06]];

export const FILMS = {
  ride: { score: 'story', name: 'stillbreak-60s', shots: [{ mode: 'story', s: 4, x: 0.4, v: 11.5, frames: 3600,
    lane: [[4, 0.4], [40, -0.6], [76, 0], [150, 0], [230, 0.4], [262, -1.6], [292, 1.0], [324, 1.6], [352, -0.8], [390, 0.6], [430, -1.4], [470, 0.4], [560, 0.5], [600, -0.7], [650, 0], [712, 0.8], [750, 0], [776, 0.6], [792, -4.2], [812, -1.6], [832, -4.6], [856, -0.6], [876, 1.2], [900, 0]],
    tricks: [[80, 'backflip', 1], [150, 'tabletop'], [638, 'superman'], [753, 'spinR', 1], [805, 'barspin'], [948.5, 'backflip', 2]], hops: [[806, 0.34]], cam: STORY_CAM, orbit: ORBIT }] },

  wave: { score: 'story', name: 'stillbreak-wave-12s', bar0: 0, shots: [{ mode: 'story', s: 727, x: 0.2, v: 15, frames: 720, lane: [[720, 0.2], [752, 0], [774, 0.4], [792, -3.6], [812, -2.2], [828, -2.6], [846, -3.2], [866, 0.2], [886, 0.8], [900, 0]], tricks: [[822, 'backflip', 1]], hops: [[815, 0.40]],
    cam: [[727, 5.6, 1.5, 0.9, 70, 1.3, 0.06, 0], [748, 6.0, 1.7, 1.0, 70, 0.4, 0.22, 0], [766, 5.6, 1.4, 1.0, 68, 0.1, 0.45, 0], [782, 3.9, 0.45, 0.4, 58, -0.6, 0.92, 0], [800, 3.3, 0.30, 0.2, 54, -0.75, 1.02, 0], [814, 4.2, 0.6, 0.2, 60, -0.1, 0.86, 0], [832, 4.7, 0.8, 0.2, 62, 0.4, 0.84, 0], [850, 4.6, 0.6, 0.8, 64, 0.1, 0.46, 0], [874, 5.2, 1.1, 0.8, 68, 0.6, 0.10, 0], [900, 5.4, 1.4, 0.4, 66, 0.9, 0.05, 0], [920, 5.4, 1.4, 0.3, 66, 1.0, 0, 0]], low: true }] },

  aftershock: { score: 'story', name: 'stillbreak-aftershock-60s', shots: [{ mode: 'story', s: 124, x: 0.3, v: 14, frames: 3600, lane: [[124, 0.3], [150, 0], [228, 0.4], [252, -2.2], [282, -1.2], [300, 1.4], [330, 2.0], [356, 0], [400, -1.2], [440, 1.0], [480, 0], [560, -0.4], [604, 0.7], [650, 0], [712, -0.6], [750, 0], [780, 0.4], [796, -3.0], [812, -1.8], [836, -4.2], [858, -0.4], [880, 0.8], [905, 0]],
    tricks: [[150, 'cancan'], [638, 'tailwhip'], [(S, t, m) => m.pass === 2 && S.s > 822 && S.s < 850, 'backflip', 1], [948.5, 'backflip', 2]], hops: [[(S, t, m) => m.pass === 2 && S.s > 814, 0.40]],
    cam: [[124, 5.0, 1.3, 0.6, 66, 0.9, 0.22, 0], [150, 6.0, 2.2, 0.3, 70, -0.4, -0.20, 0.04], [172, 5.8, 2.1, 0.2, 68, -0.2, -0.22, 0.03], [200, 5.4, 1.7, 0, 66, 0.2, 0.0, 0], [231, 4.6, 0.95, -0.7, 60, 1.15, 0.42, 0], [262, 4.6, 0.9, -0.8, 60, 1.2, 0.52, 0], [292, 4.8, 0.95, 0.5, 64, 1.4, -0.08, 0], [328, 4.6, 0.9, 0.9, 60, 1.25, -0.50, 0], [360, 5.0, 1.0, 0.2, 66, 1.4, 0, 0], [410, 5.2, 0.9, 0.4, 70, 1.8, -0.16, 0], [456, 5.0, 0.8, -0.4, 70, 1.6, 0.18, 0], [506, 5.5, 1.7, 0.2, 66, 0.4, 0, 0], [560, 5.6, 1.8, 0.7, 66, 0.35, 0.34, 0], [610, 5.4, 1.5, 0.9, 66, 0.4, -0.30, 0], [634, 5.8, 1.6, 0.5, 66, 0.2, -0.52, 0], [660, 6.0, 1.8, 0.4, 66, 0.1, -0.60, 0], [690, 5.4, 1.4, 0.6, 70, 1.1, 0, 0], [716, 5.4, 1.1, 0.9, 72, 2.0, 0.12, 0], [742, 5.8, 1.5, 0.8, 72, 1.0, 0, 0], [766, 6.2, 1.8, 0.9, 72, 0.4, 0.15, 0], [790, 5.2, 1.2, 1.2, 74, 0.8, 0.05, 0], [832, 5.3, 1.0, 1.0, 70, 0.6, 0.34, 0], [860, 5.0, 0.9, 1.0, 72, 0.6, 0.12, 0], [884, 5.2, 1.3, 0.7, 70, 0.8, 0, 0], [948, 5.8, 1.6, 0.2, 66, 1.1, 0, 0]], orbit: ORBIT,
    also(S, t, I, o, app, m) { m.pass ??= 1; if (S.mode === 'broken') m.broke = true; if (m.broke && S.mode === 'ride' && m.pass === 1) m.pass = 2; if (m.pass === 1 && S.s > 790 && S.mode === 'ride' && !S.air) I.steer = -0.95; } }] },

  // every cut lands on a bar line: 100 frames at 144 BPM
  riptide: { score: 'riptide', name: 'stillbreak-riptide-60s', shots: [
    { mode: 'riptide', s: -66, x: 0.3, v: 13.2, frames: 1200, jet: -1.2, laneT: [[0, 0.3], [4.2, 0], [5.2, 0.6], [6.6, -3.6], [8.4, 1.6], [10.2, -4.4], [11.6, 0.6], [12.6, 3.0], [16.5, 0], [17.6, -3.2], [19, 0.4], [20, -1.5]], camT: [[0, 6.6, 1.0, 1.3, 74, 2.5, -0.12, 0], [2.4, 6.0, 1.4, 1.2, 72, 1.5, -0.05, 0], [4.4, 6.2, 1.8, 1.0, 72, 0.2, 0.25, 0], [6.4, 4.8, 0.9, 1.2, 70, 0.6, 0.40, 0], [9.0, 5.2, 1.1, 1.3, 74, 0.9, 0.0, 0], [11.6, 5.4, 1.2, 1.0, 72, 0.6, -0.20, 0], [14.0, 5.6, 1.4, 0.6, 70, 0.3, -0.34, 0], [16.4, 5.4, 1.3, 1.0, 72, 0.7, 0, 0], [20, 5.0, 1.0, 1.2, 74, 0.8, 0.16, 0]],
      also(S, t, I, o, app, m) { if (S.mode === 'broken') m.done = true; if (t > 12.6 && !m.done && S.mode === 'ride') I.steer = 0.62; } },
    { mode: 'story', s: 238, x: 0.6, v: 16.5, frames: 700, lane: [[238, 0.6], [262, -2.0], [290, 0.8], [322, 1.8], [352, -0.6], [390, 0.4], [430, -1]], cam: [[238, 4.6, 0.8, -0.6, 62, 1.1, 0.40, 0], [276, 4.8, 0.8, 0, 64, 1.2, 0.0, 0], [322, 4.6, 0.85, 0.8, 62, 1.1, -0.42, 0], [368, 5.2, 0.9, 0.2, 68, 1.6, 0, 0], [440, 5.2, 0.8, 0, 70, 1.8, 0.18, 0]] },
    { mode: 'story', s: 606, x: 0.3, v: 17, frames: 500, tricks: [[638, 'nohander']], lane: [[606, 0.3], [650, 0], [712, 0.8], [750, 0]], cam: [[606, 5.4, 1.3, 0.8, 66, 0.5, 0.48, 0], [650, 5.9, 1.7, 0.4, 66, 0.2, 0.66, 0], [690, 5.4, 1.3, 0.7, 70, 1.2, 0.05, 0], [724, 5.4, 1.1, 0.9, 72, 1.9, -0.14, 0], [760, 6, 1.7, 0.8, 72, 0.6, 0, 0]] },
    { mode: 'riptide', s: 420, x: 0.5, v: 14.5, frames: 1200, entry: false, jet: -22, laneT: [[0, 0.5], [1.6, -3.8], [3.0, 1.2], [4.4, -4.2], [5.6, -1.5], [7.4, -1.8], [8.8, 2.6], [10.4, -4.4], [12.0, -0.8], [13.6, -2.0], [15.4, 2.4], [17.2, -4.0], [18.6, 0.2], [20, -2.6]], hopsT: [[5.35, 0.36], [12.85, 0.40], [17.75, 0.34]], tricksT: [[5.6, 'backflip', 1], [13.1, 'spinL', 1], [18.0, 'tabletop']], camT: [[0, 5.0, 0.9, 1.2, 74, 0.8, 0.05, 0], [2.2, 4.4, 0.55, 0.8, 64, 0.1, 0.62, 0], [4.4, 5.2, 0.9, 1.0, 70, 0.5, 0.42, 0], [6.6, 5.4, 1.0, 1.0, 70, 0.5, 0.30, 0], [8.6, 5.2, 1.1, 0.9, 74, 0.8, -0.30, 0], [10.4, 5.0, 1.0, 1.2, 76, 1.0, 0.0, 0], [13.0, 5.4, 1.0, 1.0, 70, 0.5, 0.46, 0], [15.4, 4.6, 0.7, 0.8, 68, 0.4, -0.38, 0], [17.6, 5.2, 1.0, 1.1, 72, 0.7, 0.2, 0], [20, 5.6, 1.1, 1.3, 74, 1.0, -0.06, 0]] }] },
};

export class Director {
  constructor(app, key) { this.app = app; this.film = FILMS[key]; this.frames = this.film.shots.reduce((a, s) => a + s.frames, 0); this.i = 0; this.log = []; this.shot = -1; this.ev = []; app.listeners.push((e) => this.ev.push(e)); app.time = 0; app.sim.time = 0; this.left = 0; }
  get done() { return this.i >= this.frames; }
  cut() { const a = this.app, q = this.film.shots[++this.shot]; this.q = q; this.left = q.frames; this.t = 0; this.m = {}; this.used = new Set(); this.hop = null; a.setMode(q.mode); a.input = newInput(); const S = a.sim; if (q.entry === false) S.route.entry = false; S.reset(q.s, q.x, q.v); S.steerLock = false; S.wake = 1; S.pedalling = 1; if (q.jet !== undefined) a.worlds.riptide.jetT = q.jet; a.snap(); this.setCam(); }
  setCam() { const q = this.q, a = this.app, S = a.sim, o = a.cam.o; for (const k in o) delete o[k]; if (q.camT) cam(o, q.camT, this.t); else cam(o, q.cam, S.s); if (S.final && q.orbit) { cam(o, q.orbit, S.airT); } o.low = q.low; }
  /** Advance exactly one film frame (two physics steps). */
  step() {
    if (!this.left) this.cut(); const a = this.app, S = a.sim, q = this.q, t = this.t, I = a.input; I.pedal = 1; I.sprint = true; I.airSpin = false; I.pulse = false; I.brake = 0; I.trick = null; I.manual = 0;
    let lx = q.laneT ? track(q.laneT, t, _k)[0] : track(q.lane, S.s + 5, _k)[0]; const W = S.route.wave, wet = S.surf === 'water', rel = wrapPi(S.yaw - S.route.frame(S.s, _f).th); if (wet) lx = Math.max(lx, W.x0 - Math.min(W.R(S.s + 4, S.route.waveT), W.R(S.s + 9, S.route.waveT)) * 0.66); I.steer = S.air ? 0 : steerTo(S, lx, wet ? 0.19 : 0.15);
    const at = (list, base) => { for (const [i, h] of (list || []).entries()) { const id = base + i; if (this.used.has(id)) continue; const w = h[0], go = typeof w === 'function' ? w(S, t, this.m) : base.endsWith('T') ? t >= w : S.s >= w && S.s < w + 40; if (go) return [id, h]; } return null; };
    if (!this.hop) { const h = at(q.hops, 'h') || at(q.hopsT, 'hT'); if (h && !S.air && S.mode === 'ride') { this.used.add(h[0]); this.hop = { t: h[1][1] }; } } if (this.hop) { const h = this.hop; h.t -= 1 / 60; I.jump = h.t > 0 || (wet && h.t > -1.1 && (rel < 0.0 || rel > 0.12)); /* let go when the bike runs level with the wave */ if (wet) I.steer = clamp((0.07 - rel) * 2.4, -0.7, 0.7); if (!I.jump) this.hop = null; } else I.jump = false;
    const k = at(q.tricks, 'k') || at(q.tricksT, 'kT'); if (k && S.air && S.mode === 'ride') { I.trick = k[1][1]; I.turns = k[1][2]; if (S.tricks.some((x) => x.name === k[1][1])) this.used.add(k[0]); } q.also?.(S, t, I, a.cam.o, a, this.m);
    this.setCam(); a.tick(1 / 60); const st = telemetry(a); st.t = this.i / 60; this.log.push({ st, ev: this.ev.splice(0).map((e) => ({ ...e, p: undefined, at: undefined, vel: undefined })) }); this.t += 1 / 60; this.left--; this.i++;
  }
}
