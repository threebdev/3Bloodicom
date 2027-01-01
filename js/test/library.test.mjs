// node --test js/test/     Uses made-up files only. Build first: see README.
import test from 'node:test'; import assert from 'node:assert/strict'; import zlib from 'node:zlib';
import * as D from '../dist/index.js'; import { dicom, elements, xray, ct, tissue, join, zip } from './samples.mjs';
await D.load();
const small = (extra = [], o = {}) => dicom([[0x00280002, 'US', 1], [0x00280004, 'CS', 'MONOCHROME2'], [0x00280010, 'US', 4], [0x00280011, 'US', 6], [0x00280100, 'US', 16], [0x00280101, 'US', 12], [0x00280102, 'US', 11], [0x00280103, 'US', 0], [0x7FE00010, 'OW', new Uint8Array(Uint16Array.from({ length: 24 }, (_, i) => i * 170).buffer)], ...extra], o);
const code = c => e => e instanceof D.DicomError && e.code === c;
/** Undo a PNG: enough for the filters our writer uses. */
function unpng(b) {
  const dv = new DataView(b.buffer, b.byteOffset); let at = 8, w, h, bits, type, idat = [], phys;
  while (at < b.length) { const n = dv.getUint32(at), k = String.fromCharCode(...b.subarray(at + 4, at + 8)), d = b.subarray(at + 8, at + 8 + n); if (k === 'IHDR') { w = dv.getUint32(at + 8); h = dv.getUint32(at + 12); bits = d[8]; type = d[9]; } if (k === 'IDAT') idat.push(d); if (k === 'pHYs') phys = dv.getUint32(at + 8); assert.equal(dv.getUint32(at + 8 + n), zlib.crc32(b.subarray(at + 4, at + 8 + n)), 'checksum of ' + k); at += 12 + n; }
  const bpp = (type === 2 ? 3 : 1) * bits / 8, line = w * bpp, z = zlib.inflateSync(join(idat)), out = new Uint8Array(line * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < line; x++) { const f = z[y * (line + 1)], A = x >= bpp ? out[y * line + x - bpp] : 0, B = y ? out[(y - 1) * line + x] : 0, C = y && x >= bpp ? out[(y - 1) * line + x - bpp] : 0, p = A + B - C, pa = Math.abs(p - A), pb = Math.abs(p - B), pc = Math.abs(p - C); out[y * line + x] = z[y * (line + 1) + 1 + x] + [0, A, B, A + B >> 1, pa <= pb && pa <= pc ? A : pb <= pc ? B : C][f]; }
  return { w, h, bits, type, phys, data: out };
}

