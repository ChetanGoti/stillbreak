import * as THREE from 'three';
import { G, SUN, HAZE } from '../core/globals.js';

export class Sky {
  constructor(scene, renderer) {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { tNoise: G.tNoise, uSun: G.uSun, uEnv: { value: 0 } },
      vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.0); gl_Position=p.xyww; }`,
      fragmentShader: `uniform sampler2D tNoise; uniform vec3 uSun; uniform float uEnv; varying vec3 vD; ${HAZE}
      void main(){ vec3 d=normalize(vD); float s=max(dot(d,uSun),0.0); float y=max(d.y,0.0);
        float warm=pow(max(dot(normalize(vec3(d.x,0.0,d.z)),normalize(vec3(uSun.x,0.0,uSun.z)))*0.5+0.5,0.0),2.0);
        vec3 zen=mix(vec3(0.050,0.150,0.215),vec3(0.115,0.290,0.375),warm); vec3 mid=mix(vec3(0.17,0.36,0.42),vec3(0.62,0.62,0.54),warm);
        vec3 c=mix(mid,zen,pow(smoothstep(0.0,0.75,y),0.62)); c=mix(hazeColor(d),c,smoothstep(-0.01,0.24,d.y));
        // high streaked cloud, and a heavier shelf on the wave side
        vec2 p=d.xz/(d.y+0.16); float n=texture2D(tNoise,p*vec2(0.055,0.022)+0.13).r*0.65+texture2D(tNoise,p*vec2(0.16,0.07)).r*0.35;
        float cl=smoothstep(0.50,0.84,n)*smoothstep(0.03,0.22,d.y); vec3 lit=mix(vec3(0.62,0.66,0.66),vec3(1.65,1.22,0.86),pow(warm,1.3))+vec3(1.6,0.95,0.42)*pow(s,10.0); c=mix(c,lit,cl*0.72);
        float n2=texture2D(tNoise,p*0.035+0.5).r; float shelf=smoothstep(0.42,0.66,n2+0.22*(1.0-warm))*smoothstep(0.62,0.10,warm)*smoothstep(0.0,0.2,d.y); c=mix(c,vec3(0.055,0.105,0.125)+0.10*n2,shelf*0.78);
        c+=vec3(1.0,0.62,0.30)*(pow(s,6.0)*0.35+pow(s,40.0)*1.3+pow(s,420.0)*5.0);
        c+=vec3(1.0,0.80,0.52)*smoothstep(0.99940,0.99972,s)*mix(90.0,8.0,uEnv);
        if(d.y<0.0) c=mix(c,mix(vec3(0.04,0.16,0.17),vec3(0.28,0.24,0.18),warm),smoothstep(0.0,-0.22,d.y)*0.85);
        gl_FragColor=vec4(c,1.0); }` });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10; scene.add(this.mesh);
    // light rig
    this.sun = new THREE.DirectionalLight('#ffcf94', 10.5); this.sun.castShadow = true; scene.add(this.sun, this.sun.target);
    this.fill = new THREE.HemisphereLight('#8fd0d2', '#a4714c', 0.55); scene.add(this.fill);
    this.bounce = new THREE.DirectionalLight('#7cc9c6', 0.6); this.bounce.position.set(-0.85, 0.42, 0.45); scene.add(this.bounce, this.bounce.target); // light thrown back by the wall of water
    // image based light from the sky plus a slab of wave on the left
    const es = new THREE.Scene(); const m2 = mat.clone(); m2.uniforms = { tNoise: G.tNoise, uSun: G.uSun, uEnv: { value: 1 } }; const sm = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), m2); sm.frustumCulled = false; es.add(sm);
    const slab = new THREE.Mesh(new THREE.CylinderGeometry(40, 34, 42, 40, 1, true, Math.PI * 0.80, Math.PI * 0.85), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.09, 0.29, 0.32), side: THREE.DoubleSide })); slab.position.y = 9; es.add(slab);
    const pm = new THREE.PMREMGenerator(renderer); this.env = pm.fromScene(es, 0.012, 0.1, 100); scene.environment = this.env.texture; scene.environmentIntensity = 0.85; pm.dispose();
    scene.fog = new THREE.FogExp2('#88a', 0.00125);
  }
  shadow(size, res) { const s = this.sun.shadow; s.mapSize.set(res, res); s.camera.left = s.camera.bottom = -size; s.camera.right = s.camera.top = size; s.camera.near = 1; s.camera.far = 460; s.bias = -0.0004; s.normalBias = 0.035; s.camera.updateProjectionMatrix(); this.half = size; this.res = res; if (s.map) { s.map.dispose(); s.map = null; } }
  /** Keep the shadow box around the rider, snapped to texels so edges do not crawl. */
  follow(c) {
    const t = this.half * 2 / this.res, L = _l.copy(SUN), r = _r.set(0, 1, 0).cross(L).normalize(), u = _u.crossVectors(L, r); const a = Math.round(c.dot(r) / t) * t, b = Math.round(c.dot(u) / t) * t, d = c.dot(L);
    this.sun.target.position.set(0, 0, 0).addScaledVector(r, a).addScaledVector(u, b).addScaledVector(L, d); this.sun.position.copy(this.sun.target.position).addScaledVector(L, 220); this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld();
  }
}
const _l = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
