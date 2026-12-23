import * as THREE from 'three';
import { Kit } from '../core/kit.js';
import { TAU, clamp } from '../core/util.js';
import { WHEEL_R } from '../sim/sim.js';

export const HUB_R = new THREE.Vector3(0, WHEEL_R, 0.485), HUB_F = new THREE.Vector3(0, WHEEL_R, -0.485);
export const BB = new THREE.Vector3(0, 0.29, 0.085), CRANK = 0.168;
const HEAD = new THREE.Vector3(0, 0.60, -0.35), AXIS = new THREE.Vector3(0, 0.961, 0.2756).normalize();
export const GRIP = [new THREE.Vector3(-0.325, 0.905, -0.345), new THREE.Vector3(0.325, 0.905, -0.345)];
const IV = '#efe9dc', TAN = '#b98a5c', BLK = '#15171a', AL = '#c9ced1', BR = '#c79a4b';

export function bikeMaterials(T) {
  return {
    paint: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, name: 'paint' }),
    chrome: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 1, name: 'chrome' }),
    rubber: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, name: 'rubber' }),
    reflector: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.1, emissive: '#ff8a2a', emissiveIntensity: 0.5, name: 'reflector' }),
  };
}

function wheel(front) {
  const k = new Kit(), rx = [0, Math.PI / 2, 0], R = WHEEL_R;
  // carcass, tan sidewalls, tread blocks
  k.torus('rubber', R - 0.029, 0.027, 56, 14, [0, 0, 0], { r: rx, c: BLK });
  for (const s of [-1, 1]) k.torus('rubber', R - 0.043, 0.0155, 56, 8, [s * 0.0135, 0, 0], { r: rx, c: TAN });
  for (let i = 0; i < 72; i++) { const a = i / 72 * TAU; for (const [x, tilt, off] of [[0, 0, 0], [-0.0125, 0.45, 0.5], [0.0125, -0.45, 0.5]]) { const b = a + off * TAU / 72, r = R - 0.0025 - Math.abs(x) * 0.22; k.box('rubber', [0.010, 0.006, 0.013], [x, Math.cos(b) * r, Math.sin(b) * r], { r: [b, 0, tilt], order: 'XYZ', c: '#1d2023' }); } }
  // rim, hub, laced spokes
  k.with(new THREE.Matrix4().makeRotationZ(-Math.PI / 2), () => {
    k.lathe('chrome', [[R - 0.060, -0.013], [R - 0.050, -0.0165], [R - 0.044, -0.0165], [R - 0.050, 0], [R - 0.044, 0.0165], [R - 0.050, 0.0165], [R - 0.060, 0.013], [R - 0.064, 0], [R - 0.060, -0.013]], 56, [0, 0, 0], { c: AL });
    k.cyl('chrome', 0.016, 0.016, 0.085, 14, [0, 0, 0], { c: BR }); for (const s of [-1, 1]) { k.cyl('chrome', 0.027, 0.027, 0.004, 18, [0, s * 0.031, 0], { c: BR }); k.cyl('chrome', 0.007, 0.007, 0.02, 8, [0, s * 0.055, 0], { c: AL }); }
  });
  for (let i = 0; i < 36; i++) { const s = i % 2 ? 1 : -1, a = i / 36 * TAU, h = a + (i % 4 < 2 ? 1 : -1) * 0.95, r = R - 0.062; k.rod('chrome', [s * 0.031, Math.cos(h) * 0.024, Math.sin(h) * 0.024], [s * 0.004, Math.cos(a) * r, Math.sin(a) * r], 0.00125, 4, { c: '#d9dee0' }); }
  for (let i = 0; i < 2; i++) { const a = i * Math.PI + 0.6; k.box('reflector', [0.012, 0.072, 0.024], [0, Math.cos(a) * 0.135, Math.sin(a) * 0.135], { r: [a, 0, 0], c: '#ffb060' }); }
  k.rod('chrome', [0, R - 0.064, 0], [0, R - 0.094, 0], 0.003, 6, { c: AL });
  if (!front) { k.with(new THREE.Matrix4().makeRotationZ(-Math.PI / 2), () => { k.cyl('chrome', 0.026, 0.026, 0.006, 11, [0, 0.043, 0], { c: '#8d9296' }); }); }
  return k;
}

