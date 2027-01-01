# Where everything came from

All code here was written for this project. No code was copied from another DICOM library.

| Part | Source | Terms |
|---|---|---|
| Tag names and VRs (`dict_data.blood`) | made by `build-tools tables` (`tools/`) from pydicom's dictionary, itself made from DICOM PS3.6 | MIT, © pydicom authors |
| De-identification rules (`deid_data.blood`) | made by the same tool from the table in dicom-anonymizer 2.1.0, itself made from DICOM PS3.15 E.1-1 (2026c) | BSD-3-Clause, © Kitware Europe |
| File format, windows, overlays, palettes, geometry | written from DICOM PS3.3, PS3.5 and PS3.10 | |
| JPEG and JPEG Lossless | written from ITU-T T.81. The transform uses the well-known integer constants of the Independent JPEG Group's library, and chroma is enlarged with the same triangle filter, so results agree with it. No code was copied. | |
| ZIP | written from the public description of the format (PKWARE APPNOTE 6.3) | |
| Laying two films on each other | plain geometry: the one shift, turn and size that puts two points on two others | |
| JPEG-LS | written from ITU-T T.87 | |
| JPEG 2000 | written from ITU-T T.800. Keeping a column of four samples in one word is OpenJPEG's idea. Testing for the usual symbol with one comparison is a published trick by D. Taubman. | ideas only |
| The number by which a mouse wheel on a Mac is told from a touchpad | MapLibre GL JS, `scroll_zoom.ts` | one number, as a fact |
| Sending one engine copy to several workers | also done by needle-tools/bwebp | idea only |
| Inflate, deflate, SHA-256, sorting, text | Blood's own standard library, which becomes part of the built files | MIT, © Anomaly |
| One-byte character sets (`letters_data.blood`) | the published Unicode mapping tables, as facts | |
| Chinese, Japanese and Korean character sets | the browser's or Node's own `TextDecoder` | |
| Icons in the viewer | drawn for this project | |
| Picture in the README (`docs/viewer.png`) | screenshot of a brain MRI from CPTAC-LUAD, The Cancer Imaging Archive, doi 10.7937/k9/tcia.2018.pat12tbs | CC BY 4.0 |
| Test files in the repository | made by `js/test/samples.mjs` and by the tests themselves: no patient, no scanner. Three compressed streams of a few hundred bytes in `faults.test.mjs` hold made-up pixels, written with DCMTK and OpenJPEG | |

The full texts of these notices are in `NOTICE`, and the built files name them at the top.

## Files used for checking, not included

Their terms are mixed or unstated, so none is copied here: the NEMA WG04 compression samples and other files in
pydicom-data, gdcmData, robyoung/dicom-test-files, fo-dicom's test data and OHIF's viewer-testdata.
`tests/pixels-against-pydicom.tsv` names each file and its result.

For films day by day: 36 chest films of 6 patients from COVID-19-NY-SBU, The Cancer Imaging Archive, doi 10.7937/TCIA.BBAG-2923, CC BY 4.0. They are not copied here either.
