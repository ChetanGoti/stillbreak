import * as THREE from 'three';
import { G } from '../core/globals.js';
import { TAU, clamp, lerp, rng, sstep } from '../core/util.js';

// Everything that belongs to nitro and drifting: jets, light trails, fire and rubber on the road, sparks, smoke, streaks and shock rings.
// All of it is silent (and draws nothing) until the rider uses one of them.
const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const inst = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
const PRE = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const FIRE = 'vec3 fire(float h){ return mix(mix(vec3(1.5,0.16,0.02),vec3(4.4,1.35,0.18),smoothstep(0.0,0.5,h)),vec3(6.0,4.2,2.3),smoothstep(0.5,1.0,h)); }';

/** Two exhaust flames on the rear axle pegs. They hang off the bike, so they flip and whip with it. */
class Jets {
  constructor(hero) {
    const NA = 14, NV = 26, p = [], ix = []; for (let j = 0; j <= NV; j++) for (let i = 0; i <= NA; i++) { const a = i / NA * TAU; p.push(Math.cos(a), Math.sin(a), j / NV); } for (let j = 0; j < NV; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + NA + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); this.u = { uB: { value: 0 }, uT: { value: 0 }, uK: { value: 0 } }; this.grp = new THREE.Group(); this.grp.position.copy(hero.bike.rear.position); hero.bike.rear.parent.add(this.grp);
    const m = new THREE.ShaderMaterial({ ...ADD, uniforms: this.u, vertexShader: `uniform float uB,uT,uK; varying float vV; varying vec3 vN; varying vec3 vE; void main(){ float v=position.z; vV=v; float r=mix(0.020,0.080,smoothstep(0.0,0.22,v))*(1.0-pow(v,1.5))*(1.0+0.16*sin(v*21.0-uT*74.0)+0.10*sin(v*47.0-uT*131.0))*(0.55+0.45*uB+uK*0.5); float L=(1.05+0.14*sin(uT*57.0)+0.09*sin(uT*97.0)+uK*1.3)*uB; vec3 q=vec3(position.xy*r,v*L); q.y+=v*v*0.10*L; vec4 mv=modelViewMatrix*vec4(q,1.0); vN=normalize(normalMatrix*vec3(position.xy,0.12)); vE=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform float uB,uT; varying float vV; varying vec3 vN; varying vec3 vE; ${FIRE} void main(){ float f=pow(abs(dot(normalize(vN),normalize(vE))),1.7); float d=pow(0.5+0.5*cos(vV*46.0-0.8),8.0)*exp(-vV*3.4); vec3 c=mix(vec3(1.1,3.2,7.5),fire(1.0-vV*0.95),smoothstep(0.06,0.34,vV)); gl_FragColor=vec4((c*(1.0-smoothstep(0.35,1.0,vV))*f+vec3(5.0,6.0,7.0)*d*f)*min(uB*1.6,1.0),1.0); }` });
    for (const s of [-1, 1]) { const q = new THREE.Mesh(g, m); q.position.x = s * 0.105; q.rotation.y = s * 0.05; q.frustumCulled = false; q.renderOrder = 8; q.userData.fx = true; this.grp.add(q); }
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ ...ADD, uniforms: this.u, vertexShader: 'uniform float uB,uK; varying vec2 vQ; void main(){ vQ=position.xy*2.0; vec4 mv=modelViewMatrix*vec4(0.0,0.0,0.16,1.0); mv.xy+=position.xy*(1.5+uK*2.6)*uB; gl_Position=projectionMatrix*mv; }', fragmentShader: 'uniform float uB,uT; varying vec2 vQ; void main(){ float r=length(vQ); float a=pow(max(1.0-r,0.0),2.6); gl_FragColor=vec4(vec3(1.9,0.80,0.24)*a*uB*(0.9+0.1*sin(uT*83.0)),1.0); }' })); this.glow.frustumCulled = false; this.glow.renderOrder = 8; this.glow.userData.fx = true; this.grp.add(this.glow); this.grp.visible = false;
  }
  update(S, t) { this.u.uB.value = S.burning ? Math.max(0.35, S.boost) : S.boost * S.boost; this.u.uK.value = S.kick; this.u.uT.value = t % 60; this.grp.visible = S.boost > 0.02; }
}

