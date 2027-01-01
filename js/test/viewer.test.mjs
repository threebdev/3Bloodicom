// Drives <dicom-viewer> in a real browser with made-up files.
// Needs puppeteer-core and a Chromium: CHROME=/path/to/chrome node --test js/test/viewer.test.mjs
import test, { after, before } from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import fs from 'node:fs';
import puppeteer from 'puppeteer-core'; import * as D from '../dist/index.js'; import { xray, ct, dicom, zip } from './samples.mjs';
const dist = new URL('../dist/', import.meta.url), files = { 'x.dcm': xray({ width: 400, height: 500 }), 'bad.dcm': xray({ width: 400, height: 500 }).subarray(0, 9000), 'junk.txt': new Uint8Array(50) }; // For what could mislead: a film without side marks, two films of one study, numbers that are no Hounsfield units, a broken slice, missing slices.
const film = (n, scale, extra = []) => dicom([[0x00080060, 'CS', 'DX'], [0x00100010, 'PN', 'Secret^Person'], [0x00100020, 'LO', 'S-77'], [0x0020000E, 'UI', '2.25.70'], [0x00200013, 'IS', String(n)], [0x00181164, 'DS', [scale, scale]], [0x00280002, 'US', 1], [0x00280004, 'CS', 'MONOCHROME2'], [0x00280010, 'US', 300], [0x00280011, 'US', 200], [0x00280100, 'US', 8], [0x00280101, 'US', 8], [0x00280102, 'US', 7], [0x00280103, 'US', 0], ...extra, [0x7FE00010, 'OB', Uint8Array.from({ length: 60000 }, (_, i) => i % 200)]], { sop: '2.25.70' + n });
files['Secret_Person.dcm'] = film(1, '0.1'); files['film2.dcm'] = film(2, '0.2'); const row = ct({ count: 12, uid: '81' });
row.forEach((b, i) => { files[`hu${i}.dcm`] = b; files[`gap${i}.dcm`] = b; files[`bad${i}.dcm`] = i === 6 ? b.subarray(0, b.length - 20000) : b; });
const plain = ct({ count: 1, uid: '82' })[0]; files['us.dcm'] = ct({ count: 1, uid: '83', extra: [[0x00281054, 'LO', 'US']] })[0]; files['nohu.dcm'] = (() => { const b = Buffer.from(plain), i = b.indexOf(Buffer.from([0x28, 0, 0x52, 0x10])), n = b.readUInt16LE(i + 6); b.writeUInt16LE(0x1055, i + 2); b.write('LO', i + 4, 'latin1'); return new Uint8Array(b); })();
files['rgb.dcm'] = dicom([[0x00080060, 'CS', 'OT'], [0x00280002, 'US', 3], [0x00280004, 'CS', 'RGB'], [0x00280006, 'US', 0], [0x00280010, 'US', 100], [0x00280011, 'US', 100], [0x00280100, 'US', 8], [0x00280101, 'US', 8], [0x00280102, 'US', 7], [0x00280103, 'US', 0], [0x7FE00010, 'OW', Uint8Array.from({ length: 30000 }, (_, i) => (i / 3 | 0) % 100 < 50 ? [200, 30, 10][i % 3] : [20, 60, 240][i % 3])]]);
ct({ count: 40 }).forEach((b, i) => { files[`ct${(i * 17) % 40}.dcm`] = b; });
// One study as it comes from a scanner, all in one heap: plain, contrast, thin tilted slices, a coronal series, and one with another position reference.
const study = {}, DYE = [[0x00180010, 'LO', 'Made-up iohexol']]; [ct({ uid: '31', number: 1, name: 'Plain' }), ct({ uid: '32', number: 2, name: 'With dye', extra: DYE }), ct({ uid: '33', number: 3, name: 'Thin tilted', count: 70, gap: 1.5, tilt: 12, size: 160, extra: [[0x00180060, 'DS', '80']] }), ct({ uid: '34', number: 4, name: 'Front', view: 'coronal', count: 50 }), ct({ uid: '35', number: 5, name: 'Elsewhere', space: '99', count: 30 })].forEach((l, k) => l.forEach((b, i) => { study[`s${(i * 13) % 71}_${k}_${i}.dcm`] = b; })); Object.assign(files, study);
// For what reviews have found: two patients whose series carry the same number, slices of one value each, films with a brightness each.
await D.load(); const as = (list, who, n) => list.map((b, i) => { files[`${n}${i}.dcm`] = D.openSync(b).edit({ PatientName: who, PatientID: n }); return `${n}${i}.dcm`; });
const anna = as(ct({ count: 120, size: 320, uid: '91', extra: [[0x00081030, 'LO', 'Belly']] }), 'Anna', 'anna'), bipin = as(ct({ count: 12, size: 64, uid: '91', gap: 5 }), 'Bipin', 'bipin'), steps = as(ct({ count: 12, size: 64, uid: '92' }), 'Steps', 'steps');
// Slice n of these holds the value n * 100 everywhere.
steps.forEach((n, i) => { const b = files[n], a = new Int16Array(64 * 64).fill(i * 100 + 1024); b.set(new Uint8Array(a.buffer), b.length - 8192); });
const bright = [500, 30000].map((c, i) => { const b = files[`bright${i}.dcm`] = dicom([[0x00080060, 'CS', 'DX'], [0x00100010, 'PN', 'Two^Films'], [0x0020000E, 'UI', '2.25.95'], [0x00200013, 'IS', String(i + 1)], [0x00280002, 'US', 1], [0x00280004, 'CS', 'MONOCHROME2'], [0x00280010, 'US', 50], [0x00280011, 'US', 50], [0x00280100, 'US', 16], [0x00280101, 'US', 16], [0x00280102, 'US', 15], [0x00280103, 'US', 0], [0x00281050, 'DS', String(c)], [0x00281051, 'DS', String(c * 2)], [0x7FE00010, 'OW', new Uint8Array(new Uint16Array(2500).fill(c).buffer)]], { sop: '2.25.95' + i }); return `bright${i}.dcm`; });
const middle = "const d = pixels(k).data, w = pixels(k).width, h = pixels(k).height; return d[4 * ((h >> 1) * w + (w >> 1))];";

const page = `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>t</title><style>html,body{margin:0;height:100%}</style>`, pages = { '/m': page + '<script type=module src=/viewer.js></script><dicom-viewer></dicom-viewer>', '/s': page + '<script src=/viewer.script.js></script><dicom-viewer hide-patient bare src="x.dcm"></dicom-viewer>', '/lib': page + '<script src=/index.script.js></script>' };
let srv, br, base;
before(async () => {
  srv = http.createServer((q, a) => { const u = decodeURIComponent(q.url), n = u.slice(1).split('?')[0]; if (u.includes('noworker')) a.setHeader('content-security-policy', "script-src 'self' blob: 'wasm-unsafe-eval'; worker-src 'none'"); if (pages[u.split('?')[0]]) { a.setHeader('content-type', 'text/html'); return a.end(pages[u.split('?')[0]]); } if (files[n]) return a.end(files[n]); try { const b = fs.readFileSync(new URL(n, dist)); a.setHeader('content-type', 'text/javascript'); a.end(b); } catch { a.statusCode = 404; a.end(); } });
  await new Promise(r => srv.listen(0, r)); base = `http://localhost:${srv.address().port}`;
  br = await puppeteer.launch({ executablePath: process.env.CHROME, headless: process.env.HEADLESS || 'shell', args: ['--no-sandbox', '--no-proxy-server'] });
});
after(async () => { await br?.close(); srv?.close(); });
async function show(url, w = 900, h = 700, o = {}) { const p = await br.newPage(); p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); await p.setViewport({ width: w, height: h, ...o }); await p.goto(base + url); await p.evaluate(() => { self.V = document.querySelector('dicom-viewer'); self.still = async () => { do { await V.idle(); await new Promise(r => setTimeout(r, 40)); } while (V.jobs); }; self.K = () => V.panes.indexOf(V.active); self.words = (k = K()) => V.panes[k].hud.map(e => e.textContent); self.pixels = (k = K()) => { const c = V.panes[k].cv; return c.getContext('2d').getImageData(0, 0, c.width, c.height); }; }); return p; }
const cts = Array.from({ length: 40 }, (_, i) => `ct${i}.dcm`);

