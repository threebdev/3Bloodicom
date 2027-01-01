# 3Bloodicom

**A fast DICOM library and viewer, written in Blood.**

**[Try it in your browser](https://3bloodicom.threeb.dev)**: your files stay on your device.

Read, show, measure, convert, change and de-identify DICOM files (X-ray, CT, MRI, ultrasound), in the browser, in Node, from
the command line and from [Blood](https://github.com/anomalyco/blood). One file, no dependencies, nothing to set up.

The engine and everything the viewer decides are Blood. A thin layer of JavaScript connects them to the page
([what is in which, and why](docs/BLOOD.md#what-is-not-blood)).

![Four MRI series of one patient side by side, all on the same place](docs/viewer.png)

*Brain MRI from CPTAC-LUAD, The Cancer Imaging Archive, [doi 10.7937/k9/tcia.2018.pat12tbs](https://doi.org/10.7937/k9/tcia.2018.pat12tbs), CC BY 4.0.*

**Not for diagnosis.** This is not a certified medical device. Version 0.2.0.

Download [`js/dist/viewer.script.js`](js/dist/viewer.script.js), save this page beside it and open it. No server is needed; the Open button takes your files:

```html
<!doctype html>
<script src="viewer.script.js"></script>
<dicom-viewer style="display: block; height: 90vh"></dicom-viewer>
```

A ZIP opens like the folder that is in it.

On a website, `<dicom-viewer src="chest.dcm">` opens a file by its address. As a library, with the folder [`js/dist`](js/dist) (it is not on npm yet):

```js
import { open } from './dist/index.js';
const film = await open(file);                                  // a File, Blob or bytes
film.text('PatientName');                                       // tags
film.measure([100, 200], [400, 260]);                           // { mm, source: 'detector', note: 'Measured at the detector…' }
const jpeg = film.toJPEG(0, { quality: 92 });                   // full size, not screen size
const { bytes } = film.deidentify({ key: 'a secret of 16 letters or more' });
```

More: [the JavaScript API and the viewer](docs/API.md) · [Blood and the command line](docs/BLOOD.md) ·
[moving from an older Cornerstone page](docs/FROM-CORNERSTONE.md) · [safety and privacy](SECURITY.md) ·
[where everything came from](docs/ORIGINS.md) · [examples](examples/)

## Why this one, and why not

Choose it when you want films on a web page without a build system. The usual trouble with browser DICOM is setting up
bundlers, workers and codec files; here it is one script of 739 KB (520 KB zipped) with every codec inside. It also says what a
length rests on, which matters on X-rays, and one engine does reading, showing, exporting, changing and de-identifying.

Choose something else when you need:

- **A full radiology workstation**, drawing tools, segmentation, 3D rendering or fusion: [OHIF](https://ohif.org) and Cornerstone3D.
- **A server connection** (DICOMweb, C-STORE, worklists): this only reads bytes you give it.
- **Years of use by others**: this is new, and has been tested on public files only. Blood itself is at an early stage: building
  from source needs exactly Blood 0.0.25. The files in `js/dist` work without it.
- **Old browsers**: it needs Chrome or Edge 103, Firefox 113 or Safari 16.4, going by the functions it uses; the oldest of these have not
  been tried. In Node 20.12 or later.
- **Python**: [pydicom](https://pydicom.github.io). It is what this library was checked against.

## X-rays day by day

Open the films of one patient, a folder or a ZIP, and press **Days**. The films stand in one place in the order of their days: the slider, the wheel, the arrow keys
or a drag with Slices go from day to day.

**Match** lays them on each other. Tap one bone high on the spine and one low on it, then the same two on another day. A magnifier helps, and a spot can be
moved afterwards. From then on both films are drawn at the same place, size and tilt, zoom and shift stay while the days change, and with **2** they stand side by
side and move together. A third film needs only its own two taps.

**Add** puts more films to the open ones, as if all had been opened together: today's film joins the days of last week. The view, and the spots, lines, brightness and scales that
you have set, stay with their films. **Open** starts anew.

- **Only the drawing changes.** Every length is still read on its own film and its own scale.
- **The words over each film say what was done:** "Matched by your 2 spots to 1 Dec 2026: drawn 4% larger, tilted 3°". A film without spots says "Not matched".
- **Never two patients.** Films are offered together only when the files say that they are of one patient. When the files leave it open, as with newborns,
  the viewer asks about the patient on show and lists every film it means, with name, number, birth date, sex and day. "One patient" holds for those films and for no others: a
  film that is added later stays out until you are asked about it too, even one under the same name and number.
  Until you say yes, films in doubt stay apart. While any film of a baby is open (its name says baby, or its birth date or age makes it younger than two), or of what may be one (a birth date that gives no age, because it lies after the film or is no proper date, and nothing else shows two years or more), films from two studies of
  any other patient are not compared either: they may be that baby's, or its twin's, since babies' films are often filed under the mother's name. The mark "twin?" stays, and the word can be taken back. Your word holds for one patient at a time. Films that are
  surely of two are never offered. Films that share a study number count as open, whatever else differs, because names and numbers are corrected afterwards.
- **What it cannot see:** two babies whose films all lie under their mother's name count as one patient, because the files say so. Then the age beside the name is hers: "PATEL MEENA,
  31 years old" over a newborn's chest means that nothing in the file tells whose film it is. Look at that before you compare. With names hidden
  the age is hidden too. The same holds for a CT, MRI or PET series whose pictures give different ages, and for a word for baby that this
  library does not know, such as MEENABABY in one word, NBORN or PRETERM. Its list was put together from general knowledge and has not been checked against the films of any hospital.
- **An age in the file that does not go with the birth date is always said** when films are compared or a name stands over them, and in the question: "2 days old by the
  file, 31 years by its birth date". An age that cannot be read stands there as the file has it.
- **With films of several patients open it asks again** each time you go back to one of them. One patient at a time asks least.
- **Films from the side** are kept apart from those from the front, where the file says how they were taken. Other parts of the body are not: a hand can stand among the
  days of a chest, under its own name.
- **Tap high first, then low.** The order tells the viewer which way up a film lies, so films stored on their side or upside down are laid right.

A match is no measurement, and a shift between two films is no proof of a change:

- **Check it by going back and forth:** the spine and the ribs beside it must stay in place. If you took the wrong vertebra on one film, they jump. When one spot of the
  two is wrong, the sizes usually differ by more than the 12% at which the picture says "Check the spots"; for a film without a scale it says that the size was not checked. When both are wrong by the same number, it says nothing.
- **Breath, a turned chest and a bent neck still move things.** On two public films of one man, 16 hours apart and matched so that the ribs lay on each other, the
  diaphragm stood about 4 cm higher on the second: he had breathed in less. A tube's tip moves with the neck.
- **Where the spine is too bright to see,** as in many films of grown-ups below the heart, change the brightness first, or take two other bones that lie far apart and
  close to the film.
- It was tried on 36 public films of 6 grown-ups (see below). **It has not been tried on films of newborns or children:** no public ones of one child on several days were found.

## CT and MRI studies

Drop in a whole study, all series mixed together. The viewer sorts them, lists them with small pictures under the names the
scanner gave, and opens T1, T1 with contrast, T2 and FLAIR (or the CT phases) side by side.

- **1, 2, 4 or 6 series at once**, any series in any place.
- **Linked by position in the body, not by slice number**, so series with other thicknesses, counts or angles stay on the same
  spot, at the same size. One press on a spot marks it in all of them. Brightness stays separate.
- **± Contrast** puts a plain series beside its contrast twin. If the file of the plain one says nothing about contrast, so does the picture.
- With **several patients** open, every place and every entry in the list says whose it is. Two babies called BABY are told apart by number,
  birth date or time of study, and are never linked. Twins who share name, number and birth date are marked "twin?", and babies with a
  birth date that cannot be theirs (the mother's, or a filled-in 1 January) "same patient?". What cannot be seen: a baby under the mother's own
  name, number and birth date, with nothing in the file that says baby, or with a word for it that this library does not know; a made-up number
  such as 1 or 123; and two babies filed under one study number, which no program can tell apart.
- **Days and times over a film:** a day without a word before it, "1 Dec 2026", is the day on which the film was taken, by the acquisition's own
  tags. Any other day says whose it is: "Study 1 Dec 2026", or for a copy or a scanned film "Study 1 Dec 2026, picture made 3 Dec 2026 10:00". Films
  with the same words show their time. A time whose day the file does not give is not shown; look at "All header tags" then.
- **Order:** films stand in the order in which they were taken, those that do not say when at the start of their study's day, so before others of that
  day that may be older. Films inside one series follow their numbers, and each says its time where the words are the same. When one of two such
  films of different series has a time and the other none, neither shows one.
- **3 planes** cuts any series three ways. The crossing point stays when you change the series. Slab merges a thick layer, and every plane then
  says so; the value under the pointer still comes from the thin slice.
- Series are linked only when the files say that they are of one patient and share a position reference. If not, the picture says "Not linked".
  Nothing corrects for a patient who moved between two series.
- **Known and small:** a name in Arabic, Urdu or Hebrew letters pulls the number of the day beside it to its other side ("12 ... Dec 2026"). Many
  films of many patients at once take long to sort: the page stands still for about 2 seconds with 500 films and about 15 with 1,500.
  If a drive fails partway (a bad USB stick, a lost network), the notice at the opening may not name the slices that could not be read. In the
  place of such a slice stands that it could not be shown.
  On a phone or tablet some tools lie beyond the edge of the bar, without a sign: slide the bar sideways. On a phone held sideways little room is left
  for the picture, and the words on brightness and zoom give way to the patient's name. Lines need a finger or a mouse, not the keyboard, and Clear takes all lines on a picture, not one. When other files are opened
  while many are still being read, the first ones are worked off before the new ones come.
  The event `dicom-measure` can tell a page a wrong length in two rare cases (docs/API.md); the screen and `viewer.state` are right.
  With Slab on and a phone held sideways, the name of the slab can lie partly on the slider of the two small planes.

## What it reads

| | |
|---|---|
| Files | single ones, folders, and ZIPs of any size, packed the usual way or not at all. A ZIP inside a ZIP, one with a password and one split into parts are named, not opened |
| Compression | none, RLE, JPEG (baseline and extended, 8 and 12 bit), JPEG Lossless, JPEG-LS, JPEG 2000, deflated files |
| Pictures | 1 to 16 bit, signed or not, gray, RGB, YBR, palettes, several frames, overlays, brightness tables, also those of Agfa and GE X-ray machines that state too many bits |
| Series | sorted by position, several scans or phases in one series, tilted scans, enhanced (many-frame) CT and MRI |

**Not supported:** HTJ2K, JPEG XL, video (MPEG, HEVC), progressive JPEG, 32-bit and floating-point pixels, 1-bit RLE,
frames deflated one by one, 12-bit packed pixels, presentation states, structured reports, encapsulated PDF. These end in a
clear error, not a wrong picture. A file of many pictures that was cut short opens with those that are left, and the viewer says how many are missing. A shutter that the header describes is not applied: the whole film is shown. No colour calibration (ICC) and no screen calibration (GSDF).

## How it was checked

- **Against pydicom:** 814 public files, each listed with its result in `tests/pixels-against-pydicom.tsv`. 649 pictures are the same
  to the last bit, 644 million values. 40 are within 1 level: lossy JPEG and JPEG 2000, and one lossless file with 3 such values. In
  three lossless colour files pydicom's plug-ins change the colours again after decoding (`DermaColorLossLess`,
  `LEADTOOLS_FLOWERS-24-RGB-JpegLossless`, `HardcopyColor_YBR_RCT_J2K_PC1`); there the pixels are the same as GDCM's. pydicom cannot
  open 71 and neither can open 24. This library refuses 27 that pydicom opens, for the reasons listed above under "Not supported" or
  because they are cut short.
- **Header text against pydicom:** 8,683 of 8,685 values the same. In the other two this library reads the file better.
- **Writing:** the same 814 files changed and de-identified, then read back by pydicom. Files that were already broken
  are refused or keep their break. The clean copies show the same pixels.
- **Damage:** 37,900 copies of real files with flipped bytes, cut ends and scrambled lengths, and 39,100 more after later changes.
  Every one ended in a picture or a clear error. The slowest, made from a 14 MB file, took about 6 seconds for reading, drawing, changing and cleaning together.
- **Reviews:** a first review found 60 faults, 24 of them serious, a second one 18, 4 of them serious, a third one 17, 3 of them serious, a fourth one 12, 1 of them serious, a fifth one 10, 2 of them serious, a sixth one 12, 1 of them serious, a seventh one 10, 1 of them serious, an eighth one 6, a ninth one 4 and a tenth one 16, none of them serious. The tenth one also pressed
  every button at five screen sizes, with mouse, finger and keyboard. An eleventh one looked only at the changes since and found 10, 1 of them serious, an old one;
  the check of its fixes found 3 more, none serious. A twelfth one looked at the changes for 0.1.1 and found 9, none serious.
  A thirteenth one looked at the first form of 0.2.0 and found 16, 2 of them serious, a fourteenth at the second form and found 9, 1 of them serious, a fifteenth at the third form and found 10, 1 of them serious, a sixteenth at the fourth form and found 8, 1 of them serious, a seventeenth at the fifth form and found 10, 1 of them serious, an eighteenth at the sixth form and found 12, 1 of them serious.
  A nineteenth one looked at the seventh form and found 11, none serious.
  Each serious one now has its own test.
- **Screen:** the picture on screen, the exported PNG and the library agree in every pixel, in Chromium and in WebKitGTK (the
  engine family of Safari). A reviewer ran the viewer's tests of an earlier version in Firefox: 31 of 32 pass, the other one stops on the test's own
  code. Real iPhones have not been tried.
- **How films open:** 161 of 1,496 public files bring a brightness table. 40 of these tables say more bits than they use, and open right all the
  same. 13 films carry a window that belongs to another kind of picture. 12 of them open with one made from their pixels, and the picture says so;
  one, a breast, keeps its own and opens mostly white: Presets, then Automatic. A right window should never be set aside, so this is done only
  when its middle lies outside nearly all values of the film.
- **Sorting:** 1,339 public CT, MRI and PET series, and 22 more sets with several phases, echoes or b values in one series, each of
  these shuffled 12 times with 1 to 3 slices taken away. No mixed stack was found; in ten series and one set the viewer says that it
  cannot tell the phases apart. Of 20,000 made-up series of up to five overlapping scans, also of thin slices with gaps, many without any
  mark, 9 were mixed without a warning.
- **What the sorting cannot see:** two scans that only touch or share one slice stay one stack. Two scans with gaps whose slices were
  numbered from place to place look like one when the files give no time. So look at the slice numbers when a scan was repeated.
- **Films day by day:** 36 portable chest films of 6 grown-ups from COVID-19-NY-SBU (The Cancer Imaging Archive, doi 10.7937/TCIA.BBAG-2923, CC BY 4.0; none is included
  here). For 20 of 24 pairs of neighbouring days a computer found the best fit of all bones, for 4 none; with spots at places that this fit gives, ribs and spine stayed in place in the
  three pairs looked at. Between the days the size differed by at most 7% and the tilt by up to 15 degrees. Nobody has yet tapped real films by hand in a test.
- **ZIPs:** made-up ones, each byte of one changed in turn, and real ones up to 4.7 GB, of which only the list and the films are read.
- **Random presses:** about 55,000 on films of three made-up patients, looking after each whether the name and day over a film are those of the picture under them; and films opened and added
  in random parts, whether spots, lines and brightness are still with their films.
- **Cross-sections:** made-up scans with a known ball in a known place, straight and tilted.

`js/test` and `core/src/*tests.blood` hold what can be shipped; the public files themselves are not included.

## Speed

Same machine (4 cloud cores, no graphics card), same files, headless Chromium, a new browser each time, middle of 10 runs.
Milliseconds from file to picture on screen, first picture:

| X-ray | this viewer | Cornerstone3D 5.29.8 (GL) | Cornerstone3D 5.29.8 (CPU) | cornerstone-core 2.6.1 |
|---|---:|---:|---:|---:|
| Chest, not compressed | **87** | 124 | 264 | 228 |
| Chest, JPEG Lossless | **117** | 276 | 415 | 367 |
| Chest, JPEG-LS | **209** | 310 | 451 | 494 |
| Chest, JPEG 2000 lossless | **368** | 837 | 1,013 | 2,856 |
| Chest, JPEG 2000 lossy | **229** | 363 | 517 | 1,159 |
| Limb, JPEG Lossless | **93** | 211 | 366 | 294 |
| Mammogram, not compressed | **164** | 348 | 599 | 504 |
| Mammogram, JPEG Lossless | **228** | 913 | 1,195 | 1,003 |

So 1.4 to 4.0 times as fast as Cornerstone3D (GL), and 2.4 to 7.8 times as fast as the old one. Memory added by opening one: 41 to 131 MB
here, 84 to 357 MB with Cornerstone3D (GL), 102 to 355 MB with the old one.

A CT series of 127 slices, middle of 8 runs, not compressed / JPEG-LS:

| | this viewer | Cornerstone3D (GL) | cornerstone-core 2.6.1 |
|---|---:|---:|---:|
| First slice on screen | 163 / 147 ms | **71 / 85** ms | 152 / 179 ms |
| Going through all slices, per slice | **14 / 19** ms | 31 / 32 ms | 17 / 23 ms |
| Three cross-sections ready | **331** / 1,099 ms | 981 / **936** ms | not possible |
| Moving all three at once, per step | 35 / 38 ms | **17 / 17** ms | not possible |
| Memory added | **212** / 271 MB | 503 / 482 MB | 286 / **181** MB |

Read these with care. Cornerstone3D draws with the graphics card, and this machine has none, so on a normal computer its
drawing is faster than here. Both Cornerstones draw at most once per screen refresh (17 ms). The first slice is slower here
because the beginning of every file is read and the slices are sorted before anything is shown. The pages of both Cornerstones in this race take the files
in the order they come, open one of them and sort nothing.

Moving three planes: here they fill twice as many points in this race (957,000 against 480,000), and Cornerstone3D reports a step before its pictures are
finished, as drawing made for graphics cards does. With the same number of points, and every step counted until its pictures can be read, it takes 26 ms here
and 43 ms there on this machine without a graphics card (middle of 5 openings each; 5 more gave 25 and 38).
A lone CT or MRI opens in three planes. Since 0.1.1 its middle slice is there first, in use while the planes are built. Milliseconds from choosing the
files, middle of 10 runs each, turn about, Chromium on the same machine:

| Opening in three planes | First picture, 0.1.0 | First picture, 0.1.1 | Three planes, 0.1.0 | Three planes, 0.1.1 |
|---|---:|---:|---:|---:|
| CT, 127 slices, not compressed | 477 | **199** | 492 | 471 |
| CT, 127 slices, JPEG Lossless | 658 | **193** | 672 | 676 |
| CT, 127 slices, JPEG-LS | 1,228 | **196** | 1,244 | 1,214 |
| MRI, 160 slices, not compressed | 302 | **175** | 313 | 324 |

The scripts are in `tests/race`.

### Someone else's test

LittleStone ([@littlpeter](https://x.com/littlpeter)), who builds a viewer on Cornerstone3D, timed both and [shared the results](https://x.com/littlpeter/status/2138241929678905364) on 30 December 2026. Quoted with permission. We did not run this test, and its script is private.

Milliseconds from choosing the files to the first picture on screen:

| Single view | 3Bloodicom | LittleStone's Cornerstone3D viewer | Times as fast |
|---|---:|---:|---:|
| Chest X-ray, not compressed | **78** | 159 | 2.0 |
| Chest X-ray, JPEG Lossless | **103** | 327 | 3.2 |
| Chest X-ray, JPEG-LS | **202** | 369 | 1.8 |
| Chest X-ray, JPEG 2000 | **284** | 924 | 3.3 |
| Limb X-ray, not compressed | **76** | 153 | 2.0 |
| CT, 200 slices, not compressed | **178** | 274 | 1.5 |
| CT, 200 slices, JPEG Lossless | **179** | 264 | 1.5 |
| MRI, 192 slices | **180** | 208 | 1.2 |

Linux server, 8 cores, headless Chrome through Playwright, no graphics card, public anonymized scans, middle of 14 runs (7 cold, 7 warm). With a graphics card the result may differ. On CT, our own test above found the first slice slower than Cornerstone3D: that page sorts nothing, and the two tests used different pages and scans.

## Helping, licence and credit

Wrong pictures, lengths or sides come first: [tell us](https://github.com/threebdev/3Bloodicom/issues), but never with a patient's file or name. How to work on the code is in
[CONTRIBUTING.md](CONTRIBUTING.md). A weakness, or a name that was not removed, goes privately to support@threeb.dev.

MIT, see [LICENSE](LICENSE). Made by ThreeB. Two data tables and parts of Blood's standard library come from others under MIT and BSD-3-Clause; their notices are
in [NOTICE](NOTICE).

The brain MRI in the picture was generated by the National Cancer Institute Clinical Proteomic Tumor Analysis Consortium (CPTAC). Neither CPTAC nor The Cancer
Imaging Archive endorses this project. DICOM® is the registered trademark of the National Electrical Manufacturers Association for its standards publications
relating to digital communications of medical information.
