// NAME: read, show, measure, convert, change and de-identify DICOM files. Not for diagnosis.
import { boot, run, check, privateEngine, compiled, wordsFor, DicomError } from './engine.js';
import { engineBytes } from './wasm.js';
export { DicomError };

/** Start the engine. `open` does this by itself; call it once before using `openSync`. */
export const load = module => boot(module || engineBytes);

// ---- Tags ----

const hex = t => (t >>> 0).toString(16).toUpperCase().padStart(8, '0');
const names = new Map(), numbers = new Map();
function describe(tag) {
  let d = names.get(tag);
  if (!d) {
    d = run(m => { const p = m.tmp(64), n = check(m.x.dcm_keyword(tag, p, 64)), b = new Uint8Array(m.buf, p, 64); return { keyword: String.fromCharCode(...b.subarray(0, n)), vr: b[62] ? String.fromCharCode(b[62], b[63]) : '' }; });
    if (d.vr === 'XS') d.vr = 'US';
    names.set(tag, d);
  }
  return d;
}
const enc = new TextEncoder();
/** Tag number from a keyword ('PatientName'), hex ('00100010' or '0010,0010') or a number. */
export function tagNumber(tag) {
  if (typeof tag === 'number') return tag >>> 0;
  let n = numbers.get(tag);
  if (n === undefined) {
    n = run(m => m.x.dcm_tag_of(...m.put(enc.encode(String(tag).replace(/^0x|[()\s]/g, '')))));
    numbers.set(tag, n);
  }
  if (n < 0) throw new DicomError(-12);
  return n;
}
/** Keyword of a tag number, '' for private and unknown tags. */
export const keyword = tag => describe(tagNumber(tag)).keyword;

// How each kind of value is handed over is decided in the engine: 0 one text, 1 texts, 2 numbers, 3 tags, 4 bytes, 5 items.
const forms = new Map(), decoders = [], SCRIPTS = ['utf-8', 'shift_jis', 'euc-jp', 'euc-kr', 'gbk', 'gb18030'];
const codeOf = vr => vr.charCodeAt(0) << 8 | vr.charCodeAt(1);
const formOf = vr => { let f = forms.get(vr); if (f === undefined) forms.set(vr, f = run(m => m.x.dcm_form(codeOf(vr)))); return f; };
/** Text from the engine: UTF-8, but East Asian letters come as they are in the file, for the platform's own tables. */
const spell = b => { let s = ''; for (let at = 0, n; at < b.length; at += 5 + n) { n = new DataView(b.buffer, b.byteOffset + at + 1).getUint32(0, true); s += (decoders[b[at]] ||= new TextDecoder(SCRIPTS[b[at]])).decode(b.subarray(at + 5, at + 5 + n)); } return s; };
const alone = a => a.length > 1 ? a : a[0] ?? null;

/** Pixels as the engine wants them, and back again: signed ones moved up by half the range. The same step does both. */
function asStored(data, signed) { if (!signed && data instanceof Uint16Array) return data; const out = new Uint16Array(data); if (signed) for (let i = 0; i < out.length; i++) out[i] ^= 32768; return out; }

/** A data set: the file's top level, or one item of a sequence. */
export class DataSet {
  /** @internal */
  constructor(src, from, to, depth) { this._src = src; this._from = from; this._to = to; this._depth = depth; }
  /** @internal */
  _find(tag) {
    const { rows } = this._src;
    for (let i = this._from; i < this._to; i++) if (rows[5 * i] === tag && rows[5 * i + 2] === this._depth) return i;
    return -1;
  }
  has(tag) { return this._find(tagNumber(tag)) >= 0; }
  /** Value in its natural JavaScript form, or undefined when the tag is absent. */
  get(tag) { const i = this._find(tagNumber(tag)); return i < 0 ? undefined : this._src.value(i); }
  /** Value as text, '' when absent. Several values are joined with a backslash, as in the file. */
  text(tag) { const v = this.get(tag); return v == null || v instanceof Uint8Array ? '' : Array.isArray(v) ? (v[0] instanceof DataSet ? '' : v.join('\\')) : String(v); }
  /** The value's bytes as stored. */
  raw(tag) { const i = this._find(tagNumber(tag)); return i < 0 ? undefined : this._src.bytesOf(i); }
  /** Everything here as a plain object with keyword names (hex for private tags). Pixels are left out. */
  toObject() {
    const o = {}, { rows } = this._src;
    for (let i = this._from; i < this._to; i++) {
      if (rows[5 * i + 2] !== this._depth || rows[5 * i] === 0x7FE00010) continue;
      const v = this._src.value(i);
      o[describe(rows[5 * i]).keyword || hex(rows[5 * i])] = Array.isArray(v) && v[0] instanceof DataSet ? v.map(x => x.toObject()) : v;
    }
    return o;
  }
}

/** The platform's number reader is exact to the last digit, but takes more than DICOM allows. */
const number = s => { if (s === '') return null; const x = /^[+-]?(\d+[.,]?\d*|[.,]\d+)(e[+-]?\d+)?$/i.test(s) ? +s.replace(',', '.') : NaN; return Number.isFinite(x) ? x : NaN; };

