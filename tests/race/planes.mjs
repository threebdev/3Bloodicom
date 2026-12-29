// Moving three planes at once with the same number of points for both (480,000). A step counts until its three pictures can be read.
// node planes.mjs [openings]; CORES=0 for one core
import fs from 'fs'; const { serve, launch } = await import('./launch.mjs'); const port = 9300 + process.pid % 90, s = await serve('site', port), files = fs.readdirSync('site/rct').map(x => `/rct/${x}`), all = {};
for (let k = 0; k < +(process.argv[2] || 5); k++) for (const v of k % 2 ? ['cs3d-gl', 'ours'] : ['ours', 'cs3d-gl']) {
  const b = await launch();
  try {
    const p = await b.newPage(); await p.setViewport(v === 'ours' ? { width: 800, height: 600 } : { width: 1200, height: 800 }); await p.goto(`http://localhost:${port}${v === 'ours' ? '/us.html' : '/cs.html'}`); await p.waitForFunction('self.up||self.upErr', { timeout: 30000 });
    await p.evaluate(async u => { self.F = await Promise.all(u.map(async x => new File([await (await fetch(x)).arrayBuffer()], 'x.dcm'))); }, files); await p.evaluate(() => openSeries(F)); await p.evaluate(() => openSolid()); await new Promise(r => setTimeout(r, 1500));
    const r = await p.evaluate(async () => {
      const V = document.querySelector('dicom-viewer'), S = ['a', 'b', 'c'], cvs = V ? V.panes.filter(q => q.cv.offsetWidth).map(q => q.cv) : [...document.querySelectorAll('.t canvas')], told = [], read = [], seen = new Set(), at = V?.state.point;
      const step = V ? i => V.set({ point: at.map(x => x + (i % 2 ? 0 : 6) + i * .1) }) : async i => { const w = S.map(k => new Promise(r => document.getElementById(k).addEventListener('CORNERSTONE_IMAGE_RENDERED', r, { once: true }))); for (const k of S) { const p = RE.getViewport(k), c = p.getCamera(), d = c.viewPlaneNormal.map(x => x * ((i % 2 ? 6 : -6) + .1)); p.setCamera({ focalPoint: c.focalPoint.map((x, j) => x + d[j]), position: c.position.map((x, j) => x + d[j]) }); } RE.renderViewports(S); await Promise.all(w); };
      for (let i = 0; i < 20; i++) { const a = performance.now(); await step(i); told.push(performance.now() - a); let h = 0; for (const c of cvs) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let j = 0; j < d.length; j += 97) h = Math.imul(h, 31) + d[j] | 0; } seen.add(h); read.push(performance.now() - a); }
      const mid = a => +a.sort((x, y) => x - y)[10].toFixed(1); return { told: mid(told), read: mid(read), pictures: seen.size, points: cvs.reduce((n, c) => n + c.width * c.height, 0) };
    }); console.log(v.padEnd(8), JSON.stringify(r)); (all[v] ||= []).push(r.read);
  } catch (e) { console.log(v, String(e.message).slice(0, 200)); } await b.close().catch(() => { });
}
for (const v in all) console.log('middle', v, all[v].sort((a, b) => a - b)[all[v].length >> 1], 'ms per step, n', all[v].length); s.close(); process.exit(0);
