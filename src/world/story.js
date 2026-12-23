import * as THREE from 'three';
import { TAU, lerp, clamp, sstep, damp, rng } from '../core/util.js';
import { Kit } from '../core/kit.js';
import { G, SUN, awakeAt } from '../core/globals.js';
import { sea, giantWave, RideWave, wetFloor } from './water.js';
import { buildGardens, buildExpress, buildLeviathan, buildHarbor, buildCity } from './outer.js';
import { buildAvenue } from './avenue.js';
import { buildCathedral } from './cathedral.js';
import { Whale, Shoal } from './life.js';
import * as MC from './machines.js';
import * as PR from './props.js';

const _box = new Map(), _bb = new THREE.Box3(), _eye = new THREE.Vector3();
/** Objects hanging in stopped time. They keep their momentum but only move while awake. */
export class Suspended {
  constructor(group) { this.group = group; this.items = []; this.protos = new Map(); }
  proto(name, make, mats) { let p = this.protos.get(name); if (!p) { const k = new Kit(); make(k); p = k.build(mats, { name }); this.protos.set(name, p); } return p; }
  add(name, make, mats, pos, rot = [0, 0, 0], o = {}) { const g = this.proto(name, make, mats).clone(); g.position.set(...pos); g.rotation.set(rot[0], rot[1], rot[2], 'YXZ'); this.group.add(g); g.updateMatrixWorld(true); const it = { g, home: g.position.clone(), hq: g.quaternion.clone(), v: new THREE.Vector3(...(o.vel || [0, 0, 0])), v0: new THREE.Vector3(...(o.vel || [0, 0, 0])), w: new THREE.Vector3((Math.sin(pos[2]) * 0.5) * (o.spin ?? 0.5), Math.cos(pos[2] * 1.7) * (o.spin ?? 0.5), Math.sin(pos[0] * 2 + pos[2]) * (o.spin ?? 0.5)), grav: o.grav ?? 0.55, floor: o.floor ?? 0, h: o.h ?? 0.3, r: o.r ?? 1, a: 0, moved: false, push: o.push ?? 1, name, lim: o.lim, hits: 0 }; this.items.push(it); return it; }
  /** Never show the world from inside something: whatever the camera is in goes away until it is out again. */
  clear(eye) { for (const it of this.items) { const g = it.g; if (!g.visible || g.position.distanceToSquared(eye) > 100) continue; let b = _box.get(it.name); if (!b) { const p = this.protos.get(it.name); b = new THREE.Box3(); p.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); b.union(_bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrix)); } }); _box.set(it.name, b.expandByScalar(0.45)); } g.updateMatrixWorld(); if (b.containsPoint(g.worldToLocal(_eye.copy(eye)))) g.visible = false; } }
  update(dt, app) {
    const S = app.sim, rp = app.rp; for (const it of this.items) { const p = it.g.position; const dx = p.x - rp.x, dy = p.y - rp.y, dz = p.z - rp.z, d2 = dx * dx + dy * dy + dz * dz; it.g.visible = d2 < (it.far || 420) ** 2; if (d2 > 14400) { if (it.moved && d2 > 32400) { p.copy(it.home); it.g.quaternion.copy(it.hq); it.v.copy(it.v0); it.moved = false; it.hits = 0; } continue; } const a = awakeAt(p); it.a = a; if (a < 0.003) continue; it.moved = true; const t = dt * a, d = Math.sqrt(d2);
      if (it.push && d < 5 + it.r) { const f = (1 - d / (5 + it.r)) * S.speed * 0.45 * it.push * dt; it.v.x += dx / d * f; it.v.z += dz / d * f; it.v.y += Math.max(0.1, dy / d) * f * 0.6; }
      it.v.y -= 9.81 * it.grav * t; if (it.lim && p.distanceTo(it.home) > it.lim) it.v.multiplyScalar(Math.exp(-3 * t)); p.addScaledVector(it.v, t); if (p.y < it.floor + it.h) { p.y = it.floor + it.h; if (it.v.y < -1.2) { S.emit('thud', { k: clamp(-it.v.y / 8), at: p.clone(), big: it.r > 1.2 }); } it.v.y = Math.abs(it.v.y) * 0.24; it.v.x *= 0.7; it.v.z *= 0.7; it.w.multiplyScalar(0.55); if (it.v.y < 0.3) it.v.y = 0; } _q.setFromAxisAngle(_v.copy(it.w).normalize(), it.w.length() * t); it.g.quaternion.premultiply(_q); }
  }
}
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _p = new THREE.Vector3(), _m = new THREE.Matrix4();