class Header {
  constructor(bytes, rows, big) { this.bytes = bytes; this.rows = rows; this.big = big; this.n = rows.length / 5; const i = this.first(0x00080005); this.sets = i < 0 ? new Uint8Array(0) : this.bytesOf(i).slice(0, 256); this.nested = false; for (let k = 0; k < this.n; k++) if (rows[5 * k] === 0x00080005 && rows[5 * k + 2]) { this.nested = true; break; } }
  /** The character set for element `i`: an item can have its own, which then holds for everything in it. */
  setsFor(i) {
    const { rows } = this; let deep = rows[5 * i + 2]; if (!this.nested || !deep) return this.sets;
    for (let k = i; k-- > 0 && deep;) { if (rows[5 * k] === 0x00080005 && rows[5 * k + 2] === deep) return this.bytesOf(k).slice(0, 256); if (rows[5 * k] === 0xFFFEE000 && rows[5 * k + 2] === deep - 1) deep -= 2; }
    return this.sets;
  }
  /** A text value as it stands in the file, spelled in letters. */
  words(i, vr) { const b = this.bytesOf(i); return b.length ? run(m => spell(m.sized(b.length * 3 + 64, (p, n) => m.x.dcm_words(...m.put(b), codeOf(vr), ...m.put(this.setsFor(i)), p, n)))) : ''; }
  first(tag) { for (let i = 0; i < this.n; i++) if (this.rows[5 * i] === tag && this.rows[5 * i + 2] === 0) return i; return -1; }
  vr(i) { const v = this.rows[5 * i + 1], s = v ? String.fromCharCode(v >> 8, v & 255) : 'UN'; return s === 'UN' && describe(this.rows[5 * i]).vr || s; }
  bytesOf(i) { return this.bytes.subarray(this.rows[5 * i + 3], this.rows[5 * i + 3] + this.rows[5 * i + 4]); }
  value(i) {
    const vr = this.vr(i), form = formOf(vr); if (form === 5) return this.items(i); const b = this.bytesOf(i); if (form === 4) return b.slice();
    if (form === 2 && vr !== 'DS' && vr !== 'IS') return alone(run(m => { const n = b.length, p = m.tmp(n * 8 + 8), k = check(m.x.dcm_numbers(...m.put(b), codeOf(vr), this.big && this.rows[5 * i] >>> 16 !== 2 ? 1 : 0, p, n + 1)); return Array.from(m.f64(p, k)); }));
    if (form === 3) return alone(run(m => { const n = b.length >> 1, p = m.tmp(n * 8), k = check(m.x.dcm_numbers(...m.put(b), codeOf(vr), this.big ? 1 : 0, p, n)); return Array.from({ length: k >> 1 }, (_, j) => hex(m.f64(p, n)[2 * j] * 65536 + m.f64(p, n)[2 * j + 1])); }));
    const s = this.words(i, vr); return form === 2 ? alone(s.split('\\').map(number)) : form ? alone(s.split('\\')) : s;
  }
  items(i) {
    const { rows, n } = this, deep = rows[5 * i + 2], out = []; let from = 0, k = i + 1;
    for (; k < n && rows[5 * k + 2] > deep; k++) if (rows[5 * k + 2] === deep + 1) { if (from) out.push(new DataSet(this, from, k, deep + 2)); from = k + 1; }
    if (from) out.push(new DataSet(this, from, k, deep + 2));
    return out;
  }
}

// ---- Files ----

/** How many numbers the engine gives for each frame. */
const ROW = 42;

const KINDS = ['none', 'rle', 'jpeg', 'jpeg-lossless', 'jpeg-ls', 'jpeg-2000'];
// Where a scale comes from, as [name, sentence]: the engine words it. Number 8 is a point outside calibrated areas.
const sources = [], sourceOf = k => sources[k] ||= wordsFor(k);
const WINDOWS = ['linear', 'linear-exact', 'sigmoid'];
const voiOf = (w = {}) => [w.center ?? 0, w.width ?? 1, Math.max(0, WINDOWS.indexOf(w.shape)), w.table ?? 0, w.invert ? 1 : 0];

/** Read a file: ArrayBuffer, Uint8Array, Blob or File. Pixels are decoded only when asked for. */
export async function open(source) { const [b] = await Promise.all([bytesFrom(source), load()]); return new DicomFile(b); }
/** The same without waiting, once `load()` has finished. */
export const openSync = bytes => new DicomFile(view(bytes));
const view = b => b instanceof Uint8Array ? b : ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : new Uint8Array(b);
async function bytesFrom(s) {
  if (typeof s === 'string' || s instanceof URL) throw new TypeError('Pass the bytes, a Blob or a File: open(await (await fetch(url)).arrayBuffer())');
  return view(s?.arrayBuffer ? await s.arrayBuffer() : s);
}

