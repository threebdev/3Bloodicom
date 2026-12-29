// One test for each serious fault that a review has found, so that none comes back. Made-up files only. Build first: see README.
import test from 'node:test'; import assert from 'node:assert/strict';
import * as D from '../dist/index.js'; import { dicom, elements, ct, join } from './samples.mjs';
await D.load();
const KEY = 'one key for a whole study', code = c => e => e instanceof D.DicomError && e.code === c, has = (b, t) => Buffer.from(b).includes(t);
const u16 = a => new Uint8Array(new Uint16Array(a).buffer), u32 = a => new Uint8Array(new Uint32Array(a).buffer);
const image = (w, h, { ph = 'MONOCHROME2', bits = 16, stored = bits, high = stored - 1, signed = 0, frames } = {}) => [[0x00280002, 'US', /MONO|PAL/.test(ph) ? 1 : 3], [0x00280004, 'CS', ph], ...(/MONO|PAL/.test(ph) ? [] : [[0x00280006, 'US', 0]]), ...(frames ? [[0x00280008, 'IS', String(frames)]] : []), [0x00280010, 'US', h], [0x00280011, 'US', w], [0x00280100, 'US', bits], [0x00280101, 'US', stored], [0x00280102, 'US', high], [0x00280103, 'US', signed]];
const small = (extra = [], o = {}) => dicom([...image(6, 4), ...extra, [0x7FE00010, 'OW', u16(Array.from({ length: 24 }, (_, i) => i * 85))]], o);
/** Compressed pixels: fragments, with an offset table when `table` is given. */
const packed = (list, fragments, syntax, table) => {
  const item = b => join([Uint8Array.of(0xFE, 0xFF, 0, 0xE0), u32([b.length]), b]), end = Uint8Array.of(0xFE, 0xFF, 0xDD, 0xE0, 0, 0, 0, 0), even = b => b.length % 2 ? join([b, Uint8Array.of(0)]) : b;
  return join([dicom(list, { syntax }), Uint8Array.of(0xE0, 0x7F, 0x10, 0, 79, 66, 0, 0, 255, 255, 255, 255), item(table ? u32(table) : new Uint8Array(0)), ...fragments.map(f => item(even(f))), end]);
};
const JPEG = '1.2.840.10008.1.2.4.50', flat = (v, w = 16, h = 16) => D.openSync(dicom([...image(w, h, { bits: 8 }), [0x7FE00010, 'OB', new Uint8Array(w * h).fill(v)]])).toJPEG(0, { quality: 90, window: { center: 128, width: 256 } });
const near = (a, b, d = 2) => Math.abs(a - b) <= d;