for (const [name, url] of [['with a worker', '/m'], ['where workers are forbidden', '/m?noworker']]) test(`screen, library and saved picture agree, ${name}`, async () => {
  const p = await show(url); await p.evaluate(async () => { await V.open('x.dcm'); V.do('one'); await still(); });
  assert.equal(await p.evaluate(() => !!V.desk.w), url === '/m');
  const s = await p.evaluate(() => { const { data: d, width: w, height: h } = pixels(), g = new Uint8Array(w * h); for (let i = 0; i < g.length; i++) g[i] = d[4 * i]; return { w, h, m: V.ask('matrix', K()), g: Array.from(g) }; });
  const f = await D.open(files['x.dcm']), r = f.render(0), v = new D.Painter(f).draw({ matrix: s.m, width: s.w, height: s.h, window: f.windows()[0] }); let off = 0; for (let i = 0; i < s.g.length; i++) if (s.g[i] !== v[4 * i]) off++; assert.equal(off, 0);
  const png = Buffer.from(await p.evaluate(async () => Array.from(new Uint8Array(await (await V.toImage()).arrayBuffer())))); assert.deepEqual(png, Buffer.from(f.toPNG(0, { window: f.windows()[0] }))); assert.equal(r.width, 400); assert.deepEqual(p.errors, []); await p.close();
});
test('a colour picture is shown in its colours', async () => {
  const p = await show('/m'), r = await p.evaluate(async () => { await V.open('rgb.dcm'); await still(); const { data: d, width: w, height: h } = pixels(), at = (x, y) => { const [u, v] = V.ask('screen', K(), x, y), i = ((v | 0) * w + (u | 0)) * 4; return [...d.slice(i, i + 3)]; }; return [at(25, 50), at(75, 50)]; });
  assert.deepEqual(r, [[200, 30, 10], [20, 60, 240]]); assert.deepEqual(p.errors, []); await p.close();
});
test('side letters follow turning and mirroring', async () => {
  const p = await show('/m'); const at = () => p.evaluate(() => [4, 3].map(i => words()[i])); await p.evaluate(async () => { await V.open('x.dcm'); await still(); });
  // The file says: right of the picture is the patient's left (L), bottom is the feet (F), so top is the head (H).
  assert.deepEqual(await at(), ['L', 'H']); const want = { turn: ['H', 'R'], flip: ['R', 'H'] };
  for (const k of ['turn', 'flip']) { await p.evaluate(async k => { await V.set({ turn: 0, flip: false }); V.do(k); await still(); }, k); assert.deepEqual(await at(), want[k], k); }
  await p.evaluate(async () => { await V.set({ turn: 0, flip: false }); V.do('turn'); V.do('flip'); await still(); }); assert.deepEqual(await at(), ['F', 'R'], 'turn, then mirror as seen'); await p.close();
});
test('a length on the 50 mm bar reads 50 mm, and says it is at the detector', async () => {
  const p = await show('/m'); await p.evaluate(async () => { await V.open('x.dcm'); V.do('length'); await still(); });
  const [a, b] = await p.evaluate(() => { const r = V.active.el.getBoundingClientRect(), q = (x, y) => { const [u, v] = V.ask('screen', K(), x, y); return [r.x + u / V.active.dpr, r.y + v / V.active.dpr]; }; return [q(60, 450), q(60 + 50 / .15, 450)]; });
  await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b, { steps: 4 }); await p.mouse.up(); const t = await p.evaluate(() => V.state.measurements[0].text); assert.match(t, /^(49\.[89]|50\.[012]) mm at detector$/); await p.close();
});
test('a CT series: order, wheel, cross-sections', async () => {
  const p = await show('/m'); const r = await p.evaluate(async l => { const r = await V.open(l, { layout: 1 }); await still(); return [r.stacks.length, r.stacks[0].count, V.state.index]; }, cts); assert.deepEqual(r, [1, 40, 20]);
  const box = await p.evaluate(() => { const r = V.active.el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); await p.mouse.move(...box); await p.mouse.wheel({ deltaY: 100 }); await p.evaluate(() => still()); assert.ok(await p.evaluate(() => V.state.index) > 20);
  await p.evaluate(async () => { V.do('solid'); await still(); await V.set({ window: { center: 900, width: 2 }, point: [30, -10, 5] }); await still(); });
  // The bone ball is on the patient's left and near the front: on the axial cut it must be right of the middle and above it.
  const c = await p.evaluate(() => V.panes.map((q, k) => { const { width: w, height: h, data: d } = pixels(k), [cx, cy] = V.ask('screen', k, ...V.ask('from_body', k, 30, -10, 5)), [zoom] = V.ask('zoom', k); let n = 0, X = 0, Y = 0; const R = 12 * zoom; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[4 * (y * w + x)] > 128 && Math.hypot(x - cx, y - cy) < R) { n++; X += x; Y += y; } const t = words(k); return { title: t[0], dx: (X / n - cx) / zoom, dy: (Y / n - cy) / zoom, right: X / n > w / 2, up: Y / n < h / 2, er: t[4], et: t[3] }; }));
  for (const q of c) assert.ok(Math.abs(q.dx) < 1 && Math.abs(q.dy) < 1, JSON.stringify(q)); assert.ok(c[0].right && c[0].up); assert.deepEqual(c.map(q => q.er + q.et), ['LA', 'LH', 'PH']); assert.deepEqual(p.errors, []); await p.close();
});
test('damaged and foreign files are named, not shown', async () => {
  const p = await show('/m'); const r = await p.evaluate(async () => { const r = await V.open(['x.dcm', 'junk.txt']); return r.problems; }); assert.equal(r[0][0], 'junk.txt');
  const e = await p.evaluate(async () => { try { await V.open('junk.txt'); } catch (e) { return e.message; } }); assert.match(e, /not a DICOM file/); const cut = await p.evaluate(async () => { await V.open('bad.dcm').catch(() => { }); await still(); return V.say.hidden ? '' : V.say.textContent; }); assert.match(cut, /cut short/); await p.close();
});
test('plain script tag, phone size, no patient name', async () => {
  const p = await show('/s', 390, 700, { deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await p.waitForFunction(() => V.state, { timeout: 5000 }); const r = await p.evaluate(async () => { await still(); return [V.shadowRoot.textContent.includes('Phantom'), V.shadowRoot.querySelector('footer').offsetHeight, pixels().width, pixels().height]; }); assert.deepEqual(r, [false, 0, 780, 1400]); await p.close();
  const q = await br.newPage(); await q.goto(base + '/lib'); assert.deepEqual(await q.evaluate(async () => { const f = await DICOM.open(await (await fetch('x.dcm')).arrayBuffer()); return [f.width, f.text('PatientName')]; }), [400, 'Phantom^Test']); await q.close();
});
test('a lone series opens in three planes, and the way back', async () => {
  const p = await show('/m', 390, 700, { deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const seen = () => p.evaluate(async () => { await still(); return [V.state?.layout, V.views.hidden, V.views.querySelector('[aria-pressed=true]')?.dataset.l, V.strip.hidden]; });
  await p.evaluate(async () => { await V.open('x.dcm'); }); assert.deepEqual((await seen()).slice(0, 2), [1, true]);
  await p.evaluate(async l => { await V.open(l); }, cts); assert.deepEqual(await seen(), ['planes', false, 'planes', true]);
  await p.evaluate(() => V.views.querySelector('[data-l="1"]').click()); await new Promise(r => setTimeout(r, 300)); assert.deepEqual(await seen(), [1, false, '1', true]); assert.equal(await p.evaluate(() => V.state.index), 20);
  await p.evaluate(() => V.set({ layout: 'planes' })); assert.equal((await seen())[0], 'planes'); await p.evaluate(() => V.open('x.dcm')); assert.deepEqual((await seen()).slice(0, 2), [1, true]); assert.deepEqual(p.errors, []); await p.close();
});
test('a whole study in one heap: names, side by side, linked by place in the body', async () => {
  const p = await show('/m', 1200, 800), BALL = [30, -10, 5]; const r = await p.evaluate(async l => { const r = await V.open(l); self.stacks = r.stacks; await still(); return { s: r.stacks.map(s => [s.label, s.plane, s.count, s.contrast]), bad: r.problems.length, st: V.state.panes.map(q => r.stacks[q.stack].label), strip: V.strip.children.length }; }, [...Object.keys(study), 'junk.txt']);
  assert.deepEqual(r.s, [['Plain', 'Axial', 40, false], ['With dye', 'Axial', 40, true], ['Thin tilted', 'Axial', 70, false], ['Front', 'Coronal', 50, false], ['Elsewhere', 'Axial', 30, false]]); assert.equal(r.bad, 1); assert.equal(r.strip, 5); assert.deepEqual(r.st, ['Plain', 'Thin tilted', 'Front', 'With dye']);
  // Six places: press the ball in one pane; every linked pane must go to a slice through it, and show it under the crossing point.
  await p.evaluate(async () => { await V.set({ layout: 6 }); await still(); V.do('cross'); V.act('focus', [V.state.panes.findIndex(q => stacks[q.stack]?.label === 'Plain')]); });
  const spot = await p.evaluate(async B => { await V.set({ point: B }); await still(); const a = V.active, [x, y] = V.ask('screen', K(), ...V.ask('from_body', K(), ...B)), r = a.el.getBoundingClientRect(); return [r.x + x / a.dpr, r.y + y / a.dpr]; }, BALL); await p.mouse.click(...spot); await p.evaluate(() => still());
  const look = () => p.evaluate(B => V.state.panes.map((q, k) => [q, k]).filter(([q]) => stacks[q.stack]).map(([q, k]) => { const at = V.ask('from_body', k, ...B), { width: W, height: H } = pixels(k), [x, y] = V.ask('screen', k, ...at), d = V.panes[k].cv.getContext('2d').getImageData(Math.round(x) - 2, Math.round(y) - 2, 5, 5).data, [zoom, unit] = V.ask('zoom', k); return { name: stacks[q.stack].label, bright: Math.min(...d.filter((_, i) => i % 4 === 0)), x: x / W, y: y / H, mm: unit / zoom, title: words(k)[0] }; }), BALL);
  let g = await look(); const by = n => g.find(q => q.name === n), P = by('Plain'); for (const n of ['Plain', 'With dye', 'Thin tilted', 'Front']) assert.equal(by(n).bright, 255, n); assert.match(by('Elsewhere').title, /Not linked/); assert.match(by('With dye').title, /Contrast: Made-up iohexol/);
  // Zoom in one: the ones in the same plane follow in size and place.
  await p.evaluate(async () => { V.act('wheel', [K(), V.active.W * .6, V.active.H * .4, -79, 0, 1]); await still(); }); g = await look(); for (const n of ['With dye', 'Thin tilted']) { const q = by(n), a = by('Plain'); assert.ok(Math.abs(q.mm - a.mm) < 1e-6 && Math.abs(q.x - a.x) < .01 && Math.abs(q.y - a.y) < .03, JSON.stringify([q, a])); }
  // Scrolling follows by millimetres: 6 slices of 3 mm are 12 of 1.5 mm, about.
  const steps = await p.evaluate(async () => { const at = () => Object.fromEntries(V.state.panes.filter(q => stacks[q.stack]).map(q => [stacks[q.stack].label, q.index])), go = n => { for (let i = 0; i < n; i++) V.act('key', [], 'ArrowDown'); }, a = at(); go(6); await still(); const b = at(); V.do('link'); go(3); await still(); const c = at(); return Object.keys(a).map(k => [k, b[k] - a[k], c[k] - b[k]]); });
  const S = Object.fromEntries(steps.map(([k, ...v]) => [k, v])); assert.deepEqual(S.Plain, [6, 3]); assert.deepEqual(S['With dye'], [6, 0]); assert.ok(Math.abs(S['Thin tilted'][0] - 12) <= 1 && S['Thin tilted'][1] === 0); assert.deepEqual(S.Elsewhere, [0, 0]); assert.deepEqual(S.Front, [0, 0]); assert.deepEqual(p.errors, []); await p.close();
});
test('plain and contrast at one press, brightness of its own, and the crossing point stays when the series changes', async () => {
  const p = await show('/m', 1200, 800); const r = await p.evaluate(async l => {
    const { stacks } = await V.open(l), pick = i => V.set({ stack: i }); await still(); V.do('contrast'); await still(); const names = () => V.state.panes.map(q => stacks[q.stack].label), wide = async k => { const was = K(); V.act('focus', [k]); const w = V.state.window.width; V.act('focus', [was]); return w; }, pair = names(); await V.set({ window: { center: 100, width: 50 } }); const other = await wide(1);
    await pick(2); await still(); const swapped = names(); await pick(0); await still(); const again = V.state.window.width; await V.set({ point: [30, -10, 5] }); await V.set({ layout: 'planes' }); await still(); await pick(1); await still(); const kept = V.state.point, cutWidth = V.state.window.width; await V.set({ layout: 2 }); await still(); return { pair, other, swapped, again, kept, cutWidth, back: names(), index: V.state.index };
  }, Object.keys(study));
  assert.deepEqual(r.pair, ['Plain', 'With dye']); assert.equal(r.other, 400); assert.deepEqual(r.swapped, ['Thin tilted', 'With dye']); assert.equal(r.again, 50); assert.deepEqual(r.kept, [30, -10, 5]); assert.equal(r.cutWidth, 400); assert.ok(r.index === 21 || r.index === 22, String(r.index)); assert.deepEqual(p.errors, []); await p.close();
});
test('a mirrored film says so, on the screen and in the name of the saved picture', async () => {
  const p = await show('/m'); await p.evaluate(async () => { self.saved = []; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { saved.push(this.download); }; await V.open('film2.dcm'); }); const title = () => p.evaluate(async () => { await still(); return words()[0]; });
  assert.doesNotMatch(await title(), /MIRRORED/); await p.evaluate(() => V.do('flip')); assert.match(await title(), /MIRRORED/); await p.evaluate(async () => { V.do('save'); await new Promise(r => setTimeout(r, 200)); V.do('flip'); V.do('save'); await new Promise(r => setTimeout(r, 200)); }); assert.deepEqual(await p.evaluate(() => saved), ['film2-mirrored.png', 'film2.png']); await p.close();
});
async function line(p, a, b) { const at = await p.evaluate((a, b) => { const r = V.active.el.getBoundingClientRect(), q = (x, y) => { const [u, v] = V.ask('screen', K(), x, y); return [r.x + u / V.active.dpr, r.y + v / V.active.dpr]; }; return [q(...a), q(...b)]; }, a, b); await p.mouse.move(...at[0]); await p.mouse.down(); await p.mouse.move(...at[1], { steps: 4 }); await p.mouse.up(); await p.evaluate(() => still()); return p.evaluate(() => V.state.measurements.at(-1).text); }
test('a scale set by hand stays on its own film', async () => {
  const p = await show('/m'); await p.evaluate(async () => { await V.open(['Secret_Person.dcm', 'film2.dcm'], { layout: 1 }); V.do('length'); }); assert.match(await line(p, [20, 100], [120, 100]), /^(9\.9|10\.[01]) mm at detector$/);
  await p.evaluate(async () => { V.act('calibrate', [50]); await still(); }); assert.equal(await p.evaluate(() => V.state.measurements[0].text), '50.0 mm (your scale)');
  await p.evaluate(async () => { await V.set({ index: 1 }); await still(); }); assert.match(await line(p, [20, 100], [120, 100]), /^(19\.9|20\.[01]) mm at detector$/); await p.evaluate(() => V.set({ index: 0 })); assert.equal(await p.evaluate(() => V.state.measurements[0].text), '50.0 mm (your scale)'); await p.close();
});
test('hide-patient hides every trace of the patient', async () => {
  const p = await show('/m'); const all = () => p.evaluate(async () => { await still(); const r = V.shadowRoot; return [...r.querySelectorAll('.hud,.h,aside,.strip,.say')].map(e => e.offsetParent ? e.innerText : '').join('|') + [...r.querySelectorAll('[title]')].map(e => e.title).join('|') + V.act('export').name; });
  await p.evaluate(async () => { await V.open(['Secret_Person.dcm', 'x.dcm']); V.do('info'); V.shadowRoot.querySelector('details').open = true; }); await new Promise(r => setTimeout(r, 200)); assert.match(await all(), /Secret.Person/); await p.evaluate(() => V.setAttribute('hide-patient', '')); await new Promise(r => setTimeout(r, 200));
  for (const i of [0, 1]) { await p.evaluate(i => V.set({ stack: i }), i); assert.doesNotMatch(await all(), /Secret|S-77|Phantom/); } await p.evaluate(() => V.removeAttribute('hide-patient')); assert.match(await all(), /Phantom|Secret/); await p.close();
});
test('HU only where the file makes its numbers into HU', async () => {
  const p = await show('/m'); for (const [f, hu] of [['hu0.dcm', true], ['nohu.dcm', false], ['us.dcm', false]]) { await p.evaluate(async f => { await V.open(f); await still(); V.act('move', [0, 1, V.active.W / 2, V.active.H / 2, 1]); await still(); }, f); const t = await p.evaluate(() => words()[2]); assert.match(t, /\d/); assert.equal(/HU/.test(t), hu, f + ' ' + t); } await p.close();
});
test('one damaged slice does not stop the series, and no old picture stays in its place', async () => {
  const p = await show('/m'); await p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); await V.set({ index: 5 }); }, Array.from({ length: 12 }, (_, i) => `bad${i}.dcm`)); const see = () => p.evaluate(async () => { await still(); const d = pixels().data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i]) n++; return [words()[0], words()[2], n > 0, V.say.hidden]; });
  let s = await see(); assert.equal(s[1].split('\n').pop(), '6 / 12'); assert.ok(s[2] && s[3]); await p.evaluate(() => V.act('key', [], 'ArrowDown')); s = await see(); assert.match(s[0], /damaged|cut short|Sizes/); assert.deepEqual(s.slice(1), ['7 / 12', false, true]);
  await p.evaluate(() => V.act('key', [], 'ArrowDown')); s = await see(); assert.equal(s[1].split('\n').pop(), '8 / 12'); assert.ok(s[2]); assert.deepEqual(p.errors, []); await p.close();
});
test('missing slices are named in plain scrolling too', async () => {
  const p = await show('/m'); const t = l => p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); return words()[0]; }, l.map(i => `gap${i}.dcm`)); assert.doesNotMatch(await t([0, 1, 2, 3, 4, 5, 6, 7]), /missing/); assert.match(await t([0, 1, 2, 3, 7, 8, 9]), /Slices are missing/); await p.close();
});
// ---- Faults that reviews have found. Files on the screen must always be the ones that the words name. ----
test('opening another patient while the three planes are built: nothing of the first one stays', async () => {
  const p = await show('/m'); await p.evaluate(m => { self.middle = new Function('k', m); }, middle);
  const r = await p.evaluate(async (a, b) => {
    [a, b] = await Promise.all([a, b].map(l => Promise.all(l.map(async n => new File([await (await fetch(n)).blob()], n)))));
    await V.open(a, { layout: 1 }); await still(); V.set({ layout: 'planes' }); while (V.say.hidden) await new Promise(r => setTimeout(r, 2)); await V.open(b, { layout: 1 }); await still(); const say = [V.say.hidden, words()[0]];
    await V.set({ layout: 'planes' }); await still(); const slider = V.shadowRoot.querySelector('.pane .slide'); return { say, height: +slider.max - +slider.min, size: V.state.info.width };
  }, anna, bipin);
  assert.equal(r.say[0], true, 'no message of the first study stays'); assert.match(r.say[1], /Bipin/); assert.ok(Math.abs(r.height - 60) < 6, `the block is ${r.height} mm high, the second patient 55 to 60, the first 360`); assert.equal(r.size, 64); assert.deepEqual(p.errors, []); await p.close();
});
test('the value under a resting pointer is that of the slice on show', async () => {
  const p = await show('/m'); await p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); await V.set({ index: 2 }); await still(); }, steps); const box = await p.evaluate(() => { const r = V.active.el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await p.mouse.move(...box); const read = () => p.evaluate(async () => { await still(); await still(); return words()[2].split('\n'); }); assert.deepEqual(await read(), ['200 HU', '3 / 12']); await p.mouse.wheel({ deltaY: 100 }); let t = await read(); assert.equal(t[0], `${(parseInt(t[1]) - 1) * 100} HU`); assert.notEqual(t[1], '3 / 12');
  await p.evaluate(() => V.act('key', [], 'ArrowDown')); t = await read(); assert.equal(t[0], `${(parseInt(t[1]) - 1) * 100} HU`); await p.close();
});
test('films of one series keep the brightness that each file names', async () => {
  const p = await show('/m'); await p.evaluate(m => { self.middle = new Function('k', m); }, middle); const r = await p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); const o = []; for (const i of [0, 1, 0]) { await V.set({ index: i }); await still(); o.push(middle(0)); } await V.set({ window: { center: 100, width: 50 } }); await V.set({ index: 1 }); await still(); o.push(V.state.window.center); return o; }, bright);
  for (const g of r.slice(0, 3)) assert.ok(Math.abs(g - 127.5) < 3, r.join()); assert.equal(r[3], 100, 'what the user has set stays'); await p.close();
});
test('another series while in three planes, and the wheel at once: no false damage', async () => {
  const p = await show('/m'); const r = await p.evaluate(async l => {
    await V.open(l, { layout: 'planes' }); await still(); const o = []; for (let n = 0; n < 12; n++) { V.act('pick', [n % 3]); for (let j = 0; j < 4; j++) { V.act('wheel', [0, V.panes[0].W / 2 || 100, V.panes[0].H / 2 || 100, 100, 0, 1]); await new Promise(r => setTimeout(r, 4)); } await still(); if (!V.say.hidden) o.push(V.say.textContent); } return o;
  }, Object.keys(study).filter(n => /_[012]_/.test(n))); assert.deepEqual(r, []); assert.deepEqual(p.errors, []); await p.close();
});
test('the side panel never shows the patient before', async () => {
  const p = await show('/m'); const side = () => p.evaluate(() => { const s = V.shadowRoot.querySelector('aside'); return s.hidden || !s.offsetWidth ? '' : s.textContent; }); await p.evaluate(async a => { await V.open(a, { layout: 1 }); await still(); V.do('info'); await still(); }, anna.slice(0, 5)); assert.match(await side(), /Anna/);
  await p.evaluate(async b => { const q = V.parentNode; V.remove(); q.append(V); await V.open(b, { layout: 1 }); await still(); }, bipin); assert.doesNotMatch(await side(), /Anna/); await p.evaluate(async a => { if (!V.shadowRoot.querySelector('aside').textContent.includes('Bipin')) V.do('info'); await still(); await V.open('junk.txt').catch(() => { }); await still(); }); assert.doesNotMatch(await side(), /Bipin|Anna/); await p.close();
});
test('files that could not be read are named on the screen', async () => {
  const p = await show('/m'); const t = await p.evaluate(async () => { await V.open(['x.dcm', 'junk.txt']); await still(); return V.shadowRoot.querySelector('.flash')?.textContent || ''; }); assert.match(t, /1 of 2 files is not shown/); assert.match(t, /junk\.txt/); await p.evaluate(async () => { await V.open('x.dcm'); await still(); }); assert.equal(await p.evaluate(() => V.shadowRoot.querySelectorAll('.flash').length), 0); await p.close();
});
test('mixed phases and plain scans are called what the files say', async () => {
  const p = await show('/m'); const a = ct({ count: 12, size: 32, uid: '96' }), b = ct({ count: 12, size: 32, uid: '96', sop: '97' }), c = ct({ count: 8, size: 32, uid: '98', number: 2, name: 'Head', extra: [[0x00180010, 'LO', 'NO CONTRAST']] }); [...a.slice(0, 6), ...a.slice(7), ...b, ...c].forEach((x, i) => { files[`mix${(i * 11) % 31}.dcm`] = x; });
  const r = await p.evaluate(async l => { const r = await V.open(l, { layout: 1 }); await still(); const o = []; for (let i = 0; i < r.stacks.length; i++) { await V.set({ stack: i }); await still(); o.push(words()[0]); } return { s: r.stacks.map(s => [s.count, s.unsure, s.contrast]), o, one: V.views.querySelector('[data-l=planes]')?.disabled }; }, Array.from({ length: 31 }, (_, i) => `mix${i}.dcm`));
  assert.deepEqual(r.s, [[12, true, false], [11, true, false], [8, false, false]]); assert.match(r.o[0], /May mix phases/); assert.match(r.o[2], /NO CONTRAST/); assert.doesNotMatch(r.o[2], /given|May mix/); await p.close();
});
// ---- What the second review found ----
const twins = (id1, id2) => [['Anna', id1, 30], ['Bipin', id2, 90]].flatMap(([who, id, v], k) => ct({ count: 8, size: 32, uid: '10' + k, name: 'Head' }).map((b, i) => { const n = `tw${k}-${id}-${i}.dcm`; files[n] = D.openSync(b).edit({ PatientName: who, PatientID: id, StudyInstanceUID: '2.25.77' + k, WindowCenter: String(v) }); return n; }));
test('two patients with one number: each place and each entry says whose it is, also in three planes, and nothing is linked', async () => {
  const p = await show('/m', 1200, 800); for (const l of [twins('1', '1'), twins('', '')]) {
    let r = await p.evaluate(async l => { await V.open(l, { layout: 2 }); await still(); return { w: [words(0)[0], words(1)[0]], s: [...V.strip.children].map(b => b.textContent) }; }, l);
    for (const [i, who] of ['Anna', 'Bipin'].entries()) { assert.match(r.w[i], new RegExp(who)); assert.match(r.s[i], new RegExp(who)); } assert.match(r.w.join(), /Not linked/);
    for (const i of [0, 1]) { r = await p.evaluate(async i => { await V.set({ layout: 'planes' }); V.act('pick', [i]); await still(); return [0, 1, 2].map(k => words(k)[0]); }, i); for (const w of r) assert.match(w, [/Anna/, /Bipin/][i]); }
    r = await p.evaluate(async () => { V.setAttribute('hide-patient', ''); await still(); const o = [0, 1, 2].map(k => words(k)[0]).join() + V.strip.textContent; V.removeAttribute('hide-patient'); return o; }); assert.match(r, /Patient 1/); assert.match(r, /Patient 2/); assert.doesNotMatch(r, /Anna|Bipin/);
  }
  const one = await p.evaluate(async l => { await V.open(l, { layout: 'planes' }); await still(); return [0, 1, 2].map(k => words(k)[0]); }, bipin); assert.match(one[0], /Axial\nBipin\nStudy 1 Jan 2020/); assert.doesNotMatch(one[1], /Bipin/); assert.deepEqual(p.errors, []); await p.close();
});
test('a series that says nothing about contrast is not called plain, and one named venous is no partner', async () => {
  const p = await show('/m', 1200, 800); const set = (name, uid, extra) => ct({ count: 8, size: 32, uid, name, extra }).map((b, i) => { files[`k${uid}-${i}.dcm`] = b; return `k${uid}-${i}.dcm`; }), dye = set('Abdomen arterial', '111', DYE);
  const go = l => p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); const b = V.shadowRoot.querySelector('[data-t=contrast]'); if (b.hidden) return null; b.click(); await still(); return [words(0)[0], words(1)[0]]; }, l);
  assert.equal(await go([...set('Abdomen venous', '112', []), ...dye]), null); const r = await go([...set('Abdomen', '113', []), ...dye]); assert.match(r[0], /Contrast: not stated/); assert.match(r[1], /Contrast: Made-up iohexol/); await p.close();
});
test('the list of the patient before is gone as soon as others are opened, and a file name goes with the name', async () => {
  const p = await show('/m'); const l = Object.keys(study).filter(n => /_[01]_/.test(n)); const r = await p.evaluate(async l => { await V.open(l); await still(); const a = V.strip.children.length, w = V.open('nowhere.dcm').catch(e => e.message); await new Promise(r => setTimeout(r)); const e = await w; await still(); return [a > 1, V.strip.children.length, V.strip.hidden, e, V.say.textContent]; }, l);
  assert.deepEqual(r.slice(0, 3), [true, 0, true]); assert.match(r[4], /404/); files['Secret_broken.dcm'] = new Uint8Array(40);
  const t = await p.evaluate(async () => { await V.open(['Secret_Person.dcm', 'Secret_broken.dcm']); await still(); V.setAttribute('hide-patient', ''); await still(); return [...V.shadowRoot.querySelectorAll('.flash')].map(e => e.textContent).join('|'); }); assert.match(t, /1 of 2 files is not shown/); assert.doesNotMatch(t, /Secret/); await p.close();
});
test('the same file twice is one slice, and planes say HU only when every slice does', async () => {
  const p = await show('/m'); const r = await p.evaluate(async l => { const r = await V.open([...l, ...l.slice(3, 6)], { layout: 1 }); await still(); return [r.stacks.map(s => s.count), r.problems.length]; }, steps); assert.deepEqual(r, [[12], 0]);
  const odd = ct({ count: 8, size: 32, uid: '121' }).map((b, i) => { files[`odd${i}.dcm`] = i % 4 ? b : D.openSync(b).edit({ RescaleType: 'US' }); return `odd${i}.dcm`; }), hu = l => p.evaluate(async l => { await V.open(l, { layout: 'planes' }); await still(); V.act('move', [0, 1, V.panes[0].W / 2, V.panes[0].H / 2, 1]); await still(); return words(0)[2]; }, l); assert.doesNotMatch(await hu(odd), /HU/); assert.match(await hu(steps), /HU/); await p.close();
});
// ---- What the third review found ----
const babies = (n, all) => all.map(([PatientName, PatientID, PatientBirthDate, StudyTime], k) => ct({ count: 8, size: 32, uid: '14' + k, name: 'Head' }).map((b, i) => { const f = `${n}${k}-${i}.dcm`; files[f] = D.openSync(b).edit({ PatientName, PatientID, PatientBirthDate, StudyTime, StudyDate: '20261201', StudyInstanceUID: '2.25.88' + k }); return f; }));
test('two newborns called BABY: told apart in every place, entry and plane, never linked, and doubt is said', async () => {
  const p = await show('/m', 1200, 800);
  for (const [name, all, want, mark] of [
    ['dates', [['BABY', '', '20261130', ''], ['BABY', '', '20261128', '']], [/born 30 Nov 2026/, /born 28 Nov 2026/], ''],
    ['times', [['BABY', '', '', '0915'], ['BABY', '', '', '1040']], [/09:15/, /10:40/], 'same patient?'],
    ['nothing', [['BABY', '', '', ''], ['BABY', '', '', '']], [/study 1 of 2/, /study 2 of 2/], 'same patient?'],
    ['twins', [['BABY OF^MEENA', '77', '20261130', '0915'], ['BABY OF^MEENA', '77', '20261130', '0920']], [/09:15/, /09:20/], 'twin?'],
    ['named', [['BABY OF^MEENA', '77', '20261130', ''], ['SHAH^AARAV', '77', '20261130', '']], [/BABY OF MEENA/, /SHAH AARAV/], 'same patient?'],
    // The mother's name, and one in a language that no list of words covers.
    ['mother', [['PATEL^MEENA', '77', '20261130', '0915'], ['PATEL^MEENA', '77', '20261130', '0920']], [/09:15/, /09:20/], 'twin?'],
    ['any', [['LAPSI^MEENA', '77', '20261130', '0915'], ['LAPSI^MEENA', '77', '20261130', '0920']], [/09:15/, /09:20/], 'twin?'],
  ]) {
    const l = babies(name, all).flat(), said = t => /same patient\?/.test(t) ? 'same patient?' : /twin\?/.test(t) ? 'twin?' : '';
    let r = await p.evaluate(async l => { await V.open(l, { layout: 2 }); await still(); V.act('wheel', [0, 100, 100, 100, 0, 1]); await still(); return { w: [words(0)[0], words(1)[0]], s: [...V.strip.querySelectorAll('button')].map(b => b.textContent), ask: V.strip.querySelectorAll('.ask').length }; }, l);
    assert.match(r.w.join(), /Not linked/, name); for (const i of [0, 1]) { assert.match(r.w[i], want[i], name); assert.match(r.s[i], want[i], name); assert.equal(said(r.w[i]), mark, name); assert.equal(said(r.s[i]), mark, name); } assert.equal(r.ask, mark ? 1 : 0, name);
    for (const i of [0, 1]) { r = await p.evaluate(async i => { await V.set({ layout: 'planes' }); V.act('pick', [i]); await still(); return [0, 1, 2].map(k => words(k)[0]); }, i); for (const w of r) { assert.match(w, want[i], name); assert.equal(said(w), mark, name); } }
    r = await p.evaluate(async () => { V.setAttribute('hide-patient', ''); await still(); const o = [0, 1, 2].map(k => words(k)[0]).join() + V.strip.textContent; V.removeAttribute('hide-patient'); return o; }); assert.match(r, /Patient 1/); assert.match(r, /Patient 2/); assert.doesNotMatch(r, /BABY|MEENA|AARAV|born|77/, name);
  }
  assert.deepEqual(p.errors, []); await p.close();
});
test('with one patient the first picture carries the name, also side by side', async () => {
  const p = await show('/m', 1200, 800), r = await p.evaluate(async l => { await V.open(l, { layout: 2 }); await still(); return [words(0)[0], words(1)[0]]; }, Object.keys(study).filter(n => /_[01]_/.test(n))), who = D.openSync(files[Object.keys(study)[0]]).text('PatientName').split('^')[0]; assert.ok(who); assert.ok(r[0].includes(who), r[0]); assert.ok(!r[1].includes(who)); await p.close();
});
test('a scale by hand needs a line on the film on show, and no film lends its scale to the lines of another', async () => {
  const p = await show('/m'), r = await p.evaluate(async () => {
    await V.open(['Secret_Person.dcm', 'film2.dcm'], { layout: 1 }); await still(); V.do('length'); const said = () => V.state.measurements.map(m => m.text), told = () => V.shadowRoot.querySelector('.told').textContent, line = y => { const q = (x, y) => V.ask('screen', 0, x, y); V.act('down', [0, 1, ...q(20, y), 0]); V.act('move', [0, 1, ...q(120, y), 1]); V.act('up', [0, 1, performance.now()]); };
    await V.set({ index: 0 }); await still(); line(50); const a = said(); await V.set({ index: 1 }); await still(); const b = said(); V.act('calibrate', [25]); await still(); const c = said(), t = told(); line(80); V.act('calibrate', [25]); await still(); const d = said(), u = told(); await V.set({ index: 0 }); await still(); return { a, b, c, t, d, u, e: said(), v: told() };
  });
  assert.equal(r.a.length, 1); assert.match(r.a[0], /mm/); assert.deepEqual(r.b, r.a); assert.deepEqual(r.c, r.a); assert.match(r.t, /First measure/); assert.deepEqual(r.d, [r.a[0], '25.0 mm (your scale)']); assert.match(r.u, /your scale/); assert.deepEqual(r.e, r.d); assert.match(r.v, /^Measure something/); assert.deepEqual(p.errors, []); await p.close();
});
test('an entry that says yes to contrast and no to something else is not offered as the plain partner', async () => {
  const p = await show('/m', 1200, 800), set = (name, uid, agent) => ct({ count: 8, size: 32, uid, name, extra: [[0x00180010, 'LO', agent]] }).map((b, i) => { files[`m${uid}-${i}.dcm`] = b; return `m${uid}-${i}.dcm`; }), dye = set('Abdomen arterial', '159', 'Made-up iohexol');
  for (const [k, agent] of ['IV contrast, no oral', 'IV ONLY, NO ORAL', 'YES, NO REACTION', 'NO CONTRAST'].entries()) assert.equal(await p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); return V.shadowRoot.querySelector('[data-t=contrast]').hidden; }, [...set('Abdomen', '15' + k, agent), ...dye]), agent !== 'NO CONTRAST', agent);
  await p.close();
});
// ---- What the fourth review found ----
const shot = (n, o, k = 0) => { files[n] = dicom([[0x00080005, 'CS', 'ISO_IR 100'], [0x00080020, 'DA', o.date || '20261201'], [0x00080030, 'TM', o.time || ''], [0x00080060, 'CS', o.kind || 'DX'], [0x0008103E, 'LO', o.desc ?? 'Chest'], [0x00100010, 'PN', o.name || 'Shah^Anil'], [0x00100020, 'LO', o.id || 'A17'], [0x00100030, 'DA', o.born || '19710203'], [0x00180015, 'CS', o.part || ''], ...(o.at ? [[0x00080032, 'TM', o.at], ...(o.on === null ? [] : [[0x00080022, 'DA', o.on || o.date || '20261201']])] : []), ...(o.more || []), ...(o.side ? [[0x00200062, 'CS', o.side]] : []), ...(o.age ? [[0x00101010, 'AS', o.age]] : []), ...(o.code ? [[0x00540220, 'SQ', [[[0x00080104, 'LO', o.code]]]]] : []), [0x00185101, 'CS', o.view || ''], [0x0020000D, 'UI', '2.25.6' + (o.study || 1)], [0x0020000E, 'UI', '2.25.61' + (o.study || 1) + (o.series || 1)], [0x00200013, 'IS', String(k + 1)], [0x00280002, 'US', 1], [0x00280004, 'CS', 'MONOCHROME2'], [0x00280010, 'US', 300], [0x00280011, 'US', 200], [0x00280100, 'US', 8], [0x00280101, 'US', 8], [0x00280102, 'US', 7], [0x00280103, 'US', 0], [0x00281050, 'DS', o.win ? o.win.map(w => String(w[0])) : ['128']], [0x00281051, 'DS', o.win ? o.win.map(w => String(w[1])) : ['256']], [0x7FE00010, 'OB', new Uint8Array(60000).fill(o.v ?? 100)]].sort((a, b) => a[0] - b[0]), { sop: `2.25.62${o.study || 1}${o.series || 1}${k}` }); return n; };
test('the words over a film are those of its own file, not of the first one of its series', async () => {
  const p = await show('/m', 1100, 700), l = [shot('s0.dcm', { view: 'PA', part: 'CHEST' }), shot('s1.dcm', { view: 'LL', part: 'CHEST' }, 1), shot('t0.dcm', { series: 2, desc: 'Abdomen', view: 'AP' }), shot('u0.dcm', { series: 3, desc: '', part: 'HAND', view: 'PA' }), shot('u1.dcm', { series: 3, desc: '', part: 'FOOT', view: 'AP' }, 1)];
  const r = await p.evaluate(async l => { await V.open(l, { layout: 2 }); await still(); const o = []; for (const [stack, index] of [[0, 0], [0, 1], [1, 0], [2, 0], [2, 1]]) { await V.set({ stack }); await V.set({ index }); await still(); const two = words()[0]; await V.set({ layout: 1 }); await still(); o.push([two, words()[0], V.state.info.study.view]); await V.set({ layout: 2 }); await still(); } return { o, list: [...V.strip.querySelectorAll('b')].map(b => b.textContent), labels: (await V.open(l)).stacks.map(s => s.label) }; }, l);
  for (const [i, [name, view]] of [['Chest PA', 'PA'], ['Chest LL', 'LL'], ['Abdomen AP', 'AP'], ['HAND PA', 'PA'], ['FOOT AP', 'AP']].entries()) { assert.match(r.o[i][0], new RegExp(`^${name}(\n|$)`)); assert.match(r.o[i][1], new RegExp(`${name}$`)); assert.equal(r.o[i][2], view); }
  assert.deepEqual(r.list, ['Chest', 'Abdomen AP', 'Picture']); assert.deepEqual(r.labels, r.list); assert.deepEqual(p.errors, []); await p.close();
});
test('one baby with a film a day: the question once at the list, two words on each picture, which stay small on a phone', async () => {
  const p = await show('/m', 360, 700), l = [1, 2, 3, 4].map(d => shot(`day${d}.dcm`, { name: 'B/O^MEENABEN', id: '26/4511', born: '20261130', date: '2026120' + d, time: '0900', study: d }));
  const r = await p.evaluate(async l => { await V.open(l, { layout: 4 }); await still(); const box = e => { const a = e.getBoundingClientRect(); return a.width * a.height; }; return { w: V.panes.map((_, k) => words(k)[0]), cover: V.panes.map(q => box(q.hud[0]) / box(q.el)), ask: [...V.strip.querySelectorAll('.ask')].map(e => e.textContent) }; }, l);
  r.w.forEach((w, i) => assert.equal(w, `Chest, Study ${i + 1} Dec 2026\nB/O MEENABEN, twin?`)); assert.equal(r.ask.length, 1); assert.match(r.ask[0], /One baby or twins\?/); assert.ok(Math.max(...r.cover) < .3, r.cover.join()); await p.close(); // 0.46 when every picture held the whole question; now 0.14 to 0.22, by the width of the system's font
});
test('one study side by side: the first picture says from when it is', async () => {
  const p = await show('/m', 1100, 700), r = await p.evaluate(async l => { await V.open(l, { layout: 2 }); await still(); return [words(0)[0], words(1)[0]]; }, [shot('w0.dcm', {}), shot('w1.dcm', { series: 2, desc: 'Belly' })]); assert.deepEqual(r, ['Chest\nShah Anil, Study 1 Dec 2026', 'Belly']); await p.close();
});
test('a brightness menu acts only on the picture it was opened for', async () => {
  const p = await show('/m', 1100, 700), l = [shot('x0.dcm', { win: [[128, 256]] }), shot('x1.dcm', { win: [[10, 20], [30, 60], [50, 90]] }, 1), shot('y0.dcm', { series: 2, desc: 'Belly', win: [[100, 200], [50, 100], [30, 60]] })];
  const r = await p.evaluate(async l => { await V.open(l, { layout: 2 }); await still(); const o = []; for (const how of ['wheel', 'key']) { V.act('focus', [0]); V.do('presets'); const was = V.menu.hidden; if (how === 'wheel') V.act('wheel', [1, 50, 50, 120, 0, 0]); else V.act('key', [], 'ArrowDown'); await still(); o.push([was, V.menu.hidden]); } return o; }, l); assert.deepEqual(r, [[false, true], [false, true]]); await p.close();
});
test('a magnifier that is held still shows the new film when that changes', async () => {
  const p = await show('/m', 900, 700), l = [shot('z0.dcm', { v: 70 }), shot('z1.dcm', { v: 200 }, 1)];
  const r = await p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); V.do('loupe'); const [x, y] = V.ask('screen', 0, 100, 150), see = async () => { await still(); return V.panes[0].lens.firstChild.getContext('2d').getImageData(90, 90, 1, 1).data[0]; }; V.act('down', [0, 1, x, y, 0]); const a = await see(); V.act('key', [], 'ArrowDown'); return [a, await see()]; }, l); assert.ok(r[0] < 90 && r[1] > 180, r.join()); await p.close();
});
test('"Clear" takes away what is seen, and no line on another film', async () => {
  const p = await show('/m', 900, 700), r = await p.evaluate(async l => {
    await V.open(l, { layout: 1 }); await still(); V.do('length'); const line = y => { const q = (x, y) => V.ask('screen', 0, x, y); V.act('down', [0, 1, ...q(20, y), 0]); V.act('move', [0, 1, ...q(120, y), 1]); V.act('up', [0, 1, performance.now()]); }; line(50); await V.set({ index: 1 }); await still(); line(80); const a = V.state.measurements.map(m => m.slice); V.do('wipe'); await still(); return [a, V.state.measurements.map(m => m.slice)];
  }, ['Secret_Person.dcm', 'film2.dcm']); assert.deepEqual(r, [[0, 1], [0]]); await p.close();
});
// ---- What random presses have found ----
test('"Fit" in one place leaves no other place drawn otherwise than its lengths are counted', async () => {
  const p = await show('/m', 1100, 700), l = [shot('fa.dcm', { v: 90 }), shot('fb.dcm', { series: 2, desc: 'Belly', v: 90 })];
  const r = await p.evaluate(async l => {
    await V.open(l, { layout: 2 }); await still(); V.act('focus', [1]); V.do('one'); await still(); V.act('focus', [0]); V.do('fit'); await still();
    const [x, y] = V.ask('screen', 1, 2, 2), [u, v] = V.ask('screen', 1, 198, 298), at = (a, b) => V.panes[1].cv.getContext('2d').getImageData(Math.round(a), Math.round(b), 1, 1).data[0]; return [at(x, y), at(u, v), at(x, v), at(x - 8, y - 8), at(u + 8, v + 8)];
  }, l); assert.ok(r[0] > 80 && r[1] > 80 && r[2] > 80 && !r[3] && !r[4], r.join()); await p.close();
});
test('taken off the page in the middle of work and put back, the viewer opens files again', async () => {
  const p = await show('/m'), r = await p.evaluate(async l => { const h = V.parentNode, first = V.open(l).then(() => 'opened', e => e.message); while (!V.desk?.wait.size) await new Promise(r => setTimeout(r)); V.remove(); await new Promise(r => setTimeout(r)); h.append(V); return Promise.race([(async () => [await first, (await V.open('x.dcm')).stacks.length])(), new Promise(r => setTimeout(r, 8000, 'hangs'))]); }, cts);
  assert.ok(Array.isArray(r), String(r)); assert.equal(r[1], 1); assert.deepEqual(p.errors, []); await p.close();
});
test('a picture asked for while other files are opened ends in an error that the page can read', async () => {
  const p = await show('/m'), r = await p.evaluate(async () => { await V.open('x.dcm'); await still(); const a = V.toImage().then(() => 'image', e => [e instanceof Error, e.message]), b = V.toBytes().then(() => 'bytes', e => [e instanceof Error, e.message]); const c = V.open('film2.dcm'); const o = [await a, await b]; await c; V.act('opening', [1]); const none = await V.toBytes().then(() => '', e => e.message); return [o, none]; });
  for (const x of r[0]) if (Array.isArray(x)) assert.deepEqual(x, [true, 'Other files have been opened meanwhile.']); assert.match(r[1], /Show a picture first/); assert.deepEqual(p.errors, []); await p.close();
});
test('a dropped folder that cannot be read whole opens nothing and says so', async () => {
  const p = await show('/m'), r = await p.evaluate(async () => {
    let early = 0; V.addEventListener('dicom-ready', () => early++); const drop = kids => { const e = new Event('drop', { cancelable: true, bubbles: true }); let given = false; e.dataTransfer = { types: ['Files'], files: [], items: [{ webkitGetAsEntry: () => ({ isFile: false, createReader: () => ({ readEntries: ok => { ok(given ? [] : kids); given = true; } }) }) }] }; V.dispatchEvent(e); };
    const good = { isFile: true, file: async ok => ok(new File([await (await fetch('x.dcm')).arrayBuffer()], 'x.dcm')) }, bad = { isFile: true, file: (_, no) => no(new Error('not allowed')) };
    drop([good, bad]); await new Promise(r => setTimeout(r, 300)); let n = 0; const a = [V.shadowRoot.querySelector('.msg').textContent, early]; V.addEventListener('dicom-ready', e => { n = e.detail.stacks.length; });
    drop([good]); await new Promise(r => setTimeout(r, 800)); return [...a, n]; });
  assert.match(r[0], /could not be read \(not allowed\)/); assert.equal(r[1], 0); assert.equal(r[2], 1); assert.deepEqual(p.errors, []); await p.close();
});
// ---- Round 5 ----
test('babies with a birth date that cannot be theirs are not taken for one patient', async () => {
  const p = await show('/m', 1000, 700), sets = { mother: { name: 'B/O^MEENA', id: '123', born: '19980412' }, filled: { name: 'BABY', id: '1', born: '19000101' }, zero: { name: 'NEWBORN', id: '0', born: '19700101' }, nameless: { name: 'PATEL^MEENA', id: '12', born: '19000101' }, age: { name: 'PATEL^MEENA', id: '12', born: '19980412', age: '002D' } };
  for (const [n, o] of Object.entries(sets)) {
    const l = [1, 2].map(k => shot(`${n}${k}.dcm`, { ...o, study: 50 + k, time: `101${k}00` })), r = await p.evaluate(async l => { await V.open(l, { layout: 2 }); await still(); return [words(0)[0], words(1)[0], V.shadowRoot.querySelector('.strip').innerText]; }, l);
    for (const t of r) assert.match(t, /same patient\?/, n); assert.ok(r[0].includes(o.name.replace('^', ' ')) && r[1].includes(o.name.replace('^', ' ')), n); assert.match(r[2], /Same patient or another\? The files do not tell\./);
  }
  const l = [1, 2].map(k => shot(`grown${k}.dcm`, { name: 'PATEL^MEENA', id: '12', born: '19980412', age: '028Y', study: 60 + k, date: `2026120${k}` })), r = await p.evaluate(async l => { await V.open(l, { layout: 2 }); await still(); return words(0)[0] + words(1)[0]; }, l); assert.ok(!r.includes('?')); await p.close();
});
test('the side of a film, and its time where the words are the same, stand over it', async () => {
  const p = await show('/m', 1000, 700), see = (l, o) => p.evaluate(async (l, o) => { await V.open(l, o); await still(); return V.panes.map((_, k) => words(k)[0]); }, l, o);
  const hands = [shot('hr.dcm', { desc: 'Hand', view: 'PA', side: 'R', series: 1 }), shot('hl.dcm', { desc: 'Hand', view: 'PA', side: 'L', series: 2 })]; let r = await see(hands, { layout: 2 }); assert.match(r[0], /^Hand PA R\n/); assert.match(r[1], /^Hand PA L/);
  r = await see([shot('ln.dcm', { desc: 'LEFT HAND PA', view: 'PA', side: 'L', series: 1 }), shot('lw.dcm', { desc: 'LEFT HAND PA', view: 'PA', side: 'R', series: 2 })], { layout: 2 }); assert.match(r[0], /^LEFT HAND PA\n/); assert.match(r[1], /^LEFT HAND PA R/);
  r = await see([shot('mr.dcm', { desc: 'Breast', code: 'medio-lateral oblique', side: 'R', series: 1 }), shot('ml.dcm', { desc: 'Breast', code: 'a view of its own', side: 'L', series: 2 })], { layout: 2 }); assert.match(r[0], /^Breast MLO R\n/); assert.match(r[1], /^Breast a view of its own L/);
  // Before and after a tube was moved: in one series, and in two.
  r = await see([shot('t1.dcm', { view: 'AP', at: '091500' }), shot('t2.dcm', { view: 'AP', at: '170000' }, 1)], { layout: 1 }); assert.match(r[0], /Chest AP, 09:15/); assert.match(await p.evaluate(async () => { await V.set({ index: 1 }); await still(); return words()[0]; }), /Chest AP, 17:00/);
  r = await see([shot('u1.dcm', { view: 'AP', at: '091500', series: 1 }), shot('u2.dcm', { view: 'AP', at: '170000', series: 2 })], { layout: 2 }); assert.match(r[0], /^Chest AP, 09:15/); assert.match(r[1], /^Chest AP, 17:00/);
  r = await see([shot('v1.dcm', { view: 'PA', at: '091500', series: 1 }), shot('v2.dcm', { view: 'LL', at: '091600', series: 2 })], { layout: 2 }); assert.ok(!r.join().includes('09:1')); assert.deepEqual(p.errors, []); await p.close();
});
test('a page that scales the viewer does not make lengths wrong', async () => {
  const p = await show('/m', 1000, 700), r = await p.evaluate(async () => {
    V.style.cssText = 'transform:scale(.5);transform-origin:0 0;display:block;height:100vh'; await V.open('Secret_Person.dcm'); await still(); V.style.transform = 'none'; await new Promise(r => setTimeout(r, 200)); V.do('length');
    const P = V.panes[0], c = P.cv.getBoundingClientRect(), to = (u, v) => { const [x, y] = V.ask('screen', 0, u, v); return { clientX: c.x + x / P.cv.width * c.width, clientY: c.y + y / P.cv.height * c.height }; }, a = to(50, 100), b = to(150, 100), go = (t, q) => P.el.dispatchEvent(new PointerEvent(t, { pointerId: 1, pointerType: 'mouse', bubbles: true, composed: true, ...q }));
    go('pointerdown', a); go('pointermove', { clientX: (a.clientX + b.clientX) / 2, clientY: a.clientY }); go('pointermove', b); go('pointerup', b); await still(); return V.state.measurements[0].text;
  }); assert.match(r, /^10\.0 mm/); await p.close();
});
test('after an opening that failed nothing of the study before comes back', async () => {
  const p = await show('/m'), r = await p.evaluate(async () => { await V.open('x.dcm'); await still(); await V.open('nothing').catch(() => { }); const { stacks } = await V.open('film2.dcm', { keep: true }), more = await V.open('Secret_Person.dcm', { keep: true }); return [stacks.length, stacks[0].count ?? 1, more.stacks.reduce((n, s) => n + (s.count ?? 1), 0)]; }); assert.deepEqual(r, [1, 1, 2]); await p.close();
});
test('a film without the brightness table of the one before starts with its own brightness', async () => {
  const film = (n, extra) => { files[n] = dicom([[0x00080060, 'CS', 'CR'], [0x0020000E, 'UI', '2.25.77'], [0x00200013, 'IS', n[2]], [0x00280002, 'US', 1], [0x00280004, 'CS', 'MONOCHROME2'], [0x00280010, 'US', 100], [0x00280011, 'US', 100], [0x00280100, 'US', 16], [0x00280101, 'US', 12], [0x00280102, 'US', 11], [0x00280103, 'US', 0], ...extra, [0x7FE00010, 'OW', new Uint8Array(Uint16Array.from({ length: 10000 }, (_, i) => i % 100 * 40).buffer)]], { sop: '2.25.77' + n[2] }); return n; };
  const p = await show('/m'), r = await p.evaluate(async l => { await V.open(l); await still(); const a = words()[1]; await V.set({ window: { table: 1 } }); await V.set({ index: 1 }); await still(); const d = pixels().data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); } return [a, words()[1], hi - lo]; }, [film('ta1.dcm', [[0x00283010, 'SQ', [[[0x00283002, 'US', [4096, 0, 16]], [0x00283006, 'US', Array.from({ length: 4096 }, (_, i) => i)]]]]]), film('ta2.dcm', [[0x00281050, 'DS', '2000'], [0x00281051, 'DS', '4000']])]);
  assert.match(r[0], /^Table/); assert.match(r[1], /^C 2000/); assert.ok(r[2] > 240); await p.close();
});
// ---- Round 6 ----
// Every word over a film, for all cases that a review has found wrong: what the films say, then what must stand over each, line by line.
const M = 'B/O^MEENA', dye = [[0x00180010, 'LO', 'Omnipaque']], T = (day, time, tags) => [[tags[0], 'DA', day], [tags[1], 'TM', time]], CONTENT = [0x00080023, 0x00080033], SERIES = [0x00080021, 0x00080031];
const WORDS = [
  // Name, view and side.
  ['one film', [{ view: 'PA' }], ['Shah Anil|Study 1 Dec 2026']],
  ['front and side in one series', [{ view: 'PA' }, { view: 'LL', same: 1 }], ['Shah Anil|Study 1 Dec 2026|Chest PA', 'Shah Anil|Study 1 Dec 2026|Chest LL']],
  ['front and side in two', [{ view: 'PA' }, { view: 'LL' }], ['Chest PA|Shah Anil, Study 1 Dec 2026', 'Chest LL']],
  ['two hands', [{ desc: 'Hand', view: 'PA', side: 'R' }, { desc: 'Hand', view: 'PA', side: 'L' }], ['Hand PA R|Shah Anil, Study 1 Dec 2026', 'Hand PA L']],
  ['named already', [{ desc: 'LEFT HAND PA', view: 'PA', side: 'L' }, { desc: 'LEFT HAND PA', view: 'PA', side: 'R' }], ['LEFT HAND PA|Shah Anil, Study 1 Dec 2026', 'LEFT HAND PA R']],
  ['both sides in the name', [{ desc: 'Hand R and L', view: 'PA', side: 'L' }, { desc: 'Hand', view: 'PA', side: 'B' }], ['Hand R and L PA L|Shah Anil, Study 1 Dec 2026', 'Hand PA']],
  ['both views in the name', [{ desc: 'Chest AP/PA', view: 'AP' }, { desc: 'Chest AP/PA', view: 'PA' }], ['Chest AP/PA AP|Shah Anil, Study 1 Dec 2026', 'Chest AP/PA PA']],
  ['a view and the side view in the name', [{ desc: 'CHEST PA AND LATERAL', view: 'PA' }, { desc: 'CHEST PA AND LATERAL', view: 'LATERAL' }], ['CHEST PA AND LATERAL PA|Shah Anil, Study 1 Dec 2026', 'CHEST PA AND LATERAL LATERAL']],
  ['one view in the name', [{ desc: 'CHEST LATERAL', view: 'LATERAL' }, { desc: 'CHEST LEFT LATERAL', view: 'LEFT LATERAL' }], ['CHEST LATERAL|Shah Anil, Study 1 Dec 2026', 'CHEST LEFT LATERAL']],
  ['lying on a side', [{ view: 'LLD' }, { view: 'RLD' }], ['Chest LLD|Shah Anil, Study 1 Dec 2026', 'Chest RLD']],
  ['a breast by its code', [{ desc: 'Breast', code: 'medio-lateral oblique', side: 'R' }, { desc: 'Breast', code: 'a view of its own', side: 'L' }], ['Breast MLO R|Shah Anil, Study 1 Dec 2026', 'Breast a view of its own L']],
  ['no name', [{ desc: '', part: 'HAND', view: 'PA' }, { desc: '', part: 'FOOT', view: 'AP' }], ['HAND PA|Shah Anil, Study 1 Dec 2026', 'FOOT AP']],
  // Day and time: always the film's own pair, and only where it is needed.
  ['before and after a tube was moved', [{ at: '091500' }, { at: '170000' }], ['Chest, 09:15|Shah Anil, 1 Dec 2026', 'Chest, 17:00']],
  ['the same in one series', [{ at: '091500' }, { at: '170000', same: 1 }], ['Shah Anil|1 Dec 2026|Chest, 09:15', 'Shah Anil|1 Dec 2026|Chest, 17:00']],
  ['other makers\' words for X-ray', [{ kind: 'DR', at: '091500' }, { kind: 'DR', at: '170000' }], ['Chest, 09:15|Shah Anil, 1 Dec 2026', 'Chest, 17:00']],
  ['one minute', [{ at: '091500' }, { at: '091530' }], ['Chest|Shah Anil, 1 Dec 2026', 'Chest']],
  ['other words, no time', [{ view: 'PA', at: '091500' }, { view: 'LL', at: '091600' }], ['Chest PA|Shah Anil, 1 Dec 2026', 'Chest LL']],
  ['over midnight', [{ time: '234500', at: '235000' }, { time: '234500', on: '20261202', at: '002000' }], ['Chest, 1 Dec 2026 23:50|Shah Anil', 'Chest, 2 Dec 2026 00:20']],
  ['over midnight in one series', [{ time: '234500', at: '235000' }, { time: '234500', on: '20261202', at: '002000', same: 1 }], ['Shah Anil|Chest, 1 Dec 2026 23:50', 'Shah Anil|Chest, 2 Dec 2026 00:20']],
  ['over midnight, given the wrong way round', [{ time: '234500', on: '20261202', at: '002000' }, { time: '234500', at: '235000' }], ['Chest, 1 Dec 2026 23:50|Shah Anil', 'Chest, 2 Dec 2026 00:20']],
  ['one film, taken the day after it was ordered', [{ time: '234500', on: '20261202', at: '002000' }], ['Shah Anil|2 Dec 2026']],
  ['a study open for days, one clock time', [{ at: '090000' }, { on: '20261202', at: '090000' }], ['Chest, 1 Dec 2026 09:00|Shah Anil', 'Chest, 2 Dec 2026 09:00']],
  ['days and views differ', [{ view: 'AP', at: '090000' }, { view: 'LL', on: '20261202', at: '090000' }], ['Chest AP, 1 Dec 2026|Shah Anil', 'Chest LL, 2 Dec 2026']],
  ['ordered the evening before', [{ study: 1, time: '200000', at: '200500' }, { study: 2, time: '235500', on: '20261202', at: '000500' }], ['Chest, 1 Dec 2026|Shah Anil', 'Chest, 2 Dec 2026']],
  ['two studies of a day', [{ study: 1, time: '080000', at: '091500' }, { study: 2, time: '160000', at: '170000' }], ['Chest, 1 Dec 2026 09:15|Shah Anil', 'Chest, 1 Dec 2026 17:00']],
  ['two studies of a day, films without a time', [{ study: 1, time: '080000' }, { study: 2, time: '160000' }], ['Chest, Study 1 Dec 2026 08:00|Shah Anil', 'Chest, Study 1 Dec 2026 16:00']],
  ['a time without its day is not shown', [{ time: '234500', on: null, at: '235000' }, { time: '234500', on: null, at: '002000' }], ['Chest|Shah Anil, Study 1 Dec 2026', 'Chest']],
  ['then only when the picture was made, with its name', [{ on: null, at: '235000', more: T('20261201', '235100', CONTENT) }, { on: null, at: '002000', more: T('20261202', '002100', CONTENT) }], ['Chest, Study 1 Dec 2026, picture made 23:51|Shah Anil', 'Chest, Study 1 Dec 2026, picture made 2 Dec 2026 00:21']],
  ['the time of the series is nobody\'s', [{ more: T('20261201', '235100', SERIES) }, { more: T('20261202', '002100', SERIES) }], ['Chest|Shah Anil, Study 1 Dec 2026', 'Chest']],
  ['a copy made two days later, and a film taken in between', [{ study: 2, date: '20261202', time: '090000', at: '091000' }, { study: 1, time: '160000', more: T('20261203', '100000', CONTENT) }], ['Chest, Study 1 Dec 2026, picture made 3 Dec 2026 10:00|Shah Anil', 'Chest, 2 Dec 2026']],
  ['the same from a scanner', [{ study: 2, date: '20261202', time: '090000', at: '091000' }, { kind: 'OT', study: 1, time: '160000', more: T('20261203', '100000', CONTENT) }], ['Chest, Study 1 Dec 2026, picture made 3 Dec 2026 10:00|Shah Anil', 'Chest, 2 Dec 2026']],
  ['a copy alone', [{ time: '160000', more: T('20261203', '100000', CONTENT) }], ['Shah Anil|Study 1 Dec 2026, picture made 3 Dec 2026 10:00']],
  ['a copy of a film that says when it was taken', [{ time: '160000', at: '161000', more: T('20261203', '100000', CONTENT) }], ['Shah Anil|1 Dec 2026']],
  ['two copies of one day', [{ more: T('20261203', '100000', CONTENT) }, { more: T('20261203', '100500', CONTENT) }], ['Chest, Study 1 Dec 2026, picture made 3 Dec 2026 10:00|Shah Anil', 'Chest, Study 1 Dec 2026, picture made 3 Dec 2026 10:05']],
  ['two copies in one series', [{ more: T('20261203', '100000', CONTENT) }, { more: T('20261203', '100500', CONTENT), same: 1 }], ['Shah Anil|Chest, Study 1 Dec 2026, picture made 3 Dec 2026 10:00', 'Shah Anil|Chest, Study 1 Dec 2026, picture made 3 Dec 2026 10:05']],
  ['pictures of one study, made on its day', [{ more: T('20261201', '091500', CONTENT) }, { more: T('20261201', '170000', CONTENT) }], ['Chest, picture made 09:15|Shah Anil, Study 1 Dec 2026', 'Chest, picture made 17:00']],
  ['one taken, one only made', [{ at: '091500' }, { more: T('20261201', '170000', CONTENT) }], ['Chest, Study 1 Dec 2026, picture made 17:00|Shah Anil', 'Chest, 1 Dec 2026 09:15']],
  ['an order beside a film, a time without its day', [{ study: 1, time: '080000', on: null, at: '210000' }, { study: 2, time: '200000', at: '200500' }], ['Chest, Study 1 Dec 2026 08:00|Shah Anil', 'Chest, 1 Dec 2026 20:05']],
  ['one minute, the later one given first', [{ desc: 'Second', at: '101550' }, { desc: 'First', at: '101505' }], ['First|Shah Anil, 1 Dec 2026', 'Second']],
  ['a scan beside a film', [{ kind: 'US', desc: 'Belly' }, { at: '091500' }], ['Belly, Study 1 Dec 2026|Shah Anil', 'Chest, 1 Dec 2026']],
  ['day and time in one tag', [{ more: [[0x0008002A, 'DT', '20261201235000.000+0530']] }, { more: [[0x0008002A, 'DT', '20261202002000']] }], ['Chest, 1 Dec 2026 23:50|Shah Anil', 'Chest, 2 Dec 2026 00:20']],
  ['no real time', [{ at: '2561' }, { at: '170000' }], ['Chest, Study 1 Dec 2026|Shah Anil', 'Chest, 1 Dec 2026']],
  ['days in order', [{ study: 3, date: '20261203' }, { study: 1, date: '20261201' }, { study: 4, date: '20261204' }, { study: 2, date: '20261202' }], [1, 2, 3, 4].map(d => `Chest, Study ${d} Dec 2026` + (d === 1 ? '|Shah Anil' : ''))],
  // Whose, and what stays open.
  ['a baby with two films', [{ name: M, id: '77', born: '20261130', study: 1, at: '091500' }, { name: M, id: '77', born: '20261130', study: 2, at: '170000' }], ['Chest, 1 Dec 2026 09:15|B/O MEENA, twin?', 'Chest, 1 Dec 2026 17:00|B/O MEENA, twin?']],
  ['with the mother\'s birth date', [{ name: 'MEENA BB', id: '123', born: '19980412', study: 1, time: '1015' }, { name: 'MEENA BB', id: '123', born: '19980412', study: 2, time: '1616' }], ['Chest, Study 1 Dec 2026 10:15|MEENA BB, same patient?', 'Chest, Study 1 Dec 2026 16:16|MEENA BB, same patient?']],
  ['two babies called BABY', [{ name: 'BABY', id: '1', born: '20261130', study: 1 }, { name: 'BABY', id: '1', born: '20261128', study: 2 }], ['Chest, Study 1 Dec 2026|BABY, born 30 Nov 2026, same patient?', 'Chest, Study 1 Dec 2026|BABY, born 28 Nov 2026, same patient?']],
  ['a grown-up on two days', [{ study: 1 }, { study: 2, date: '20261202' }], ['Chest, Study 1 Dec 2026|Shah Anil', 'Chest, Study 2 Dec 2026']],
  ['contrast in one', [{ more: dye }, { desc: 'Chest 2' }], ['Chest|Shah Anil, Study 1 Dec 2026|Contrast: Omnipaque', 'Chest 2|Contrast: not stated']],
];
test('every word over a film: name, view, side, day, time and the marks for newborns', async () => {
  const p = await show('/m', 1100, 800), wrong = []; let c = 0;
  for (const [n, films, want] of WORDS) {
    let series = 0; const one = films.length === 1 || films[1].same, l = films.map((o, i) => shot(`w${++c}.dcm`, { ...o, series: o.same ? series : ++series, v: 60 + 20 * i }, i));
    const r = await p.evaluate(async (l, one) => { await V.open(l, { layout: one ? 1 : l.length }); await still(); const say = k => words(k)[0].replace(/\n+/g, '|').replace(/\|$/, ''); if (!one) return l.map((_, k) => say(k)); const out = []; for (let i = 0; i < l.length; i++) { await V.set({ index: i }); await still(); out.push(say(0)); } return out; }, l, one);
    if (JSON.stringify(r) !== JSON.stringify(want)) wrong.push([n, r, want]);
  }
  assert.deepEqual(wrong, []); assert.deepEqual(p.errors, []); await p.close();
});
test('a list of films goes by day, one baby after the other, and the panel names the day of the film beside that of the study', async () => {
  const p = await show('/m', 1000, 700), l = [['A', 3], ['B', 1], ['A', 1], ['B', 2]].map(([n, d], i) => shot(`o${i}.dcm`, { name: 'BABY^' + n, id: n + '1', born: '20261130', study: n === 'A' ? d : 5 + d, date: '2026120' + d }));
  const r = await p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); return [...V.strip.querySelectorAll('button')].map(b => b.textContent.match(/\d Dec 2026.*BABY ./)[0].replace(/ Dec 2026.*BABY /, '')); }, l); assert.deepEqual(r, ['1A', '3A', '1B', '2B']);
  const s = await p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); if (V.side.hidden) V.do('info'); await still(); return [V.state.info.study.date, V.state.info.study.taken, V.side.textContent.replace(/\s+/g, ' ')]; }, [shot('night.dcm', { time: '234500', on: '20261202', at: '002000' })]); assert.equal(s[0], '1 Dec 2026'); assert.equal(s[1], '2 Dec 2026 00:20'); assert.match(s[2], /Date ?1 Dec 2026/); assert.match(s[2], /Taken ?2 Dec 2026 00:20/); await p.close();
});
test('brightness: small steps for a slow finger, a tap changes nothing, and letting go does not shift it', async () => {
  const p = await show('/m', 412, 800, { deviceScaleFactor: 2.6 }), r = await p.evaluate(async () => {
    await V.open('ct0.dcm', { layout: 1 }); V.do('light'); const el = V.panes[0].el, out = []; let at = 1e6;
    const go = (kind, type, y, ms) => { const b = el.getBoundingClientRect(), e = new PointerEvent(type, { pointerId: 1, pointerType: kind, bubbles: true, composed: true, clientX: b.x + 90, clientY: b.y + 90 + y }); Object.defineProperty(e, 'timeStamp', { value: at += ms }); el.dispatchEvent(e); };
    const slide = async (kind, px, ms) => { await V.set({ window: { center: 40, width: 400 } }); go(kind, 'pointerdown', 0, 1000); for (let i = 1; i <= ms / 16; i++) go(kind, 'pointermove', px * i / (ms / 16 | 0), 16); await still(); const c = V.state.window.center; go(kind, 'pointermove', px, 100); for (const d of [1, 2, 3]) go(kind, 'pointermove', px + d, 16); go(kind, 'pointerup', px + 3, 5); await still(); out.push([c - 40, V.state.window.center - 40 - c + 40]); };
    await slide('touch', 5, 100); await slide('touch', 20, 640); await slide('mouse', 20, 640); await slide('touch', 300, 200); return out;
  }); assert.equal(r[0][0], 0); const [, slow, mouse, fast] = r;
  assert.ok(slow[0] > 3 && slow[0] < 8, `slow finger ${slow}`); assert.ok(mouse[0] > slow[0] * 1.8 && mouse[0] < 20, `mouse ${mouse}`); assert.ok(fast[0] > 280 && fast[0] < 401, `fast finger ${fast}`);
  assert.ok(Math.abs(fast[1]) < 3, `letting go shifted it by ${fast[1]}`); assert.deepEqual(p.errors, []); await p.close();
});
test('the value under the mouse goes with it while a button is down', async () => {
  files['columns.dcm'] = dicom([[0x00080060, 'CS', 'DX'], [0x0020000E, 'UI', '2.25.90'], [0x00280002, 'US', 1], [0x00280004, 'CS', 'MONOCHROME2'], [0x00280010, 'US', 300], [0x00280011, 'US', 200], [0x00280100, 'US', 8], [0x00280101, 'US', 8], [0x00280102, 'US', 7], [0x00280103, 'US', 0], [0x7FE00010, 'OB', new Uint8Array(60000).map((_, i) => i % 200)]], { sop: '2.25.901' });
  const p = await show('/m', 1000, 700), r = await p.evaluate(async () => {
    await V.open('columns.dcm', { layout: 1 }); await still(); const el = V.panes[0].el, go = (t, u) => { const c = V.panes[0].cv, b = c.getBoundingClientRect(), [x, y] = V.ask('screen', 0, u, 100.5); el.dispatchEvent(new PointerEvent(t, { pointerId: 1, pointerType: 'mouse', bubbles: true, composed: true, clientX: b.x + x / c.width * b.width, clientY: b.y + y / c.height * b.height })); }, out = [];
    for (const tool of ['light', 'length', 'loupe']) { V.do(tool); go('pointermove', 40.5); await still(); out.push(words()[2]); go('pointerdown', 40.5); for (const u of [60.5, 90.5, 120.5]) go('pointermove', u); await still(); out.push(words()[2]); go('pointerup', 120.5); await still(); out.push(words()[2]); } return out;
  }); assert.deepEqual(r.map(Number), [40, 120, 120, 40, 120, 120, 40, 120, 120]); await p.close();
});
test('a film whose own brightness is not used says so, until another is chosen', async () => {
  const film = (n, c) => { files[n] = dicom([[0x00080060, 'CS', 'DX'], [0x0020000E, 'UI', '2.25.91' + n[3]], [0x00280002, 'US', 1], [0x00280004, 'CS', 'MONOCHROME2'], [0x00280010, 'US', 100], [0x00280011, 'US', 100], [0x00280100, 'US', 16], [0x00280101, 'US', 12], [0x00280102, 'US', 11], [0x00280103, 'US', 0], [0x00281050, 'DS', String(c)], [0x00281051, 'DS', '1600'], [0x7FE00010, 'OW', new Uint8Array(Uint16Array.from({ length: 10000 }, (_, i) => i % 100 * 40).buffer)]], { sop: '2.25.92' + n[3] }); return n; };
  const p = await show('/m', 1000, 700), r = await p.evaluate(async (a, b) => { const o = []; await V.open(a, { layout: 1 }); await still(); o.push(words()[0]); await V.set({ window: { center: -600, width: 1600 } }); await still(); o.push(words()[0]); await V.open(b, { layout: 1 }); await still(); o.push(words()[0]); return o; }, film('own1.dcm', -600), film('own2.dcm', 2000)); assert.match(r[0], /Not the file's own brightness$/); assert.doesNotMatch(r[1] + r[2], /brightness/); await p.close();
});
test('letters of a film come from its orientation, not from a made-up place in the body', async () => {
  const p = await show('/m', 1000, 700), place = [[0x00200020, 'CS', ['L', 'F']], [0x00200032, 'DS', ['0', '0', '0']], [0x00200037, 'DS', ['1', '0', '0', '0', '1', '0']], [0x00280030, 'DS', ['0.1', '0.1']]], r = await p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); return words().slice(3); }, [shot('flat.dcm', { more: place })]); assert.deepEqual(r, ['H', 'L']); await p.close();
});
// ---- Round 10 ----
// Real presses: the end of a line on the screen, and drags with the mouse.
const hands = p => { const at = f => p.evaluate(f); return { end: () => at(() => { const c = [...V.panes[0].over.querySelectorAll('circle')].at(-1).getBoundingClientRect(); return [c.x + c.width / 2, c.y + c.height / 2]; }), mm: () => at(() => parseFloat(V.state.measurements[0].text)), rest: () => at(() => still()), at,
  drag: async (a, b, steps = 6) => { await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b, { steps }); await p.mouse.up(); await at(() => still()); } }; };
