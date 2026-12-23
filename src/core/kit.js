import * as THREE from 'three';
import { col } from './util.js';

// Accumulates static geometry per material, in metres, then emits one mesh per
// material. All world building goes through this so draw calls stay low.
class Buf {
  constructor() { this.p = new Float32Array(3072); this.n = new Float32Array(3072); this.u = new Float32Array(2048); this.c = new Float32Array(3072); this.i = new Uint32Array(6144); this.v = 0; this.k = 0; }
  need(nv, ni) {
    if ((this.v + nv) * 3 > this.p.length) {
      const L = Math.max(this.p.length * 2, (this.v + nv) * 3);
      for (const a of ['p', 'n', 'c']) { const b = new Float32Array(L); b.set(this[a]); this[a] = b; }
      const b = new Float32Array(Math.ceil(L / 3) * 2); b.set(this.u.subarray(0, Math.min(this.u.length, b.length))); this.u = b;
    }
    if (this.k + ni > this.i.length) { const b = new Uint32Array(Math.max(this.i.length * 2, this.k + ni)); b.set(this.i); this.i = b; }
  }
}

const cache = new Map();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _n = new THREE.Matrix3(), _e = new THREE.Euler(), _q = new THREE.Quaternion();
const _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
const WHITE = new THREE.Color(1, 1, 1);

