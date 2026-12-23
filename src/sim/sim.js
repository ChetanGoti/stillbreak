import * as THREE from 'three';
import { clamp, lerp, damp, sstep, wrapPi, TAU } from '../core/util.js';
import { TRICKS } from './tricks.js';

export const HZ = 120, DT = 1 / HZ, G = 9.81;
export const WHEEL_R = 0.265, WB = 0.97, SINK = 0.055;
/** Nitro: top speeds by surface, thrust, seconds in a full tank, share refilled per second. */
export const NITRO = { road: 45, water: 36, a: 28, burn: 3.6, rest: 0.045 };
export const DRIFT = { vmin: 7, grace: 1.1, max: 8 };
const pj = { s: 0, x: 0, th: 0 }, ga = {}, gb = {};

export const newInput = () => ({ steer: 0, pedal: 0, sprint: false, brake: 0, jump: false, manual: 0, trick: null, pulse: false, nitro: false, drift: false });

export class Sim {
  constructor(route) { this.p = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.fw = new THREE.Vector3(0, 0, -1); this.up = new THREE.Vector3(0, 1, 0); this.events = []; this.tank = 1; this.setRoute(route); }
  setRoute(route) { this.route = route; this.reset(route.start.s, route.start.x, 0); }

  emit(type, data = {}) { this.events.push({ type, t: this.time, s: this.s, x: this.x, p: this.p.clone(), v: this.v, ...data }); }

  reset(s, x, v) {
    const r = this.route, f = r.frame(s, {});
    this.time ??= 0; this.s = s; this.x = x; r.at(s, x, 0, this.p);
    const g = r.ground(s, x, 1e6, ga); this.p.y = g.ok ? g.y : 0;
    this.yaw = f.th; this.v = v; this.slip = 0; this.vy = 0; this.vel.set(0, 0, 0);
    this.steer = 0; this.yawRate = 0; this.lean = 0; this.bar = 0; this.comp = 0; this.compV = 0; this.crouch = 0; this.charge = 0; this.wasJump = false;
    this.mode = 'ride'; this.air = false; this.airT = 0; this.tLand = 0; this.fly = null; this.surf = g.surf; this.spinF = 0; this.spinR = 0; this.crank = this.crank || 0; this.crankV = 0; this.pedalling = 0; this.manual = 0;
    this.tricks = []; this.comboNames = []; this.roll = 0; this.tipT = 0; this.brokenT = 0; this.steerLock = true; this.grav = G; this.sink = 0; this.carve = 0;
    this.fw.set(f.fx, 0, f.fz); this.up.set(0, 1, 0); this.pose(1);
    this.burning = false; this.burnT = 0; this.boost = 0; this.kick = 0; this.boomed = false; this.driftOn = false; this.driftDir = 1; this.driftAng = 0; this.driftPts = 0; this.driftMul = 1; this.driftT = 0; this.driftIdle = 0; this.driftFlip = 0; this.driftEdge = false;
    this.lastSafe = r.checkpoint(s + 2); this.wake = this.wake || 0; this.final = false; this.sinceSpawn = 0;
  }

  get speed() { return this.air ? Math.hypot(this.vel.x, this.vel.z) : Math.abs(this.v); }

