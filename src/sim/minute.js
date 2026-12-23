/** The 60-second run: one minute of the city, scored from tricks, drifts and speed. No rendering code, so tests run it directly. */
export const MINUTE = 60;
/** What each landed trick is worth. A double, or a 720, is worth two and a half singles. */
export const WORTH = { Backflip: 1000, Frontflip: 1200, 360: 800, Barspin: 500, Tailwhip: 800, Tabletop: 500, 'No-footer': 500, 'Can-can': 500, 'No-hander': 700, 'One-hander': 400, Superman: 1500, 'X-up': 400 };
const SAME = [1, 0.7, 0.5, 0.35, 0.25], GRACE = 2.5; // the same trick again counts for less, so variety wins
export const FINAL = 2000, PER_SECOND = 200;
const base = (n) => (n === '720' ? ['360', 2.5] : n.startsWith('Double ') ? [n.slice(7), 2.5] : [n, 1]);
const mult = (n) => Math.min(3, 1 + 0.5 * (n - 1));

export class Minute {
  constructor(sim) { this.S = sim; this.t0 = null; this.left = MINUTE; this.tricks = 0; this.drift = 0; this.speed = 0; this.bonus = 0; this.used = {}; this.maxS = sim.s; this.best = { pts: 0, text: '' }; this.fin = 0; this.over = false; this.late = 0; }
  get score() { return Math.round(this.tricks + this.drift + this.speed + this.bonus); }
  get started() { return this.t0 !== null; }
  /** What a set of tricks landed together would bring. */
  worth(names, count) {
    const u = count ? this.used : { ...this.used }; let sum = 0;
    for (const n of names) { const [k, x] = base(String(n)); sum += (WORTH[k] || 0) * x * SAME[Math.min(SAME.length - 1, u[k] || 0)]; u[k] = (u[k] || 0) + 1; }
    return Math.round(sum * mult(names.length) / 10) * 10;
  }
  top(pts, text) { if (pts > this.best.pts) { this.best = { pts, text }; return true; } return false; }
  /** Returns what there is to say about an event, or null. */
  event(e) {
    if (this.over || !this.started) return null; const S = this.S;
    if (e.type === 'takeoff' && S.final && !this.bonus) { this.saved = Math.max(0, this.left); this.bonus = FINAL + Math.round(this.saved) * PER_SECOND; return { kind: 'final', pts: this.bonus }; }
    if (S.final) { let r = null; while (this.fin < S.comboNames.length) { const n = S.comboNames[this.fin++], pts = Math.round(this.worth([n], true) * mult(this.fin) / 10) * 10; this.tricks += pts; r = { kind: 'trick', pts, text: String(n), top: this.top(pts, String(n)) }; } if (e.type === 'finale') this.over = true; return r; }
    if (e.type === 'land' && e.names?.length) { const pts = this.worth(e.names, true), text = e.names.join(' + '); this.tricks += pts; return { kind: 'trick', pts, text, top: this.top(pts, text) }; }
    if (e.type === 'driftBank' && e.pts >= 60) return this.slide(e.pts);
    return null;
  }
  slide(pts) { this.drift += pts; return { kind: 'drift', pts, text: `${pts.toLocaleString('en-US')}-point drift`, top: this.top(pts, `${pts.toLocaleString('en-US')}-point drift`) }; }
  /** Call after every simulated frame. The clock starts with the first movement and stops for the final jump. */
  tick() {
    const S = this.S; if (this.over) return; if (this.t0 === null) { if (Math.abs(S.v) > 0.4 || S.air) this.t0 = S.time; else return; }
    if (S.final) return; this.left = MINUTE - (S.time - this.t0);
    if (S.s > this.maxS) { if (S.mode === 'ride' && S.s - this.maxS < 8) this.speed += (S.s - this.maxS) * Math.min(S.speed, 45) * 0.18; this.maxS = S.s; } // new ground only, so riding in circles earns nothing
    if (this.left > 0) return; this.left = 0;
    // time: a jump already under way may still be landed, a drift is banked as it stands
    if (S.mode === 'ride' && S.air && S.comboNames.length && S.time - this.t0 < MINUTE + GRACE) return;
    if (S.driftPts >= 60 && S.mode === 'ride') { this.slide(Math.round(S.driftPts)); S.driftPts = 0; } this.over = true;
  }
}