/** @internal The beginning of a file, with its last eight bytes behind it: all that sorting and naming needs. A small file whole. */
export const PIECE = 32768;
export const pieceOf = blob => (blob.size > 2 * PIECE ? new Blob([blob.slice(0, PIECE), blob.slice(-8)]) : blob).arrayBuffer();
/** @internal Open a file by that piece. It is then as after `release`. Where the piece does not tell everything, the whole file is read. */
export async function openPiece(blob, piece) {
  await load(); const b = new Uint8Array(piece); if (b.length === blob.size) return new DicomFile(b);
  const head = b.subarray(0, PIECE), tail = b.subarray(PIECE); return check(run(m => m.x.dcm_enough(...m.put(head), ...m.put(tail), blob.size))) ? new DicomFile(head, tail, blob.size) : open(blob);
}

// ---- ZIP files ----

const part = async (blob, from, to) => new Uint8Array(await blob.slice(from, to).arrayBuffer());
/** One file inside a ZIP. It is unpacked each time it is asked for, and its check sum is looked at each time. */
class ZipEntry {
  /** @internal How many times larger it is than what lies in the ZIP. */
  get puffed() { return this.size / Math.max(1, this._.packed); }
  constructor(blob, name, [bad, at, packed, size, crc, deflated]) { this.name = name; this.size = size; this.error = bad ? new DicomError(bad) : null; this._ = { blob, at, packed, crc, deflated }; }
  /** Its bytes as they lie in the ZIP. */
  async _lie() { if (this.error) throw this.error; const { blob, at, packed } = this._, head = await part(blob, at, at + 30), from = at + check(run(m => m.x.dcm_zip_begins(...m.put(head)))); return blob.slice(from, from + packed); }
  /** @internal The beginning, as `pieceOf` gives it, of a file that was not packed; nothing for one that has to be unpacked. A large one that is no DICOM file fails here. */
  async piece() {
    const lie = await this._lie(); if (!this._.deflated) return lie.size > 2 * PIECE ? pieceOf(lie) : this.arrayBuffer(); if (this.size < 4e6) return null;
    const d = await part(lie, 0, 65536); run(m => { const p = m.tmp(140); check(m.x.dcm_unzip(...m.put(d), this.size, 0, p, 140)); check(m.x.dcm_enough(p, 140, 0, 0, this.size)); }); return null;
  }
  async arrayBuffer() {
    const { crc, deflated, packed } = this._, d = new Uint8Array(await (await this._lie()).arrayBuffer()), { size } = this; if (d.length !== packed) throw new DicomError(-22);
    return run(m => { const p = deflated ? m.tmp(size) : 0; check(m.x.dcm_unzip(...m.put(d), size, crc, p, deflated ? size : 0)); return deflated ? new Uint8Array(m.buf, p, size).slice().buffer : d.buffer; });
  }
}

/** The files in a ZIP, or null when `source` is none. Only its list is read; `open` takes each of the files. */
export async function unzip(source, name = source?.name || '', read) {
  await load(); const whole = source instanceof Blob ? null : view(source), start = whole || read || await part(source, 0, 132); // `read`: its beginning, where that is there already
  const kind = run(m => m.x.dcm_is_zip(...m.put(start.subarray(0, 132)))) || (/\.zip$/i.test(name) && String.fromCharCode(...start.subarray(128, 132)) !== 'DICM' ? 1 : 0); if (!kind) return null;
  const blob = whole ? new Blob([whole]) : source, end = await part(blob, Math.max(0, blob.size - 65633), blob.size); // ZIP_END in core/src/zip.blood
  try {
    const [at, size, base] = run(m => { const o = m.tmp(24); check(m.x.dcm_zip_list(...m.put(end), blob.size, o, 3)); return Array.from(m.f64(o, 3)); }), list = await part(blob, at, at + size);
    const rows = run(m => { const l = m.put(list), n = check(m.x.dcm_zip_files(...l, base, blob.size, 0, 0)), o = m.tmp(n * 64); check(m.x.dcm_zip_files(...l, base, blob.size, o, n * 8)); return Array.from(m.f64(o, n * 8)); });
    return Array.from({ length: rows.length / 8 }, (_, i) => { const r = rows.slice(8 * i, 8 * i + 8); return new ZipEntry(blob, new TextDecoder().decode(list.subarray(r[6], r[6] + r[7])), r); });
  } catch (e) { throw kind === 2 && e.code === 'zip-damaged' ? new DicomError(-25) : e; }
}

export class DicomFile extends DataSet {
  constructor(bytes, tail, size) {
    super(null, 0, 0, 0);
    let facts = null;
    for (let turn = 0; ; turn++) {
      const r = run(m => {
        const f = tail ? m.sparse(bytes, tail, size) : m.put(bytes), q = m.tmp(24 * 8), c = check(m.x.dcm_open(...f, q, 24));
        if (c === 1) return m.sized(bytes.length * 4, (p, n) => m.x.dcm_inflate(...f, p, n));
        const o = Array.from(m.f64(q, 24)), cap = o[6], t = m.tmp(cap * 20), n = check(m.x.dcm_tags(...f, t, cap * 5));
        return { o, rows: new Uint32Array(m.buf, t, n * 5).slice() };
      });
      if (r instanceof Uint8Array) { if (turn) throw new DicomError(-7); bytes = r; this._inflated = true; continue; }
      facts = r; break;
    }
    const { o, rows } = facts;
    /** The file's bytes (inflated, if it was deflated). */
    this.bytes = bytes;
    this._src = new Header(bytes, rows, !!o[5]); this._to = rows.length / 5;
    /** True when the file ends early; its header may still be readable. */
    this.cutShort = !!o[3];
    this.hasPicture = !!o[0];
    /** Why there is no picture, as an error, or null. */
    this.problem = o[0] ? null : new DicomError(o[1]);
    this.width = o[7]; this.height = o[8]; this.channels = o[9]; this.frames = o[10];
    this.bitsStored = o[12]; this.signed = !!o[13]; this.compression = KINDS[o[2]] || 'unknown';
    this.tables = o[15]; this.overlays = o[17]; this._deep = o[18] ? 8 : o[12];
    // Most questions need the header only, so only that much is copied for them.
    this._head = o[4] > 0 && o[4] < bytes.length ? bytes.subarray(0, o[4]) : bytes;
    this._frames = new Map();
    if (tail) { this.release(); this._size = size; }
  }

