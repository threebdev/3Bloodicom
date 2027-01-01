// NAME viewer: <dicom-viewer> for any page. Not for diagnosis.
// This file is only the window. What is shown, where, and what every press does is decided by the viewer's module,
// which is written in Blood (view/) and runs on the page; the engine that reads and draws files runs in a worker.
// Both answer in plain numbers and texts, and this file puts them on the page.
const enc = new TextEncoder(), dec = new TextDecoder();
let glass; const module = () => glass ||= unpack(GLASS).then(b => WebAssembly.compile(b));

/** One viewer's logic. `call` says what happened; the answer is a list of orders, see view/src/viewer.blood. */
class Mind {
  constructor(mod) { this.x = new WebAssembly.Instance(mod, {}).exports; this.x.__wasm_call_ctors?.(); this.h = this.x.dcm_viewer(); }
  call(what, nums, rest) {
    const { x } = this, a = enc.encode(what), b = typeof rest === 'string' ? enc.encode(rest) : rest, n = nums.length, all = 8 * n + 8 + a.length + b.length, p = x.blood_alloc(all, 16) >>> 0, at = p + 8 * n + 8;
    let m = x.memory.buffer; new Float64Array(m, p, n).set(nums); new Uint8Array(m, at, a.length).set(a); new Uint8Array(m, at + a.length, b.length).set(b);
    x.dcm_viewer_call(this.h, at, a.length, p, n, at + a.length, b.length, p + 8 * n, 2);
    const [floats, size] = new Uint32Array(x.memory.buffer, p + 8 * n, 2).slice(); x.blood_free(p, all); if (!size) return [];
    const q = x.blood_alloc(8 * floats + size, 16) >>> 0; x.dcm_viewer_orders(this.h, q, floats, q + 8 * floats, size); m = x.memory.buffer;
    const side = new Float64Array(m, q, floats).slice(), text = dec.decode(new Uint8Array(m, q + 8 * floats, size)); x.blood_free(q, 8 * floats + size);
    return JSON.parse(`[${text}]`, floats ? (_, v) => typeof v === 'string' && v.charCodeAt(0) === 1 ? side[+v.slice(1)] : v : undefined);
  }
}

/** The worker ended while files were being added. Its successor holds nothing, so the new files must not join what was there. */
const EMPTY = 'The files that were open are gone. Please open all of them again.';

/** The engine in a worker, or on this page where workers are not allowed. */
class Desk {
  constructor() {
    this.wait = new Map(); this.n = 0;
    const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
    try { this.w = new Worker(url); this.w.onmessage = e => this.hear(e.data); this.w.onerror = e => { e.preventDefault?.(); this.home(); }; }
    catch { this.home(); }
  }
  // Workers can be forbidden by a page's rules. The same code then runs here instead, a little less smoothly.
  home() {
    if (this.local) return; this.w?.terminate(); this.w = null; this.anew?.();
    this.local = import(URL.createObjectURL(new Blob([WORKER + '\nexport { handle };'], { type: 'text/javascript' })));
    for (const [id, j] of this.wait) if (j.msg.keep) { this.wait.delete(id); j.no(new Error(EMPTY)); } else this.local.then(m => m.handle({ ...j.msg, id }, r => this.hear(r)), e => j.no(e));
  }
  hear(d) { const j = this.wait.get(d.id); if (!j) return; if (d.progress != null) return j.tell?.(d.progress); this.wait.delete(d.id); d.gone || d.error ? j.no(Object.assign(new Error(d.error), { gone: d.gone })) : j.ok(d.done); }
  ask(what, msg = {}, tell) { return new Promise((ok, no) => { const id = ++this.n, m = { ...msg, do: what }; this.wait.set(id, { ok, no, tell, msg: m }); if (this.w) this.w.postMessage({ ...m, id }); else this.local.then(x => x.handle({ ...m, id }, r => this.hear(r)), no); }); }
  close() { this.w?.terminate(); const all = [...this.wait.values()]; this.wait.clear(); for (const j of all) j.no(Object.assign(new Error('gone'), { gone: true })); } // whoever waits is told, or the next opening would wait for ever
}

