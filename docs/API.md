# JavaScript API

Everything works on bytes you already have. Nothing is fetched, uploaded or kept. Types: `dist/index.d.ts`.

```js
import { open } from './dist/index.js';
const file = await open(blobOrBytes);          // ArrayBuffer, Uint8Array, Blob or File
```

With a plain script tag use `dist/index.script.js`; the same names are then under `window.DICOM`.

## Tags

| | |
|---|---|
| `file.text('PatientName')` | Text, `''` when absent. Tags by keyword, `'00100010'` or `0x00100010`. |
| `file.get('PixelSpacing')` | Natural form: `[0.14, 0.14]`; `null` when the tag is empty, `undefined` when it is missing. A sequence is a list with the same methods: `file.get('ReferencedImageSequence')[0].text('ReferencedSOPInstanceUID')`. |
| `file.has(tag)`, `file.raw(tag)` | Is it there; its bytes as stored. |
| `file.tags()` | Every element in order, for a table: `{ tag, keyword, vr, depth, value }`. |
| `file.toObject()` | Everything as a plain object. |

## Pictures

| | |
|---|---|
| `file.width height frames channels bitsStored signed compression` | The facts. `frames` never counts more than the file's bytes can hold: when `Number(file.text('NumberOfFrames'))` is larger, the file was cut short (or is a video, which cannot be read). `file.hasPicture` is false for reports and the like, and `file.problem` says why. |
| `file.pixels(frame)` | `{ width, height, channels, data }`: gray values exactly as stored; colour always as red, green, blue, palettes included. |
| `await file.pixelsAsync(frame)` | The same. In a browser JPEG 2000 is shared over the cores. |
| `file.realValues(stored)` | Stored value to real one: Hounsfield units on CT, when the file says so. |
| `file.windows()` / `file.window()` / `file.autoWindow()` | What the file suggests / where to start / made from the pixels. `window()` looks at the pixels of a film, because its own window can leave nearly all of them white or black; give `{ pixels }` if you have them. |
| `file.toPNG(frame, options)` | Full-size PNG with the pixel size inside. `{ bits: 16 }` keeps every gray level, turned and mirrored as asked. |
| `file.toJPEG(frame, { quality: 92 })` | Full-size JPEG. |
| `file.render(frame, options)` | The same picture as RGBA, ready for `new ImageData(data, width, height)`. |

Options for all three: `window: { center, width }`, `invert`, `flip`, `turn: 90`, `overlays`.

## Lengths

```js
const { mm, source, note } = file.measure([120, 300], [480, 310]);
```

`mm` is null when the file gives no scale. `source` says what the number rests on, and `note` says it in a sentence to
show beside the length:

| source | meaning |
|---|---|
| `patient` | True size (CT, MRI). |
| `corrected` | The file says its scale was corrected for magnification, or it differs from the detector's. |
| `detector` | Size at the detector. The body part itself is smaller, often by 5 to 30%. |
| `estimated` | Detector size divided by the file's own estimate of the magnification. |
| `film` | Size on the scanned film. |
| `regions` | Inside an area that the ultrasound machine calibrated in centimetres. Across a time axis, where areas of different kinds lie over each other, or outside, there is no length. |
| `unstated` | There is a pixel size, but the file does not say of what. |
| `none` | No scale: use `pixels`. |

`file.scale()` gives the same per pixel, `file.regions()` the ultrasound areas, `file.plane()` where a slice lies.

## Changing a file

```js
const bytes = file.edit({ PatientName: 'New^Name', StudyDescription: null });   // null removes
```

Only top-level tags, every copy when a damaged file repeats one. Everything else keeps its bytes, private tags and pixels included. Tags that describe the pixels are
refused (`locked-tag`). Letters that the file's character set cannot hold are refused (`character-set`), unless all other
text is plain ASCII: then the file moves to UTF-8 by itself.

```js
const { bytes, burnedIn } = file.deidentify({ key: 'a secret of 16 letters or more', set: { PatientID: 'STUDY-001' } });
```