  /**
   * Let go of the pixels and keep the header, for programs with many files open. Tags, scale, windows and
   * plane still work; anything that needs pixels wants `restore(bytes)` first, with the same file's bytes.
   */
  release() {
    if (this._inflated || this._head === this.bytes) return this;
    this._size = this.bytes.length; this._head = this._head.slice(); this._src.bytes = this.bytes = this._head; this.released = true; return this;
  }
  restore(bytes) {
    if (!this.released) return this;
    const b = view(bytes); let same = b.length === this._size; for (let i = 0; same && i < this._head.length; i++) same = b[i] === this._head[i];
    if (!same) throw new DicomError(-11);
    this._src.bytes = this.bytes = b; this._head = b.subarray(0, this._head.length); this.released = false; return this;
  }

  /** Every header element in order, for showing: { tag, keyword, vr, depth, value }. Long values are cut. */
  tags({ limit = 200 } = {}) {
    const s = this._src, out = [];
    for (let i = 0; i < s.n; i++) {
      const tag = s.rows[5 * i], depth = s.rows[5 * i + 2], vr = s.vr(i), size = s.rows[5 * i + 4];
      if (tag === 0xFFFEE000) continue;
      let value;
      if (vr === 'SQ') value = '(sequence)';
      else if (tag === 0x7FE00010) value = '(pixels)';
      else if (formOf(vr) === 4) value = size ? `(${size} bytes)` : '';
      else { let v = s.value(i); if ((vr === 'DS' || vr === 'IS') && [].concat(v).some(Number.isNaN)) v = s.words(i, vr); value = Array.isArray(v) ? v.join(' \\ ') : v == null ? '' : String(v); }
      out.push({ tag: hex(tag), keyword: describe(tag).keyword, vr, depth: depth / 2, value: value.length > limit ? value.slice(0, limit) + '…' : value });
    }
    return out;
  }

  _need(frame, pixels) { if (this.problem) throw this.problem; if (pixels && this.released) throw new DicomError(-20); if (!(frame >= 0 && frame < this.frames)) throw new DicomError(-10); }
  /** @internal The numbers of dcm_frames. */
  _row(frame) {
    this._need(frame);
    let r = this._frames.get(frame);
    if (!r) {
      const n = Math.min(64, this.frames - frame);
      run(m => {
        const p = m.tmp(n * ROW * 8); check(m.x.dcm_frames(...m.put(this._head), frame, p, n * ROW));
        const all = m.f64(p, n * ROW); for (let i = 0; i < n; i++) this._frames.set(frame + i, all.slice(ROW * i, ROW * i + ROW));
      });
      r = this._frames.get(frame);
    }
    return r;
  }

  /** Millimetres per pixel and where that number comes from. */
  scale(frame = 0) {
    const r = this._row(frame), [source, note] = sourceOf(r[4]);
    return { row: r[2], column: r[3], unit: source === 'none' ? 'px' : 'mm', source, note };
  }
  /** Calibrated ultrasound areas: { x0, y0, x1, y1, column, row }. */
  regions() {
    if (!this._regions) this._regions = run(m => { const p = m.tmp(64 * 48), n = check(m.x.dcm_regions(...m.put(this._head), p, 64 * 6)), a = m.f64(p, n * 6); return Array.from({ length: n }, (_, i) => ({ x0: a[6 * i], y0: a[6 * i + 1], x1: a[6 * i + 2], y1: a[6 * i + 3], column: a[6 * i + 4], row: a[6 * i + 5] })); });
    return this._regions;
  }
  /** Length between two points given in pixels: { mm, pixels, source, note }. `mm` is null when unknown. */
  measure([ax, ay], [bx, by], frame = 0) {
    const { source, note } = this.scale(frame), pixels = Math.hypot(bx - ax, by - ay), mm = run(m => m.x.dcm_measure(...m.put(this._head), frame, ax, ay, bx, by));
    if (!Number.isNaN(mm)) return { mm, pixels, source, note };
    const [name, why] = source === 'regions' ? sourceOf(8) : [source, note]; return { mm: null, pixels, source: name, note: why };
  }
  /** Where a slice lies in the patient, or null. */
  plane(frame = 0) {
    const r = this._row(frame);
    return r[5] ? { position: Array.from(r.slice(6, 9)), right: Array.from(r.slice(9, 12)), down: Array.from(r.slice(12, 15)), thickness: r[15] } : null;
  }

