# Safety and privacy

**Not for diagnosis.** This is not a medical device and nobody has certified it. Check what matters on certified
equipment.

**Files are treated as hostile.** The engine is WebAssembly made from Blood, a memory-safe language, and it is given no way
to reach files, the network or the page. A damaged file ends in a `DicomError`; if it ever stops the engine, a fresh copy
takes over. The tests damage files at random and expect nothing worse than an error, within seconds. A file can still ask for a lot of
memory simply by being large: put a limit on what you accept. A file in a ZIP is never unpacked beyond the length that the ZIP gives for it, and not at all above 1.2 GB.

**Nothing is sent anywhere.** The library and the viewer make no requests of their own. The viewer fetches only the
addresses you give it.

**Removing patient identity.** `deidentify` follows DICOM PS3.15 table E.1-1. For the many tags that the table does not list, it keeps
only what cannot hold a name:

- **Kept:** numbers, sizes, positions, codes such as `MONOCHROME2`, the standard's own class numbers and coding schemes, and a short
  list of technical texts (maker, model, software, sequence and coil names).
- **Emptied or removed:** every other text, every date and time (with `shiftDays` every date is moved instead, also in a list or a range, and times of day stay), text
  stored as "unknown", all private tags, all overlays, tags that this library does not know, whatever follows the pixels, comments and
  thumbnails inside compressed pictures, and drawings in unused bits of the pixels.
- **Refused:** files whose pixels this library cannot look into (video, JPEG XL, HTJ2K, a maker's own format), damaged ones, and
  compressed ones with something in their unused bits (`hidden-marks`), because it cannot be taken out without compressing again.
- When you `keep` a tag that names the patient, the new file says that identity was not removed.

**It has limits.**

- Words that are part of the picture itself (common on ultrasound, screenshots and scanned films) are not removed.
  `burnedIn` only repeats the file's own claim. Look at every picture before you share it.
- A head CT or MRI can show a face when it is drawn in 3D.
- Reports, PDFs and other files without a picture are refused, because free text can say anything.
- A device can write anything into a field meant for a code, a number or a technical text. A name in capitals in a code field looks
  like a code and stays (one with small letters goes), and so does one in the name of a maker, model or sequence. Words in number
  fields are recognised only when they are mostly letters. Read the result once with `tags` before you share it.
- Compressed pictures are cleaned of comments and of everything between and behind their parts. Text that someone has put inside the
  picture data itself, or into a table that the picture does not use, stays.
- Descriptions are dropped, unless you ask to keep them.
- `shiftDays` hides dates only as well as you hide the number.
- Keep the `key` secret: with it, old UIDs can be matched to new ones.
- The rules are those of DICOM PS3.15 table E.1-1. Following them is not the same as meeting your country's law.

**What the page should do.** Serve the files over HTTPS behind a sign-in, and use `hide-patient` on shared screens. That hides
the tags with the name, numbers, birth date and study description, and file names. Whether two studies may belong to one patient is still said. It cannot hide words inside the picture, and a
series description is shown, in which a scanner's user may have typed anything.

**Found a weakness?** Report it privately: on GitHub under Security > Report a vulnerability, or by mail to
support@threeb.dev. Never send patient files.
