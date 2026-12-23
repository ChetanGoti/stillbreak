import puppeteer from 'puppeteer-core';
import http from 'node:http';
import fs from 'node:fs';
export const BASE = process.env.SB_URL || 'http://localhost:5188/';
export async function open(url, W, H, flags = []) {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 3600000, args: [...flags, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', `--window-size=${W},${H}`], defaultViewport: { width: W, height: H } });
  const p = await b.newPage(), seen = new Set(); p.on('console', (m) => { const t = m.text(); if (/warn|err/i.test(m.type()) && !seen.has(t) && !/GL Driver Message|ReadPixels|404/.test(t)) { seen.add(t); console.log(`[${m.type()}]`, t.slice(0, 1200)); } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack?.slice(0, 900)));
  // a broken module or a page error ends the wait at once instead of running out the clock
  let stop; const broken = new Promise((_, no) => { stop = no; }); broken.catch(() => {}); p.on('response', (r) => { if (r.status() >= 500) stop(new Error(`${r.status()} ${r.url()}`)); }); p.on('requestfailed', (r) => { if (/\.(js|css)/.test(r.url())) stop(new Error('failed ' + r.url())); });
  try { await Promise.race([broken, (async () => { await p.goto(url); if (url !== 'about:blank') await p.waitForFunction('window.__ready||window.__err', { timeout: 30000 }); })()]); } catch (e) { await b.close(); throw e; } const err = await p.evaluate('window.__err'); if (err) { await b.close(); throw new Error(err); } return { b, p };
}
/** Tiny loopback sink for encoded video and audio. */
export function sink(files) { const out = {}; for (const k in files) out[k] = fs.createWriteStream(files[k]); const srv = http.createServer((q, r) => { r.setHeader('Access-Control-Allow-Origin', '*'); const w = out[q.url.slice(1)]; if (q.method !== 'POST' || !w) { r.statusCode = q.method === 'OPTIONS' ? 204 : 404; return r.end(); } q.pipe(w, { end: false }); q.on('end', () => r.end('ok')); }); return new Promise((res) => srv.listen(0, '127.0.0.1', () => res({ port: srv.address().port, close: () => Promise.all([...Object.values(out).map((w) => new Promise((k) => w.end(k))), new Promise((k) => srv.close(k))]) }))); }
