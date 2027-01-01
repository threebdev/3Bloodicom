# Changes

## 0.2.0, 1 January 2027

- **Days:** the X-rays of one patient in one place, in the order of their days. **Match** lays them on each other by two spots on the spine that you tap on each film: same place,
  size and tilt. Lengths stay those of each film. Side by side, matched films zoom and move together.
- **Add** puts more files to the open ones. The view, spots, lines, scales and brightness stay with their films; before, `open(..., { keep: true })` threw them away.
- When the files do not tell whether films are of one patient, the viewer asks, says why, and lists each film it means. Where the list is longer than the screen, the yes waits until it was read to its end. The user's word holds for those films only, never for one added later.
- While a film of a baby is open, films from two studies of any other patient are compared only after that question. Over films that are compared stands the age, by the birth date or
  the file, and both where they do not go together; the question says such an odd age too.
- More words for a newborn are known (B/OMEENA, N/B, M/CH, NB1, CHILD and others), and an age of days beside a mother's birth date counts as well,
  also written as 2D, "2 d" or 048H. A birth date that gives no age, such as one after the film, counts as a possible baby's unless the file shows two years or more.
- The question can be read to its end with the keyboard, its yes comes within reach when a phone is turned, and a double tap on it leaves no spot on the film.
- If the engine stops while files are being added, the viewer asks for all files again. Before, the new files could take over the lines of the old ones.
- A zoom that begins on the end of a line, a finger that the phone takes away, or another film under the finger leaves every line as it was. In 0.1.1 its length could change.
- The words over a picture have no dark box any more, and fade while a finger is on the picture, so that they hide less of a film on a phone.
- A third finger during a zoom does nothing, and what a finger was drawing goes when the phone takes that finger away. Before, a line could be left behind.
- **ZIP files** open like the folder that is in them, without unpacking them first. Locked, split, damaged and too large ones say what they are. `unzip` does it for programs.
- A large file that is no DICOM file is known by its beginning when several are opened, and not read whole any more.
- The name, day and number over a picture, and the lines on it, change together with the picture. Before, while slices changed quickly, the number could run ahead by a moment.
  A slice that is drawn too late, when the next one is there already, is left out. The brightness numbers, and lines after a zoom or a turn, still run ahead by one drawing.
- From the three planes the way back leads to the slice of the crossing point also without a position reference, and turned as it was. A slider that the page never saw let go of no longer holds
  the planes back.
- A short notice takes the place of the one before instead of lying over it.

## 0.1.1, 30 December 2026

- A CT or MRI that opens in three planes shows its middle slice at once, under its own name and number. It can be scrolled, measured and brightened while the
  planes are built; a small line says how far they are. The planes then meet where you have gone, and wait while a finger, the mouse or the slider is still at work. Whoever takes Length or Angle meanwhile stays on
  the slice, and the planes come at a press on 3 planes.
- A place that gets another series, patient or view is wiped at once. Before, when the engine was slow, the last picture could stay for a moment under the new words. The magnifier is wiped with it.
- An arrow key pressed before the first slice is there no longer sends the planes to the corner of the picture. A loop runs on while the planes are built.
- The notice that pictures of a cut film loop are missing stays when a page adds files (`keep: true`), and `problems` names that file again.
- A file that has changed or gone since it was opened says so, instead of being called damaged.
- `workspace.blood` names the version of Blood, 0.0.25.

## 0.1.0, 29 December 2026

First version: reading, decoding, windows, lengths with their source, PNG and JPEG, changing tags, removing patient
identity, stacks and cross-sections, the `<dicom-viewer>` element with linked series side by side, the command line, and the Blood package.
The viewer's decisions run in Blood, with a thin layer of JavaScript for the page.

After the first review (60 faults), what a user notices:

- The three planes, the side panel, the value under the pointer and every message belong to the study, series and slice on show.
- Phases, echoes and b values in one series are told apart, or the viewer says that it cannot. Other patients never share a stack or a link.
- What is said about contrast is the file's own text. Films of different days carry their dates.
- Films in one series keep the brightness that each file names. Files that could not be read are named on the screen.
- De-identification keeps only what cannot hold a name, cleans comments and unused bits in the pixels, and refuses what it cannot check.
- No length across a time strip. Angles count both scales. Small rounding no longer changes what a length is said to rest on.
- Colours of YBR pictures in JPEG-LS and JPEG 2000, and of JPEG files labelled RGB, are right. Maps with tiny values are no longer black.
- 16-bit PNG obeys turn, mirror and overlays.

After the second review (18 faults):

- Repeated scans in one series are told apart also when they lie at other heights, overlap only partly or have other thicknesses. Series
  in which every file has its own position reference stay whole.
- Two patients with the same number are never linked, and with several patients open every place, plane and list entry says whose it is.
- A series that says nothing about contrast is no longer taken for one without.
- The list of the patient before goes as soon as other files are opened. The same file given twice is one slice.
- Files whose elements do not state their kind are changed and cleaned correctly. Names in number fields, and in code fields when written
  with small letters, are removed.

After the third review (17 faults):

- Two patients called BABY, twins with their mother's number, and studies with a changed name or birth date are told apart by everything the files say. They are
  never linked, and where the files leave it open, the picture says so.
- Repeated scans of thin slices with gaps between them are no longer shuffled into one, nor are scans that overlap by a few slices.
- One scan taken in turns stays whole when slices are missing. Many pictures of one place, such as a timing scan, are one series to play.
- A scale by hand needs a line on the film on show. Lines on other films keep their own lengths, also in `viewer.state`.
- With one patient and several series side by side, the first picture carries the name.
- "IV contrast, no oral" and the like no longer count as a scan without contrast.

