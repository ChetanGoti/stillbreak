import * as THREE from 'three';
const D = Math.PI / 180, az = 50 * D, el = 21 * D;
/** Low sun. The final heading of the story course points straight at it. */
export const SUN = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();

/** Uniforms shared by every custom material. */
export const G = {
  uT: { value: 0 }, // ride clock, only advances while time is allowed to
  uWake: { value: new THREE.Vector4(0, -999, 0, 1) }, // rider position, influence radius
  uWakeS: { value: 0 },
  uPulse: { value: new THREE.Vector4(0, -999, 0, 0) }, uPulseS: { value: 0 },
  uSun: { value: SUN }, uSurge: { value: 0 }, uWaveT: { value: 0 },
  tNoise: { value: null }, tWaterN: { value: null }, tRippleN: { value: null },
};
const v3 = (v) => `vec3(${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)})`;

// Aerial perspective replaces three's fog: warm toward the sun, sea-green away from it, denser near the water.
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vFogV;\n#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG\n vFogV = transpose(mat3(viewMatrix))*mvPosition.xyz;\n#endif`;
export const HAZE = `
vec3 hazeColor(vec3 d){ float s=max(dot(d,${v3(SUN)}),0.0); float sh=max(dot(normalize(vec3(d.x,0.0,d.z)+1e-5),normalize(vec3(${SUN.x.toFixed(4)},0.0,${SUN.z.toFixed(4)}))),0.0);
 vec3 c=mix(vec3(0.20,0.40,0.45),vec3(0.86,0.63,0.42),pow(sh,2.0)); return c+vec3(1.3,0.76,0.34)*pow(s,8.0)*0.7; }
float hazeAmt(vec3 v,float dens,float camY){ float d=length(v); float k=0.0105; float dy=v.y*k; float h=exp(-max(camY,0.0)*k)*(abs(dy)>1e-3?(1.0-exp(-dy))/dy:1.0); return 1.0-exp(-dens*d*(0.30+0.95*h)); }`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; varying vec3 vFogV;\n#ifdef FOG_EXP2\n uniform float fogDensity;\n#else\n uniform float fogNear; uniform float fogFar;\n#endif\n${HAZE}\n#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG\n#ifdef FOG_EXP2\n { float fa=hazeAmt(vFogV,fogDensity,cameraPosition.y); gl_FragColor.rgb=mix(gl_FragColor.rgb,hazeColor(normalize(vFogV)),fa); }\n#endif\n#endif`;

/** GLSL: how awake is this point? 0 = frozen, 1 = time runs. */
export const WAKE_GLSL = `
uniform vec4 uWake; uniform float uWakeS; uniform vec4 uPulse; uniform float uPulseS; uniform float uT;
float awake(vec3 p){ float a=uWakeS*(1.0-smoothstep(uWake.w*0.35,uWake.w,distance(p,uWake.xyz))); float d=distance(p,uPulse.xyz); float b=uPulseS*(1.0-smoothstep(uPulse.w*0.8,uPulse.w+0.5,d)); return max(a,b); }`;

/** JS twin of awake(). */
export function awakeAt(p) {
  const w = G.uWake.value, q = G.uPulse.value; let a = 0, b = 0;
  const d = Math.hypot(p.x - w.x, p.y - w.y, p.z - w.z); if (d < w.w) { const t = Math.min(1, Math.max(0, (d - w.w * 0.35) / (w.w * 0.65))); a = G.uWakeS.value * (1 - t * t * (3 - 2 * t)); }
  if (G.uPulseS.value > 0.001) { const e = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); if (e < q.w + 0.5) { const t = Math.min(1, Math.max(0, (e - q.w * 0.8) / (q.w * 0.2 + 0.5))); b = G.uPulseS.value * (1 - t * t * (3 - 2 * t)); } }
  return Math.max(a, b);
}
