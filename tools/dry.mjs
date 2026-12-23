// node tools/dry.mjs [film...] : fly the film pilots with physics only. Prints the beat sheet in about a second.
import { Director, FILMS } from '../src/film/films.js';
import { Sim, DT } from '../src/sim/sim.js';
import { StoryRoute, RiptideRoute } from '../src/sim/routes.js';
export function dry(key) {
  const app = { route: { story: new StoryRoute(), riptide: new RiptideRoute() }, listeners: [], cam: { o: {} }, worlds: { riptide: {} }, time: 0, setMode(m) { this.sim.setRoute(this.route[m]); if (m === 'riptide') this.route[m].entry = true; this.sim.final = false; }, snap() {}, tick(dt) { this.time += dt; for (let i = 0; i < 2; i++) this.sim.step(this.input); const e = this.sim.events; this.sim.events = []; for (const x of e) for (const f of this.listeners) f(x); } };
  app.sim = new Sim(app.route.story); const d = new Director(app, key), out = []; while (!d.done) { d.step(); const L = d.log[d.i - 1]; for (const e of L.ev) if (e.type !== 'surface') out.push(`${((d.i - 1) / 60).toFixed(2)} ${e.type}${e.name ? ':' + e.name : ''}${e.kind ? ':' + e.kind : ''} s${e.s.toFixed(0)} x${e.x.toFixed(1)}${e.air ? ' air ' + e.air.toFixed(2) : ''}`); } return { d, out, S: app.sim };
}
if (process.argv[1].endsWith('dry.mjs')) for (const k of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(FILMS)) { const r = dry(k); console.log(`== ${k}  end s=${r.S.s.toFixed(0)} mode=${r.S.mode} final=${r.S.final} airT=${r.S.airT.toFixed(2)}\n${r.out.join(' | ')}`); }
