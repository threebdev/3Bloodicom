# The races

Needs Node, a Chromium (`npm i @sparticuz/chromium puppeteer-core esbuild events url @cornerstonejs/core@5.29.8
@cornerstonejs/dicom-image-loader@5.29.8`), and for the old engine `cornerstone-core@2.6.1 dicom-parser@1.8.9
cornerstone-wado-image-loader@3.3.1`.

Make a folder `site` beside these scripts: `old.html`, `us.html`, `old/` (the old engine's minified files), `us/` (this
project's `js/dist`), `race/` (single X-rays), `rct/` and `rjls/` (one CT series, plain and as JPEG-LS). Then
`node build-cs.mjs`, `node race.mjs out.jsonl xray 5`, `node race.mjs out.jsonl ct 4`. Run nothing else meanwhile.

The files used: RG1, RG3 and MG1 of the NEMA WG04 compression samples (in pydicom-data), and series
1.3.6.1.4.1.14519.5.2.1.326504805450702609752105614289014358688 of Pediatric-CT-SEG (The Cancer Imaging Archive, CC BY 4.0).
`xray-29-dec.jsonl` (10 runs) and `ct-29-dec.jsonl` (8 runs) hold every run of 29 December 2026, on the version whose files are in `js/dist`. `node planes.mjs`
moves three planes with the same number of points for both; its runs are in `planes-29-dec.txt`. `CHROME=/path/to/browser` takes an installed browser, `CORES=0` keeps it to one core.
`node race.mjs xray-29-dec.jsonl sum` gives the middle values.

`node early.mjs out.jsonl 10 rct rjll rjls mr` times a series that opens in three planes: its first picture, and the finished planes. It needs `early.html` in
`site`, the version before in `site/prev`, the same CT as JPEG Lossless in `rjll/` (made with `dcmcjpeg +e1`), and in `mr/` an MRI of 160 slices of 192 x 192, made
into DICOM from OpenNeuro ds000001 (CC0). `early-30-dec.jsonl` holds the 80 runs of 30 December 2026: `prev` is 0.1.0, `us` 0.1.1. `node early.mjs early-30-dec.jsonl sum` gives the middle values.
