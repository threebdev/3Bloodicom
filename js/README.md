# 3Bloodicom

A fast DICOM library and viewer: read, show, measure, convert, change and de-identify X-ray, CT, MRI and ultrasound files in the
browser and in Node. The engine and everything the viewer decides are written in Blood and packed inside; there is nothing else to load.

**Not for diagnosis.** This is not a certified medical device.

```html
<!doctype html>
<script src="viewer.script.js"></script>
<dicom-viewer style="display: block; height: 90vh"></dicom-viewer>
```

```js
import { open } from '3bloodicom';
const film = await open(bytes);
film.text('PatientName'); film.measure([100, 200], [400, 260]); film.toJPEG(0, { quality: 92 });
```

`dist/index.d.ts` and `dist/viewer.d.ts` describe every function. MIT licence; two data tables come from pydicom (MIT) and
dicom-anonymizer (BSD-3-Clause), and parts of Blood's standard library (MIT) are inside: see `NOTICE`.