  step(inp) {
    const dt = DT; this.time += dt; this.sinceSpawn += dt; const r = this.route;
    r.waveT += dt * (r.kind === 'riptide' ? 1 : (r.inWave(this.s) ? 0.10 + 0.90 * clamp(this.speed / 9) : 0.04) + (this.final ? 0.9 : 0));
    if (this.steerLock && this.mode === 'ride' && (Math.abs(inp.steer) < 0.05 || this.sinceSpawn > 0.9)) this.steerLock = false; // a key still down from before the miss is ignored, but never for long
    const steerIn = this.steerLock ? 0 : inp.steer;
    this.wake = damp(this.wake, this.mode === 'broken' ? 0 : clamp(this.speed / 8), 3, dt);
    if (inp.pulse && !this.pulseHeld && this.mode === 'ride') { this.emit('pulse'); } this.pulseHeld = inp.pulse;

    this.stepNitro(dt, inp);
    if (this.mode === 'broken') { this.brokenT += dt; const k = 0.52 * Math.exp(-this.brokenT * 1.1); this.p.x += this.vel.x * k * dt; this.p.z += this.vel.z * k * dt; this.p.y -= Math.min(2.2, this.brokenT * 3.5) * dt; r.project(this.p.x, this.p.z, this.s, pj); this.s = pj.s; this.x = pj.x; if (this.brokenT >= 1.5) this.respawn(inp); return; }
    if (this.mode === 'tip') { this.stepTip(dt); return; }

    // trick requests
    // a press just before take-off is remembered, so timing is forgiving
    if (inp.drift && !this.air) this.lastTrick = inp.trick; // on a pad drift and tabletop share a button
    if (!inp.trick) this.lastTrick = null; else if (inp.trick !== this.lastTrick && this.requestTrick(inp.trick, inp.turns)) this.lastTrick = inp.trick;

    if (this.air) this.stepAir(dt, steerIn, inp); else this.stepGround(dt, steerIn, inp);
    this.stepTricks(dt);

    // wheels, crank, suspension
    const roll = this.air ? this.wv : this.v; this.wv = this.air ? this.wv * (1 - 0.12 * dt) : this.v;
    this.spinR += roll * (this.driftOn ? 0.3 : 1) * dt / WHEEL_R; this.spinF += roll * dt / WHEEL_R;
    const want = !this.air && inp.pedal > 0.1 && this.manual < 0.3 ? clamp(this.v / (WHEEL_R * 5.6), 0, 12.5) : 0;
    this.pedalling = damp(this.pedalling, want > 0 ? 1 : 0, 6, dt);
    if (want) this.crankV = damp(this.crankV, want, 8, dt); else { // settle on the nearest level-pedal position
      const lvl = Math.round((this.crank) / Math.PI) * Math.PI, e = lvl - this.crank; this.crankV = damp(this.crankV, clamp(e * 7, -4, 9), 10, dt); }
    this.crank += this.crankV * dt;
    this.compV += (-230 * this.comp - 21 * this.compV) * dt; this.comp = clamp(this.comp + this.compV * dt, -0.10, 0.36);
    this.sink = damp(this.sink, this.surf === 'water' && !this.air ? SINK + clamp(this.comp, 0, 0.3) * 0.28 : 0, 16, dt);
    this.pose(dt);
  }