/** Camera-facing light ribbons traced through the air by the pegs. */
class Trail {
  constructor(n = 200, life = 1.15) {
    this.n = n; this.life = life; this.h = []; const g = new THREE.BufferGeometry(), ix = []; for (const [k, d] of [['position', 3], ['dir', 3], ['at', 3]]) { const a = new THREE.BufferAttribute(new Float32Array(n * 2 * d), d); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } for (let i = 0; i < n - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...ADD, vertexShader: 'attribute vec3 dir,at; varying vec3 vA; void main(){ vA=at; vec4 mv=viewMatrix*vec4(position,1.0); vec3 d=(viewMatrix*vec4(dir,0.0)).xyz; vec3 s=normalize(cross(d,mv.xyz)+1e-6); mv.xyz+=s*at.x*max(0.008+at.y*0.035,-mv.z*0.0009); gl_Position=projectionMatrix*mv; }', fragmentShader: 'varying vec3 vA; void main(){ float e=1.0-vA.x*vA.x; float u=1.0-vA.y; vec3 c=mix(vec3(1.0,0.16,0.02),vec3(2.0,0.86,0.26),u*u); gl_FragColor=vec4(c*e*u*u*vA.z*0.62,1.0); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.visible = false;
  }
  push(p, k) { const h = this.h, q = { x: p.x, y: p.y, z: p.z, a: 0, k }; if (k && h[1]?.k && near(p, h[1], 0.25)) { h[0] = q; return; } if (k && !h[0]?.k) h.unshift({ ...q, k: 0 }); /* a new ribbon starts from nothing, so it is never joined to the last one */ h.unshift(q); while (h.length > this.n) h.pop(); }
  end() { if (this.h[0]?.k) this.h.unshift({ ...this.h[0], k: 0 }); }
  shift(dx, dz) { for (const q of this.h) { q.x += dx; q.z += dz; } }
  clear() { this.h.length = 0; this.mesh.visible = false; }
  update(dt) {
    const H = this.h; for (const q of H) q.a += dt / this.life; while (H.length && H[H.length - 1].a >= 1) H.pop(); this.mesh.visible = H.length > 2; if (!this.mesh.visible) return; const { position: P, dir: D, at: A } = this.mesh.geometry.attributes;
    for (let i = 0; i < this.n; i++) { const q = H[Math.min(i, H.length - 1)], a = H[Math.max(0, Math.min(i, H.length - 1) - 1)], b = H[Math.min(i + 1, H.length - 1)], k = i < H.length ? q.k : 0; for (const s of [0, 1]) { const j = i * 2 + s; P.setXYZ(j, q.x, q.y, q.z); D.setXYZ(j, a.x - b.x, a.y - b.y, a.z - b.z); A.setXYZ(j, s * 2 - 1, q.a, k); } } P.needsUpdate = D.needsUpdate = A.needsUpdate = true;
  }
}

/** A line left on the ground by one tyre: burning under nitro, rubbed dark in a slide. */
class Track {
  constructor(n = 420) {
    this.n = n; this.h = []; const g = new THREE.BufferGeometry(), ix = []; for (const [k, d] of [['position', 3], ['at', 4]]) { const a = new THREE.BufferAttribute(new Float32Array(n * 2 * d), d); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } for (let i = 0; i < n - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...PRE, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, uniforms: { tN: G.tNoise, uT: { value: 0 } }, vertexShader: 'attribute vec4 at; varying vec4 vA; varying vec2 vP; void main(){ vA=at; vP=position.xz; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform sampler2D tN; uniform float uT; varying vec4 vA; varying vec2 vP; ${FIRE} void main(){ float x=abs(vA.x), age=vA.y; float n=texture2D(tN,vP*0.9+vec2(0.0,uT*0.35)).r*0.6+texture2D(tN,vP*3.1).b*0.4; float heat=vA.z*exp(-age*1.0); float core=smoothstep(0.55*(0.35+n),0.0,x)*smoothstep(0.34,0.70,n+heat*0.30), halo=pow(max(1.0-x,0.0),2.0)*0.10; vec3 c=fire(clamp(heat*heat*(0.15+n*0.75),0.0,1.0))*(core*0.62+halo)*heat; float s=vA.w*smoothstep(0.34,0.22,x)*(0.55+0.6*n)*(1.0-smoothstep(3.5,7.0,age))*0.62; gl_FragColor=vec4(c,clamp(s+heat*core*0.3,0.0,1.0)); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.visible = false;
  }
  push(p, rx, ry, rz, heat, skid) { const h = this.h, q = { x: p.x, y: p.y, z: p.z, rx, ry, rz, a: 0, heat, skid }, on = (o) => o && (o.heat || o.skid); if (on(h[1]) && near(p, h[1], 0.4)) { h[0] = q; return; } if (!on(h[0])) h.unshift({ ...q, heat: 0, skid: 0 }); h.unshift(q); while (h.length > this.n) h.pop(); }
  gap() { const q = this.h[0]; if (q && (q.heat || q.skid)) this.h.unshift({ ...q, heat: 0, skid: 0 }); }
  shift(dx, dz) { for (const q of this.h) { q.x += dx; q.z += dz; } }
  clear() { this.h.length = 0; this.mesh.visible = false; }
  update(dt, t) {
    const H = this.h; for (const q of H) q.a += dt; while (H.length && H[H.length - 1].a > 7) H.pop(); this.mesh.visible = H.length > 2; if (!this.mesh.visible) return; this.mesh.material.uniforms.uT.value = t % 100; const { position: P, at: A } = this.mesh.geometry.attributes, w = 0.17;
    for (let i = 0; i < this.n; i++) { const q = H[Math.min(i, H.length - 1)], on = i < H.length ? 1 : 0; for (const s of [0, 1]) { const j = i * 2 + s, k = (s * 2 - 1) * w; P.setXYZ(j, q.x + q.rx * k, q.y + q.ry * k + 0.012, q.z + q.rz * k); A.setXYZW(j, s * 2 - 1, q.a, q.heat * on, q.skid * on); } } P.needsUpdate = A.needsUpdate = true;
  }
}

/** Sparks (0), flame (1) and smoke or steam (2) in one draw call. */
class Embers {
  constructor(T, n = 3000) {
    this.n = n; this.i = 0; this.live = 0; this.R = rng(731); this.p = inst(n, 4); this.v = inst(n, 3); this.a = inst(n, 3); this.life = new Float32Array(n); this.max = new Float32Array(n).fill(1); this.size = new Float32Array(n); this.kind = new Uint8Array(n); this.floor = new Float32Array(n); const g = quad(); g.setAttribute('iP', this.p); g.setAttribute('iV', this.v); g.setAttribute('iA', this.a); g.instanceCount = n; this.acc = {};
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...PRE, uniforms: { tP: { value: T.puff }, tN: G.tNoise }, vertexShader: 'attribute vec4 iP; attribute vec3 iV,iA; varying vec2 vQ; varying vec3 vA; varying float vN; void main(){ vec4 mv=viewMatrix*vec4(iP.xyz,1.0); vec3 vv=(viewMatrix*vec4(iV,0.0)).xyz; float sp=length(vv.xy); vec2 q=position.xy; if(iA.y<0.5){ vec2 d=sp>0.05?vv.xy/sp:vec2(0.0,1.0); float rs=max(iP.w,-mv.z*0.0009); mv.xy+=d*q.y*(rs+min(sp*0.020,0.42))+vec2(d.y,-d.x)*q.x*rs; } else { float c=cos(iA.z*40.0),s=sin(iA.z*40.0); mv.xy+=mat2(c,-s,s,c)*q*iP.w; } vQ=q; vA=iA; vN=iA.y<0.5?1.0:smoothstep(0.7,3.2,-mv.z); gl_Position=iA.x<=0.0?vec4(2.0,2.0,2.0,1.0):projectionMatrix*mv; }',
      fragmentShader: `uniform sampler2D tP,tN; varying vec2 vQ; varying vec3 vA; varying float vN; ${FIRE} void main(){ float u=vA.x; if(vA.y<0.5){ float e=max(1.0-dot(vQ,vQ),0.0); gl_FragColor=vec4(fire(u*0.95+0.05)*e*e*min(u*2.5,1.0)*1.3,0.0); } else { float m=texture2D(tP,vQ*0.5+0.5).a; float n=texture2D(tN,vQ*0.16+vA.z*7.0).r; if(vA.y<1.5){ float a=m*smoothstep(1.0-u*0.95,1.35-u*0.75,n+m*0.55)*u*vN; gl_FragColor=vec4(fire(clamp(u*u*0.95*(0.4+m),0.0,1.0))*a*0.55,a*0.30); } else { float a=m*(0.45+0.8*n)*u*vN*(1.0-pow(u,7.0))*(vA.y>2.5?0.42:0.40); vec3 c=vA.y>2.5?vec3(0.80,0.90,0.90):vec3(0.46,0.45,0.42); gl_FragColor=vec4(c*a,a); } } }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false;
  }
  put(kind, x, y, z, vx, vy, vz, size, life, floor = -1e9) { const i = this.i; this.i = (i + 1) % this.n; this.p.setXYZW(i, x, y, z, size); this.v.setXYZ(i, vx, vy, vz); this.a.setXYZ(i, 1, kind, this.R()); this.life[i] = this.max[i] = life; this.size[i] = size; this.kind[i] = kind; this.floor[i] = floor; this.live = Math.max(this.live, life); }
  count(ch, rate, dt) { const a = (this.acc[ch] || 0) + rate * dt, n = Math.floor(a); this.acc[ch] = a - n; return n; }
  shift(dx, dz) { const p = this.p.array; for (let i = 0; i < this.n; i++) { p[i * 4] += dx; p[i * 4 + 2] += dz; } }
  clear() { this.life.fill(0); this.live = 0; this.mesh.visible = false; for (let i = 0; i < this.n; i++) this.a.setX(i, 0); this.a.needsUpdate = true; }
  update(dt) {
    this.live -= dt; this.mesh.visible = this.live > -dt; if (!this.mesh.visible) return; const p = this.p.array, v = this.v.array, a = this.a.array;
    for (let i = 0; i < this.n; i++) { const j = i * 3; if (this.life[i] <= 0) { a[j] = 0; continue; } this.life[i] -= dt; const u = clamp(this.life[i] / this.max[i]), k = i * 4, q = this.kind[i], d = Math.exp(-(q ? 2.6 : 0.7) * dt); v[j] *= d; v[j + 2] *= d; v[j + 1] = v[j + 1] * d + (q === 0 ? -9.81 : q === 1 ? 2.6 : 0.8) * dt; p[k] += v[j] * dt; p[k + 1] += v[j + 1] * dt; p[k + 2] += v[j + 2] * dt; if (!q && p[k + 1] < this.floor[i] + 0.01 && v[j + 1] < 0) { p[k + 1] = this.floor[i] + 0.01; v[j + 1] *= -0.45; v[j] *= 0.7; v[j + 2] *= 0.7; } if (q) p[k + 3] = this.size[i] * (1 + (1 - u) * (q === 1 ? 1.5 : 3.4)); a[j] = u; }
    this.p.needsUpdate = this.v.needsUpdate = this.a.needsUpdate = true;
  }
}

/** Frozen droplets hang all around the city; at nitro speed they become lines. */
class Streaks {
  constructor(n = 460) { const R = rng(88), g = quad(), p = inst(n, 4); for (let i = 0; i < n; i++) p.setXYZW(i, R(), R(), R(), R()); g.setAttribute('iP', p); g.instanceCount = n; this.u = { uB: { value: 0 }, uV: { value: new THREE.Vector3(0, 0, -1) }, uC: { value: new THREE.Vector3() } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...ADD, uniforms: this.u, vertexShader: 'attribute vec4 iP; uniform float uB; uniform vec3 uV,uC; varying vec2 vQ; varying float vA; void main(){ const vec3 B=vec3(44.0,18.0,44.0); vec3 w=uC+mod(iP.xyz*B-uC,B)-B*0.5; float sp=length(uV); vec3 d=uV/max(sp,0.1); vec3 c=w-cameraPosition; float ax=length(c-d*dot(c,d)); vec4 mv=viewMatrix*vec4(w+d*position.y*sp*0.024*(0.6+iP.w),1.0); vec3 vd=(viewMatrix*vec4(d,0.0)).xyz; vec3 s=normalize(cross(vd,mv.xyz)+1e-6); mv.xyz+=s*position.x*max(0.006+0.006*iP.w,-mv.z*0.0008); vQ=position.xy; vec3 e=abs(w-uC)/(B*0.5); vA=uB*smoothstep(1.5,3.6,ax)*smoothstep(0.6,2.5,-mv.z)*(1.0-smoothstep(0.75,1.0,max(e.x,max(e.y,e.z))))*(0.35+0.65*iP.w); gl_Position=projectionMatrix*mv; }', fragmentShader: 'varying vec2 vQ; varying float vA; void main(){ float a=(1.0-vQ.x*vQ.x)*pow(1.0-abs(vQ.y),0.7)*vA; gl_FragColor=vec4(vec3(0.95,1.10,1.05)*a*0.85,1.0); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.visible = false; }
  update(S, rp, k) { this.mesh.visible = k > 0.03; if (!this.mesh.visible) return; const v = this.u.uV.value; if (S.air) v.copy(S.vel); else v.set(Math.sin(S.yaw) * S.v, S.fw.y * S.v, -Math.cos(S.yaw) * S.v); this.u.uB.value = k; this.u.uC.value.copy(rp).addScaledVector(v, 0.22); }
}

/** A ring of torn air standing across the line of travel. */
class Ring {
  constructor() { this.u = { uT: { value: 9 }, uR: { value: 12 }, uC: { value: new THREE.Vector3(1, 1, 1) }, tN: G.tNoise }; this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...ADD, uniforms: this.u, vertexShader: 'uniform float uT,uR; varying vec2 vQ; void main(){ vQ=position.xy; float r=0.5+uR*(1.0-exp(-uT*5.0)); gl_Position=projectionMatrix*modelViewMatrix*vec4(position.xy*r,0.0,1.0); }', fragmentShader: 'uniform float uT; uniform vec3 uC; uniform sampler2D tN; varying vec2 vQ; void main(){ float r=length(vQ), a=atan(vQ.y,vQ.x)/6.2831853; float n=texture2D(tN,vec2(a*2.0,uT*0.4)).r; float w=0.035+0.10*uT; float e=exp(-pow((r-0.86+(n-0.4)*0.22)/w,2.0))*smoothstep(0.18,0.62,n+0.12), h=smoothstep(0.25,0.9,r)*(1.0-smoothstep(0.88,0.95,r))*0.14*n; gl_FragColor=vec4(uC*(e*0.55*(0.4+n)+h)*exp(-uT*5.6),1.0); }' })); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 8; }
  fire(p, d, R, c) { this.mesh.position.copy(p); this.mesh.quaternion.setFromUnitVectors(Z, d); this.u.uT.value = 0; this.u.uR.value = R; this.u.uC.value.set(...c); this.mesh.visible = true; }
  update(dt) { if (this.mesh.visible && (this.u.uT.value += dt) > 1) this.mesh.visible = false; }
}

export class Rush {
  constructor(app) { const T = app.T; this.app = app; this.jets = new Jets(app.hero); this.trails = [new Trail(), new Trail()]; this.tracks = [new Track(), new Track()]; this.embers = new Embers(T); this.streaks = new Streaks(); this.rings = [new Ring(), new Ring()]; this.boomT = 9; const hide = [this.streaks.mesh, ...this.rings.map((r) => r.mesh)]; app.scene.add(...this.trails.map((t) => t.mesh), ...this.tracks.map((t) => t.mesh), this.embers.mesh, ...hide); app.worlds.story.hideInReflection.push(...hide, ...this.tracks.map((t) => t.mesh)); }
  clear() { for (const t of [...this.trails, ...this.tracks]) t.clear(); this.embers.clear(); this.boomT = 9; for (const r of this.rings) r.mesh.visible = false; }
  shift(dx, dz) { for (const t of [...this.trails, ...this.tracks, this.embers]) t.shift(dx, dz); for (const r of this.rings) { r.mesh.position.x += dx; r.mesh.position.z += dz; } if (this.boomP) { this.boomP.x += dx; this.boomP.z += dz; } }
  dir(S) { return S.air ? _d.copy(S.vel).normalize() : _d.set(Math.sin(S.yaw), S.fw.y, -Math.cos(S.yaw)).normalize(); }
  event(e) {
    const S = this.app.sim, E = this.embers, R = E.R, h = this.app.hero.hubR; if (!h) return;
    if (e.type === 'nitro') { const d = this.dir(S), v = Math.max(6, S.speed); this.rings[0].fire(_p.copy(h).addScaledVector(d, -0.4), d, 3.4, [2.6, 1.3, 0.5]); this.app.cam.shake = Math.max(this.app.cam.shake, 0.9); for (let i = 0; i < 150; i++) { const b = R.range(2, 13), o = R.range(0, 2.8), a = R() * TAU; E.put(0, h.x, h.y, h.z, d.x * (v * 0.6 - b) - d.z * Math.cos(a) * o, Math.sin(a) * o + 1.4 + d.y * v * 0.6, d.z * (v * 0.6 - b) + d.x * Math.cos(a) * o, R.range(0.006, 0.014), R.range(0.3, 0.95), S.air ? -1e9 : S.p.y); } const wet = S.surf === 'water' && !S.air; for (let i = 0; i < 26; i++) E.put(wet ? 3 : 1, h.x + R.gauss() * 0.2, h.y + R.gauss() * 0.15, h.z + R.gauss() * 0.2, d.x * R.range(-3, 4), R.range(0, 1.6), d.z * R.range(-3, 4), R.range(0.14, 0.34), R.range(0.25, 0.6)); }
    if (e.type === 'boom') { const d = this.dir(S); this.rings[1].fire(_p.copy(this.app.rp).setY(this.app.rp.y + 0.9), d, 15, [1.5, 1.9, 1.9]); this.boomT = 0; this.boomP = _p.clone(); this.app.cam.shake = Math.max(this.app.cam.shake, 0.8); }
    if (e.type === 'shatter') { for (const t of this.trails) t.end(); for (const t of this.tracks) t.gap(); this.tr = this.tf = false; }
    if (e.type === 'nitroEnd') { const d = this.dir(S), v = S.speed; for (let i = 0; i < 9; i++) E.put(1, h.x, h.y, h.z, d.x * v * R.range(0.5, 0.9), R.range(0, 1), d.z * v * R.range(0.5, 0.9), R.range(0.10, 0.22), R.range(0.12, 0.3)); }
  }
  update(dt, app) {
    const S = app.sim, H = app.hero, E = this.embers, R = E.R, B = H.hubR, F = H.hubF, L = app.gfx.look, m = app.motion ?? 1, b = S.boost; this.jets.update(S, app.time); this.boomT += dt;
    // S.v is horizontal: the long fall at the end of the city is not speed
    L.boost = b * m; const over = clamp((S.v - 20) / 18); this.streaks.update(S, app.rp, Math.max(b * 0.6, over) * clamp((S.v - 16) / 8)); for (const r of this.rings) r.update(dt);
    if (this.boomT < 0.7 && L.pulse.w <= 0) { _p.copy(this.boomP).project(app.cam.cam); L.pulse.set(clamp(_p.x * 0.5 + 0.5, -0.5, 1.5), clamp(_p.y * 0.5 + 0.5, -0.5, 1.5), this.boomT * 1.9, (1 - this.boomT / 0.7) * 0.9 * m); }
    if (B && S.mode !== 'broken') {
      const fx = Math.sin(S.yaw), fz = -Math.cos(S.yaw), nx = Math.cos(S.yaw + S.driftAng), nz = Math.sin(S.yaw + S.driftAng), U = S.up, g = !S.air && S.mode === 'ride', wet = S.surf === 'water', v = S.speed, a = Math.abs(S.driftAng), slide = g && S.driftOn ? sstep(0.18, 0.5, a) * clamp(v / 9) : 0, r = 0.262;
      if (S.burning) for (const s of [0, 1]) { const k = (s * 2 - 1) * 0.11; this.trails[s].push(_p.set(B.x + nx * k, B.y, B.z + nz * k), Math.min(1, b * 1.3)); } else for (const t of this.trails) t.end();
      const cb = _c.set(B.x - U.x * r, B.y - U.y * r, B.z - U.z * r), rx = U.y * -fz, rz = U.y * fx, ry = -(U.x * -fz + U.z * fx), hot = g && !wet && S.burning ? Math.min(1, b * 1.2) : 0;
      if (g && !wet && (hot || slide > 0.05)) { this.tracks[0].push(cb, rx, ry, rz, hot, slide); this.tr = true; } else if (this.tr) { this.tracks[0].gap(); this.tr = false; }
      if (g && !wet && slide > 0.05) { this.tracks[1].push(_p.set(F.x - U.x * r, F.y - U.y * r, F.z - U.z * r), rx, ry, rz, 0, slide * 0.55); this.tf = true; } else if (this.tf) { this.tracks[1].gap(); this.tf = false; }
      const at = () => { const u = R() * dt * v; return [cb.x - fx * u, cb.y + 0.03, cb.z - fz * u]; };
      if (S.burning) { let n = E.count('f', g && !wet ? 210 : 46, dt); while (n--) { const [x, y, z] = at(); E.put(1, x, g ? y : B.y, z, fx * v * R.range(0.02, 0.16) + R.gauss() * 0.3, R.range(0.1, 0.9), fz * v * R.range(0.02, 0.16) + R.gauss() * 0.3, R.range(0.07, 0.19), R.range(0.35, 1.0)); } n = E.count('s', 230, dt); while (n--) { const [x, y, z] = at(); E.put(0, x, g ? y : B.y, z, fx * v * R.range(0.1, 0.6) + R.gauss() * 1.7, R.range(0.3, 3.6), fz * v * R.range(0.1, 0.6) + R.gauss() * 1.7, R.range(0.005, 0.012), R.range(0.3, 0.9), g ? cb.y : -1e9); } n = E.count('w', wet && g ? 90 : 22, dt); while (n--) { const [x, y, z] = at(); E.put(wet ? 3 : 2, x, y + 0.1, z, fx * v * R.range(0.05, 0.25) + R.gauss() * 0.7, R.range(0.4, 1.8), fz * v * R.range(0.05, 0.25) + R.gauss() * 0.7, R.range(0.16, 0.36), R.range(0.6, 1.4)); } }
      if (slide > 0.05) { const out = -S.driftDir, ox = -fz * out, oz = fx * out, damp = { street: 0.5, nave: 0.55, wet: 0.35, water: 1 }[S.surf] || 0; let n = E.count('d', 95 * slide * (1 - damp * 0.55), dt); while (n--) { const [x, y, z] = at(); E.put(damp > 0.3 ? 3 : 2, x, y + 0.05, z, fx * v * R.range(0.15, 0.45) + ox * R.range(0.4, 2.4), R.range(0.3, 1.3), fz * v * R.range(0.15, 0.45) + oz * R.range(0.4, 2.4), R.range(0.13, 0.30), R.range(0.6, 1.5)); } if (!wet && a > 0.45) { n = E.count('k', 260 * slide, dt); while (n--) { const [x, y, z] = at(); E.put(0, x + nx * S.driftDir * 0.12, y, z + nz * S.driftDir * 0.12, fx * v * R.range(0.35, 0.85) + ox * R.range(0.2, 3.4), R.range(0.3, 2.7), fz * v * R.range(0.35, 0.85) + oz * R.range(0.2, 3.4), R.range(0.005, 0.011), R.range(0.2, 0.7), cb.y); } } }
    }
    for (const t of this.trails) t.update(dt); for (const t of this.tracks) t.update(dt, app.time); E.update(dt);
  }
}
const near = (p, q, d) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2 < d * d;
const Z = new THREE.Vector3(0, 0, 1), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _c = new THREE.Vector3();