After the fourth review (12 faults), and random presses of every button by a program:

- Every word over a picture comes from that picture's own file. Before, a film from the side could be called PA after the first film of its series.
- Twins who share name, number and birth date are never one patient, whatever language the name is in. The mark is two words, and the question
  stands once at the list.
- Two runs of one place, such as two bolus tests, are two loops.
- Fit in one place no longer changes how lengths are counted in the place beside it.
- The first picture of a study says from when it is. The side panel names the view.
- A brightness menu closes when another picture is chosen. The magnifier follows when the film changes under a still finger. Clear leaves the lines on
  other films alone. A series that moves to another place stays on its film.
- A viewer that is taken off a page while it works, and put back, opens files again.
- Dropping a folder that cannot be read whole opens nothing and says so. Before, nothing happened and nothing was said.

After the fifth review (10 faults):

- X-rays of some Agfa and GE machines opened white, hazy or black, because their brightness table states more bits than it uses. They open as meant now. A
  table that is empty or the same everywhere is left out.
- A film with a window that leaves nearly all of it white or black, such as a CT's window in a chest film, opens with one made from its pixels. The file's own
  one stays in the menu.
- Babies registered with their mother's birth date, or with one that a program filled in, are never taken for one patient.
- The side stands over a film (Hand PA R), and the time where two films of one study have the same words. The code of the view stands in where its short form is missing.
- Lengths stay right when the page scales the viewer after a film has opened.
- `open(..., { keep: true })` after an opening that failed does not bring back the films from before. A film without the brightness table chosen on the one before
  starts with its own brightness. Words are not said twice.

After the sixth review (12 faults):

- A film taken after midnight no longer gets the day of its study beside its own time. Day and time come from one place in the film's own file, or no time is
  shown. Films stand in the order in which they were taken. Slices taken over midnight stay in order too.
- More names that say baby (BB, NB, INFANT, GIRL and others), filled-in birth dates and numbers such as NIL or 999 count as a doubt.
- A name that holds two views, such as "Chest AP/PA", is followed by the film's own.
- The value under the pointer follows it while a button is down.
- A right brightness is no longer set aside for a small body on a large plate, and where the file's own is not used, the picture says so.
- The bridge for pages with the old Cornerstone is as fast as it was: handed over pixels are copied in one go.
- Days are written "1 Dec 2026". The letters of a film come from its stated orientation, not from a made-up place in the body.

After the seventh review (10 faults):

- A copy or a scanned film is no longer called taken on the day on which the copy was made, and no longer stands after films that are later. A day without a word is
  the day on which the film was taken; any other day says whose it is: "Study 1 Dec 2026, picture made 3 Dec 2026 10:00". The rule stands in docs/API.md.
- The list shows long names whole, and the day on a line of its own.
- Colour pictures no longer say that their own brightness is not used. In a low place that word stays visible.
- A series with a left and a right film is not named after one side. Films of one minute stand in the order of their seconds.
- On a page written from right to left, or with its own letter spacing, the viewer's words stay as they are.

After the eighth review (6 faults, none of them serious):

- A file of many pictures that was cut short says how many are missing: "8 of 20 pictures of this file are missing." In `problems` such a file has a third entry,
  'partly shown'.
- The day that de-identifying writes in place of a real one is no longer told as the day on which a picture was made.

After that, for speed:

- Of many files only the beginning (32 KB) and the last eight bytes are read before they are sorted; the pixels follow when a slice is shown. A file is read whole at
  once, as before, when its beginning does not settle everything: a longer header, several compressed pictures or a picture in several pieces, anything behind the
  pixels, a deflated or a damaged file, or one of up to 64 KB. A single file is always read whole.

After trying it on a phone:

- Brightness can be tuned finely. The step follows the speed of the hand: a slow finger changes 0.1 % of the window per pixel, a slow mouse 0.2 %, a fast one of
  either up to the 0.33 % that every movement had before. The width no longer runs ahead of the centre. A tap or a trembling finger changes nothing.

After the tenth review (16 faults in viewer and website, none of them serious):

- Only the tools Length and Angle move the end of a line. Before, a drag with another tool that began near an end changed the length. A gripped end keeps its
  distance to the finger and no longer jumps to it.
- One notch of a mouse wheel is one slice, tried with the steps that Chrome sends on Windows and Linux. Before, it was two or three. On CT and MRI, Ctrl and the wheel zoom as finely as on a film.
- With Slab on, every plane says which, and the menu marks it.
- A drop that cannot be read takes the study before off the screen, like every opening that fails, and tells the page (`dicom-error`).
- The scale box says what it is for, and a number typed for one patient is gone with the next.
- Link, pressed again, brings all places to the same height at once.
- A series alone on the screen says its name and contrast. After a film with damaged pixels the tools are off.

After the eleventh review (10 faults in the changes and beside them, 1 of them serious):

- The magnifier goes when another study opens under a finger that still holds it. Before, a round piece of the film before stayed on the next patient's film.
  Its picture is wiped when it goes.
- A dropped folder that is read slowly no longer takes the place of what was opened after it, and does not clear it when it fails.
- `dicom-measure` is sent for every correction of a line, however small. Of two ends close together the nearest one moves.
- Where a place is too low for all words, those on brightness and zoom give way to the name, number and day.
- Sliding cannot carry the window far away from all values of the picture.
- A slow notch as Chrome on a Mac sends it is one slice too. This rests on the number that MapLibre GL JS uses for it and on made-up steps, not on a real Mac.
- The check of these fixes found 3 more, none serious. One is mended: a touchpad drawn slowly and a little aslant moves the slices again. The other two stand in the
  README under "Known and small".
