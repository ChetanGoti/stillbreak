import * as THREE from 'three';
import { clamp, damp, lerp, wrapPi, track, sstep } from '../core/util.js';

// Framing along the story course: [s, dist, height, side, fov, lookUp]
const STORY = [
  [-20, 5.4, 1.75, 0.5, 62, 0.35], [40, 5.4, 1.7, 0.4, 62, 0.45], [74, 5.6, 1.9, 0.3, 66, 0.2], [96, 6.6, 2.5, 0.2, 70, -0.6], [140, 5.6, 1.9, 0, 66, 0.0], [160, 6.4, 2.5, 0, 70, -0.4], [215, 5.2, 1.5, -0.2, 64, 0.35],
  [250, 5.0, 1.25, -0.4, 62, 0.75], [360, 5.0, 1.2, 0, 62, 1.0], [385, 5.4, 1.15, 0, 68, 1.5], [480, 5.4, 1.15, 0, 68, 1.3], [505, 5.4, 1.7, 0.2, 64, 0.3], [560, 5.6, 1.8, 0.6, 64, 0.2], [600, 5.4, 1.7, 0.7, 64, 0.2], [640, 6.2, 2.2, 0.8, 68, -0.1], [690, 5.8, 1.7, 0.7, 66, 0.9], [735, 6.0, 1.7, 0.8, 70, 1.0], [762, 6.2, 1.9, 1.0, 72, 0.4], [780, 5.4, 1.35, 1.0, 72, 0.75], [868, 5.4, 1.35, 0.8, 72, 0.75], [895, 5.6, 1.7, 0.4, 66, 0.9], [948, 6.2, 1.9, 0, 66, 1.2],
];
const RIP = [5.6, 1.35, 1.1, 72, 0.7];

