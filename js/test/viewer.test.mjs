// Drives <dicom-viewer> in a real browser with made-up files.
// Needs puppeteer-core and a Chromium: CHROME=/path/to/chrome node --test js/test/viewer.test.mjs
import test, { after, before } from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import fs from 'node:fs';
import puppeteer from 'puppeteer-core'; import * as D from '../dist/index.js'; import { xray, ct, dicom } from './samples.mjs';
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