  stepGround(dt, st, inp) {
    const r = this.route, water = this.surf === 'water', av = Math.abs(this.v);
    this.steer = damp(this.steer, st, 10, dt);
    const rip = water && r.kind === 'riptide'; this.carve = damp(this.carve || 0, rip && !this.driftOn && !this.burning ? Math.max(0, Math.abs(this.steer) - 0.55) / 0.45 : 0, 2.2, dt); // a held full turn digs the edge in and slows the bike
    const ymax = lerp(2.4, water ? 1.25 : 1.0, clamp(av / 17)) * clamp(av / 2.2) * (1 + (water ? 0.45 : 0.25) * (inp.brake || 0) + 0.25 * this.carve) * Math.min(1, 19 / Math.max(av, 1));
    const rel0 = wrapPi(this.yaw - pj.th); this.stepDrift(dt, st, inp);
    if (this.driftOn) { const e = Math.abs(rel0) > 1.6 ? wrapPi(rel0 - Math.PI) : rel0, lim = this.driftDir * lerp(0.08, 0.30, clamp(st * this.driftDir)); this.yawRate = damp(this.yawRate, clamp((lim - e) * 2.6, -1, 1) * ymax * 1.1, 9, dt); } // the frame swings far out, the line it travels bends only a little
    else { // at nitro speed the road's own bend is steered for the rider: hands off follows it, steering moves across it
      const fast = Math.max(this.burning ? 1 : 0, clamp((av - 19) / 4)); let help = 0; if (fast > 0 && Math.abs(rel0) < 1) { const la = r.frame(this.s + av * 0.14, _fr).th, off = 1 - clamp(Math.abs(this.steer) * 3); help = fast * (wrapPi(la - pj.th) / 0.14 + off * (-rel0 * 3.2 - clamp(this.x * 0.05, -0.12, 0.12) * (water ? 0 : 1))); }
      this.yawRate = damp(this.yawRate, this.steer * ymax + help, 11, dt); }
    this.yaw += this.yawRate * dt * (this.v < -0.1 ? -1 : 1);
    // speed: predictable targets, no surprise boosts
    const rel = Math.cos(this.yaw - pj.th);
    let target = inp.pedal > 0.05 ? (inp.sprint ? 18.2 : 12.5) * inp.pedal : 0;
    if (water) target = Math.max(target, rip ? (rel > 0.2 ? 13.5 : 5) : 10); if (rip) target = lerp(target, Math.min(target, 6.2), this.carve);
    if (this.driftOn) target *= 0.92; if (this.burning) target = this.vmax;
    if (inp.brake > 0.05) this.v = water && this.v > 0 ? Math.max(Math.min(this.v, rip ? 5 : 3.5), this.v - 12 * inp.brake * dt) : this.v > 0.2 ? Math.max(0, this.v - 15 * inp.brake * dt) : damp(this.v, inp.pedal ? 0 : -2.2, 3, dt);
    else if (this.v < target) this.v += Math.min(target - this.v, (this.burning ? NITRO.a : this.v < 6 ? 11 : 6.5) * dt);
    else this.v -= Math.min(this.v - target, ((target > 0 ? 2.6 : water ? 0.5 : 0.75) + 9 * this.carve + 5 * clamp((this.v - 19) / 6)) * dt);
    if (this.v < 0 && inp.pedal > 0) this.v += 10 * dt;
    // wave / slope pull
    if (water) this.slip += -G * 0.62 * (this.latSlope || 0) / Math.hypot(1, this.latSlope || 0) * dt; this.slip *= Math.exp(-(water ? 1.5 : 9) * dt);
    if (Math.abs(this.slopeF || 0) > 0.02) this.v -= clamp(this.slopeF, -0.6, 0.6) * G * (this.v < 2 && target === 0 ? 0.6 : 0.10) * dt;

    const fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = -fz, rz = fx, ox = this.p.x, oz = this.p.z;
    this.p.x += (fx * this.v + rx * this.slip) * dt; this.p.z += (fz * this.v + rz * this.slip) * dt;
    r.project(this.p.x, this.p.z, this.s, pj); this.collide(pj, dt); this.s = pj.s; this.x = pj.x;
    const g = r.ground(this.s, this.x, this.p.y + 0.25, ga);
    this.crouch = damp(this.crouch, inp.jump ? 1 : 0, inp.jump ? 9 : 14, dt); this.manual = damp(this.manual, Math.max(inp.manual || 0, this.kick * 0.85), this.kick > 0 ? 13 : 7, dt); if (this.boost > 0.05) this.crouch = Math.max(this.crouch, this.boost * 0.5);

    if (g.ok && g.seg.wave && this.route.wave.phiAt(this.s, this.x, r.waveT) > 1.12) { this.fail('lip', -1); return; }
    if (!g.ok) {
      const lip = this.lip(); const gapAhead = r.deckY(this.s) === null || lip;
      if (!gapAhead) { this.fail('edge', Math.sign(this.x) || 1); return; }
      this.takeoff(lip); return;
    }
    const yB = this.p.y + this.vy * dt - 0.5 * G * dt * dt, stick = water ? 0.12 : 0.03;
    // hop on release
    if (this.wasJump && !inp.jump) { const c = clamp(this.charge / 0.32); this.vy = Math.max(this.vy, 0) * 0.8 + 4.1 + 1.9 * c; this.charge = 0; this.wasJump = false; this.p.y = Math.max(this.p.y, g.y) + 0.01; this.emit('hop', { c, surf: this.surf }); if (water && (this.latSlope || 0) < -0.05) { const f = r.frame(this.s, _fr), m = Math.hypot(1, this.latSlope), out = Math.min(4.5, this.vy * -this.latSlope / m * 0.8), l = Math.sin(wrapPi(this.yaw - f.th)) * this.v; this.yaw += clamp((Math.max(l, out * 0.6) - l) / Math.max(6, this.v), 0, 0.5); } // push off along the water's normal, not into the face
      this.takeoff(null, true); return; }
    if (inp.jump) this.charge += dt; this.wasJump = inp.jump;
    if (yB > g.y + stick) { const l = this.lip(); this.p.y = Math.max(yB, g.y); this.takeoff(l); return; }
    const vyNow = clamp((g.y - this.p.y) / dt, -14, 14); this.vy = lerp(this.vy, vyNow, 0.4); this.p.y = g.y;
    if (g.surf !== this.surf) { this.emit('surface', { from: this.surf, to: g.surf }); if (g.surf === 'water' && this.surf !== 'water') { this.compV += 1.6; this.emit('splash', { k: 0.6 }); } this.surf = g.surf; }
    if (g.surf === 'canvas') this.bounce();
    this.lastSafe = r.checkpoint(this.s);
  }

