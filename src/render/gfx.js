import * as THREE from 'three';
import { SUN } from '../core/globals.js';
import { clamp } from '../core/util.js';

const VS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`;
const pass = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
const U = (v = null) => ({ value: v });

export class Gfx {
  constructor(canvas, { samples = 4, ao = true } = {}) {
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true, alpha: false }));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false; this.samples = samples; this.ao = ao;
    this.fsq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); this.fsq.frustumCulled = false; this.fs = new THREE.Scene(); this.fs.add(this.fsq); this.fc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.look = { exposure: 1.0, sat: 1.06, vig: 0.26, speed: 0, flash: 0, fade: 0, rays: 1, photo: 0, bloom: 1, teal: 0.35, pulse: new THREE.Vector4(0.5, 0.5, 0, 0), boost: 0 };
    this.reflEnabled = false; this.reflScale = 0.6; this.mAO = pass(`
      varying vec2 vUv; uniform sampler2D tD; uniform mat4 uPI; uniform mat4 uP; uniform vec2 uRes; uniform float uR;
      uniform vec2 uFull; vec3 vp(vec2 u){ u=(floor(u*uFull+0.25)+0.5)/uFull; /* half-res pixels sit between depth texels: always read a texel centre */ float d=texture2D(tD,u).x; vec4 p=uPI*vec4(u*2.0-1.0,d*2.0-1.0,1.0); return p.xyz/p.w; }
      void main(){ float d0=texture2D(tD,vUv).x; if(d0>=0.99999){ gl_FragColor=vec4(1.0); return; } vec3 p=vp(vUv); vec2 px=1.0/uRes;
        vec3 l=vp(vUv-vec2(px.x,0.0)),r=vp(vUv+vec2(px.x,0.0)),b=vp(vUv-vec2(0.0,px.y)),t=vp(vUv+vec2(0.0,px.y));
        vec3 dx=abs(l.z-p.z)<abs(r.z-p.z)?p-l:r-p, dy=abs(b.z-p.z)<abs(t.z-p.z)?p-b:t-p; vec3 n=normalize(cross(dx,dy));
        float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))); float rad=clamp(uR*uP[1][1]*0.5/max(-p.z,0.1),4.0*px.y,0.16); float occ=0.0;
        for(int i=0;i<14;i++){ float f=(float(i)+0.5)/14.0; float a=(float(i)*2.399963+ign*6.2831853); vec2 o=vec2(cos(a),sin(a))*sqrt(f)*rad; o.x*=uRes.y/uRes.x; vec2 w=vUv+o; if(w.x<0.0||w.x>1.0) o.x=-o.x; if(w.y<0.0||w.y>1.0) o.y=-o.y; /* stay on screen: clamped reads draw lines along the frame */ vec3 q=vp(vUv+o)-p; float L2=dot(q,q); float R2=uR*uR*max(1.0,-p.z*0.02);
          occ+=max(dot(q,n)-0.015-(-p.z)*0.0016,0.0)/(L2+0.03)*smoothstep(R2*1.3,R2*0.1,L2)*sqrt(R2); }
        gl_FragColor=vec4(clamp(1.0-occ/14.0*1.7,0.0,1.0),-p.z,0.0,1.0); }`, { tD: U(), uPI: U(new THREE.Matrix4()), uP: U(new THREE.Matrix4()), uRes: U(new THREE.Vector2()), uFull: U(new THREE.Vector2()), uR: U(0.9) });
    this.mBlur = pass(`varying vec2 vUv; uniform sampler2D tA; uniform vec2 uD; void main(){ vec4 c=texture2D(tA,vUv); float s=c.r,w=1.0; for(int i=-3;i<=3;i++){ if(i==0) continue; vec4 q=texture2D(tA,vUv+uD*float(i)); float k=exp(-float(i*i)*0.13)*max(0.0,1.0-abs(q.g-c.g)/(0.06*c.g+0.05)); s+=q.r*k; w+=k; } gl_FragColor=vec4(s/w,c.g,0.0,1.0); }`, { tA: U(), uD: U(new THREE.Vector2()) });
    this.mPre = pass(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; void main(){ vec3 s=vec3(0.0); float W=0.0; for(int j=0;j<2;j++) for(int i=0;i<2;i++){ vec3 c=min(texture2D(tC,vUv+(vec2(float(i),float(j))-0.5)*uPx*2.0).rgb,vec3(60.0)); float l=max(c.r,max(c.g,c.b)); float w=1.0/(1.0+l*0.35); s+=c*w; W+=w; } s/=W; float l=max(s.r,max(s.g,s.b)); float k=max(l-1.25,0.0); s*=k/(k+1.3)*1.15; gl_FragColor=vec4(s,1.0); }`, { tC: U(), uPx: U(new THREE.Vector2()) });
    this.mDown = pass(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; void main(){ vec3 s=texture2D(tC,vUv).rgb*4.0; s+=texture2D(tC,vUv+uPx).rgb+texture2D(tC,vUv-uPx).rgb+texture2D(tC,vUv+vec2(uPx.x,-uPx.y)).rgb+texture2D(tC,vUv+vec2(-uPx.x,uPx.y)).rgb; gl_FragColor=vec4(s/8.0,1.0); }`, { tC: U(), uPx: U(new THREE.Vector2()) });
    this.mUp = pass(`varying vec2 vUv; uniform sampler2D tC; uniform sampler2D tB; uniform vec2 uPx; uniform float uK; void main(){ vec3 s=vec3(0.0); s+=texture2D(tC,vUv+vec2(-uPx.x*2.0,0.0)).rgb+texture2D(tC,vUv+vec2(uPx.x*2.0,0.0)).rgb+texture2D(tC,vUv+vec2(0.0,uPx.y*2.0)).rgb+texture2D(tC,vUv+vec2(0.0,-uPx.y*2.0)).rgb; s+=2.0*(texture2D(tC,vUv+uPx).rgb+texture2D(tC,vUv-uPx).rgb+texture2D(tC,vUv+vec2(uPx.x,-uPx.y)).rgb+texture2D(tC,vUv+vec2(-uPx.x,uPx.y)).rgb); gl_FragColor=vec4(texture2D(tB,vUv).rgb+s/12.0*uK,1.0); }`, { tC: U(), tB: U(), uPx: U(new THREE.Vector2()), uK: U(0.9) });
    this.mRay = pass(`varying vec2 vUv; uniform sampler2D tC; uniform sampler2D tD; uniform vec2 uS; uniform float uA; void main(){ vec2 d=(uS-vUv)/28.0; vec2 u=vUv; float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))); u+=d*ign; vec3 s=vec3(0.0); float w=1.0; for(int i=0;i<28;i++){ float sk=step(0.99999,texture2D(tD,u).x); vec3 c=min(texture2D(tC,u).rgb,vec3(5.0))*sk; float g=1.0-smoothstep(0.0,0.55,distance(u,uS)); s+=c*g*w; w*=0.955; u+=d; } gl_FragColor=vec4(s/28.0*uA,1.0); }`, { tC: U(), tD: U(), uS: U(new THREE.Vector2()), uA: U(0) });
    this.mFin = pass(`varying vec2 vUv; uniform sampler2D tC,tA,tB,tR; uniform float uAO,uExp,uSat,uVig,uSpeed,uFlash,uFade,uBloom,uAsp,uTeal,uBoost; uniform vec4 uPl; uniform vec2 uC;
      vec3 aces(vec3 x){ mat3 a=mat3(0.59719,0.07600,0.02840,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777); mat3 b=mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602); x=a*x; x=(x*(x+0.0245786)-0.000090537)/(x*(0.983729*x+0.4329510)+0.238081); return clamp(b*x,0.0,1.0); }
      void main(){ vec2 u=vUv; if(uPl.w>0.0){ vec2 q=(vUv-uPl.xy)*vec2(uAsp,1.0); float r=length(q); float k=exp(-pow((r-uPl.z)*9.0,2.0))*uPl.w; u-=normalize(q+1e-5)/vec2(uAsp,1.0)*k*0.028; }
        vec3 c; if(uBoost>0.004){ vec2 q=u-uC; float m=smoothstep(0.10,0.80,length(q*vec2(uAsp,1.0))); float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))); vec2 d=q*uSpeed*0.030*m; vec2 f=q*uBoost*0.011*m; c=vec3(0.0); for(int i=0;i<8;i++){ vec2 w=u-d*(float(i)+j)/8.0; c+=min(vec3(texture2D(tC,w+f).r,texture2D(tC,w).g,texture2D(tC,w-f).b),vec3(40.0)); } c/=8.0; }
        else if(uSpeed>0.002){ vec2 d=(u-uC)*uSpeed*0.020; float m=smoothstep(0.16,0.75,length((u-uC)*vec2(uAsp,1.0))); c=vec3(0.0); for(int i=0;i<6;i++) c+=min(texture2D(tC,u-d*m*(float(i)/5.0)).rgb,vec3(40.0)); c/=6.0; } else c=texture2D(tC,u).rgb;
        float ao=mix(1.0,texture2D(tA,u).r,uAO); float lum=dot(c,vec3(0.2126,0.7152,0.0722)); c*=mix(vec3(1.0),mix(vec3(0.62,0.52,0.50)*0.0+ao,vec3(1.0),0.0),1.0-smoothstep(2.0,8.0,lum));
        c+=texture2D(tB,u).rgb*uBloom*0.34+texture2D(tR,u).rgb; c*=uExp;
        float l=dot(c,vec3(0.2126,0.7152,0.0722)); c=max(mix(vec3(l),c,uSat),0.0); c=aces(c);
        // grade: sea-green shadows, amber highlights
        l=dot(c,vec3(0.2126,0.7152,0.0722)); c=mix(c,c*vec3(0.86,1.02,1.07)+vec3(0.0,0.006,0.010),(1.0-smoothstep(0.0,0.40,l))*uTeal); c=mix(c,c*vec3(1.045,1.0,0.93),smoothstep(0.45,1.0,l)*0.6); c=mix(c,c*c*(3.0-2.0*c),0.16);
        vec2 v=(vUv-0.5)*vec2(min(uAsp,1.9)*0.62,1.0); c*=1.0-uVig*smoothstep(0.32,0.98,length(v)); c=mix(c,vec3(1.0,0.975,0.93),uFlash); c*=1.0-uFade;
        c=mix(c*12.92,1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-0.055,step(vec3(0.0031308),c)); c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))))-0.5)/255.0; gl_FragColor=vec4(c,1.0); }`,
      { tC: U(), tA: U(), tB: U(), tR: U(), uAO: U(1), uExp: U(1), uSat: U(1), uVig: U(0.3), uSpeed: U(0), uFlash: U(0), uFade: U(0), uBloom: U(1), uAsp: U(1), uTeal: U(0.35), uBoost: U(0), uPl: U(new THREE.Vector4()), uC: U(new THREE.Vector2(0.5, 0.5)) });
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true; this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    // planar reflector (plane y = 0)
    this.refl = { cam: new THREE.PerspectiveCamera(), mat: { value: new THREE.Matrix4() }, tex: { value: this.black }, on: { value: 0 } };
  }
  size(w, h) {
    this.w = w; this.h = h; this.r.setSize(w, h, false); const HF = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    for (const t of this.rts || []) t.dispose(); this.rts = []; const mk = (a, b, o = HF) => { const t = new THREE.WebGLRenderTarget(Math.max(2, Math.round(a)), Math.max(2, Math.round(b)), o); this.rts.push(t); return t; };
    this.main = mk(w, h, { ...HF, depthBuffer: true, samples: this.samples, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    this.ao1 = mk(w / 2, h / 2); this.ao2 = mk(w / 2, h / 2); this.b = []; let a = w / 2, b = h / 2; const N = Math.max(5, Math.round(Math.log2(h / 2)) - 3); for (let i = 0; i < N; i++) { this.b.push([mk(a, b), mk(a, b)]); a /= 2; b /= 2; }
    this.ray = mk(w / 4, h / 4); this.reflRT = mk(w * this.reflScale, h * this.reflScale, { ...HF, depthBuffer: true, samples: Math.min(2, this.samples) }); this.refl.tex.value = this.reflRT.texture;
  }
  q(mat, target) { this.fsq.material = mat; this.r.setRenderTarget(target); this.r.render(this.fs, this.fc); }

  /** Pictures for the share card: finished frames that stay on the graphics chip until they are read back, so taking one never holds up the ride. */
  film(W, H, old) { if (old && old.width === W && old.height === H) return old; old?.dispose(); return new THREE.WebGLRenderTarget(W, H, { depthBuffer: false }); }
  /** Lay the frame over what is in `to`; shares of 1, 1/2, 1/3 and so on give the average of all of them. */
  blend(to, share) { const m = this.mFin, r = this.r, was = r.autoClear; m.blending = THREE.CustomBlending; m.blendSrc = THREE.ConstantAlphaFactor; m.blendDst = THREE.OneMinusConstantAlphaFactor; m.blendAlpha = share; r.autoClear = false; this.q(m, to); r.autoClear = was; m.blending = THREE.NormalBlending; r.setRenderTarget(null); }
  develop(from, canvas) { const W = (canvas.width = from.width), H = (canvas.height = from.height), px = new Uint8Array(W * H * 4), im = new ImageData(W, H), row = W * 4; this.r.readRenderTargetPixels(from, 0, 0, W, H, px); for (let y = 0; y < H; y++) im.data.set(px.subarray((H - 1 - y) * row, (H - y) * row), y * row); for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255; canvas.getContext('2d').putImageData(im, 0, 0); return canvas; }

  renderReflection(scene, cam, hide) {
    const v = this.refl.cam; cam.updateMatrixWorld(); const p = _p.setFromMatrixPosition(cam.matrixWorld); if (p.y < 0.02) return false;
    // mirror across y=0
    _m.set(1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1); v.matrixAutoUpdate = false; v.matrixWorldAutoUpdate = false; _look.set(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(_q)); _up.set(0, 1, 0).applyQuaternion(_q); _look.y *= -1; _up.y *= -1; _up.negate(); v.up.copy(_up); v.position.set(p.x, -p.y, p.z); _t.copy(v.position).add(_look); v.lookAt(_t); v.updateMatrix(); v.matrixWorld.copy(v.matrix); v.matrixWorldInverse.copy(v.matrixWorld).invert(); v.projectionMatrix.copy(cam.projectionMatrix); v.far = cam.far;
    this.refl.mat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    // oblique near plane clips everything below the water
    _pl.set(UP, 0.015).applyMatrix4(v.matrixWorldInverse); const c = _c.set(_pl.normal.x, _pl.normal.y, _pl.normal.z, _pl.constant), pm = v.projectionMatrix, e = pm.elements; const qx = (Math.sign(c.x) + e[8]) / e[0], qy = (Math.sign(c.y) + e[9]) / e[5], qw = (1 + e[10]) / e[14]; c.multiplyScalar(2 / (c.x * qx + c.y * qy - c.z + c.w * qw)); e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w; v.projectionMatrixInverse.copy(pm).invert();
    const vis = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; }); const au = this.r.shadowMap.autoUpdate; this.r.shadowMap.autoUpdate = this._shadowDone ? false : au; this.r.setRenderTarget(this.reflRT); this.r.clear(); this.r.render(scene, v); this.r.shadowMap.autoUpdate = au; hide.forEach((o, i) => { o.visible = vis[i]; }); this.didShadow = true; return true;
  }

  render(scene, cam, { reflect = false, hide = [], to = null, share = 1 } = {}) {
    const r = this.r, L = this.look; r.info.reset(); this.refl.on.value = 0; this.didShadow = false; if (reflect && this.renderReflection(scene, cam, hide)) this.refl.on.value = 1;
    const au = r.shadowMap.autoUpdate; if (this.didShadow) r.shadowMap.autoUpdate = false; r.setRenderTarget(this.main); r.clear(); r.render(scene, cam); r.shadowMap.autoUpdate = au; this.stats = { calls: r.info.render.calls, tris: r.info.render.triangles };
    const D = this.main.depthTexture, C = this.main.texture;
    if (this.ao) { const u = this.mAO.uniforms; u.tD.value = D; u.uP.value.copy(cam.projectionMatrix); u.uPI.value.copy(cam.projectionMatrixInverse); u.uRes.value.set(this.ao1.width, this.ao1.height); u.uFull.value.set(this.w, this.h); this.q(this.mAO, this.ao1); this.mBlur.uniforms.tA.value = this.ao1.texture; this.mBlur.uniforms.uD.value.set(1 / this.ao1.width, 0); this.q(this.mBlur, this.ao2); this.mBlur.uniforms.tA.value = this.ao2.texture; this.mBlur.uniforms.uD.value.set(0, 1 / this.ao1.height); this.q(this.mBlur, this.ao1); }
    this.mPre.uniforms.tC.value = C; this.mPre.uniforms.uPx.value.set(1 / this.w, 1 / this.h); this.q(this.mPre, this.b[0][0]);
    for (let i = 1; i < this.b.length; i++) { const s = this.b[i - 1][0]; this.mDown.uniforms.tC.value = s.texture; this.mDown.uniforms.uPx.value.set(0.5 / this.b[i][0].width, 0.5 / this.b[i][0].height); this.q(this.mDown, this.b[i][0]); }
    let up = this.b[this.b.length - 1][0]; for (let i = this.b.length - 2; i >= 0; i--) { this.mUp.uniforms.tC.value = up.texture; this.mUp.uniforms.tB.value = this.b[i][0].texture; this.mUp.uniforms.uPx.value.set(0.5 / up.width, 0.5 / up.height); this.q(this.mUp, this.b[i][1]); up = this.b[i][1]; }
    // sun shafts
    _p.copy(SUN).multiplyScalar(1000).add(cam.getWorldPosition(_t)).project(cam); cam.getWorldDirection(_look); const fr = clamp((_look.dot(SUN) - 0.25) * 2.2); const showRay = fr > 0.01 && L.rays > 0; if (showRay) { const u = this.mRay.uniforms; u.tC.value = C; u.tD.value = D; u.uS.value.set(_p.x * 0.5 + 0.5, _p.y * 0.5 + 0.5); u.uA.value = 0.34 * fr * L.rays; this.q(this.mRay, this.ray); }
    const u = this.mFin.uniforms; u.tC.value = C; u.tA.value = this.ao ? this.ao1.texture : this.white; u.tB.value = up.texture; u.tR.value = showRay ? this.ray.texture : this.black; u.uAO.value = this.ao ? 0.9 : 0; u.uExp.value = L.exposure; u.uSat.value = L.sat; u.uVig.value = L.vig + L.boost * 0.16; u.uBoost.value = L.boost; u.uSpeed.value = L.speed; u.uFlash.value = L.flash; u.uFade.value = L.fade; u.uBloom.value = L.bloom; u.uAsp.value = cam.aspect; u.uTeal.value = L.teal; u.uPl.value.copy(L.pulse); if (to) this.blend(to, share); else this.q(this.mFin, null);
  }
}
const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _look = new THREE.Vector3(), _up = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _pl = new THREE.Plane(), _c = new THREE.Vector4(), UP = new THREE.Vector3(0, 1, 0);
