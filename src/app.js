import * as THREE from 'three';
import { Gfx } from './render/gfx.js';
import { ChaseCam } from './render/camera.js';
import { Sky } from './world/sky.js';
import { makeTextures, setAniso } from './core/tex.js';
import { makeMats } from './world/mats.js';
import { StoryRoute, RiptideRoute, PERIOD } from './sim/routes.js';
import { Sim, DT, newInput } from './sim/sim.js';
import { Hero } from './hero/hero.js';
import { StoryWorld } from './world/story.js';
import { RiptideWorld } from './world/riptide.js';
import { FX } from './fx/fx.js';
import { Rush } from './fx/rush.js';
import { G } from './core/globals.js';
import { clamp, damp, lerp } from './core/util.js';

export class App {
  constructor(canvas, { quality = 'high', film = false } = {}) {
    this.q = { low: { samples: 0, ao: false, sh: 1536, box: 62, refl: 0.4 }, medium: { samples: 2, ao: true, sh: 2048, box: 70, refl: 0.5 }, high: { samples: 4, ao: true, sh: 3072, box: 78, refl: 0.6 }, film: { samples: 4, ao: true, sh: 4096, box: 84, refl: 0.75 } }[quality];
    this.gfx = new Gfx(canvas, this.q); this.gfx.reflScale = this.q.refl; setAniso(Math.min(film ? 16 : 8, this.gfx.r.capabilities.getMaxAnisotropy())); this.film = film;
  }
  async build(progress = () => {}) {
    const tick = (n) => { progress(n); return new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); r(); }, 0)); }); /* let the step paint; the timeout covers background tabs */ };
    await tick('Weathering plaster'); this.T = makeTextures(); G.tNoise.value = this.T.noise; G.tWaterN.value = this.T.waterN; G.tRippleN.value = this.T.rippleN;
    this.scene = new THREE.Scene(); this.sky = new Sky(this.scene, this.gfx.r); this.sky.shadow(this.q.box, this.q.sh); this.mats = makeMats(this.T);
    this.route = { story: new StoryRoute(), riptide: new RiptideRoute() }; this.sim = new Sim(this.route.story); this.input = newInput(); this.cam = new ChaseCam();
    await tick('Building the bicycle'); this.hero = new Hero(this.T); this.scene.add(this.hero.group);
    await tick('Raising the wave'); this.worlds = { story: new StoryWorld(this) }; await tick('Mooring the pilot boats'); this.worlds.riptide = new RiptideWorld(this); this.scene.add(this.worlds.story.group, this.worlds.riptide.group); this.fx = new FX(this); this.rush = new Rush(this); this.listeners = []; this.setMode('story');
    this.pp = this.sim.p.clone(); this.pq = this.sim.q.clone(); this.rp = new THREE.Vector3(); this.rq = new THREE.Quaternion(); this.time = 0; this.acc = 0; await tick('Holding the second');
  }
  setMode(mode) { this.mode = mode; this.worlds.story.group.visible = mode === 'story'; this.worlds.riptide.group.visible = mode === 'riptide'; const r = this.route[mode]; if (mode === 'riptide') r.entry = true; this.sim.setRoute(r); this.sim.final = false; this.fx.clear(); this.snap(); }
  /** Forget interpolation and camera history after a jump cut. */
  snap() { this.acc = 0; this.pp?.copy(this.sim.p); this.pq?.copy(this.sim.q); this.cam.snap(); }
  get world() { return this.worlds[this.mode]; }
  resize(w, h) { this.gfx.size(w, h); this.cam.cam.aspect = w / h; this.cam.cam.updateProjectionMatrix(); }
  /** Advance by dt seconds in fixed 120 Hz steps, then pose everything at the interpolated instant. */
  tick(dt) {
    this.acc += dt; let n = 0; while (this.acc >= DT - 1e-7 && n < 24) { this.pp.copy(this.sim.p); this.pq.copy(this.sim.q); this.sim.step(this.input); if (this.pp.distanceToSquared(this.sim.p) > 9) { this.pp.copy(this.sim.p); this.pq.copy(this.sim.q); } this.acc -= DT; n++; } const a = clamp(this.acc / DT); this.rp.lerpVectors(this.pp, this.sim.p, a); this.rq.slerpQuaternions(this.pq, this.sim.q, a); if (this.acc < 1e-6) { this.rp.copy(this.sim.p); this.rq.copy(this.sim.q); }
    this.pose(dt);
  }
  pose(dt) {
    const S = this.sim; this.time += dt; G.uT.value = this.time; G.uWaveT.value = S.route.waveT; G.uWake.value.set(this.rp.x, this.rp.y + 0.8, this.rp.z, 5 + S.speed * 0.75 + S.boost * 16); G.uWakeS.value = S.wake;
    if (this.mode === 'riptide') this.rebase(); this.hero.update(S, this.rp, this.rq, dt); this.world.update(S, dt, this); for (const e of S.events) { this.fx.event(e, this); this.rush.event(e); } this.fx.update(dt, this); this.rush.update(dt, this); this.cam.update(S, this.rp, dt); if (!this.film && this.mode === 'story') this.world.susp.clear(this.cam.cam.position); this.sky.follow(this.rp); const ev = S.events; S.events = []; for (const f of this.listeners) for (const e of ev) f(e);
  }
  /** Riptide has no end: step back one wave period before coordinates grow large. Nothing visible changes. */
  rebase() {
    const S = this.sim, r = S.route; if (r.entry && S.s > 260) r.entry = false; if (Math.abs(S.s - 300) < PERIOD) return; const d = S.s > 0 ? PERIOD : -PERIOD, dx = -r.fx * d, dz = -r.fz * d; for (const v of [S.p, this.pp, this.rp, this.cam.foc, this.cam.pos]) { v.x += dx; v.z += dz; } S.s -= d; this.fx.spray.shift(dx, dz); this.fx.wake.shift(-d); this.rush.shift(dx, dz); this.world.shift(d); if (this.fx.vox.L) for (const e of this.fx.vox.L) { e.p.x += dx; e.p.z += dz; }
  }
  /** Draw the whole city once, seen or not, so nothing has to be loaded in the middle of a timed run. */
  warm() { if (this.warmed) return; this.warmed = true; const was = []; this.worlds.story.group.traverse((o) => { was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; }); this.render(); for (const [o, v, f] of was) { o.visible = v; o.frustumCulled = f; } this.render(); }
  render(opts) { const w = this.world, S = this.sim; this.gfx.look.speed = (clamp((S.speed - 12) / 8) * 0.6 + S.boost * 1.1 + clamp((S.v - 20) / 24) * 0.7) * (this.motion ?? 1); this.gfx.render(this.scene, this.cam.cam, { reflect: this.mode === 'story' && S.s > 120 && S.s < 520, hide: w.hideInReflection, ...opts }); }
}
