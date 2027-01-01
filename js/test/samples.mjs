// Made-up DICOM files for tests and demos: no patient, no scanner, nothing copied from anywhere.
const LONG = new Set(['OB', 'OW', 'SQ', 'UN', 'UT']);
const E = new TextEncoder();
const bytesOf = (vr, v) => {
  if (v instanceof Uint8Array) return v;
  const a = Array.isArray(v) ? v : [v];
  if (vr === 'US' || vr === 'SS') return new Uint8Array(new Uint16Array(a).buffer);
  if (vr === 'FD') return new Uint8Array(new Float64Array(a).buffer);
  if (vr === 'SQ') return join(a.map(item => { const b = item instanceof Uint8Array ? item : elements(item); return join([Uint8Array.of(0xFE, 0xFF, 0, 0xE0), u32(b.length), b]); }));
  return E.encode(a.join('\\'));
};
const u32 = n => Uint8Array.of(n & 255, n >> 8 & 255, n >> 16 & 255, n >>> 24);
import zlib from 'node:zlib';
export const join = parts => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
/** [[0x00100010, 'PN', 'Doe^Jane'], ...] as explicit little endian. */
export function elements(list) {
  return join([...list].sort((a, b) => a[0] - b[0]).flatMap(([tag, vr, v]) => {
    let b = bytesOf(vr, v); if (b.length % 2) b = join([b, Uint8Array.of(vr === 'UI' || vr === 'OB' ? 0 : 32)]);
    const head = Uint8Array.of(tag >>> 16 & 255, tag >>> 24, tag & 255, tag >>> 8 & 255, vr.charCodeAt(0), vr.charCodeAt(1));
    return [head, LONG.has(vr) ? join([Uint8Array.of(0, 0), u32(b.length)]) : Uint8Array.of(b.length & 255, b.length >> 8), b];
  }));
}
export function dicom(list, { syntax = '1.2.840.10008.1.2.1', sop = '2.25.1', cls = '1.2.840.10008.5.1.4.1.1.7' } = {}) {
  const meta = elements([[0x00020001, 'OB', Uint8Array.of(0, 1)], [0x00020002, 'UI', cls], [0x00020003, 'UI', sop], [0x00020010, 'UI', syntax], [0x00020012, 'UI', '2.25.7']]);
  return join([new Uint8Array(128), E.encode('DICM'), elements([[0x00020000, 'UL', u32(meta.length)]]), meta, elements([[0x00080016, 'UI', cls], [0x00080018, 'UI', sop], ...list])]);
}
let seed = 5; const noise = () => { seed = Math.imul(seed, 1664525) + 1013904223 | 0; return (seed >>> 16 & 255) / 255 - 0.5; };

/** A made-up X-ray: a step wedge, two "bones" in soft tissue and a 50 mm ruler bar. */
export function xray({ width = 1200, height = 1500, spacing = 0.15, extra = [] } = {}) {
  const px = new Uint16Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = x / width, v = y / height; let t = 0.25;
    const body = 1 - ((u - 0.5) / 0.32) ** 2; if (body > 0) t += 0.9 * Math.sqrt(body) * (0.8 + 0.2 * Math.cos(v * 3));
    for (const c of [0.42, 0.58]) { const r = 0.045 + 0.02 * Math.abs(v - 0.5) ** 1.5 * 4, q = 1 - ((u - c - 0.02 * Math.sin(v * 5)) / r) ** 2; if (q > 0 && v > 0.08 && v < 0.92) t += 0.75 * (1.15 - 0.65 * q) * Math.sqrt(q) + 0.05 * Math.sin(u * 900) * Math.sin(v * 700) * q; }
    if (u > 0.9 && u < 0.96) t += Math.floor(v * 12) * 0.13;
    if (y > height - 60 && y < height - 40 && x >= 60 && x < 60 + 50 / spacing) t += 2;
    px[y * width + x] = Math.max(0, Math.min(4095, 4095 * Math.exp(-t * 0.9) + noise() * 24));
  }
  return dicom([
    [0x00080020, 'DA', '20200101'], [0x00080060, 'CS', 'DX'], [0x00080070, 'LO', 'Synthetic'], [0x00081030, 'LO', 'Test picture'], [0x00100010, 'PN', 'Phantom^Test'], [0x00100020, 'LO', 'PHANTOM-1'], [0x00100030, 'DA', '20100203'], [0x00100040, 'CS', 'O'],
    [0x00181164, 'DS', [spacing, spacing]], [0x0020000D, 'UI', '2.25.11'], [0x0020000E, 'UI', '2.25.12'], [0x00200013, 'IS', '1'], [0x00200020, 'CS', ['L', 'F']],
    [0x00280002, 'US', 1], [0x00280004, 'CS', 'MONOCHROME1'], [0x00280010, 'US', height], [0x00280011, 'US', width], [0x00280100, 'US', 16], [0x00280101, 'US', 12], [0x00280102, 'US', 11], [0x00280103, 'US', 0], [0x00281050, 'DS', '1700'], [0x00281051, 'DS', '3400'], ...extra,
    [0x7FE00010, 'OW', new Uint8Array(px.buffer)]], { cls: '1.2.840.10008.5.1.4.1.1.1.1', sop: '2.25.13' });
}

