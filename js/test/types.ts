// Only checked, never run: npx tsc --noEmit --strict --target es2022 --module nodenext js/test/types.ts
import { open, unzip, stacks, Volume, Painter, DicomError, type DicomFile, type ErrorCode } from '../dist/index.js';
import type { DicomViewer } from '../dist/viewer.js';
async function use(b: ArrayBuffer, el: DicomViewer) {
  const f: DicomFile = await open(b), name: string = f.text('PatientName'), len = f.measure([0, 0], [10, 10]); if (len.mm !== null) len.mm.toFixed(1);
  const png: Uint8Array = f.toPNG(0, { window: { center: 40, width: 400 }, turn: 90 }), clean = f.deidentify({ key: name.padEnd(16), set: { PatientID: 'A1' } }).bytes;
  const v = new Volume(stacks([f])[0]).fill(), cut = v.cut({ mm: 0.5, width: 512, height: 512, ...v.view('coronal'), slab: 5, mode: 'max' });
  const p = await Painter.create(f); p.draw({ matrix: [1, 0, 0, 0, 1, 0], width: 10, height: 10 }); f.edit({ PatientName: null, StudyDescription: 'x' });
  try { await el.open([b, 'x.dcm']); } catch (e) { if (e instanceof DicomError) e.code satisfies string; }
  el.addEventListener('dicom-save', e => { e.preventDefault(); e.detail.blob.size; }); const s = el.state?.window; await el.set({ window: s, tool: 'length' }); document.querySelector('dicom-viewer')?.toImage({ type: 'jpeg' });
  // @ts-expect-error a name that is not a compression
  f.compression === 'zip'; return [png, clean, cut];
}
export { use };
{ const s = stacks([]); const unsure: boolean = s[0]?.unsure ?? false; const c: ErrorCode = 'hidden-marks'; void unsure; void c; }
export async function zipped(z: Blob, v: DicomViewer) { for (const e of await unzip(z) ?? []) if (!e.error) (await open(e)).text('Modality'); await v.set({ layout: 'days', tool: 'match', match: [[1, 2], [3, 4]] }); const n: number | null | undefined = v.state?.match?.size; return n; }
