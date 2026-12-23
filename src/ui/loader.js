/** Tells the start-up wave in index.html how far along the game is. The wave runs on its own thread and clock; the build blocks
 *  this one for up to 1.6 s at a time, so each step sends it off towards the next at the pace that step usually takes. */
const AT = [0.08, 0.27, 0.32, 0.66, 0.80, 0.93], MS = [840, 100, 1580, 630, 980], wait = (ms) => new Promise((r) => setTimeout(r, ms));
export function makeLoader(load) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, say = (text) => { load.querySelector('p').textContent = text; }; let i = 0, last = performance.now(), pace = 1;
  const close = () => { removeEventListener('resize', load.size); load.end?.(); load.remove(); };
  return {
    /** Resolves once the wave is on screen, so the build does not start by blocking it. */
    async ready() { await load.once('up', 400); await Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), wait(200)]); }, // two frames, as the canvas only joins the page when this thread next paints
    step(text) {
      const t = performance.now(); if (i) pace = Math.min(5, Math.max(0.5, (t - last) / MS[i - 1])) * 0.6 + pace * 0.4; last = t;
      say(text); load.tell({ p: AT[Math.min(i + 1, AT.length - 1)], ms: MS[Math.min(i, MS.length - 1)] * pace }); i++;
    },
    async done() {
      if (calm) { load.tell({ p: 1, ms: 1 }); load.classList.add('fade'); await wait(600); return close(); }
      load.tell({ crash: 1 }); load.classList.add('crash'); await load.once('done', 2200); close(); // the time limit is for tabs in the background, where nothing is drawn
    },
    fail(text) { load.tell?.({ fail: 1 }); say(text); }, // films never start the wave
  };
}