test('A1: a 16-bit PNG is turned and mirrored as asked', async () => {
  const f = await D.open(small()), size = b => { const d = new DataView(b.buffer, b.byteOffset); return [d.getUint32(16), d.getUint32(20)]; }, png = o => f.toPNG(0, { bits: 16, ...o });
  assert.notDeepEqual(png({}), png({ flip: true })); assert.notDeepEqual(png({}), png({ turn: 180 })); assert.deepEqual([size(png({})), size(png({ turn: 90 }))], [[6, 4], [4, 6]]);
});
test('A2: a frame that is cut off is an error, never another frame', () => {
  const parts = [], at = []; let n = 0; for (let i = 0; i < 5; i++) { const j = flat(40 + i * 40), half = j.length >> 1 & ~1; at.push(n); for (const p of [j.subarray(0, half), j.subarray(half)]) { parts.push(p); n += 8 + p.length + p.length % 2; } }
  const list = image(16, 16, { bits: 8, frames: 5 }), whole = D.openSync(packed(list, parts, JPEG, at)); for (let i = 0; i < 5; i++) assert.ok(near(whole.pixels(i).data[0], 40 + i * 40));
  // Five fragments are left of ten, as many as there are frames.
  const left = D.openSync(packed(list, parts.slice(0, 5), JPEG, at).slice(0, -8)); assert.ok(near(left.pixels(1).data[0], 80)); for (const i of [3, 4]) assert.throws(() => left.pixels(i), D.DicomError);
});
test('A3: brightness and colour differences become colours, in JPEG-LS and JPEG 2000 too', () => {
  // 8 by 8 (written by DCMTK) and 64 by 64 pixels (written by OpenJPEG) of the one colour Y 180, Cb 100, Cr 150, which is red 211, green 174, blue 130.
  for (const [syntax, w, b] of [['1.2.840.10008.1.2.4.80', 8, '/9j/9wARCAAIAAgDAREAAhEAAxEA/9oADAMBAAIAAwAAAQAAAAGVleEf+FL/H9/f/3//f/D//9k='], ['1.2.840.10008.1.2.4.90', 64, '/0//UQAvAAAAAABAAAAAQAAAAAAAAAAAAAAAQAAAAEAAAAAAAAAAAAADBwEBBwEBBwEB/1IADAAAAAEABQQEAAH/XAATQEBISFBISFBISFBISFBISFD/ZAAlAAFDcmVhdGVkIGJ5IE9wZW5KUEVHIHZlcnNpb24gMi41LjL/kAAKAAAAAAAyAAH/k8fUCAHMyR/D5wgIgY5/w+cIAdTQX4CAgICAgICAgICAgICAgP/Z']]) {
    const p = [...D.openSync(packed(image(w, w, { ph: 'YBR_FULL', bits: 8 }), [new Uint8Array(Buffer.from(b, 'base64'))], syntax)).pixels().data.slice(0, 3)]; assert.ok(near(p[0], 211) && near(p[1], 174) && near(p[2], 130), syntax + ' ' + p);
  }
});
test('A4: a map with tiny values is not black', async () => {
  const f = await D.open(small([[0x00281052, 'DS', '0'], [0x00281053, 'DS', '0.000001']])), d = f.render().data, seen = new Set(); for (let i = 0; i < d.length; i += 4) seen.add(d[i]); assert.ok(seen.size > 15, `${seen.size} grays`);
});
test('A5: unknown lengths inside each other do not keep the reader busy', () => {
  const deep = 20000, head = Uint8Array.of(9, 0, 16, 16, 85, 78, 0, 0, 255, 255, 255, 255), body = new Uint8Array(deep * 12); for (let i = 0; i < deep; i++) body.set(head, i * 12);
  const t = performance.now(); try { D.openSync(join([dicom([]), body])); } catch (e) { assert.ok(e instanceof D.DicomError); } assert.ok(performance.now() - t < 1000, `${performance.now() - t} ms`);
});
/** Two passes over the same places in one series, in a jumble; the first lacks slice `drop`. */
const phases = (drop, tags) => { const l = []; for (const p of [0, 1]) ct({ count: 12, size: 16, uid: '51', sop: '51' + p, extra: tags(p) }).forEach((b, i) => { if (p === 0 && i === drop) return; l.push({ p, i, b }); }); return l.sort((a, b) => (a.i * 7 + a.p * 5) % 12 - (b.i * 7 + b.p * 5) % 12).map((x, n) => ({ ...x, f: D.openSync(x.b) })); };
test('B1: two passes in one series are never mixed', () => {
  for (const [what, tags] of [['acquisition', p => [[0x00200012, 'IS', String(p + 1)]]], ['echo', p => [[0x00180081, 'DS', p ? '80' : '10']]], ['b value', p => [[0x00189087, 'FD', p ? 1000 : 0]]], ['time', p => [[0x00080032, 'TM', p ? '101500' : '101000']]]]) {
    const l = phases(6, tags), s = D.stacks(l.map(x => x.f)), pass = q => l.find(x => x.f === q.file).p; assert.deepEqual(s.map(x => x.slices.length).sort((a, b) => a - b), [11, 12], what); for (const x of s) assert.equal(new Set(x.slices.map(pass)).size, 1, what);
  }
  // Nothing tells them apart: that is said, and no volume is made of them.
  const s = D.stacks(phases(6, () => []).map(x => x.f)); assert.ok(s.some(x => x.unsure)); assert.throws(() => new D.Volume(s.find(x => x.unsure)));
});
test('sets that share a clock second stay whole, and a clock that differs on every slice splits nothing', () => {
  // Six passes as a scanner numbers them, 1 to 72; the clock goes on in the middle of the fourth.
  const l = []; for (let p = 0; p < 6; p++) ct({ count: 12, size: 16, uid: '71', sop: '71' + p, extra: [[0x00080032, 'TM', '14294' + (p < 1 ? 3 : p < 3 ? 4 : 5)]] }).forEach((b, i) => l.push(D.openSync(D.openSync(b).edit({ InstanceNumber: p * 12 + i + 1, AcquisitionTime: '14294' + (p * 12 + i < 12 ? 3 : p * 12 + i < 43 ? 4 : 5) }))));
  const s = D.stacks(l.reverse()); assert.deepEqual(s.map(x => [x.slices.length, x.unsure]), Array(6).fill([12, false])); for (const x of s) { const n = x.slices.map(q => +q.file.text('InstanceNumber')); assert.equal(Math.max(...n) - Math.min(...n), 11); }
  let n = 0; const each = D.stacks(phases(6, () => []).map(x => D.openSync(x.f.edit({ AcquisitionTime: String(101000 + n++) })))); assert.equal(each.length, 2); assert.ok(each.every(x => x.unsure));
});
test('B3: with shiftDays every date moves', () => {
  const f = D.openSync(small([[0x00080020, 'DA', '20200110'], [0x00181200, 'DA', ['20200101', '20200102', '20200103']], [0x00081140, 'SQ', [[[0x00080022, 'DA', '20200104']]]]])), g = f.deidentify({ key: KEY, shiftDays: -10 }).bytes;
  for (const d of ['20200110', '20200101', '20200102', '20200103', '20200104']) assert.ok(!has(g, d), d); assert.equal(D.openSync(g).text('StudyDate'), '20191231');
});
test('B4: names stored as "unknown" go too, also in sequences', () => {
  const E = new TextEncoder(), un = t => E.encode(t), f = D.openSync(small([[0x00142004, 'UN', un('DOE^JOHN')], [0x00141020, 'UN', un('20200110')], [0x0040A160, 'UN', un('Report for DOE')], [0x00120051, 'UN', un('DOE^JOHN')], [0x00700084, 'UN', un('DOE^JOHN')], [0x0040A075, 'UN', un('DOE^JOHN')], [0x300E0008, 'UN', un('DOE^JOHN')], [0x00080023, 'UN', un('20200110')], [0x00081140, 'SQ', [[[0x00142004, 'UN', un('DOE^JOHN')], [0x00700084, 'UN', un('DOE^JOHN')]]]]])), g = f.deidentify({ key: KEY }).bytes;
  assert.ok(!has(g, 'DOE')); assert.ok(!has(g, '20200110'));
});
test('B5: comments in compressed pictures go, wherever they stand', () => {
  const j = flat(90), note = join([Uint8Array.of(255, 0xFE, 0, 10), new TextEncoder().encode('DOE JOHN')]), app = join([Uint8Array.of(255, 0xE1, 0, 10), new TextEncoder().encode('DOE JOHN')]), stream = join([j.subarray(0, 2), app, note, j.subarray(2, -2), note, j.subarray(-2), new TextEncoder().encode('DOE JOHN')]);
  for (const cut of [0, 200]) { const f = D.openSync(packed(image(16, 16, { bits: 8 }), cut ? [stream.subarray(0, cut), stream.subarray(cut)] : [stream], JPEG)), g = f.deidentify({ key: KEY }).bytes; assert.ok(!has(g, 'DOE')); assert.deepEqual(D.openSync(g).pixels().data, f.pixels().data); }
});
test('B6: drawings hidden in unused bits of the pixels go', () => {
  const px = Array.from({ length: 24 }, (_, i) => i * 85 | (i % 3 ? 0 : 0x1000)), f = D.openSync(dicom([...image(6, 4, { stored: 12 }), [0x7FE00010, 'OW', u16(px)]])), g = D.openSync(f.deidentify({ key: KEY }).bytes);
  assert.deepEqual([...g.pixels().data], [...f.pixels().data]); const b = g.bytes, end = new Uint16Array(b.slice(b.length - 48).buffer); assert.ok(end.every(v => v < 4096));
});
test('B7: a time strip that lies over an ultrasound picture gives no length', () => {
  const area = (unit, y0, y1, kind) => [[0x00186012, 'US', kind], [0x00186014, 'US', kind], [0x00186018, 'UL', u32([0])], [0x0018601A, 'UL', u32([y0])], [0x0018601C, 'UL', u32([5])], [0x0018601E, 'UL', u32([y1])], [0x00186024, 'US', unit], [0x00186026, 'US', 3], [0x0018602C, 'FD', 0.01], [0x0018602E, 'FD', 0.01]];
  for (const l of [[area(3, 0, 3, 1), area(4, 2, 3, 3)], [area(4, 2, 3, 3), area(3, 0, 3, 1)]]) { const f = D.openSync(small([[0x00080060, 'CS', 'US'], [0x00186011, 'SQ', l]])); assert.equal(f.measure([0, 0], [5, 0]).mm.toFixed(3), '0.500'); assert.equal(f.measure([0, 3], [5, 3]).mm, null); }
});
test('B8: text in a sequence item is read in the character set of that item', () => {
  const f = D.openSync(small([[0x00080005, 'CS', 'ISO_IR 100'], [0x00100010, 'PN', Uint8Array.of(77, 0xFC, 108)], [0x00081140, 'SQ', [[[0x00080005, 'CS', 'ISO_IR 192'], [0x00081155, 'UI', '2.25.9'], [0x00700084, 'PN', 'Müller']]]]]));
  assert.equal(f.text('PatientName'), 'Mül'); assert.equal(f.get('ReferencedImageSequence')[0].text('00700084'), 'Müller'); assert.ok(f.tags().some(t => t.depth === 1 && t.value === 'Müller'));
});
test('B9: the picture has one number, in both places that hold it', () => {
  const f = D.openSync(small()), meta = b => { const i = Buffer.from(b).indexOf(Buffer.from([2, 0, 3, 0])); const n = b[i + 6]; return Buffer.from(b.subarray(i + 8, i + 8 + n)).toString('latin1').replace(/\0/g, ''); };
  for (const o of [{ key: KEY, keep: ['SOPInstanceUID'] }, { key: KEY }]) { const b = f.deidentify(o).bytes; assert.equal(meta(b), D.openSync(b).text('SOPInstanceUID')); }
});
test('B10: a change reaches every copy of a tag', () => {
  const head = small(), odd = join([dicom([...image(6, 4)]), elements([[0x00100010, 'PN', 'Old^Name']]), elements([[0x00080080, 'LO', 'x']]), elements([[0x00100010, 'PN', 'Old^Name']]), elements([[0x7FE00010, 'OW', new Uint8Array(48)]])]);
  assert.ok(!has(D.openSync(odd).edit({ PatientName: 'New^Name' }), 'Old^Name')); assert.ok(!has(D.openSync(odd).deidentify({ key: KEY }).bytes, 'Old^Name')); assert.ok(head.length);
});
test('B11: two patients, or two position references, are never one stack', () => {
  const some = o => ct({ count: 6, size: 16, uid: '61', ...o }), n = l => D.stacks(l.map(b => D.openSync(b))).length; assert.equal(n(some({})), 1); assert.equal(n([...some({}), ...some({ space: '77', shift: 40 })]), 2);
  const who = id => some({ shift: id * 40 }).map(b => D.openSync(b).edit({ PatientID: `P${id}`, PatientName: `N${id}` })); assert.equal(n([...who(1), ...who(2)]), 2);
});
test('a file says that it is de-identified only when nothing was kept back', () => {
  const f = D.openSync(small([[0x00100010, 'PN', 'Doe']])); assert.equal(D.openSync(f.deidentify({ key: KEY }).bytes).text('PatientIdentityRemoved'), 'YES'); assert.equal(D.openSync(f.deidentify({ key: KEY, keep: ['PatientName'] }).bytes).text('PatientIdentityRemoved'), 'NO');
});
test('a clean copy shows the same picture, or there is none', () => {
  // A maker's own transfer syntax: the bytes could stand in any order, so the file is not written under another name.
  const own = D.openSync(small([], { syntax: '1.2.840.113619.5.2' })); assert.throws(() => own.deidentify({ key: KEY }), code('unsupported-compression')); assert.throws(() => own.edit({ PatientName: 'X' }), code('unsupported-compression'));
  // In JPEG-LS a 255 may be followed by any byte below 128 inside the picture; that is no marker.
  const b = Buffer.from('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', 'base64'); assert.ok(b.some((v, i) => i > 40 && v === 255 && b[i + 1] > 0 && b[i + 1] < 128)); const f = D.openSync(packed(image(32, 32), [new Uint8Array(b)], '1.2.840.10008.1.2.4.80')), g = D.openSync(f.deidentify({ key: KEY }).bytes); assert.deepEqual(g.pixels().data, f.pixels().data);
});