This follows the Basic Profile of DICOM PS3.15, table E.1-1 (2026c), and empties every other text that could name somebody. The same key always gives the same new UIDs, so the
files of one study still belong together. Files whose pixels cannot be looked into are refused. **Words that are part of the picture are not removed.** `burnedIn` repeats what
the file claims about them, which can be wrong: look at the pictures. See [SECURITY.md](../SECURITY.md).

## ZIP files

```js
for (const entry of await unzip(zipFile) ?? []) {      // null when it is no ZIP
  if (entry.error) console.log(entry.name, entry.error.message);
  else films.push(await open(entry));
}
```

Only the list at the end of the ZIP is read at first, and each file is unpacked when it is asked for, so a large ZIP needs little memory. Every file is held against its
length and check sum in the list; nothing longer than that is unpacked. Folders, empty files and what macOS puts beside each file are left out. `unzip` fails when the ZIP is
damaged, split, or locked with a password throughout. The viewer opens ZIPs by itself.

## Many files at once

`file.release()` keeps the header and lets go of the pixels. Tags, windows, scale and place still work. Before anything that
needs pixels, hand the same bytes back with `file.restore(bytes)`; bytes with another header are refused (`size-mismatch`). The viewer does this by itself.

## Drawing on a screen

```js
const p = await Painter.create(file);
const rgba = p.draw({ matrix: [1, 0, 0, 0, 1, 0], width: 800, height: 600, window: { center: 2000, width: 4000 } });
```

Decoded once, drawn in a few milliseconds at any zoom and turn. `matrix` takes a screen point to a picture point. The
result is valid until the next `draw`.

## Series and cross-sections

```js
const [stack] = stacks(await Promise.all(blobs.map(b => open(b))));       // sorted by position, not by name
const volume = new Volume(stack).fill();
const rgba = volume.cut({ ...volume.view('coronal'), at: volume.center, mm: 0.7, width: 512, height: 512, window: { center: 40, width: 400 } });
```

`slab: 10, mode: 'max'` merges a 10 mm layer. `volume.value([x, y, z])` is the value at a patient point. Tilted scans and
uneven gaps are handled by position. `volume.gaps` is true when slices are missing or clearly uneven.

Phases, echoes, b values and repeated scans often share one series. They go to separate stacks, also when they lie at other heights,
told apart by what the headers say: such marks first, then the order of the numbers and the clock. When these do not tell them apart or
contradict each other, `stack.unsure` is true: the stack may mix them, and no volume is made of it (`not-a-volume`). A few slices that
were taken twice make a small stack of their own. Pictures of one place, such as a beating heart or a timing scan, and pictures that turn
round the body are one stack in the order of their numbers; `stack.placed` is false for them. Two runs of one place, or the size and the phase
of a flow, are a stack each when a mark tells them apart; without one they follow each other by the clock, and without a clock the stack is
`unsure`. Different patients (study, number, name and
birth date together), sizes, directions and position references
never share a stack. One exception: when nearly every file of a series has a position reference of its own, as some programs that remove
names write them, the references say nothing and are left out.

## Errors

Whatever is wrong with a file ends in a `DicomError` with a `code` for programs and a `message` fit to show. Codes:
`not-dicom cut-short too-deep too-many-elements no-picture bad-size bad-compression unsupported-compression
unsupported-pixels no-such-frame size-mismatch no-such-tag bad-value locked-tag not-allowed not-a-volume character-set
no-memory needs-load released hidden-marks engine zip-damaged zip-locked zip-unsupported zip-split zip-too-large zip-empty`.

# The viewer

```html
<script type="module" src="dist/viewer.js"></script>
<dicom-viewer src="chest.dcm" style="height: 80vh"></dicom-viewer>
```

`dist/viewer.script.js` does the same for a plain script tag.