/** The answer to a question about a study that is no longer open. Nobody waits for it. */
const GONE = Symbol('gone');
const text = (tag, t) => { const e = document.createElement(tag); e.textContent = t; return e; };
const put = (cv, px, w, h) => { if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } cv.getContext('2d', { alpha: false }).putImageData(new ImageData(new Uint8ClampedArray(px), w, h), 0, 0); };
const blank = cv => { cv.width = cv.width; };

/** One place of the grid: its canvas, lines, words and slider, and what fingers do there. */
class Place {
  constructor(v) {
    this.v = v; const el = this.el = v.shadowRoot.querySelector('template.place').content.firstChild.cloneNode(true), q = s => el.querySelector(s);
    this.cv = q('canvas'); this.over = q('svg'); this.hud = ['tl', 'bl', 'br', 'et', 'er'].map(k => q('.' + k)); this.slide = q('.slide'); this.lens = q('.loupe'); this.W = this.H = this.dpr = 0;
    const on = (t, f, o) => el.addEventListener(t, f, o), act = (what, ...n) => v.act(what, [this.k, ...n]);
    const at = e => { if (this.measure()) v.act('resized'); const r = el.getBoundingClientRect(); return [(e.clientX - r.left) * this.dpr, (e.clientY - r.top) * this.dpr]; };
    this.slide.oninput = () => act('slide', +this.slide.value);
    on('pointerdown', e => { if (e.target === this.slide) return void act('hold'); if (performance.now() < v.deaf) return; /* The second tap of a double tap on an answer */ try { el.setPointerCapture(e.pointerId); } catch { } act('down', e.pointerId, ...at(e), e.button); });
    on('pointermove', e => act('move', e.pointerId, ...at(e), e.pointerType === 'mouse' && e.target !== this.slide ? 1 : 0, e.timeStamp));
    on('pointerleave', e => { if (e.pointerType === 'mouse') act('left'); });
    on('pointerup', e => act('up', e.pointerId, performance.now())); on('pointercancel', e => act('cancel', e.pointerId));
    const held = on => e => el.classList.toggle('held', on && e.pointerType === 'touch' && e.target !== this.slide && v.bar.querySelector('[data-t=scroll]').getAttribute('aria-pressed') !== 'true'); on('pointerdown', held(true)); on('pointerup', held(false)); on('pointercancel', held(false)); // The words fade under a finger, or they would hide what it points at
    on('contextmenu', e => e.preventDefault());
    on('wheel', e => { e.preventDefault(); const lines = e.deltaMode ? 1 : 0; /* Asked first: Firefox then answers in lines */ act('wheel', ...at(e), e.deltaY, lines, e.ctrlKey ? 1 : 0); }, { passive: false });
    on('dragover', e => { if (e.dataTransfer.types.includes('text/x-series')) e.preventDefault(); });
    on('drop', e => { const id = e.dataTransfer.getData('text/x-series'); if (id !== '') { e.preventDefault(); act('focus'); v.act('pick', [+id]); } });
  }
  get k() { return this.v.panes.indexOf(this); }
  /** A page can scale the viewer without a word, so this is asked again at every touch. True when the size has changed. */
  measure() {
    const r = this.el.getBoundingClientRect(); if (!r.width && this.W) return false; // Hidden for a moment: nothing to measure
    const d = Math.min(devicePixelRatio || 1, 2), W = Math.max(1, Math.round(r.width * d)), H = Math.max(1, Math.round(r.height * d));
    if (W !== this.W || H !== this.H || d !== this.dpr) { this.W = W; this.H = H; this.dpr = d; this.v.act('size', [this.k, W, H, d]); return true; }
  }
  /** One request at a time, always for the newest state. */
  async paint() {
    this.again = true; if (this.busy) return; this.busy = true;
    await this.v.job(async () => {
      while (this.again && this.k >= 0) {
        this.again = false; this.measure(); const how = this.v.act('frame', [this.k]);
        if (how) { const { turn } = this, px = await this.v.want(how.do, how); if (turn !== this.turn) { this.again = true; continue; } put(this.cv, px, how.width, how.height); if (this.old) { this.old = false; blank(this.lens.firstChild); } } else if (how !== false) this.cv.width = this.cv.width;
        if (this.k >= 0) this.v.act('painted', [this.k]);
      }
    }, e => orders.say(this.v, e.message, true));
    this.busy = false; if (this.again && this.k >= 0) this.paint();
  }
  async magnify(...spot) {
    this.spot = spot; if (this.near) return; this.near = true;
    await this.v.job(async () => { for (let s; (s = this.spot) && this.k >= 0;) { this.spot = null; const how = this.v.act('lens_frame', [this.k, ...s]), { turn } = this, px = how && await this.v.want(how.do, how), c = this.lens.firstChild; if (turn !== this.turn) continue; if (how && !this.lens.hidden) put(c, px, how.width, how.height); else if (how !== false) blank(c); } }, () => { });
    this.near = false;
  }
}

