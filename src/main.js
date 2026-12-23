import '@fontsource/italiana/400.css';
import '@fontsource/bodoni-moda/500.css';
import '@fontsource/bodoni-moda/700.css';
import '@fontsource/limelight/400.css';
import '@fontsource/barlow-condensed/400.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import { App } from './app.js';

const P = new URLSearchParams(location.search), canvas = document.getElementById('view');
window.addEventListener('error', (e) => { window.__err = (window.__err || '') + e.message + ' ' + (e.error?.stack || '') + '\n'; });
/** Signs and clock faces are drawn to canvas, so their faces have to be in memory first. */
const fonts = () => Promise.all(['400 40px Italiana', '500 40px "Bodoni Moda"', '700 40px "Bodoni Moda"', '400 40px Limelight', '400 40px "Barlow Condensed"', '500 40px "Barlow Condensed"', '600 40px "Barlow Condensed"'].map((f) => document.fonts.load(f, 'Aàè XII')));

/** The loader is plain HTML at the top of index.html, so it is on screen while this script is still downloading. */
const load = document.getElementById('load'), STEPS = 6; let step = 0;
const loader = {
  step(text) { step++; load.querySelector('p').textContent = text; load.querySelector('time').textContent = '18:47:0' + Math.min(3, Math.round(step * 3 / (STEPS - 1))); load.querySelector('b').style.transform = `scaleX(${Math.min(1, step / STEPS)})`; },
  done() { load.classList.add('done'); setTimeout(() => load.remove(), 700); },
  fail(text) { load.classList.add('fail'); load.querySelector('p').textContent = text; },
};

async function boot() {
  const film = P.has('film') || P.has('shot');
  if (!film) { const { startGame } = await import('./ui/game.js'); return startGame(canvas, P, fonts, loader); }
  load.remove();
  document.body.classList.add('film'); await fonts(); const app = (window.app = new App(canvas, { quality: P.get('q') || 'film', film })); await app.build(); app.resize(+P.get('w') || innerWidth, +P.get('h') || innerHeight);
  if (P.has('film')) { const { Director } = await import('./film/films.js'); const { renderAudio } = await import('./audio/sound.js'); window.dir = new Director(app, P.get('film')); window.renderAudio = renderAudio; const { capture, sendAudio } = await import('./film/capture.js'); window.capture = capture; window.sendAudio = sendAudio; }
  window.__ready = true;
}
boot().catch((e) => { window.__err = e.stack; console.error(e); loader.fail('The ride could not start. Reload the page to try again.'); });
