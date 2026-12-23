import './style.css';
import * as THREE from 'three';
import { App } from '../app.js';
import { Input } from './input.js';
import { Sound, telemetry } from '../audio/sound.js';
import { clamp, damp, lerp } from '../core/util.js';

const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('stillbreak.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('stillbreak.' + k, JSON.stringify(v)); } catch { /* private window */ } } };
const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
const K = (...k) => k.map((x) => `<kbd>${x}</kbd>`).join('');
const KEYS = [[K('W'), 'Pedal'], [K('Shift'), 'Sprint'], [K('A', 'D'), 'Steer, or spin in the air'], [K('S'), 'Brake'], [K('Space'), 'Hold, then let go to hop'], [K('M'), 'Manual'], [K('E'), 'Pulse'], [K('C'), 'Look back'], ['Drag', 'Look around'], [K('F'), 'Photo mode'], [K('R'), 'Back to the last safe spot'], [K('Esc'), 'Pause']];
const TKEYS = [[K('K'), 'Backflip'], [K('I'), 'Frontflip'], [K('J'), 'Barspin'], [K('L'), 'Tailwhip'], [K('U'), 'Tabletop'], [K('O'), 'No-footer'], [K('P'), 'Can-can'], [K('H'), 'No-hander'], [K('G'), 'One-hander'], [K('N'), 'Superman'], [K('B'), 'X-up']];
const dl = (a) => `<dl class="keys">${a.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;

export async function startGame(canvas, P, fonts, loader) {
  const ui = document.getElementById('ui');
  if (!canvas.getContext || !document.createElement('canvas').getContext('webgl2')) { loader.fail('This ride needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari.'); window.__ready = true; return; }
  const quality = P.get('q') || store.get('quality', matchMedia('(pointer:coarse)').matches ? 'low' : 'high'); await fonts(); const app = (window.app = new App(canvas, { quality })); await app.build(loader.step);
  const game = new Game(app, ui, canvas, quality); window.game = game; game.home(); game.run(); window.__ready = true;
  requestAnimationFrame(() => requestAnimationFrame(loader.done)); // the first frame compiles every shader, so stay up until it is drawn
}

class Game {
  constructor(app, ui, canvas, quality) {
    this.app = app; this.ui = ui; this.canvas = canvas; this.state = 'title'; this.quality = quality; this.vol = { music: store.get('music', 0.8), sfx: store.get('sfx', 0.9) }; this.reduced = store.get('reduced', matchMedia('(prefers-reduced-motion: reduce)').matches); this.learn = store.get('learn', {}); this.scale = 1; this.ft = 16; this.photo = { yaw: 0.6, pitch: 0.15, dist: 5, fov: 45, off: new THREE.Vector3() }; this.lastPlace = '';
    this.input = new Input(canvas, (t, ...a) => this.act(t, ...a)); this.input.active = () => this.state === 'ride' || this.state === 'photo'; this.input.riding = () => this.state === 'ride'; this.build(); this.motion(); app.listeners.push((e) => this.event(e)); addEventListener('resize', () => this.fit()); document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'ride') this.pause(); }); this.fit();
  }
  // ---- screens -------------------------------------------------------------
  build() {
    const q = (h) => { const n = el(h); this.ui.append(n); return n; };
    this.veil = q('<div class="veil"></div>'); this.title = q(`<main class="title"><h1>Stillbreak</h1><p class="sub">Port Aurelia stopped at 18:47:03, one second before the wave. You didn't.</p><ul class="pick"><li><button data-go="story"><b>Ride the city</b><span>Rooftops to harbor</span></button></li><li><button data-go="riptide"><b>Riptide</b><span>One wave, no end</span></button></li><li><button data-go="settings"><b>Settings and controls</b><span></span></button></li></ul></main>`);
    this.placeEl = q('<div class="place" aria-live="polite" hidden></div>'); this.trickEl = q('<div class="trick" hidden></div>'); this.hintEl = q('<div class="hint" role="status" hidden></div>'); this.after = q('<div class="after" hidden><time>18:47:04</time></div>');
    this.bar = q('<div class="bar" hidden><button data-do="photo">Photo</button><button data-do="pause">Pause</button></div>');
    this.touch = q('<div class="touch" hidden><button data-t="hop" style="right:22px;bottom:8px">Hop</button><button data-t="trick" style="right:108px;bottom:30px">Flip</button><button data-t="trick2" style="right:34px;bottom:96px">Whip</button><button data-t="pulse" style="right:122px;bottom:118px">Pulse</button><button data-t="brake" style="left:22px;bottom:8px">Brake</button></div>');
    this.sheet = q(`<section class="sheet" hidden role="dialog" aria-label="Menu"><h2></h2><div class="cols"><div><ul class="menu"><li><button data-do="resume">Resume</button></li><li><button data-do="photo">Photo mode</button></li><li><button data-do="restart">Start over</button></li><li><button data-do="swap"></button></li><li><button data-do="title">Title screen</button></li><li><button data-do="closeset">Back</button></li></ul><h3 style="margin-top:34px">Settings</h3><div class="set"><label>Music <input type="range" min="0" max="1" step="0.05" data-set="music"></label><label>Sound <input type="range" min="0" max="1" step="0.05" data-set="sfx"></label><label>Quality <select data-set="quality"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select><small>Changing quality reloads the ride.</small></label><label class="row" style="display:flex"><input type="checkbox" data-set="reduced"> Reduce camera motion</label></div></div>
      <div><h3>Riding</h3>${dl(KEYS)}</div><div><h3>In the air</h3>${dl(TKEYS)}</div></div></section>`);
    this.photoEl = q('<div class="photo" hidden><label>Lens <input type="range" min="14" max="90" data-set="fov"></label><button class="keep" data-do="save">Save photo</button><button data-do="hide">Hide this bar</button><button data-do="unphoto">Back to the ride</button><span>Drag to turn, scroll to move closer, W A S D to walk, Q E for height</span></div>');
    for (const [k, v] of [['music', this.vol.music], ['sfx', this.vol.sfx], ['fov', this.photo.fov]]) this.ui.querySelector(`[data-set=${k}]`).value = v; this.ui.querySelector('[data-set=quality]').value = this.quality; this.ui.querySelector('[data-set=reduced]').checked = this.reduced;
    this.ui.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; this.wakeAudio(); if (b.dataset.go) b.dataset.go === 'settings' ? this.settings() : this.start(b.dataset.go); if (b.dataset.do) this.act(b.dataset.do); });
    this.ui.addEventListener('input', (e) => { const k = e.target.dataset.set, v = e.target.value; if (k === 'music' || k === 'sfx') { this.vol[k] = +v; store.set(k, +v); this.applyVol(); } if (k === 'fov') this.photo.fov = +v; if (k === 'quality') { store.set('quality', v); location.reload(); } if (k === 'reduced') { this.reduced = e.target.checked; store.set('reduced', this.reduced); this.motion(); } });
    const T = this.input.touch, set = (e, on) => { const k = e.target.dataset?.t; if (!k) return; e.preventDefault(); if (k === 'hop') T.hop = on; if (k === 'trick') T.trick = on ? 'backflip' : null; if (k === 'trick2') T.trick = on ? 'tailwhip' : null; if (k === 'pulse') T.pulse = on; if (k === 'brake') T.brake = on; }; this.touch.addEventListener('pointerdown', (e) => set(e, true)); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) this.touch.addEventListener(n, (e) => set(e, false), true);
  }
  show() { const s = this.state, on = (n, v) => { n.hidden = !v; }; on(this.title, s === 'title'); this.veil.style.opacity = s === 'title' ? 1 : 0; on(this.sheet, s === 'pause' || s === 'settings'); on(this.photoEl, s === 'photo'); const r = s === 'ride'; for (const n of [this.placeEl, this.trickEl, this.hintEl]) on(n, r); on(this.touch, r && this.input.device === 'touch'); on(this.bar, r && this.input.device === 'touch'); this.canvas.style.cursor = r ? 'none' : s === 'photo' ? 'grab' : 'default'; if (s === 'pause' || s === 'settings') { this.sheet.querySelector('h2').textContent = s === 'pause' ? 'Paused' : 'Settings and controls'; for (const b of this.sheet.querySelectorAll('.menu button')) b.parentNode.hidden = (b.dataset.do === 'closeset') === (s === 'pause'); this.sheet.querySelector('[data-do=swap]').textContent = this.app.mode === 'story' ? 'Ride Riptide' : 'Ride the city'; this.sheet.scrollTop = 0; } }
  focusFirst(n) { [...n.querySelectorAll('button')].find((b) => b.offsetParent)?.focus({ preventScroll: true }); }
  home() { this.state = 'title'; this.app.setMode('story'); this.app.input = { steer: 0, pedal: 0, brake: 0 }; this.after.hidden = true; this.app.gfx.look.flash = 0; this.lastPlace = ''; this.show(); this.focusFirst(this.title); this.snd?.setScore('story'); }
  settings() { this.state = 'settings'; this.show(); this.focusFirst(this.sheet); }
  start(mode) { const a = this.app; a.setMode(mode); a.sim.steerLock = false; for (const k in a.cam.o) delete a.cam.o[k]; a.cam.orbY = a.cam.orbP = 0; a.snap(); this.state = 'ride'; this.lastPlace = ''; this.over = 0; this.after.hidden = true; a.gfx.look.flash = 0; this.snd?.setScore(mode); this.hintAt = 0; this.show(); this.canvas.focus?.(); document.activeElement?.blur?.(); this.ctx?.resume(); }
  pause() { if (this.state !== 'ride') return; this.state = 'pause'; this.show(); this.focusFirst(this.sheet); this.ctx?.suspend(); }
  resume() { this.state = 'ride'; this.input.k.clear(); this.show(); document.activeElement?.blur?.(); this.ctx?.resume(); }
  act(t, a, b) {
    const S = this.app.sim; if (t === 'back' || t === 'pause') { if (this.state === 'ride') this.pause(); else if (this.state === 'pause') this.resume(); else if (this.state === 'photo') this.leavePhoto(); else if (this.state === 'settings') this.home(); }
    else if (t === 'resume') this.resume(); else if (t === 'blur') { if (this.state === 'ride' && !this.noBlur) this.pause(); } else if (t === 'restart') this.start(this.app.mode); else if (t === 'swap') this.start(this.app.mode === 'story' ? 'riptide' : 'story'); else if (t === 'title' || t === 'closeset') this.home(); else if (t === 'photo') { if (this.state === 'ride' || this.state === 'pause') this.enterPhoto(); else if (this.state === 'photo') this.leavePhoto(); }
    else if (t === 'unphoto') this.leavePhoto(); else if (t === 'save') this.save(); else if (t === 'hide') { this.photoEl.hidden = true; } else if (t === 'reset' && this.state === 'ride' && S.mode === 'ride' && !S.final) { const c = S.lastSafe; S.reset(c.s, c.x, 0); S.steerLock = false; this.app.fx.clear(); this.app.snap(); }
    else if (t === 'drag' || t === 'stick') { const k = t === 'drag' ? 0.005 : 0.045; if (this.state === 'photo') { this.photo.yaw -= a * k; this.photo.pitch = clamp(this.photo.pitch + b * k, -1.2, 1.45); } else if (this.state === 'ride') { const c = this.app.cam; c.orbY = clamp(c.orbY - a * k, -3.1, 3.1); c.orbP = clamp(c.orbP + b * k, -0.35, 1.0); this.orbT = 1.4; } }
    else if (t === 'wheel' && this.state === 'photo') this.photo.dist = clamp(this.photo.dist * Math.exp(a * 0.0012), 0.7, 40); else if (t === 'nav' && this.state !== 'ride' && this.state !== 'photo') { const L = [...this.ui.querySelectorAll('button')].filter((n) => n.offsetParent), i = L.indexOf(document.activeElement); L[(i + a + L.length) % L.length]?.focus(); } else if (t === 'accept' && this.state !== 'ride' && this.state !== 'photo') document.activeElement?.click?.();
  }
  motion() { const c = this.app.cam; c.motion = this.reduced ? 0.15 : 1; this.app.motion = this.reduced ? 0.1 : 1; }
  // ---- photo mode ----------------------------------------------------------
  enterPhoto() { const a = this.app, c = a.cam.cam.position, r = a.rp; this.state = 'photo'; const p = this.photo; p.off.set(0, 0.8, 0); const dx = c.x - r.x, dy = c.y - r.y - 0.8, dz = c.z - r.z; p.dist = clamp(Math.hypot(dx, dy, dz), 1, 12); p.yaw = Math.atan2(dx, dz); p.pitch = Math.asin(clamp(dy / p.dist, -1, 1)); p.fov = Math.round(a.cam.fov); this.ui.querySelector('[data-set=fov]').value = p.fov; this.show(); this.ctx?.suspend(); }
  leavePhoto() { this.app.cam.cam.fov = this.app.cam.fov; this.app.cam.snap(); this.resume(); }
  photoCam(dt) { const a = this.app, p = this.photo, k = this.input.k, c = a.cam.cam, v = dt * 6 * Math.max(0.4, p.dist / 6), fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw); const f = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0), s = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0), u = (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0); p.off.x += (fx * f - fz * s) * v; p.off.z += (fz * f + fx * s) * v; p.off.y += u * v; if (p.off.length() > 60) p.off.setLength(60); const cp = Math.cos(p.pitch); _t.copy(a.rp).add(p.off); c.position.set(_t.x + Math.sin(p.yaw) * cp * p.dist, _t.y + Math.sin(p.pitch) * p.dist, _t.z + Math.cos(p.yaw) * cp * p.dist); const r = a.sim.route, o = r.project(c.position.x, c.position.z, a.sim.s, {}), g = r.ground(o.s, o.x, c.position.y + 0.6, {}); if (g.ok && c.position.y < g.y + 0.15) c.position.y = g.y + 0.15; c.up.set(0, 1, 0); c.lookAt(_t); c.fov = p.fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); }
  save() { this.photoCam(0); this.app.render(); this.canvas.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `stillbreak-${Date.now()}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png'); }
  // ---- words on screen -----------------------------------------------------
  flash(n, text, ms) { n.innerHTML = text; n.classList.add('on'); clearTimeout(n._t); n._t = setTimeout(() => n.classList.remove('on'), ms); }
  event(e) {
    if (this.snd && this.ctx.state === 'running' && this.state !== 'title') this.snd.event(e, this.ctx.currentTime + 0.01); if (this.state !== 'ride') return; const L = this.learn, know = (k) => { if (!L[k]) { L[k] = 1; store.set('learn', L); } };
    if (e.type === 'hop') know('hop'); if (e.type === 'trick') know('trick'); if (e.type === 'pulse') know('pulse'); if (e.type === 'land' && e.names?.length) this.flash(this.trickEl, e.names.join(' + '), 1500); if (e.type === 'finale') this.finish();
  }
  finish() { if (this.over) return; this.over = 0.001; this.after.hidden = false; requestAnimationFrame(() => this.after.classList.add('on')); }
  hints(dt) {
    const S = this.app.sim, L = this.learn, d = this.input.device, say = (h) => { if (this.hintText !== h) { this.hintText = h; if (h) this.hintEl.innerHTML = h; this.hintEl.classList.toggle('on', !!h); } }; const w = (k, p, t) => (d === 'pad' ? p : d === 'touch' ? t : k); this.hintAt = (this.hintAt || 0) + dt;
    if (S.speed > 6 && !L.ride && this.hintAt > 2.5) { L.ride = 1; store.set('learn', L); } if (S.speed > 14.5 && !L.sprint) { L.sprint = 1; store.set('learn', L); }
    let h = ''; if (S.mode === 'ride' && !S.final) { if (!L.ride) h = w(`${K('W')} to pedal, ${K('A', 'D')} to steer`, 'Right trigger to pedal, left stick to steer', 'Slide your left thumb to steer'); else if (!L.hop) h = w(`Hold ${K('Space')}, then let go to hop`, 'Hold A, then let go to hop', 'Hold Hop, then let go'); else if (!L.trick && S.air && S.tLand > 0.7) h = w(`${K('K')} for a backflip`, 'Y for a backflip', 'Flip'); else if (!L.sprint && this.hintAt > 9 && !S.air) h = w(`Hold ${K('Shift')} to sprint`, 'Hold the right bumper to sprint', ''); else if (!L.pulse && this.app.mode === 'story' && S.s > 236 && S.s < 340) h = w(`${K('E')} wakes everything nearby`, 'Click the right stick to wake everything nearby', 'Pulse wakes everything nearby'); }
    say(h);
  }
  // ---- sound ---------------------------------------------------------------
  wakeAudio() { if (this.ctx) { if (this.state !== 'pause') this.ctx.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; this.ctx = new C({ latencyHint: 'interactive' }); this.snd = new Sound(this.ctx, { score: this.app.mode }); this.applyVol(); }
  applyVol() { if (!this.snd) return; const t = this.ctx.currentTime; this.snd.duckVol(this.vol.music, this.vol.sfx, t); }
  // ---- loop ----------------------------------------------------------------
  fit() { const d = Math.min(devicePixelRatio || 1, this.quality === 'low' ? 1.25 : 2), w = innerWidth, h = innerHeight, cap = { low: 1.6e6, medium: 3.0e6, high: 5.2e6 }[this.quality] || 5e6; const k = Math.min(1, Math.sqrt(cap / (w * d * h * d))) * d * this.scale; this.app.resize(Math.max(320, Math.round(w * k)), Math.max(180, Math.round(h * k))); }
  /** Hold the frame rate by trading resolution, slowly enough not to be seen. */
  adapt(ms) { this.ft = lerp(this.ft, Math.min(ms, 80), 0.04); this.at = (this.at || 0) + ms; if (this.at < 1600 || document.hidden) return; this.at = 0; const s0 = this.scale; if (this.ft > 20.5) this.scale = Math.max(0.5, this.scale * 0.88); else if (this.ft < 14.0 && this.scale < 1) this.scale = Math.min(1, this.scale * 1.06); if (this.scale !== s0) this.fit(); }
  run() { let last = performance.now(); const loop = (t) => { requestAnimationFrame(loop); const ms = t - last; last = t; if (ms > 0) this.frame(Math.min(0.05, ms / 1000), ms); }; requestAnimationFrame(loop); }
  frame(dt, ms = dt * 1000) {
    const a = this.app, S = a.sim; this.input.poll();
    if (this.state === 'pause') return;
    if (this.state === 'photo') { this.photoCam(dt); a.render(); return; }
    if (this.state === 'title' || this.state === 'settings') { const o = a.cam.o, t = (this.tt = (this.tt || 0) + dt); Object.assign(o, { dist: 7.4, h: 1.6, side: -2.6, fov: 58, look: 1.7, yaw: 0.16 + 0.20 * Math.sin(t * 0.10) * a.cam.motion, pitch: 0.0 }); S.wake = 0.25; a.input = { steer: 0, pedal: 0, brake: 0 }; }
    else { this.input.read(a.input); const c = a.cam; if (this.input.back) c.orbY = damp(c.orbY, Math.PI * 0.98, 9, dt); else { this.orbT = (this.orbT || 0) - dt; if (this.orbT < 0 && !this.input.drag) { c.orbY = damp(c.orbY, 0, 3.2, dt); c.orbP = damp(c.orbP, 0, 3.2, dt); } } if (S.final) { const u = clamp((S.airT - 1.4) / 7); c.o.yaw = 2.7 * u * u * (3 - 2 * u); c.o.dist = 5.4; } else { delete c.o.yaw; delete c.o.dist; } }
    if (this.state === 'ride' && (a.input.steer || a.input.pedal) && this.input.device === 'touch' && this.touch.hidden) this.show();
    a.tick(dt); if (this.state === 'ride') { const p = S.route.place(S.s); if (p.name !== this.lastPlace) { this.lastPlace = p.name; this.flash(this.placeEl, p.name, 2600); } this.hints(dt); }
    if (this.over) { this.over += dt; a.gfx.look.flash = clamp(this.over / 1.2); if (this.over > 4.2) { this.after.classList.remove('on'); this.start('story'); } }
    if (this.snd && this.ctx.state === 'running') { const now = this.ctx.currentTime, st = telemetry(a); if (this.state !== 'title' && this.state !== 'settings') { if (!this.su || now - this.su > 0.028) { this.su = now; this.snd.update(st, now + 0.005, 1 / 30); } this.snd.sequence(now, now + 0.16, st); } else this.snd.sequence(now, now + 0.16, { ...st, place: 'leviathan', mode: 'ride' }); }
    a.render(); this.adapt(ms);
  }
}
const _t = new THREE.Vector3();