  /** Decoded samples as stored: { width, height, channels, data }. Nothing is windowed or rescaled. */
  pixels(frame = 0) {
    this._need(frame, true);
    const { width, height, channels, signed } = this, n = width * height * channels;
    return run(m => {
      const f = m.put(this.bytes), p = m.tmp(n * 2); check(m.x.dcm_decode(...f, frame, p, n));
      const u = new Uint16Array(m.buf, p, n); let data;
      if (signed) { data = new Int16Array(n); for (let i = 0; i < n; i++) data[i] = u[i] - 32768; }
      else data = this._deep <= 8 ? Uint8Array.from(u) : u.slice();
      return { width, height, channels, data };
    });
  }
  /**
   * Like `pixels`, without holding up the page: JPEG 2000 is spread over several cores where the browser
   * allows workers. Everything else is quick enough to run in place.
   */
  async pixelsAsync(frame = 0) { const u = await spread(this, frame); return u ? { width: this.width, height: this.height, channels: this.channels, data: this.signed ? new Int16Array(asStored(u, true).buffer) : this._deep <= 8 ? Uint8Array.from(u) : u } : this.pixels(frame); }
  /** What stored values mean (Hounsfield units on CT): rescale or the file's modality table. */
  realValues(stored, frame = 0) {
    this._need(frame); const many = typeof stored !== 'number', a = many ? Array.from(stored) : [stored], up = this.signed ? 32768 : 0;
    const r = run(m => { const q = m.nums(a.map(v => v + up)); check(m.x.dcm_values(...m.put(this._head), frame, ...q)); return Array.from(m.f64(...q)); });
    return many ? r : r[0];
  }

  /** Windows the file suggests: { name, center, width, shape } and { name, table }. */
  windows(frame = 0) {
    this._need(frame);
    const w = run(m => { const p = m.tmp(16 * 32), n = check(m.x.dcm_windows(...m.put(this._head), frame, p, 64)); return Array.from(m.f64(p, n * 4)); });
    const names = this.text('WindowCenterWidthExplanation').split('\\'), out = [];
    for (let i = 0; i < w.length; i += 4) out.push({ name: names[w[i + 3]]?.trim() || (w.length > 4 ? `Window ${i / 4 + 1}` : 'Window'), center: w[i], width: w[i + 1], shape: WINDOWS[w[i + 2]] });
    for (let i = 1; i <= this.tables; i++) out.push({ name: this.tables > 1 ? `Table ${i}` : 'Table', table: i });
    return out;
  }
  /** Windows made from the pixels: most of the values, or all of them. */
  autoWindow(frame = 0, { all = false, pixels } = {}) { return this._looks(frame, all ? 3 : 0, pixels); }
  _looks(frame, at, have) {
    this._need(frame); if (this.channels > 1) return { center: 128, width: 256, shape: 'linear' };
    return this._withPixels(frame, (m, f, px) => { const q = m.tmp(80); check(m.x.dcm_auto(...f, frame, ...px, q, 10)); return windowAt(m.f64(q, 10), at); }, have);
  }
  /** The window to start with: the file's first, its table, or one made from the pixels. A film's own window can belong to another kind of picture, so its pixels are looked at: hand them over when they are decoded already. */
  window(frame = 0, { pixels } = {}) {
    const w = this.channels > 1 ? null : this.windows(frame)[0]; if (w && (this.frames > 1 || this.released || this.plane(frame))) return w;
    let a; try { a = this._looks(frame, 6, pixels); } catch (e) { if (w) return w; throw e; }
    return w && w.table === a.table && w.center === a.center && w.width === a.width ? w : a;
  }

  _withPixels(frame, fn, have) {
    this._need(frame, true); const n = this.width * this.height * this.channels;
    if (have?.data.length === n) return run(m => fn(m, m.put(this.bytes), [m.put(asStored(have.data, this.signed))[0], n]));
    return run(m => { const f = m.put(this.bytes), p = m.tmp(n * 2); check(m.x.dcm_decode(...f, frame, p, n)); return fn(m, f, [p, n]); });
  }
  _export(form, frame, { window, invert = false, turn = 0, flip = false, overlays = false, quality = 90 } = {}) {
    if (turn % 90) throw new DicomError(-13); const n = this.width * this.height * this.channels, w = window ? voiOf({ ...window, invert }) : [0, 1, 0, -1, invert ? 1 : 0];
    return this._withPixels(frame, (m, f, px) => { const o = m.nums([...w, (((turn / 90) % 4) + 4) % 4, flip ? 1 : 0, overlays ? 1 : 0, form, quality]); return m.sized(form === 3 ? n : form === 2 ? n * 2 + 4096 : n + 4096, (p, q) => m.x.dcm_export(...f, frame, ...px, ...o, p, q)); });
  }
  /** Finished picture at full size as RGBA, ready for ImageData. `turn` is in degrees clockwise, after `flip`. */
  render(frame = 0, options = {}) {
    const g = this._export(3, frame, options), side = Math.abs((options.turn || 0) / 90) % 2, width = side ? this.height : this.width, height = side ? this.width : this.height;
    const data = new Uint8ClampedArray(width * height * 4), out = new Uint32Array(data.buffer), c = this.channels;
    if (c === 1) for (let i = 0; i < out.length; i++) out[i] = 0xFF000000 | g[i] * 0x010101; else for (let i = 0; i < out.length; i++) out[i] = 0xFF000000 | g[3 * i + 2] << 16 | g[3 * i + 1] << 8 | g[3 * i];
    return { width, height, data };
  }
  /** Full-size PNG. `bits: 16` keeps 65,536 gray levels. The pixel size is written into the file when known. */
  toPNG(frame = 0, options = {}) { return this._export(options.bits === 16 ? 2 : 0, frame, options); }
  /** Full-size JPEG, `quality` 1 to 100. */
  toJPEG(frame = 0, options = {}) { return this._export(1, frame, options); }

