import * as THREE from 'three';
import { Bike } from './bike.js';
import { Rider } from './rider.js';
import { WB } from '../sim/sim.js';
import { rng } from '../core/util.js';

/** Kai plus bicycle, posed from a Sim. */
export class Hero {
  constructor(T) {
    this.u = { uFlut: { value: 0 }, uT: { value: 0 } };
    this.group = new THREE.Group(); this.pivot = new THREE.Group(); this.body = new THREE.Group(); this.lift = new THREE.Group();
    this.bike = new Bike(T); this.rider = new Rider(T, this.u); this.bikeHold = new THREE.Group(); this.bikeHold.add(this.bike.root);
    this.lift.add(this.bikeHold, this.rider.root); this.pivot.position.y = 0.86; this.lift.position.y = -0.86; this.pivot.add(this.lift); this.group.add(this.pivot); this.tp = {}; this.contactF = new THREE.Vector3(); this.contactR = new THREE.Vector3(); this.chest = new THREE.Vector3(); this.com = new THREE.Vector3();
  }
  /** p,q: interpolated transform. */
  update(S, p, q, dt) {
    const tp = S.trickPose(this.tp), w = (n) => tp.poses[n] || 0;
    this.group.position.copy(p); this.group.quaternion.copy(q); const mn = S.manual * 0.36; this.group.translateY(Math.sin(mn) * WB / 2 - S.sink);
    this.pivot.quaternion.setFromAxisAngle(Y, tp.spin).multiply(_q.setFromAxisAngle(X, tp.flip));
    const c = S.crank, ped = S.pedalling * (S.air ? 0 : 1); this.bikeHold.position.set(0, 0, 0); const tb = w('table');
    // the bike rocks under a pedalling rider, and lies flat in a tabletop
    this.bikeHold.rotation.set(tb * 0.25, tb * 0.35, Math.sin(c) * -0.055 * ped + tb * 1.12, 'YXZ'); this.bikeHold.position.set(tb * 0.34, tb * 0.26, -tb * 0.02);
    this.bike.set({ bar: S.bar + w('xup') * -2.0 + tb * -0.7, bars: tp.bars, whip: tp.whip, spinF: S.spinF, spinR: S.spinR, crank: S.crank });
    this.u.uFlut.value = 0.25 + S.speed / 14; this.u.uT.value = S.time; this.group.updateMatrixWorld(true); this.rider.update(S, this.bike, tp, dt); this.group.updateMatrixWorld(true);
    this.chest.setFromMatrixPosition(this.rider.bones[2].matrixWorld); this.bike.rear.getWorldPosition(this.hubR ||= new THREE.Vector3()); this.bike.front.getWorldPosition(this.hubF ||= new THREE.Vector3());
  }
  setVisible(v) { this.group.visible = v; }

  /** Area-weighted surface samples in the live pose, with material colours, for the block break-up. */
  sample(n, seed = 7) {
    const R = rng(seed), out = [], list = []; let tot = 0; this.group.updateMatrixWorld(true);
    this.group.traverse((o) => { if (!o.isMesh || o.isInstancedMesh || o.userData.fx) return; if (!this._area) this._area = new Map(); let a = this._area.get(o.geometry); if (!a) { a = triAreas(o.geometry); this._area.set(o.geometry, a); } const boost = o.isSkinnedMesh ? 1.0 : 0.55; list.push([o, a, a.total * boost]); tot += a.total * boost; });
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const [o, a, w] of list) { const g = o.geometry, I = g.index, P = g.attributes.position, C = g.attributes.color, m = Math.max(3, Math.round(n * w / tot)); for (let k = 0; k < m; k++) { const r = R() * a.total; let lo = 0, hi = a.cum.length - 1; while (lo < hi) { const md = (lo + hi) >> 1; if (a.cum[md] < r) lo = md + 1; else hi = md; } let u = R(), t = R(); if (u + t > 1) { u = 1 - u; t = 1 - t; } const ids = [0, 1, 2].map((q) => (I ? I.getX(lo * 3 + q) : lo * 3 + q)); ids.forEach((id, q) => { if (o.isSkinnedMesh) o.getVertexPosition(id, v[q]); else v[q].fromBufferAttribute(P, id); }); const p = v[0].clone().multiplyScalar(1 - u - t).addScaledVector(v[1], u).addScaledVector(v[2], t); o.localToWorld(p); const mc = o.material.color; out.push({ p, c: [C.getX(ids[0]) * mc.r, C.getY(ids[0]) * mc.g, C.getZ(ids[0]) * mc.b] }); } }
    return out;
  }
}
function triAreas(g) { const I = g.index, P = g.attributes.position, n = (I ? I.count : P.count) / 3, cum = new Float32Array(n), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let t = 0; for (let i = 0; i < n; i++) { const f = (k) => (I ? I.getX(i * 3 + k) : i * 3 + k); a.fromBufferAttribute(P, f(0)); b.fromBufferAttribute(P, f(1)).sub(a); c.fromBufferAttribute(P, f(2)).sub(a); t += b.cross(c).length() / 2; cum[i] = t; } return { cum, total: t }; }
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();