/** What the made-up CT holds at a patient point in mm, in Hounsfield units. */
export function tissue(x, y, z) {
  const inside = (cx, cy, cz, a, b, c) => ((x - cx) / a) ** 2 + ((y - cy) / b) ** 2 + ((z - cz) / c) ** 2 <= 1;
  if (inside(30, -10, 5, 8, 8, 8)) return 1000;             // a ball of bone, on the patient's left
  if (inside(0, 45, 0, 14, 12, 400)) return 700;            // spine
  if (inside(-38, -5, 0, 24, 34, 45)) return -800;          // a lung on the right only, so left and right differ
  if (inside(0, 0, 0, 80, 60, 400)) return 40;
  return -1000;
}
/** A made-up CT: `count` slices, optionally tilted (degrees) and with uneven gaps. */
export function ct({ count = 40, size = 128, tilt = 0, uneven = false, rough = 0, gap = 3, shift = 0, view = 'axial', uid = '22', number = 1, name = 'Made-up CT', space = '23', sop = uid, extra = [] } = {}) {
  const s = Math.sin(tilt * Math.PI / 180), c = Math.cos(tilt * Math.PI / 180), step = 180 / size;
  return Array.from({ length: count }, (_, i) => {
    const z = (i - (count - 1) / 2) * gap + shift + (uneven && i % 5 === 0 ? 0.8 : 0), front = view === 'coronal', o = front ? [-90 + step / 2, z, 90 - step / 2] : [-90 + step / 2, (-90 + step / 2) * c, z + (-90 + step / 2) * s], px = new Int16Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) px[y * size + x] = (front ? tissue(o[0] + x * step, z, o[2] - y * step) : tissue(o[0] + x * step, o[1] + y * step * c, o[2] + y * step * s)) + 1024 + noise() * rough;
    return dicom([
      [0x00080020, 'DA', '20200101'], [0x00080060, 'CS', 'CT'], [0x0008103E, 'LO', name], [0x00100010, 'PN', 'Phantom^Test'], [0x00100020, 'LO', 'PHANTOM-1'],
      [0x00180050, 'DS', String(gap)], [0x0020000D, 'UI', '2.25.21'], [0x0020000E, 'UI', '2.25.' + uid], [0x00200011, 'IS', String(number)], [0x00200013, 'IS', String(i + 1)], [0x00200032, 'DS', o.map(v => v.toFixed(5))], [0x00200037, 'DS', front ? [1, 0, 0, 0, 0, -1] : [1, 0, 0, 0, c.toFixed(8), s.toFixed(8)]], [0x00200052, 'UI', '2.25.' + space], ...extra,
      [0x00280002, 'US', 1], [0x00280004, 'CS', 'MONOCHROME2'], [0x00280010, 'US', size], [0x00280011, 'US', size], [0x00280030, 'DS', [step, step]], [0x00280100, 'US', 16], [0x00280101, 'US', 16], [0x00280102, 'US', 15], [0x00280103, 'US', 1], [0x00281050, 'DS', '40'], [0x00281051, 'DS', '400'], [0x00281052, 'DS', '-1024'], [0x00281053, 'DS', '1'],
      [0x7FE00010, 'OW', new Uint8Array(px.buffer)]], { cls: '1.2.840.10008.5.1.4.1.1.2', sop: `2.25.${sop}${100 + i}` });
  });
}
/** A made-up ZIP of [name, bytes, { store, flags, method, crc, big }]. `big` writes the records for large files, `parts` marks it as split. */
export function zip(list, { big = false, note = '', before = 0, parts = 0 } = {}) {
  const enc = new TextEncoder(), le = (...v) => { const b = new DataView(new ArrayBuffer(v.reduce((n, [k]) => n + k, 0))); let at = 0; for (const [k, x] of v) { if (k === 2) b.setUint16(at, x, true); else if (k === 4) b.setUint32(at, x, true); else b.setBigUint64(at, BigInt(x), true); at += k; } return new Uint8Array(b.buffer); };
  const out = [new Uint8Array(before)], dir = []; let at = 0, size = 0;
  for (const [name, d, { store = false, flags = 0, method = store ? 0 : 8, crc = zlib.crc32(d), says = d.length } = {}] of list) {
    const n = enc.encode(name), p = store ? d : zlib.deflateRawSync(d), local = join([le([4, 0x04034B50], [2, 20], [2, flags], [2, method], [4, 0], [4, crc], [4, p.length], [4, says], [2, n.length], [2, 5]), n, new Uint8Array(5)]); // Its own extra field differs from the list's
    const extra = big ? le([2, 1], [2, 24], [8, says], [8, p.length], [8, at]) : new Uint8Array(0), full = 0xFFFFFFFF;
    dir.push(join([le([4, 0x02014B50], [2, 20], [2, 20], [2, flags], [2, method], [4, 0], [4, crc], [4, big ? full : p.length], [4, big ? full : says], [2, n.length], [2, extra.length], [2, 3], [2, 0], [2, 0], [4, 0], [4, big ? full : at]), n, extra, enc.encode('abc')]));
    out.push(local, p); at += local.length + p.length; size += dir.at(-1).length;
  }
  out.push(...dir); if (big) out.push(le([4, 0x06064B50], [8, 44], [2, 45], [2, 45], [4, 0], [4, 0], [8, dir.length], [8, dir.length], [8, size], [8, at]), le([4, 0x07064B50], [4, 0], [8, at + size + before], [4, 1]));
  out.push(le([4, 0x06054B50], [2, parts], [2, 0], [2, big ? 0xFFFF : dir.length], [2, big ? 0xFFFF : dir.length], [4, big ? 0xFFFFFFFF : size], [4, big ? 0xFFFFFFFF : at], [2, note.length]), enc.encode(note)); return join(out);
}
