import * as THREE from 'three';
import { G, WAKE_GLSL, SUN } from '../core/globals.js';
import { waveGLSL } from '../core/waveFn.js';
import { fbm } from '../core/tex.js';
import { clamp, lerp, sstep } from '../core/util.js';

const add = (s, o) => { for (const k in o) s.uniforms[k] = o[k]; };
const WPOS_V = ['#include <common>', '#include <common>\nvarying vec3 vWP;'], WPOS_V2 = ['#include <fog_vertex>', '#include <fog_vertex>\n vWP=(modelMatrix*vec4(transformed,1.0)).xyz;'];

/** Film of water over paving or marble: planar reflection, dry scuffed islands, ripples that wake near the rider. */
export function wetFloor(T, refl, { map, normalMap, scale = 0.25, dry = 1, tint = '#ffffff', film = 0.5, name = 'wet' }) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(0.8, 0.8), vertexColors: true, color: tint, roughness: 0.8, name });
  m.onBeforeCompile = (s) => {
    add(s, { tRefl: refl.tex, uReflM: refl.mat, uReflOn: refl.on, tNoise: G.tNoise, tRippleN: G.tRippleN, uWake: G.uWake, uWakeS: G.uWakeS, uPulse: G.uPulse, uPulseS: G.uPulseS, uT: G.uT, uDry: { value: dry }, uFilm: { value: film } });
    s.vertexShader = s.vertexShader.replace(...WPOS_V).replace(...WPOS_V2).replace('varying vec3 vWP;', 'varying vec3 vWP; varying vec4 vRef; uniform mat4 uReflM;').replace('vWP=(modelMatrix*vec4(transformed,1.0)).xyz;', 'vWP=(modelMatrix*vec4(transformed,1.0)).xyz; vRef=uReflM*vec4(vWP,1.0);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n varying vec3 vWP; varying vec4 vRef; uniform sampler2D tRefl,tNoise,tRippleN; uniform float uReflOn,uDry,uFilm; ${WAKE_GLSL}
      float gWet; vec3 gRip;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        { float n=texture2D(tNoise,vWP.xz*0.021).r*0.65+texture2D(tNoise,vWP.xz*0.083+0.3).r*0.35; float isl=smoothstep(0.52,0.62,n+(texture2D(tNoise,vWP.xz*0.6).b-0.5)*0.07)*uDry*step(vWP.y,0.06); gWet=1.0-isl; gWet=max(gWet*(1.0-smoothstep(0.03,0.12,vWP.y)*0.75),0.0);
          float aw=awake(vWP); vec2 w=vWP.xz; vec3 a=texture2D(tRippleN,w*0.11+vec2(uT*0.020,uT*0.013)*step(0.001,aw)).xyz-0.5, b=texture2D(tRippleN,w*0.43-vec2(uT*0.05,-uT*0.04)*step(0.001,aw)).xyz-0.5;
          vec2 q=w-uWake.xz; float rr=length(q); float ring=sin(rr*7.0-uT*16.0)*exp(-rr*0.36)*uWakeS; float pr=distance(w,uPulse.xz)-uPulse.w; ring+=sin(pr*3.0)*exp(-pr*pr*0.12)*uPulseS*1.4;
          gRip=vec3((a.xy*0.030+b.xy*0.012)*(0.45+2.6*aw)+normalize(q+1e-4)*ring*0.030,0.0);
          diffuseColor.rgb*=mix(1.0,0.52,gWet); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(0.82,1.02,1.0),gWet*0.6); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,0.16,gWet);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n { vec3 up=normalize((viewMatrix*vec4(gRip.x*3.0,1.0,gRip.y*3.0,0.0)).xyz); normal=normalize(mix(normal,up,gWet*0.92)); }`)
      .replace('#include <opaque_fragment>', `{ vec3 V=normalize(cameraPosition-vWP); float c=clamp(V.y,0.0,1.0); float F=0.045+0.955*pow(1.0-c,3.3); vec2 uv=vRef.xy/vRef.w+gRip.xy*vec2(0.55,1.35);
          vec3 R=texture2D(tRefl,uv).rgb; float k=gWet*uReflOn*F*step(0.0,vRef.w); outgoingLight=mix(outgoingLight,min(R,vec3(12.0))*vec3(0.93,1.0,0.99),clamp(k*(0.82+uFilm*0.3),0.0,0.97)); }\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'wetfloor' + name; m.userData.noCast = true; return m;
}