test('only Length and Angle move the end of a line, and it does not jump to the finger', async () => {
  const p = await show('/m'), h = hands(p); await p.evaluate(async l => { await V.open(l, { layout: 1 }); V.do('length'); await still(); }, cts); const b = await h.at(() => { const r = V.active.el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await h.drag([b[0] - 80, b[1]], [b[0] + 80, b[1]]); const long = await h.mm(), point = long / 160; let e = await h.end();
  for (const tool of ['light', 'scroll', 'loupe', 'cross', 'pan']) { await h.at(`V.do('${tool}')`); const i = await h.at(() => V.state.index); await h.drag([e[0] - 10, e[1] + 8], [e[0] - 50, e[1] + 60]); assert.equal(await h.mm(), long, tool); if (tool === 'scroll') { assert.notEqual(await h.at(() => V.state.index), i); await p.evaluate(async i => { await V.set({ index: i }); await still(); }, i); } }
  await p.evaluate(async () => { V.do('fit'); V.do('length'); await still(); }); e = await h.end(); await h.drag([e[0] + 14, e[1]], [e[0] + 16, e[1]], 2); const now = await h.mm(); assert.ok(Math.abs(now - long - 2 * point) < .3 * point + .11, `${long} -> ${now}, ${point} a point`); assert.equal(await h.at(() => V.state.measurements.length), 1); assert.deepEqual(p.errors, []); await p.close();
});
test('one notch of the wheel is one slice, a touchpad adds up its small steps, and Ctrl zooms a CT as finely as a film', async () => {
  const p = await show('/m'), r = await p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); const out = [], turn = async (by, lines = 0, ctrl = 0) => { const i = V.state.index; V.act('wheel', [0, 200, 200, by, lines, ctrl]); await still(); out.push(V.state.index - i); }; for (const d of [100, 120, 100, -100, 53]) await turn(d); await turn(3, 1); for (let i = 0; i < 10; i++) await turn(4); const sum = out.splice(6).reduce((a, b) => a + b); const z = V.state.zoom; await turn(-100, 0, 1); const notch = V.state.zoom / z; await turn(-10, 0, 1); return [out.slice(0, 6), sum, notch, V.state.zoom / z / notch]; }, cts);
  assert.deepEqual(r[0], [1, 1, 1, -1, 1, 1]); assert.equal(r[1], 1); assert.ok(Math.abs(r[2] - 1.2214) < .001, String(r[2])); assert.ok(Math.abs(r[3] - 1.105) < .001, String(r[3])); assert.deepEqual(p.errors, []); await p.close();
});
test('a slab is named on every plane and marked in its menu', async () => {
  const p = await show('/m', 1000, 700), r = await p.evaluate(async l => { await V.open(l, { layout: 'planes' }); await still(); const say = () => [0, 1, 2].map(k => /brightest|darkest|average/.exec(words(k)[0])?.[0] || ''), menu = () => [...V.menu.children].map(b => b.getAttribute('aria-pressed')).join(), out = [say()]; V.do('thick'); out.push(menu()); V.menu.children[3].click(); await still(); out.push(say(), words(0)[0]); V.do('thick'); out.push(menu()); V.menu.children[0].click(); await still(); out.push(say()); V.do('presets'); out.push(menu()); return out; }, cts);
  assert.deepEqual(r[0], ['', '', '']); assert.equal(r[1], 'true,false,false,false,false'); assert.deepEqual(r[2], ['brightest', 'brightest', 'brightest']); assert.match(r[3], /25 mm brightest/); assert.equal(r[4], 'false,false,false,true,false'); assert.deepEqual(r[5], ['', '', '']); assert.match(r[6], /^,*$/); assert.deepEqual(p.errors, []); await p.close();
});
test('a drop that cannot be read takes the patient before off the screen and tells the page', async () => {
  const p = await show('/m'), r = await p.evaluate(async l => {
    await V.open(l, { layout: 1 }); V.do('info'); await still(); const out = []; V.addEventListener('dicom-error', e => out.push(e.detail.message)); const e = new Event('drop', { cancelable: true, bubbles: true }); e.dataTransfer = { types: ['Files'], files: [], items: [{ webkitGetAsEntry: () => ({ isFile: true, file: (_, no) => no(new Error('gone away')) }) }] }; V.dispatchEvent(e); await new Promise(r => setTimeout(r, 400)); await still();
    const q = V.shadowRoot, msg = () => q.querySelector('.say').hidden ? '' : q.querySelector('.msg').textContent; out.push(msg()); for (const t of ['one', 'turn', 'contrast', 'play', 'save']) V.do(t); for (const k of ['ArrowDown', 't', 'x']) V.act('key', [], k); await still(); out.push(msg(), V.state, V.strip.hidden, q.querySelector('.who').textContent, [...V.bar.querySelectorAll('button')].every(b => b.disabled), words(0).join('')); return out; }, anna);
  assert.equal(r.length, 8); for (const m of r.slice(0, 3)) assert.match(m, /^Nothing was opened, .*gone away/); assert.deepEqual(r.slice(3), [null, true, '', true, '']); assert.deepEqual(p.errors, []); await p.close();
});
test('the scale box says what it is for, and the number of one patient is gone with the next', async () => {
  const p = await show('/m'), r = await p.evaluate(async () => { const q = s => V.shadowRoot.querySelector(s), out = []; await V.open('x.dcm'); V.do('info'); await still(); out.push(q('.told').textContent); q('form input').value = '123'; q('form button').click(); out.push(q('.told').textContent); await V.open('film2.dcm'); await still(); out.push(q('.told').textContent, q('form input').value); return out; });
  assert.match(r[0], /^Measure something of known size/); assert.match(r[1], /^First measure/); assert.match(r[2], /^Measure something of known size/); assert.equal(r[3], ''); assert.deepEqual(p.errors, []); await p.close();
});
test('Link pressed again brings the places to the same height at once', async () => {
  const p = await show('/m', 1000, 700), r = await p.evaluate(async l => { await V.open(l, { layout: 2 }); await still(); const at = () => V.panes.map((_, k) => V.ask('body', k, 60, 60)[2]), out = []; V.do('link'); for (let i = 0; i < 6; i++) V.act('key', [], 'ArrowDown'); await still(); out.push(at()); V.do('link'); await still(); out.push(at()); await V.set({ link: false }); for (let i = 0; i < 3; i++) V.act('key', [], 'ArrowUp'); await still(); await V.set({ link: true }); await still(); out.push(at()); return out; }, Object.keys(study).filter(n => /_[01]_/.test(n)));
  assert.ok(Math.abs(r[0][0] - r[0][1]) > 10, String(r[0])); for (const [a, b] of r.slice(1)) assert.ok(Math.abs(a - b) < 1.6, `${a} ${b}`); assert.deepEqual(p.errors, []); await p.close();
});
test('a series alone on the screen says its name and contrast', async () => {
  const p = await show('/m'), r = await p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); return words(0)[0]; }, Object.keys(study).filter(n => /_1_/.test(n))); assert.match(r, /With dye/); assert.match(r, /Contrast: Made-up iohexol/); await p.close();
});
test('after a film with damaged pixels the tools are off, in a series with one damaged slice they stay', async () => {
  const p = await show('/m'), r = await p.evaluate(async l => { const off = () => [...V.bar.querySelectorAll('button')].filter(b => !b.hidden).every(b => b.disabled); await V.open('bad.dcm').catch(() => { }); await still(); const a = [off(), V.shadowRoot.querySelector('.msg').textContent]; await V.open(l, { layout: 1 }); await V.set({ index: 6 }); await still(); return [...a, off(), words(0)[0]]; }, row.map((_, i) => `bad${i}.dcm`));
  assert.equal(r[0], true); assert.match(r[1], /cut short/); assert.equal(r[2], false); assert.deepEqual(p.errors, []); await p.close();
});
// ---- Round 11 ----
const lit = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (d[i] > 8) return true; return false; };
test('the magnifier goes with its study, also when another opens under a held finger', async () => {
  const p = await show('/m'); await p.evaluate(`self.lit = ${lit}`); const r = await p.evaluate(async () => {
    const out = [], glass = () => V.panes.map(q => [q.lens.hidden, lit(q.lens.firstChild)]).flat(), go = (t, x, y) => { const el = V.panes[0].el, b = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent(t, { pointerId: 1, pointerType: 'touch', bubbles: true, composed: true, clientX: b.x + x, clientY: b.y + y })); };
    for (const next of ['film2.dcm', 'junk.txt']) for (const tool of ['loupe', 'length']) { await V.open('x.dcm'); await still(); V.do(tool); go('pointerdown', 400, 300); go('pointermove', 420, 310); await still(); out.push(glass()); const o = V.open(next).catch(() => { }); go('pointermove', 430, 310); await o; go('pointermove', 435, 320); await still(); out.push(glass()); go('pointerup', 435, 320); await still(); out.push(glass()); }
    await V.open('x.dcm'); V.do('loupe'); go('pointerdown', 400, 300); await still(); go('pointerup', 400, 300); await still(); out.push(glass()); go('pointerdown', 400, 300); await still(); V.fresh(); out.push(glass()); return out; });
  for (let i = 0; i < 4; i++) { assert.deepEqual(r[3 * i], [false, true], 'held'); assert.deepEqual(r[3 * i + 1], [true, false], 'opened'); assert.deepEqual(r[3 * i + 2], [true, false], 'let go'); }
  assert.deepEqual(r[12], [true, false]); assert.deepEqual(r[13], [true, false]); assert.deepEqual(p.errors, []); await p.close();
});
test('a slow drop neither replaces nor clears what was opened after it', async () => {
  const p = await show('/m'), r = await p.evaluate(async () => { const out = [], drop = bad => { const e = new Event('drop', { cancelable: true, bubbles: true }); e.dataTransfer = { types: ['Files'], files: [], items: [{ webkitGetAsEntry: () => ({ isFile: true, file: (ok, no) => setTimeout(async () => bad ? no(new Error('gone')) : ok(new File([await (await fetch('film2.dcm')).arrayBuffer()], 'film2.dcm')), 300) }) }] }; V.dispatchEvent(e); };
    for (const bad of [false, true]) { drop(bad); await V.open('x.dcm'); await new Promise(r => setTimeout(r, 600)); await still(); out.push(V.state && JSON.stringify(V.state.info), V.shadowRoot.querySelector('.say').hidden); } drop(false); await new Promise(r => setTimeout(r, 700)); await still(); out.push(JSON.stringify(V.state.info) !== out[0]); return out; });
  assert.ok(r[0] && r[2], JSON.stringify(r)); assert.deepEqual(r[0], r[2]); assert.equal(r[1], true); assert.equal(r[3], true); assert.equal(r[4], true); assert.deepEqual(p.errors, []); await p.close();
});
test('the page is told of the smallest correction of a line, and the nearest end is the one that moves', async () => {
  const p = await show('/m'), h = hands(p); await p.evaluate(async () => { await V.open('x.dcm'); V.do('length'); self.E = []; V.addEventListener('dicom-measure', e => E.push(e.detail.text)); await still(); }); const b = await h.at(() => { const r = V.active.el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await h.drag(b, [b[0] + 15, b[1]]); const short = await h.mm(); let e = await h.end(); await h.drag(e, [e[0] + 40, e[1]]); const long = await h.mm(); assert.ok(Math.abs(long / short - 55 / 15) < .1, `${short} -> ${long}`);
  await new Promise(r => setTimeout(r, 400)); e = await h.end(); await h.drag(e, [e[0] + 3, e[1]], 2); const r = await h.at(() => [E.length, E.at(-1), V.state.measurements[0].text]); assert.equal(r[0], 3); assert.equal(r[1], r[2]); assert.notEqual(parseFloat(r[1]), long);
  await new Promise(r => setTimeout(r, 400)); e = await h.end(); await h.drag(e, e, 1); assert.equal(await h.at(() => E.length), 3); assert.deepEqual(p.errors, []); await p.close();
});
test('in a low place the words on brightness give way to the name, number and day', async () => {
  for (const [w, h, there] of [[844, 280, false], [844, 340, null], [667, 300, false], [667, 375, null], [390, 760, null], [1200, 800, true]]) { const p = await show('/m', w, h), r = await p.evaluate(async l => { await V.open(l, { layout: 'planes' }); V.do('thick'); V.act('menu', [3]); await still(); return V.panes.map(q => { const a = q.hud[0].getBoundingClientRect(), b = q.hud[1]; return [b.textContent !== '', b.textContent && getComputedStyle(b).display !== 'none' ? a.bottom - b.getBoundingClientRect().top : 0]; }); }, anna); if (there !== null) assert.equal(r[0][0], there, `${w} x ${h}`); for (const x of r) assert.ok(x[1] <= 1, `${w} x ${h}: ${JSON.stringify(r)}`); await p.close(); }
});
test('the window stays within reach of the values, and a slow notch on a Mac is a slice', async () => {
  const p = await show('/m'), r = await p.evaluate(async l => { await V.open(l, { layout: 1 }); V.do('light'); await still(); const el = V.panes[0].el; let at = 1e6; const go = (t, y, ms) => { const b = el.getBoundingClientRect(), e = new PointerEvent(t, { pointerId: 1, pointerType: 'touch', bubbles: true, composed: true, clientX: b.x + 90, clientY: b.y + 90 + y }); Object.defineProperty(e, 'timeStamp', { value: at += ms }); el.dispatchEvent(e); }, swipe = d => { go('pointerdown', 0, 1000); for (let i = 1; i <= 10; i++) go('pointermove', d * i / 10, 16); go('pointerup', d, 5); };
    await V.set({ window: { center: 40, width: 400 } }); for (let i = 0; i < 60; i++) swipe(300); const far = V.state.window.center; swipe(-300); swipe(-300); const back = V.state.window.center; await V.set({ window: { center: 9000, width: 400 } }); swipe(-20); const own = V.state.window.center; await still(); const i = V.state.index, turn = async d => { const a = V.state.index; V.act('wheel', [0, 200, 200, d, 0, 0]); await still(); return V.state.index - a; }, out = []; for (const d of [4.000244140625, 4.000244140625, -12.000732421875, 48, 4, 4]) out.push(await turn(d)); return [far, back, own, out]; }, cts);
  assert.ok(r[0] > 1000 && r[0] < 4000, `centre ${r[0]}`); assert.ok(r[1] < r[0] - 500, String(r[1])); assert.ok(r[2] > 8800 && r[2] < 9000, `no jump: ${r[2]}`); assert.deepEqual(r[3], [1, 1, -1, 1, 0, 0]); assert.deepEqual(p.errors, []); await p.close();
});
test('a touchpad drawn a little aslant moves the slices like one drawn straight', async () => {
  const p = await show('/m'), r = await p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); const out = []; for (const steps of [[4, 4, 0], [4, 4]]) { await V.set({ index: 10 }); for (let i = 0; i < 10; i++) for (const d of steps) V.act('wheel', [0, 200, 200, d, 0, 0]); await still(); out.push(V.state.index - 10); } return out; }, cts); assert.deepEqual(r, [2, 2]); assert.deepEqual(p.errors, []); await p.close();
});
// ---- 0.1.1: a slice at once, the planes when they are built ----
// `hold` keeps back the engine's answers of one kind until `V.free()`; `puts` notes what every picture on a place was asked as, and how many places there were.
const slow = p => p.evaluate(() => {
  self.hold = kind => { const d = V.desk, ask = d.ask, wait = new Promise(r => V.free = () => { d.ask = ask; r(); }); d.ask = async function (w, ...a) { const r = await ask.call(this, w, ...a); if (w === kind) await wait; return r; }; };
  self.seen = async f => { for (let i = 0; i < 400 && !f(); i++) await new Promise(r => setTimeout(r, 5)); if (!f()) throw new Error('never came'); }; self.early = () => seen(() => !V.say.hidden && V.say.classList.contains('thin') && V.state && !V.panes.some(q => q.busy));
  self.line = () => V.say.hidden ? '' : V.say.querySelector('.msg').textContent; self.gray = (k = K()) => { const { data: d, width: w, height: h } = pixels(k); return d[4 * ((h >> 1) * w + (w >> 1) + 9)]; };
});
test('a CT that opens in three planes shows its middle slice at once, in use and under its own name, and the planes meet where the user has gone', async () => {
  const p = await show('/m'); await slow(p); const r = await p.evaluate(async l => {
    await V.open('x.dcm'); hold('solid'); const all = V.open(l, { layout: 'planes' }); await early(); const a = [V.state.layout, V.state.index, words(), line(), 0, getComputedStyle(V.say).pointerEvents];
    V.set({ window: { center: 500, width: 1800 } }); await seen(() => /C 500/.test(words()[1]) && !V.panes[0].busy); a[4] = gray(); V.act('slide', [0, 9]); await seen(() => V.state.index === 9 && !V.panes[0].busy); const b = [words()[2], gray()], c = gray(), said = line();
    V.free(); await all; await still(); const d = [V.state.layout, line(), V.panes.length, words(0), gray(0), V.state.point[2], V.state.tool]; await V.set({ layout: 1 }); await still(); return { a, b, c, said, d, back: [V.state.index, gray()] };
  }, steps);
  assert.equal(r.a[0], 1); assert.equal(r.a[1], 6); assert.match(r.a[2][0], /^Steps\n/); assert.equal(r.a[2][2], '7 / 12'); assert.match(r.a[3], /^Building the three planes… \d+%$/); assert.equal(r.a[5], 'none'); assert.equal(r.b[0], '10 / 12'); assert.ok(r.b[1] > r.a[4], 'another slice'); assert.match(r.said, /^Building/);
  assert.equal(r.d[0], 'planes'); assert.equal(r.d[1], ''); assert.equal(r.d[2], 3); assert.match(r.d[3][0], /^Axial\nSteps/); assert.match(r.d[3][1], /C 500 {2}W 1800/); assert.ok(Math.abs(r.d[4] - r.c) <= 1, `${r.d[4]} ${r.c}`); assert.equal(r.d[6], 'cross'); assert.deepEqual(r.back, [9, r.c]); assert.deepEqual(p.errors, []); await p.close();
});
test('a slice that is still being drawn when the planes come is not put under a plane\'s name', async () => {
  const p = await show('/m'); await slow(p); const r = await p.evaluate(async l => {
    await V.open('x.dcm'); const log = [], put = CanvasRenderingContext2D.prototype.putImageData; CanvasRenderingContext2D.prototype.putImageData = function (...a) { put.apply(this, a); const k = V.panes.findIndex(q => q.cv === this.canvas); if (k >= 0) log.push([V.panes.length, k]); };
    hold('draw'); const all = V.open(l, { layout: 'planes' }); await seen(() => V.panes.length === 3); await new Promise(r => setTimeout(r, 60)); const before = log.length, dark = gray(0); V.free(); await all; await still(); const n = log.filter(x => x[1] === 0).length; const mine = gray(0); V.panes[0].paint(); await still(); return { before: log.slice(0, before), dark, n, mine, again: gray(0) };
  }, steps);
  assert.ok(r.before.every(x => x[0] === 3 && x[1] > 0), JSON.stringify(r)); assert.equal(r.dark, 0); assert.equal(r.n, 1, 'only the plane itself'); assert.equal(r.mine, r.again); assert.deepEqual(p.errors, []); await p.close();
});
test('whoever measures on the early slice stays there, and the planes come at a press', async () => {
  const p = await show('/m'); await slow(p); const r = [];
  for (const tool of ['length', 'angle']) {
    const at = await p.evaluate(async (l, tool) => { await V.open('x.dcm'); hold('solid'); self.all = V.open(l, { layout: 'planes' }); await early(); V.do(tool); const r = V.panes[0].el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, steps, tool);
    await p.mouse.move(at[0] - 60, at[1]); await p.mouse.down(); await p.mouse.move(at[0], at[1], { steps: 3 }); await p.evaluate(async () => { V.free(); await all; await still(); }); await p.mouse.move(at[0] + 60, at[1], { steps: 3 }); await p.mouse.up();
    r.push(await p.evaluate(async () => { await still(); const m = V.state.measurements, a = [V.state.layout, V.state.tool, m.length, m[0]?.slice, /^The three planes are ready/.test(line())]; V.views.querySelector('[data-l=planes]').click(); await still(); return [...a, V.state.layout, V.panes.length, line()]; }));
  }
  for (const [i, t] of ['length', 'angle'].entries()) assert.deepEqual(r[i], [1, t, 1, 6, true, 'planes', 3, '']); assert.deepEqual(p.errors, []); await p.close();
});
test('nothing is taken from under a finger: the planes wait until the last one is lifted', async () => {
  const p = await show('/m'); await slow(p); const r = await p.evaluate(async l => {
    await V.open('x.dcm'); hold('solid'); const all = V.open(l, { layout: 'planes' }), o = []; await early(); const { W, H, dpr } = V.panes[0], ev = (w, id, x) => V.act(w, w === 'up' ? [0, id, 0] : [0, id, W * x, H / 2, 0, 0]); V.do('pan'); ev('down', 1, .4); ev('down', 2, .6); V.free(); await all; await still(); o.push(V.panes.length); ev('up', 1); await still(); o.push(V.panes.length, line().slice(0, 8)); ev('up', 2); await still(); o.push(V.panes.length, line()); return o;
  }, steps); assert.deepEqual(r, [1, 1, 'Building', 3, '']); assert.deepEqual(p.errors, []); await p.close();
});
test('the planes wait for the slider too', async () => {
  const p = await show('/m'); await slow(p); const at = await p.evaluate(async l => { await V.open('x.dcm'); hold('solid'); self.all = V.open(l, { layout: 'planes' }); await early(); const r = V.panes[0].slide.getBoundingClientRect(); return [r.x, r.y + r.height / 2, r.width]; }, steps);
  await p.mouse.move(at[0] + at[2] * .5, at[1]); await p.mouse.down(); await p.mouse.move(at[0] + at[2] * .7, at[1], { steps: 3 }); const a = await p.evaluate(async () => { V.free(); await all; await still(); return [V.panes.length, V.state.index]; }); await p.mouse.up(); const b = await p.evaluate(async () => { await still(); return [V.panes.length, V.state.point[2], V.series]; });
  assert.equal(a[0], 1); assert.ok(a[1] > 6, a.join()); assert.equal(b[0], 3); const z = await p.evaluate(async () => { await V.set({ layout: 1 }); await still(); return V.state.index; }); assert.equal(z, a[1]); assert.deepEqual(p.errors, []); await p.close();
});
test('an arrow key before the first slice is there: the planes still cross in the middle', async () => {
  const p = await show('/m'); await slow(p); const r = await p.evaluate(async l => { const o = []; for (const layout of ['planes', '1']) { hold('show'); const all = V.open(l, { layout }); await new Promise(r => setTimeout(r, 500)); V.act('key', [], 'ArrowDown'); V.free(); await all; await still(); await V.set({ layout: 'planes' }); await still(); o.push(V.state.point.slice(0, 2)); } return o; }, cts);
  for (const x of r) assert.ok(Math.hypot(...x) < 3, JSON.stringify(r)); assert.deepEqual(p.errors, []); await p.close();
});
test('the magnifier and the words go with the picture when another patient comes into the planes', async () => {
  const p = await show('/m'); await slow(p); const r = await p.evaluate(async l => {
    await V.open(l, { layout: 'planes' }); await still(); V.do('loupe'); const q = V.panes[0], c = q.lens.firstChild, lit = () => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return d.some((v, i) => i % 4 < 3 && v > 0); }; V.act('down', [0, 1, q.W / 2, q.H / 2, 0]); await still(); const o = [q.lens.hidden, lit()], log = new Set();
    hold('cut'); const s = V.state.stack; V.act('pick', [1 - s]); await seen(() => V.say.hidden && V.state?.stack === 1 - s); await new Promise(r => setTimeout(r, 80)); o.push(lit(), words(0)[0]); V.free(); await still(); o.push(lit(), /Anna|Bipin/.exec(words(0)[0])[0]); V.act('up', [0, 1, 0]); return o;
  }, [...anna, ...bipin]); assert.deepEqual(r.slice(0, 4), [false, true, false, '']); assert.equal(r[4], true); assert.match(r[5], /Anna|Bipin/); assert.deepEqual(p.errors, []); await p.close();
});
test('a loop runs on while the planes are built, and pressing the series on show does not end the building', async () => {
  const p = await show('/m'); await slow(p); const r = await p.evaluate(async l => { await V.open('x.dcm'); hold('solid'); const all = V.open(l, { layout: 'planes' }); await early(); V.act('pick', [0]); const a = line().slice(0, 8), seenAt = new Set(); V.do('play'); for (let i = 0; i < 80; i++) { seenAt.add(V.state.index); await new Promise(r => setTimeout(r, 10)); } V.free(); await all; await still(); return [a, seenAt.size > 3, V.state.layout, V.clock && V.beat ? V.bar.querySelector('[data-t=play]').getAttribute('aria-pressed') : '']; }, steps); assert.deepEqual(r.slice(0, 3), ['Building', true, 'planes']); assert.notEqual(r[3], 'true'); assert.deepEqual(p.errors, []); await p.close();
});
test('while the planes are built: another series, one view or another patient, and the late planes change nothing', async () => {
  const p = await show('/m', 1000, 700); await slow(p); const r = await p.evaluate(async (a, b) => {
    const o = []; await V.open([...a, ...b], { layout: 1 }); await still(); const first = words()[0]; hold('solid'); V.set({ layout: 'planes' }); await early(); o.push(words()[0] === first); V.act('pick', [1]); await seen(() => V.state?.stack === 1 && !V.panes[0].busy); o.push([V.panes.length, words()[0], line()]); V.free(); await still(); o.push([V.panes.length, words()[0], line()]);
    hold('solid'); V.set({ layout: 'planes' }); await early(); V.set({ layout: 1 }); await seen(() => !line()); o.push([line(), words()[0]]); V.free(); await still(); o.push([V.panes.length, V.state.layout]);
    hold('solid'); V.set({ layout: 'planes' }); await early(); const next = V.open('x.dcm'); await seen(() => /^Phantom/.test(words()[0]) && !V.panes[0].busy); const x = [words()[0], gray(), line()]; V.free(); await next; await still(); o.push(x, [words()[0], gray(), line()], V.panes.length); return o;
  }, anna, bipin);
  assert.equal(r[0], true); for (const x of r.slice(1, 3)) { assert.equal(x[0], 1); assert.match(x[1], /Bipin/); assert.doesNotMatch(x[1], /Anna/); assert.equal(x[2], ''); } assert.equal(r[3][0], ''); assert.match(r[3][1], /Bipin/); assert.deepEqual(r[4], [1, 1]); assert.match(r[5][0], /^Phantom/); assert.deepEqual(r[5], r[6]); assert.equal(r[7], 1); assert.deepEqual(p.errors, []); await p.close();
});
test('a place that holds something else is wiped at once, also while its last picture is still being drawn', async () => {
  const p = await show('/m'); await slow(p); const r = await p.evaluate(async (a, l) => {
    const o = []; await V.open([...a, ...l], { layout: 1 }); await still(); const lit = () => { const { data: d } = pixels(0); return d.some((v, i) => i % 4 < 3 && v > 0); }; o.push(lit()); hold('draw'); V.act('slide', [0, 70]); await new Promise(r => setTimeout(r, 80)); V.act('pick', [1]); o.push(lit()); await seen(() => V.state?.stack === 1); o.push(lit()); V.free(); await still(); o.push(lit(), words()[0].split(/[\n,]/)[0]);
    hold('draw'); V.act('slide', [0, 3]); await new Promise(r => setTimeout(r, 80)); const next = V.open('x.dcm'); await seen(() => V.state?.info.width === 400); o.push(lit()); V.free(); await next; await still(); o.push(words()[0].split('\n')[0]); return o;
  }, anna, bipin); assert.deepEqual(r, [true, false, false, true, 'Bipin', false, 'Phantom Test']); assert.deepEqual(p.errors, []); await p.close();
});
test('a damaged middle slice says so in its own place, and the series stays in one view', async () => {
  const p = await show('/m'), r = await p.evaluate(async l => { await V.open(l, { layout: 'planes' }); await still(); const a = [V.panes.length, words()[0], V.say.hidden, !!V.shadowRoot.querySelector('.flash')]; V.act('slide', [0, 3]); await still(); return [...a, V.state.index]; }, Array.from({ length: 12 }, (_, i) => `bad${i}.dcm`)); assert.equal(r[0], 1); assert.match(r[1], /cut short|damaged/); assert.deepEqual(r.slice(2), [true, true, 3]); assert.deepEqual(p.errors, []); await p.close();
});
test('a file that has changed on the disk since it was opened is not called damaged', async () => {
  const dir = fs.mkdtempSync('/tmp/gone-'), p = await show('/m'), list = anna.map(n => { const f = `${dir}/${n}`; fs.writeFileSync(f, files[n]); return f; }); await p.evaluate(() => V.setAttribute('layout', '1'));
  await (await p.evaluateHandle(() => V.shadowRoot.querySelector('.opener input'))).uploadFile(...list); await p.waitForFunction(() => V.state); await p.evaluate(() => still()); await new Promise(r => setTimeout(r, 1100)); fs.writeFileSync(list[1], new Uint8Array(9)); fs.rmSync(list[2]); const say = i => p.evaluate(async i => { V.act('slide', [0, i]); await still(); return words()[0]; }, i);
  for (const i of [1, 2]) assert.match(await say(i), /changed or is gone/); assert.match(await say(3), /^Anna/); fs.rmSync(dir, { recursive: true }); await p.close();
});
// ---- ZIP files ----
const inZip = (names, o = {}) => names.map(n => ['CD/' + n, files[n] || new Uint8Array(40), o]);
files['ct.zip'] = zip([...inZip(cts), ['CD/viewer.exe', new Uint8Array(999)], ['__MACOSX/CD/._ct0.dcm', new Uint8Array(99)]]); files['stored.zip'] = zip(inZip(cts, { store: true })); files['locked.zip'] = zip(inZip(['x.dcm'], { flags: 1 }));
files['cut.zip'] = files['ct.zip'].subarray(0, -60); files['none.zip'] = zip([['a.txt', new Uint8Array(500)], ['b.txt', new Uint8Array(500)]]); files['nest.zip'] = zip([['x.dcm', files['x.dcm']], ['more.zip', files['none.zip']]]); files['wrong.zip'] = zip([...inZip(cts.slice(0, 5)), ...inZip(cts.slice(5, 6), { crc: 1 }), ...inZip(cts.slice(6))]);
test('a ZIP opens like the folder that is in it', async () => {
  const p = await show('/m'), look = names => p.evaluate(async n => { await V.open(n.length === 1 ? n[0] : n); await still(); const s = V.state; return { note: V.shadowRoot.querySelector('.say:not([hidden])')?.textContent, series: s.series, all: [0, 1, 2].map(k => { const { data, width, height } = pixels(k); let h = 0; for (let i = 0; i < data.length; i += 4) h = (h * 31 + data[i]) | 0; return [width, height, h]; }) }; }, names);
  const plain = await look(cts), packed = await look(['ct.zip']), stored = await look(['stored.zip']); assert.deepEqual(stored.all, plain.all); assert.deepEqual(packed.all, plain.all); assert.deepEqual(packed.series, plain.series); assert.deepEqual(p.errors, []); await p.close();
});
test('what cannot be opened of a ZIP is said, and nothing of the last patient stays', async () => {
  const p = await show('/m'), look = n => p.evaluate(async n => { let error = ''; const r = await V.open(n).catch(e => { error = e.message; }); await still(); return { error, problems: r?.problems, text: V.shadowRoot.querySelector('.root, main, div')?.textContent, note: V.shadowRoot.textContent }; }, n);
  await look('film2.dcm'); let r = await look('locked.zip'); assert.match(r.error, /locked with a password/); assert.doesNotMatch(r.note, /Secret/); r = await look('cut.zip'); assert.match(r.error, /damaged or cut short/); r = await look('none.zip'); assert.match(r.error, /holds no DICOM file/); r = await look(['none.zip', 'x.dcm']); assert.deepEqual(r.problems, [['none.zip', 'This ZIP holds no DICOM file.']]); assert.match(r.note, /1 of 2 files is not shown/);
  r = await look(['locked.zip', 'locked.zip']); assert.match(r.error, /password/); r = await look('nest.zip'); assert.equal(r.error, ''); assert.deepEqual(r.problems.map(x => x[0]), ['more.zip']); assert.match(r.note, /1 of 2 files is not shown/); r = await look('wrong.zip'); assert.deepEqual(r.problems, [['ct5.dcm', 'This ZIP is damaged or cut short.']]); assert.match(r.note, /1 of 40 files is not shown/); await p.close();
});