export class Kit {
  constructor() { this.b = new Map(); this.stack = [new THREE.Matrix4()]; }
  get M() { return this.stack[this.stack.length - 1]; }
  /** Run fn inside a translated / rotated / scaled frame. */
  at(x, y, z, ry, fn, sx = 1, sy = sx, sz = sx) {
    _q.setFromEuler(_e.set(0, ry || 0, 0));
    this.stack.push(this.M.clone().multiply(_m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz))));
    fn(this); this.stack.pop(); return this;
  }
  with(matrix, fn) { this.stack.push(this.M.clone().multiply(matrix)); fn(this); this.stack.pop(); return this; }
  buf(mat) { let b = this.b.get(mat); if (!b) this.b.set(mat, (b = new Buf())); return b; }

  /** Append a BufferGeometry. opt: {c:hex|Color, r:[x,y,z], s:scale, uv:[su,sv], ao:bottom darkening} */
  geo(mat, g, pos, opt = {}) {
    const b = this.buf(mat);
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color;
    const I = g.index;
    const nv = P.count, ni = I ? I.count : nv;
    b.need(nv, ni);
    const r = opt.r, sc = opt.s;
    _q.setFromEuler(_e.set(r ? r[0] : 0, r ? r[1] : 0, r ? r[2] : 0, opt.order || 'YXZ'));
    if (sc === undefined) _s.set(1, 1, 1); else if (typeof sc === 'number') _s.set(sc, sc, sc); else _s.set(sc[0], sc[1], sc[2]);
    _m.compose(_p.set(pos ? pos[0] : 0, pos ? pos[1] : 0, pos ? pos[2] : 0), _q, _s);
    _m2.multiplyMatrices(this.M, _m);
    _n.getNormalMatrix(_m2);
    const flip = _m2.determinant() < 0;
    const c = opt.c === undefined ? WHITE : (opt.c.isColor ? opt.c : col(opt.c));
    const su = opt.uv ? opt.uv[0] : 1, sv = opt.uv ? opt.uv[1] : 1, ao = opt.ao || 0;
    let ymin = 0, ymax = 1;
    if (ao) { g.boundingBox || g.computeBoundingBox(); ymin = g.boundingBox.min.y; ymax = Math.max(g.boundingBox.max.y, ymin + 1e-3); }
    const e = _m2.elements;
    for (let i = 0, o = b.v * 3, w = b.v * 2; i < nv; i++, o += 3, w += 2) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      b.p[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
      b.p[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      b.p[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      _v.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(_n).normalize();
      b.n[o] = _v.x; b.n[o + 1] = _v.y; b.n[o + 2] = _v.z;
      b.u[w] = U ? U.getX(i) * su : 0; b.u[w + 1] = U ? U.getY(i) * sv : 0;
      const k = ao ? 1 - ao * (1 - (y - ymin) / (ymax - ymin)) ** 2 : 1;
      b.c[o] = c.r * k * (C ? C.getX(i) : 1); b.c[o + 1] = c.g * k * (C ? C.getY(i) : 1); b.c[o + 2] = c.b * k * (C ? C.getZ(i) : 1);
    }
    for (let i = 0; i < ni; i += 3) {
      const i0 = I ? I.getX(i) : i, i1 = I ? I.getX(i + 1) : i + 1, i2 = I ? I.getX(i + 2) : i + 2;
      b.i[b.k++] = b.v + i0; b.i[b.k++] = b.v + (flip ? i2 : i1); b.i[b.k++] = b.v + (flip ? i1 : i2);
    }
    b.v += nv; return this;
  }

  /** Box with UVs in metres. pos is the centre. */
  box(mat, size, pos, opt = {}) {
    const [w, h, d] = size, t = opt.t || 1;
    const key = `b${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${t}`;
    let g = cache.get(key);
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d);
      const u = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
      for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; u.setXY(k, u.getX(k) * dims[f][0] / t, u.getY(k) * dims[f][1] / t); }
      if (cache.size < 4000) cache.set(key, g);
    }
    return this.geo(mat, g, pos, opt);
  }
  /** Box standing on pos (y is the base). */
  slab(mat, size, pos, opt) { return this.box(mat, size, [pos[0], pos[1] + size[1] / 2, pos[2]], opt); }

  cyl(mat, rt, rb, h, seg, pos, opt = {}) {
    const key = `c${rt},${rb},${h.toFixed(3)},${seg},${opt.open ? 1 : 0},${opt.arc || 0}`;
    let g = cache.get(key);
    if (!g) {
      g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!opt.open, 0, opt.arc || Math.PI * 2);
      const u = g.attributes.uv, side = (seg + 1) * 2;
      for (let i = 0; i < u.count; i++) { if (i < side) u.setXY(i, u.getX(i) * Math.max(1, Math.round(Math.PI * 2 * Math.max(rt, rb))), u.getY(i) * h); else u.setXY(i, u.getX(i) * rt * 2, u.getY(i) * rt * 2); }
      if (cache.size < 4000) cache.set(key, g);
    }
    return this.geo(mat, g, pos, opt);
  }
  sphere(mat, r, seg, pos, opt = {}) {
    const key = `s${seg},${opt.half ? 1 : 0}`;
    let g = cache.get(key);
    if (!g) cache.set(key, (g = new THREE.SphereGeometry(1, seg, Math.max(4, seg >> 1), 0, Math.PI * 2, 0, opt.half ? Math.PI / 2 : Math.PI)));
    const s = opt.s ? opt.s.map((k) => k * r) : r;
    return this.geo(mat, g, pos, { ...opt, s });
  }
  torus(mat, R, r, seg, tseg, pos, opt = {}) {
    const key = `t${R},${r},${seg},${tseg},${opt.arc || 0}`;
    let g = cache.get(key);
    if (!g) cache.set(key, (g = new THREE.TorusGeometry(R, r, tseg, seg, opt.arc || Math.PI * 2)));
    return this.geo(mat, g, pos, opt);
  }
  lathe(mat, pts, seg, pos, opt = {}) {
    const g = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg);
    return this.geo(mat, g, pos, opt);
  }
  /** Round tube through points. Smooth by default, straight when opt.line. */
  tube(mat, pts, r, seg = 6, opt = {}) {
    const vs = pts.map((p) => (p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2])));
    let curve, n;
    if (opt.line || vs.length === 2) {
      curve = new THREE.CurvePath();
      for (let i = 0; i < vs.length - 1; i++) curve.add(new THREE.LineCurve3(vs[i], vs[i + 1]));
      n = vs.length - 1;
    } else { curve = new THREE.CatmullRomCurve3(vs, !!opt.closed, 'centripetal'); n = opt.n || vs.length * 6; }
    const g = new THREE.TubeGeometry(curve, n, r, seg, !!opt.closed);
    this.geo(mat, g, null, opt); g.dispose(); return this;
  }
  /** Straight cylinder between two points. */
  rod(mat, a, b, r, seg = 6, opt = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize());
    const m = new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, ONE);
    return this.with(m, () => this.cyl(mat, r, opt.r2 || r, +L.toFixed(3), seg, [0, 0, 0], opt));
  }
  extrude(mat, pts, depth, pos, opt = {}) {
    const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
    if (opt.holes) for (const h of opt.holes) sh.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1]))));
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: !!opt.bevel, bevelSize: opt.bevel || 0, bevelThickness: opt.bevel || 0, bevelSegments: opt.bseg || 2, curveSegments: 8 });
    this.geo(mat, g, pos, opt); g.dispose(); return this;
  }
  /** Quad a,b,c,d (counter-clockwise), subdivided nx by ny. */
  quad(mat, a, b, c, d, opt = {}) {
    const g = new THREE.BufferGeometry();
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), D = new THREE.Vector3(...d);
    const n = B.clone().sub(A).cross(D.clone().sub(A)).normalize();
    const w = opt.w ?? A.distanceTo(B), h = opt.h ?? A.distanceTo(D);
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, w, 0, w, h, 0, h], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return this.geo(mat, g, null, opt);
  }
  /** Parametric grid surface. fn(u,v,out) -> writes position; uv scaled by opt.uv. */
  surf(mat, nu, nv, fn, opt = {}) {
    const g = new THREE.BufferGeometry(), p = [], uv = [], cs = [], idx = [], o = { x: 0, y: 0, z: 0, u: 0, v: 0, c: null };
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      o.u = i / nu; o.v = j / nv; o.c = null; fn(i / nu, j / nv, o); p.push(o.x, o.y, o.z); uv.push(o.u, o.v);
      if (o.c !== null) { const c = typeof o.c === 'number' ? [o.c, o.c, o.c] : o.c; cs.push(c[0], c[1], c[2]); }
    }
    const W = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * W + i; idx.push(a, a + 1, a + W + 1, a, a + W + 1, a + W); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (cs.length === p.length) g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3));
    g.setIndex(idx); g.computeVertexNormals();
    this.geo(mat, g, null, opt); g.dispose(); return this;
  }

  /** Emit meshes. mats: name -> material. */
  build(mats, { cast = true, receive = true, name = '' } = {}) {
    const grp = new THREE.Group(); grp.name = name;
    for (const [mat, b] of this.b) {
      const m = typeof mat === 'string' ? mats[mat] : mat;
      if (!m) throw new Error('missing material ' + mat);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(b.p.slice(0, b.v * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(b.n.slice(0, b.v * 3), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(b.u.slice(0, b.v * 2), 2));
      g.setAttribute('color', new THREE.BufferAttribute(b.c.slice(0, b.v * 3), 3));
      g.setIndex(new THREE.BufferAttribute(b.v < 65536 ? new Uint16Array(b.i.subarray(0, b.k)) : b.i.slice(0, b.k), 1));
      const mesh = new THREE.Mesh(g, m);
      mesh.name = `${name}:${typeof mat === 'string' ? mat : m.name}`;
      mesh.castShadow = cast && !m.userData.noCast; mesh.receiveShadow = receive && !m.userData.noReceive;
      grp.add(mesh);
    }
    this.b.clear();
    return grp;
  }
}
const UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);
