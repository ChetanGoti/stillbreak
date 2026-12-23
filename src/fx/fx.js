import * as THREE from 'three';
import { G } from '../core/globals.js';
import { clamp, sstep, damp } from '../core/util.js';
import { Beads, Spray, Wake, lipMist } from './particles.js';
import { Voxels } from './voxels.js';

export class FX {
  constructor(app) {
    this.app = app; const r = app.route.story; this.spray = new Spray(app.T); this.vox = new Voxels();
    this.beads = new Beads(r, { curtains: [[30], [54, 4, 3.6], [110], [131], [186], [212], [243], [262, 5, 5], [287], [306, 5, 5], [336], [360, 5, 5.5], [394, 5, 5], [428, 5, 6], [462, 5, 5], [506, 3.6], [532, 3.6], [556, 3.6], [594, 2.6, 4], [618, 2.6, 4], [660, 2.6, 4], [680, 2.6, 4], [702, 3.4], [719, 3.4, 5], [737, 3.4], [902, 5], [919, 5]] });
    this.wakes = { story: new Wake(app.worlds.story.ride), riptide: new Wake(app.worlds.riptide.ride) }; app.worlds.story.group.add(this.beads.mesh, lipMist(app.T, app.worlds.story.giant)); app.worlds.story.hideInReflection.push(this.beads.mesh, this.spray.mesh); app.scene.add(this.spray.mesh, this.vox.mesh);
    this.shell = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 } }, vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: 'uniform float uA; varying vec3 vN; varying vec3 vV; void main(){ float f=pow(1.0-abs(dot(normalize(vN),normalize(vV))),3.5); gl_FragColor=vec4(vec3(0.45,0.95,0.90)*f*uA,1.0); }' })); this.shell.frustumCulled = false; this.shell.visible = false; this.shell.renderOrder = 7; app.scene.add(this.shell); app.worlds.story.hideInReflection.push(this.shell); this.pT = 99; this.flash = 0;
  }
  get wake() { return this.wakes[this.app.mode]; }
  clear() { this.vox.clear(); this.wakes.story.clear(); this.wakes.riptide.clear(); this.pT = 99; this.spray.life.fill(0); this.app.rush?.clear(); this.app.hero.setVisible(true); }
  event(e, app) {
    const S = app.sim; switch (e.type) {
      case 'splash': this.spray.burst(e.p, S.up, _v.set(Math.sin(S.yaw) * S.v, 0, -Math.cos(S.yaw) * S.v), clamp(e.k)); this.wake.ring(e.s, e.x, clamp(e.k)); break;
      case 'land': if (!e.water) this.spray.burst(e.p, S.up, _v.set(Math.sin(S.yaw) * S.v, 0, -Math.cos(S.yaw) * S.v), clamp(e.k) * 0.8, false); app.cam.shake = Math.max(app.cam.shake, 0.25 + e.k * 0.7); break;
      case 'thud': this.spray.burst(e.at, UP, _v.set(0, 0, 0), e.big ? e.k * 0.7 : e.k * 0.2, e.big); break;
      case 'shatter': this.vox.shatter(app.hero, e.vel, S.route, e.s); app.hero.setVisible(false); break;
      case 'respawn': this.vox.clear(); app.hero.setVisible(true); this.wantIn = true; break;
      case 'pulse': if (this.pT > 2.6) { this.pT = 0; this.pc = app.rp.clone().setY(app.rp.y + 0.8); this.pulsed = true; } break; } }
  update(dt, app) {
    const S = app.sim, P = G.uPulse.value; this.pT += dt; const t = this.pT; if (t < 3.6) { const R = 82 * (1 - Math.exp(-t * 1.15)); P.set(this.pc.x, this.pc.y, this.pc.z, R); G.uPulseS.value = 1 - sstep(2.2, 3.5, t); this.shell.visible = t < 1.5; this.shell.position.copy(this.pc); this.shell.scale.setScalar(R); this.shell.material.uniforms.uA.value = 0.9 * (1 - sstep(0.2, 1.4, t)); _v.copy(this.pc).project(app.cam.cam); const L = app.gfx.look.pulse; L.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5, t * 1.5, t < 1.1 ? 1 - t / 1.1 : 0); } else { G.uPulseS.value = 0; P.w = 0; this.shell.visible = false; app.gfx.look.pulse.w = 0; }
    if (app.mode === 'story') this.beads.update(S, dt, app.rp, (type, d) => { if (!this._bt || app.time - this._bt > 0.22) { this._bt = app.time; S.emit(type, d); } });
    if (S.mode !== 'broken') this.spray.ride(S, app.hero, dt); if (S.route.inWave(S.s)) this.spray.lip(S.route, S.route.wave, S, dt); this.spray.update(dt); this.wake.update(S, dt); if (this.wantIn) { this.wantIn = false; this.vox.assemble(app.hero); } this.vox.update(dt, app.hero); if (this.vox.hits > 3 && (!this._vh || app.time - this._vh > 0.07)) { this._vh = app.time; S.emit('blocks', { k: clamp(this.vox.hits / 60) }); }
  }
}
const _v = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