export class ChaseCam {
  constructor() { this.cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.12, 5200); this.yaw = 0; this.pos = new THREE.Vector3(); this.foc = new THREE.Vector3(); this.orbY = 0; this.orbP = 0; this.k = [5.4, 1.75, 0.5, 62, 0.35]; this.shake = 0; this.roll = 0; this.slope = 0; this.fov = 62; this.motion = 1; this.o = {}; this.fresh = true; this.view = { h: 0, d: 0 }; this.vh = this.vd = 0; /* the player's own height and distance, zero in films */ }
  snap() { this.fresh = true; }
  /** The player's height, lowered where there is a roof: the wave tube, and the arches over the railway. */
  room(S, h) { const r = S.route; return r.inWave(S.s) ? h * 0.6 : r.kind === 'story' && S.s > 552 && S.s < 696 ? Math.min(h, 1.1) : h; }
  /** o: optional overrides {dist,h,side,fov,look,yaw,pitch,roll,rate} supplied by a film director. */
  update(S, p, dt, o = this.o) {
    const r = S.route, key = r.kind === 'story' ? track(STORY, S.s, _k) : RIP; const f = this.fresh; const kk = f ? 1 : 1 - Math.exp(-2.6 * dt);
    const want = [o.dist ?? key[0], o.h ?? key[1], o.side ?? key[2], o.fov ?? key[3], o.look ?? key[4]]; const ak = f || o.hard ? 1 : kk; for (let i = 0; i < 5; i++) this.k[i] = lerp(this.k[i], want[i], ak);
    let [dist, h, side, fov, look] = this.k; const sp = clamp((S.speed - 8) / 11); dist += sp * 0.5 * this.motion + (S.air ? 0.4 : 0); const m = this.motion, bo = S.boost * m, ov = clamp((S.v - 20) / 24) * m; dist -= bo * 1.25 + ov * 0.45 - S.kick * 0.9 * m; h -= bo * 0.30; this.swing = damp(this.swing || 0, S.driftAng * m, 5, dt); side += this.swing * 1.1; if (S.burning) this.shake = Math.max(this.shake, 0.30 + ov * 0.25);
    const vh = this.room(S, this.view.h); this.vh = f ? vh : damp(this.vh, vh, 6, dt); this.vd = f ? this.view.d : damp(this.vd, this.view.d, 6, dt); h += this.vh; dist += this.vd;
    if (f) { this.yaw = S.yaw; this.foc.copy(p); this.slope = 0; }
    this.yaw += wrapPi(S.yaw - this.yaw) * (f ? 1 : 1 - Math.exp(-(S.air ? 2.2 : 5.2) * dt)); this.slope = damp(this.slope, clamp(S.air ? S.vel.y / 26 : S.fw.y, -0.45, 0.4), S.air ? 2.2 : 3.6, dt);
    // focus: tight horizontally, soft vertically so jumps read as height
    if (!f) { const kh = 1 - Math.exp(-26 * dt), kv = 1 - Math.exp(-(S.air ? 9 : 13) * dt); this.foc.x += (p.x + 0 - this.foc.x) * kh + this.vx(S, dt) * (1 - kh); this.foc.z += (p.z - this.foc.z) * kh + this.vz(S, dt) * (1 - kh); this.foc.y += (p.y - this.foc.y) * kv + (S.air ? S.vel.y * dt * (1 - kv) : 0); }
    const y = this.yaw + this.orbY + (o.yaw || 0) + this.swing * 0.34, pt = this.orbP + (o.pitch || 0) - this.slope * 0.55, cy = Math.cos(pt); const bx = -Math.sin(y), bz = Math.cos(y), rx = Math.cos(y), rz = Math.sin(y); const flat = Math.abs(wrapPi(this.orbY + (o.yaw || 0))) > 1.5 ? -1 : 1;
    const c = this.pos.set(this.foc.x + bx * dist * cy + rx * side, this.foc.y + h + dist * Math.sin(pt), this.foc.z + bz * dist * cy + rz * side);
    // stay out of the ground, inside the tube
    r.project(c.x, c.z, S.s, _p); const g = r.ground(_p.s, _p.x, c.y + (r.inWave(_p.s) ? 3 : 0.4), _g); if (g.ok) { const min = g.y + (o.low ? 0.22 : 0.5); if (c.y < min) c.y = min; }
    if (r.inWave(_p.s) && _p.x < 1 && r.wave) { const R = r.wave.R(_p.s, r.waveT), lim = r.wave.x0 - R * 0.80; if (_p.x < lim) { r.at(_p.s, lim, c.y, c); } const top = r.waveBase + 0.82 * R * 1.72; if (c.y > top && !o.out) c.y = top; }
    if (r.kind === 'story' && c.y < 14) { const lx = _p.s > 228 && _p.s < 371 ? 7.2 : _p.s >= 371 && _p.s < 494 ? 9.4 : 0; if (lx && Math.abs(_p.x) > lx) r.at(_p.s, clamp(_p.x, -lx, lx), c.y, c); }
    this.shake = Math.max(0, this.shake - dt * 1.6); const sh = this.shake * this.shake * 0.10 * this.motion, t = S.time; const cam = this.cam; cam.position.copy(c); cam.position.x += Math.sin(t * 61) * sh; cam.position.y += Math.sin(t * 73 + 1) * sh;
    _t.set(this.foc.x + Math.sin(this.yaw) * (o.ahead ?? 1.6) * flat, this.foc.y + 0.95 + look * 0.62 + (o.lookY || 0) + this.slope * 1.4, this.foc.z - Math.cos(this.yaw) * (o.ahead ?? 1.6) * flat); if (o.target) _t.lerp(o.target, o.targetK ?? 1); cam.up.set(0, 1, 0); cam.lookAt(_t);
    this.roll = damp(this.roll, clamp(-S.lean * 0.16 * this.motion, -0.12, 0.12), 4, dt); cam.rotateZ(this.roll + (o.roll || 0) - this.swing * 0.07);
    const fv = fov + sp * 6 * m + bo * 14 + ov * 10; this.fov = f || o.hard ? fv : damp(this.fov, fv, 4 + bo * 5, dt); if (cam.fov !== this.fov) { cam.fov = this.fov; } cam.updateProjectionMatrix(); cam.updateMatrixWorld(); this.fresh = false;
  }
  vx(S, dt) { return S.air ? S.vel.x * dt : Math.sin(S.yaw) * S.v * dt; }
  vz(S, dt) { return S.air ? S.vel.z * dt : -Math.cos(S.yaw) * S.v * dt; }
}
const _k = [], _p = {}, _g = {}, _t = new THREE.Vector3();
