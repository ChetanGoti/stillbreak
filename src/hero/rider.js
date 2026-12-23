import * as THREE from 'three';
import { Kit } from '../core/kit.js';
import { TAU, clamp, lerp, sstep, damp, col, rng } from '../core/util.js';
import { BB, CRANK } from './bike.js';

// Rest pose is upright with limbs hanging straight down, every bone at identity.
const HIPS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4, UA = [5, 8], FA = [6, 9], HA = [7, 10], TH = [11, 14], SH = [12, 15], FT = [13, 16];
const L_UA = 0.292, L_FA = 0.262, L_TH = 0.435, L_SH = 0.432;
const SHO = new THREE.Vector3(0.178, 0.452, 0.0), HIPJ = new THREE.Vector3(0.088, -0.035, 0);
const REST = []; REST[HIPS] = [0, 0, 0]; REST[SPINE] = [0, 0.12, 0]; REST[CHEST] = [0, 0.29, 0]; REST[NECK] = [0, 0.515, 0]; REST[HEAD] = [0, 0.595, 0];
for (const i of [0, 1]) { const s = i ? 1 : -1; REST[UA[i]] = [s * SHO.x, SHO.y, 0]; REST[FA[i]] = [s * SHO.x, SHO.y - L_UA, 0]; REST[HA[i]] = [s * SHO.x, SHO.y - L_UA - L_FA, 0]; REST[TH[i]] = [s * HIPJ.x, HIPJ.y, 0]; REST[SH[i]] = [s * HIPJ.x, HIPJ.y - L_TH, 0]; REST[FT[i]] = [s * HIPJ.x, HIPJ.y - L_TH - L_SH, 0]; }

const OR = '#ff5410', OR2 = '#d63d06', GR = '#2a2e33', GR2 = '#1d2024', REF = '#d9dfe0', GL = '#efe8d8', SKIN = '#b9805a';

class Loft {
  constructor() { this.p = []; this.uv = []; this.c = []; this.si = []; this.sw = []; this.i = []; }
  /** rings: {y,x,z,rx,rz,p,b:[[bone,w],..],c} stacked top to bottom or bottom to top */
  add(rings, seg = 28, capA = false, capB = false) {
    const base = this.p.length / 3; let run = 0;
    rings.forEach((r, j) => {
      if (j) run += Math.hypot(r.y - rings[j - 1].y, (r.z || 0) - (rings[j - 1].z || 0));
      for (let k = 0; k <= seg; k++) {
        const a = k / seg * TAU, ca = Math.cos(a), sa = Math.sin(a), e = 2 / (r.p || 2.2), sx = Math.sign(ca) * Math.abs(ca) ** e, sz = Math.sign(sa) * Math.abs(sa) ** e; const bulge = r.f ? r.f(a) : 1;
        this.p.push((r.x || 0) + sx * r.rx * bulge, r.y, (r.z || 0) + sz * r.rz * bulge); this.uv.push(k / seg * 2.2, run * 3.2);
        const c = col(typeof r.c === 'function' ? r.c(a) : r.c); this.c.push(c.r, c.g, c.b); const b = r.b; this.si.push(b[0][0], b[1] ? b[1][0] : 0, b[2] ? b[2][0] : 0, 0); this.sw.push(b[0][1], b[1] ? b[1][1] : 0, b[2] ? b[2][1] : 0, 0);
      }
    });
    const W = seg + 1, up = rings[1].y > rings[0].y;
    for (let j = 0; j < rings.length - 1; j++) for (let k = 0; k < seg; k++) { const a = base + j * W + k, b = a + 1, c = a + W, d = c + 1; if (up) this.i.push(a, c, b, b, c, d); else this.i.push(a, b, c, b, d, c); }
    const cap = (j, flip) => { const r = rings[j], o = this.p.length / 3; this.p.push(r.x || 0, r.y, r.z || 0); this.uv.push(0, 0); const c = col(typeof r.c === 'function' ? r.c(0) : r.c); this.c.push(c.r, c.g, c.b); this.si.push(r.b[0][0], r.b[1] ? r.b[1][0] : 0, 0, 0); this.sw.push(r.b[0][1], r.b[1] ? r.b[1][1] : 0, 0, 0); for (let k = 0; k < seg; k++) { const a = base + j * W + k; if (flip) this.i.push(o, a + 1, a); else this.i.push(o, a, a + 1); } };
    if (capA) cap(0, !up); if (capB) cap(rings.length - 1, up); return this;
  }
  mesh(mat, skel, bones) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4)); g.setIndex(this.i); g.computeVertexNormals();
    // weld the seam normals
    const N = g.attributes.normal, P = g.attributes.position, map = new Map(); for (let i = 0; i < P.count; i++) { const k = `${P.getX(i).toFixed(4)},${P.getY(i).toFixed(4)},${P.getZ(i).toFixed(4)}`; const l = map.get(k); if (l) l.push(i); else map.set(k, [i]); }
    for (const l of map.values()) if (l.length > 1) { const v = new THREE.Vector3(); l.forEach((i) => v.add(_a.fromBufferAttribute(N, i))); v.normalize(); l.forEach((i) => N.setXYZ(i, v.x, v.y, v.z)); }
    const m = new THREE.SkinnedMesh(g, mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.bind(skel, new THREE.Matrix4()); return m;
  }
}