/** What the viewer's module can ask of the page. */
const orders = {
  grid(v, n) {
    while (v.panes.length > n) { const p = v.panes.pop(); v.watch?.unobserve(p.el); p.el.remove(); }
    while (v.panes.length < n) { const p = new Place(v); v.panes.push(p); v.grid.append(p.el); v.watch?.observe(p.el); }
    v.grid.className = 'panes ' + ['', '', 'two', 'three', 'four', '', 'six'][n]; v.all.classList.toggle('many', n > 1); for (const p of v.panes) p.measure();
  },
  wipe(v, k) { const p = v.panes[k]; if (!p) return; p.turn = {}; blank(p.cv); blank(p.lens.firstChild); p.over.innerHTML = ''; for (const h of p.hud) h.textContent = ''; }, // This place holds something else now: what it showed goes at once, and what is still being drawn for it is not put up
  late(v, k) { const p = v.panes[k]; if (p) { p.turn = {}; p.old = true; } }, // What is still being drawn for it is of an earlier film or slice
  on(v, k) { v.active = v.panes[k]; v.panes.forEach((p, i) => p.el.classList.toggle('on', i === k)); },
  show(v, k, ticket, stack, index) { v.job(async () => { const r = await v.want('show', { stack, index }); v.act('shown', [k, ticket, ...r.nums], r.texts); }, e => v.act('not_shown', [k, ticket], e.message)); },
  solid(v, ticket, stack, index) { v.blocks++; v.job(async () => { await v.want('solid', { stack }, p => v.act('progress', [p, ticket])); const r = await v.want('show', { stack, index }); v.act('solid_ready', [0, ticket, ...r.nums], r.texts); }, e => v.act('solid_failed', [0, ticket], e.message), () => v.blocks--); },
  paint(v, k) { v.panes[k]?.paint(); },
  probe(v, k, id, how) { v.job(async () => { const r = await v.want(how.do, how); v.act('probed', r == null ? [k, id] : [k, id, r]); }, () => v.act('probed', [k, id])); },
  svg(v, k, box, lines) { const o = v.panes[k]?.over; if (o) { o.setAttribute('viewBox', box); o.innerHTML = lines; } }, // numbers and units only, no words from files
  hud(v, k, words, slide, many, small) {
    const p = v.panes[k]; if (!p) return; words.forEach((t, i) => { p.hud[i].textContent = t; }); p.el.classList.toggle('has', many); p.el.classList.toggle('small', small); p.slide.hidden = !slide;
    if (slide) { const [min, max, step, value] = slide; Object.assign(p.slide, { min, max, step: step || 'any' }); p.slide.value = value; }
  },
  lens(v, k, left, top, x, y) { const p = v.panes[k]; if (!p) return; p.lens.hidden = left == null; if (left == null) { p.spot = null; blank(p.lens.firstChild); return; } p.lens.style.left = left + 'px'; p.lens.style.top = top + 'px'; p.magnify(x, y); },
  bar(v, on, hidden, dead, views, now) {
    for (const b of v.bar.querySelectorAll('button')) { const t = b.dataset.t; b.hidden = hidden.includes(t); b.setAttribute('aria-pressed', on.includes(t)); b.disabled = dead; }
    v.views.hidden = !views.length; for (const b of v.views.querySelectorAll('button')) { b.hidden = !views.includes(b.dataset.l); b.setAttribute('aria-pressed', b.dataset.l === now); }
  },
  list(v, all, ask = '', word = false) {
    v.seen.disconnect(); v.thumbs = []; v.strip.hidden = !all.length;
    v.strip.replaceChildren(...all.map(([stack, title, small], i) => {
      const b = v.shadowRoot.querySelector('template.entry').content.firstChild.cloneNode(true); b.dataset.stack = stack; b.title = b.querySelector('b').textContent = title; b.querySelector('small').textContent = small;
      b.onclick = () => v.act('pick', [i]); b.ondragstart = e => { e.dataTransfer.setData('text/x-series', String(i)); e.dataTransfer.effectAllowed = 'copy'; }; v.seen.observe(b); return b;
    }));
    if (ask) v.strip.append(Object.assign(text(word ? 'button' : 'p', ask), { className: 'ask', onclick: word ? () => v.act('unvouch') : null })); // Drawn first, see viewer.css
  },
  mark(v, now, shown) {
    v.strip.querySelectorAll('button').forEach((b, i) => {
      b.classList.toggle('in', shown.includes(i)); const is = i === now;
      if (is && !b.classList.contains('now') && v.strip.offsetParent) { const r = b.getBoundingClientRect(), q = v.strip.getBoundingClientRect(); v.strip.scrollBy(Math.min(r.left - q.left - 6, 0) || Math.max(r.right - q.right + 6, 0), Math.min(r.top - q.top - 6, 0) || Math.max(r.bottom - q.bottom + 6, 0)); }
      b.classList.toggle('now', is); b.setAttribute('aria-current', is);
    });
  },
  menu(v, names, now) { v.menu.hidden = !names; v.menu.replaceChildren(...(names || []).map((t, i) => { const b = text('button', t); if (now != null) b.setAttribute('aria-pressed', i === now); b.onclick = () => v.act('menu', [i]); return b; })); },
  say(v, t, bad, thin) { v.say.hidden = t == null; v.say.classList.toggle('thin', !!thin); const m = v.say.querySelector('.msg'); m.textContent = t ?? ''; m.classList.toggle('bad', !!bad); },
  flash(v, t, stays) {
    if (t == null) { for (const n of v.shadowRoot.querySelectorAll('.flash')) n.remove(); return; }
    const n = document.createElement('div'), b = text('button', t), all = () => v.shadowRoot.querySelectorAll('.flash'); n.className = 'menu flash'; if (!stays) { for (const o of all()) if (o.matches('.brief')) o.remove(); n.classList.add('brief'); } b.onclick = () => n.remove(); n.append(b); (!stays && [...all()].pop() || v.menu).after(n); // A short one lies on top of one that stays
    if (!stays) setTimeout(() => n.remove(), 15000);
  },
  /** A question that only its own buttons answer. */
  question(v, t) {
    for (const o of v.shadowRoot.querySelectorAll('.query')) o.remove(); if (!t) return; const n = document.createElement('div'); n.className = 'menu flash query'; n.setAttribute('role', 'alertdialog'); n.setAttribute('aria-label', t);
    n.append(text('p', t), ...[['One patient', 'vouch'], ['Not sure', 'unsure']].map(([l, what]) => { const b = text('button', l); b.onclick = () => { n.remove(); v.deaf = performance.now() + 400; v.act(what); }; return b; })); v.menu.after(n);
    const [p, yes] = n.children, read = () => { const more = p.scrollHeight - p.clientHeight - p.scrollTop > 4; yes.disabled = more; yes.textContent = more ? 'Read on below first' : 'One patient'; if (!more) { p.onscroll = null; size.disconnect(); } }, size = new ResizeObserver(read); p.tabIndex = 0; p.onscroll = read; size.observe(p); read(); // Nobody says yes to a film that the box has cut off
  },
  details(v, lists, scale) {
    const q = s => v.shadowRoot.querySelector(s); if (!lists) { for (const s of ['.who', '.pic', '.scale', '.tags']) q(s).replaceChildren(); v.listing = null; orders.told(v, ''); q('form').reset(); return; }
    const rows = l => l.flatMap(([k, t]) => [text('dt', k), text('dd', t)]), [, ...pic] = lists.pop();
    q('.who').replaceChildren(...lists.flatMap(([h, ...l]) => { const d = document.createElement('dl'); d.append(...rows(l)); return [text('h2', h), d]; })); q('.pic').replaceChildren(...rows(pic)); q('.scale').textContent = scale; if (q('details').open) v.tags();
  },
  side(v, open) { v.side.hidden = !open; v.shadowRoot.querySelector('.info').setAttribute('aria-pressed', open); },
  told(v, t) { const e = v.shadowRoot.querySelector('.told'); v.hint ??= e.textContent; e.textContent = t || v.hint; }, // Nothing special to say: what the box is for
  timer(v, ms) {
    clearTimeout(v.clock); const mine = v.beat = {}; if (!ms) return; let due = performance.now() + ms;
    const tick = async () => { if (v.beat !== mine) return; v.act('tick'); await v.idle(true); if (v.beat !== mine) return; due = Math.max(due + ms, performance.now()); v.clock = setTimeout(tick, due - performance.now()); }; v.clock = setTimeout(tick, ms);
  },
  tell(v, name, detail) { v.tell(name, detail); },
  async save(v) {
    const how = v.act('export'); let blob; try { blob = await v.toImage({ overlays: how.marks }); } catch (e) { if (!e.gone) v.flash('The picture could not be saved. ' + e.message); return; } if (!v.tell('save', { blob }, true)) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = how.name + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  },
};

