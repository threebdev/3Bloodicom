// The Blood engine behind the library. One WebAssembly copy serves every call and keeps nothing between
// calls: JavaScript owns all data, so there is nothing to close and nothing to leak. If a damaged file ever
// stops the engine, a fresh copy takes over and only that call fails.
let mod = null, wasm = null, mem = null, booting = null;

// What can go wrong with a file is worded in the engine; these three are about the engine itself.
const OWN = { '-18': ['no-memory', 'Not enough memory for this picture.'], '-19': ['needs-load', 'Call await load() once before using the library.'], '-20': ['released', 'The pixels of this file were released; give its bytes back with restore() first.'] };
/** Name and sentence for an error (below 0) or the source of a scale. */
export const wordsFor = k => { try { return new TextDecoder().decode(run(m => m.sized(256, (p, n) => m.x.dcm_words_for(k, p, n)))).split('|'); } catch { return ['engine', 'Something went wrong in the engine.']; } };
export class DicomError extends Error {
  constructor(code, cause) { const [name, text] = OWN[code] || wordsFor(code); super(text, cause && { cause }); this.name = 'DicomError'; this.code = name; }
}
export const check = c => { if (c < 0) throw new DicomError(c); return c; };

const start = () => { const x = new WebAssembly.Instance(mod, {}).exports; x.__wasm_call_ctors?.(); return x; };
const fresh = () => { wasm = start(); mem = wasm.memory; };
/** A separate copy of the engine, for things that stay open (pictures on screen, volumes). */
export function privateEngine() { if (!mod) throw new DicomError(-19); return new Space(start(), true); }
export const compiled = () => mod;

export function boot(source) {
  return booting ||= (async () => {
    mod = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(await source());
    fresh();
  })().catch(e => { booting = null; throw e; });
}

/** Memory of one engine copy: typed views, and scratch space that frees itself. */
export class Space {
  constructor(x, own = false) { this.x = x; this.own = own; this.temp = null; }
  get buf() { return this.x.memory.buffer; }
  take(n) { const p = this.x.blood_alloc(Math.max(n, 16), 16) >>> 0; if (!p) throw new DicomError(-18); return p; }
  drop(p, n) { if (p) this.x.blood_free(p, Math.max(n, 16)); }
  /** Space of `n` bytes until the current `scope` ends. */
  tmp(n) { const p = this.take(n); this.temp.push([p, n]); return p; }
  /** Copy bytes in; returns [address, length]. */
  put(b) { const p = this.tmp(b.byteLength); new Uint8Array(this.buf, p, b.byteLength).set(b instanceof Uint8Array ? b : new Uint8Array(b.buffer, b.byteOffset, b.byteLength)); return [p, b.byteLength]; }
  /** Room for a file of `size` bytes of which only the beginning and the end are there. For questions that need no more, see `enough` in core/src/dicom.blood. */
  sparse(head, tail, size) { const p = this.tmp(size), u = new Uint8Array(this.buf, p, size); u.set(head); u.set(tail, size - tail.length); return [p, size]; }
  nums(a) { const p = this.tmp(a.length * 8); new Float64Array(this.buf, p, a.length).set(a); return [p, a.length]; }
  f64(p, n) { return new Float64Array(this.buf, p, n); }
  scope(fn) {
    const was = this.temp; this.temp = [];
    try { return fn(this); }
    catch (e) { if (this.own && e instanceof WebAssembly.RuntimeError) throw new DicomError(stopped(this.buf), e); throw e; }
    finally { for (const [p, n] of this.temp) this.drop(p, n); this.temp = was; }
  }
  /** Call something whose result size is only known afterwards. */
  sized(guess, call) {
    let n = guess;
    for (;;) {
      const p = this.tmp(n), got = check(call(p, n));
      if (got <= n) return new Uint8Array(this.buf, p, got).slice();
      n = got;
    }
  }
}

/** Why the engine stopped: it can only say that it did, but one that holds over a gigabyte has run out of memory. */
const stopped = buf => buf.byteLength > 2 ** 30 ? -18 : -7;
const LIMIT = 256 << 20;
/** Run one job in the shared engine. */
export function run(fn) {
  if (!wasm) throw new DicomError(-19);
  try { return new Space(wasm).scope(fn); }
  catch (e) {
    if (e instanceof WebAssembly.RuntimeError) { const why = stopped(mem.buffer); fresh(); throw new DicomError(why, e); }
    throw e;
  } finally { if (mem.buffer.byteLength > LIMIT) fresh(); }
}