  /**
   * The file again with top-level tags changed: edit({ PatientName: 'New^Name', StudyDescription: null }).
   * null removes a tag. Everything else, pixels and private tags included, keeps its bytes.
   */
  edit(changes) { if (this.released) throw new DicomError(-20); const e = pack(changes); return run(m => m.sized(this.bytes.length + e.length + 8192, (p, n) => m.x.dcm_edit(...m.put(this.bytes), ...m.put(e), p, n))); }

  /**
   * The file again without the patient (PS3.15 Basic Profile): { bytes, burnedIn }.
   * Give files of one study the same `key` (16 characters or more), so their new UIDs still match.
   * Words that are part of the picture itself are NOT removed; `burnedIn` says what the file claims about them.
   */
  deidentify({ key, keep = [], shiftDays = 0, set = {} } = {}) {
    if (this.released) throw new DicomError(-20);
    const k = typeof key === 'string' ? enc.encode(key) : key || crypto.getRandomValues(new Uint8Array(32)); if (k.length < 16) throw new DicomError(-13);
    const e = pack(set), tags = Uint32Array.from(keep, tagNumber);
    return run(m => { const q = m.tmp(16), bytes = m.sized(this.bytes.length + e.length + 8192, (p, n) => m.x.dcm_deidentify(...m.put(this.bytes), ...m.put(e), ...m.put(k), m.put(tags)[0], tags.length, shiftDays, q, 2, p, n)); return { bytes, burnedIn: ['no', 'yes', 'not said'][m.f64(q, 1)[0]] }; });
  }
}

/** Changes as bytes: tag, kind (0 text, 1 raw, 2 remove), length, value. */
function pack(changes) {
  const parts = Object.entries(changes).map(([k, v]) => { const raw = v instanceof Uint8Array; return [tagNumber(k), v == null ? 2 : raw ? 1 : 0, v == null ? new Uint8Array(0) : raw ? v : enc.encode(Array.isArray(v) ? v.join('\\') : String(v))]; });
  const out = new Uint8Array(parts.reduce((n, p) => n + 12 + p[2].length, 0)), dv = new DataView(out.buffer); let at = 0;
  for (const [t, kind, b] of parts) { dv.setUint32(at, t, true); dv.setUint32(at + 4, kind, true); dv.setUint32(at + 8, b.length, true); out.set(b, at + 12); at += 12 + b.length; }
  return out;
}