export class StoryWorld {
  constructor(app) {
    this.app = app; const r = (this.route = app.route.story), T = app.T, mats = app.mats; this.mats = mats; this.group = new THREE.Group(); this.k = new Kit(); this.R = rng(1847); this.lamps = []; this.hangs = []; this.clocks = []; this.susp = new Suspended(this.group); this.whales = []; this.shoals = [];
    this.sea = sea(); this.giant = giantWave(r); this.ride = new RideWave(r, { story: true }); this.group.add(this.sea, this.giant, this.ride.group);
    const refl = app.gfx.refl; this.street = wetFloor(T, refl, { map: mats.paving.map, normalMap: mats.paving.normalMap, dry: 1, name: 'street' }); this.nave = wetFloor(T, refl, { map: mats.paving.map, normalMap: mats.paving.normalMap, dry: 0.25, tint: '#e0d2b4', film: 1, name: 'nave' });
    this.section('gardens', () => buildGardens(this)); this.section('avenue', () => buildAvenue(this)); this.section('cathedral', () => buildCathedral(this, T, mats)); this.section('express', () => buildExpress(this)); this.section('leviathan', () => buildLeviathan(this)); this.section('harbor', () => buildHarbor(this)); this.section('city', () => buildCity(this), false);
    const fk = new Kit(); fk.quad(this.street, [-5.6, 0, -222], [5.6, 0, -222], [5.6, 0, -373], [-5.6, 0, -373], {}); fk.quad(this.nave, [-10.9, 0, -373], [10.9, 0, -373], [10.9, 0, -496], [-10.9, 0, -496], {}); fk.quad(this.street, [-9, 0.005, -371], [9, 0.005, -371], [9, 0.005, -373.4], [-9, 0.005, -373.4], {}); this.floor = fk.build(mats, { cast: false, name: 'floor' }); this.group.add(this.floor);
    this.hideInReflection = [this.sea, this.ride.group, this.floor]; this.dress(T, mats); this.secondHands(); this.lights = [0, 1, 2].map(() => { const l = new THREE.PointLight('#ffb06a', 0, 15, 1.7); this.group.add(l); return l; });
  }
  section(name, fn, cast = true) { fn(); const g = this.k.build(this.mats, { name, cast }); this.group.add(g); this[name] = g; }
  float(name, make, pos, rot, o) { return this.susp.add(name, make, this.mats, pos, rot, o); }
  hang(name, make, pos, o) { const g = this.susp.proto(name, make, this.mats).clone(); g.position.set(...pos); this.group.add(g); const h = { g, ...o, t: Math.PI / 2, name, e: 1 }; this.hangs.push(h); this.swing(h); return h; }
  swing(h) { const a = h.amp * h.e * Math.sin(h.t); h.g.quaternion.setFromAxisAngle(_v.set(Math.cos(h.dir), 0, Math.sin(h.dir)), a); }
  takeClocks() { for (const c of this.k.clocks || []) this.clocks.push(c); this.k.clocks = []; }
  at(s, x, y) { const p = this.route.at(s, x, y, {}); return [p.x, p.y, p.z]; }
  th(s) { return -this.route.frame(s, {}).th; }

