# From an older Cornerstone page

For pages built on cornerstone-core 2, cornerstone-tools 4, cornerstone-wado-image-loader 3 and dicom-parser. There are two
ways. Start with the first: it is small and easy to undo.

## 1. Keep the page, change only the loading

Your buttons, tools, events and styles stay as they are. This library reads and decodes the file and hands Cornerstone a
ready image. `examples/cornerstone-loader.js` is the whole bridge, about 50 lines.

```js
import { register } from './cornerstone-loader.js';
const film = register(cornerstone);

// before: const imageId = cornerstoneWADOImageLoader.wadouri.fileManager.add(file);
const imageId = film.add(file);                       // or film.add('/files/123.dcm')
cornerstone.displayImage(element, await cornerstone.loadAndCacheImage(imageId));
```

You can then drop `cornerstoneWADOImageLoader`, its codecs and `dicom-parser` from the page: about 3 MB less.

A film that brings only a brightness table opens with a window made from its pixels here, since the table itself is not handed to Cornerstone.

What changes for the people who use it:

- Compressed films open faster: six X-rays took 70 to 430 ms until they were drawn, with the old loader 90 to 1,220 ms on the same machine.
- The ruler works on X-rays that carry only the detector's spacing. The old loader leaves those in pixels. **These lengths
  are at the detector, so the body part is a little smaller.** Show the note beside the ruler: `film.dicom(imageId).scale().note`.
- For several frames in one file, use `imageId + ':3'` for frame 3.

Reading tags, before and after:

```js
image.data.string('x00100010')                        // before
film.dicom(imageId).text('PatientName')               // after, in any character set
```

A full-size picture for an editor, a printer or a server:

```js
const v = cornerstone.getViewport(element);
const jpeg = film.dicom(imageId).toJPEG(0, { window: { center: v.voi.windowCenter, width: v.voi.windowWidth }, turn: v.rotation, flip: v.hflip, quality: 92 });
```

Use `invert` only when the user has pressed invert: the file's own rule for negative films (`MONOCHROME1`) is applied for
you, while Cornerstone counts it in `v.invert`.

## 2. Use the whole viewer

```html
<script type="module" src="dist/viewer.js"></script>
<dicom-viewer id="view" style="height: 80vh"></dicom-viewer>
```

| Old | New |
|---|---|
| `cornerstone.enable(element)` | nothing |
| `loadImage` + `displayImage` | `view.open(file)` or `view.open(url)` |
| `addStackState`, `addToolState(element, 'stack', ...)` | `view.open([many files])`: sorted by position |
| Wwwc, Pan, Zoom, StackScroll, Length, Angle, Magnify tools | built in; `view.set({ tool: 'length' })` |
| `setViewport({ voi, invert, rotation, hflip })` | `view.set({ window, invert, turn, flip })` |
| `getViewport(element)` | `view.state` |
| stack scroll synchronizer, reference lines | built in: series that share a position reference are linked |
| canvas `toDataURL` (screen size) | `await view.toImage({ type: 'jpeg' })` (the film's own size) |
| `cornerstoneimagerendered` | `dicom-change` |

To send the picture to your own editor instead of downloading it:

```js
view.addEventListener('dicom-save', e => { e.preventDefault(); openInMyEditor(e.detail.blob); });
```

**Not here:** cropping, writing on the picture, drawing tools other than length and angle, saved annotations, and
printing. Take the full-size picture and do those in your own page.

## Before you switch

Open 20 of your own films in both, side by side. Compare the brightness, one length you know, and the side marker. If the
page sends a Content-Security-Policy, see the last lines of [API.md](API.md).