class DicomViewer extends HTMLElement {
  static get observedAttributes() { return ['src', 'bare', 'no-open', 'hide-patient']; }
  constructor() {
    super(); const root = this.attachShadow({ mode: 'open' }), q = s => root.querySelector(s); root.innerHTML = PAGE;
    Object.assign(this, { era: 0, panes: [], thumbs: [], queue: [], jobs: 0, blocks: 0, waiting: [], pending: Promise.resolve(), all: q('.all'), grid: q('.panes'), menu: q('.menu'), say: q('.say'), side: q('aside'), strip: q('.strip'), bar: q('footer'), views: q('.views') });
    for (const [s, keep] of [['.main', false], ['.add', true]]) q(s + ' input').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) this.open(f, { keep }).catch(() => { }); };
    this.views.onclick = e => { const l = e.target.dataset.l; if (l) this.act('set', [+l || 0], 'layout=' + l); };
    this.all.addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) this.act('do', [], b.dataset.t); });
    this.seen = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { this.seen.unobserve(e.target); this.thumbs.push(e.target); this.draw(); } });
    q('form').onsubmit = e => { e.preventDefault(); this.act('calibrate', [+e.target.elements[0].value]); };
    q('details').ontoggle = e => e.target.open && this.tags();
    this.addEventListener('keydown', e => {
      const from = e.composedPath()[0]; if (e.ctrlKey || e.metaKey || e.altKey || from !== this && (from.matches?.('input:not([type=range]),select') || from.closest?.('.query') && /^(Arrow|Page)/.test(e.key)) || e.key === ' ' && from.tagName === 'BUTTON') return;
      if (this.act('key', [], e.key)) e.preventDefault();
    });
    this.addEventListener('dragover', e => e.preventDefault());
    this.addEventListener('drop', async e => { e.preventDefault(); if (e.dataTransfer.types.includes('text/x-series')) return; const mine = this.drop = {}; let f; try { f = await dropped(e.dataTransfer); } catch (x) { f = [new Error(`Nothing was opened, because a part of what you dropped could not be read (${x?.message || x}).`)]; } if (mine === this.drop && f.length) this.open(f).catch(() => { }); }); // `open` forgets a drop that is still being read: the last wish wins
    orders.grid(this, 1); this.ready = module().then(m => { this.mod = m; this.fresh(); }); this.ready.catch(e => orders.say(this, 'This browser could not start the viewer. ' + e.message, true));
  }
  /** Start with nothing open. */
  fresh() { this.era++; this.lost = true; this.filled(false); this.queue = []; orders.grid(this, 1); orders.list(this, []); orders.timer(this, 0); this.mind = new Mind(this.mod); for (const p of this.panes) { orders.lens(this, p.k); p.W = 0; p.measure(); } this.act('begin'); this.hide(); }
  /** Files can be added only to files. */
  /** A new engine has nothing open and counts from the start, so nothing can be added to what was there. */
  engine() { if (!this.desk) { this.desk = new Desk(); this.desk.anew = () => { this.lost = true; }; } }
  filled(on) { this.shadowRoot.querySelector('.add').hidden = !on; }
  hide() { const on = this.hasAttribute('hide-patient'), d = this.shadowRoot.querySelector('details'); d.hidden = on; if (on) d.open = false; d.querySelector('.tags').replaceChildren(); this.act('hide', [on ? 1 : 0]); }
  connectedCallback() {
    if (!this.hasAttribute('tabindex')) this.tabIndex = -1; this.engine();
    this.watch = new ResizeObserver(() => { this.all.classList.toggle('tall', this.clientWidth < 720); for (const p of this.panes) p.measure(); this.act('resized'); }); this.watch.observe(this); for (const p of this.panes) this.watch.observe(p.el);
  }
  disconnectedCallback() { this.watch?.disconnect(); orders.timer(this, 0); queueMicrotask(() => { if (!this.isConnected) { this.desk?.close(); this.desk = null; if (this.mind) this.fresh(); this.note('Open DICOM files or a ZIP, or drop them here.'); } }); }
  attributeChangedCallback(name, was, now) {
    if (name === 'src') { if (now && now !== was) this.open(now.trim().split(/\s+/)).catch(() => { }); }
    else if (name === 'bare') this.all.classList.toggle('bare', now != null); else if (name === 'no-open') this.all.classList.toggle('shut', now != null); else this.hide();
  }

  // ---- For the page that holds the viewer ----
  /** Show files: File, Blob, ArrayBuffer, Uint8Array or addresses (strings), one or many. */
  open(list, { keep = false, layout } = {}) {
    const one = typeof list === 'string' || list instanceof URL || list instanceof Blob || list instanceof ArrayBuffer || ArrayBuffer.isView(list), items = one ? [list] : [...list], many = items.length > 1;
    const file = (x, name = '') => x instanceof Blob ? { name: x.name || name, data: x } : { name, data: many ? new Blob([x]) : x }; // Many files: Blobs, which the browser may keep on disk
    this.drop = null; let add = false;
    return this.pending = this.pending.catch(() => { }).then(async () => {
      try {
        await this.ready; this.engine(); add = keep && !this.lost; const begin = () => { this.era++; this.filled(false); this.act('opening', [items.length, add ? 1 : 0]); }; if (!add) begin(); // What is open stays until everything that is to join it is there
        const sources = []; let k = 0; const todo = items.map((x, i) => [x, i]);
        await Promise.all(Array.from({ length: 6 }, async () => { for (let j; j = todo.shift();) { const [x, i] = j; if (x instanceof Error) throw x; /* A drop that could not be read: it ends like every opening that fails */ if (typeof x === 'string' || x instanceof URL) { const r = await fetch(x); if (!r.ok) throw new Error(`Could not fetch the picture (${r.status}).`); sources[i] = file(await (many ? r.blob() : r.arrayBuffer()), nameOf(x)); } else sources[i] = file(x); if (++k % 10 === 0 && !add) this.note(`Reading ${k} of ${items.length}…`); } }));
        const keeps = add; if (add && this.lost) throw new Error(EMPTY); if (add) { begin(); add = false; } const { series, problems, total } = await this.want('load', { sources, keep: keeps }, p => this.act('progress', [p])); this.lost = false; series.forEach((s, i) => { const n = new Float64Array(s.rows.length + 3); n[0] = i; n[1] = s.channels; n[2] = (s.unsure ? 1 : 0) + (s.placed ? 0 : 2); n.set(s.rows, 3); this.act('series', n, s.texts); this.act('numbers', s.numbers); });
        const stacks = this.act('start', [], String(layout || (keeps ? 'stay' : this.getAttribute('layout') || 'auto'))), r = { stacks, problems }; if (!stacks?.length) throw new Error(problems.length === 1 || /ZIP/.test(problems[0]?.[1]) && problems.every(p => p[1] === problems[0][1]) ? problems[0][1] : 'None of these files holds a picture that can be shown.');
        if (problems.length) this.act('unread', [total], problems.map(p => p.map(t => String(t).replace(/[\x1e\x1f]/g, ' ')).join('\x1f')).join('\x1e'));
        this.filled(true); await this.idle(); this.tell('ready', r); return r;
      } catch (e) { if (add) { orders.flash(this, 'Nothing was added. ' + e.message, true); this.tell('error', { message: e.message }); throw e; } this.lost = true; if (e === GONE) e = new Error('The viewer was taken off the page while files were opening.'); orders.say(this, e.message, true); this.tell('error', { message: e.message }); throw e; }
    });
  }
  /** Everything about the picture in the active pane. */
  get state() { return this.act('state') ?? null; }
  /** Change it: { layout, stack, index, window, invert, turn, flip, tool, link }. */
  async set(o) {
    const one = async (name, nums = [+o[name]], value = '') => { if (o[name] != null) { this.act('set', nums, `${name}=${value}`); await this.idle(); } }, w = o.window || {};
    await one('link'); await one('layout', [+o.layout || 0], o.layout); await one('stack'); await one('index'); await one('window', [w.center ?? 0, w.width ?? 1, Math.max(0, ['linear', 'linear-exact', 'sigmoid'].indexOf(w.shape)), w.table ?? 0]); await one('match', (o.match || []).flat()); for (const k of ['invert', 'turn', 'flip']) await one(k); await one('tool', [], o.tool); await one('point', o.point);
  }
  /** The active picture at full size as a Blob, as it looks now (window, invert, turn, mirror), without measurements. */
  async toImage({ type = 'png', quality = 92, bits, overlays = false } = {}) { const how = this.act('export'); if (!how || how.cut) throw new Error('Show a picture first (not a cross-section).'); return new Blob([await this.fetched('export', { ...how, type, quality, bits, overlays })], { type: 'image/' + type }); }
  /** The bytes of the file on show, for the library or for saving. */
  async toBytes() { const how = this.act('export'); if (!how) throw new Error('Show a picture first.'); const { stack, index } = how; return this.fetched('bytes', { stack, index }); }
  /** Geometry for drawing over a picture: 'screen' [x, y] of a picture point, 'picture' of a screen point, 'body', 'from_body', 'matrix', 'zoom' of place `k`. */
  ask(what, k, ...nums) { return this.act('ask', [k, ...nums], what); }
  note(t, bad = false) { orders.say(this, t, bad); }
  /** Show a line for a while without covering the picture. */
  flash(t) { orders.flash(this, t); }
  /** Stop a running cine loop. */
  stop() { this.act('stop'); }

  // ---- Inside ----
  tell(name, detail, cancelable = false) { return this.dispatchEvent(new CustomEvent('dicom-' + name, { detail, bubbles: true, composed: true, cancelable })); }
  do(what) { this.act('do', [], what); }
  /** Tell the module what happened and carry out what it answers, in order. Returns its direct answer, if any. */
  act(what, nums = [], rest = '') {
    if (!this.mind) return; let list, value;
    try { list = this.mind.call(what, nums, rest); } catch (e) { console.error(e); this.fresh(); orders.say(this, 'Something went wrong in the viewer. Please open the files again.', true); return; }
    for (const o of list) if (o[0] === 'value') value = o[1]; else this.queue.push(o);
    if (!this.acting) { this.acting = true; try { for (let o; o = this.queue.shift();) orders[o[0]](this, ...o.slice(1)); } finally { this.acting = false; } }
    return value;
  }
  /**
   * Ask the engine something about the study that is open now. Every question belongs to one opening, its `era`. When other
   * files have been opened meanwhile, or the viewer started anew, the answer is thrown away: slice 5 of series 2 is then
   * another patient's.
   */
  async want(what, msg, tell) {
    const era = this.era; let r;
    try { r = await this.desk.ask(what, msg, tell && (p => { if (era === this.era) tell(p); })); } catch (e) { throw era === this.era && !e.gone ? e : GONE; }
    if (era !== this.era) throw GONE; return r;
  }
  /** The same for the page: it gets an error that it can read. */
  async fetched(what, msg) { try { return await this.want(what, msg); } catch (e) { throw e === GONE ? Object.assign(new Error('Other files have been opened meanwhile.'), { gone: true }) : e; } }
  /** Count work under way, so that `idle` knows when everything asked for is on the screen. */
  async job(fn, failed, after) { this.jobs++; try { await fn(); } catch (e) { if (e !== GONE && this.desk) failed(e); } finally { after?.(); if (--this.jobs <= this.blocks) for (const f of this.waiting.splice(0)) f(); } }
  async idle(slices = false) { while (this.jobs > (slices ? this.blocks : 0)) await new Promise(r => this.waiting.push(r)); }
  /** Small pictures, one at a time, after the large ones. */
  async draw() {
    if (this.drawing) return; this.drawing = true;
    for (let b; b = this.thumbs.shift();) { await this.pending.catch(() => { }); if (b.isConnected) try { put(b.firstChild, await this.want('thumb', { stack: +b.dataset.stack, side: 104 }), 104, 104); } catch { } }
    this.drawing = false;
  }
  /** Every tag of the file on show, in the side panel. */
  async tags() {
    const how = this.act('export'), mine = this.listing = {}; if (!how || this.hasAttribute('hide-patient')) return;
    let t; try { t = await this.want('tags', { stack: how.stack, index: how.index }); } catch { return; } if (mine !== this.listing || this.hasAttribute('hide-patient')) return;
    this.shadowRoot.querySelector('.tags').replaceChildren(...t.map(r => { const d = document.createElement('div'); d.append(text('b', `${'· '.repeat(r.depth)}${r.tag.slice(0, 4)},${r.tag.slice(4)} ${r.keyword}`), r.value || '–'); return d; }));
  }
}
/** A file's name from its address, also when that holds a stray %. */
function nameOf(x) { const n = String(x).split(/[?#]/)[0].split('/').pop(); try { return decodeURIComponent(n); } catch { return n; } }
/** Files from a drop, folders included. */
async function dropped(dt) {
  const out = [], entries = [...dt.items || []].map(i => i.webkitGetAsEntry?.()).filter(Boolean); if (!entries.length) return [...dt.files];
  const walk = async e => { if (e.isFile) out.push(await new Promise((ok, no) => e.file(ok, no))); else { const r = e.createReader(); for (let l; (l = await new Promise((ok, no) => r.readEntries(ok, no))).length;) for (const x of l) await walk(x); } };
  for (const e of entries) await walk(e); return out;
}
if (!customElements.get('dicom-viewer')) customElements.define('dicom-viewer', DicomViewer);
export { DicomViewer };