function chainPath() { // closed loop around cog and chainring in the YZ plane
  const r1 = 0.058, r2 = 0.024, a = new THREE.Vector2(BB.z, BB.y), b = new THREE.Vector2(HUB_R.z, HUB_R.y), d = b.clone().sub(a), L = d.length(), th = Math.atan2(d.y, d.x), al = Math.acos((r1 - r2) / L), pts = [];
  const arc = (c, r, t0, t1, n) => { for (let i = 0; i <= n; i++) { const t = t0 + (t1 - t0) * i / n; pts.push(new THREE.Vector3(0, c.y + Math.sin(t) * r, c.x + Math.cos(t) * r)); } };
  arc(a, r1, th + al, th + TAU - al, 28); arc(b, r2, th - al, th + al, 12); return new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.0);
}

export class Bike {
  constructor(T) {
    const M = (this.mats = bikeMaterials(T)); this.root = new THREE.Group(); this.root.name = 'bike';
    this.frame = new THREE.Group(); this.steer = new THREE.Group(); this.front = new THREE.Group(); this.rear = new THREE.Group(); this.crank = new THREE.Group(); this.pedals = [new THREE.Group(), new THREE.Group()];
    // --- frame
    const f = new Kit(), P = 'paint', hub = HUB_R.toArray(), bb = BB.toArray();
    f.rod(P, [0, 0.632, -0.3408], [0, 0.515, -0.3744], 0.0235, 16, { c: IV }); f.rod('chrome', [0, 0.644, -0.3374], [0, 0.630, -0.3414], 0.0262, 16, { c: BR }); f.rod('chrome', [0, 0.517, -0.374], [0, 0.505, -0.3775], 0.0262, 16, { c: BR });
    f.rod(P, [0, 0.598, -0.345], [0, 0.545, 0.205], 0.0168, 14, { c: IV }); f.rod(P, [0, 0.532, -0.365], bb, 0.0205, 14, { c: IV }); f.rod(P, bb, [0, 0.572, 0.212], 0.0165, 14, { c: IV });
    f.box(P, [0.012, 0.07, 0.07], [0, 0.548, -0.325], { r: [0.75, 0, 0], c: IV }); f.with(new THREE.Matrix4().makeTranslation(...bb).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)), () => f.cyl(P, 0.027, 0.027, 0.074, 18, [0, 0, 0], { c: IV }));
    for (const s of [-1, 1]) {
      f.tube(P, [[s * 0.018, bb[1], bb[2] + 0.02], [s * 0.034, 0.284, 0.17], [s * 0.052, 0.272, 0.32], [s * 0.057, hub[1], hub[2]]], 0.0105, 8, { c: IV });
      f.tube(P, [[s * 0.012, 0.540, 0.212], [s * 0.036, 0.482, 0.262], [s * 0.054, 0.40, 0.345], [s * 0.057, hub[1], hub[2]]], 0.0085, 8, { c: IV });
      f.box('chrome', [0.007, 0.036, 0.046], [s * 0.057, hub[1], hub[2] + 0.004], { c: AL });
      f.with(new THREE.Matrix4().makeTranslation(s * 0.119, hub[1], hub[2]).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)), () => { f.cyl('rubber', 0.0195, 0.0195, 0.105, 14, [0, 0, 0], { c: '#23272b' }); for (let i = -4; i <= 4; i++) f.torus('chrome', 0.0195, 0.0011, 14, 4, [0, i * 0.011, 0], { r: [Math.PI / 2, 0, 0], c: '#565d63' }); });
    }
    // U-brake and rear brake line
    for (const s of [-1, 1]) f.tube('chrome', [[s * 0.030, 0.47, 0.262], [s * 0.046, 0.515, 0.262], [s * 0.010, 0.545, 0.268]], 0.006, 6, { c: '#7d858b' });
    f.tube('rubber', [[0.0, 0.625, -0.383], [0.026, 0.590, -0.33], [0.024, 0.566, -0.10], [0.022, 0.548, 0.12], [0.026, 0.560, 0.215], [0.006, 0.552, 0.265]], 0.0030, 6, { c: '#101214' });
    for (const z of [-0.2, 0.02]) f.box('rubber', [0.012, 0.006, 0.01], [0.018, 0.575 - (z + 0.2) * 0.095, z], { c: BLK });
    // seat
    f.rod('chrome', [0, 0.565, 0.212], [0, 0.640, 0.229], 0.0128, 12, { c: AL }); f.rod(P, [0, 0.562, 0.2105], [0, 0.580, 0.2145], 0.0205, 14, { c: BR });
    f.surf('rubber', 14, 18, (u, v, o) => { const a = u * TAU, t = v; const w = 0.018 + 0.052 * Math.pow(t, 1.7) * (1 - Math.pow(Math.max(0, t - 0.86) / 0.14, 2) * 0.5), h = 0.017 + 0.005 * t, cap = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 7))); o.x = Math.cos(a) * w * cap; o.y = 0.660 + Math.sin(a) * h * cap + (t - 0.4) * 0.030; o.z = 0.115 + t * 0.235; o.u *= 2; }, { c: '#2a2422' });
    for (const s of [-1, 1]) f.tube('chrome', [[s * 0.012, 0.648, 0.15], [s * 0.022, 0.640, 0.20], [s * 0.022, 0.643, 0.26], [s * 0.03, 0.660, 0.31]], 0.0032, 5, { c: AL });
    this.frame.add(f.build(M, { name: 'frame' }));
    // --- steering assembly
    this.steerPivot = new THREE.Group(); this.steerPivot.position.copy(HEAD); this.steerPivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), AXIS); this.steerBase = this.steerPivot.quaternion.clone();
    const h = new Kit(), inv = new THREE.Matrix4().compose(HEAD, this.steerBase, new THREE.Vector3(1, 1, 1)).invert();
    h.with(inv, () => {
      h.rod('chrome', [0, 0.505, -0.3775], [0, 0.470, -0.3880], 0.021, 14, { c: '#2a2f34' });
      for (const s of [-1, 1]) { h.tube('chrome', [[s * 0.010, 0.482, -0.3845], [s * 0.050, 0.462, -0.392], [s * 0.056, 0.40, -0.414], [s * 0.056, HUB_F.y, HUB_F.z]], 0.0125, 10, { c: '#2a2f34' }); h.box('chrome', [0.008, 0.036, 0.034], [s * 0.056, HUB_F.y, HUB_F.z], { c: '#2a2f34' }); h.with(new THREE.Matrix4().makeTranslation(s * 0.117, HUB_F.y, HUB_F.z).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)), () => { h.cyl('rubber', 0.0195, 0.0195, 0.105, 14, [0, 0, 0], { c: '#23272b' }); for (let i = -4; i <= 4; i++) h.torus('chrome', 0.0195, 0.0011, 14, 4, [0, i * 0.011, 0], { r: [Math.PI / 2, 0, 0], c: '#565d63' }); }); }
      h.box(P, [0.050, 0.040, 0.066], [0, 0.668, -0.358], { r: [0.28, 0, 0], c: BR }); h.box('chrome', [0.056, 0.036, 0.022], [0, 0.677, -0.396], { r: [0.28, 0, 0], c: '#30363b' });
      for (const s of [-1, 1]) {
        h.tube('chrome', [[0, 0.678, -0.392], [s * 0.045, 0.679, -0.392], [s * 0.082, 0.700, -0.390], [s * 0.150, 0.862, -0.372], [s * 0.178, 0.898, -0.366], [s * 0.225, 0.905, -0.360], [s * 0.390, 0.905, -0.338]], 0.0112, 10, { c: '#dfe3e4', n: 34 });
        h.with(new THREE.Matrix4().lookAt(new THREE.Vector3(s * 0.248, 0.905, -0.3567), new THREE.Vector3(s * 0.398, 0.905, -0.337), new THREE.Vector3(0, 1, 0)).setPosition(s * 0.325, 0.905, -0.3465).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)), () => { h.cyl('rubber', 0.0158, 0.0158, 0.145, 14, [0, 0, 0], { c: '#2b2a29' }); for (let i = -6; i <= 6; i++) h.torus('rubber', 0.0158, 0.0018, 14, 4, [0, i * 0.0105, 0], { r: [Math.PI / 2, 0, 0], c: '#1d1c1b' }); h.cyl('rubber', 0.020, 0.020, 0.005, 14, [0, 0.071 * -1, 0], { c: '#2b2a29' }); });
      }
      h.rod('chrome', [-0.128, 0.810, -0.378], [0.128, 0.810, -0.378], 0.0085, 10, { c: '#dfe3e4' });
      // lever and upper brake line
      h.box('chrome', [0.022, 0.018, 0.028], [0.232, 0.905, -0.372], { c: '#30363b' }); h.tube('chrome', [[0.236, 0.898, -0.388], [0.275, 0.890, -0.404], [0.335, 0.884, -0.398]], 0.0046, 6, { c: '#aab1b5' });
      h.tube('rubber', [[0.222, 0.906, -0.386], [0.14, 0.93, -0.43], [0.05, 0.83, -0.455], [0.012, 0.70, -0.43], [0, 0.63, -0.384]], 0.0030, 6, { c: '#101214', n: 26 });
      h.cyl('chrome', 0.030, 0.030, 0.007, 18, [0, 0.650, -0.336], { r: [0.28, 0, 0], c: '#30363b' });
    });
    this.steer.add(h.build(M, { name: 'steer' }));
    this.steerPivot.add(this.steer);
    // --- wheels
    this.rear.add(wheel(false).build(M, { name: 'rear' })); this.rear.position.copy(HUB_R);
    this.front.add(wheel(true).build(M, { name: 'front' })); const fp = HUB_F.clone().applyMatrix4(inv); this.frontHold = new THREE.Group(); this.frontHold.position.copy(fp); this.frontHold.quaternion.copy(this.steerBase).invert(); this.frontHold.add(this.front); this.steer.add(this.frontHold);
    // --- crank, pedals
    const c = new Kit(); c.with(new THREE.Matrix4().makeRotationZ(-Math.PI / 2), () => {
      c.lathe('chrome', [[0.050, 0.044], [0.0585, 0.044], [0.0585, 0.049], [0.050, 0.049], [0.050, 0.044]], 40, [0, 0, 0], { c: BR }); for (let i = 0; i < 28; i++) { const a = i / 28 * TAU; c.box('chrome', [0.006, 0.004, 0.006], [Math.cos(a) * 0.060, 0.0465, Math.sin(a) * 0.060], { r: [0, -a, 0], c: BR }); } for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; c.box('chrome', [0.046, 0.0045, 0.013], [Math.cos(a) * 0.032, 0.0465, Math.sin(a) * 0.032], { r: [0, -a, 0], c: BR }); } c.cyl('chrome', 0.012, 0.012, 0.150, 14, [0, 0, 0], { c: AL }); });
    for (const s of [-1, 1]) { c.box('chrome', [0.014, CRANK + 0.026, 0.024], [s * 0.068, s * CRANK / 2, 0], { c: '#3a4046' }); c.cyl('chrome', 0.017, 0.017, 0.018, 14, [s * 0.068, 0, 0], { r: [0, 0, Math.PI / 2], c: '#3a4046' }); }
    this.crank.add(c.build(M, { name: 'crank' })); this.crank.position.copy(BB);
    this.pedals.forEach((g, i) => { const s = i ? 1 : -1, p = new Kit(); p.cyl('chrome', 0.006, 0.006, 0.12, 8, [s * 0.062, 0, 0], { r: [0, 0, Math.PI / 2], c: AL }); for (const z of [-0.043, 0.043]) p.box('rubber', [0.098, 0.017, 0.010], [s * 0.066, 0, z], { c: '#26292c' }); for (const x of [0.018, 0.045, 0.087, 0.113]) p.box('rubber', [0.009, 0.017, 0.086], [s * x, 0, 0], { c: '#26292c' }); for (const z of [-0.043, 0, 0.043]) for (const x of [0.024, 0.066, 0.110]) for (const y of [-1, 1]) p.cyl('chrome', 0.0022, 0.0022, 0.006, 5, [s * x, y * 0.011, z], { c: AL }); g.add(p.build(M, { name: 'pedal' })); g.position.set(s * 0.072, s * CRANK, 0); this.crank.add(g); });
    // --- chain as individual links
    this.chainCurve = chainPath(); this.chainLen = this.chainCurve.getLength(); this.nLinks = Math.round(this.chainLen / 0.0127); const link = new Kit(); link.box('chrome', [0.0085, 0.0065, 0.0112], [0, 0, 0], { c: '#a9a195' }); const lm = link.build(M).children[0];
    this.chain = new THREE.InstancedMesh(lm.geometry, M.chrome, this.nLinks); this.chain.castShadow = true; this.chain.position.x = 0.0465; this.chain.frustumCulled = false; this.chainPts = this.chainCurve.getSpacedPoints(400);
    this.frame.add(this.rear, this.crank, this.chain);
    this.whip = new THREE.Group(); this.whip.position.copy(HEAD); this.whip.quaternion.copy(this.steerBase); this.whipIn = new THREE.Group(); const im = new THREE.Matrix4().compose(HEAD, this.steerBase, new THREE.Vector3(1, 1, 1)).invert(); im.decompose(this.frame.position, this.frame.quaternion, this.frame.scale); this.whipIn.add(this.frame); this.whip.add(this.whipIn);
    this.root.add(this.whip, this.steerPivot);
    this.grips = [new THREE.Object3D(), new THREE.Object3D()]; this.grips.forEach((g, i) => { g.position.copy(GRIP[i]).applyMatrix4(inv); g.quaternion.copy(this.steerBase).invert(); this.steer.add(g); });
    this.pedalT = [new THREE.Object3D(), new THREE.Object3D()]; this.pedalT.forEach((g, i) => { g.position.set((i ? 1 : -1) * 0.066, 0.011, 0); this.pedals[i].add(g); });
  }
  set({ bar = 0, bars = 0, whip = 0, spinF = 0, spinR = 0, crank = 0 }) {
    this.steer.rotation.y = -bar + bars; this.whipIn.rotation.y = whip; this.front.rotation.x = -spinF; this.rear.rotation.x = -spinR; this.crank.rotation.x = -crank + Math.PI / 2;
    for (const p of this.pedals) p.rotation.x = crank - Math.PI / 2;
    const N = this.nLinks, off = ((crank * 0.058 / this.chainLen) % 1 + 1) % 1, P = this.chainPts, L = P.length - 1;
    for (let i = 0; i < N; i++) { const u = ((i / N - off) % 1 + 1) % 1 * L, a = Math.floor(u), f = u - a, p = P[a], q = P[Math.min(a + 1, L)]; _v.lerpVectors(p, q, f); const t = Math.atan2(q.y - p.y, q.z - p.z); _m.makeRotationX(-t); if (i % 2) _m.scale(_s); _m.setPosition(_v); this.chain.setMatrixAt(i, _m); }
    this.chain.instanceMatrix.needsUpdate = true;
  }
}
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(0.62, 0.8, 1);