  secondHands() { // one instanced set so every clock ticks together, once
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.012, -0.16, 0, 0.012, -0.16, 0, 0.007, 0.80, 0, -0.007, 0.80, 0, -0.03, -0.18, 0, 0.03, -0.18, 0, 0.03, -0.10, 0, -0.03, -0.10, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(8).fill([0, 0, 1]).flat(), 3)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]); this.hands = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#8a2a14', roughness: 0.5, side: THREE.DoubleSide }), this.clocks.length); this.hands.frustumCulled = false; this.tickClocks(3); this.group.add(this.hands); }
  tickClocks(sec) { this.sec = sec; this.clocks.forEach((c, i) => { _m.copy(c.m).multiply(new THREE.Matrix4().makeTranslation(...c.p)).multiply(new THREE.Matrix4().makeRotationZ(-sec / 60 * TAU)).multiply(new THREE.Matrix4().makeScale(c.R, c.R, 1)); this.hands.setMatrixAt(i, _m); }); this.hands.instanceMatrix.needsUpdate = true; }

  dress(T, mats) {
    const R = rng(77), A = (s, x, y) => this.at(s, x, y), F = (...a) => this.float(...a);
    const cars = [['carA', '#cfe0d4', '#efe7d6'], ['carB', '#e6d6a8', '#efe7d6'], ['carC', '#5f8f90', '#e9dcc0']], mk = (c) => (k) => MC.car(k, c[1], c[2]);
    // hanging traffic over the avenue
    [[246, -3.4, 5.6, 0.5, -0.5], [258, 3.2, 4.8, -0.35, 0.9], [271, -2.6, 7.6, 0.8, 0.3], [283, 3.9, 6.2, -0.6, -0.4], [304, -3.8, 5.0, 0.3, 1.4], [318, 2.8, 7.2, 0.5, -0.9], [331, -2.9, 6.0, -0.7, 0.5], [349, 3.5, 5.2, 0.4, 0.2], [357, -3.2, 7.4, 0.9, -0.6]].forEach(([s, x, y, p, z], i) => { const c = cars[i % 3]; F(c[0], mk(c), A(s, x, y), [p, R() * 6, z], { floor: 0, h: 0.35, r: 1.9, grav: 0.5, spin: 0.7, push: 0.25 }); });
    for (const [s, x, y] of [[238, 2.6, 3.4], [277, -4.4, 3.2], [312, 4.4, 3.8], [342, -4.3, 3.0], [128, -9.6, 37]]) F('scooter', (k) => MC.scooter(k), A(s, x, y), [0.6, R() * 6, 0.5], { floor: s < 200 ? 20 : 0.02, h: 0.25, r: 0.9, spin: 1.2 });
    this.tram = F('tram', (k) => MC.tram(k, T, mats), A(296, 5.2, 5.4), [0.07, Math.PI / 2 - 0.22, 0.15], { vel: [-3.4, 0.25, 0.1], grav: 0.015, floor: 3.2, h: 0, r: 3, spin: 0.03, push: 0, lim: 10 });
    const cc = ['#7a5638', '#56706a', '#a98a58', '#3f5560', '#8f6a4a']; for (let i = 0; i < 34; i++) { const s = R.range(232, 368), x = R.range(1.6, 6.8) * R.sign(), c = i % 5; F('case' + c, (k) => MC.suitcase(k, cc[c], 0, -0.2, 0), A(s, x, R.range(0.7, 4.2)), [R() * 6, R() * 6, R() * 6], { floor: 0, h: 0.2, r: 0.35, spin: 1.6, push: 1.4 }); }
    for (let i = 0; i < 24; i++) { const s = R.range(236, 366), x = R.range(3.2, 7.2) * R.sign(); F('chair', (k) => PR.chair(k), A(s, x, R.range(0.5, 3.4)), [R() * 6, R() * 6, R() * 6], { floor: 0.05, h: 0.25, r: 0.4, spin: 1.8, push: 1.5 }); } for (let i = 0; i < 5; i++) F('table', (k) => PR.table(k), A(R.range(240, 360), R.range(3.4, 6) * R.sign(), R.range(1, 3)), [R() * 6, R() * 6, R() * 6], { floor: 0.05, h: 0.3, r: 0.5, spin: 1.1 }); for (let i = 0; i < 4; i++) F('parasol' + (i % 2), (k) => PR.parasol(k, '#efe5cc', i % 2 ? '#4f8a84' : '#c8a968', 1.4, 2.3), A(R.range(240, 360), R.range(3.5, 6) * R.sign(), R.range(2, 5)), [R.range(-1, 1), R() * 6, R.range(-1, 1)], { floor: 0, h: 0.4, r: 0.8, spin: 0.6, grav: 0.2 });
    // gardens
    for (let i = 0; i < 16; i++) { const s = R.range(4, 150), x = R.range(2.6, 6) * R.sign(), y = (this.route.deckY(s) ?? 36) + R.range(0.7, 3); F(i % 3 ? 'chair' : 'case' + (i % 5), null, A(s, x, y), [R() * 6, R() * 6, R() * 6], { floor: (this.route.deckY(s) ?? 20), h: 0.25, r: 0.4, spin: 1.5, push: 1.4 }); } for (let i = 0; i < 12; i++) { const s = R.range(80, 98) + (i > 7 ? 70 : 0), x = R.range(3, 9) * R.sign(); F('pot', (k) => { PR.planter(k, 0.5, 0.4, 0.5, rng(4), 'herb'); }, A(s, x, (i > 7 ? 30 : 42) + R.range(-3, 4)), [R.range(-0.6, 0.6), R() * 6, R.range(-0.6, 0.6)], { floor: 0, h: 0.2, r: 0.4, spin: 0.9 }); }
    // the express, uncoupled in mid-air
    [[597, 7.2, 30.8, 0.10, 0.10, 0.16, 0], [612, -8.6, 35.5, -0.30, 0.32, -0.22, 1], [628, 6.8, 36.0, 0.42, -0.20, 0.35, 0], [650, -6.6, 31.0, 0.12, -0.10, -0.30, 1], [668, 7.4, 34.2, -0.24, 0.24, 0.5, 0], [684, -9.5, 39, 0.5, 0.5, 0.1, 0]].forEach(([s, x, y, p, h, z, b]) => F(b ? 'carriageB' : 'carriage', (k) => MC.carriage(k, rng(5), { broken: !!b }), A(s, x, y), [p, this.th(s) + h, z], { floor: y - 5, h: 0, r: 3, grav: 0.05, spin: 0.06, push: 0, lim: 4 }));
    for (let i = 0; i < 14; i++) { const s = R.range(585, 690), x = R.range(3.4, 7) * R.sign(); F('case' + (i % 5), null, A(s, x, 28 + R.range(0.6, 5)), [R() * 6, R() * 6, R() * 6], { floor: 0, h: 0, r: 0.4, spin: 1.2 }); }
    for (let i = 0; i < 5; i++) { const s = 700 + i * 34, x = (i % 2 ? 1 : -1) * R.range(16, 30); F('boat', (k) => MC.boat(k, rng(3), { pilot: true }), A(s, x, (i > 1 ? 30 : 22) + R.range(-6, 8)), [R.range(-0.5, 0.5), R() * 6, R.range(-0.4, 0.4)], { floor: -1.4, h: 0.6, r: 3, grav: 0.12, spin: 0.12, push: 0 }); }
    // ships: one hung against the wall, one inverted over the harbour
    const sk = new Kit(); MC.cargoShip(sk, rng(12), 'AURELIA MARU'); const ship = sk.build(mats, { name: 'ship' }); this.ship1 = ship; ship.position.set(...A(318, -168, 74)); ship.rotation.set(0.36, -1.12, 0.26, 'YXZ'); ship.scale.setScalar(1.05); this.group.add(ship);
    this.ship2 = ship.clone(); this.ship2.scale.setScalar(1.12); this.ship2.position.set(...A(900, -6, 132)); this.ship2.rotation.set(0.07, this.th(900) - Math.PI / 2 + 0.20, Math.PI + 0.10, 'YXZ'); this.group.add(this.ship2);
    const ak = new Kit(); MC.airliner(ak); this.plane = ak.build(mats, { name: 'plane' }); this.plane.position.set(...A(1135, 58, 104)); this.plane.rotation.set(0.12, this.th(1100) + 2.25, -0.34, 'YXZ'); this.plane.scale.setScalar(1.25); this.group.add(this.plane);
    // whales
    const wh = (L, s, x, y, rot, ph) => { const w = new Whale(T, L, ph); w.group.position.set(...A(s, x, y)); w.group.rotation.set(rot[0], this.th(s) + rot[1], rot[2], 'YXZ'); w.base = w.group.position.clone(); this.group.add(w.group); this.whales.push(w); w.fwd = _v.set(0, 0, -1).applyEuler(w.group.rotation).clone(); w.trav = 0; return w; };
    wh(58, 74, 9, 71, [0.10, -0.24, 0.14], 0.6); this.levi = wh(74, 722, -4.5, 46.4, [0.045, -0.10, -0.10], 2.1); wh(40, 470, 40, 58, [-0.10, 0.5, -0.16], 4); wh(46, 1010, -64, 70, [0.16, -0.5, 0.2], 1.2); wh(38, 868, 33, 35.5, [0.12, 2.75, 0.16], 3.1); // the last one swims past the open side of the barrel
    // shoals
    const sh = (o) => { const x = new Shoal(o); this.shoals.push(x); this.group.add(x.mesh); return x; }; const V3 = (a) => new THREE.Vector3(...a); const gold = ['#f0dc84', '#f6ecb8', '#dfe9d2', '#9bd9c8'], silv = ['#cfe2de', '#a9cfca', '#e9f0e6', '#7fb8b4'];
    sh({ n: 190, center: V3(A(436, -1.5, 5.6)), radii: [6.0, 1.5, 11], size: 0.62, colors: gold, seed: 3, speed: 1.2 }); sh({ n: 90, center: V3(A(402, 6.4, 7.8)), radii: [2.6, 1.6, 8], size: 0.5, colors: gold, seed: 4 }); sh({ n: 130, center: V3(A(324, -1, 9.2)), radii: [6, 1.2, 14], size: 0.5, colors: silv, seed: 5 }); sh({ n: 170, center: V3(A(712, 9, 37)), radii: [7, 3.2, 16], size: 0.62, colors: silv, seed: 6 }); sh({ n: 150, center: V3(A(740, -13, 35)), radii: [6, 3, 12], size: 0.55, colors: gold, seed: 7 }); sh({ n: 120, center: V3(A(88, -4, 52)), radii: [9, 2.2, 12], size: 0.6, colors: silv, seed: 8 }); sh({ n: 90, center: V3(A(905, 10, 34)), radii: [6, 3, 14], size: 0.6, colors: silv, seed: 9 });
  }

  update(S, dt, app) {
    const s = S.s, rp = app.rp; this.ride.update(S); this.susp.update(dt, app); this.ride.group.visible = s > 520; const sec = (g, a, b) => { g.visible = s > a && s < b; }; sec(this.gardens, -100, 420); sec(this.avenue, 20, 520); sec(this.express, 430, 960); sec(this.leviathan, 480, 1000); sec(this.harbor, 600, 1200);
    { const nave = sstep(368, 388, s) * (1 - sstep(482, 500, s)), st = sstep(215, 235, s) * (1 - sstep(365, 376, s)), sk = app.sky, tube = sstep(764, 784, s) * (1 - sstep(868, 890, s)); sk.bounce.color.set('#7cc9c6'); sk.bounce.intensity = 0.6 * (1 - nave * 0.9) * (1 - st * 0.55); app.scene.environmentIntensity = 0.85 * (1 - nave * 0.52); sk.fill.intensity = 0.55 + nave * 0.95 + st * 0.35; sk.fill.color.setRGB(lerp(0.27, 0.95, nave), lerp(0.63, 0.70, nave), lerp(0.64, 0.44, nave)); sk.fill.groundColor.setRGB(lerp(0.37, 0.62, nave), lerp(0.165, 0.40, nave), lerp(0.072, 0.22, nave)); app.gfx.look.teal = 0.35 * (1 - nave * 0.75) * (1 - st * 0.35); app.gfx.look.exposure = 1 + nave * 0.30 + st * 0.10 - tube * 0.05; }
    for (const h of this.hangs) { h.g.visible = s > 200 && s < 620; _p.copy(h.g.position); _p.y -= h.len * 0.6; const a = awakeAt(_p); if (a > 0.003) { const near = Math.hypot(_p.x - rp.x, _p.z - rp.z); h.e = damp(h.e, clamp(1 + S.speed / 14 * sstep(9, 1, near)), 1.2, dt * a); const t0 = h.t; h.t += dt * a * 1.35; if (h.name === 'bell' && Math.floor(h.t / Math.PI) !== Math.floor(t0 / Math.PI)) S.emit('bell', { k: a }); } this.swing(h); }
    for (const w of this.whales) { const d = w.group.position.distanceTo(rp); if (d > 520) { w.group.visible = false; continue; } w.group.visible = true; const a = Math.max(awakeAt(_p.copy(w.group.position).lerp(rp, clamp((w.L * 0.42) / Math.max(d, 1)))), S.final ? 0.8 : 0) * (d < 90 || S.final ? 1 : 0); w.aw = damp(w.aw || 0, a, 1.4, dt); w.trav = clamp(w.trav + dt * w.aw * 1.1, 0, 26); w.group.position.copy(w.base).addScaledVector(w.fwd, w.trav); w.update(dt, Math.max(w.aw, 0.035), _p.copy(rp).setY(rp.y + 1.2)); if (w.aw > 0.35 && (!w.call || app.time - w.call > 9)) { w.call = app.time; S.emit('whale', { L: w.L, d }); } if (w.aw < 0.02 && d > 200) w.trav = damp(w.trav, 0, 0.5, dt); }
    for (const f of this.shoals) { const d = f.c.distanceTo(rp); f.mesh.visible = d < 260; f.update(dt, d < 85); }
    // the entire wave is allowed one second, when the rider leaves the last lip
    const T = S.final ? S.airT : 0; const go = S.final ? sstep(1.4, 2.4, T) : 0; G.uSurge.value = damp(G.uSurge.value, go, S.final ? 30 : 0.8, dt); const want = go > 0.5 ? 4 : 3; if (want !== this.sec) { this.tickClocks(want); if (want === 4) { S.emit('tick'); S.emit('surge'); } }
    // three real lights borrow the nearest lamps
    if (!this.li || app.time - this.li > 0.12 || dt === 0) { this.li = app.time; const L = this.lamps.map((l, i) => [i, (l[0] - rp.x) ** 2 + (l[1] - rp.y - 1) ** 2 + (l[2] - rp.z) ** 2]).sort((a, b) => a[1] - b[1]).slice(0, 3); const free = this.lights.filter((l) => !L.some((q) => q[0] === l.userData.i)); for (const [i, d] of L) { let l = this.lights.find((q) => q.userData.i === i); if (!l) { l = free.pop(); l.userData.i = i; l.userData.k = 0; l.position.set(...this.lamps[i].slice(0, 3)); l.color.set(this.lamps[i][3] ? '#dff1ea' : '#ffb06a'); } } } for (const l of this.lights) { const d = l.position.distanceTo(rp); const t = 26 * sstep(22, 8, d); l.userData.k = damp(l.userData.k || 0, t, 5, dt); l.intensity = l.userData.k; }
  }
}
