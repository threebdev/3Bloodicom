// Runs the engine off the page for the viewer: opens files, decodes, draws. What to draw is decided by the viewer's
// own Blood module on the page, which sends its wishes as plain numbers.
// One study at a time. Opening files makes a new one, and work that is still under way for the old one goes on with that and
// is thrown away with it: nothing of one study can reach the next.
let S = study();
function study({ files = [], known = new Map(), partly = [] } = {}) { return { files, known, partly, stacks: [], painters: new Map(), volumes: new Map(), places: new Set(), build: null }; }
let count = 0; // Every file that is opened gets the next number
const tagLists = [], GONE = Object.assign(new Error('gone'), { gone: true });
const wanted = which => tagLists[which] ||= new TextDecoder().decode(run(m => m.sized(2048, (p, n) => m.x.dcm_view_tags(which, p, n)))).split(',');
/** A tag as text; of a list of codes the first one's meaning. */
const spoken = (file, t) => file.text(t) || (file.has(t) && file.get(t)?.[0]?.text?.('CodeMeaning')) || '';
/** Year to second at which a film was taken, with 1 before it, or its picture made, with 2; empty for anything else. See view/src/when.blood. */
const moment = file => { const n = run(m => m.x.dcm_moment(...m.put(file._head))); return n ? String(n) : ''; };
/** Name and texts of a file as the viewer's module takes them. */
const words = (file, which, name = file.name || '') => name.replace(/\x1e/g, ' ') + '\x1e' + wanted(which).map(t => spoken(file, t).replace(/[\x1e\x1f]/g, ' ')).join('\x1f');
/** The same for a series: the first file's and its moment, the first moment at which one of its films was taken, then which of the texts the other
 *  files do not share, whether films with the same words have other times, and whether the words for the day differ. */
function shared(slices) {
  const files = [...new Set(slices.map(s => s.file))], [a] = files, some = wanted(2), at = files.map(moment), first = at.filter(t => t[0] === '1').sort()[0] || '';
  const was = new Map(), like = files.some((f, i) => { if (!at[i]) return false; const k = wanted(3).map(t => spoken(f, t)).join('\x1f'), now = at[i].slice(0, 13), w = was.get(k); was.set(k, now); return w && w !== now; });
  const day = files.map((f, i) => { const t = at[i], s = f.text('StudyDate'); return t[0] === '1' ? t.slice(0, 9) : t && t.slice(1, 9) !== s ? s + t.slice(0, 13) : s; });
  // Of films that share a series, what each is called and when it was taken: they can be of two days, or from the front and from the side.
  const each = files.length > 1 && files.length === slices.length && files.length < 65 && !['CT', 'MR', 'PT'].includes(a.text('Modality')) ? files.map((f, i) => [wanted(3).map(t => spoken(f, t)).join(' '), at[i], f.text('StudyDate'), f.text('PatientAge')].map(t => t.replace(/[\x1c-\x1f]/g, ' ')).join('\x1d')).join('\x1c') : '';
  const vary = [...wanted(0).map(t => { if (!some.includes(t)) return false; const x = spoken(a, t); return files.some(f => spoken(f, t) !== x); }), at.some(t => t.slice(0, 13) !== at[0].slice(0, 13)), false, false, like, day.some(t => t !== day[0])];
  return enc.encode(words(a, 0, files.length > 1 ? '' : a.name || '') + '\x1f' + at[0] + '\x1f' + first + '\x1f' + each + '\x1f' + vary.map(x => x ? 1 : 0).join(''));
}

// Only headers stay in memory. Pixels are read again from the file when a slice is drawn, so a study of a few
// thousand slices opens on a phone. Drawn slices are kept up to a limit, the oldest go first.
const ROOM = 24e6, near = [];
// The last few files stay whole for a moment: a cine loop reads the same file again and again.
function hold(file) {
  if (!file.blob || file.released) return; const i = near.indexOf(file); if (i >= 0) near.splice(i, 1); near.push(file); let all = near.reduce((n, f) => n + f.bytes.length, 0);
  while (near.length > 1 && all > 8e6) { const k = near.findIndex(f => f !== file && !f.users); if (k < 0) break; const [f] = near.splice(k, 1); all -= f.bytes.length; f.release(); }
}
async function withPixels(file, job) {
  file.users = (file.users || 0) + 1;
  try { if (file.released) { const b = await file.blob.arrayBuffer(); if (file.released) file.restore(new Uint8Array(b)); } return await job(file); }
  finally { file.users--; hold(file); }
}
const sent = view => { const out = view.slice(); return { move: [out.buffer], pixels: out.buffer }; };