| | |
|---|---|
| Attributes | `src` (addresses, separated by spaces), `bare` (no bars), `no-open` (no Open button), `hide-patient` (no name, number, birth date, study description or file name on the screen or in the name of a saved picture), `layout`: `1`, `2`, `4`, `6`, `planes`, `days` or `auto`. Auto opens several CT or MRI series side by side, a lone one in three planes, and an X-ray alone. While three planes are built, one slice is on show and in use, and `viewer.state` tells of that slice. |
| `viewer.open(filesOrAddresses, { keep, layout })` | Files, bytes or addresses. Resolves with `stacks`, the series found, and `problems`, the files refused as `[name, reason]`; the screen names those too. A file that holds fewer pictures than it says is opened and stands there with a third entry, `'partly shown'`, and is named again when files are added to it. `keep: true` adds to the files that are open, as the button Add does: spots, lines on the pictures, scales and brightness set by hand stay with their pictures, though series and pictures can get other numbers. The view stays too, with turned and mirrored films, the slice and the crossing point; where films are looked at one by one it goes to the new film, among the days only to one of the same patient. `layout` changes that. Lines drawn on the three planes start anew. If a file cannot be fetched, nothing is added and what is open stays. After an opening that failed there is nothing to add to. When `open` is called again while files are being opened, the last call wins, after the one before has come to its end. |
| `viewer.state` | Window, turn, zoom, measurements and facts of the picture on show; `null` while the chosen place is empty or loading. |
| `viewer.set({ layout, stack, index, window, invert, turn, flip, tool, link, point, match })` | Change it. `stack` is the number of a series and goes into the chosen place. `point` is a place in the body, `[x, y, z]` in mm. `layout: 'days'` goes through the X-rays of the patient on show in one place; when the files do not tell whether they are of one patient, it puts the question on the screen, with a list of the films it is about, which only the user can answer there, and `state.layout` stays as it was. `match: [[x, y], [x, y]]` sets the two spots of the film on show in its own pixels, the one nearer the head first, `[]` takes them away; `state.match` tells how it was laid. |
| `await viewer.idle()` | Resolves when everything asked for is on the screen. |
| `viewer.ask('screen', place, x, y)` | From picture to screen and back, for drawing over a picture: see `dist/viewer.d.ts`. |
| `viewer.note(text, bad)`, `viewer.flash(text)`, `viewer.stop()` | A message over the picture; a short one below; stop a running loop. |
| `await viewer.toImage({ type: 'jpeg', quality: 92 })` | The picture at its own full size as it looks now, for an editor or a server. Pixels that are not square stay as they are in the file, so such a picture looks squeezed in a program that ignores the pixel size inside. None of 3,250 public files had them. |
| `await viewer.toBytes()` | The file on show. |
| Events | `dicom-ready`, `dicom-change`, `dicom-measure`, `dicom-error`, `dicom-save`. Cancel `dicom-save` to keep the picture yourself: `event.detail.blob`. `dicom-measure` can hold a wrong length in two rare cases: a second finger touches the picture while one moves the end of a line, or the film changes by a key while the mouse holds an end. `viewer.state` is always right. |

Keys: B bright, P move, S slices, M length, A angle, Z magnifier, V presets, I invert, R turn, F mirror, 0 fit, 1 actual
size, X three planes, T two series, L link, E plain and contrast, C point, O marks, D details, K save, Delete clear, Y days, H match, arrows for slices or days.

With Slab on, every plane says which slab it shows. The value under the pointer is that of the thin slice in the middle, not of the slab.

Bright: down and up move the centre of the window, right and left its width. A slow hand changes little, a fast one a lot, and a finger less than a mouse.
For exact numbers use `viewer.set({ window: { center, width } })`.

A mirrored picture says MIRRORED, a series with gaps says that slices are missing or unevenly spaced, one that may hold several phases
in a jumble says so and is not cut in three planes, and a damaged slice shows its reason in its own
place while the rest goes on. Films that lie nowhere in the body each start with the brightness their own file names. HU is written only when the file says its values are Hounsfield units. A length you set by hand (known
distance) counts for that film only, and needs a line on the film on show. Clear takes away the lines on the picture on show and leaves those on others.

