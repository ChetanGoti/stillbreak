// One definition of the rideable wave, used by both the GPU and the tyres.
// The body is scalar-only GLSL, so it can be translated to JS mechanically.
// That guarantees the visible water and the contact patch are the same surface.
//
//  s : distance along the wave (repeats every 2048 m)
//  q : profile parameter  [-1,0] outer spill, [0,1] trough, [1,2] face -> lip
//  t : wave clock (seconds)
//
// uniforms: uW0 = (R closed, R open, shelf edge x, face start x)
//           uW1 = (chop amplitude, swell amplitude, start s, end s)
//           uW2 = (spill depth, enveloped 0/1, curl closed, curl open)

const BODY = /* glsl */`
float wvK(float n){ return n*0.0030679615757712823; }
float wvEnv(float s){
  float a = smoothstep(uW1z, uW1z+34.0, s)*(1.0-smoothstep(uW1w-30.0, uW1w, s));
  return mix(1.0, a, uW2y);
}
float wvOpen(float s, float t){
  return 0.5+0.29*sin(wvK(22.0)*s-0.52*t)+0.21*sin(wvK(39.0)*s-0.86*t+1.7);
}
float wvR(float s, float t){
  float o = wvOpen(s,t);
  return mix(uW0x, uW0y, o)*(1.0+0.05*sin(wvK(71.0)*s-1.1*t+0.6));
}
float wvSwell(float s, float t){
  return uW1y*(0.6*sin(wvK(30.0)*s-0.9*t)+0.4*sin(wvK(53.0)*s-1.35*t+2.1));
}
float wvChop(float s, float x, float t){
  float a = sin(wvK(293.0)*s+0.42*x-2.1*t);
  float b = sin(wvK(521.0)*s-0.77*x-2.9*t+1.3);
  float c = sin(wvK(811.0)*s+1.35*x-3.7*t+4.0);
  float d = sin(wvK(1201.0)*s-1.9*x-4.6*t+2.2);
  return uW1x*(0.46*a+0.27*b*a+0.24*c+0.14*d);
}
float wvPhiMax(float s, float t){
  float o = wvOpen(s,t);
  float e = wvEnv(s);
  float wob = 0.10*sin(wvK(147.0)*s-1.4*t)+0.06*sin(wvK(331.0)*s-0.7*t+1.0);
  return mix(0.85, mix(uW2z, uW2w, o)+wob, e);
}
float wvPhi(float s, float q, float t){ return max(q-1.0,0.0)*wvPhiMax(s,t); }
float wvX(float s, float q, float t){
  float R = wvR(s,t);
  float ph = wvPhi(s,q,t);
  float wide = 1.0+0.16*smoothstep(1.3,2.9,ph);
  float arcx = uW0w-R*wide*sin(ph);
  float flatx = mix(uW0z, uW0w, clamp(q,0.0,1.0));
  float k = clamp(-q,0.0,1.0);
  float spill = 5.0*sin(min(k*3.2,1.5708))+k*2.0;
  float r = q > 1.0 ? arcx : flatx;
  return q < 0.0 ? uW0z+spill : r;
}
float wvFaceY(float s, float x, float t){
  float R = wvR(s,t);
  float u = clamp((uW0w-x)/R, 0.0, 0.985);
  return 0.82*R*(1.0-sqrt(1.0-u*u));
}
float wvEndDrop(float s){
  float a = 1.0-smoothstep(uW1z-6.0, uW1z+3.0, s);
  float b = smoothstep(uW1w-3.0, uW1w+6.0, s);
  return -uW2y*(a+b)*uW2x*0.8;
}
float wvY(float s, float q, float t){
  float R = wvR(s,t);
  float ph = wvPhi(s,q,t);
  float x = wvX(s,q,t);
  float face = 0.82*R*(1.0-cos(ph));
  float c = wvChop(s,x,t)*(1.0-smoothstep(0.95,1.5,ph));
  float k = clamp(-q,0.0,1.0);
  float over = max(k*3.2-1.5708,0.0);
  float spill = -5.0*(1.0-cos(min(k*3.2,1.5708)))-uW2x*k*k*0.96-over*0.5;
  float y = q < 0.0 ? spill : face;
  return y+c+wvSwell(s,t)+wvEndDrop(s);
}
float wvHeight(float s, float x, float t){
  return wvFaceY(s,x,t)+wvChop(s,x,t)+wvSwell(s,t)+wvEndDrop(s);
}
`;

const COMP = ['x', 'y', 'z', 'w'];

export const waveGLSL = `uniform vec4 uW0; uniform vec4 uW1; uniform vec4 uW2;\n`
  + BODY.replace(/uW(\d)([xyzw])/g, 'uW$1.$2');

/** Build JS versions of the shared wave functions for parameter vectors W0,W1,W2. */
export function makeWave(W0, W1, W2) {
  const P = {};
  [W0, W1, W2].forEach((w, i) => COMP.forEach((c, j) => { P[`uW${i}${c}`] = w[j]; }));
  const js = BODY
    .replace(/float (\w+)\(([^)]*)\)\s*\{/g, (_, n, a) => `function ${n}(${a.replace(/float /g, '')}){`)
    .replace(/float (\w+) =/g, 'let $1 =');
  const src = `
    const sin=Math.sin,cos=Math.cos,sqrt=Math.sqrt,max=Math.max,min=Math.min;
    const clamp=(x,a,b)=>x<a?a:x>b?b:x, mix=(a,b,t)=>a+(b-a)*t;
    const smoothstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
    const {${Object.keys(P).join(',')}} = P;
    ${js}
    return {open:wvOpen,R:wvR,x:wvX,y:wvY,height:wvHeight,phiMax:wvPhiMax,env:wvEnv,swell:wvSwell};`;
  const f = new Function('P', src)(P);
  f.W = [W0, W1, W2];
  f.x0 = W0[3];
  f.edge = W0[2];
  /** Face angle (radians from the trough) under lateral position x. */
  f.phiAt = (s, x, t) => (x >= f.x0 ? 0 : Math.asin(clamp01((f.x0 - x) / f.R(s, t))));
  return f;
}
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
