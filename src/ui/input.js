import { clamp } from '../core/util.js';
const TR = { KeyK: 'backflip', KeyI: 'frontflip', KeyJ: 'barspin', KeyL: 'tailwhip', KeyU: 'tabletop', KeyO: 'nofooter', KeyP: 'cancan', KeyH: 'nohander', KeyG: 'onehander', KeyN: 'superman', KeyB: 'xup' };
const PAD = { 3: 'backflip', 2: 'barspin', 1: 'tailwhip', 4: 'tabletop', 12: 'superman', 13: 'nohander', 14: 'cancan', 15: 'nofooter' };
/** Keyboard, gamepad and touch folded into the one input object the sim reads. */
export class Input {
  constructor(el, on) {
    this.k = new Set(); this.taps = new Set(); /* pressed since the last read, so a tap shorter than a frame still counts */ this.on = on; this.device = 'keys'; this.touch = { x: 0, id: null, hop: false, trick: null, pulse: false, brake: false }; this.drag = null; this.pb = [];
    addEventListener('keydown', (e) => { if (e.target.closest?.('input,select')) { if (e.code === 'Escape') this.on('back'); return; } if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) && this.active?.() && e.code !== 'Tab') e.preventDefault(); if (e.repeat) return; this.device = 'keys'; this.k.add(e.code); if (this.riding?.()) this.taps.add(e.code); if (e.code === 'Escape') this.on('back'); if (e.code === 'KeyF') this.on('photo'); if (e.code === 'KeyR') this.on('reset'); if (e.code === 'KeyM' && e.shiftKey) this.on('mute'); });
    addEventListener('keyup', (e) => this.k.delete(e.code)); addEventListener('blur', () => { this.k.clear(); this.taps.clear(); this.on('blur'); });
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); if (e.pointerType === 'touch') { this.device = 'touch'; if (e.clientX < innerWidth * 0.5 && this.touch.id === null) { this.touch.id = e.pointerId; this.touch.x0 = e.clientX; return; } } this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === this.touch.id) { this.touch.x = clamp((e.clientX - this.touch.x0) / 70, -1, 1); return; } if (this.drag?.id === e.pointerId) { this.on('drag', e.clientX - this.drag.x, e.clientY - this.drag.y); this.drag.x = e.clientX; this.drag.y = e.clientY; } });
    const up = (e) => { if (e.pointerId === this.touch.id) { this.touch.id = null; this.touch.x = 0; } if (this.drag?.id === e.pointerId) this.drag = null; }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('wheel', (e) => { e.preventDefault(); this.on('wheel', e.deltaY); }, { passive: false });
  }
  pad() { for (const g of navigator.getGamepads?.() || []) if (g && g.connected && g.mapping === 'standard') return g; return null; }
  /** Button edges that act on menus and modes. */
  poll() { const g = this.pad(); if (!g) return; const e = (i) => g.buttons[i]?.pressed && !this.pb[i]; if (g.buttons.some((b) => b.pressed) || Math.abs(g.axes[0]) > 0.4) this.device = 'pad'; if (e(9)) this.on('back'); if (e(8)) this.on('photo'); if (e(0)) this.on('accept'); if (e(12)) this.on('nav', -1); if (e(13)) this.on('nav', 1); this.pb = g.buttons.map((b) => b.pressed); }
  read(I) {
    const k = this.k.size || this.taps.size ? new Set([...this.k, ...this.taps]) : this.k, h = (...c) => c.some((x) => k.has(x)), g = this.pad(), t = this.touch; let steer = (h('KeyD', 'ArrowRight') ? 1 : 0) - (h('KeyA', 'ArrowLeft') ? 1 : 0), pedal = h('KeyW', 'ArrowUp') ? 1 : 0, brake = h('KeyS', 'ArrowDown') ? 1 : 0, sprint = h('ShiftLeft', 'ShiftRight'), jump = h('Space'), pulse = h('KeyE'), manual = h('KeyM') ? 1 : 0, back = h('KeyC'), trick = null; for (const c in TR) if (k.has(c)) trick = TR[c]; this.taps.clear();
    if (g) { const x = g.axes[0], a = Math.abs(x) < 0.14 ? 0 : Math.sign(x) * (Math.abs(x) - 0.14) / 0.86; if (a) steer = a; pedal = Math.max(pedal, g.buttons[7]?.value || 0); brake = Math.max(brake, g.buttons[6]?.value || 0); sprint ||= g.buttons[5]?.pressed; jump ||= g.buttons[0]?.pressed; pulse ||= g.buttons[11]?.pressed; if (Math.hypot(g.axes[2], g.axes[3]) > 0.2) this.on('stick', g.axes[2], g.axes[3]); for (const b in PAD) if (g.buttons[b]?.pressed) trick = PAD[b]; }
    if (this.device === 'touch') { steer = steer || t.x; pedal = t.brake ? 0 : 1; brake = t.brake ? 1 : 0; jump ||= t.hop; trick ||= t.trick; pulse ||= t.pulse; }
    I.steer = steer; I.pedal = pedal; I.brake = brake; I.sprint = !!sprint; I.jump = !!jump; I.pulse = !!pulse; I.manual = manual; I.trick = trick; I.turns = undefined; I.airSpin = undefined; this.back = back; return I;
  }
}
