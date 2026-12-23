import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const wrapPi = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };

export function rng(seed = 1) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.sign = () => (f() < 0.5 ? -1 : 1);
  f.gauss = () => (f() + f() + f() + f() - 2) * 0.85;
  return f;
}

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _c = new Map();
/** Cached linear-space colour from an sRGB hex. */
export function col(hex) {
  let c = _c.get(hex);
  if (!c) { c = new THREE.Color(hex); _c.set(hex, c); }
  return c;
}

/** Keyframed track lookup: [[key, v0, v1, ...], ...] with smooth interpolation. */
export function track(keys, x, out = []) {
  const n = keys.length;
  if (x <= keys[0][0]) { for (let i = 1; i < keys[0].length; i++) out[i - 1] = keys[0][i]; return out; }
  if (x >= keys[n - 1][0]) { for (let i = 1; i < keys[n - 1].length; i++) out[i - 1] = keys[n - 1][i]; return out; }
  let k = 0;
  while (k < n - 2 && keys[k + 1][0] <= x) k++;
  const a = keys[k], b = keys[k + 1];
  const t = sstep(a[0], b[0], x);
  for (let i = 1; i < a.length; i++) out[i - 1] = lerp(a[i], b[i], t);
  return out;
}

export function basisQuat(right, up, back, q) {
  _m.makeBasis(right, up, back);
  return q.setFromRotationMatrix(_m);
}
const _m = new THREE.Matrix4();
