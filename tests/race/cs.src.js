import * as core from '@cornerstonejs/core';
import dicomImageLoader from '@cornerstonejs/dicom-image-loader';
const q = new URLSearchParams(location.search);
(async () => {
  if (q.has('cpu')) core.setUseCPURendering(true);
  await core.init(); await dicomImageLoader.init({ maxWebWorkers: 4 });
  const re = self.RE = new core.RenderingEngine('r'), el = document.getElementById('v');
  re.enableElement({ viewportId: 'x', type: core.Enums.ViewportType.STACK, element: el }); const vp = re.getViewport('x');
  const E = core.Enums.Events, shown = e => new Promise(r => (e || el).addEventListener(E.IMAGE_RENDERED, r, { once: true }));
  self.openFile = async blob => {
    const t0 = performance.now(), id = dicomImageLoader.wadouri.fileManager.add(blob), seen = shown();
    await vp.setStack([id]); vp.render(); await seen; await new Promise(requestAnimationFrame);
    return { ms: performance.now() - t0 };
  };
  self.openSeries = async files => {
    const t0 = performance.now(), ids = files.map(f => dicomImageLoader.wadouri.fileManager.add(f)); let s = shown(); self.ids = ids;
    await vp.setStack(ids, ids.length >> 1); vp.render(); await s; const first = performance.now() - t0;
    const t1 = performance.now(); for (let i = 0; i < ids.length; i++) { if (i === vp.getCurrentImageIdIndex()) continue; s = shown(); await vp.setImageIdIndex(i); await s; } return { first, pass: (performance.now() - t1) / ids.length };
  };
  self.openSolid = async () => {
    const t0 = performance.now(), v = await core.volumeLoader.createAndCacheVolume('v1', { imageIds: self.ids }); 
    document.body.insertAdjacentHTML('beforeend', '<div id=a class=t></div><div id=b class=t></div><div id=c class=t></div>'); const O = core.Enums.OrientationAxis, S = [['a', O.AXIAL], ['b', O.SAGITTAL], ['c', O.CORONAL]];
    re.setViewports(S.map(([k, o]) => ({ viewportId: k, type: core.Enums.ViewportType.ORTHOGRAPHIC, element: document.getElementById(k), defaultOptions: { orientation: o } })));
    await new Promise(r => { let done = false; const f = () => { if (!done) { done = true; r(); } }; v.load(f); const h = setInterval(() => { if (v.loadStatus?.loaded) { clearInterval(h); f(); } }, 5); });
    await core.setVolumesForViewports(re, [{ volumeId: 'v1' }], S.map(x => x[0])); const all = S.map(([k]) => shown(document.getElementById(k))); re.renderViewports(S.map(x => x[0])); await Promise.all(all); await new Promise(requestAnimationFrame);
    const ms = performance.now() - t0; let n = 0; const t = performance.now(); for (let i = 0; i < 20; i++) { const w = S.map(([k]) => shown(document.getElementById(k))); for (const [k] of S) { const p = re.getViewport(k), c = p.getCamera(), d = c.viewPlaneNormal.map(x => x * (i % 2 ? 6 : -6)); p.setCamera({ focalPoint: c.focalPoint.map((x, j) => x + d[j]), position: c.position.map((x, j) => x + d[j]) }); } re.renderViewports(S.map(x => x[0])); await Promise.all(w); n++; } return { ms, move: (performance.now() - t) / n };
  };
  self.up = true;
})().catch(e => { self.upErr = String(e.stack || e); });