Every word over a picture comes from that picture's own file: its description, how it was taken and of which side (PA, CC R), its day, what it says
about contrast.

**Days and times** follow one rule. It stands in view/src/when.blood too:

1. A day without a word before it is the day on which the film was taken. Any other day says whose it is.
2. Taken is only what the acquisition's own tags say, day and time together: AcquisitionDate with AcquisitionTime, or AcquisitionDateTime. A time without its
   day is not shown.
3. A film without that, and every picture that is no film (CT, MRI, ultrasound), has the day of its study, as "Study 1 Dec 2026".
4. If such a film's file says when the picture was made (ContentDate with ContentTime), this is called "picture made", unless it is the first second of the year
   2000, which `deidentify` writes in place of a day. It is shown when its day is not the study's, or
   when films with the same words need telling apart. A copy is made later than the film was taken.
5. Films are listed one patient after the other, in the order in which they were taken, those that do not say when at the start of their study's day.

Times are shown only where they are needed: for two films of one study with the same words, before and after a tube was moved for example, and for two studies
of one day. A machine whose clock was never set puts its own wrong day over the film. In `viewer.state.info.study`, `date` is the study's day and `taken` is day and time of
the film by point 2, or empty. A film whose own window would leave it white or black starts with one made from its pixels and says "Not the file's own brightness". In the list, and in `stacks`, a word that differs between the files of a series is left out.

Names of series are the file's own words, or "Series 3" when there are none. The plane comes from the slice's direction, what is said about contrast is
the file's own text (Contrast/Bolus Agent), and an extra such as `b 1000` or `TE 35` appears only when one series holds several sets that a tag tells apart. Films
of different days carry their dates. ± Contrast needs one series whose file names a contrast agent, and a twin of the same kind, plane
and place whose file says that none was given. If there is none, a twin whose file says nothing is offered, unless its name speaks of a
phase such as "venous"; its picture then says "Contrast: not stated". That is also what an entry such as "IV contrast, no oral" counts
as, a yes and a no in one. Otherwise the words in a name only decide which series are shown first.

**Whose pictures are they?** Two studies count as one patient only when number, name and birth date (or an age in the file) are all given and
all the same, and the name is a person's own. In the first four months after birth no name counts as that, in any language, because it may be the
mother's. One that says baby (BABY, B/O, N/B, M/CH, BB, NB, INFANT, CHILD, TWIN, GIRL) never does, whatever birth date stands beside it. A number without any digit but zero (NA, NIL,
000) or of one digit over and over (999), a birth date on a 1 January, as programs fill in, and one at odds with the age in the same file count as missing. There every study stands for itself. Series are linked only within one
patient, when they also share the position reference. So a doubt links less, never more. Which films may be compared day by day is one rule, written down in view/src/people.blood: those that the user's yes listed, and else those of one patient by the files, study by study while a baby's film is open that is not of the same record.

With several patients open, every place and every entry in the list says whose it is: the name, and of number, birth date and sex what it takes to
tell them apart. When all of that is equal, the day and time of the study do, and at last "study 1 of 2". What stays open is said in two words behind
the name, "twin?" (name, number and birth date equal, soon after birth) or "same patient?" (a name or number that was given later, a birth date
that differs, details that are missing), and once in full at the list. With `hide-patient` they are called Patient 1, Patient 2. With one patient the
first place carries the name and the day. Two children under one study number are one patient to every program, this one too.

`import '3bloodicom/viewer'` needs a browser: in Node it stops with "HTMLElement is not defined". A page that is also built on a server must load it in the
browser only, for example with `import()` once the page is there. The library itself, `3bloodicom`, works in both.

If the page has a Content-Security-Policy, allow `'unsafe-inline'` in `style-src` (without it the viewer falls apart), `'wasm-unsafe-eval'` in `script-src`, and `blob:` in `worker-src` (or in
`script-src`, when workers are forbidden: the viewer then works on the page itself).