export class Rider {
  constructor(T, uniforms) {
    this.root = new THREE.Group(); this.root.name = 'kai';
    this.bones = REST.map((r) => { const b = new THREE.Bone(); b.position.set(...r); this.root.add(b); return b; });
    this.root.updateMatrixWorld(true); this.skel = new THREE.Skeleton(this.bones);
    const flutter = (m, amt) => { m.onBeforeCompile = (s) => { s.uniforms.uFlut = uniforms.uFlut; s.uniforms.uT = uniforms.uT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uFlut; uniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>\n float fl = uFlut*${amt.toFixed(4)}; transformed += objectNormal*fl*(sin(position.y*38.0+uT*31.0+position.x*17.0)+0.7*sin(position.y*61.0-uT*43.0+position.z*29.0));`); }; m.customProgramCacheKey = () => 'flut' + amt; return m; };
    const cloth = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: T.clothN, normalScale: new THREE.Vector2(0.55, 0.55), ...o });
    const mJ = flutter(cloth({ roughness: 0.55, name: 'jacket', emissive: '#ff3c00', emissiveIntensity: 0.19 }), 0.0042), mT = flutter(cloth({ roughness: 0.88, name: 'trousers' }), 0.0024);
    this.mats = { mJ, mT };
    this.root.add(this.jacket().mesh(mJ, this.skel), this.trousers().mesh(mT, this.skel));
    this.hard(T);
    // animated state
    this.hip = new THREE.Vector3(0, 1.0, 0.22); this.pitch = 0.8; this.twist = 0; this.side = 0; this.headYaw = 0; this.headPitch = 0; this.elbow = [0, 0]; this.k = {};
  }
  jacket() {
    const L = new Loft(); const panel = (a) => { const s = Math.abs(Math.cos(a)); return s > 0.86 ? OR2 : OR; };
    const T = (y, w) => { if (y < 0.10) return [[HIPS, 1 - w], [SPINE, w]]; if (y < 0.27) return [[SPINE, 1 - w], [CHEST, w]]; return [[CHEST, 1]]; };
    const R = [[-0.115, 0.172, 0.128, 0.012], [-0.112, 0.180, 0.136, 0.012], [-0.075, 0.180, 0.138, 0.012], [-0.03, 0.172, 0.130, 0.008], [0.03, 0.160, 0.116, 0.004], [0.09, 0.157, 0.112, 0.002], [0.15, 0.163, 0.115, 0.002], [0.21, 0.174, 0.121, 0.003], [0.27, 0.184, 0.127, 0.004], [0.33, 0.190, 0.130, 0.004], [0.3595, 0.1902, 0.1286, 0.004], [0.360, 0.1912, 0.1296, 0.004], [0.382, 0.1912, 0.1286, 0.004], [0.3825, 0.190, 0.127, 0.004], [0.43, 0.180, 0.116, 0.006], [0.465, 0.150, 0.100, 0.008], [0.492, 0.110, 0.086, 0.006], [0.512, 0.082, 0.078, 0.000], [0.535, 0.076, 0.076, -0.004], [0.565, 0.079, 0.080, -0.008], [0.572, 0.074, 0.075, -0.008], [0.548, 0.066, 0.066, -0.006]];
    L.add(R.map(([y, rx, rz, z], j) => ({ y, rx, rz, z, p: 2.5, b: T(y, y < 0.10 ? sstep(-0.08, 0.10, y) : sstep(0.12, 0.27, y)), c: j < 3 ? GR : j > 17 ? OR2 : (y >= 0.360 && y <= 0.382 ? (a) => (Math.sin(a) > -0.2 ? REF : OR) : panel) })), 36);
    for (const i of [0, 1]) {
      const s = i ? 1 : -1, x = s * SHO.x, y0 = SHO.y;
      const A = [[0.052, 0.030, 0.045, -0.060], [0.040, 0.056, 0.066, -0.034], [0.018, 0.072, 0.078, -0.012], [-0.03, 0.074, 0.079, 0.0], [-0.09, 0.068, 0.072, 0], [-0.16, 0.062, 0.065, 0], [-0.22, 0.059, 0.061, 0], [-0.262, 0.058, 0.060, 0], [-0.292, 0.058, 0.061, 0], [-0.322, 0.056, 0.059, 0], [-0.3695, 0.053, 0.055, 0], [-0.370, 0.0535, 0.0555, 0], [-0.392, 0.0518, 0.0538, 0], [-0.3925, 0.0512, 0.0532, 0], [-0.43, 0.048, 0.050, 0], [-0.49, 0.043, 0.045, 0], [-0.528, 0.041, 0.043, 0], [-0.532, 0.036, 0.038, 0], [-0.556, 0.035, 0.037, 0]];
      L.add(A.map(([dy, rx, rz, dx], j) => { const y = y0 + dy; let b; if (dy > -0.10) { const w = sstep(0.045, -0.07, dy); b = [[CHEST, 1 - w], [UA[i], w]]; } else { const w = sstep(-L_UA + 0.055, -L_UA - 0.055, dy); b = [[UA[i], 1 - w], [FA[i], w]]; } return { x: x + s * dx, y, rx, rz, p: 2.1, b, c: j >= 16 ? GR : (dy <= -0.370 && dy >= -0.392 ? REF : (a) => (Math.cos(a) * s > 0.80 ? OR2 : OR)) }; }), 22);
    }
    return L;
  }
  trousers() {
    const L = new Loft();
    const P = [[0.03, 0.150, 0.106, 0.004], [0.0, 0.160, 0.116, 0.008], [-0.045, 0.168, 0.124, 0.012], [-0.09, 0.166, 0.122, 0.012], [-0.125, 0.140, 0.104, 0.010], [-0.150, 0.080, 0.070, 0.004]];
    L.add(P.map(([y, rx, rz, z]) => ({ y, rx, rz, z, p: 2.4, b: [[HIPS, 1]], c: GR })), 28, false, true);
    for (const i of [0, 1]) {
      const s = i ? 1 : -1, x = s * HIPJ.x, y0 = HIPJ.y;
      const A = [[0.045, 0.062, 0.084, 0.0], [0.01, 0.080, 0.100, 0.004], [-0.05, 0.086, 0.100, 0.004], [-0.13, 0.081, 0.092, 0], [-0.22, 0.074, 0.082, -0.002], [-0.31, 0.067, 0.073, -0.004], [-0.375, 0.064, 0.069, -0.006], [-0.41, 0.064, 0.071, -0.008], [-0.435, 0.063, 0.071, -0.008], [-0.46, 0.062, 0.069, -0.005], [-0.50, 0.060, 0.066, 0.002], [-0.57, 0.061, 0.069, 0.007], [-0.66, 0.056, 0.063, 0.007], [-0.75, 0.050, 0.055, 0.003], [-0.81, 0.050, 0.055, 0.0], [-0.845, 0.054, 0.060, -0.002], [-0.850, 0.047, 0.052, -0.002], [-0.880, 0.038, 0.042, 0]];
      L.add(A.map(([dy, rx, rz, z], j) => { let b; if (dy > -0.16) { const w = sstep(0.07, -0.13, dy); b = [[HIPS, 1 - w], [TH[i], w]]; } else if (dy > -0.6) { const w = sstep(-L_TH + 0.065, -L_TH - 0.065, dy); b = [[TH[i], 1 - w], [SH[i], w]]; } else { const w = sstep(-0.80, -0.885, dy) * 0.5; b = [[SH[i], 1 - w], [FT[i], w]]; } return { x, y: y0 + dy, z, rx, rz, p: 2.1, b, c: j > 15 ? '#8d8a80' : (dy < -0.34 && dy > -0.52 ? (a) => (Math.sin(a) < -0.35 ? GR2 : GR) : (a) => (Math.cos(a) * s > 0.9 ? GR2 : GR)) }; }), 22);
    }
    return L;
  }
  /** Rigid parts parented to bones: head, helmet, backpack, gloves, shoes. */
  hard(T) {
    const M = this.hm = {
      skin: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, name: 'skin' }), shell: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.5, name: 'shell' }),
      soft: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, normalMap: T.clothN, normalScale: new THREE.Vector2(0.3, 0.3), name: 'soft' }), gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.4, name: 'gloss' }), refl: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: '#cfe8ea', emissiveIntensity: 0.22, name: 'refl' }),
    };
    const add = (bone, k, name) => { const g = k.build(M, { name }); this.bones[bone].add(g); return g; };
    // head (faces -Z)
    const h = new Kit(); h.sphere('skin', 1, 28, [0, 0.085, -0.006], { s: [0.074, 0.105, 0.092], c: SKIN }); h.sphere('skin', 1, 18, [0, 0.022, -0.040], { s: [0.050, 0.042, 0.050], c: SKIN }); h.surf('soft', 26, 8, (u, v, o) => { const a = -u * TAU, y = lerp(-0.062, 0.070, v), w = Math.sin(v * Math.PI); o.x = Math.cos(a) * (0.060 + 0.017 * v + 0.004 * w); o.z = -0.010 + Math.sin(a) * (0.062 + 0.034 * v) - (Math.sin(a) < 0 ? 0.010 * Math.pow(-Math.sin(a), 6) * v : 0); o.y = y - 0.016 * v * Math.max(0, Math.sin(a)); }, { c: '#1f4a4c' }); h.cyl('soft', 0.052, 0.066, 0.20, 18, [0, -0.085, 0.004], { c: '#1f4a4c' });
    for (const s of [-1, 1]) h.sphere('skin', 1, 10, [s * 0.074, 0.072, 0.008], { s: [0.010, 0.026, 0.018], c: '#a96f4b' });
    h.surf('soft', 16, 8, (u, v, o) => { const a = lerp(0.12, 0.88, u) * Math.PI, y = lerp(0.105, 0.012, v); const r = lerp(0.094, 0.066, v); o.x = Math.cos(a) * r * 0.86; o.y = y; o.z = 0.004 + Math.sin(a) * r; }, { c: '#2a1d16' });
    h.surf('gloss', 24, 6, (u, v, o) => { const a = lerp(1.07, 1.93, u) * Math.PI, y = 0.090 - (v - 0.5) * 0.056 * (1 - 0.35 * Math.abs(u - 0.5) * 2); o.x = Math.cos(a) * 0.090; o.y = y; o.z = -0.010 + Math.sin(a) * 0.110 - Math.sin(v * Math.PI) * 0.004; }, { c: '#0f3d42' }); h.tube('gloss', [[-0.084, 0.095, -0.02], [-0.080, 0.092, 0.03]], 0.004, 5, { c: BLK }); h.tube('gloss', [[0.084, 0.095, -0.02], [0.080, 0.092, 0.03]], 0.004, 5, { c: BLK });
    // helmet: deep-cut shell with rim, vents, peak and rear reflector
    h.surf('shell', 48, 22, (u, v, o) => { const a = u * TAU, front = -Math.sin(a), cut = lerp(0.475, 0.70, sstep(0.95, -0.35, front)), t = v * cut * Math.PI, sx = 0.106, sy = 0.122, sz = 0.128; o.x = Math.cos(a) * Math.sin(t) * sx; o.y = 0.108 + Math.cos(t) * sy; o.z = 0.004 + Math.sin(a) * Math.sin(t) * sz; const st = Math.abs(o.x) < 0.017 ? 1 : 0; const C = st ? col('#ff5410') : col('#e9eeee'); o.c = [C.r, C.g, C.b]; }, {});
    { const rim = []; for (let i = 0; i < 40; i++) { const a = i / 40 * TAU, front = -Math.sin(a), cut = lerp(0.475, 0.70, sstep(0.95, -0.35, front)), t = cut * Math.PI; rim.push([Math.cos(a) * Math.sin(t) * 0.105, 0.108 + Math.cos(t) * 0.122, 0.004 + Math.sin(a) * Math.sin(t) * 0.127]); } h.tube('soft', rim, 0.0062, 8, { closed: true, n: 80, c: '#1b1d20' }); }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const t = 0.42 + i * 0.36, z = Math.cos(t + 0.55) * 0.112, y = 0.108 + Math.sin(Math.acos(clamp(z / 0.128, -1, 1))) * 0.108; h.sphere('soft', 1, 10, [s * 0.050, y - 0.004, -z], { s: [0.0085, 0.0085, 0.024], c: '#111315', r: [z * -4.5, 0, s * -0.4] }); }
    h.surf('shell', 18, 3, (u, v, o) => { const a = lerp(1.22, 1.78, u) * Math.PI, r = lerp(0.118, 0.158, v); o.x = Math.cos(a) * r * 0.92; o.y = 0.158 + v * 0.006 - Math.pow(Math.abs(u - 0.5) * 2, 2) * 0.016; o.z = Math.sin(a) * r; }, { c: '#1b1d20' }); h.box('refl', [0.052, 0.020, 0.006], [0, 0.090, 0.131], { r: [0.12, 0, 0], c: '#ff7a4a' });
    for (const s of [-1, 1]) h.tube('soft', [[s * 0.094, 0.06, -0.01], [s * 0.072, 0.0, -0.030], [s * 0.030, -0.030, -0.058], [0, -0.034, -0.062]], 0.0042, 5, { c: '#17191c' });
    this.head = add(HEAD, h, 'head');
    // backpack on the chest bone (origin 0,0.29,0)
    const b = new Kit(); const pack = (w, hh, d, y, z, c, m = 'soft') => b.surf(m, 32, 16, (u, v, o) => { const a = u * TAU, t = v * Math.PI, e = 0.42, sg = (q) => Math.sign(q) * Math.abs(q) ** e; const r = Math.abs(Math.sin(t)) ** 0.42; o.x = sg(Math.cos(a)) * r * w; o.z = z + sg(Math.sin(a)) * r * d; o.y = y + sg(Math.cos(t)) * hh; o.u *= 2; o.v *= 2; }, { c });
    pack(0.128, 0.170, 0.062, 0.020, 0.180, '#24383c'); pack(0.098, 0.074, 0.020, -0.045, 0.244, '#1c2c30'); b.box('refl', [0.165, 0.014, 0.004], [0, 0.070, 0.243], { c: REF }); b.box('soft', [0.05, 0.012, 0.03], [0, 0.196, 0.165], { c: '#141a1c' });
    b.cyl('gloss', 0.018, 0.018, 0.125, 12, [0.128, -0.05, 0.185], { c: '#c79a4b' });
    for (const s of [-1, 1]) { b.tube('soft', [[s * 0.075, 0.180, 0.135], [s * 0.090, 0.202, 0.055], [s * 0.102, 0.168, -0.070], [s * 0.112, 0.060, -0.128], [s * 0.128, -0.060, -0.098], [s * 0.150, -0.110, 0.02], [s * 0.110, -0.125, 0.130]], 0.0125, 8, { c: '#17262a', n: 40 }); } b.tube('soft', [[-0.106, 0.09, -0.123], [0, 0.082, -0.136], [0.106, 0.09, -0.123]], 0.006, 6, { c: '#17262a' });
    this.pack = add(CHEST, b, 'pack');
    // gloves: bone -Y points to the knuckles, bar axis is X at (0,-0.083,-0.012)
    for (const i of [0, 1]) { const s = i ? 1 : -1, g = new Kit(); g.cyl('soft', 0.033, 0.036, 0.046, 16, [0, -0.004, 0], { c: GL }); g.torus('soft', 0.034, 0.005, 16, 6, [0, 0.018, 0], { r: [Math.PI / 2, 0, 0], c: '#c9bfa8' }); g.sphere('soft', 1, 16, [0, -0.052, 0.006], { s: [0.044, 0.042, 0.021], c: GL }); for (let f = 0; f < 4; f++) { const x = (f - 1.5) * 0.0205; g.tube('soft', [[x, -0.066, 0.012], [x, -0.100, 0.010], [x, -0.112, -0.012], [x, -0.100, -0.036], [x, -0.080, -0.038]], 0.0102 - (f === 3 || f === 0 ? 0.0009 : 0), 8, { c: GL, n: 12 }); g.sphere('soft', 0.0095, 8, [x, -0.079, -0.038], { c: GL }); g.box('soft', [0.014, 0.012, 0.007], [x, -0.084, 0.0185], { c: '#c9bfa8' }); } g.tube('soft', [[-s * 0.030, -0.030, -0.002], [-s * 0.044, -0.056, -0.022], [-s * 0.034, -0.082, -0.036]], 0.0115, 8, { c: GL }); g.sphere('soft', 0.0112, 8, [-s * 0.034, -0.083, -0.037], { c: GL }); g.box('refl', [0.026, 0.010, 0.004], [0, -0.034, 0.026], { c: REF }); add(HA[i], g, 'glove'); }
    // shoes: ankle at origin, sole 0.088 below, toe forward (-Z)
    for (const i of [0, 1]) { const g = new Kit(), prof = (t) => 0.036 + 0.012 * Math.sin(clamp((t - 0.35) / 0.65) * Math.PI) - 0.004 * t; g.surf('soft', 24, 20, (u, v, o) => { const a = u * TAU, z = lerp(0.066, -0.190, v), w = prof(v) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(v * 2 - 1), 6))), top = lerp(0.032, -0.046, sstep(0.12, 0.72, v)), cy = (top - 0.074) / 2, ry = (top + 0.074) / 2; o.x = Math.cos(a) * w; o.y = cy + Math.sin(a) * ry * Math.sqrt(Math.max(0.02, 1 - Math.pow(Math.abs(v * 2 - 1), 7))); o.z = z; }, { c: '#e6ded0' }); g.surf('soft', 24, 16, (u, v, o) => { const a = u * TAU, z = lerp(0.070, -0.194, v), e = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(v * 2 - 1), 8))), w = (prof(v) + 0.004) * e; o.x = Math.cos(a) * w; o.y = -0.078 + Math.sign(Math.sin(a)) * Math.min(0.0115, Math.abs(Math.sin(a)) * 0.03); o.z = z; }, { c: '#8a5a38' }); for (let l = 0; l < 4; l++) g.box('soft', [0.036, 0.005, 0.007], [0, -0.012 - l * 0.012, -0.050 - l * 0.020], { r: [0.55, 0, 0], c: '#3d4247' }); g.box('refl', [0.030, 0.018, 0.003], [0, -0.030, 0.0675], { c: REF }); add(FT[i], g, 'shoe'); }
  }

  /** Solve one frame. S: sim view, bike: Bike, tp: trick pose, dt seconds (0 = snap). */
  update(S, bike, tp, dt) {
    const P = tp.poses, w = (n) => P[n] || 0, k = dt > 0 ? (r) => 1 - Math.exp(-r * dt) : () => 1;
    const water = S.surf === 'water' && !S.air, sp = clamp(S.speed / 15), ped = S.pedalling * (S.air ? 0 : 1), c = S.crank;
    const reach = S.air ? sstep(0.42, 0.10, S.tLand) : 0, comp = clamp(S.comp, -0.06, 0.34);
    // --- where the hips want to be
    let hx = Math.sin(c) * 0.034 * ped - S.lean * (S.air ? 0.02 : 0.085), hy = 1.02 - 0.05 * sp * (1 - ped) + 0.02 * ped, hz = 0.235, pit = 0.80 + 0.12 * sp + 0.08 * ped;
    if (water) { hy -= 0.075; hz += 0.075; pit -= 0.12; }
    hy -= S.crouch * 0.24; hz += S.crouch * 0.05; pit += S.crouch * 0.20;
    if (S.air) { hy = lerp(0.93, 1.05, reach); hz = lerp(0.20, 0.235, reach); pit = lerp(0.86, 0.76, reach); if (S.airT < 0.22) hy += 0.10 * (1 - S.airT / 0.22); }
    hy -= comp * 1.05; hz += comp * 0.10; pit += comp * 0.55; const mn = S.manual; hz += mn * 0.20; hy -= mn * 0.10; pit -= mn * 0.22;
    const mix = (v, t, a) => v + (t - v) * a;
    let q = w('tuck'); hy = mix(hy, 0.86, q); hz = mix(hz, 0.13, q); pit = mix(pit, 1.02, q);
    q = w('nofoot'); hy = mix(hy, 0.98, q); hz = mix(hz, 0.26, q); pit = mix(pit, 0.72, q);
    q = w('cancan'); hx = mix(hx, -0.07, q); hy = mix(hy, 1.0, q); hz = mix(hz, 0.24, q);
    q = w('table'); hx = mix(hx, 0.10, q); hy = mix(hy, 0.92, q); pit = mix(pit, 0.70, q);
    q = w('nohand'); hy = mix(hy, 0.90, q); hz = mix(hz, 0.17, q); pit = mix(pit, 0.10, q);
    q = w('onehand'); pit = mix(pit, 0.62, q); q = w('superman'); hy = mix(hy, 1.10, q); hz = mix(hz, 0.60, q); pit = mix(pit, 1.44, q);
    q = w('whip'); hy = mix(hy, 1.14, q); hz = mix(hz, 0.16, q); q = w('barspin'); hy = mix(hy, 0.94, q); hz = mix(hz, 0.19, q); pit = mix(pit, 0.50, q);
    const kh = k(S.air ? 13 : 17); this.hip.x += (hx - this.hip.x) * kh; this.hip.y += (hy - this.hip.y) * kh; this.hip.z += (hz - this.hip.z) * kh; this.pitch += (pit - this.pitch) * k(13);
    const tw = -S.steer * 0.16 + Math.sin(c) * 0.06 * ped + w('cancan') * 0.25 + w('table') * -0.25, sd = -S.lean * 0.10 + Math.sin(c) * -0.05 * ped; this.twist += (tw - this.twist) * k(9); this.side += (sd - this.side) * k(9);
    const hyaw = S.steer * -0.42 + (S.lookYaw || 0) + (tp.spin ? Math.sign(tp.spin) * 0.35 * w('tuck') : 0); this.headYaw += (clamp(hyaw, -1, 1) - this.headYaw) * k(7);
    const hp = tp.flip > 0.02 && tp.flip < 6.2 ? 0.55 : 0.02; this.headPitch += (hp - this.headPitch) * k(8);

    // --- spine
    const B = this.bones, H = this.hip; const qh = _qh.setFromEuler(_e.set(-this.pitch * 0.62, this.twist * -0.35, this.side * 0.5, 'YXZ')), qs = _qs.setFromEuler(_e.set(-this.pitch * 0.92, this.twist * 0.4, this.side, 'YXZ')), qc = _qc.setFromEuler(_e.set(-this.pitch * 1.06, this.twist, this.side * 1.2, 'YXZ'));
    B[HIPS].position.copy(H); B[HIPS].quaternion.copy(qh); B[SPINE].position.set(0, 0.12, 0).applyQuaternion(qh).add(H); B[SPINE].quaternion.copy(qs); B[CHEST].position.set(0, 0.17, 0).applyQuaternion(qs).add(B[SPINE].position); B[CHEST].quaternion.copy(qc);
    B[NECK].position.set(0, 0.225, 0).applyQuaternion(qc).add(B[CHEST].position); const qn = _qn.setFromEuler(_e.set(-this.pitch * 0.55 + this.headPitch * 0.4, this.headYaw * 0.5, 0, 'YXZ')); B[NECK].quaternion.copy(qn); B[HEAD].position.set(0, 0.080, 0).applyQuaternion(qn).add(B[NECK].position); B[HEAD].quaternion.setFromEuler(_e.set(-0.10 + this.headPitch, this.headYaw, (S.air ? 0 : S.lean) * 0.55, 'YXZ'));

    // --- hands
    bike.root.updateMatrixWorld(true); _inv.copy(this.root.matrixWorld).invert();
    const off = [Math.max(w('nohand'), w('barspin')), Math.max(w('nohand'), w('onehand'), w('barspin'))];
    for (const i of [0, 1]) {
      const s = i ? 1 : -1; const g = _t.setFromMatrixPosition(bike.grips[i].matrixWorld).applyMatrix4(_inv); // grip in rider space
      _m.multiplyMatrices(_inv, bike.grips[i].matrixWorld); const ax = _ax.setFromMatrixColumn(_m, 0).normalize(); // bar axis
      const A = _A.set(s * SHO.x, SHO.y - 0.29, 0).applyQuaternion(qc).add(B[CHEST].position); let free = off[i];
      if (free > 0.001) { const f = _f; if (w('nohand') > 0) f.set(s * 0.60, 1.36, 0.36); else if (w('onehand') > 0) f.set(0.62, 1.50, -0.10); else f.set(s * 0.33, 1.10, -0.10); g.lerp(f, sstep(0, 1, free)); ax.lerp(_x.set(1, 0, 0), free).normalize(); }
      // hand direction: from behind-above the grip, along the forearm
      const dir = _d.copy(g).sub(A).normalize(); dir.y = lerp(dir.y - 0.10, dir.y, free); dir.addScaledVector(ax, -dir.dot(ax)).normalize();
      const wrist = _w.copy(g).addScaledVector(dir, -0.083 * (1 - free * 0.3)); const back = _b.crossVectors(ax, _y.copy(dir).negate()); wrist.addScaledVector(back, 0.012);
      const pole = _p.set(s * 0.92, 0.10 - this.pitch * 0.2, 0.42 + free * 0.3).applyQuaternion(_qy.setFromAxisAngle(_yAx, this.twist)); this.limb(UA[i], FA[i], A, wrist, L_UA, L_FA, pole, 1);
      const hb = B[HA[i]]; hb.position.copy(B[FA[i]].position).addScaledVector(_e2.set(0, -1, 0).applyQuaternion(B[FA[i]].quaternion), L_FA); _y.copy(dir).negate(); _x.copy(ax).addScaledVector(_y, -ax.dot(_y)).normalize(); _z.crossVectors(_x, _y); _m.makeBasis(_x, _y, _z); hb.quaternion.setFromRotationMatrix(_m);
    }
    // --- feet
    for (const i of [0, 1]) {
      const s = i ? 1 : -1; const pd = _t.setFromMatrixPosition(bike.pedalT[i].matrixWorld).applyMatrix4(_inv); const px = s * 0.128; const ph = c + (i ? 0 : Math.PI); const toe = 0.10 * Math.sin(ph) * ped - 0.06 + reach * -0.12 + comp * 0.35;
      const an = _w.copy(pd); _m.multiplyMatrices(_inv, bike.pedalT[i].matrixWorld); const up = _y.setFromMatrixColumn(_m, 1).normalize(), fw = _z.setFromMatrixColumn(_m, 2).normalize(), rt = _x.setFromMatrixColumn(_m, 0).normalize(); an.addScaledVector(up, 0.089).addScaledVector(fw, 0.062).addScaledVector(rt, s * 0.012);
      let free = 0; const f = _f; if (w('nofoot') > 0) { free = w('nofoot'); f.set(s * 0.56, 0.60, 0.22); } if (w('superman') > 0) { free = w('superman'); f.set(s * 0.10, 1.16, 1.42); } if (w('whip') > 0) { free = w('whip'); f.set(s * 0.13, 0.80, 0.06); } if (i && w('cancan') > 0) { free = w('cancan'); f.set(-0.40, 0.80, -0.22); }
      const dab = i === (S.driftAng > 0 ? 1 : 0) ? sstep(0.18, 0.55, Math.abs(S.driftAng)) * (S.air ? 0 : 1) : 0; if (dab > free) { free = dab; f.set(s * 0.44, 0.15 + 0.44 * Math.tan(Math.min(0.7, Math.abs(S.lean))), -0.30); } // the inside foot comes off and skims the ground in a slide
      if (free > 0.001) { const e = sstep(0, 1, free); an.lerp(f, e); if (i && w('cancan') > 0) { an.y += Math.sin(e * Math.PI) * 0.28; an.z += Math.sin(e * Math.PI) * 0.05; } }
      const A = _A.set(s * HIPJ.x, HIPJ.y, 0).applyQuaternion(qh).add(H); const kneeOut = 0.22 + 0.10 * clamp(S.lean * s * 3, 0, 1) + (S.air ? 0.08 : 0); const pole = _p.set(s * kneeOut, 0.25, -1); if (w('superman') > 0.3) pole.set(0, -1, 0.1); this.limb(TH[i], SH[i], A, an, L_TH, L_SH, pole, -1);
      const fb = B[FT[i]]; fb.position.copy(B[SH[i]].position).addScaledVector(_e2.set(0, -1, 0).applyQuaternion(B[SH[i]].quaternion), L_SH); _qy.setFromEuler(_e.set(-toe - free * 0.5 - w('superman') * 1.0, s * -0.10, 0, 'YXZ')); _m.makeBasis(rt, up, fw); fb.quaternion.setFromRotationMatrix(_m).slerp(_id, free).multiply(_qy);
    }
  }
  /** Two-bone IK. sgn +1: hinge bends so the joint moves toward pole (elbow), -1: knee. */
  limb(b0, b1, A, T, l1, l2, pole, sgn) {
    const B = this.bones, d = _l1.copy(T).sub(A); let L = d.length(); const mx = (l1 + l2) * 0.9985; if (L > mx) { T.copy(A).addScaledVector(d, mx / L); L = mx; } if (L < 0.12) L = 0.12; d.normalize();
    const n = _l2.copy(pole).addScaledVector(d, -pole.dot(d)); if (n.lengthSq() < 1e-5) n.set(1, 0, 0); n.normalize(); const a = (l1 * l1 + L * L - l2 * l2) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)); const J = _l3.copy(A).addScaledVector(d, a).addScaledVector(n, h);
    const set = (bone, P, Q) => { const y = _l4.copy(P).sub(Q).normalize(), z = _l5.copy(n).multiplyScalar(sgn).addScaledVector(y, -sgn * n.dot(y)); z.normalize(); const x = _l6.crossVectors(y, z); _m2.makeBasis(x, y, z); bone.position.copy(P); bone.quaternion.setFromRotationMatrix(_m2); };
    set(B[b0], A, J); set(B[b1], J, T);
  }
}
const BLK = '#121416';
const v = () => new THREE.Vector3(), qn = () => new THREE.Quaternion();
const _a = v(), _t = v(), _ax = v(), _A = v(), _f = v(), _d = v(), _w = v(), _b = v(), _p = v(), _x = v(), _y = v(), _z = v(), _e2 = v(), _l1 = v(), _l2 = v(), _l3 = v(), _l4 = v(), _l5 = v(), _l6 = v(), _yAx = new THREE.Vector3(0, 1, 0);
const _e = new THREE.Euler(), _qh = qn(), _qs = qn(), _qc = qn(), _qn = qn(), _qy = qn(), _id = qn(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _inv = new THREE.Matrix4();