// ---- Sorting: what the second review found ----
/** Slices as the sorter sees them, without pixels: { z, n, t: which scan, time, thick, acq, b, refer }. */
const LONG_ROW = D.openSync(small())._row(0).length, NONE = -1e300; let made = 0;
const slot = o => { const r = new Float64Array(LONG_ROW); r.set([1, 0, 0.7, 0.7, 0, 1, 0, 0, o.z, 1, 0, 0, 0, 1, 0, o.thick ?? 3]); r[20] = o.n; r[21] = r[22] = 512; r[24] = 7; r[25] = ++made; r[26] = o.time ?? -1; r.fill(NONE, 27, 40); r[27] = o.b ?? NONE; r[38] = o.acq ?? NONE; if (LONG_ROW > 40) r[40] = o.refer ?? 0; return { hasPicture: true, frames: 1, channels: 1, bitsStored: 16, signed: false, text: () => 'S', _row: () => r, o }; };
let dice = 7; const roll = () => { dice = Math.imul(dice, 1664525) + 1013904223 >>> 0; return (dice >>> 4) / 2 ** 28; }, among = (a, b) => a + Math.floor(roll() * (b - a + 1)), mixed = l => { for (let i = l.length; i-- > 1;) { const j = among(0, i); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const run = (count, f) => Array.from({ length: count }, (_, i) => slot(f(i))), sorted = (...l) => D.stacks(mixed(l.flat())), sizes = s => s.map(x => x.slices.length + (x.unsure ? '?' : '')).join(), pure = s => s.every(x => new Set(x.slices.map(q => q.file.o.t)).size === 1);
test('2-C1: scans of one series at other heights are not shuffled into one', () => {
  // As in a public abdomen CT: three passes, steps of 7 mm, all called acquisition 2, the second begins 0.8 mm after the first ends.
  const s = sorted(run(27, i => ({ z: -45 - 7 * i, n: i + 1, t: 1, acq: 2, thick: 7 })), run(34, i => ({ z: -227.8 - 7 * i, n: 28 + i, t: 2, acq: 2, thick: 7 })), run(46, i => ({ z: -122 - 7 * i, n: 62 + i, t: 3, acq: 2, thick: 7 }))); assert.equal(sizes(s), '27,34,46'); assert.ok(pure(s));
  for (const d of [0.06, 0.5, 1, 1.5, 2.9]) for (const tags of [{ acq: 1 }, { b: 0 }, {}]) { const two = Object.fromEntries(Object.keys(tags).map(k => [k, 1000])), q = sorted(run(30, i => ({ z: 3 * i, n: i + 1, t: 1, ...tags })), run(30, i => ({ z: 3 * i + d, n: 31 + i, t: 2, ...two }))); assert.equal(sizes(q), '30,30', `${d} mm ${JSON.stringify(tags)}`); assert.ok(pure(q)); }
});
test('2-M1: five scans of other lengths in one series are five stacks', () => {
  let n = 1; const s = sorted(...[[35, 0, 5], [48, 2, 5], [49, -13, 5], [47, 40.5, 5], [35, 0, 5]].map(([c, from, step], t) => run(c, i => ({ z: from + step * i, n: n++, t, acq: t + 1, time: 1000 + 60 * t + i, thick: 5 })))); assert.equal(sizes(s), '35,48,49,47,35'); assert.ok(pure(s));
});
test('2-M2: a slice given twice makes no one unsure, and one scan taken in turns stays one', () => {
  const s = sorted(run(178, i => ({ z: 2 * i, n: i + 1, t: 1 })), [slot({ z: 112, n: 57, t: 1 }), slot({ z: 160, n: 81, t: 1 })]); assert.equal(sizes(s), '178,2');
  assert.equal(sizes(sorted(run(40, i => ({ z: 5 * i, n: i + 1, t: 1, thick: 4, acq: 1 + i % 2, time: 1000 + (i % 2) * 90 + i })))), '40'); assert.equal(sizes(sorted(run(300, i => ({ z: 2 * i, n: i + 1, t: 1, thick: 3, acq: i < 150 ? 1 : 2, time: 1000 + i })))), '300');
});
test('2-H1: a position reference of its own in every file does not break a series up', () => {
  const s = sorted(run(60, i => ({ z: 5 * i, n: i + 1, t: 1, refer: 100 + i }))); assert.equal(sizes(s), '60'); assert.equal(sizes(sorted(run(20, i => ({ z: 5 * i, n: i + 1, t: 1, refer: 1 })), run(20, i => ({ z: 5 * i, n: 21 + i, t: 2, refer: 2 })))), '20,20');
  const f = ct({ count: 6, size: 16 }).map((b, i) => D.openSync(D.openSync(b).edit({ FrameOfReferenceUID: `2.25.4${i}` }))), one = D.stacks(f); assert.equal(one.length, 1); assert.equal(new D.Volume(one[0]).fill().depth, 6);
});
test('where only the numbers speak, from place to place, the stacks say that they are unsure', () => {
  assert.equal(sizes(sorted(run(20, i => ({ z: 5 * i, n: 2 * i + (i % 2 ? 2 : 1), t: 1 })), run(20, i => ({ z: 5 * i, n: 2 * i + (i % 2 ? 1 : 2), t: 2 })))), '20?,20?');
});
test('4,000 made-up series of up to five scans: next to none is mixed in silence, and no slice is lost', () => {
  let bad = 0; const pick = a => a[among(0, a.length - 1)];
  for (let q = 0; q < 4000; q++) {
    const k = among(1, 5), base = pick([1, 1.25, 2.5, 3, 5, 7]), thick = pick([0, base * .3, base * .5, base, base, base * 1.25, base * 2]), same = roll() < .5, tag = pick(['acq', 'b', 'none']), order = pick(['run', 'run', 'again', 'place']), clock = pick(['slice', 'scan', 'none']), c0 = among(8, 60), l = []; let n = 1, time = 1000;
    for (let s = 0; s < k; s++) { const c = same ? c0 : among(8, 60), from = same ? 0 : (roll() - .5) * 60 * base, dir = same ? 1 : pick([1, 1, -1]), step = same ? base : pick([base, base, base * 2, base / 2]); time += among(5, 60); for (let i = 0; i < c; i++) { if (clock === 'slice') time += .5; if (q % 3 || roll() > .03) l.push(slot({ z: +(from + dir * i * step).toFixed(3), n: order === 'run' ? n : order === 'again' ? i + 1 : i * k + s + 1, thick: thick * step / base, t: s, time: clock === 'none' ? -1 : Math.floor(time * 10) / 10, ...(tag === 'none' ? {} : { [tag]: s + 1 }) })); n++; } }
    const st = D.stacks(mixed(l)); assert.equal(st.reduce((a, s) => a + s.slices.filter(Boolean).length, 0), l.length);
    // Mixed: slices of two scans at the same heights in one stack that does not say so.
    if (st.some(s => { if (s.unsure) return false; const by = Map.groupBy(s.slices.map(x => x.file.o), o => o.t), g = [...by.values()].map(v => v.map(o => o.z)); return g.some((a, i) => g.slice(0, i).some(b => { const lo = Math.max(Math.min(...a), Math.min(...b)), hi = Math.min(Math.max(...a), Math.max(...b)); return [...a, ...b].filter(z => z >= lo && z <= hi).length >= 6; })); })) bad++;
  }
  assert.ok(bad <= 8, `${bad} of 4000`);
});
// ---- Sorting: what the third review found ----
test('3-H1: thin slices with gaps between them, scanned twice, are not shuffled into one', () => {
  for (const ratio of [.1, .3, .5, .6]) for (const d of [.3, .4, .5, .6]) for (const tags of [{ acq: 1 }, {}]) for (const again of [false, true]) {
    const two = tags.acq ? { acq: 2 } : {}, s = sorted(run(30, i => ({ z: 10 * i, n: i + 1, t: 1, time: 100 + i, thick: 10 * ratio, ...tags })), run(30, i => ({ z: +(10 * (i + d)).toFixed(3), n: (again ? 1 : 31) + i, t: 2, time: 400 + i, thick: 10 * ratio, ...two })));
    assert.equal(s.length, 2, `thick ${ratio}, shift ${d}, ${JSON.stringify(tags)}, numbers ${again ? 'twice' : 'on'}: ${sizes(s)}`); assert.ok(pure(s));
  }
});
test('3-M5: scans that overlap by a few slices are two stacks', () => {
  for (const over of [2, 3, 5, 12]) for (const d of [.1, .3, .5, .9]) { const s = sorted(run(60, i => ({ z: 5 * i, n: i + 1, t: 1, acq: 1, time: 100 + i / 10, thick: 5 })), run(60, i => ({ z: 5 * (60 - over + i + d), n: 61 + i, t: 2, acq: 2, time: 400 + i / 10, thick: 5 }))); assert.equal(sizes(s), '60,60', `${over} slices, ${d}`); assert.ok(pure(s)); }
});
test('3-M6: one scan taken in turns stays whole when slices are missing', () => {
  for (const gone of [[7], [7, 8], [3, 12, 21], [18, 19, 20]]) { const l = run(40, i => ({ z: 5 * i, n: i + 1, t: 1, thick: 4, acq: 1 + i % 2, time: 1000 + (i % 2) * 90 + i })).filter(x => !gone.includes(x.o.n)); assert.equal(sizes(sorted(l)).replace('?', ''), String(40 - gone.length), gone.join()); }
});
test('3-M4: many pictures of one place are one series to play, in their order', () => {
  const s = D.stacks(mixed(ct({ count: 12, size: 16, gap: 0 }).map(b => D.openSync(b)))); assert.equal(sizes(s), '12'); assert.equal(s[0].placed, false); const n = s[0].slices.map(x => +x.file.text('InstanceNumber')); assert.deepEqual(n, [...n].sort((a, b) => a - b));
  assert.equal(D.stacks(ct({ count: 12, size: 16 }).map(b => D.openSync(b)))[0].placed, true);
});
test('3-C1: two newborns called BABY, without a number, are never one stack', () => {
  const l = ['20261130', '20261128'].flatMap((born, k) => ct({ count: 6, size: 16, uid: '61', sop: '6' + k, shift: k * 40 }).map(b => D.openSync(D.openSync(b).edit({ PatientID: '', PatientName: 'BABY', PatientBirthDate: born })))), s = D.stacks(l); assert.deepEqual(s.map(x => x.slices.length), [6, 6]);
  for (const x of s) assert.equal(new Set(x.slices.map(q => q.file.text('PatientBirthDate'))).size, 1);
});
// ---- What the fourth review found ----
test('4-M1: two runs of one place are two loops', () => {
  const at = s => s.map(x => x.slices.map(q => +q.file.text('InstanceNumber')).join());
  const two = D.stacks(mixed([1, 2].flatMap(k => ct({ count: 10, size: 16, gap: 0, uid: '71', sop: '7' + k }).map(b => D.openSync(D.openSync(b).edit({ AcquisitionNumber: String(k) })))))); assert.equal(sizes(two), '10,10'); for (const n of at(two)) assert.equal(n, '1,2,3,4,5,6,7,8,9,10'); assert.ok(two.every(s => !s.placed && new Set(s.slices.map(q => q.file.text('AcquisitionNumber'))).size === 1));
  // Nothing but the numbers says that there are two: by the clock they follow each other, and without a clock the stack says that it is unsure.
  const plain = time => [1, 2].flatMap(k => run(10, i => ({ z: 0, n: i + 1, t: k, thick: 5, time: time ? 100 * k + i : -1 }))); const timed = D.stacks(mixed(plain(true))); assert.equal(sizes(timed), '20'); assert.equal(timed[0].slices.map(q => q.file.o.t).join(''), '1'.repeat(10) + '2'.repeat(10)); assert.equal(sizes(D.stacks(mixed(plain(false)))), '20?');
});
test('4-L1: cleaning a file that says it stores 0 bits is an error, no stop of the engine', () => {
  const b = Uint8Array.from(small()), i = Buffer.from(b).indexOf(Buffer.from([0x28, 0, 0x01, 0x01])); b[i + 8] = 0; b[i + 9] = 0;
  assert.throws(() => D.openSync(b).deidentify({ key: KEY }), e => e instanceof D.DicomError && !(e.cause instanceof WebAssembly.RuntimeError));
});
test('2-C2: two people with one number are never one stack', () => {
  const l = ['Anna', 'Bipin'].flatMap((who, k) => ct({ count: 6, size: 16, uid: '61', shift: k * 40 }).map(b => D.openSync(D.openSync(b).edit({ PatientID: '1', PatientName: who })))); assert.equal(D.stacks(l).length, 2);
});
test('2-M4: a file whose elements do not say their kind is written in one way', () => {
  // The header names explicit little endian, the data set is written without kinds: pydicom's own SC_rgb_jpeg.dcm is such a file.
  const bare = l => join(l.map(([tag, v]) => { const b = v instanceof Uint8Array ? v : new TextEncoder().encode(v.length % 2 ? v + ' ' : v); return join([Uint8Array.of(tag >>> 16 & 255, tag >>> 24, tag & 255, tag >>> 8 & 255), u32([b.length]), b]); }));
  const inner = bare([[0x00081150, '1.2'], [0x00081155, '2.25.9 ']]), item = join([Uint8Array.of(0xFE, 0xFF, 0, 0xE0), u32([inner.length]), inner]), px = u16(Array.from({ length: 24 }, (_, i) => i * 85));
  const f = D.openSync(join([dicom([]), bare([[0x00081030, 'Old text'], [0x00081140, item], [0x00100010, 'Doe^John'], [0x00280002, u16([1])], [0x00280004, 'MONOCHROME2'], [0x00280010, u16([4])], [0x00280011, u16([6])], [0x00280100, u16([16])], [0x00280101, u16([16])], [0x00280102, u16([15])], [0x00280103, u16([0])], [0x7FE00010, px]])]));
  for (const b of [f.edit({ StudyDescription: 'New' }), f.deidentify({ key: KEY }).bytes]) {
    // Read by the rules, element after element: every one must state its kind.
    let at = 132; const all = Buffer.from(b), long = /OB|OW|SQ|UN|UT/; const walk = to => { while (at < to) { if (all.readUInt16LE(at) === 0xFFFE) { const n = all.readUInt32LE(at + 4); at += 8; walk(at + n); continue; } const vr = all.toString('latin1', at + 4, at + 6); assert.match(vr, /^[A-Z]{2}$/); const n = long.test(vr) ? all.readUInt32LE(at + 8) : all.readUInt16LE(at + 6); at += long.test(vr) ? 12 : 8; if (vr === 'SQ') walk(at + n); else at += n; } }; walk(all.length); assert.equal(at, all.length);
    assert.deepEqual([...D.openSync(b).pixels().data], [...f.pixels().data]);
  }
});
test('2-L2, 2-L3: names in fields for codes and for numbers go', () => {
  const E = new TextEncoder(), f = D.openSync(small([[0x00080008, 'CS', ['ORIGINAL', 'PRIMARY', 'Doe John']], [0x00186020, 'SL', E.encode('DOE^JOHN')], [0x00189087, 'UN', E.encode('Doe John')], [0x00281090, 'LO', 'Doe John'], [0x00189075, 'FD', E.encode('Doe John')], [0x00181310, 'US', [1, 2, 3, 4]]])), g = D.openSync(f.deidentify({ key: KEY }).bytes);
  assert.ok(!/doe/i.test(Buffer.from(g.bytes).toString('latin1'))); assert.equal(g.text('ImageType').replace(/\\$/, ''), 'ORIGINAL\\PRIMARY'); assert.deepEqual([...g.pixels().data], [...f.pixels().data]);
});
test('2-L7: a file gets only its own pixels back', () => {
  const [a, b] = ct({ count: 2, size: 32 }), f = D.openSync(a); f.release(); assert.throws(() => f.restore(b), code('size-mismatch')); assert.equal(f.restore(a).pixels().width, 32);
});
// ---- Round 5 ----
/** A film whose brightness table goes evenly from 0 to `top` while its file says `bits`. */
const tabled = (bits, top, { ph = 'MONOCHROME2', n = 256, first = 0, values } = {}) => D.openSync(dicom([[0x00080060, 'CS', 'CR'], ...image(16, 16, { ph, stored: 8 }), [0x00283010, 'SQ', [[[0x00283002, 'US', [n, first, bits]], [0x00283006, 'US', values ?? Array.from({ length: n }, (_, i) => Math.round(i * top / (n - 1)))]]]], [0x7FE00010, 'OW', u16(Array.from({ length: 256 }, (_, i) => i))]]));
test('5-H1: a brightness table that says 16 bits and fills fewer is drawn with the bits it fills', () => {
  const gray = (f, o) => [0, 64, 128, 255].map(i => f.render(0, o).data[4 * i]), even = [0, 64, 128, 255];
  for (const top of [1023, 4093, 16369, 32756, 65535]) assert.deepEqual(gray(tabled(16, top)), even, String(top));
  assert.deepEqual(gray(tabled(16, 4095, { ph: 'MONOCHROME1' })), [255, 191, 127, 0]); assert.deepEqual(gray(tabled(12, 65535)), even); assert.deepEqual(gray(tabled(0, 4095)), even);
  // The small picture, the drawing on the screen and a 16-bit file go the same way.
  const f = tabled(16, 4095), d = new D.Painter(f).draw({ matrix: [1, 0, 0, 0, 1, 0], width: 16, height: 16 }); assert.deepEqual([0, 64, 128, 255].map(i => d[4 * i]), even);
  // A table that keeps the rule and is dim on purpose stays dim.
  assert.deepEqual(gray(tabled(12, 3000)), [0, 47, 94, 187]); assert.deepEqual(gray(tabled(8, 90)), [0, 23, 45, 90]); assert.deepEqual(gray(tabled(12, 4095)), even);
});
test('5-L1, 5-L2: a window beside all values, or a table that shows nothing, does not hide a film', () => {
  const film = (c, w, more = [], o = {}) => D.openSync(dicom([[0x00080060, 'CS', 'DX'], ...image(16, 16, { stored: 12 }), [0x00281050, 'DS', String(c)], [0x00281051, 'DS', String(w)], ...more, [0x7FE00010, 'OW', u16(Array.from({ length: 256 }, (_, i) => 500 + 10 * i))]], o)), span = f => { const d = f.render(0).data, a = Array.from({ length: 256 }, (_, i) => d[4 * i]); return Math.max(...a) - Math.min(...a); };
  assert.ok(span(film(-600, 1600)) > 240); assert.ok(span(film(9000, 1000)) > 240); assert.equal(film(1500, 2000).window().center, 1500); assert.equal(film(1500, 2000).window().name, 'Window');
  // A tenth of the film may lie in it. A hand on an even black field, or on a noisy one, keeps its window, and so does a test pattern of few values.
  assert.notEqual(film(-200, 2000).window().center, -200); const px = v => D.openSync(dicom([[0x00080060, 'CS', 'DX'], ...image(64, 64, { stored: 12 }), [0x00281050, 'DS', '2500'], [0x00281051, 'DS', '1000'], [0x7FE00010, 'OW', u16(Array.from({ length: 4096 }, (_, i) => v(i)))]])).window().center;
  assert.equal(px(i => i % 10 ? 0 : 2100 + i % 800), 2500); assert.equal(px(i => i % 10 < 6 ? 100 + i % 90 : 2100 + i % 800), 2500); assert.equal(px(i => i % 10 ? i % 5 : 2500), 2500); assert.notEqual(px(i => 3100 + i % 700), 2500); assert.notEqual(px(i => i < 5 ? 100 : 3100 + i % 700), 2500);
  // A slice in the body keeps the window of its scan, also when it holds nothing but air.
  const at = [[0x00200032, 'DS', ['0', '0', '0']], [0x00200037, 'DS', ['1', '0', '0', '0', '1', '0']], [0x00280030, 'DS', ['1', '1']]]; assert.equal(film(-600, 1600, at).window().center, -600);
  for (const values of [[], new Array(256).fill(700)]) { const f = tabled(16, 0, { values }); assert.equal(f.tables, 0); assert.ok(f.window().width > 1); assert.ok(span(f) > 240); }
  assert.ok(span(D.openSync(tabled(16, 4095).bytes)) > 240); assert.deepEqual([...tabled(16, 4095).render(0, { window: { table: 5 } }).data.slice(0, 40)], [...tabled(16, 4095).render(0).data.slice(0, 40)]);
});
test('6-M4: a small body on a large plate keeps the window of its film', () => {
  let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; }, W = 200, H = 240;
  for (const share of [.15, .08, .04]) for (const edge of [0, .6]) for (const ph of ['MONOCHROME2', 'MONOCHROME1']) {
    const R = Math.sqrt(share * W * H / Math.PI), px = Array.from({ length: W * H }, (_, i) => { const x = i % W, y = i / W | 0, d = Math.hypot(x - W / 2, y - H / 2) / R, out = edge && (x < W * edge / 2 || x > W * (1 - edge / 2)); const v = out ? 3880 + 40 * rnd() : d < 1 ? 1300 + 1000 * Math.sqrt(1 - d * d) + 40 * rnd() : 200 + 100 * rnd(); return Math.round(ph === 'MONOCHROME1' ? 4095 - v : v); }), c = ph === 'MONOCHROME1' ? 2295 : 1800;
    const w = D.openSync(dicom([[0x00080060, 'CS', 'DX'], ...image(H, W, { stored: 12, ph }), [0x00281050, 'DS', String(c)], [0x00281051, 'DS', '1400'], [0x7FE00010, 'OW', u16(px)]])).window(); assert.deepEqual([w.center, w.width], [c, 1400], `${share} ${edge} ${ph}`);
  }
});
test('6-M5: pixels that are handed over give the same window, for signed ones too', () => {
  for (const signed of [0, 1]) { const f = D.openSync(dicom([[0x00080060, 'CS', 'DX'], ...image(64, 64, { stored: 16, signed }), [0x7FE00010, 'OW', u16(Array.from({ length: 4096 }, (_, i) => (i * 13 - (signed ? 20000 : 0)) & 65535))]])), pixels = f.pixels(), was = pixels.data.slice(); assert.deepEqual(f.window(0, { pixels }), f.window(0)); assert.deepEqual(f.autoWindow(0, { all: true, pixels }), f.autoWindow(0, { all: true })); assert.deepEqual(pixels.data, was); }
});
test('6-H1: slices that were taken over midnight stay in the order in which they were taken', () => {
  // Same place, same number: only day and time tell the first round from the second.
  const l = [['20261202', '000030'], ['20261201', '235930'], ['20261202', '000130'], ['20261201', '235830']].map(([d, t], i) => D.openSync(ct({ count: 1, size: 16, uid: '96', sop: '96' + i, extra: [[0x00080022, 'DA', d], [0x00080032, 'TM', t]] })[0]).edit({ InstanceNumber: '1' })).map(b => D.openSync(b));
  assert.deepEqual(D.stacks(l).flatMap(s => s.slices.map(x => x.file.text('AcquisitionTime'))), ['235830', '235930', '000030', '000130']);
});