test('reads tags in their natural form', async () => {
  const f = await D.open(small([[0x00100010, 'PN', 'Doe^Jane'], [0x00180050, 'DS', '2.50'], [0x00080005, 'CS', 'ISO_IR 192'], [0x00081030, 'LO', 'Größe 手'], [0x00081140, 'SQ', [[[0x00081155, 'UI', '2.25.9']], [[0x00081155, 'UI', '2.25.10']]]], [0x00091001, 'LO', 'x']]));
  assert.equal(f.text('PatientName'), 'Doe^Jane'); assert.equal(f.get('SliceThickness'), 2.5); assert.equal(f.get('00181164'), undefined); assert.equal(f.text('StudyDescription'), 'Größe 手');
  assert.equal(f.get('Rows'), 4); assert.equal(f.get('0028,0011'), 6); assert.equal(f.get('ReferencedImageSequence')[1].text('ReferencedSOPInstanceUID'), '2.25.10');
  assert.equal(f.toObject().ReferencedImageSequence.length, 2); assert.equal(D.keyword('00100010'), 'PatientName'); assert.equal(D.tagNumber('PatientName'), 0x00100010);
  assert.throws(() => f.get('NoSuchName'), code('no-such-tag')); assert.ok(f.tags().some(t => t.keyword === 'ReferencedSOPInstanceUID' && t.depth === 1));
});
test('empty tags are null, missing tags are undefined', async () => {
  const f = await D.open(small([[0x00080008, 'CS', ''], [0x00180050, 'DS', ''], [0x00280034, 'IS', ''], [0x00280106, 'US', new Uint8Array(0)]]));
  assert.deepEqual([f.get('ImageType'), f.get('SliceThickness'), f.get('SmallestImagePixelValue'), f.get('PixelSpacing')], ['', null, null, undefined]);
});
test('pixels, real values and refusals', async () => {
  const f = await D.open(small([[0x00281052, 'DS', '-1024'], [0x00281053, 'DS', '2']])); const p = f.pixels();
  assert.deepEqual([p.width, p.height, p.channels, p.data[23]], [6, 4, 1, 3910]); assert.equal(f.realValues(100), -824); assert.deepEqual(f.realValues([0, 1]), [-1024, -1022]);
  assert.throws(() => f.pixels(1), code('no-such-frame')); await assert.rejects(D.open(new Uint8Array(500)), code('not-dicom'));
  const none = await D.open(dicom([[0x00100010, 'PN', 'A']])); assert.equal(none.hasPicture, false); assert.throws(() => none.pixels(), code('no-picture'));
  await assert.rejects(D.open('http://x/y.dcm'), TypeError);
});
test('lengths say what they rest on', async () => {
  const of = async e => (await D.open(small(e)));
  let f = await of([[0x00280030, 'DS', ['0.5', '0.25']]]); assert.equal(f.scale().source, 'unstated'); assert.equal(f.measure([0, 0], [4, 0]).mm, 1); assert.equal(f.measure([0, 0], [0, 4]).mm, 2);
  f = await of([[0x00181164, 'DS', ['0.2', '0.2']]]); assert.equal(f.scale().source, 'detector'); assert.equal(f.measure([0, 0], [3, 4]).mm.toFixed(6), '1.000000');
  f = await of([]); assert.equal(f.scale().source, 'none'); assert.equal(f.measure([0, 0], [3, 4]).mm, null); assert.equal(f.measure([0, 0], [3, 4]).pixels, 5);
  f = await of([[0x00280030, 'DS', ['0.1', '0.1']], [0x00181164, 'DS', ['0.2', '0.2']]]); assert.equal(f.scale().source, 'corrected'); assert.equal(f.scale().row, 0.1);
});
test('ultrasound: only areas in centimetres give lengths', async () => {
  const area = (unit, x0, x1) => [[0x00186018, 'UL', new Uint8Array(new Uint32Array([x0]).buffer)], [0x0018601A, 'UL', new Uint8Array(new Uint32Array([0]).buffer)], [0x0018601C, 'UL', new Uint8Array(new Uint32Array([x1]).buffer)], [0x0018601E, 'UL', new Uint8Array(new Uint32Array([3]).buffer)], [0x00186024, 'US', unit], [0x00186026, 'US', 3], [0x0018602C, 'FD', 0.01], [0x0018602E, 'FD', 0.01]];
  const us = (...l) => D.open(small([[0x00080060, 'CS', 'US'], [0x00280030, 'DS', ['1', '1']], [0x00186011, 'SQ', l]]));
  let f = await us(area(3, 0, 5)); assert.equal(f.scale().source, 'regions'); assert.equal(f.measure([0, 1], [5, 1]).mm.toFixed(6), '0.500000');
  // M-mode: time runs across (unit 4 is seconds). Pixel Spacing must not turn that into a length.
  f = await us(area(4, 0, 5)); assert.equal(f.measure([0, 1], [5, 1]).mm, null); assert.match(f.measure([0, 1], [5, 1]).note, /Outside/);
  f = await us(area(3, 0, 2), area(4, 3, 5)); assert.equal(f.measure([0, 1], [2, 1]).mm.toFixed(6), '0.200000'); assert.equal(f.measure([3, 1], [5, 1]).mm, null); assert.equal(f.measure([0, 1], [5, 1]).mm, null);
  f = await D.open(small([[0x00080060, 'CS', 'US'], [0x00280030, 'DS', ['1', '1']]])); assert.equal(f.measure([0, 1], [5, 1]).mm, 5);
});
test('a file has no more frames than its bytes can hold', async () => {
  const lots = await D.open(small([[0x00280008, 'IS', '2000000000']])); assert.equal(lots.frames, 1); assert.equal(D.stacks([lots])[0].slices.length, 1); assert.throws(() => lots.pixels(1), code('no-such-frame'));
  const px = new Uint8Array(6 * 4 * 2 * 3), of = (n, k) => D.openSync(dicom([[0x00280002, 'US', 1], [0x00280004, 'CS', 'MONOCHROME2'], [0x00280008, 'IS', String(n)], [0x00280010, 'US', 4], [0x00280011, 'US', 6], [0x00280100, 'US', 16], [0x00280101, 'US', 12], [0x00280102, 'US', 11], [0x00280103, 'US', 0], [0x7FE00010, 'OW', px.subarray(0, k)]]));
  assert.equal(of(3, 144).frames, 3); assert.equal(of(2, 144).frames, 2); assert.equal(of(9, 144).frames, 3); assert.equal(of(3, 100).frames, 3); assert.equal(of(3, 96).frames, 2);
});
test('the picture on file and the picture on screen are the same', async () => {
  const f = await D.open(xray({ width: 301, height: 203 })), W = 301, H = 203, w = f.windows()[0];
  const paint = await D.Painter.create(f), same = paint.draw({ matrix: [1, 0, 0, 0, 1, 0], width: W, height: H, window: w }), r = f.render(0, { window: w }), png = unpng(f.toPNG(0, { window: w }));
  assert.deepEqual([r.width, r.height, png.w, png.h, png.bits, png.type], [W, H, W, H, 8, 0]); assert.equal(png.phys, Math.round(1000 / 0.15));
  let off = 0, off2 = 0; for (let i = 0; i < W * H; i++) { if (r.data[4 * i] !== png.data[i]) off++; if (same[4 * i] !== png.data[i]) off2++; } assert.equal(off, 0); assert.equal(off2, 0);
  // MONOCHROME1: more X-rays must come out darker once inverted by the file's own rule.
  const px = f.pixels().data; let hi = 0, lo = 0; for (let i = 0; i < px.length; i++) { if (px[i] > px[hi]) hi = i; if (px[i] < px[lo]) lo = i; } assert.ok(png.data[hi] < png.data[lo]);
});
test('colour pictures are drawn, and drawn right', async () => {
  const w = 6, h = 4, px = Uint8Array.from({ length: w * h * 3 }, (_, i) => i * 37 & 255), head = ph => [[0x00280002, 'US', 3], [0x00280004, 'CS', ph], [0x00280006, 'US', 0], [0x00280010, 'US', h], [0x00280011, 'US', w], [0x00280100, 'US', 8], [0x00280101, 'US', 8], [0x00280102, 'US', 7], [0x00280103, 'US', 0], [0x7FE00010, 'OW', px]];
  const f = await D.open(dicom(head('RGB'))), p = new D.Painter(f), want = (x, y) => [...px.subarray((y * w + x) * 3, (y * w + x) * 3 + 3), 255];
  const flat = p.draw({ matrix: [1, 0, 0, 0, 1, 0], width: w, height: h }), turned = [...flat]; assert.deepEqual(turned.slice(0, 4), want(0, 0));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) assert.deepEqual(turned.slice((y * w + x) * 4, (y * w + x) * 4 + 4), want(x, y));
  const q = [...p.draw({ matrix: [0, 1, 0, -1, 0, h], width: h, height: w, overlays: true })]; for (let y = 0; y < w; y++) for (let x = 0; x < h; x++) assert.deepEqual(q.slice((y * h + x) * 4, (y * h + x) * 4 + 4), want(y, h - 1 - x));
  assert.equal(p.value(1, 1), null); p.close?.();
});
test('turn and mirror in exports', async () => {
  const f = await D.open(xray({ width: 60, height: 40 })), o = f.render(0), at = (r, x, y) => r.data[4 * (y * r.width + x)];
  for (const turn of [0, 90, 180, 270]) for (const flip of [false, true]) {
    const r = f.render(0, { turn, flip }); let bad = 0;
    for (let y = 0; y < 40; y++) for (let x = 0; x < 60; x++) { const a = flip ? 59 - x : x, [u, v] = { 0: [a, y], 90: [39 - y, a], 180: [59 - a, 39 - y], 270: [y, 59 - a] }[turn]; if (at(r, u, v) !== at(o, x, y)) bad++; }
    assert.equal(bad, 0, `turn ${turn} flip ${flip}`);
  }
});
test('16-bit PNG and JPEG', async () => {
  const f = await D.open(xray({ width: 200, height: 100 })), p = unpng(f.toPNG(0, { bits: 16 })); assert.equal(p.bits, 16); assert.ok(new Set(new Uint16Array(p.data.buffer)).size > 1000);
  const j = f.toJPEG(0, { quality: 80 }); assert.deepEqual([...j.subarray(0, 3)], [255, 216, 255]); assert.deepEqual([...j.subarray(-2)], [255, 217]); assert.ok(j.length < 20000);
});
test('changing tags leaves everything else alone', async () => {
  const src = xray({ width: 90, height: 70, extra: [[0x00091010, 'LO', 'private'], [0x00080005, 'CS', 'ISO_IR 100'], [0x00080080, 'LO', Uint8Array.of(67, 0xE9)]] }), f = await D.open(src), g = await D.open(f.edit({ PatientName: 'Müller^Ä', PatientSex: null, StudyDescription: 'A longer description than before' }));
  assert.equal(g.text('PatientName'), 'Müller^Ä'); assert.equal(g.text('InstitutionName'), 'Cé'); assert.equal(g.text('SpecificCharacterSet'), 'ISO_IR 100'); assert.equal(g.has('PatientSex'), false); assert.equal(g.text('StudyDescription'), 'A longer description than before'); assert.equal(g.text('00091010'), 'private'); assert.deepEqual(g.pixels().data, f.pixels().data);
  assert.throws(() => f.edit({ Rows: '5' }), code('locked-tag')); assert.throws(() => f.edit({ PatientName: '手' }), code('character-set')); 
  // When all text so far is plain ASCII the file moves to UTF-8 by itself.
  const h = await D.open((await D.open(xray({ width: 9, height: 7 }))).edit({ PatientName: '手' })); assert.equal(h.text('PatientName'), '手'); assert.equal(h.text('SpecificCharacterSet'), 'ISO_IR 192');
});
test('removing the patient', async () => {
  const secret = 'SECRETWORD', src = xray({ width: 90, height: 70, extra: [[0x00080080, 'LO', secret], [0x00080090, 'PN', secret], [0x00104000, 'LT', secret], [0x00091010, 'LO', secret], [0x00081140, 'SQ', [[[0x00081155, 'UI', '2.25.13'], [0x00100010, 'PN', secret]]]]] });
  const f = await D.open(f0(src)), key = 'one key for a whole study', a = f.deidentify({ key, set: { PatientID: 'S-001' } }), g = await D.open(a.bytes), text = Buffer.from(a.bytes).toString('latin1');
  function f0(x) { return x; }
  assert.ok(Buffer.from(src).includes(secret)); assert.ok(!text.includes(secret)); assert.ok(!text.includes('Phantom')); assert.ok(!text.includes('20100203')); assert.equal(g.text('PatientID'), 'S-001'); assert.equal(g.text('PatientIdentityRemoved'), 'YES'); assert.equal(a.burnedIn, 'not said');
  assert.notEqual(g.text('StudyInstanceUID'), '2.25.11'); assert.equal(g.text('StudyInstanceUID'), (await D.open(f.deidentify({ key }).bytes)).text('StudyInstanceUID')); assert.notEqual(g.text('StudyInstanceUID'), (await D.open(f.deidentify().bytes)).text('StudyInstanceUID'));
  assert.deepEqual(g.pixels().data, f.pixels().data); assert.throws(() => f.deidentify({ key: 'short' }), code('bad-value'));
});
test('removing the patient: fields the rule table leaves out', async () => {
  const w = 'SECRETWORD', left = [[0x00100033, 'LO', w], [0x00100034, 'LO', w], [0x00401006, 'SH', w], [0x00401007, 'SH', w], [0x00402006, 'SH', w], [0x00402007, 'SH', w], [0x0040A160, 'UT', w], [0x00620006, 'ST', w], [0x00142222, 'ST', w]];
  const f = await D.open(small([...left, [0x00081140, 'SQ', [[[0x0040A160, 'UT', w]]]]])), out = f.deidentify({ key: 'one key for a whole study' }).bytes; assert.ok(!Buffer.from(out).includes(w)); assert.deepEqual((await D.open(out)).pixels().data, f.pixels().data);
  assert.ok(Buffer.from(f.deidentify({ key: 'one key for a whole study', keep: ['TextValue'] }).bytes).includes(w), 'keep still keeps');
});
for (const [name, o] of [['straight', {}], ['tilted with uneven gaps', { tilt: 18, uneven: true, count: 50 }]]) test(`cross-sections: ${name}`, async () => {
  const files = ct(o).map(b => D.openSync(b)); for (let i = files.length - 1; i > 0; i--) { const j = (i * 7919) % (i + 1); [files[i], files[j]] = [files[j], files[i]]; }
  const s = D.stacks(files); assert.equal(s.length, 1); assert.equal(s[0].slices.length, files.length); const v = new D.Volume(s[0]).fill();
  for (const p of [[30, -10, 5], [0, 45, 10], [-38, -5, 0], [0, 0, 20], [40, 20, -10]]) assert.ok(Math.abs(v.value(p) - tissue(...p)) < 2, `value at ${p}`); assert.equal(v.value([500, 0, 0]), null);
  // Each view must show the bone ball where the patient has it: the screen's middle is `at`, one pixel is one mm.
  for (const view of ['axial', 'coronal', 'sagittal']) {
    const d = v.view(view), px = v.cut({ at: [30, -10, 5], ...d, mm: 1, width: 81, height: 81, window: { center: 900, width: 2 } }); let n = 0, X = 0, Y = 0;
    for (let y = 0; y < 81; y++) for (let x = 0; x < 81; x++) if (px[4 * (y * 81 + x)] > 128 && Math.hypot(x - 40, y - 40) < 14) { n++; X += x; Y += y; }
    assert.ok(Math.abs(X / n - 40) < 0.8 && Math.abs(Y / n - 40) < 0.8, `${view}: ball at ${X / n}, ${Y / n}`); assert.ok(n > 130 && n < 230, `${view}: ball covers ${n} mm²`);
  }
});
test('deflated files, and files that end early', async () => {
  const whole = small(), at = 132 + 12 + new DataView(whole.buffer).getUint32(140, true), body = zlib.deflateRawSync(whole.subarray(at)), head = small([], { syntax: '1.2.840.10008.1.2.1.99' }), at2 = 132 + 12 + new DataView(head.buffer).getUint32(140, true);
  const f = await D.open(join([head.subarray(0, at2), body])); assert.deepEqual(f.pixels().data, (await D.open(whole)).pixels().data);
  for (const cut of [100, 140, 300, whole.length - 10]) { try { const g = await D.open(whole.subarray(0, cut)); if (g.hasPicture) assert.throws(() => g.pixels(), D.DicomError); } catch (e) { if (!(e instanceof D.DicomError)) throw e; } }
});
test('releasing pixels keeps the header', async () => {
  const b = xray({ width: 200, height: 150, extra: [[0x00080080, 'LO', 'Somewhere']] }), f = await D.open(b), px = f.pixels().data, w = f.windows(); f.release(); assert.ok(f.bytes.length < 2000); assert.equal(f.text('InstitutionName'), 'Somewhere'); assert.equal(f.scale().source, 'detector'); assert.deepEqual(f.windows(), w);
  for (const go of [() => f.pixels(), () => f.toPNG(), () => f.edit({}), () => f.deidentify(), () => new D.Painter(f)]) assert.throws(go, code('released')); assert.throws(() => f.restore(xray({ width: 200, height: 151 })), code('size-mismatch')); f.restore(b); assert.deepEqual(f.pixels().data, px);
});
test('files in a ZIP: packed or not, with the records for large files, a remark, something before it', async () => {
  const film = xray({ width: 200, height: 150 }), two = small(), list = [['a/film.dcm', film], ['a/', new Uint8Array(0)], ['b/zwei-ä.dcm', two, { store: true }], ['__MACOSX/a/._film.dcm', new Uint8Array(9)], ['empty', new Uint8Array(0)]];
  for (const o of [{}, { big: true }, { note: 'a remark' }, { before: 777 }, { big: true, note: 'PK', before: 5 }]) for (const from of [b => b, b => new Blob([b])]) {
    const z = await D.unzip(from(zip(list, o)), 'x.zip'); assert.deepEqual(z.map(e => [e.name, e.size, e.error]), [['a/film.dcm', film.length, null], ['b/zwei-ä.dcm', two.length, null]]);
    assert.deepEqual(new Uint8Array(await z[0].arrayBuffer()), film); assert.deepEqual(new Uint8Array(await z[1].arrayBuffer()), two); assert.deepEqual((await D.open(z[0])).pixels().data, (await D.open(film)).pixels().data);
  }
  assert.equal(await D.unzip(film), null); const odd = film.slice(); odd.set([0x50, 0x4B, 3, 4]); assert.equal(await D.unzip(odd), null); // A DICOM file may begin with anything
});
test('ZIPs that cannot be opened say why', async () => {
  const b = small(), z = zip([['a.dcm', b], ['b.dcm', b]]), one = async (o, d = b) => (await D.unzip(zip([['a.dcm', d, o], ['ok.dcm', b]])))[0];
  for (let n = 4; n < z.length; n += 7) await assert.rejects(D.unzip(z.subarray(0, n)), code('zip-damaged'));
  await assert.rejects(D.unzip(zip([['a.dcm', b, { flags: 1 }], ['b.dcm', b, { method: 99 }]])), code('zip-locked')); await assert.rejects(D.unzip(zip([])), code('zip-empty')); await assert.rejects(D.unzip(zip([['a/', new Uint8Array(0)]])), code('zip-empty'));
  await assert.rejects(D.unzip(zip([['a.dcm', b]], { parts: 2 })), code('zip-split')); const first = z.slice(0, 200); first.set([0x50, 0x4B, 7, 8]); await assert.rejects(D.unzip(first), code('zip-split')); await assert.rejects(D.unzip(new Uint8Array(99), 'cut.ZIP'), code('zip-damaged'));
  for (const [o, why] of [[{ flags: 1 }, 'zip-locked'], [{ method: 14 }, 'zip-unsupported'], [{ says: 3e9 }, 'zip-too-large']]) { const e = await one(o); assert.equal(e.error.code, why); await assert.rejects(e.arrayBuffer(), code(why)); }
  // Wrong check sum, wrong length, and a small file that claims to be huge: nothing of them comes out.
  for (const o of [{ crc: 1 }, { crc: 1, store: true }, { says: b.length - 1 }, { says: b.length + 1 }, { says: 1e9 }]) { const e = await one(o); await assert.rejects(async () => e.arrayBuffer(), code('zip-damaged'), JSON.stringify(o)); }
  const bomb = await one({ says: 1000 }, new Uint8Array(3e7)), t = performance.now(); await assert.rejects(bomb.arrayBuffer(), code('zip-damaged')); assert.ok(performance.now() - t < 500);
});
test('a ZIP with any byte changed never hangs, and never gives a file that is not whole', async () => {
  const b = small(), z = zip([['a.dcm', b], ['b.dcm', b, { store: true }]]), same = d => Buffer.compare(Buffer.from(d), Buffer.from(b)) === 0; let good = 0;
  for (let i = 0; i < z.length; i++) for (const k of [0xFF, 1]) { const bad = z.slice(); bad[i] ^= k; try { for (const e of await D.unzip(bad) || []) { const d = await e.arrayBuffer(); assert.ok(same(d), `byte ${i}`); good++; } } catch (e) { assert.ok(e instanceof D.DicomError && e.code.startsWith('zip-'), `byte ${i}: ${e}`); } }
  assert.ok(good > 0);
});
