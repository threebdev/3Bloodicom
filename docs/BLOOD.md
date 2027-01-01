# From Blood, and from the command line

## The package

The library is the package `bloodicom` in `core/`. It asks for no capabilities: it cannot touch files, the network or the clock.

```blood
namespace example

struct Stop { why: str }

pub fn main() -> u8 {
    provide { std.sys.Host } {
        show() catch { e => {
            std.sys.Stdio.eprintln(e.why)
            return 1
        } }
        0
    }
}

priv fn show() needs { std.sys.Fs, std.sys.Stdio } fails { Stop } {
    let bytes = std.sys.Fs.read("film.dcm") catch { _ => fail Stop { why: "no film.dcm here" } }
    let png = try {
        let film = bloodicom.open(bytes)?
        let window = film.window(0, film.pixels(0)?)?
        film.png(0, bloodicom.Look { voi: window, turn: 1 })?
    } catch { e => fail Stop { why: "$e" } }
    std.sys.Fs.write("film.png", png) catch { _ => fail Stop { why: "could not write" } }
}
```

`bloodicom.File` has `text`, `number`, `info`, `pixels`, `pixels_wide` (every core, for JPEG 2000), `scale`, `measure`,
`window`, `picture`, `png`, `jpeg`, `edit`, `deidentify` and `slice`. `bloodicom.arrange`, `bloodicom.grid` and `bloodicom.cut` make the
cross-sections. The comments above each are the reference: `core/src/file.blood`, `core/src/volume.blood`.

The name has no 3 in front here, because a name in Blood can't start with a digit.

Blood has no central package index yet: other projects will name this one by its Git address and tag.

## The command line

```
bloodicom info film.dcm
bloodicom tags film.dcm
bloodicom png film.dcm film.png --window 2000,4000 --turn 90
bloodicom jpg film.dcm film.jpg --quality 92
bloodicom set film.dcm new.dcm PatientName=New^Name -StudyDescription
bloodicom clean film.dcm shared.dcm --key "a secret of 16 letters or more" PatientID=STUDY-001
```

`bloodicom` alone lists every option.

## Building

You need exactly Blood 0.0.25 and clang (with wasm-ld for the browser part). Node is only for the package's tests: 21 or later.

```
sh build.sh                                      # js/dist: the package for browsers and Node
blood build cli -o bloodicom                     # the command line
```

## Tests

```
blood test                                       # the library and the viewer's logic: 47 tests
node --test js/test/library.test.mjs js/test/faults.test.mjs     # the package, and every serious fault found so far
node js/test/fuzz.mjs 60                         # a minute of damaged files; add file names to damage your own
```

The browser tests need `puppeteer-core` and a Chromium:
`CHROME=/path/to/chrome node --test js/test/viewer.test.mjs`.

Two outside checks, against pydicom, need your own folder of DICOM files:

```
find FOLDER -type f | python3 -I tests/compare_pydicom.py ./bloodicom out.json      # pixels
find FOLDER -type f | python3 -I tests/check_writing.py ./bloodicom RULES.py      # changing and de-identifying
```

The heads of the two files say what they need. The races are in `tests/race`.

## The packages

| Folder | Package | What it is |
|---|---|---|
| `core` | `bloodicom` | The library: reading, decoding, windows, lengths, cross-sections, export, changing, de-identifying |
| `view` | `bloodicom_view` | What the viewer decides: series and their names, layouts, links, tools, measurements, words on the picture |
| `wasm` | | The library for browsers and Node, as WebAssembly |
| `glass` | | The viewer's decisions as a second, small WebAssembly module, which runs beside the page |
| `cli` | `bloodicom_cli` | The command line |
| `tools` | `bloodicom_tools` | Makes the data tables and puts `js/dist` together |

## What is not Blood

By size, 86% of the hand-written source is Blood (tables and tests left out), 12% JavaScript and 2% the viewer's HTML and CSS.

| Part | What it does | Why it is not Blood |
|---|---|---|
| `js/src/viewer.js` | Draws the bars, passes on touches and keys, copies pixels to the canvas | WebAssembly cannot reach a page by itself. Blood's own web interface also needs JavaScript, 160 KB of it, and a WebGL page of its own |
| `js/src/viewer-worker.js` | Runs the engine away from the page | Browsers start workers from JavaScript only |
| `js/src/index.js`, `engine.js` | The JavaScript API: objects, bytes in and out | It is the part that JavaScript programs call |
| `js/src/page/` | Look and layout of the viewer | HTML and CSS are what a page is made of |
| Chinese, Japanese and Korean text | Turned into Unicode by the browser or Node | The tables would add about 40 KB zipped to every page. From Blood and the command line such text is not decoded |
| Browser tests, damaged-file runs, races | Drive a browser and the package | They test the JavaScript side |
| `tests/*.py` | Compare with pydicom | An outside check has to be independent |