// Shared look of moving sea water. p.x along the crest, p.y up the face (metres), th thinness 0..1.
const WATER_FRAG = `
uniform sampler2D tNoise,tWaterN; uniform float uWaveT; varying vec3 vWP; varying vec4 vS;
float gFoam; float gThin; vec3 gBump;
void waterLook(vec2 p,float th,float foamBias,float scl,float t,out vec3 alb){
  vec2 q=p/scl; float flow=t*0.42;
  float st=texture2D(tNoise,vec2(q.x*0.21,q.y*0.020-flow*0.05)).a; float st2=texture2D(tNoise,vec2(q.x*0.055+0.4,q.y*0.011-flow*0.03)).a;
  vec2 wv=vec2(texture2D(tNoise,q*0.038+0.2).r+texture2D(tNoise,q*0.13+0.4).r*0.4,texture2D(tNoise,q*0.038+0.7).r+texture2D(tNoise,q*0.13+0.9).r*0.4)-0.7; float l1=texture2D(tNoise,q*vec2(0.165,0.070)+wv*0.55-vec2(0.0,flow*0.070)).g; float l2=texture2D(tNoise,q*vec2(0.42,0.23)+wv*0.7-vec2(0.0,flow*0.23)).b; float br=texture2D(tNoise,q*vec2(0.047,0.026)+vec2(0.0,-flow*0.026)).r;
  float patchy=smoothstep(0.34,0.74,br+(st2-0.5)*0.35); float lace=smoothstep(0.50,0.98,l1*0.85+l2*0.34)*patchy; float lines=smoothstep(0.62,0.98,st*0.80+st2*0.42)*(0.35+0.65*patchy);
  gFoam=clamp(lace*(foamBias*1.75)+lines*foamBias*0.80+smoothstep(0.52,0.95,foamBias)*0.85*(0.45+0.55*l2),0.0,1.0); gThin=th;
  vec3 deep=vec3(0.0035,0.050,0.062), mid=vec3(0.008,0.170,0.180), aqua=vec3(0.060,0.460,0.430);
  float v=th+(st-0.5)*0.20+(br-0.5)*0.22; alb=mix(deep,mid,smoothstep(0.02,0.45,v)); alb=mix(alb,aqua,smoothstep(0.38,0.98,v)); alb=mix(alb,vec3(0.80,0.88,0.87),gFoam);
  vec3 n1=texture2D(tWaterN,q*vec2(0.16,0.075)-vec2(0.0,flow*0.075)).xyz*2.0-1.0, n2=texture2D(tWaterN,q*vec2(0.055,0.021)-vec2(0.013*t,flow*0.021)).xyz*2.0-1.0, n3=texture2D(tWaterN,q*0.47+vec2(0.0,-flow*0.47)).xyz*2.0-1.0;
  gBump=vec3(n1.xy*0.36+n2.xy*0.34+n3.xy*0.16*(1.0-smoothstep(20.0,90.0,length(vWP-cameraPosition))),0.0);
}`;
const NORMAL_FRAG = `#include <normal_fragment_maps>
 { vec3 Tg=normalize(vTg), Bt=normalize(vBt); float fd=gl_FrontFacing?1.0:-1.0; normal=normalize(normal+(Tg*gBump.x+Bt*gBump.y)*mix(1.0,0.35,gFoam)*uBump*fd); }`;
const TUBE_FRAG = `#include <lights_fragment_maps>
 { vec3 Rw=reflect(normalize(vWP-cameraPosition),inverseTransformDirection(normal,viewMatrix)); float op=smoothstep(-0.10,0.55,dot(Rw,uOpen)); float in1=smoothstep(0.9,1.25,vS.w)*uTube; vec3 wall=mix(vec3(0.010,0.105,0.115),vec3(0.05,0.36,0.34),clamp(Rw.y*0.6+0.35,0.0,1.0)); radiance=mix(radiance,wall,(1.0-op)*mix(0.55,1.0,in1)*uTube); radiance*=mix(vec3(1.0),vec3(0.58,0.96,1.02),uTube*0.9); irradiance*=mix(vec3(1.0),vec3(0.80,1.0,1.02),uTube*0.8)*mix(1.0,0.62,in1); }`;