  lip() { for (const l of this.route.lips) if (Math.abs(this.s - l.s) < 1.6 && this.v > 0 && Math.cos(this.yaw - pj.th) > 0) return l; return null; }

  takeoff(lip, hop) {
    if (lip) { this.v = Math.max(this.v, lip.v); this.vy = Math.max(this.vy, lip.vy); if (lip.final) { this.final = true; this.vy = clamp(this.vy, 9.4, 10.5); this.v = clamp(this.v, 15, 19); } }
    const fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw); this.vel.set(fx * this.v - fz * this.slip, this.vy, fz * this.v + fx * this.slip);
    this.air = true; this.airT = 0; this.wv = this.v; this.grav = this.final ? 2.35 : G; this.fromSurf = this.surf; this.steerAir = this.steerIn0 = this.steer; this.compV -= 0.9; this.charge = 0; this.wasJump = false; this.comboNames = [];
    this.predict(); if (this.v > 19 && !this.final) this.fitJump(); this.goodV = this.v; this.emit('takeoff', { hop: !!hop, surf: this.surf, vy: this.vy, tLand: this.tLand });
  }

  /** Ballistic look-ahead: when and on what slope will the tyres touch? */
  predict() {
    const h = 1 / 30, r = this.route; let x = this.p.x, y = this.p.y, z = this.p.z, vy = this.vel.y, s = this.s; const o = _o; this.landSlope = 0; this.landLat = 0; this.landOk = false; this.landSafe = false;
    for (let t = h; t < 9; t += h) {
      const py = y; x += this.vel.x * h; z += this.vel.z * h; y += vy * h - 0.5 * this.grav * h * h; vy -= this.grav * h; r.project(x, z, s, o); s = o.s;
      const g = r.ground(s, o.x, py + 0.05, gb);
      if (g.ok && y <= g.y && vy < 0) { const e = r.ground(s + 0.6, o.x, g.y + 0.5, gc), y1 = e.ok ? e.y : g.y, l = r.ground(s, o.x + 0.3, g.y + 0.6, gc), yl = l.ok ? l.y : g.y; this.tLand = t - h * clamp((g.y - y) / Math.max(1e-3, py - y)); this.landSlope = clamp((y1 - g.y) / 0.6, -0.9, 0.9); this.landLat = clamp((yl - g.y) / 0.3, -1.2, 0.6); this.landOk = g.surf !== 'canvas'; const f = r.frame(s, _fp), lat = this.vel.x * -f.fz + this.vel.z * f.fx; this.landSafe = this.landOk && (g.seg.wall || Math.abs(o.x + lat * 0.3) < g.hw - 0.7); return; }
    }
    this.tLand = 9;
  }

  /** At nitro speed a ramp can throw the bike past everything. Keep as much of the jump as still comes down on the route. */
  fitJump() {
    const v = this.v, vy = this.vel.y, k = 1 / v, vx = this.vel.x * k, vz = this.vel.z * k; for (let u = v; u > 15; u -= 2.5) for (const h of [1, 0.75, 0.5, 0.25]) { this.vel.set(vx * u, vy > 0 ? vy * h : vy, vz * u); this.predict(); if (this.landSafe) { this.v = this.wv = u; this.vy = this.vel.y; return; } }
    this.vel.set(vx * 17, vy, vz * 17); this.v = this.wv = 17; this.predict();
  }

  // ---- nitro ---------------------------------------------------------------
  get vmax() { return this.surf === 'water' ? NITRO.water : NITRO.road; }
  stepNitro(dt, inp) {
    const want = !!inp.nitro && this.mode === 'ride';
    if (want && !this.nitroHeld && !this.burning) { if (this.tank >= 0.12) { this.burning = true; this.burnT = 0; this.boomed = false; this.kick = 1; if (!this.air) this.v = Math.max(this.v, Math.min(this.v + 5, this.vmax)); this.emit('nitro', { k: this.tank, fresh: this.time - (this.lastBurn ?? -9) > 2.5 }); } else this.emit('nitroEmpty'); }
    this.nitroHeld = !!inp.nitro;
    if (this.burning) { this.burnT += dt; this.tank = Math.max(0, this.tank - dt / NITRO.burn); if (!this.boomed && this.speed > this.vmax * 0.9) { this.boomed = true; this.emit('boom'); } if (!want || this.tank <= 0) { this.burning = false; this.lastBurn = this.time; this.emit('nitroEnd', { empty: this.tank <= 0 }); } }
    else if (this.mode === 'ride') this.fill(NITRO.rest * dt);
    this.boost = damp(this.boost, this.burning ? 1 : 0, this.burning ? 9 : 2.6, dt); this.kick = Math.max(0, this.kick - dt / 0.5);
  }
  fill(k) { const was = this.tank; this.tank = Math.min(1, was + k); if (was < 1 && this.tank >= 1) this.emit('nitroFull'); }

  // ---- drift ---------------------------------------------------------------
  /** `yaw` stays the direction of travel; `driftAng` is how far the frame points into the turn. Points wait until the slide ends safely. */
  stepDrift(dt, st, inp) {
    const sp = Math.abs(this.v);
    if (!this.driftOn && inp.drift && Math.abs(st) > 0.25 && this.v > DRIFT.vmin) { this.driftOn = true; this.driftDir = Math.sign(st); this.driftFlip = 0; this.emit('drift', { dir: this.driftDir, chain: this.driftPts > 0 }); }
    if (this.driftOn && (!inp.drift || this.v < 4.5)) { this.driftOn = false; this.driftIdle = 0; }
    if (this.driftOn) {
      const k = st * this.driftDir; this.driftFlip = k < -0.5 ? this.driftFlip + dt : 0; const up = () => { this.driftMul = Math.min(DRIFT.max, this.driftMul + 1); };
      if (this.driftFlip > 0.12) { this.driftDir *= -1; this.driftFlip = 0; if (Math.abs(this.driftAng) > 0.3) up(); this.emit('driftSwitch', { dir: this.driftDir, mul: this.driftMul }); }
      this.driftAng = damp(this.driftAng, this.driftDir * (0.50 + 0.36 * clamp(st * this.driftDir)) * clamp(sp / 9, 0.4, 1), 6.5, dt); const a = Math.abs(this.driftAng), g = ga.seg;
      this.driftEdge = !!g && !g.wall && g.hw - Math.abs(this.x) < 1.3;
      if (a > 0.2) { const t0 = this.driftT; this.driftT += dt; if (Math.floor(this.driftT / 1.2) > Math.floor(t0 / 1.2)) { up(); this.emit('driftUp', { mul: this.driftMul }); } this.driftPts += a * 57.3 * sp * 0.35 * this.driftMul * (this.driftEdge ? 2 : 1) * dt; this.fill(0.26 * a / 0.8 * dt); }
      this.driftIdle = 0;
    } else { this.driftAng = damp(this.driftAng, 0, 8, dt); this.driftEdge = false; if (this.driftPts > 0) { this.driftIdle += dt; if (this.driftIdle > DRIFT.grace) { this.emit('driftBank', { pts: Math.round(this.driftPts), mul: this.driftMul }); this.driftPts = 0; this.driftMul = 1; this.driftT = 0; } } }
  }
  loseDrift() { if (this.driftPts > 0) this.emit('driftLost', { pts: Math.round(this.driftPts) }); this.driftPts = 0; this.driftMul = 1; this.driftT = 0; this.driftOn = false; }

  stepAir(dt, st, inp) {
    this.airT += dt; this.steer = damp(this.steer, st, 8, dt); this.yawRate = damp(this.yawRate, this.steer * 0.32, 5, dt); this.slip = 0;
    if (!this.final) { const a = this.yawRate * dt, c = Math.cos(a), s = Math.sin(a), vx = this.vel.x, vz = this.vel.z; this.vel.x = vx * c - vz * s; this.vel.z = vx * s + vz * c; this.yaw += a; }
    this.vel.y -= this.grav * dt; this.p.x += this.vel.x * dt; this.p.y += this.vel.y * dt; this.p.z += this.vel.z * dt;
    this.driftOn = false; this.driftAng = damp(this.driftAng, 0, 7, dt);
    if (this.burning && !this.final && this.landSafe && this.tLand > 0.25) { const v = Math.hypot(this.vel.x, this.vel.z), k = Math.min(this.vmax, v + 14 * dt) / Math.max(1, v); if (k > 1) { this.vel.x *= k; this.vel.z *= k; } }
    const r = this.route; r.project(this.p.x, this.p.z, this.s, pj); this.collide(pj, dt); this.s = pj.s; this.x = pj.x; this.v = Math.hypot(this.vel.x, this.vel.z);
    // thrust never carries the bike past its landing
    if ((this._pc = (this._pc || 0) + 1) % 6 === 0) { this.predict(); if (this.burning && !this.final) { if (this.landSafe) this.goodV = this.v; else if (this.v > this.goodV) { const k = this.goodV / this.v; this.vel.x *= k; this.vel.z *= k; this.v = this.goodV; this.predict(); } } } else this.tLand = Math.max(0, this.tLand - dt);
    // fresh steering press with enough air = 360
    if (Math.abs(st) > 0.8 && Math.abs(this._ps || 0) < 0.4 && this.airT > 0.05 && inp.airSpin !== false) this.requestTrick(st > 0 ? 'spinR' : 'spinL'); this._ps = st;
    this.crouch = damp(this.crouch, 0, 8, dt); this.manual = damp(this.manual, 0, 6, dt);
    if (this.final) { if (this.airT > 9.5 && this.airT - DT <= 9.5) this.emit('finale'); return; }
    const g = r.ground(this.s, this.x, this.p.y + 0.55 - this.vel.y * dt, ga);
    if (g.ok && this.p.y <= g.y) { this.land(g); return; }
    const dy = r.deckY(this.s); let deck = dy; if (deck === null) deck = Math.min(r.deckY(this.s - 12) ?? 1e9, r.deckY(this.s + 14) ?? 1e9);
    if (!g.ok && deck < 1e8 && this.p.y < deck - 2.4) this.shatter('miss');
  }

  land(g) {
    const water = g.surf === 'water'; const vn = -this.vel.y + this.v * this.landSlope; this.p.y = g.y; this.air = false;
    const im = clamp(vn / 12); if (g.surf === 'canvas') { this.surf = 'canvas'; this.bounce(); return; }
    if (g.seg.wave && this.route.wave.phiAt(this.s, this.x, this.route.waveT) > 1.12) { this.fail('lip', -1); return; }
    this.compV += 1.1 + im * 3.6; this.vy = clamp(this.v * this.landSlope, -8, 8); this.surf = g.surf; this.slip = 0;
    this.emit('land', { k: im, surf: g.surf, air: this.airT, names: this.comboNames.slice(), water }); this.fill(this.comboNames.reduce((a, n) => a + (/Double|720/.test(n) ? 0.34 : 0.22), 0)); if (water) this.emit('splash', { k: 0.5 + im }); this.comboNames = []; this.airT = 0; this.tricks = [];
  }

  /** Awnings under the rooftop gaps throw the rider on towards the next roof. */
  bounce() {
    const r = this.route, to = this.s < 120 ? 108 : 176, T = 1.75, ty = r.deckY(to), ds = Math.max(8, to - this.s); const f = r.frame(this.s, {}); this.yaw = f.th; this.v = ds / T; this.vy = (ty + 0.2 - this.p.y + 0.5 * G * T * T) / T; this.compV += 3;
    this.emit('bounce'); this.p.y += 0.05; const x = this.x; this.takeoff(null); const tx = -x / T * 0.8; this.vel.x += -f.fz * tx; this.vel.z += f.fx * tx;
  }

  collide(o, dt) {
    const r = this.route, g = r.segs ? r.segs.find((e) => e.wall && o.s >= e.s0 && o.s <= e.s1 && this.p.y < 13) : null;
    const push = (nx, depth) => { // nx lateral normal
      const f = r.frame(o.s, _fr); o.x += nx * depth; r.at(o.s, o.x, this.p.y, this.p);
      const rel = wrapPi(this.yaw - f.th), into = -Math.sin(rel) * nx * Math.cos(0); if (into > 0) { this.yaw = f.th + rel * (1 - Math.min(1, 14 * dt)); this.v *= 1 - 0.9 * into * dt * 8; this.slip = 0; if (this.air) { const sp = this.v; this.vel.x = Math.sin(this.yaw) * sp; this.vel.z = -Math.cos(this.yaw) * sp; } if (!this._sc || this.time - this._sc > 0.35) { this._sc = this.time; this.emit('scrape', { k: into }); } } };
    if (g) { const lim = g.hw - 0.35; if (Math.abs(o.x) > lim) push(-Math.sign(o.x), Math.abs(o.x) - lim); }
    for (const c of r.near(o.s)) {
      if (this.p.y > (c.y ?? this.p.y) + c.h || this.p.y < (c.y ?? this.p.y) - 2) continue; const ds = o.s - c.s, dx = o.x - c.x, d = Math.hypot(ds, dx), R = c.r + 0.32;
      if (d < R) { const nx = dx / (d || 1), ns = ds / (d || 1), f = r.frame(o.s, _fr), rel = wrapPi(this.yaw - f.th), into = -(Math.cos(rel) * ns + Math.sin(rel) * nx) * Math.abs(this.v);
        if (into > 9.5) { this.shatter('hit'); return; } o.s += ns * (R - d); o.x += nx * (R - d); r.at(o.s, o.x, this.p.y, this.p); if (into > 0) { const sg = Math.sign(nx) || 1; this.yaw += sg * Math.min(0.5, into * 0.06) * 0.6; this.v *= 0.94; if (!this._sc || this.time - this._sc > 0.3) { this._sc = this.time; this.emit('scrape', { k: into / 9 }); } } }
    }
  }

  // ---- failure -------------------------------------------------------------
  fail(kind, side) { this.loseDrift(); this.mode = 'tip'; this.tipKind = kind; this.tipSide = side; this.tipT = 0; const fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw); this.vel.set(fx * this.v - fz * this.slip, kind === 'lip' ? 1.2 : Math.min(this.vy, 1), fz * this.v + fx * this.slip); if (kind === 'lip') { // peel off the face: drop the speed that points into the wall, leave along its normal
      const f = this.route.frame(this.s, _fr), rx = -f.fz, rz = f.fx, l = this.vel.x * rx + this.vel.z * rz, out = Math.max(l, 3.0) - l; this.vel.x += rx * out; this.vel.z += rz * out; this.vel.y = 1.5; }
    this.wv = this.v; this.air = true; this.tricks = []; this.emit('tip', { kind, side }); }
  stepTip(dt) {
    this.tipT += dt; const lip = this.tipKind === 'lip'; const r = this.route; this.vel.y -= G * dt; if (lip) { const f = r.frame(this.s, _fr); this.vel.x += -f.fz * 9 * dt; this.vel.z += f.fx * 9 * dt; }
    this.p.addScaledVector(this.vel, dt); r.project(this.p.x, this.p.z, this.s, pj); this.s = pj.s; this.x = pj.x;
    this.roll += (lip ? 1 : this.tipSide) * (1.2 + this.tipT * 7.5) * dt; this.spinF += this.wv * dt / WHEEL_R; this.spinR += this.wv * dt / WHEEL_R; this.sink = 0; this.pose(dt);
    const g = r.ground(this.s, this.x, this.p.y + 1, ga); const T = r.kind === 'riptide' ? 0.55 : 0.46;
    if (this.tipT > T || (this.tipT > 0.3 && g.ok && this.p.y < g.y - 0.1)) this.shatter('edge');
  }
  shatter(kind) { this.loseDrift(); this.mode = 'broken'; this.brokenT = 0; if (!this.air) { const fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw); this.vel.set(fx * this.v, 0, fz * this.v); } this.crashS = this.s; this.emit('shatter', { kind, vel: this.vel.clone() }); }
  respawn(inp) {
    const c = this.route.kind === 'riptide' ? this.route.checkpoint(this.crashS) : this.lastSafe; const v = this.route.kind === 'riptide' && this.route.inWave(c.s) ? 13.5 : inp.pedal > 0.05 ? 10 : 0;
    this.reset(c.s, c.x, v); this.tank = Math.max(this.tank, 0.4); this.steerLock = true; this.emit('respawn');
  }

  // ---- tricks --------------------------------------------------------------
  requestTrick(name, turns) {
    const T = TRICKS[name]; if (!T) return false; if (!this.air || this.mode !== 'ride') { return false; }
    if (this.tricks.some((k) => k.def.ch === T.ch)) return false; const room = (this.final ? 6.5 : this.tLand) - 0.10; const n = turns || (T.auto && room > T.dur * 2.1 ? 2 : 1); const dur = Math.min(T.dur * (n > 1 ? n * 0.82 : 1), room);
    if (dur < T.min * n) return false; this.tricks.push({ name, def: T, t: 0, dur, turns: n }); this.comboNames.push((n > 1 ? (T.spin ? '' : 'Double ') : '') + (T.spin ? (T.label === 'Spin' ? 360 * n : T.label) : T.label)); this.emit('trick', { name, label: T.label, dur }); return true;
  }
  stepTricks(dt) {
    const left = this.air ? (this.final ? 9 : this.tLand - 0.06) : 0.02;
    for (const k of this.tricks) { const rem = k.dur - k.t; k.t += dt * (rem > left ? clamp(rem / Math.max(left, 0.02), 1, 4) : 1); }
    this.tricks = this.tricks.filter((k) => k.t < k.dur);
  }
  /** Sum the active trick channels into a pose the rig understands. */
  trickPose(o) {
    o.flip = 0; o.spin = 0; o.bars = 0; o.whip = 0; o.poses = o.poses || {}; for (const k in o.poses) o.poses[k] = 0;
    for (const k of this.tricks) { const u = clamp(k.t / k.dur), e = k.def; if (e.ch === 'flip' || e.ch === 'spin' || e.ch === 'bars' || e.ch === 'whip') o[e.ch] += e.dir * TAU * k.turns * rot(u); if (e.pose) o.poses[e.pose] = Math.max(o.poses[e.pose] || 0, sstep(0, 0.32, u) * (1 - sstep(0.66, 1, u))); if (e.ch === 'flip') o.poses.tuck = Math.max(o.poses.tuck || 0, sstep(0, 0.2, u) * (1 - sstep(0.74, 0.98, u))); }
    return o;
  }

  // ---- attitude ------------------------------------------------------------
  pose(dt) {
    const r = this.route, yb = this.yaw + this.driftAng, fx = Math.sin(yb), fz = -Math.cos(yb), rx = -fz, rz = fx;
    if (!this.air) {
      const c = Math.cos(yb - pj.th), sn = Math.sin(yb - pj.th), h = WB / 2, y = this.p.y;
      const sm = (a, b) => { const g = r.ground(this.s + a * c - b * sn, this.x + a * sn + b * c, y + 0.6, gb); return g.ok && g.y > y - 0.9 ? g.y : y; };
      const yf = sm(h, 0), yr = sm(-h, 0), yl = sm(0, -0.28), yR = sm(0, 0.28); this.slopeF = (yf - yr) / WB; this.latSlope = (yR - yl) / 0.56; this.yMid = (yf + yr) / 2;
      this.tgtF = this.slopeF; this.tgtL = this.latSlope;
    } else if (this.mode === 'tip') { this.tgtF = clamp(this.vel.y / Math.max(6, this.v), -0.6, 0.3); }
    else { const w = this.final ? 0 : sstep(0.75, 0.12, this.tLand); const climb = clamp(this.vel.y / Math.max(8, this.v), -0.34, 0.45) * 0.75; this.tgtF = lerp(climb, this.landSlope || 0, w); this.tgtL = lerp(0, this.landLat || 0, w); }
    const k = dt >= 1 ? 1 : 1 - Math.exp(-(this.air ? 7 : 26) * dt); this.aF = lerp(this.aF || 0, this.tgtF || 0, k); this.aL = lerp(this.aL || 0, this.tgtL || 0, k); if (dt >= 1) { this.aF = this.tgtF || 0; this.aL = this.tgtL || 0; }
    const ln = this.air ? clamp(this.steer * 0.16, -0.3, 0.3) : clamp(Math.atan(this.v * this.yawRate / G) * 0.86 + this.driftAng * 0.38, -0.78, 0.78); this.lean = damp(this.lean, ln, 9, dt >= 1 ? 1 : dt);
    this.bar = damp(this.bar, this.air ? this.steer * 0.12 : -this.driftAng * 0.72 + this.steer * (this.driftOn ? 0.1 : 1) * lerp(0.55, 0.13, clamp(Math.abs(this.v) / 12)), 12, dt >= 1 ? 1 : dt);
    const F = _a.set(fx, this.aF, fz).normalize(), R = _b.set(rx, this.aL, rz); R.addScaledVector(F, -R.dot(F)).normalize(); const U = _c.crossVectors(R, F).normalize(); _m.makeBasis(R, U, _d.copy(F).negate()); this.q.setFromRotationMatrix(_m); this.fw.copy(F); this.up.copy(U);
    _q.setFromAxisAngle(_z, -(this.lean + this.roll)); this.q.multiply(_q); if (this.manual > 0.001) { _q.setFromAxisAngle(_xAxis, this.manual * 0.36); this.q.multiply(_q); }
  }
}
const rot = (u) => { const e = u * u * (3 - 2 * u); return lerp(u, e, 0.72); };
const _fp = {}, _o = {}, gc = {}, _fr = {}, _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _xAxis = new THREE.Vector3(1, 0, 0), _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