files['small.dcm'] = dicom([[0x00080060, 'CS', 'MR'], [0x00100010, 'PN', 'Grown^Up'], [0x0020000D, 'UI', '2.25.901'], [0x0020000E, 'UI', '2.25.902'], [0x00280002, 'US', 1], [0x00280004, 'CS', 'MONOCHROME2'], [0x00280010, 'US', 64], [0x00280011, 'US', 64], [0x00280100, 'US', 16], [0x00280101, 'US', 12], [0x00280102, 'US', 11], [0x00280103, 'US', 0], [0x7FE00010, 'OW', new Uint8Array(8192).fill(3)]], { sop: '2.25.903' });
{ const z = Buffer.from(zip(inZip(['small.dcm', 'x.dcm'], { store: true }))), at = z.indexOf('Grown^Up'); z[at] = 70; files['letter.zip'] = z; } files['named.zip'] = files['x.dcm'];
files['bomb.zip'] = zip(Array.from({ length: 9 }, (_, i) => [`b${i}.dcm`, files['small.dcm'], { says: 3e8 }]));
test('a changed letter in a small file of a ZIP is noticed, a DICOM file called .zip opens, and a ZIP that swells without end is stopped', async () => {
  const p = await show('/m'), look = n => p.evaluate(async n => { let error = ''; const t = performance.now(), r = await V.open(n).catch(e => { error = e.message; }); await still(); return { error, problems: r?.problems, name: words()[0], ms: performance.now() - t }; }, n);
  let r = await look('letter.zip'); assert.deepEqual(r.problems, [['small.dcm', 'This ZIP is damaged or cut short.']]); assert.match(r.name, /Phantom Test/); r = await look('named.zip'); assert.equal(r.error, ''); assert.match(r.name, /Phantom Test/); r = await look(['bomb.zip', 'x.dcm']); assert.equal((r.problems || []).filter(x => /Too large to open/.test(x[1])).length, 3); assert.deepEqual(p.errors, []); await p.close();
});