const GLOW_FRAG = `#include <emissivemap_fragment>
 { vec3 V=normalize(cameraPosition-vWP); vec3 L=${`vec3(${SUN.x.toFixed(4)},${SUN.y.toFixed(4)},${SUN.z.toFixed(4)})`}; vec3 N=inverseTransformDirection(normal,viewMatrix); float back=pow(clamp(dot(-V,L)*0.5+0.5,0.0,1.0),2.2); float thr=pow(clamp(dot(-N,L)*0.5+0.55,0.0,1.0),1.5);
   vec3 g=mix(vec3(0.010,0.150,0.150),vec3(0.16,0.92,0.72),gThin); totalEmissiveRadiance+=g*(back*0.95+0.30)*(0.25+thr)*(0.10+gThin*1.15)*(1.0-gFoam*0.55)*uGlow; totalEmissiveRadiance+=vec3(0.30,0.42,0.41)*gFoam*uFoamL; }`;

/** The rideable breaker: a single displaced sheet from outer spill to overhead lip. */
export class RideWave {
  constructor(route, { story }) {
    this.route = route; const [w0, w1, w2] = route.wave.W; this.u = { uW0: { value: new THREE.Vector4(...w0) }, uW1: { value: new THREE.Vector4(...w1) }, uW2: { value: new THREE.Vector4(...w2) }, uS0: { value: 0 }, uRider: { value: new THREE.Vector4(0, 0, 0, 0) }, uBump: { value: 1.25 }, uGlow: { value: 1 }, uFoamL: { value: 0.62 }, uTube: { value: 1 }, uOpen: { value: new THREE.Vector3() } }; { const f = route.frame(story ? 800 : 0, {}); this.u.uOpen.value.set(-f.fz * 0.93, 0.30, f.fx * 0.93).normalize(); }
    const S = []; if (story) for (let s = 736; s <= 906; s += 0.5) S.push(s); else { let s = -110, d = 1.6; const f = [0]; let a = 0; while (a < 64) { a += 0.42; f.push(a); } while (a < 620) { d = Math.min(9, 0.42 + (a - 64) * 0.022); a += d; f.push(a); } const b = []; a = 0; while (a > -26) { a -= 0.42; b.push(a); } while (a > -150) { d = Math.min(8, 0.42 + (-a - 26) * 0.035); a -= d; b.push(a); } b.reverse(); S.push(...b, ...f); }
    const Q = []; for (let i = 0; i < 14; i++) Q.push(-1 + i / 14); for (let i = 0; i < 26; i++) Q.push(i / 26); for (let i = 0; i <= 84; i++) Q.push(1 + i / 84);
    const ns = S.length, nq = Q.length, p = new Float32Array(ns * nq * 3), idx = []; for (let j = 0, k = 0; j < ns; j++) for (let i = 0; i < nq; i++) { p[k++] = S[j]; p[k++] = Q[i]; p[k++] = 0; } for (let j = 0; j < ns - 1; j++) for (let i = 0; i < nq - 1; i++) { const a = j * nq + i, b = a + nq; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(p.length), 3)); g.setIndex(idx);
    const m = (this.mat = new THREE.MeshStandardMaterial({ roughness: 0.09, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 1.25, alphaToCoverage: true, name: 'ridewave' })); const U = this.u;
    m.onBeforeCompile = (s) => {
      add(s, { ...U, tNoise: G.tNoise, tWaterN: G.tWaterN, uWaveT: G.uWaveT });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${waveGLSL}\nuniform float uS0,uWaveT; uniform vec4 uRider; varying vec3 vWP; varying vec4 vS; varying vec3 vTg; varying vec3 vBt;
        vec3 wp(float s,float q){ return vec3(wvX(s,q,uWaveT), wvY(s,q,uWaveT), -s); }
        float groove(float s,float x){ float ds=uRider.x-s; float b=smoothstep(-0.35,0.5,ds)*exp(-max(ds,0.0)*0.16); float w=0.16+max(ds,0.0)*0.085; float d=(x-uRider.y-uRider.w*max(ds,0.0))/w; return uRider.z*b*(-0.10*exp(-d*d)+0.10*exp(-pow(abs(d)-1.9,2.0)*1.6)); }`)
        .replace('#include <beginnormal_vertex>', `float sS=position.x+uS0, sQ=position.y; vec3 P0=wp(sS,sQ); vec3 dS=wp(sS+0.25,sQ)-P0; float hq=sQ>1.0?0.012:0.03; vec3 dQ=wp(sS,sQ+hq)-P0; vec3 objectNormal=normalize(cross(dQ,dS)); vTg=normalize(normalMatrix*vec3(0.0,0.0,-1.0)); vBt=normalize(normalMatrix*dQ);`)
        .replace('#include <begin_vertex>', `float ph=wvPhi(sS,sQ,uWaveT); vec3 transformed=P0; if(sQ>=0.0&&ph<1.3) transformed.y+=groove(sS,P0.x); float ell=sQ<0.0?-(uW0.z-uW0.w)+sQ*uW2.x:(sQ<1.0?-(1.0-sQ)*(uW0.z-uW0.w):ph*8.0); vS=vec4(sS,ell,ph/max(wvPhiMax(sS,uWaveT),0.01),sQ);`)
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n vWP=(modelMatrix*vec4(transformed,1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${WATER_FRAG} uniform float uBump,uGlow,uFoamL,uTube; uniform vec3 uOpen; uniform vec4 uRider; uniform vec4 uW1; varying vec3 vTg; varying vec3 vBt;`)
        .replace('#include <map_fragment>', `{ float up=vS.w>1.0?vS.z:0.0; float spill=smoothstep(0.02,-0.25,vS.w); float lip=smoothstep(0.80,1.0,up); float trough=(1.0-smoothstep(0.0,0.30,up))*step(0.0,vS.w); float th=0.20+up*0.50+lip*0.28+spill*0.30;
            float fb=0.26+0.15*trough+0.46*lip*lip+spill*0.42+0.10*smoothstep(0.35,0.7,up); vec3 alb; waterLook(vS.xy,th,fb,1.0,uWaveT*2.4,alb);
            diffuseColor.rgb=alb; // the lip tears along a ragged line instead of ending on a mesh edge
            float rg=texture2D(tNoise,vec2(vS.x*0.021,0.13+uWaveT*0.008)).r*0.62+texture2D(tNoise,vec2(vS.x*0.067,0.37+uWaveT*0.015+vS.w*0.05)).r*0.38; rg=smoothstep(0.30,0.72,rg); float lipQ=1.998-0.085*rg-0.012*texture2D(tNoise,vec2(vS.x*0.16,0.6+uWaveT*0.03)).r; diffuseColor.a=clamp((lipQ-vS.w)/max(fwidth(vS.w),1e-5)+0.5,0.0,1.0); if(diffuseColor.a<0.03) discard; }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(0.09,0.85,gFoam);').replace('#include <normal_fragment_maps>', NORMAL_FRAG).replace('#include <emissivemap_fragment>', GLOW_FRAG).replace('#include <lights_fragment_maps>', TUBE_FRAG);
    };
    m.customProgramCacheKey = () => 'ridewave';
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.group = new THREE.Group(); this.group.add(this.mesh);
    if (story) { const f = route.frame(756, {}); this.group.rotation.y = -f.th; this.group.position.set(f.px - f.fx * 756, route.waveBase, f.pz - f.fz * 756); } else { this.group.rotation.y = -route.th; this.group.position.y = route.waveBase; }
    this.story = story;
  }
  update(S) { if (!this.story) this.u.uS0.value = Math.round(S.s / 0.42) * 0.42; const on = S.surf === 'water' && !S.air && S.mode === 'ride' ? 1 : 0; const r = this.u.uRider.value; r.set(S.s, S.x, on * clamp(S.v / 10), 0); }
}

/** The wall of water that hangs over Port Aurelia. Static, except for the one second it is allowed at the end. */
export function giantWave(route) {
  const NS = 460, NP = 150, p = new Float32Array((NS + 1) * (NP + 1) * 3), p2 = new Float32Array(p.length), sv = new Float32Array((NS + 1) * (NP + 1) * 4), idx = [];
  const n1 = fbm(256, 4, 5, 101, 0.55), n2 = fbm(256, 16, 4, 102, 0.6); const smp = (n, u, v) => { u = ((u % 1) + 1) % 1 * 256; v = ((v % 1) + 1) % 1 * 256; const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = (x, y) => n[((y & 255) << 8) + (x & 255)]; return lerp(lerp(q(i, j), q(i + 1, j), a), lerp(q(i, j + 1), q(i + 1, j + 1), a), b); };
  const f = {}; const prof = (u, v, H, curl, adv, o) => { // v 0..1 from toe to lip; returns lateral (toward city +) and height
    const toe = 0.20; if (v < toe) { const t = v / toe; o.x = lerp(150, 0, t) * 1.0; o.y = 26 * t * t * t; o.a = 0; return; }
    const t = (v - toe) / (1 - toe), ph = t * curl; const R = H * 0.53; const wide = 1 + 0.55 * sstep(1.5, 3.6, ph); o.x = -R * Math.sin(ph) * 0.86 * (ph > Math.PI ? 1.45 : 1) - 10 + adv * sstep(0.35, 1, t) * 34; o.y = 26 * (1 - t) + R * (1 - Math.cos(ph)) * (1 - 0.12 * sstep(2.6, 4, ph)) - adv * sstep(0.7, 1, t) * 26; o.x *= wide > 1 && o.x < 0 ? 1 : 1; o.a = ph; };
  const o = {}, W = NP + 1; for (let j = 0; j <= NS; j++) { const u = j / NS, s = lerp(-900, 2300, u); route.frame(clamp(s, -30, 1050), f); const over = s > 1050 ? s - 1050 : s < -30 ? s + 30 : 0; const cx = f.px + f.fx * over, cz = f.pz + f.fz * over; const m = smp(n1, u * 3.1, 0.2); const H = (226 + 58 * (m - 0.5) * 2 + 14 * Math.sin(s * 0.011)) * (0.55 + 0.45 * sstep(-900, -250, s)) * (1 - 0.35 * sstep(1200, 2300, s)); const curl = 3.55 + 0.75 * (smp(n1, u * 5.3, 0.7) - 0.45); const dist = 318 + 30 * Math.sin(s * 0.0072 + 1) + 90 * sstep(250, -600, s);
    for (let i = 0; i <= NP; i++) { const v = i / NP, k = j * W + i; for (const [arr, adv] of [[p, 0], [p2, 1]]) { prof(u, v, H, curl + adv * 0.42, adv, o); const g = sstep(0.12, 0.4, v); const d1 = (smp(n1, u * 22, v * 2.2) - 0.5) * 30 * g, d2 = (smp(n2, u * 60, v * 1.6) - 0.5) * 13 * g, rag = v > 0.93 ? (smp(n2, u * 90, 0.5) - 0.42) * 34 * sstep(0.93, 1, v) : 0; const nx = Math.sin(o.a), ny = Math.cos(o.a); const x = -dist + o.x + (d1 + d2) * nx + rag * Math.max(0, -Math.cos(o.a + 1.5)), y = o.y + (d1 + d2) * ny * 0.8 - Math.abs(rag) * sstep(0.95, 1, v) - 2; arr[k * 3] = cx - f.fz * x; arr[k * 3 + 1] = y; arr[k * 3 + 2] = cz + f.fx * x; } sv[k * 4] = s; sv[k * 4 + 1] = v * H * 2.0; sv[k * 4 + 2] = v; sv[k * 4 + 3] = smp(n2, u * 60, v * 1.6); } }
  for (let j = 0; j < NS; j++) for (let i = 0; i < NP; i++) { const a = j * W + i, b = a + W; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('pos2', new THREE.BufferAttribute(p2, 3)); g.setAttribute('sv', new THREE.BufferAttribute(sv, 4)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.2, envMapIntensity: 0.9, name: 'giantwave' }); m.onBeforeCompile = (s) => {
    add(s, { tNoise: G.tNoise, tWaterN: G.tWaterN, uWaveT: G.uWaveT, uSurge: G.uSurge, uBump: { value: 0.85 }, uGlow: { value: 1.05 }, uFoamL: { value: 0.30 } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n attribute vec3 pos2; attribute vec4 sv; uniform float uSurge; varying vec3 vWP; varying vec4 vS; varying vec3 vTg; varying vec3 vBt;').replace('#include <begin_vertex>', `vec3 transformed=mix(position,pos2,uSurge); vS=sv; vec3 t0=normalize(cross(vec3(0.0,1.0,0.0),objectNormal)+1e-4); vTg=normalize(normalMatrix*t0); vBt=normalize(normalMatrix*cross(objectNormal,t0));`).replace('#include <fog_vertex>', '#include <fog_vertex>\n vWP=(modelMatrix*vec4(transformed,1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${WATER_FRAG} uniform float uBump,uGlow,uSurge,uFoamL; varying vec3 vTg; varying vec3 vBt;`)
      .replace('#include <map_fragment>', `{ float v=vS.z; float up=smoothstep(0.16,1.0,v); float lip=smoothstep(0.80,1.0,v); float crest=smoothstep(0.45,0.62,v)*(1.0-smoothstep(0.62,0.80,v)); float th=0.10+0.62*up+0.30*(vS.w-0.4)+0.25*lip; float fb=0.27+0.34*lip+0.16*crest+0.30*(1.0-smoothstep(0.02,0.20,v))+0.55*(vS.w-0.42); vec3 alb; waterLook(vS.xy,clamp(th,0.0,1.0),clamp(fb,0.05,1.0),13.0,uSurge*26.0,alb); if(v>0.965&&texture2D(tNoise,vS.xy*vec2(0.012,0.02)).g*0.6+texture2D(tNoise,vS.xy*vec2(0.004,0.006)).r*0.6<(v-0.965)*28.0) discard; diffuseColor.rgb=alb; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(0.24,0.9,gFoam);').replace('#include <normal_fragment_maps>', NORMAL_FRAG).replace('#include <emissivemap_fragment>', GLOW_FRAG);
  }; m.customProgramCacheKey = () => 'giantwave';
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.name = 'giantwave';
  // lip points for spray and mist
  mesh.userData.lip = (u, v = 1) => { const j = Math.round(u * NS), i = Math.round(v * NP), k = (j * W + i) * 3; return new THREE.Vector3(p[k], p[k + 1], p[k + 2]); };
  return mesh;
}

/** Flooded low city and open sea: one quad, detail in the shader. */
export function sea(y = -1.4, size = 6000) {
  const g = new THREE.PlaneGeometry(size, size, 1, 1); g.rotateX(-Math.PI / 2); const m = new THREE.MeshStandardMaterial({ color: '#0a3f42', roughness: 0.12, envMapIntensity: 1.1, name: 'sea' });
  m.onBeforeCompile = (s) => { add(s, { tNoise: G.tNoise, tWaterN: G.tWaterN, uT: G.uT });
    s.vertexShader = s.vertexShader.replace(...WPOS_V).replace(...WPOS_V2);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vWP; uniform sampler2D tNoise,tWaterN; float sf;').replace('#include <map_fragment>', `{ vec2 W=vWP.xz; float a=texture2D(tNoise,W*0.0031).r; vec2 wp=vec2(texture2D(tNoise,W*0.0090).r,texture2D(tNoise,W*0.0090+0.5).r)-0.5; float pt=texture2D(tNoise,W*vec2(0.0052,0.0085)+wp*0.05).r, b=texture2D(tNoise,W*vec2(0.018,0.030)+wp*0.55).g, c=texture2D(tNoise,W*0.11+wp).b, ln=texture2D(tNoise,vec2(W.x*0.012+W.y*0.016,W.y*0.0021-W.x*0.0014)).a; sf=smoothstep(0.55,1.0,b*0.62+c*0.30)*smoothstep(0.40,0.72,pt+(ln-0.5)*0.4)+smoothstep(0.70,1.0,ln*0.75+c*0.3)*0.45*smoothstep(0.35,0.65,pt); sf=clamp(sf,0.0,1.0); vec3 q=mix(vec3(0.006,0.070,0.080),vec3(0.020,0.200,0.200),a); diffuseColor.rgb=mix(q,vec3(0.72,0.80,0.78),sf*0.75); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(0.13,0.8,sf);').replace('#include <normal_fragment_maps>', `{ float d=length(vWP-cameraPosition); vec3 n=(texture2D(tWaterN,vWP.xz*0.021).xyz-0.5)*0.55+(texture2D(tWaterN,vWP.xz*0.097).xyz-0.5)*0.40*(1.0-smoothstep(60.0,400.0,d)); normal=normalize((viewMatrix*vec4(n.x,1.0,n.y,0.0)).xyz); }`); };
  m.customProgramCacheKey = () => 'sea'; const mesh = new THREE.Mesh(g, m); mesh.position.y = y; mesh.receiveShadow = true; mesh.name = 'sea'; return mesh;
}
