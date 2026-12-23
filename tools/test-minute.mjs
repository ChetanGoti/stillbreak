// The 60-second run: what scores, what does not, and that challenge links cannot carry anything odd.
import { Sim, DT, newInput } from '../src/sim/sim.js';
import { StoryRoute } from '../src/sim/routes.js';
import { Minute, MINUTE, FINAL } from '../src/sim/minute.js';
globalThis.location = { protocol: 'file:', origin: 'null', pathname: '/' };
const { brief, challengeLink, clean, intent, readChallenge, words } = await import('../src/ui/share.js');
let bad = 0, n = 0; const ok = (c, name, info = '') => { n++; if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? '  [' + info + ']' : ''}`); };
const steerTo = (S, x) => { const f = S.route.frame(S.s, {}); let e = S.yaw - f.th; e = Math.atan2(Math.sin(e), Math.cos(e)); const want = Math.max(-0.5, Math.min(0.5, (x - S.x) * 0.16)); return Math.max(-1, Math.min(1, (want - e) * 3.2)); };
/** Ride until the run is over; `fn` presses the buttons. */
const ride = (fn, sec = 100, at = null) => { const S = new Sim(new StoryRoute()); if (at) S.reset(...at); const M = new Minute(S), I = newInput(), said = []; for (let i = 0; i < sec / DT && !M.over; i++) { Object.assign(I, newInput(), { pedal: 1, airSpin: false, steer: steerTo(S, 0) }); fn(I, S, M); S.step(I); for (const e of S.events.splice(0)) { const r = M.event(e); if (r) said.push(r); } M.tick(); if (S._stop) break; } return { S, M, said }; };
const fake = (S = {}) => ({ time: 0, s: 0, v: 0, speed: 0, mode: 'ride', air: false, comboNames: [], driftPts: 0, final: false, ...S }), begun = (S = fake()) => { const M = new Minute(S); S.v = 5; M.tick(); return M; };

{ const { M, S } = ride((I) => { I.pedal = 0; }, 5); ok(!M.started && M.left === MINUTE && M.score === 0, 'the clock waits until the rider moves', `${S.time.toFixed(1)} s standing still`); }
{ const { M, S } = ride(() => {}); ok(M.over && M.left === 0 && Math.abs(S.time - M.t0 - MINUTE) < 0.02 && !M.bonus, 'a gentle ride ends after 60 seconds', `${(S.time - M.t0).toFixed(2)} s, ${M.score} points`); }
{ const { M, S } = ride((I, S) => { I.sprint = true; I.nitro = S.tank > 0.3 && !S.air; }); ok(M.over && S.final && M.bonus > FINAL && M.left > 5, 'reaching the last ramp stops the clock and pays for the time left', `${M.left.toFixed(1)} s left, +${M.bonus}`); }
{ const { M } = ride((I, S) => { I.sprint = true; I.trick = S.final && S.time % 0.5 < 0.1 ? 'backflip' : null; }); ok(M.tricks > 1000, 'tricks in the final jump count', String(M.tricks)); }
{ const M = begun(); const a = M.event({ type: 'land', names: ['Backflip'] }), b = M.event({ type: 'land', names: ['Backflip'] }), c = M.event({ type: 'land', names: ['Barspin', 'Tailwhip'] }); ok(a.pts === 1000 && b.pts === 700 && c.pts === 1950, 'repeats pay less and combinations pay more', [a.pts, b.pts, c.pts].join()); ok(M.score === 3650 && M.best.text === 'Barspin + Tailwhip', 'the best moment is the biggest landing', M.best.text); }
{ const M = begun(); const u = { ...M.used }; M.worth(['Superman', 'Double Backflip', '720']); ok(JSON.stringify(u) === JSON.stringify(M.used) && M.worth(['720']) === 2000, 'asking what a trick is worth changes nothing'); }
{ const S = fake({ s: 10 }), M = begun(S); S.speed = 15; S.s = 12; M.tick(); const p = M.speed; S.s = 8; M.tick(); S.s = 12; M.tick(); ok(p > 0 && M.speed === p, 'riding back and forth earns nothing', p.toFixed(1)); S.s = 60; M.tick(); ok(M.speed === p, 'nor does being put somewhere else'); }
{ const S = fake(), M = begun(S); S.air = true; S.comboNames = ['Superman']; S.time = MINUTE + 0.5; M.tick(); const wait = !M.over; M.event({ type: 'land', names: ['Superman'] }); S.air = false; S.comboNames = []; M.tick(); ok(wait && M.over && M.tricks === 1500, 'a trick under way when time runs out may still be landed'); ok(M.event({ type: 'land', names: ['Superman'] }) === null, 'nothing counts after the end'); }
{ const S = fake(), M = begun(S); S.driftPts = 812.4; S.time = MINUTE + 0.01; M.tick(); ok(M.over && M.drift === 812, 'a slide under way is banked when time runs out'); }
{ const { said } = ride((I, S) => { if (S.air) S._t ??= S.time; I.sprint = true; I.steer = S.s > 30 ? 1 : 0; I.trick = S.air ? 'nohander' : null; }, 12); ok(!said.some((r) => r.kind === 'trick' && r.pts < 0), 'a crash never scores below zero'); }
{ const run = () => { const { M } = ride((I, S) => { I.sprint = true; I.trick = S.air ? 'tailwhip' : null; }); return M.score; }; ok(run() === run(), 'the same ride always gets the same score', String(run())); }

ok(clean('<img src=x onerror=alert(1)>') === 'img srcx onerror' && clean('  Zoë   O\'Neil-2. ') === "Zoë O'Neil-2." && clean('a'.repeat(50)).length === 16 && clean(null) === '', 'names keep letters and lose anything else', clean('<b>"Zoë"&</b>'));
{ const l = challengeLink(12480, 'Zoë K'), c = readChallenge(new URL(l).search); ok(l.startsWith('https://chetangoti.github.io/stillbreak/?beat=12480') && c.score === 12480 && c.by === 'Zoë K', 'a challenge link reads back as it was written', l); }
ok(['', '?beat=', '?beat=0', '?beat=-5', '?beat=1e9', '?beat=99999999', '?beat=abc', '?by=Sam'].every((q) => readChallenge(q) === null), 'broken links are ignored');
{ const w = words({ score: 61000, best: brief('Backflip + Barspin + Tailwhip + Superman'), beaten: null }), u = new URL(intent(w, challengeLink(61000, ''))); ok(u.searchParams.get('text') === w && u.searchParams.get('url').endsWith('?beat=61000') && w.length + 24 < 280, 'the post fits on X with its link', `${w.length} characters: ${w}`); }
console.log(`${n - bad}/${n} checks passed`); process.exit(bad ? 1 : 0);