// ---- X-rays day by day ----
// One made-up chest: blobs at fixed spots of the body, seen on films with another size, tilt and place. Spot (0, -60) and (0, 70) are on its spine.
const BLOBS = [[0, -60, 6], [0, 70, 6], [-50, -30, 14], [45, 10, 10], [-30, 60, 8], [60, -50, 7], [20, 35, 5], [-60, 20, 9]];
const seenBy = ({ k = 1, deg = 0, x = 0, y = 0 }, u, v) => { const r = deg * Math.PI / 180, c = Math.cos(r) * k, s = Math.sin(r) * k; return [c * u - s * v + x, s * u + c * v + y]; };
const day = (n, how, { w = 400, h = 500, id = 'D-1', name = 'Grown^Up', born = '19700203', date = `2026120${n}`, view = 'AP', mm = '0.5', extra = [] } = {}) => {
  const px = new Uint16Array(w * h).fill(200); for (const [u, v, r] of BLOBS) { const [a, b] = seenBy(how, u, v), R = r * (how.k ?? 1), X = a + w / 2, Y = b + h / 2; for (let j = Math.max(0, Y - 3 * R | 0); j < Math.min(h, Y + 3 * R); j++) for (let i = Math.max(0, X - 3 * R | 0); i < Math.min(w, X + 3 * R); i++) px[j * w + i] += 3000 * Math.exp(-((i + .5 - X) ** 2 + (j + .5 - Y) ** 2) / (R * R)); }
  return dicom([[0x00080020, 'DA', date], [0x00080022, 'DA', date], [0x00080030, 'TM', '100000'], [0x00080032, 'TM', '100000'], [0x00080060, 'CS', 'DX'], [0x00100010, 'PN', name], [0x00100020, 'LO', id], [0x00100030, 'DA', born], [0x00185101, 'CS', view], [0x00181164, 'DS', [mm, mm]], [0x0020000D, 'UI', '2.25.70' + n], [0x0020000E, 'UI', '2.25.71' + n], [0x00200013, 'IS', '1'], [0x00280002, 'US', 1], [0x00280004, 'CS', 'MONOCHROME2'], [0x00280010, 'US', h], [0x00280011, 'US', w], [0x00280100, 'US', 16], [0x00280101, 'US', 12], [0x00280102, 'US', 11], [0x00280103, 'US', 0], [0x00281050, 'DS', '1700'], [0x00281051, 'DS', '3400'], ...extra, [0x7FE00010, 'OW', new Uint8Array(px.buffer)]].sort((a, b) => a[0] - b[0]), { sop: '2.25.72' + n });
};
const HOWS = { 1: {}, 2: { k: 1.08, deg: 6, x: 25, y: -20 }, 3: { k: 0.9, deg: -9, x: -30, y: 15 } }, spine = (n, w = 400, h = 500) => [[0, -60], [0, 70]].map(p => { const [a, b] = seenBy(HOWS[n], ...p); return [a + w / 2, b + h / 2]; });
for (const n of [1, 2, 3]) files[`xday${n}.dcm`] = day(n, HOWS[n]); files['xday2side.dcm'] = day(2, {}, { view: 'LL', extra: [[0x0008103E, 'LO', 'Side']] }); files['xday2other.dcm'] = day(2, HOWS[2], { id: 'D-2', name: 'Another^One', born: '19800101' });
for (const n of [1, 2]) files[`xbaby${n}.dcm`] = day(n, HOWS[n], { id: 'B-7', name: 'BABY^OF MEENA', born: '20261130' }); files['twinA.dcm'] = day(1, HOWS[1], { id: 'B-8', name: 'MEENA^TWIN 1', born: '20261130' }); files['twinB.dcm'] = day(2, HOWS[2], { id: 'B-8', name: 'MEENA^TWIN 2', born: '20261130' });
const days = ['xday3.dcm', 'xday1.dcm', 'xday2.dcm'], text = p => p.evaluate(() => V.panes.map(x => x.hud.map(e => e.textContent).join('|')));
/** Mean difference of the middle parts of two pictures. */
const apart = (a, b) => { let n = 0, d = 0; for (let y = a.h * .2 | 0; y < a.h * .8; y++) for (let x = a.w * .35 | 0; x < a.w * .65; x++) { n++; d += Math.abs(a.g[y * a.w + x] - b.g[y * a.w + x]); } return d / n; };
const grays = (p, k = 0) => p.evaluate(k => { const { data: d, width: w, height: h } = pixels(k), g = new Array(w * h); for (let i = 0; i < g.length; i++) g[i] = d[4 * i]; return { w, h, g }; }, k);
test('films of one patient day by day: in the order of their days, one place, side views and other patients left out', async () => {
  const p = await show('/m'); await p.evaluate(async l => { await V.open(l); await still(); await V.set({ layout: 'days' }); await still(); }, [...days, 'xday2side.dcm', 'xday2other.dcm']); assert.equal(await p.evaluate(() => V.state.layout), 'days');
  const go = key => p.evaluate(async k => { V.act('key', [], k); await still(); }, key); for (let i = 0; i < 3; i++) await go('ArrowUp'); const seen = []; for (let i = 0; i < 3; i++) { seen.push((await text(p))[0]); await go('ArrowDown'); }
  assert.deepEqual(seen.map(t => /(\d Dec 2026)/.exec(t)[1]), ['1 Dec 2026', '2 Dec 2026', '3 Dec 2026']); assert.ok(seen.every((t, i) => t.includes(`${i + 1} / 3`) && t.includes('Grown Up'))); assert.deepEqual(p.errors, []);
  // Another patient chosen from the list: an ordinary view again.
  const other = await p.evaluate(async () => { const b = [...V.strip.querySelectorAll('button')].find(b => b.textContent.includes('Another')); b.click(); await still(); return [V.state.layout, words()[0]]; }); assert.equal(other[0], 1); assert.match(other[1], /Another One/); await p.close();
});
test('two spots on each film lay the films on each other: same place, size and tilt, and lengths stay their own', async () => {
  const p = await show('/m'); await p.evaluate(async l => { await V.open(l); await V.set({ layout: 'days' }); await V.set({ index: 0 }); await still(); }, days);
  const at = n => p.evaluate(async n => { const s = V.shadowRoot.querySelector('.slide'); s.value = n - 1; s.dispatchEvent(new Event('input')); await still(); }, n), set = n => p.evaluate(async m => { await V.set({ match: m }); await still(); }, spine(n));
  await at(1); const a = await grays(p); await at(2); const b = await grays(p); assert.ok(apart(a, b) > 8, `before: ${apart(a, b)}`); const mm = await p.evaluate(() => V.state.info.scale.column);
  assert.match((await text(p))[0], /Tap a bone high/); await set(2); assert.match((await text(p))[0], /the same two on another day/); await at(1); await set(1); await at(3); assert.match((await text(p))[0], /Not matched|Tap a bone high/); await set(3); const all = []; for (const n of [1, 2, 3]) { await at(n); all.push([await grays(p), (await text(p))[0], await p.evaluate(() => V.state.match)]); }
  assert.ok(apart(all[0][0], a) < 0.01); assert.ok(apart(all[0][0], all[1][0]) < 1.5, `${apart(all[0][0], all[1][0])}`); assert.ok(apart(all[0][0], all[2][0]) < 1.5, `${apart(all[0][0], all[2][0])}`);
  assert.match(all[0][1], /others to this film/); assert.match(all[1][1], /to 1 Dec 2026: drawn 7% smaller, tilted 6°/); assert.match(all[2][1], /drawn 11% larger, tilted 9°/); assert.ok(Math.abs(all[2][2].size - 1 / 0.9) < 1e-6 && Math.abs(all[2][2].tilt - 9) < 1e-6);
  // Zoom and shift stay while the days change; a length is the film's own.
  const kept = await p.evaluate(async () => { const s = V.shadowRoot.querySelector('.slide'), look = () => { const m = V.ask('matrix', 0); return V.ask('zoom', 0)[0]; }; V.act('wheel', [0, 300, 300, -300, 0, 1]); await still(); const a = look(); s.value = 0; s.dispatchEvent(new Event('input')); await still(); const b = look(); return [a, b, V.state.info.scale.column]; }); assert.ok(kept[0] > 1.5 && Math.abs(kept[0] - kept[1]) < 1e-9); assert.equal(kept[2], mm);
  const long = await p.evaluate(async () => { const out = []; for (const n of [0, 1, 2]) { const s = V.shadowRoot.querySelector('.slide'); s.value = n; s.dispatchEvent(new Event('input')); await still(); await V.set({ tool: 'length' }); const m = V.state.match.points, [a, b] = m.map(q => V.ask('screen', 0, ...q)); V.act('down', [0, 1, ...a, 0]); V.act('move', [0, 1, ...b, 0, 9]); V.act('up', [0, 1, 9999]); await still(); out.push(V.state.measurements.map(x => x.text)); } return out; });
  assert.deepEqual(long, [['65.0 mm at detector'], ['70.2 mm at detector'], ['58.5 mm at detector']]); assert.deepEqual(p.errors, []); await p.close();
});
test('matched films side by side zoom, move, turn and mirror together, and unlinked they do not', async () => {
  const p = await show('/m', 1100, 700); const r = await p.evaluate(async ([l, a, b]) => { await V.open(l); await still(); await V.set({ layout: 2 }); await still(); const at = () => V.panes.map((x, k) => V.ask('zoom', k)[0]); V.act('focus', [0]); await V.set({ match: a }); V.act('focus', [1]); await V.set({ match: b }); await still(); V.act('focus', [0]); V.act('wheel', [0, 200, 200, -200, 0, 1]); await still(); const z = at(); V.act('do', [], 'turn'); V.act('do', [], 'flip'); await still(); const turned = V.panes.map((x, k) => words(k)[0]); return { z, turned }; }, [['xday1.dcm', 'xday2.dcm'], spine(1), spine(2)]);
  assert.ok(Math.abs(r.z[0] - r.z[1]) < 1e-9 && r.z[0] > 1.2, JSON.stringify(r.z)); assert.ok(r.turned.every(t => t.includes('MIRRORED') && t.includes('Matched by your 2 spots'))); assert.ok(apart(await grays(p, 0), await grays(p, 1)) < 2);
  const free = await p.evaluate(async () => { await V.set({ link: false }); V.act('wheel', [0, 200, 200, -200, 0, 1]); await still(); return V.panes.map((x, k) => V.ask('zoom', k)[0]); }); assert.ok(free[0] > free[1] * 1.2); assert.deepEqual(p.errors, []); await p.close();
});
const pressDays = p => p.evaluate(async () => { V.shadowRoot.querySelector('[data-l=days]').click(); await still(); return V.state.layout; }), notes = p => p.evaluate(() => [...V.shadowRoot.querySelectorAll('.flash')].map(e => e.textContent).join(' | '));
/** Press one of the two buttons under the question. */
const answer = (p, i = 0) => p.evaluate(async i => { V.shadowRoot.querySelectorAll('.query button')[i].click(); await still(); return V.state.layout; }, i);
test('babies: one or twins is asked, surely two are never offered', async () => {
  const p = await show('/m'), look = () => p.evaluate(() => [words()[0], words()[2]]), open = l => p.evaluate(async l => { await V.open(l); await still(); return V.shadowRoot.querySelector('[data-l=days]').hidden; }, l);
  // Only the notice takes the answer: not a double click, not a key held down, not a page that asks for the days again.
  assert.equal(await open(['xbaby1.dcm', 'xbaby2.dcm']), false); assert.equal(await pressDays(p), 1); assert.equal(await pressDays(p), 1); assert.equal(await p.evaluate(async () => { for (let i = 0; i < 9; i++) V.act('key', [], 'y'); await V.set({ layout: 'days' }); await V.set({ layout: 'days' }); await still(); return V.state.layout; }), 1);
  assert.equal(await p.evaluate(() => V.shadowRoot.querySelectorAll('.query').length), 1); assert.match(await notes(p), /Are these 2 films of one patient\? The files do not tell/); assert.equal(await answer(p, 1), 1); assert.equal(await notes(p), ''); assert.equal(await pressDays(p), 1); assert.equal(await answer(p), 'days'); const [w, n] = await look(); assert.match(n, /\/ 2/); assert.match(w, /twin\?/);
  // The question goes with the films that it is about.
  await open(['xbaby1.dcm', 'xbaby2.dcm', 'xday3.dcm']); await p.evaluate(async () => { [...V.strip.querySelectorAll('button')].find(b => b.textContent.includes('MEENA')).click(); await still(); }); assert.equal(await pressDays(p), 1); assert.match(await notes(p), /one patient\?/); await p.evaluate(async () => { [...V.strip.querySelectorAll('button')].find(b => b.textContent.includes('Grown')).click(); await still(); }); assert.equal(await notes(p), '');
  await open(['xbaby1.dcm', 'xbaby2.dcm']); assert.equal(await pressDays(p), 1); assert.equal(await answer(p), 'days');
  // And the word can be taken back.
  assert.equal(await p.evaluate(async () => { const b = V.shadowRoot.querySelector('button.ask'), t = b.textContent; b.click(); await still(); return `${V.state.layout} ${t} ${V.shadowRoot.querySelector('button.ask')}`; }), '1 Taken as one patient, on your word. Press to take it back. null'); assert.equal(await pressDays(p), 1);
  assert.equal(await open(['twinA.dcm', 'twinB.dcm']), true); assert.equal(await open(['xday1.dcm', 'xday2other.dcm']), true); assert.equal(await p.evaluate(async () => { await V.set({ layout: 'days' }); return V.state.layout; }), 1);
  // The word given for one pair of films does not outlive them.
  await open(['xbaby1.dcm', 'xbaby2.dcm']); assert.equal(await notes(p), ''); assert.equal(await pressDays(p), 1); assert.deepEqual(p.errors, []); await p.close();
});
test('the words of a day come with its picture, never before', async () => {
  const p = await show('/m'); await slow(p); const r = await p.evaluate(async l => { await V.open(l); await V.set({ layout: 'days' }); await still(); const day = () => /\d Dec/.exec(words()[0])[0], mid = () => pixels().data.reduce((n, x) => (n * 31 + x) | 0, 7), o = [[day(), mid()]]; hold('draw'); V.act('key', [], 'ArrowDown'); await new Promise(r => setTimeout(r, 300)); o.push([day(), mid()]); V.shadowRoot.querySelector('[data-l="1"]').click(); await new Promise(r => setTimeout(r, 300)); o.push([day(), mid()]); V.free(); await still(); o.push([day(), mid()]); return o; }, days);
  assert.deepEqual(r[1], r[0]); assert.deepEqual(r[2], r[0]); assert.notEqual(r[3][0], r[0][0]); assert.notEqual(r[3][1], r[0][1]); assert.deepEqual(p.errors, []); await p.close();
});
test('a day in between, or one turned while it is drawn, is never on the screen under another day', async () => {
  for (const then of [['key', [], 'ArrowDown'], ['do', [], 'turn'], ['do', [], 'fit']]) {
    const p = await show('/m'); await slow(p); const r = await p.evaluate(async (l, then) => {
      const day = () => /\d Dec/.exec(words()[0])[0], mid = () => pixels().data.reduce((n, x) => (n * 31 + x) | 0, 7), wait = () => new Promise(r => setTimeout(r, 250)), is = {}, seen = [];
      await V.open(l); await V.set({ layout: 'days' }); await V.set({ index: 0 }); await still(); const go = async n => { const s = V.shadowRoot.querySelector('.slide'); s.value = n; s.dispatchEvent(new Event('input')); await still(); }; for (const n of [1, 2, 0]) { await go(n); is[mid()] = day(); }
      const act = V.act; V.act = function (w, ...a) { const o = act.call(this, w, ...a); if (w === 'painted') { const m = is[mid()]; if (m) seen.push([m, day()]); } return o; };
      hold('draw'); act.call(V, 'key', [], 'ArrowDown'); await wait(); act.call(V, ...then); await wait(); V.free(); await still(); await wait(); return { seen, kinds: Object.keys(is).length, end: day() };
    }, days, then);
    assert.equal(r.kinds, 3); assert.ok(r.seen.length, JSON.stringify([then, r])); for (const [a, b] of r.seen) assert.equal(a, b, JSON.stringify([then, r])); assert.equal(r.end, then[0] === 'key' ? '3 Dec' : '2 Dec'); assert.deepEqual(p.errors, []); await p.close();
  }
});
test('from the planes back to the same slice, turned as it was, also without a position reference; and a slider that nobody let go of', async () => {
  const bare = ct({ count: 12, size: 64, uid: '96', space: '' }); bare.forEach((b, i) => { files[`bare${i}.dcm`] = b; }); const p = await show('/m');
  for (const l of [bare.map((b, i) => `bare${i}.dcm`), steps]) { const r = await p.evaluate(async l => { await V.open(l, { layout: 1 }); await V.set({ index: 2 }); V.do('turn'); V.do('flip'); await still(); const z = V.ask('body', 0, 30, 30)[2], a = [V.state.turn, V.state.flip]; V.act('hold', [0]); await V.set({ layout: 'planes' }); await still(); const n = V.panes.length; await V.set({ point: [0, 0, z] }); const o = []; for (const back of ['1', 'x']) { if (back === '1') await V.set({ layout: 1 }); else { await V.set({ layout: 'planes' }); V.act('key', [], 'x'); } await still(); o.push([V.state.index, V.state.turn, V.state.flip, V.ask('body', 0, 30, 30)[2]]); } return { n, a, z, o }; }, l); assert.equal(r.n, 3); for (const x of r.o) { assert.deepEqual(x.slice(1, 3), r.a, JSON.stringify(r)); assert.equal(x[3], r.z, JSON.stringify(r)); assert.equal(x[0], 2); } }
  assert.deepEqual(p.errors, []); await p.close();
});
test('a zoom that begins with a small move leaves no spot, and gives back one that it took', async () => {
  const p = await show('/m', 390, 700, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await matched(p, ['xday1.dcm', 'xday2.dcm'], 0); await p.evaluate(async () => { await V.set({ match: [] }); await V.set({ tool: 'match' }); await still(); });
  const pinch = (at, by) => p.evaluate(async (at, by) => { const s = V.ask('screen', 0, ...at), a = JSON.stringify(V.state.match?.points ?? null); V.act('down', [0, 1, ...s, 0]); for (let i = 1; i <= by; i++) V.act('move', [0, 1, s[0] + i, s[1], 0, i]); V.act('down', [0, 2, s[0] + 200, s[1] + 200, 0]); V.act('move', [0, 2, s[0] + 230, s[1] + 230, 0, 50]); V.act('up', [0, 1, 60]); V.act('up', [0, 2, 70]); await still(); V.do('fit'); await still(); return [a, JSON.stringify(V.state.match?.points ?? null), words()[0]]; }, at, by);
  for (const by of [0, 1, 4, 30]) { const r = await pinch([200, 200], by); assert.equal(r[1] === '[]' ? 'null' : r[1], 'null'); }
  await p.evaluate(async q => { const s = V.ask('screen', 0, ...q); V.act('down', [0, 1, ...s, 0]); V.act('up', [0, 1, 9]); await still(); }, spine(2)[0]); for (const by of [0, 1, 4, 30]) { const r = await pinch([150, 380], by); assert.equal(r[0], r[1]); assert.match(r[2], /Now one low on the spine/); }
  await p.evaluate(async q => { await V.set({ match: q }); await V.set({ tool: 'match' }); }, spine(2)); for (const by of [0, 1, 30]) { const r = await pinch(spine(2)[1], by); assert.equal(r[0], r[1]); assert.match(r[2], /Matched by your 2 spots to 1 Dec 2026: drawn 7% smaller/); }
  // A spot held while the day changes stays where it was, on its own film.
  const r = await p.evaluate(async q => { const all = async () => { const o = []; for (const n of [0, 1]) { const s = V.shadowRoot.querySelector('.slide'); s.value = n; s.dispatchEvent(new Event('input')); await still(); o.push(JSON.stringify(V.state.match.points)); } return o; }, a = await all(), s = V.ask('screen', 0, ...q); V.act('down', [0, 1, ...s, 0]); V.act('move', [0, 1, s[0] + 9, s[1], 0, 3]); V.act('key', [], 'ArrowUp'); await still(); V.act('move', [0, 1, s[0] + 40, s[1], 0, 9]); V.act('up', [0, 1, 20]); await still(); return [a, await all()]; }, spine(2)[1]); assert.deepEqual(r[1], r[0]); assert.deepEqual(p.errors, []); await p.close();
});
files['xhead.dcm'] = day(2, HOWS[2], { extra: [[0x00200020, 'CS', ['L', 'F']]] }); for (const [n, deg] of [['down', 180], ['right', 90], ['left', -90]]) files[`x${n}.dcm`] = day(3, { deg }, { w: 500, h: 500 }); files['xbare1.dcm'] = day(1, HOWS[1], { mm: '' }); files['xbare2.dcm'] = day(2, HOWS[2], { mm: '' });
test('a film that lies on its side or stands on its head is matched the right way up, also when it was turned by hand', async () => {
  const p = await show('/m'); for (const [n, deg] of [['xdown', 180], ['xright', 90], ['xleft', -90]]) for (const turn of [0, 1, 2, 3]) {
    const r = await p.evaluate(async (l, a, b, turn) => { await V.open(l); await V.set({ layout: 'days' }); await still(); const go = async n => { const s = V.shadowRoot.querySelector('.slide'); s.value = n; s.dispatchEvent(new Event('input')); await still(); }; const tap = async q => { await V.set({ tool: 'match' }); for (const z of q) { const s = V.ask('screen', 0, ...z); V.act('down', [0, 1, ...s, 0]); V.act('up', [0, 1, 9]); await still(); } }; await go(0); await tap(a); await go(1); for (let i = 0; i < turn; i++) V.do('turn'); await still(); await tap(b); const o = []; for (const [n, q] of [[1, b], [0, a]]) { await go(n); o.push([q.map(z => V.ask('screen', 0, ...z)), words()[0]]); } return o; }, ['xday1.dcm', n + '.dcm'], spine(1), [[0, -60], [0, 70]].map(q => { const [x, y] = seenBy({ deg }, ...q); return [x + 250, y + 250]; }), turn);
    for (const i of [0, 1]) for (const j of [0, 1]) assert.ok(Math.abs(r[0][0][i][j] - r[1][0][i][j]) < 0.01, JSON.stringify([n, turn, r])); assert.ok(r[0][0][0][1] < r[0][0][1][1] - 50, 'head up'); assert.match(r[0][1], new RegExp(`same size, tilted ${Math.abs(deg)}°`));
  }
  assert.deepEqual(p.errors, []); await p.close();
});
test('front and side views are never laid on each other, and a match without a scale says so', async () => {
  const p = await show('/m', 1000, 760), r = await p.evaluate(async (l, a) => { await V.open(l); await V.set({ layout: 2 }); await still(); for (const k of [0, 1]) { V.act('focus', [k]); await V.set({ stack: k }); await V.set({ match: a }); await still(); } return V.panes.map(x => x.hud[0].textContent); }, ['xday1.dcm', 'xday2side.dcm'], spine(1)); assert.ok(r.every(t => !/Matched/.test(t)), JSON.stringify(r)); assert.match(r.join(), /1 Dec 2026/); assert.match(r.join(), /2 Dec 2026/);
  await p.evaluate(async (l, a, b) => { await V.open(l); await V.set({ layout: 'days' }); await V.set({ index: 0 }); await still(); await V.set({ match: a }); V.act('key', [], 'ArrowDown'); await still(); await V.set({ match: b }); await still(); }, ['xbare1.dcm', 'xbare2.dcm'], spine(1), spine(2)); assert.match((await text(p))[0], /to 1 Dec 2026: no scale, size not checked, tilted 6°/); assert.deepEqual(p.errors, []); await p.close();
});
test('spots are set with a finger, moved, and refused when they are too close', async () => {
  const p = await show('/m', 390, 700, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await p.evaluate(async l => { await V.open(l); await V.set({ layout: 'days' }); await still(); }, days);
  const tap = (x, y, to) => p.evaluate(async (x, y, to) => { const s = V.ask('screen', 0, x, y), e = to && V.ask('screen', 0, ...to); V.act('down', [0, 5, ...s, 0]); const lens = !V.panes[0].lens.hidden; if (e) V.act('move', [0, 5, ...e, 0, 5]); V.act('up', [0, 5, 100]); await still(); return { lens, m: V.state.match, note: [...V.shadowRoot.querySelectorAll('.flash')].map(e => e.textContent).join() }; }, x, y, to);
  let r = await tap(200, 190); assert.ok(r.lens); assert.equal(r.m.points.length, 1); r = await tap(200, 215); assert.equal(r.m.points.length, 1); assert.match(r.note, /Too close/); r = await tap(202, 320); assert.equal(r.m.points.length, 2); r = await tap(202, 320, [200, 330]); assert.ok(Math.abs(r.m.points[1][1] - 330) < 0.6 && Math.abs(r.m.points[1][0] - 200) < 0.6, JSON.stringify(r.m)); assert.deepEqual(r.m.points[0].map(Math.round), [200, 190]);
  // A third tap elsewhere changes nothing; two fingers zoom and leave no spot; Clear takes the spots away.
  r = await tap(100, 100); assert.equal(r.m.points.length, 2); assert.equal(await p.evaluate(async () => { V.act('do', [], 'wipe'); await still(); return V.state.match; }), null);
  assert.equal(await p.evaluate(async () => { V.act('down', [0, 1, 200, 300, 0]); V.act('down', [0, 2, 400, 600, 0]); V.act('up', [0, 1, 50]); V.act('up', [0, 2, 60]); await still(); return V.state.match?.points.length ?? 0; }), 0); assert.deepEqual(p.errors, []); await p.close();
});

// ---- Adding films ----
files['xbaby3.dcm'] = day(3, HOWS[3], { id: 'B-7', name: 'BABY^OF MEENA', born: '20261130' }); files['xday3side.dcm'] = day(3, {}, { view: 'LL', extra: [[0x0008103E, 'LO', 'Side']] });
const adder = p => p.evaluateHandle(() => V.shadowRoot.querySelector('.add input'));
/** Two films, matched, each with a line on it. */
function matched(p, l, ask) { return p.evaluate(async ([l, a, b, ask]) => {
  await V.open(l); await still(); V.shadowRoot.querySelector('[data-l=days]').click(); await still(); if (ask) { V.shadowRoot.querySelector('.query button').click(); await still(); }
  const go = async n => { const s = V.shadowRoot.querySelector('.slide'); s.value = n; s.dispatchEvent(new Event('input')); await still(); }; for (const [n, q] of [[0, a], [1, b]]) { await go(n); await V.set({ match: q }); await V.set({ tool: 'length' }); const [x, y] = q.map(z => V.ask('screen', 0, ...z)); V.act('down', [0, 1, ...x, 0]); V.act('move', [0, 1, ...y, 0, 9]); V.act('up', [0, 1, 9999]); await still(); }
  await V.set({ window: { center: 1500, width: 2500 } }); return [V.state.layout, V.state.match.points, V.state.measurements.map(x => x.text)];
}, [l, ...l.map(n => spine(+/\d/.exec(n))), ask]); }
const add = (p, l, o = {}) => p.evaluate(async (l, o) => { let error = ''; const r = await V.open(l, { keep: true, ...o }).catch(e => { error = e.message; }); await still(); return { error, n: r?.stacks.length, layout: V.state?.layout, words: V.panes[0].hud[0].textContent, count: V.panes[0].hud[2].textContent, match: V.state?.match, measured: V.state?.measurements.map(x => x.text), say: V.say.hidden }; }, l, o);
const to = (p, n) => p.evaluate(async n => { const s = V.shadowRoot.querySelector('.slide'); s.value = n; s.dispatchEvent(new Event('input')); await still(); return { words: words()[0], window: words()[1], match: V.state.match, measured: V.state.measurements.map(x => x.text) }; }, n);
test('a film added with the button joins the days, and spots, lines and brightness of the others stay', async () => {
  const dir = fs.mkdtempSync('/tmp/add-'), p = await show('/m', 390, 760); assert.equal(await p.evaluate(() => V.shadowRoot.querySelector('.add').hidden), true);
  for (const [first, name] of [[2, 'after'], [0, 'before']]) { // The new film is the latest, then the earliest
    const l = first === 2 ? ['xday1.dcm', 'xday2.dcm'] : ['xday2.dcm', 'xday3.dcm'], more = first === 2 ? 'xday3.dcm' : 'xday1.dcm'; await matched(p, l, 0); const was = [await to(p, 0), await to(p, 1)]; fs.writeFileSync(`${dir}/${name}.dcm`, files[more]);
    assert.equal(await p.evaluate(() => { const r = V.shadowRoot.querySelector('.add').getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && r.right <= innerWidth; }), true); const ready = p.evaluate(() => new Promise(r => V.addEventListener('dicom-ready', r, { once: true })).then(() => still())); await (await adder(p)).uploadFile(`${dir}/${name}.dcm`); await ready;
    const now = await p.evaluate(() => [V.state.layout, words()[0], words()[2], V.state.tool]); assert.equal(now[0], 'days'); assert.match(now[1], first ? /3 Dec 2026/ : /1 Dec 2026/); assert.match(now[1], /Tap a bone high on the spine/); assert.equal(now[2], `${first + 1} / 3`); assert.equal(now[3], 'match');
    const old = first ? [0, 1] : [1, 2]; for (const i of [0, 1]) { const x = await to(p, old[i]); assert.deepEqual(x.match, was[i].match); assert.deepEqual(x.measured, was[i].measured); assert.equal(x.measured.length, 1); assert.equal(x.window, was[i].window); assert.equal(x.words.split('\n').slice(0, 2).join(), was[i].words.split('\n').slice(0, 2).join()); }
    // Only the new film needs its two taps. When it is the earliest, it sets the frame for the others.
    await to(p, first); await p.evaluate(async q => { await V.set({ match: q }); await still(); }, spine(first ? 3 : 1)); assert.match((await to(p, old[1])).words, first ? /to 1 Dec 2026/ : /to 1 Dec 2026/); const g = []; for (const i of [0, 1, 2]) { await to(p, i); await p.evaluate(async () => { await V.set({ window: { center: 1700, width: 3400 } }); await still(); }); g.push(await grays(p)); } assert.ok(apart(g[0], g[1]) < 2 && apart(g[0], g[2]) < 2, `${apart(g[0], g[1])} ${apart(g[0], g[2])}`);
  }
  fs.rmSync(dir, { recursive: true }); assert.deepEqual(p.errors, []); await p.close();
});
test('the word that films are of one patient holds for those that the question named, and never for a film that is added', async () => {
  const p = await show('/m'), was = await matched(p, ['xbaby1.dcm', 'xbaby2.dcm'], 1); assert.equal(was[0], 'days'); let r = await add(p, 'xbaby3.dcm'); assert.equal(r.layout, 'days'); assert.equal(r.count, '2 / 2'); assert.match(r.words, /2 Dec 2026/); assert.match(r.words, /Matched by your 2 spots to 1 Dec 2026/); let q = await notes(p);
  assert.match(q, /Are these 3 films of one patient\? The files do not tell/); assert.ok(q.includes('ID B-7, born 30 Nov 2026. Films of 1 Dec 2026, 2 Dec 2026, 3 Dec 2026'), q); assert.equal(await answer(p, 1), 'days'); assert.equal((await to(p, 1)).words.includes('Matched'), true); assert.equal(await p.evaluate(() => words()[2]), '2 / 2');
  // Asked once more, and yes: the new film is on show, as the one that has no spots yet.
  assert.equal(await pressDays(p), 'days'); assert.equal(await answer(p), 'days'); assert.match(await p.evaluate(() => words().join('|')), /3 Dec 2026.*\n?.*Tap a bone high[^]*3 \/ 3/); r = await to(p, 1); assert.deepEqual(r.match.points, was[1]); assert.deepEqual(r.measured, was[2]);
  // Side by side the two stay on each other.
  await matched(p, ['xbaby1.dcm', 'xbaby2.dcm'], 1); await p.evaluate(async () => { await V.set({ layout: 2 }); await still(); }); r = await add(p, 'xbaby3.dcm'); assert.equal(r.layout, 2); assert.ok(await p.evaluate(() => V.panes.every(x => /Matched/.test(x.hud[0].textContent)))); assert.equal(await notes(p), 'What you added is in the list.'); assert.deepEqual(p.errors, []); await p.close();
});
const ward = (n, id, name, d) => files[n] = day(d, HOWS[1], { id, name, born: '20261130', date: `202612${String(d).padStart(2, '0')}`, extra: [] }); ward('meena1.dcm', 'M-7', 'BABY^OF MEENA', 11); ward('meena2.dcm', 'M-7', 'BABY^OF MEENA', 12); ward('meena3.dcm', 'M-7', 'BABY^OF MEENA', 16); ward('asha1.dcm', 'B20-1', 'BABY^OF ASHA', 13); ward('asha2.dcm', 'B20-2', 'BABY^OF ASHA', 14); ward('asha2b.dcm', 'B20-2', 'BABY^OF ASHA', 15); ward('rita.dcm', 'R-1', 'BABY^OF RITA', 17);
test('a ward: after films of several babies are added the question is about the baby on show and names every film it means', async () => {
  const p = await show('/m'); await p.evaluate(async l => { await V.open(l); await still(); [...V.strip.querySelectorAll('button')].find(b => /MEENA/.test(b.textContent)).click(); await still(); }, ['meena1.dcm', 'meena2.dcm', 'asha1.dcm', 'asha2.dcm']); await pressDays(p); assert.match(await notes(p), /Are these 2 films/); assert.doesNotMatch(await notes(p), /ASHA/); assert.equal(await answer(p), 'days');
  const r = await add(p, ['asha2b.dcm', 'meena3.dcm']); assert.equal(r.layout, 'days'); assert.match(r.words, /MEENA/); let q = await notes(p); assert.match(q, /Are these 3 films/); assert.doesNotMatch(q, /ASHA/); await answer(p); assert.match(await p.evaluate(() => words()[2]), /\/ 3/); const seen = []; for (const i of [0, 1, 2]) seen.push((await to(p, i)).words); assert.ok(seen.every(w => /MEENA/.test(w)));
  // Another baby's film added while a question stands: it is asked again, and nothing else is shown.
  await p.evaluate(async () => { await V.open(['meena1.dcm', 'meena2.dcm']); await still(); }); await pressDays(p); q = await notes(p); await add(p, 'asha1.dcm'); assert.equal(await notes(p), q); assert.match(await p.evaluate(() => words()[0]), /MEENA/); await p.evaluate(async l => { await V.open(l, { keep: true }); await still(); }, ['asha2.dcm', 'asha2b.dcm']);
  // Yes, pressed when another patient's film has been chosen a moment ago: the days are of those named, and drawing comes to an end.
  await p.evaluate(async () => { await V.open(['meena1.dcm', 'meena2.dcm', 'rita.dcm'], { layout: 4 }); await still(); }); await pressDays(p); assert.match(await notes(p), /MEENA/); const n = await p.evaluate(async () => { [...V.strip.querySelectorAll('button')].find(b => !/MEENA/.test(b.textContent) && b.dataset.stack != null).click(); [...V.shadowRoot.querySelectorAll('.query button')][0].click(); const late = new Promise(r => setTimeout(() => r('never still'), 5000)); return await Promise.race([V.idle().then(() => words().join('|')), late]); }); assert.match(n, /MEENA.*\n?[^]*\/ 2/); await p.evaluate(async l => { await V.open(l); await still(); }, ['meena1.dcm', 'asha1.dcm', 'asha2.dcm', 'asha2b.dcm']);
  // The twins' own question tells their numbers apart.
  await p.evaluate(async () => { [...V.strip.querySelectorAll('button')].find(b => /ASHA/.test(b.textContent)).click(); await still(); }); await pressDays(p); q = await notes(p); assert.match(q, /ID B20-1, born 30 Nov 2026. Film of 13 Dec 2026/); assert.match(q, /ID B20-2, born 30 Nov 2026. Films of 14 Dec 2026, 15 Dec 2026/); assert.doesNotMatch(q, /MEENA/); assert.deepEqual(p.errors, []); await p.close();
});
test('a film of another patient, or from the side, stays out of the days', async () => {
  const p = await show('/m'); for (const x of ['xday2other.dcm', 'xday3side.dcm']) { await matched(p, ['xday1.dcm', 'xday2.dcm'], 0); const r = await add(p, x); assert.equal(r.n, 3); assert.equal(r.layout, 'days'); assert.equal(r.count, '2 / 2'); assert.match(r.words, /2 Dec 2026/); assert.match(await notes(p), /not among these days/); assert.match((await to(p, 0)).words, /others to this film/); }
  // Babies whose comparison rests on the user's word, and a film that is surely another child's.
  await matched(p, ['xbaby1.dcm', 'xbaby2.dcm'], 1); const r = await add(p, 'xday2other.dcm'); assert.equal(r.layout, 'days'); assert.equal(r.count, '2 / 2'); assert.match((await to(p, 1)).words, /Matched by your 2 spots/); assert.deepEqual(p.errors, []); await p.close();
});
test('adding what is no film, what is there already, or what cannot be fetched leaves everything as it was', async () => {
  const p = await show('/m'), was = await matched(p, ['xday1.dcm', 'xday2.dcm'], 0), same = r => { assert.equal(r.layout, 'days'); assert.equal(r.count, '2 / 2'); assert.deepEqual(r.match.points, was[1]); assert.deepEqual(r.measured, was[2]); assert.equal(r.say, true); };
  let r = await add(p, 'xday1.dcm'); same(r); assert.equal(r.n, 2); assert.match(await notes(p), /Nothing new was added/); files['page.pdf'] = Buffer.from('%PDF-1.4 '.padEnd(4000, 'x')); r = await add(p, 'page.pdf'); same(r); assert.match(await notes(p), /1 of 1 files is not shown/);
  r = await add(p, ['xday3.dcm', 'http://127.0.0.1:1/none.dcm']); same(r); assert.ok(r.error); assert.match(await notes(p), /Nothing was added/); r = await add(p, 'xday3.dcm'); assert.equal(r.count, '3 / 3');
  // After an opening that failed nothing is there to add to, and nothing of the patient before comes back.
  assert.equal(await p.evaluate(async () => { await V.open('page.pdf').catch(() => { }); return V.shadowRoot.querySelector('.add').hidden; }), true); r = await add(p, 'x.dcm'); assert.equal(r.n, 1); assert.match(r.words, /Phantom Test/); assert.deepEqual(p.errors, []); await p.close();
});
test('a yes holds for films, not for a record: a twin filed under the mother like the first one is asked for, and hidden names leave the question too', async () => {
  const of = (n, d, how, o) => files[n] = day(d, how, { extra: [], ...o }), MA = { id: 'P5', name: 'PATEL^MEENA', born: '19950612' }; of('ma1.dcm', 1, HOWS[1], { ...MA, date: '20261201' }); of('ma2.dcm', 21, HOWS[1], { id: 'P5', name: 'BABY OF MEENA PATEL', born: '20261201', date: '20261202' }); of('ma3.dcm', 22, HOWS[1], { ...MA, date: '20261203' }); const boy = [0x00100040, 'CS', 'M'];
  of('maboy.dcm', 23, HOWS[1], { id: 'P5', name: 'BABY OF MEENA PATEL', born: '20261201', date: '20261202', extra: [boy] }); of('maown.dcm', 24, HOWS[1], { id: 'B7', name: 'BABY OF MEENA PATEL', born: '20261201', date: '20261202', extra: [boy] }); of('maage.dcm', 25, HOWS[1], { ...MA, date: '20261202', extra: [boy, [0x00101010, 'AS', '002D']] }); of('maother.dcm', 26, HOWS[1], { id: 'Z4', name: 'BABY OF ASHA', born: '20261120', date: '20261202', extra: [boy] });
  const p = await show('/m'), was = await matched(p, ['ma1.dcm', 'ma2.dcm'], 1); assert.equal(was[0], 'days'); let r = await add(p, 'ma3.dcm'); assert.equal(r.count, '2 / 2'); const q = await notes(p); assert.match(q, /Are these 3 films/); assert.match(q, /PATEL MEENA, ID P5, born 12 Jun 1995[^.]*\. Films of 1 Dec 2026, 3 Dec 2026/);
  await p.evaluate(async () => { V.setAttribute('hide-patient', ''); await still(); }); assert.doesNotMatch(await notes(p), /MEENA|P5|1995/); assert.match(await notes(p), /Are these 3 films/); await p.evaluate(async () => { V.removeAttribute('hide-patient'); await still(); }); assert.match(await notes(p), /MEENA/);
  assert.equal(await answer(p), 'days'); assert.match(await p.evaluate(() => words()[2]), /3 \/ 3/); assert.deepEqual(p.errors, []); await p.close();
});
test('not sure keeps films apart: two under the mother\'s record are not compared while a baby\'s film leaves it open whose they are', async () => {
  const p = await show('/m'), marks = l => p.evaluate(async ([l, q]) => { for (const [n, k] of l) { [...V.strip.querySelectorAll('button')].filter(b => b.dataset.stack != null)[n].click(); await still(); await V.set({ match: q }); await still(); } }, [l, spine(1)]); await p.evaluate(async () => { await V.open(['ma1.dcm', 'ma2.dcm', 'ma3.dcm'], { layout: 1 }); await still(); });
  assert.notEqual(await pressDays(p), 'days'); assert.match(await notes(p), /Are these 3 films/); assert.notEqual(await answer(p, 1), 'days'); await marks([[0], [1], [2]]); assert.doesNotMatch(await p.evaluate(() => words()[0]), /Matched/); await p.evaluate(async () => { await V.set({ layout: 2 }); await still(); }); assert.ok(await p.evaluate(() => V.panes.every(x => !/Matched/.test(x.hud[0].textContent))));
  // Two of the mother's alone are one patient by the files, until a film of a baby is added: then the comparison closes and the question comes.
  await p.evaluate(async () => { await V.open(['ma1.dcm', 'ma3.dcm'], { layout: 'days' }); await still(); }); assert.equal(await p.evaluate(() => V.state.layout), 'days'); await p.evaluate(async () => { await V.open('ma2.dcm', { keep: true }); await still(); }); assert.notEqual(await p.evaluate(() => V.state.layout), 'days'); assert.match(await notes(p), /Are these 3 films/); assert.equal(await answer(p), 'days'); assert.match(await p.evaluate(() => words()[2]), /3$/); assert.deepEqual(p.errors, []); await p.close();
});
test('a baby boy\'s film, and one that says baby only by its age, keep two films under the mother\'s record apart', async () => {
  const p = await show('/m'); for (const [n, f] of [['boy', 'maboy.dcm'], ['own number', 'maown.dcm'], ['age', 'maage.dcm'], ['another baby', 'maother.dcm']]) {
    await p.evaluate(async f => { await V.open(['ma1.dcm', 'ma3.dcm', f], { layout: 1 }); await still(); }, f); assert.notEqual(await pressDays(p), 'days', n); assert.match(await notes(p), n === 'another baby' ? /Are these 2 films/ : /Are these 3 films/, n);
    await p.evaluate(async f => { await V.open(['ma1.dcm', 'ma3.dcm'], { layout: 'days' }); await still(); await V.open(f, { keep: true }); await still(); }, f); assert.notEqual(await p.evaluate(() => V.state.layout), 'days', n + ' added');
  } assert.deepEqual(p.errors, []); await p.close();
});
test('a grown-up named after the father stays apart from a baby\'s film like any other, and the question says why', async () => {
  const p = await show('/m'), boy = [0x00100040, 'CS', 'M'], of = (n, d, w, o, x = []) => files[n] = day(w, HOWS[1], { ...o, date: `2026120${d}`, extra: x }), DO = { id: 'P5', name: 'MEENA D/O RAMESH PATEL', born: '19950612' }; of('do1.dcm', 1, 31, DO); of('do3.dcm', 3, 32, DO); of('doboy.dcm', 2, 33, { id: 'B7', name: 'BABY OF ASHA', born: '20261201' }, [boy]);
  await p.evaluate(async () => { await V.open(['do1.dcm', 'do3.dcm'], { layout: 'days' }); await still(); }); assert.equal(await p.evaluate(() => V.state.layout), 'days'); await p.evaluate(async () => { await V.open(['do1.dcm', 'do3.dcm', 'doboy.dcm'], { layout: 1 }); await still(); });
  assert.notEqual(await pressDays(p), 'days'); assert.match(await notes(p), /Are these 2 films of one patient\? A baby's film is open, .* could be two babies/); assert.notEqual(await answer(p, 1), 'days'); assert.notEqual(await pressDays(p), 'days'); assert.equal(await answer(p), 'days'); assert.deepEqual(p.errors, []); await p.close();
});
test('nobody can say yes to a film that the box has cut off', async () => {
  const p = await show('/m', 320, 300, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await p.evaluate(async () => { await V.open(['ma1.dcm', 'ma2.dcm', 'ma3.dcm'], { layout: 1 }); await still(); }); await pressDays(p);
  const r = await p.evaluate(async () => { const n = V.shadowRoot.querySelector('.query'), t = n.querySelector('p'), [yes, no] = n.querySelectorAll('button'), o = [t.scrollHeight > t.clientHeight + 4, yes.disabled, no.disabled]; t.scrollTop = 1e4; await new Promise(r => setTimeout(r, 200)); o.push(yes.disabled, yes.textContent); t.scrollTop = 0; await new Promise(r => setTimeout(r, 200)); o.push(yes.disabled); return o; });
  assert.deepEqual(r, [true, true, false, false, 'One patient', false]); assert.deepEqual(p.errors, []); await p.close();
});
test('a phone that is turned, the keyboard and a double tap: the yes to a long list comes within reach and puts no spot on the film', async () => {
  const p = await show('/m', 320, 300, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await p.evaluate(async () => { await V.open(['ma1.dcm', 'ma2.dcm', 'ma3.dcm'], { layout: 1 }); await still(); }); await pressDays(p);
  const yes = () => p.evaluate(() => V.shadowRoot.querySelector('.query button').disabled), top = () => p.evaluate(() => V.shadowRoot.querySelector('.query p').scrollTop); assert.equal(await yes(), true);
  await p.evaluate(() => V.shadowRoot.querySelector('.query p').focus()); const film = await p.evaluate(() => words()[0]); await p.keyboard.press('PageDown'); await new Promise(r => setTimeout(r, 400)); assert.ok(await top() > 0); for (let i = 0; i < 9; i++) await p.keyboard.press('PageDown'); await new Promise(r => setTimeout(r, 400)); assert.equal(await yes(), false); assert.equal(await p.evaluate(() => words()[0]), film);
  assert.equal(await answer(p, 1), 1); await pressDays(p); assert.equal(await yes(), true); await p.setViewport({ width: 390, height: 800, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await new Promise(r => setTimeout(r, 300)); assert.equal(await yes(), false);
  const at = await p.evaluate(() => { const b = V.shadowRoot.querySelector('.query button').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }); await p.touchscreen.tap(...at); await p.touchscreen.tap(...at); await p.evaluate(() => still()); assert.deepEqual(await p.evaluate(() => [V.state.layout, V.state.match?.points?.length ?? 0]), ['days', 0]);
  await new Promise(r => setTimeout(r, 450)); await p.touchscreen.tap(...at); await p.evaluate(() => still()); assert.equal(await p.evaluate(() => V.state.match?.points?.length), 1); assert.deepEqual(p.errors, []); await p.close();
});
test('the question gives a true reason, and says an age that does not go with the birth date', async () => {
  const p = await show('/m'), M = { id: 'P5', name: 'PATEL^MEENA', born: '19950612' }, G = { name: 'SHAH^ANIL', born: '19600203' }, age = a => [[0x00101010, 'AS', a]], f = (n, d, w, o, x = []) => files[n] = day(w, HOWS[1], { ...o, date: `2026120${d}`, extra: x });
  f('gr1.dcm', 1, 41, { ...G, id: 'K9' }); f('gr2.dcm', 2, 42, { ...G, id: 'K9-NEW' }); f('gr3.dcm', 3, 43, { ...G, id: 'K9' }); f('od1.dcm', 1, 44, M, age('2D')); f('od3.dcm', 3, 45, M, age('031Y')); f('odb.dcm', 2, 46, { ...M, born: '20261209' });
  // A grown-up under two numbers: after a yes one more of his films is asked for, and no baby is spoken of.
  await p.evaluate(async () => { await V.open(['gr1.dcm', 'gr2.dcm'], { layout: 1 }); await still(); }); await pressDays(p); assert.equal(await answer(p), 'days'); await p.evaluate(async () => { await V.open('gr3.dcm', { keep: true }); await still(); }); if (!await notes(p)) await pressDays(p); assert.match(await notes(p), /Are these 3 films of one patient\? The files do not tell/);
  // The mother's own film and a newborn's under her record.
  await p.evaluate(async () => { await V.open(['od1.dcm', 'od3.dcm'], { layout: 1 }); await still(); }); assert.notEqual(await pressDays(p), 'days'); assert.match(await notes(p), /2 days old by the file, 31 years by its birth date\. Film of 1 Dec 2026/); assert.equal((await notes(p)).split('by the file').length, 2);
  // With somebody else open the birth date stands behind the name, and the odd age still behind that.
  await p.evaluate(async () => { await V.open(['od1.dcm', 'ma1.dcm', 'ma3.dcm', 'odb.dcm'], { layout: 1 }); await still(); await V.set({ stack: 0 }); await still(); }); assert.match(await p.evaluate(() => words()[0]), /born 12 Jun 1995.*2 days old by the file, 31 years by its birth date/);
  // A birth date after the film may be a baby's: the mother's two stay apart.
  await p.evaluate(async () => { await V.open(['ma1.dcm', 'ma3.dcm', 'odb.dcm'], { layout: 1 }); await still(); }); assert.notEqual(await pressDays(p), 'days'); assert.match(await notes(p), /One of the open films may be a baby's/); assert.notEqual(await answer(p, 1), 'days'); assert.notEqual(await pressDays(p), 'days'); assert.deepEqual(p.errors, []); await p.close();
});
test('a newborn\'s films in one series, told only by an age that changes from film to film, are not the mother\'s; both ages are said', async () => {
  const p = await show('/m'), M = { id: 'P5', name: 'PATEL^MEENA', born: '19950612' }, uid = t => [t, 'UI', '2.25.4711'], f = (n, w, d, a) => files[n] = day(w, HOWS[1], { ...M, date: '20261202', extra: [uid(0x0020000d), uid(0x0020000e), [0x00200013, 'IS', String(w)], [0x00080022, 'DA', d], [0x00101010, 'AS', a]] }); f('se1.dcm', 34, '20261202', '002D'); f('se2.dcm', 35, '20261204', '004D');
  await p.evaluate(async () => { await V.open(['se1.dcm', 'se2.dcm', 'ma1.dcm', 'ma3.dcm'], { layout: 1 }); await still(); }); assert.notEqual(await pressDays(p), 'days'); assert.match(await notes(p), /Are these 4 films/); assert.equal(await answer(p), 'days');
  assert.match(await p.evaluate(async () => { const all = []; for (let i = 0; i < 4; i++) { V.act('slide', [0, i]); await still(); all.push(words()[0]); } return all.join(' '); }), /2 days old by the file, 31 years by its birth date/); assert.deepEqual(p.errors, []); await p.close();
});
test('two films under the mother\'s name alone are compared, and the picture tells her age', async () => {
  const p = await show('/m'); await p.evaluate(async () => { await V.open(['ma1.dcm', 'ma3.dcm'], { layout: 'days' }); await still(); }); assert.equal(await p.evaluate(() => V.state.layout), 'days'); assert.match(await p.evaluate(() => words()[0]), /, 31 years old/); await p.close();
});
test('the engine stops while files are being added: nothing of the earlier patient stays, and the viewer asks for the files again', async () => {
  const p = await show('/m'); const r = await p.evaluate(async () => { await V.open(['xday1.dcm', 'xday2.dcm'], { layout: 'days' }); await V.set({ tool: 'length' }); await still(); V.act('down', [0, 1, 300, 300, 0]); V.act('move', [0, 1, 300, 420, 0, 5]); V.act('up', [0, 1, 9]); await still(); const o = [V.state.measurements.length], d = V.desk, a = d.ask;
    d.ask = function (what, ...r) { const p = a.call(this, what, ...r); if (what === 'load') d.w.onerror({}); return p; }; o.push(await V.open('meena1.dcm', { keep: true }).then(() => 'added', e => e.message)); d.ask = a; await still(); o.push(V.strip.querySelectorAll('button').length, V.state?.measurements?.length ?? 0); await V.open('meena1.dcm', { keep: true }); await still(); o.push(V.state.measurements.length, words()[0]); return o; });
  assert.equal(r[0], 1); assert.match(r[1], /open all of them again/); assert.deepEqual(r.slice(2, 5), [0, 0, 0]); assert.match(r[5], /MEENA/); assert.deepEqual(p.errors, []); await p.close();
});
test('a finger on the end of a line does nothing to the next film, words stay on the slider, and a new engine starts anew', async () => {
  const p = await show('/m', 390, 700, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); const r = await p.evaluate(async () => { const o = {}, t = () => V.state.measurements.map(m => m.text).join(), draw = (y0, y1) => { V.act('down', [0, 1, 300, y0, 0]); V.act('move', [0, 1, 300, y1, 0, 5]); V.act('up', [0, 1, 9]); };
    await V.open(['xday1.dcm', 'xday2.dcm'], { layout: 'days' }); await V.set({ tool: 'length' }); await still(); draw(500, 700); await still(); o.a = t(); V.act('slide', [0, 1]); await still(); draw(520, 600); await still(); o.b = t(); V.act('slide', [0, 0]); await still(); const [x, y] = V.ask('screen', 0, ...V.state.measurements[0].points[1]); V.act('down', [0, 3, x, y, 0]); V.act('slide', [0, 1]); await still(); V.act('move', [0, 3, x + 40, y + 60, 0, 30]); V.act('cancel', [0, 3]); await still(); o.b2 = t(); V.act('slide', [0, 0]); await still(); o.a2 = t();
    const el = V.panes[0].el, ev = (t, c) => c.dispatchEvent(new PointerEvent(t, { pointerId: 9, clientX: 200, clientY: 300, bubbles: true, pointerType: 'touch' })), on = () => el.classList.contains('held'); ev('pointerdown', V.panes[0].slide); o.slide = on(); ev('pointerup', V.panes[0].slide); await V.set({ tool: 'scroll' }); ev('pointerdown', el); o.scroll = on(); ev('pointerup', el); await V.set({ tool: 'pan' }); ev('pointerdown', el); o.pan = on(); ev('pointerup', el); o.up = on();
    V.desk.w.onerror({}); await V.open('meena1.dcm', { keep: true }); await still(); o.anew = [V.strip.querySelectorAll('button').length, t(), words()[0]]; return o; });
  assert.match(r.a, /mm/); assert.notEqual(r.a, r.b); assert.equal(r.b2, r.b); assert.equal(r.a2, r.a); assert.deepEqual([r.slide, r.scroll, r.pan, r.up], [false, false, true, false]); assert.ok(r.anew[0] < 2 && r.anew[1] === '' && /MEENA/.test(r.anew[2]), JSON.stringify(r.anew)); assert.deepEqual(p.errors, []); await p.close();
});
test('a zoom that begins on the end of a line, or a finger that the phone takes away, leaves the line as it was', async () => {
  const p = await show('/m', 390, 700, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); const r = await p.evaluate(async () => { await V.open('xday1.dcm'); await V.set({ tool: 'length' }); await still(); const o = [], t = () => V.state.measurements.map(m => m.text).join(); V.act('down', [0, 1, 300, 500, 0]); V.act('move', [0, 1, 300, 700, 0, 5]); V.act('up', [0, 1, 9]); await still(); o.push(t());
    V.act('down', [0, 1, 304, 700, 0]); V.act('move', [0, 1, 304, 730, 0, 20]); V.act('down', [0, 2, 500, 400, 0]); V.act('move', [0, 2, 560, 340, 0, 30]); V.act('up', [0, 2, 40]); V.act('up', [0, 1, 41]); await still(); o.push(t()); const [x, y] = V.ask('screen', 0, ...V.state.measurements[0].points[1]); V.act('down', [0, 3, x, y, 0]); V.act('move', [0, 3, x, y - 90, 0, 50]); V.act('cancel', [0, 3]); await still(); o.push(t()); return o; });
  assert.match(r[0], /mm/); assert.equal(r[1], r[0]); assert.equal(r[2], r[0]); assert.deepEqual(p.errors, []); await p.close();
});
test('a third finger, a finger that the phone takes away, or another film under a finger leaves no spot and no line', async () => {
  const p = await show('/m', 390, 700, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await matched(p, ['xday1.dcm', 'xday2.dcm'], 0); const r = await p.evaluate(async q => {
    const o = [], pts = () => V.state.match?.points.length ?? 0; await V.set({ match: [] }); await V.set({ tool: 'match' }); await still(); const s = V.ask('screen', 0, ...q[0]); V.act('down', [0, 1, ...s, 0]); V.act('up', [0, 1, 5]); await still(); o.push(pts());
    V.act('down', [0, 1, 200, 500, 0]); V.act('down', [0, 2, 400, 700, 0]); V.act('down', [0, 3, 300, 900, 0]); V.act('move', [0, 3, 310, 900, 0, 9]); V.act('up', [0, 3, 9]); V.act('up', [0, 1, 9]); V.act('up', [0, 2, 9]); await still(); o.push(pts());
    const cv = V.panes[0].el, ev = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { pointerId: 7, clientX: cv.getBoundingClientRect().left + x, clientY: cv.getBoundingClientRect().top + y, bubbles: true, pointerType: 'touch' })); ev('pointerdown', 150, 350); ev('pointermove', 152, 352); ev('pointercancel', 152, 352); await still(); o.push(pts(), V.panes[0].lens.hidden);
    await V.set({ tool: 'length' }); const n = V.state.measurements.length; ev('pointerdown', 100, 200); ev('pointermove', 180, 300); ev('pointercancel', 180, 300); await still(); o.push(V.state.measurements.length - n); return o;
  }, spine(2)); assert.deepEqual(r, [1, 1, 1, true, 0]); assert.deepEqual(p.errors, []); await p.close();
});
test('files added: turned and mirrored films stay so, one brightness in two places stays, and a CT stays on its slice and point', async () => {
  const p = await show('/m'), half = cts.filter((x, i) => i % 2 === 0), rest = cts.filter((x, i) => i % 2); const r = await p.evaluate(async (half, rest) => { const o = {};
    await V.open(['xday1.dcm', 'xday2.dcm'], { layout: 2 }); await still(); V.act('focus', [0]); V.do('turn'); V.do('flip'); await still(); const look = () => V.panes.map((x, k) => { V.act('focus', [k]); return [V.state.stack, V.state.turn, V.state.flip].join(); }); o.a = look(); await V.open('xday3.dcm', { keep: true }); await still(); o.b = look();
    await V.open(half, { layout: 1 }); await V.set({ index: 5 }); await still(); const z = () => V.ask('body', 0, 30, 30)[2]; o.z = z(); await V.open(rest, { keep: true }); await still(); o.zz = z(); o.n = V.strip.hidden;
    await V.set({ layout: 'planes' }); await V.set({ point: [10, 12, 21] }); await still(); o.q = V.state.point; await V.open('x.dcm', { keep: true }); await still(); o.p = V.state.point; return o; }, half, rest);
  assert.deepEqual(r.b, r.a); assert.equal(r.zz, r.z); assert.ok(Math.abs(r.q[2] - 21) < 2 && r.p.every((x, i) => Math.abs(x - r.q[i]) < 1e-6), JSON.stringify(r)); assert.deepEqual(p.errors, []); await p.close();
});
test('files added to a CT: the view, lines and a scale set by hand stay with their slices', async () => {
  const p = await show('/m'), half = cts.filter((x, i) => i % 2 === 0), rest = cts.filter((x, i) => i % 2); const r = await p.evaluate(async (half, rest) => {
    await V.open(half, { layout: 1 }); await V.set({ index: 5 }); await V.set({ tool: 'length' }); const draw = async () => { V.act('down', [0, 1, 300, 300, 0]); V.act('move', [0, 1, 420, 300, 0, 9]); V.act('up', [0, 1, 9999]); await still(); }; await still(); await draw(); V.act('calibrate', [77]); await still();
    const at = () => ({ z: V.ask('body', 0, 30, 30)[2], m: V.state.measurements.map(x => x.text), i: V.state.index }), a = at(); await V.open(rest, { keep: true }); await still(); const z = async z => { for (let i = 0; i < 40; i++) { await V.set({ index: i }); await still(); if (Math.abs(V.ask('body', 0, 30, 30)[2] - z) < 1e-6) return at(); } }; const b = await z(a.z);
    await V.set({ layout: 'planes' }); await still(); const planes = V.panes.length; await V.open('x.dcm', { keep: true }); await still(); return { a, b, planes, after: [V.state.layout, V.panes.length, V.strip.querySelectorAll('button').length] };
  }, half, rest);
  assert.match(r.a.m[0], /^77\.0 mm/); assert.deepEqual(r.b.m, r.a.m); assert.notEqual(r.b.i, r.a.i); assert.equal(r.planes, 3); assert.deepEqual(r.after, ['planes', 3, 2]); assert.deepEqual(p.errors, []); await p.close();
});

// ---- Round 7 ----
test('a series with a left and a right film is not named after one side', async () => {
  const p = await show('/m', 1000, 700), old = [[0x00200060, 'CS', 'R']], l = [shot('sl.dcm', { desc: 'Hand', view: 'AP', side: 'L', more: old }), shot('sr.dcm', { desc: 'Hand', view: 'AP', side: 'R', more: old }, 1), shot('sf.dcm', { desc: 'Foot', view: 'AP', series: 2 })];
  assert.deepEqual(await p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); return [...V.strip.querySelectorAll('b')].map(b => b.textContent); }, l), ['Hand AP', 'Foot AP']); await p.close();
});
test('the list shows a long name whole and the day on a line of its own', async () => {
  for (const [w, h] of [[1000, 700], [390, 700]]) { const p = await show('/m', w, h), l = [1, 2, 3].map(d => shot(`long${d}.dcm`, { desc: 'CHEST AND ABDOMEN AP PORTABLE NICU', view: 'AP', study: d, date: '2026120' + d, at: '0900' }));
    const r = await p.evaluate(async l => { await V.open(l, { layout: 1 }); await still(); return [...V.strip.querySelectorAll('button')].map(e => { const b = e.querySelector('b'), q = b.getBoundingClientRect(), o = e.getBoundingClientRect(); return [b.textContent, b.scrollHeight <= b.clientHeight && q.bottom <= o.bottom && q.right <= o.right]; }); }, l); assert.deepEqual(r, [1, 2, 3].map(d => [`CHEST AND ABDOMEN AP PORTABLE NICU\n${d} Dec 2026`, true])); await p.close(); }
});
test('colour pictures keep silent about brightness, and in a low place the word about it stays', async () => {
  files['colour.dcm'] = dicom([[0x00080060, 'CS', 'US'], [0x0020000E, 'UI', '2.25.93'], [0x00280002, 'US', 3], [0x00280004, 'CS', 'RGB'], [0x00280006, 'US', 0], [0x00280010, 'US', 40], [0x00280011, 'US', 40], [0x00280100, 'US', 8], [0x00280101, 'US', 8], [0x00280102, 'US', 7], [0x00280103, 'US', 0], [0x00281050, 'DS', '100'], [0x00281051, 'DS', '50'], [0x7FE00010, 'OB', new Uint8Array(4800).map((_, i) => i % 256)]], { sop: '2.25.931' });
  const p = await show('/m', 390, 760), r = await p.evaluate(async l => { await V.open('colour.dcm', { layout: 1 }); await still(); const a = words()[0]; await V.open(l, { layout: 6 }); await still(); const q = V.panes[0].hud[0]; return [a, V.panes[0].el.offsetHeight < 250, q.textContent, q.offsetHeight > 0]; }, ['own1.dcm', ...[1, 2, 3].map(k => shot(`low${k}.dcm`, { series: k }))]);
  assert.doesNotMatch(r[0], /brightness/); assert.equal(r[1], true); assert.match(r[2], /Not the file's own brightness/); assert.equal(r[3], true); await p.close();
});
test('a page written from right to left does not turn the words round', async () => {
  const p = await show('/m', 1000, 700), r = await p.evaluate(async l => { document.documentElement.dir = 'rtl'; document.body.style.cssText = 'letter-spacing:5px;text-transform:uppercase;word-spacing:9px'; await V.open(l, { layout: 1 }); await still(); const c = getComputedStyle(V.panes[0].hud[0]); return [c.direction, c.letterSpacing, c.textTransform, c.wordSpacing]; }, [shot('rtl.dcm', {})]); assert.deepEqual(r, ['ltr', 'normal', 'none', '0px']); await p.close();
});
test('a file with fewer pictures than it says tells how many are missing, a whole one keeps silent', async () => {
  const loop = (n, says, uid) => dicom([[0x00080060, 'CS', 'US'], [0x0020000E, 'UI', '2.25.94' + uid], ...(says == null ? [] : [[0x00280008, 'IS', says]]), [0x00280002, 'US', 1], [0x00280004, 'CS', 'MONOCHROME2'], [0x00280010, 'US', 40], [0x00280011, 'US', 40], [0x00280100, 'US', 8], [0x00280101, 'US', 8], [0x00280102, 'US', 7], [0x00280103, 'US', 0], [0x7FE00010, 'OB', new Uint8Array(1600 * n).map((_, i) => i % 251)]], { sop: '2.25.941' + uid });
  files['cutloop.dcm'] = loop(12, '20', 1); files['loop.dcm'] = loop(12, '12', 2); files['nocount.dcm'] = loop(1, null, 3); files['zero.dcm'] = loop(1, '0', 4);
  // A video: 450 pictures in one piece of a kind that is not supported. It is whole, and only that may be said.
  const head = dicom([[0x00080060, 'CS', 'ES'], [0x0020000E, 'UI', '2.25.945'], [0x00280002, 'US', 3], [0x00280004, 'CS', 'YBR_PARTIAL_420'], [0x00280008, 'IS', '450'], [0x00280010, 'US', 40], [0x00280011, 'US', 40], [0x00280100, 'US', 8], [0x00280101, 'US', 8], [0x00280102, 'US', 7], [0x00280103, 'US', 0]], { sop: '2.25.9415', syntax: '1.2.840.10008.1.2.4.102' });
  files['video.dcm'] = Buffer.concat([head, Buffer.from('e07f10004f420000fffffffffeff00e000000000feff00e064000000', 'hex'), Buffer.alloc(100, 7), Buffer.from('feffdde000000000', 'hex')]);
  const p = await show('/m'), r = await p.evaluate(async l => { const o = []; for (const f of l) { const r = await V.open(f, { layout: 1 }); await still(); o.push([r.stacks[0].count, r.problems, V.shadowRoot.querySelector('.flash')?.textContent.match(/\d+ of \d+ [^.]*missing|not shown/)?.[0] || '']); } return o; }, ['cutloop.dcm', 'loop.dcm', 'nocount.dcm', 'zero.dcm', ['cutloop.dcm', 'junk.txt'], 'video.dcm']);
  const say = '8 of 20 pictures of this file are missing'; assert.deepEqual(r.slice(0, 4), [[12, [['cutloop.dcm', say + '.', 'partly shown']], say], [12, [], ''], [1, [], ''], [1, [], '']]); assert.deepEqual([r[4][1].length, r[4][2]], [2, 'not shown']); assert.deepEqual(r[5].slice(1), [[], '']); await p.close();
});
test('the notice of a cut film loop stays when a page adds files, and goes with the next patient', async () => {
  const p = await show('/m'), note = () => p.evaluate(() => V.shadowRoot.querySelector('.flash')?.textContent || ''); await p.evaluate(async () => { await V.open('cutloop.dcm'); await still(); }); assert.match(await note(), /pictures of this file are missing/);
  await p.evaluate(async () => { await V.open('x.dcm', { keep: true }); await still(); }); assert.match(await note(), /pictures of this file are missing/); await p.evaluate(async () => { await V.open('cutloop.dcm', { keep: true }); await still(); }); assert.equal((await note()).match(/are missing/g)?.length, 1); await p.evaluate(async () => { await V.open('x.dcm'); await still(); }); assert.equal(await note(), ''); await p.close();
});
test('the day that de-identifying writes is not told as the day of a picture', async () => {
  const src = D.openSync(files[shot('clean0.dcm', { mod: 'OT', date: '20261201', at: null })]).edit({ ContentDate: '20261203', ContentTime: '100000' }), clean = D.openSync(src).deidentify({ key: 'a secret of 16 letters or more', keep: ['StudyDate'] }).bytes;
  files['copy.dcm'] = src; files['clean.dcm'] = clean; assert.equal(D.openSync(clean).text('ContentDate'), '20000101');
  const p = await show('/m'), r = await p.evaluate(async () => { const o = []; for (const f of ['copy.dcm', 'clean.dcm']) { await V.open(f, { layout: 1 }); await still(); o.push(words()[0]); } return o; }); assert.match(r[0], /Study 1 Dec 2026, picture made 3 Dec 2026 10:00/); assert.match(r[1], /Study 1 Dec 2026/); assert.doesNotMatch(r[1], /2000|made/); await p.close();
});
test('of many files only the beginnings are read to sort them, and all comes out as from whole files', async () => {
  const p = await show('/m?noworker'), base = ct({ count: 12, size: 320, uid: '96' }), l = base.map((b, i) => { files[`far${i}.dcm`] = b; return `far${i}.dcm`; });
  // One slice cut short, one with something behind its pixels, one with a header longer than the piece, one twice, and one of the same number that differs in a single far pixel.
  files['far3.dcm'] = base[3].subarray(0, base[3].length - 5000); files['far4.dcm'] = Buffer.concat([base[4], Buffer.from('fcfffcff4f42000002000000', 'hex'), Buffer.alloc(2)]);
  files['far5.dcm'] = ct({ count: 12, size: 320, uid: '96', extra: [[0x00091001, 'OB', new Uint8Array(40000)]] })[5]; files['twin.dcm'] = base[6]; const near = files['near.dcm'] = base[7].slice(); near[near.length - 99] ^= 1;
  const r = await p.evaluate(async l => {
    const real = Blob.prototype.arrayBuffer; let read = []; Blob.prototype.arrayBuffer = function () { read.push(this.size); return real.call(this); };
    const got = async list => { read = []; const r = await V.open(list, { layout: 1 }); await still(); const o = []; for (let i = 0; i < r.stacks[0].count; i++) { await V.set({ index: i }); await still(); o.push([words().join('|'), pixels().data.reduce((a, v, i) => (a * 31 + v) | 0, 7)]); } return { count: r.stacks.reduce((n, x) => n + x.count, 0), o }; };
    const all = await (async () => { read = []; await V.open(l, { layout: 1 }); const n = [...read]; await still(); return n; })(), many = await got([...l, 'twin.dcm']), extra = await got([...l, 'near.dcm']);
    // A single file is always read whole. So the same files one after the other are what the others must equal.
    let u; await V.open(l[0], { layout: 1 }); for (const n of l.slice(1)) u = await V.open(n, { layout: 1, keep: true }); await still(); const o = []; for (let i = 0; i < u.stacks[0].count; i++) { await V.set({ index: i }); await still(); o.push([words().join('|'), pixels().data.reduce((a, v, i) => (a * 31 + v) | 0, 7)]); }
    Blob.prototype.arrayBuffer = real; return { all, many, extra: extra.count, one: o };
  }, l);
  assert.equal(r.all.filter(n => n === 32776).length, 12); assert.ok(r.all.filter(n => n > 32776).length <= 5, String(r.all)); assert.equal(r.many.count, 12); assert.equal(r.extra, 13); assert.deepEqual(r.many.o, r.one); assert.match(r.many.o.map(x => x[0]).join(), /cut short/); await p.close();
});
test('a file that changes after its beginning was read is not shown as something else', async () => {
  const p = await show('/m?noworker'), l = ct({ count: 6, size: 320, uid: '97' }).map((b, i) => { files[`chg${i}.dcm`] = b; return `chg${i}.dcm`; });
  const r = await p.evaluate(async l => { const real = Blob.prototype.arrayBuffer; Blob.prototype.arrayBuffer = async function () { const b = await real.call(this); if (this.size > 32776) new Uint8Array(b)[400] ^= 1; return b; }; await V.open(l, { layout: 1 }).catch(() => { }); await still(); Blob.prototype.arrayBuffer = real; return [words().join('|'), pixels().data.some((v, i) => i % 4 < 3 && v)]; }, l); assert.match(r[0], /Sizes do not agree/); assert.equal(r[1], false); await p.close();
});