/** Is this very file open already? Folders often hold the same picture twice. */
async function again(s, file) {
  const id = file.text('SOPInstanceUID'), mates = s.known.get(id) || []; if (!id) return false;
  for (const f of mates) if (await withPixels(file, () => withPixels(f, () => f.bytes.length === file.bytes.length && f.bytes.every((b, i) => b === file.bytes[i])))) return true;
  mates.push(file); s.known.set(id, mates); return false;
}

const does = {
  async load({ sources, keep }, tell) {
    if (!keep) near.length = 0; const s = S = study(keep ? S : {});
    const problems = [...s.partly]; let done = 0; const zips = []; let puffed = 0; // A cut film that stays open keeps its notice
    // Of many files only the beginnings are read here, some ahead of their turn. A file's pixels are read when it is shown.
    const ahead = []; let next = 0; const more = () => { while (sources.length > 1 && next < sources.length && next < done + 16) { const { data } = sources[next]; (ahead[next++] = data.piece ? data.piece() : pieceOf(data)).catch(() => { }); } };
    for (const { name, data, zip } of sources) {
      more(); const piece = ahead[done]; delete ahead[done]; next = Math.max(next, ++done);
      try {
        // The files in a ZIP line up behind the others. A ZIP in a ZIP is not opened.
        const start = await piece, inside = zip ? null : await unzip(data, name, start && new Uint8Array(start)); if (inside) { const z = { name, hits: 0, junk: [] }; zips.push(z); for (const e of inside) sources.push({ name: e.name.split(/[\\/]/).pop(), data: e, zip: z }); continue; }
        // Films never pack to a hundredth. A ZIP made to keep the viewer busy does, and gets 2 GB.
        if (zip && data.puffed > 100 && (puffed += data.size) > 2e9) throw new DicomError(-26);
        const f = await (start ? openPiece(data, start) : open(data)); f.name = name; if (zip) zip.hits++; if (f.hasPicture) { if (data.arrayBuffer) f.blob = data; if (!await again(s, f)) { hold(f); f.number = count++; s.files.push(f); const n = Number(f.text('NumberOfFrames')); if (n > f.frames && f.compression !== 'unknown') { const p = [name, `${n - f.frames} of ${n} pictures of this file are missing.`, 'partly shown']; problems.push(p); s.partly.push(p); } } } else problems.push([name, f.problem.message]); }
      catch (e) {
        const other = zip && e.code === 'not-dicom', p = [name, other && /\.zip$/i.test(name) ? wordsFor(-24)[1] : e instanceof DicomError ? e.message : 'The file could not be read.']; problems.push(p);
        if (zip) if (other) zip.junk.push(p); else zip.hits++;
      }
      if (done % 20 === 0) tell({ progress: done / sources.length });
    }
    if (s !== S) throw GONE; s.stacks = stacks(s.files); let total = sources.length - zips.length;
    // A ZIP with nothing for this viewer in it is one line, not one for each of its files.
    for (const z of zips) if (!z.hits) { total -= z.junk.length - 1; problems.splice(problems.indexOf(z.junk[0]), z.junk.length, [z.name, wordsFor(-27)[1]]); }
    return { problems, total, series: s.stacks.map(({ slices, unsure, placed }) => {
      return { channels: slices[0].file.channels, unsure, placed, rows: rowsOf(slices), texts: shared(slices), numbers: slices.map(x => x.file.number * 2 ** 24 + x.frame) };
    }) };
  },
  async painter(s, stack, index) {
    const k = stack + '/' + index; let p = s.painters.get(k);
    if (p) { s.painters.delete(k); s.painters.set(k, p); return p; }
    const { file, frame } = s.stacks[stack].slices[index]; p = withPixels(file, f => Painter.create(f, frame)); s.painters.set(k, p);
    try { const q = await p; p.size = q.size; } catch (e) { if (s.painters.get(k) === p) s.painters.delete(k); throw e; }
    let total = 0; for (const q of s.painters.values()) total += q.size || 0;
    for (const [j, q] of s.painters) { if (total <= ROOM) break; if (q.size && j !== k && !s.places.has(j)) { total -= q.size; s.painters.delete(j); } }
    return p;
  },
  /** A small picture of the middle slice, for the list of series. Nothing of it is kept. */
  async thumb({ stack, side }) {
    const s = S.stacks[stack], { file, frame } = s.slices[s.slices.length >> 1];
    const p = await withPixels(file, f => new Painter(f, frame)), sc = file.scale(frame), ax = sc.column || 1, ay = sc.row || 1, z = Math.max(p.width * ax, p.height * ay) / side;
    return sent(p.draw({ matrix: [z / ax, 0, p.width / 2 - z / ax * side / 2, 0, z / ay, p.height / 2 - z / ay * side / 2], width: side, height: side }));
  },
  /** All about a slice: its number and frame, the windows made from its pixels, what its header says; and its texts. */
  async show({ stack, index }) {
    const { file, frame } = S.stacks[stack].slices[index], p = await does.painter(S, stack, index);
    const facts = run(m => { const f = m.put(file._head); for (let n = 128; ;) { const q = m.tmp(n * 8), got = check(m.x.dcm_facts(...f, frame, q, n)); if (got <= n) return Array.from(m.f64(q, got)); n = got; } });
    return { nums: [index, frame, ...p._facts, ...facts], texts: enc.encode(words(file, 1) + '\x1f' + moment(file)) };
  },
  async draw({ stack, index, nums, width, height, places = [] }) {
    S.places = new Set(); for (let i = 0; i < places.length; i += 2) S.places.add(places[i] + '/' + places[i + 1]);
    return sent((await does.painter(S, stack, index))._picture('dcm_paint', nums, width, height));
  },
  async probe({ stack, index, nums }) { return (await does.painter(S, stack, index)).value(...nums)?.real ?? null; },
  tags({ stack, index }) { return withPixels(S.stacks[stack].slices[index].file, f => f.tags()); },
  solid({ stack }, tell) { return block(S, stack, tell).then(() => { }); },
  async cut({ stack, nums, width, height }) { return sent((await block(S, stack))._picture('dcm_block_cut', nums, width, height)); },
  value({ stack, nums }) { return S.volumes.get(stack)?.value(nums) ?? null; },
  async export({ stack, index, type, ...how }) { const { file, frame } = S.stacks[stack].slices[index]; return withPixels(file, () => type === 'jpeg' ? file.toJPEG(frame, how) : file.toPNG(frame, how)); },
  bytes({ stack, index }) { return withPixels(S.stacks[stack].slices[index].file, f => f.bytes.slice()); },
};
/** The block of a series, built when it is not there. One at a time: asking for another ends the one under way. */
async function block(s, stack, tell) {
  const have = s.volumes.get(stack); if (have) return have;
  if (s.build?.stack !== stack) { const b = s.build = { stack }; s.volumes.clear(); b.job = build(s, b).finally(() => { if (s.build === b) s.build = null; }); }
  if (tell) s.build.tell = tell; return s.build.job;
}
async function build(s, b) {
  const k = s.stacks[b.stack], f = k.slices[0].file; if (f.width * f.height * k.slices.length * 2 > 1.2e9) throw new Error('This series is too large for cross-sections on this device.');
  const v = new Volume(k); let t = performance.now();
  for (let i = 0; i < v.depth;) {
    i += await withPixels(k.slices[i].file, () => v._addRun(i, 8)); if (performance.now() - t > 40) { b.tell?.({ progress: i / v.depth }); await new Promise(r => setTimeout(r)); t = performance.now(); }
    if (s !== S || s.build !== b) throw GONE;
  }
  s.volumes.set(b.stack, v); return v;
}
export async function handle({ id, do: what, ...rest }, post) {
  try { const r = await does[what](rest, m => post({ id, ...m })); post({ id, done: r?.pixels || r }, r?.move); }
  catch (e) { if (e === GONE) return post({ id, gone: true }); post({ id, error: ['NotReadableError', 'NotFoundError'].includes(e?.name) ? 'This file has changed or is gone. Please open it again.' : e instanceof DicomError || e?.constructor === Error ? e.message : 'This picture is damaged and could not be shown.' }); }
}