// JPEG 2000 falls apart into independent blocks. Each helper is a small engine of its own that gets a parcel
// of compressed blocks and sends back their values, so no shared memory (and no special page headers) is needed.
const HELPER = `let x;onmessage=async({data:{mod,orders,size}})=>{try{if(!x){x=(await WebAssembly.instantiate(mod,{})).exports;x.__wasm_call_ctors?.()}
const n=orders.byteLength,b=size*2,p=x.blood_alloc(Math.max(n,16),16)>>>0,q=x.blood_alloc(Math.max(b,16),16)>>>0;new Uint8Array(x.memory.buffer,p,n).set(new Uint8Array(orders));
const c=x.dcm_work(p,n,q,size),out=x.memory.buffer.slice(q,q+b);x.blood_free(p,Math.max(n,16));x.blood_free(q,Math.max(b,16));c<0?postMessage({c}):postMessage({out},[out])}catch(e){postMessage({c:-7})}}`;
let crew = [], rest = 0, turn = Promise.resolve();
const dismiss = () => { for (const h of crew) h.terminate(); crew = []; };
const ask = (h, msg, move) => new Promise((ok, no) => { h.onmessage = e => ok(e.data); h.onerror = e => { e.preventDefault?.(); no(e); }; h.postMessage(msg, move); });
function spread(file, frame) {
  file._need(frame, true);
  const cores = Math.min(globalThis.navigator?.hardwareConcurrency || 1, 6);
  if (file.compression !== 'jpeg-2000' || cores < 2 || typeof Worker === 'undefined' || typeof document === 'undefined' && typeof WorkerGlobalScope === 'undefined' || file.width * file.height < 5e5) return Promise.resolve(null);
  return turn = turn.then(async () => {
    clearTimeout(rest);
    try {
      const n = cores * 4, count = file.width * file.height * file.channels;
      const job = run(m => {
        const f = m.put(file.bytes), s = m.tmp(n * 8); check(m.x.dcm_orders(...f, frame, s, n * 2, 16, 0));
        const sizes = new Uint32Array(m.buf, s, n * 2).slice(), room = sizes.subarray(n).reduce((a, b) => a + b, 0), o = m.tmp(room);
        check(m.x.dcm_orders(...f, frame, s, n * 2, o, room)); let from = o, at = 0; const parts = [];
        for (let k = 0; k < n; k++) { if (sizes[k]) parts.push({ size: sizes[k], at, orders: m.buf.slice(from, from + sizes[n + k]) }); from += sizes[n + k]; at += sizes[k]; }
        return { parts, total: at };
      });
      if (!job.total) return null;
      if (!crew.length) { const url = URL.createObjectURL(new Blob([HELPER], { type: 'text/javascript' })); for (let i = 0; i < cores; i++) crew.push(new Worker(url)); URL.revokeObjectURL(url); }
      const pile = new Uint8Array(job.total * 2);
      await Promise.all(crew.map(async h => { for (let p; p = job.parts.shift();) { const r = await ask(h, { mod: compiled(), orders: p.orders, size: p.size }, [p.orders]); if (!r.out) throw new DicomError(r.c); pile.set(new Uint8Array(r.out), p.at * 2); } }));
      return run(m => { const px = m.tmp(count * 2); check(m.x.dcm_join(...m.put(file.bytes), frame, m.put(pile)[0], job.total, px, count)); return new Uint16Array(m.buf, px, count).slice(); });
    } catch { dismiss(); return null; } finally { rest = setTimeout(dismiss, 8000); rest?.unref?.(); }
  });
}

// ---- One picture that stays open, for screens ----

/** Something that stays in an engine copy of its own, so that letting go of the object frees all of its memory. */
class Kept {
  /** @internal `make(m, out, handle)` builds it and says how many of the `n` numbers in `out` it filled. */
  constructor(n, make) { const m = this._m = privateEngine(); this._out = 0; this._size = 0; m.scope(() => { const q = m.tmp(n * 8), h = m.tmp(8); check(make(m, q, h)); this._facts = Array.from(m.f64(q, n)); this._h = new BigUint64Array(m.buf, h, 1)[0]; }); }
  /** Memory it holds, in bytes. */
  get size() { return this._m.buf.byteLength; }
  /** @internal A picture of `width` x `height` made by the export `what` from the numbers `n`. */
  _picture(what, n, width, height) {
    const m = this._m, need = width * height * 4; if (this._size < need) { m.drop(this._out, this._size); this._out = m.take(need); this._size = need; }
    m.scope(() => check(m.x[what](this._h, ...m.nums(n), width, height, this._out, width * height))); return new Uint8ClampedArray(m.buf, this._out, need);
  }
}
const windowAt = (a, i) => i === 6 && a[9] ? { table: a[9] } : { center: a[i], width: a[i + 1], shape: WINDOWS[a[i + 2]] };

/** A frame decoded once and drawn many times, at any zoom, turn and window. */
export class Painter extends Kept {
  constructor(file, frame = 0, { data } = {}) {
    file._need(frame, true); super(10, (m, q, h) => m.x.dcm_painter(...m.put(file.bytes), frame, ...(data ? m.put(data).map((v, i) => i ? v / 2 : v) : [m.tmp(2), 0]), q, 10, h, 1));
    this.file = file; this.frame = frame; this.width = file.width; this.height = file.height; this.channels = file.channels; this.auto = windowAt(this._facts, 0); this.full = windowAt(this._facts, 3); this.window = windowAt(this._facts, 6);
  }
  /** Same, but JPEG 2000 is decoded on several cores first. */
  static async create(file, frame = 0) { return new Painter(file, frame, { data: await spread(file, frame) }); }
  /**
   * Draw to RGBA. `matrix` [a, b, c, d, e, f] takes a screen point to a picture point:
   * u = a x + b y + c, v = d x + e y + f. Returns a view that is valid until the next call.
   */
  draw({ matrix, width, height, window = this.window, invert = false, overlays = false }) { return this._picture('dcm_paint', [...matrix, ...voiOf({ ...window, invert }), overlays ? 1 : 0], width, height); }
  /** Stored and real value under a picture point, or null outside and on colour pictures. */
  value(x, y) { const m = this._m; return m.scope(() => { const q = m.tmp(16); return m.x.dcm_paint_value(this._h, x, y, q, 2) === 1 ? { stored: m.f64(q, 2)[0], real: m.f64(q, 2)[1] } : null; }); }
}

// ---- Series and volumes ----

/** @internal */
export function rowsOf(slices) { const rows = new Float64Array(slices.length * ROW); slices.forEach((s, i) => rows.set(s.file._row(s.frame), ROW * i)); return rows; }
/**
 * Sort files into stacks of parallel slices. Each stack is { slices: [{ file, frame }], placed, unsure }.
 * Pictures of different patients, and those that differ in direction or size, never share a stack. Scans and phases that lie
 * among each other go to different stacks, told apart by what their headers say. `unsure` is true when the headers do not tell
 * which of them belong together: such a stack may mix them.
 */
