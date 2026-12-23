/** Drives the start-up screen in index.html: a wave that rises as the game loads, then crashes across to show the city.
 *  The build blocks this thread for up to 1.6 s at a time, so each step sends the water off towards the next step at the pace
 *  that step usually takes, and the browser's compositor keeps it moving. */
const AT = [0.08, 0.27, 0.32, 0.66, 0.80, 0.93], MS = [840, 100, 1580, 630, 980], wait = (ms) => new Promise((r) => setTimeout(r, ms));
export function makeLoader(load) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, strip = load.querySelector('.pct'); let i = 0, last = performance.now(), pace = 1;
  const go = (p, ms, ease = 'linear') => { // the digits move in whole rows, so count the rows left from where they are now
    const h = strip.offsetHeight / strip.childElementCount || 1, now = Math.round(-new DOMMatrix(getComputedStyle(strip).transform).m42 / h), r = Math.round(p * 100), s = load.style, hold = strip.style;
    // pin it to that row, or a count under way slips on before the new one starts and stops between two numbers
    hold.transition = 'none'; hold.transform = `translateY(${-now}em)`; getComputedStyle(strip).transform; hold.transition = hold.transform = '';
    s.setProperty('--ms', ms + 'ms'); s.setProperty('--e', ease); s.setProperty('--n', Math.max(1, Math.abs(r - now))); s.setProperty('--r', r); s.setProperty('--p', p);
  };
  return {
    step(text) {
      const t = performance.now(); if (i) pace = Math.min(5, Math.max(0.5, (t - last) / MS[i - 1])) * 0.6 + pace * 0.4; last = t;
      load.querySelector('p').textContent = text; go(AT[Math.min(i + 1, AT.length - 1)], MS[Math.min(i, MS.length - 1)] * pace); i++;
    },
    async done() {
      if (calm) { go(1, 1); load.classList.add('fade'); await wait(600); return load.remove(); }
      go(AT[5], 140, 'ease-out'); await wait(150); go(1, 260, 'ease-in'); load.classList.add('crash'); await wait(1500); load.remove();
    },
    fail(text) { load.classList.add('fail'); load.querySelector('p').textContent = text; },
  };
}
