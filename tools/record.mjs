// node tools/record.mjs <ride|wave|aftershock|riptide> [w h mbps] : renders every film frame from the real game, encodes in the page, muxes with the score.
import { open, sink, BASE } from './lib.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path';
const [key, W = 3840, H = 2160, mbps = 110] = process.argv.slice(2); const root = new URL('..', import.meta.url).pathname, dir = path.join(root, 'films/master'), tmp = path.join(root, 'films/.work', key); fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(tmp, { recursive: true });
const { b, p } = await open(`${BASE}?film=${key}&w=${W}&h=${H}`, +W, +H); const s = await sink({ video: `${tmp}/v.h264`, audio: `${tmp}/a.wav` }); const name = await p.evaluate('dir.film.name'), N = await p.evaluate('dir.frames'); let t0 = Date.now(); await p.exposeFunction('progress', (i) => { if (i % 600 === 0) console.log(`${key} ${i}/${N}  ${(i / ((Date.now() - t0) / 1000)).toFixed(1)} fps`); });
const r = await p.evaluate(`capture(dir,{w:${W},h:${H},mbps:${mbps},port:${s.port},onFrame:progress})`); const score = await p.evaluate('dir.film.score'); await p.evaluate(`sendAudio(dir,'${score}',${s.port})`); await s.close(); await b.close();
// loudness: one linear gain for the whole film, with a true-peak ceiling
const m = spawnSync('ffmpeg', ['-nostdin', '-hide_banner', '-nostats', '-i', `${tmp}/a.wav`, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], { encoding: 'utf8' }).stderr; const I = +m.match(/I:\s+(-?[\d.]+) LUFS/g).pop().match(/-?[\d.]+/)[0], TP = +m.match(/Peak:\s+(-?[\d.]+)/)[1], gain = -14 - I; const out = path.join(dir, `${name}-4k60-master.mp4`);
execFileSync('ffmpeg', ['-nostdin', '-y', '-v', 'error', '-i', `${tmp}/a.wav`, '-af', `volume=${gain}dB,alimiter=limit=0.84:level=false:attack=2:release=60`, '-c:a', 'pcm_s24le', path.join(dir, `${name}-score.wav`)]);
execFileSync('ffmpeg', ['-nostdin', '-y', '-v', 'error', '-r', '60', '-i', `${tmp}/v.h264`, '-i', path.join(dir, `${name}-score.wav`), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', '-metadata', `title=STILLBREAK: The Last Second`, out]); fs.rmSync(tmp, { recursive: true });
console.log(`${name}: ${r.frames} frames in ${r.seconds.toFixed(0)} s (${(r.frames / r.seconds).toFixed(1)} fps), ${(fs.statSync(out).size / 1e6).toFixed(0)} MB, loudness ${I} -> -14 LUFS, source peak ${TP} dB`);
process.exit(0); // a socket left open by sleep must not keep the recorder alive