export function stacks(files) {
  const groups = new Map();
  for (const file of files) { if (!file.hasPicture) continue; const k = file.text('SeriesInstanceUID'); (groups.get(k) || groups.set(k, []).get(k)).push(file); }
  const out = [];
  for (const list of groups.values()) {
    const all = list.flatMap(file => Array.from({ length: file.frames }, (_, frame) => ({ file, frame }))), rows = rowsOf(all);
    const seats = run(m => { const p = m.tmp(all.length * 12); check(m.x.dcm_arrange(...m.nums(rows), p, all.length * 3)); return new Uint32Array(m.buf, p, all.length * 3).slice(); });
    const got = [];
    all.forEach((s, i) => { (got[seats[3 * i]] ||= { slices: [], placed: !!s.file._row(s.frame)[5] && seats[3 * i + 2] < 2, unsure: !!(seats[3 * i + 2] & 1) }).slices[seats[3 * i + 1]] = s; });
    out.push(...got.filter(Boolean));
  }
  return out;
}

/** Slices as one solid block that can be cut in any direction. Fill it with `add` (or `fill` for all). */
export class Volume extends Kept {
  constructor(stack) {
    const s = stack.slices, f = s[0].file; if (s.length < 3 || !stack.placed || stack.unsure || s.some(x => x.file.channels !== 1)) throw new DicomError(-16);
    const rows = rowsOf(s);
    super(11, (m, q, h) => m.x.dcm_block(...m.nums(rows), ...m.nums(s.flatMap(x => [x.file.bitsStored, x.file.signed ? 1 : 0])), q, 11, h, 1)); const [step, widest, ...g] = this._facts;
    this.slices = s; this.width = f.width; this.height = f.height; this.depth = s.length; this.scale = { row: rows[2], column: rows[3], slice: step };
    /** Largest distance between neighbours; well above `scale.slice` means slices are missing or unevenly spaced. */
    this.widestGap = widest; this.gaps = widest > step * 1.5;
    this.right = Array.from(rows.slice(9, 12)); this.down = Array.from(rows.slice(12, 15)); this.origin = Array.from(rows.slice(6, 9)); this.normal = g.slice(0, 3); this.extent = g.slice(3, 6);
    /** Middle of the block in patient coordinates (mm). */
    this.center = g.slice(6, 9); this.filled = 0;
  }
  /** Width, height and depth in mm. */
  get size() { return this.extent; }
  /** Decode slice `i` into the block. */
  add(i) { const { file, frame } = this.slices[i], m = this._m; file._need(frame, true); m.scope(() => check(m.x.dcm_block_add(this._h, i, ...m.put(file.bytes), frame))); this.filled++; return this; }
  /** @internal How many slices from `i` on are neighbouring frames of one file, up to `most`, and which way they run. */
  _run(i, most) { const s = this.slices, { file, frame } = s[i], by = s[i + 1]?.file === file ? s[i + 1].frame - frame : 0; let n = 1; if (Math.abs(by) === 1) while (n < most && s[i + n]?.file === file && s[i + n].frame === frame + by * n) n++; return [n, by || 1]; }
  /** @internal Decode slice `i` and the neighbouring frames after it; returns how many. */
  _addRun(i, most = 32) { const { file, frame } = this.slices[i], [n, by] = this._run(i, most), m = this._m; file._need(frame, true); m.scope(() => check(m.x.dcm_block_run(this._h, i, ...m.put(file.bytes), frame, n, by))); this.filled += n; return n; }
  fill() { for (let i = 0; i < this.depth;) i += this._addRun(i); return this; }
  /** Unit directions of a standard view: 'axial', 'coronal', 'sagittal' (patient left on the right of the screen) or 'original'. */
  view(name) {
    const v = { axial: [[1, 0, 0], [0, 1, 0]], coronal: [[1, 0, 0], [0, 0, -1]], sagittal: [[0, 1, 0], [0, 0, -1]] }[name];
    return v ? { right: v[0], down: v[1] } : { right: this.right, down: this.down };
  }
  /**
   * Draw a flat cut to RGBA. `at` is the patient point in the middle of the screen, `right` and `down` its
   * directions, `mm` the size of a screen pixel. `slab` (mm) with `mode` 'mean', 'max' or 'min' merges a thick layer.
   */
  cut({ at = this.center, right = this.right, down = this.down, mm, width, height, window, invert = false, slab = 0, mode = 'max', back = 0xFF000000 }) { return this._picture('dcm_block_cut', [...at, ...right, ...down, mm, slab, { mean: 0, max: 1, min: 2 }[mode] ?? 1, ...voiOf({ ...window, invert }), back >>> 0], width, height); }
  /** Real value (HU on CT) at a patient point, or null outside. */
  value([x, y, z]) { const v = this._m.x.dcm_block_value(this._h, x, y, z); return Number.isNaN(v) ? null : v; }
}

/** The compiled engine, to hand to a worker: worker calls load(module) and skips compiling. */
export const engineModule = compiled;
