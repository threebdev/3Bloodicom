// Damages real or made-up files at random and puts each through the whole public API. Nothing may hang, crash
// the process or fail with anything but a DicomError. A "trap" is the engine stopping itself: contained, but counted.
// node js/test/fuzz.mjs [seconds] [seed] [file ...]
import fs from 'node:fs'; import * as D from '../dist/index.js'; import { xray, ct } from './samples.mjs';
await D.load(); const [secs = 20, seed = 1, ...paths] = process.argv.slice(2);
const src = paths.length ? paths.map(p => [p.split('/').pop(), fs.readFileSync(p)]) : [['xray', xray({ width: 200, height: 150 })], ['ct', ct({ count: 1, size: 64 })[0]]];
let s = +seed || 1; const rnd = n => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) % n; };
const T = { runs: 0, opened: 0, shown: 0, edited: 0, cleaned: 0, volumes: 0, refused: 0, traps: 0 }, codes = {}, traps = {}, wrong = {}; let worst = [0];
const tryIt = (what, name, fn) => { try { fn(); if (what in T) T[what]++; } catch (e) {
  if (e instanceof D.DicomError) { T.refused++; codes[e.code] = (codes[e.code] || 0) + 1; if (e.cause) { T.traps++; const k = `${what} ${name}: ${e.cause.message} ${(e.cause.stack.match(/wasm-function\[\d+\]/) || [''])[0]}`; traps[k] = (traps[k] || 0) + 1; } }
  else { const k = `${what} ${name}: ${e.message} ${(e.stack.split('\n')[1] || '').trim().slice(0, 90)}`; wrong[k] = (wrong[k] || 0) + 1; } } };
const end = Date.now() + secs * 1000;
while (Date.now() < end) {
  const [name, b0] = src[rnd(src.length)], b = new Uint8Array(b0), n = b.length, kind = rnd(5); let len = n;
  if (kind === 0) for (let k = 1 + rnd(8); k--;) b[rnd(n)] = rnd(256);
  else if (kind === 1) len = 1 + rnd(n);
  else if (kind === 2) { const at = rnd(n), m = Math.min(1 + rnd(32), n - at); for (let k = 0; k < m; k++) b[at + k] = rnd(3) ? rnd(256) : 255; }
  else for (let k = 1 + rnd(4); k--;) b[132 + rnd(Math.max(1, Math.min(n - 132, kind === 3 ? 1600 : 6000)))] = [0, 255, 1, 127, 128, rnd(256)][rnd(6)];
  T.runs++; const t0 = performance.now(); let f; tryIt('opened', name, () => { f = D.openSync(b.subarray(0, len)); });
  if (f) {
    tryIt('tags', name, () => { f.tags(); f.toObject(); }); tryIt('edited', name, () => D.openSync(f.edit({ PatientName: 'A^B', StudyDescription: null, SeriesDescription: 'x'.repeat(rnd(60)) })));
    tryIt('cleaned', name, () => D.openSync(f.deidentify({ key: 'sixteen letters or more', shiftDays: rnd(99) }).bytes));
    if (f.hasPicture && f.width * f.height * f.channels <= 5e6) {
      const k = rnd(Math.min(f.frames, 50)); tryIt('scale', name, () => { f.scale(k); f.plane(k); f.regions(); f.windows(k); f.measure([0, 0], [9, 9], k); f.realValues([0, 5000], k); });
      tryIt('shown', name, () => { const p = new D.Painter(f, k); p.draw({ matrix: [f.width / 64, 0.1, -5, 0.1, f.height / 64, -5], width: 64, height: 64, overlays: true, invert: !!rnd(2) }); p.value(3, 3); });
      if (rnd(4) === 0) tryIt('export', name, () => { [() => f.toPNG(k, { overlays: true, turn: 90 * rnd(4) }), () => f.toPNG(k, { bits: 16 }), () => f.toJPEG(k), () => f.render(k, { flip: true })][rnd(4)](); });
      if (rnd(6) === 0 && f.channels === 1 && f.width * f.height < 3e5) tryIt('volumes', name, () => { const g = [0, 1, 2, 3].map(i => D.openSync(i === 2 ? b.subarray(0, len) : new Uint8Array(b0))); const st = D.stacks(g).find(x => x.slices.length > 2); if (st) { const v = new D.Volume({ ...st, slices: st.slices.slice(0, 6) }).fill(); v.cut({ mm: 3, width: 40, height: 40, window: { center: 0, width: 100 }, ...v.view('coronal'), slab: 5 }); v.value(v.center); } });
    }
  }
  const ms = performance.now() - t0; if (ms > worst[0]) { worst = [Math.round(ms), name]; if (ms > 2000) fs.writeFileSync(process.env.SLOW || '/tmp/slow.dcm', b.subarray(0, len)); }
}
console.log(JSON.stringify({ ...T, codes, traps, wrong, slowest: worst, rssMB: process.memoryUsage().rss >> 20 }, null, 1)); process.exitCode = T.traps || Object.keys(wrong).length ? 1 : 0;
