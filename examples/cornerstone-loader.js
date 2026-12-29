// Lets a page keep its old cornerstone-core and cornerstone-tools, and hands only reading and decoding to this
// library. Images whose id starts with "film:" come from here; everything else on the page stays as it is.
//
//   import { register } from './cornerstone-loader.js';
//   const film = register(cornerstone);
//   const imageId = film.add(file);                 // a File, Blob or ArrayBuffer; or film.add('https://…/x.dcm')
//   cornerstone.displayImage(element, await cornerstone.loadAndCacheImage(imageId));
//   film.dicom(imageId).scale().note                // what the ruler rests on, to show beside a length
import { open } from '../js/dist/index.js';

async function fetched(url) { const r = await fetch(url); if (!r.ok) throw new Error(`Could not fetch the picture (${r.status}).`); return r.arrayBuffer(); }

export function register(cornerstone, scheme = 'film') {
  const files = new Map(); let next = 0;
  cornerstone.registerImageLoader(scheme, imageId => {
    const [, key, frame = '0'] = imageId.split(':'), job = load(key, +frame, imageId);
    return { promise: job, cancelFn() { } };
  });
  async function load(key, frame, imageId) {
    const slot = files.get(key); if (!slot) throw new Error('Unknown picture ' + imageId);
    slot.file ||= (async () => slot.dicom = await open(typeof slot.source === 'string' ? await fetched(slot.source) : slot.source))().catch(e => { slot.file = null; throw e; }); // a failed one may be asked for again
    const f = await slot.file, p = await f.pixelsAsync(frame), first = f.window(frame, { pixels: p }), w = first.table ? f.autoWindow(frame, { pixels: p }) : first, s = f.scale(frame), n = p.width * p.height;
    let [zero, one] = f.channels === 1 ? f.realValues([0, 1], frame) : [0, 1]; const mono1 = f.text('PhotometricInterpretation') === 'MONOCHROME1';
    let data = p.data;
    if (f.channels === 3) { const deep = p.data.BYTES_PER_ELEMENT > 1 ? f.bitsStored - 8 : 0; data = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) { data[4 * i] = p.data[3 * i] >> deep; data[4 * i + 1] = p.data[3 * i + 1] >> deep; data[4 * i + 2] = p.data[3 * i + 2] >> deep; data[4 * i + 3] = 255; } }
    const ends = () => { let min = Infinity, max = -Infinity; for (let i = 0; i < data.length; i++) { const v = data[i]; if (v < min) min = v; if (v > max) max = v; } return [min, max]; };
    let [min, max] = ends();
    if (f.has('ModalityLUTSequence')) {
      // A table instead of a slope: hand over the real values themselves.
      const real = f.realValues(Array.from({ length: max - min + 1 }, (_, i) => min + i), frame), low = min; data = Float32Array.from(data, v => real[v - low]); [zero, one] = [0, 1]; [min, max] = ends();
    }
    return {
      imageId, minPixelValue: min, maxPixelValue: max, slope: one - zero, intercept: zero, windowCenter: w.center, windowWidth: w.width, voiLUT: undefined, modalityLUT: undefined,
      invert: mono1, color: f.channels === 3, rgba: f.channels === 3, rows: p.height, columns: p.width, height: p.height, width: p.width, sizeInBytes: data.byteLength, getPixelData: () => data,
      // Unlike the old loader this also knows the detector's spacing, so films without PixelSpacing get a ruler in mm.
      columnPixelSpacing: s.unit === 'mm' ? s.column : undefined, rowPixelSpacing: s.unit === 'mm' ? s.row : undefined,
    };
  }
  return {
    /** Returns the image id. For frame 3 of a file with several, use id + ':3'. */
    add(source) { const key = String(next++); files.set(key, { source }); return `${scheme}:${key}`; },
    /** The opened file behind an image id: tags, scale, export. */
    dicom: imageId => files.get(imageId.split(':')[1])?.dicom,
    remove(imageId) { files.delete(imageId.split(':')[1]); },
  };
}
