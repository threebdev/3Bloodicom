// node race.mjs out.jsonl xray|ct [rounds]      node race.mjs out.jsonl sum: middle value [lowest-highest] of every column
import fs from 'fs';
if (process.argv[3] === 'sum') {
  const runs = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').map(l => { const { solid, ...r } = JSON.parse(l); return solid ? { ...r, planes: solid.ms, move: solid.move } : r; }), by = {};
  for (const r of runs) (by[r.f + ' ' + r.v] ||= []).push(r);
  for (const k of Object.keys(by).sort()) { const g = by[k], one = c => { const v = g.map(r => r[c]).filter(x => x != null).sort((a, b) => a - b), f = x => +x.toFixed(x < 100 ? 1 : 0); return v.length ? `${c} ${f((v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2)} [${f(v[0])}-${f(v.at(-1))}]` : ''; }; console.log(k.padEnd(28), ['first', 'second', 'pass', 'planes', 'move', 'addMB'].map(one).filter(Boolean).join('  '), ` n ${g.filter(r => !r.error).length}/${g.length}`); }
  process.exit(0);
}
const { serve, launch } = await import('./launch.mjs');
const [, , out, what, rounds = 1] = process.argv, port = 8200 + (process.pid % 500), s = await serve('site', port);
const V = { ours: '/us.html', 'cs3d-gl': '/cs.html', 'cs3d-cpu': '/cs.html?cpu', old: '/old.html' }, names = Object.keys(V).filter(v => !process.env.ONLY || process.env.ONLY.split(',').includes(v));
const anon = pid => { try { return +(fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(/RssAnon:\s+(\d+)/)?.[1] || 0) / 1024; } catch { return 0; } };
const kids = root => { const all = fs.readdirSync('/proc').filter(x => /^\d+$/.test(x)).map(p => { try { const t = fs.readFileSync(`/proc/${p}/stat`, 'utf8'), a = t.slice(t.lastIndexOf(')') + 2).split(' '); return [+p, +a[1]]; } catch { return [0, 0]; } }); const set = new Set([root]); for (let k = 0; k < 6; k++) for (const [p, q] of all) if (set.has(q)) set.add(p); return [...set]; };
const sets = what === 'ct' ? ['rct', 'rjls'] : fs.readdirSync('site/race'); let turn = Math.floor(Math.random() * 4);
for (let round = 0; round < rounds; round++) for (const f of sets) { turn++; for (let i = 0; i < names.length; i++) {
  const v = names[(i + turn) % names.length], b = await launch(), p = await b.newPage(); let r = { v, f };
  try {
    await p.setViewport({ width: 1200, height: 800 }); await p.goto(`http://localhost:${port}${V[v]}`); await p.waitForFunction('self.up||self.upErr', { timeout: 15000 }); const err = await p.evaluate('self.upErr'); if (err) throw new Error(err);
    const urls = what === 'ct' ? fs.readdirSync('site/' + f).map(x => `/${f}/${x}`) : ['/race/' + f];
    await p.evaluate(async u => { self.F = await Promise.all(u.map(async x => new File([await (await fetch(x)).arrayBuffer()], 'x.dcm'))); }, urls); await new Promise(r => setTimeout(r, 300));
    const sum = () => kids(b.process().pid).reduce((a, q) => a + anon(q), 0), base = sum(); let peak = base; const tm = setInterval(() => { peak = Math.max(peak, sum()); }, 25);
    if (what === 'ct') { Object.assign(r, await p.evaluate(() => openSeries(F))); if (v === 'ours' || v === 'cs3d-gl') r.solid = await p.evaluate(() => openSolid()); }
    else { r.first = (await p.evaluate(() => openFile(F[0]))).ms; await new Promise(r => setTimeout(r, 60)); peak = Math.max(peak, sum()); clearInterval(tm); r.addMB = peak - base; r.second = (await p.evaluate(() => openFile(new File([F[0]], 'y.dcm')))).ms; }
    clearInterval(tm); peak = Math.max(peak, sum()); r.addMB ??= peak - base; r.peakMB = peak; if (process.env.SHOT) await p.screenshot({ path: `/tmp/race_${v}_${f}.png` });
  } catch (e) { r.error = String(e.message).slice(0, 200); }
  fs.appendFileSync(out, JSON.stringify(r) + '\n'); await b.close().catch(() => { });
} }
s.close(); process.exit(0);
