// Types for the library. Kept by hand; checked with `tsc` against js/test/types.ts.

export type Bytes = ArrayBuffer | Uint8Array | ArrayBufferView;
/** A tag as a keyword ('PatientName'), hex ('00100010', '0010,0010') or a number (0x00100010). */
export type Tag = string | number;
export type Point = [x: number, y: number];
export type Vector = [x: number, y: number, z: number];

export type ErrorCode =
  | 'not-dicom' | 'cut-short' | 'too-deep' | 'too-many-elements' | 'no-picture' | 'bad-size' | 'bad-compression'
  | 'unsupported-compression' | 'unsupported-pixels' | 'no-such-frame' | 'size-mismatch' | 'no-such-tag' | 'bad-value'
  | 'locked-tag' | 'not-allowed' | 'not-a-volume' | 'character-set' | 'no-memory' | 'needs-load' | 'released' | 'hidden-marks' | 'engine'
  | 'zip-damaged' | 'zip-locked' | 'zip-unsupported' | 'zip-split' | 'zip-too-large' | 'zip-empty';
/** The only error the library throws for a file it cannot handle. `message` is fit to show to a person. */
export class DicomError extends Error { readonly code: ErrorCode; }

/** Start the engine. `open` does this by itself; call it once before `openSync`. */
export function load(module?: WebAssembly.Module): Promise<void>;
/** Read a file. Pixels are decoded only when asked for. */
export function open(source: Bytes | Blob | ZipEntry): Promise<DicomFile>;
/** The files in a ZIP, or null when `source` is no ZIP. Reads only the ZIP's list; `open` takes each of them. */
export function unzip(source: Bytes | Blob, name?: string): Promise<ZipEntry[] | null>;
export interface ZipEntry {
  /** With its folders. */
  readonly name: string;
  readonly size: number;
  /** Why this one cannot be unpacked, or null. */
  readonly error: DicomError | null;
  /** Its bytes, unpacked and checked anew each time. */
  arrayBuffer(): Promise<ArrayBuffer>;
}
/** The same without waiting, once `load()` has finished. */
export function openSync(bytes: Bytes): DicomFile;
export function tagNumber(tag: Tag): number;
/** Keyword of a tag, '' for private and unknown tags. */
export function keyword(tag: Tag): string;
/** The compiled engine, to hand to a worker: `load(module)` there skips compiling. */
export function engineModule(): WebAssembly.Module | null;

export type Value = string | number | null | Uint8Array | DataSet[] | string[] | (number | null)[];
/** A data set: a file's top level, or one item of a sequence. */
export class DataSet {
  has(tag: Tag): boolean;
  /** The value in its natural form: numbers for DS, IS, US..., strings for text, items for sequences. */
  get(tag: Tag): Value | undefined;
  /** The value as text, '' when absent. */
  text(tag: Tag): string;
  /** The value's bytes as stored. */
  raw(tag: Tag): Uint8Array | undefined;
  /** Everything here as a plain object with keyword names. Pixels are left out. */
  toObject(): Record<string, unknown>;
}

export type Compression = 'none' | 'rle' | 'jpeg' | 'jpeg-lossless' | 'jpeg-ls' | 'jpeg-2000' | 'unknown';
/** What a length rests on. Only 'patient', 'corrected' and 'regions' are true size in the body. */
export type ScaleSource = 'none' | 'patient' | 'corrected' | 'detector' | 'estimated' | 'film' | 'regions' | 'unstated';
export interface Scale { row: number; column: number; unit: 'mm' | 'px'; source: ScaleSource; note: string; }
export interface Length { mm: number | null; pixels: number; source: ScaleSource; note: string; }
export interface Region { x0: number; y0: number; x1: number; y1: number; column: number; row: number; }
/** Position and directions in patient coordinates (mm; x to the left, y to the back, z to the head). */
export interface Plane { position: number[]; right: number[]; down: number[]; thickness: number; }
export interface Window { name?: string; center?: number; width?: number; shape?: 'linear' | 'linear-exact' | 'sigmoid'; /** Use the file's own table number `table` instead, from 1. */ table?: number; }
export interface Pixels { width: number; height: number; channels: number; data: Uint8Array | Uint16Array | Int16Array; }
export interface Picture { width: number; height: number; data: Uint8ClampedArray; }
export interface PictureOptions {
  /** Default: the file's first window, or one made from the pixels. */
  window?: Window; invert?: boolean;
  /** Mirror left and right. Done before `turn`. */
  flip?: boolean;
  /** Degrees clockwise: 0, 90, 180 or 270. */
  turn?: number;
  /** Burn in the file's own overlay marks. */
  overlays?: boolean;
}
export interface TagRow { tag: string; keyword: string; vr: string; depth: number; value: string; }
export type Changes = Record<string, string | number | (string | number)[] | Uint8Array | null>;
export interface DeidentifyOptions {
  /** Secret of 16 characters or more. The same key gives the same new UIDs, which keeps a study together. */
  key?: string | Uint8Array;
  /** Tags to leave as they are. */
  keep?: Tag[];
  /** Move all dates by this many days instead of emptying them. 0 empties them. */
  shiftDays?: number;
  /** Values to write afterwards, such as { PatientID: 'STUDY-001' }. */
  set?: Changes;
}

export class DicomFile extends DataSet {
  constructor(bytes: Uint8Array);
  readonly bytes: Uint8Array;
  readonly width: number; readonly height: number; readonly channels: number; readonly frames: number;
  readonly bitsStored: number; readonly signed: boolean; readonly compression: Compression;
  /** How many window tables and overlays the file holds. */
  readonly tables: number; readonly overlays: number;
  readonly hasPicture: boolean;
  /** Why there is no picture, or null. */
  readonly problem: DicomError | null;
  /** The file ends early. */
  readonly cutShort: boolean;
  /** Keep the header and let go of the pixels, to save memory; `restore` gives them back. */
  release(): this;
  restore(bytes: Bytes): this;
  readonly released?: boolean;
  tags(options?: { limit?: number }): TagRow[];
  scale(frame?: number): Scale;
  regions(): Region[];
  measure(a: Point, b: Point, frame?: number): Length;
  plane(frame?: number): Plane | null;
  /** Decoded samples: gray as stored, neither windowed nor rescaled; colour as red, green, blue. */
  pixels(frame?: number): Pixels;
  /** The same; JPEG 2000 is spread over several cores in browsers. */
  pixelsAsync(frame?: number): Promise<Pixels>;
  /** Stored values as real ones (Hounsfield units on CT). */
  realValues(stored: number, frame?: number): number;
  realValues(stored: ArrayLike<number>, frame?: number): number[];
  windows(frame?: number): Window[];
  autoWindow(frame?: number, options?: { all?: boolean; pixels?: Pixels }): Window;
  window(frame?: number, options?: { pixels?: Pixels }): Window;
  render(frame?: number, options?: PictureOptions): Picture;
  toPNG(frame?: number, options?: PictureOptions & { bits?: 8 | 16 }): Uint8Array;
  toJPEG(frame?: number, options?: PictureOptions & { quality?: number }): Uint8Array;
  edit(changes: Changes): Uint8Array;
  deidentify(options?: DeidentifyOptions): { bytes: Uint8Array; burnedIn: 'yes' | 'no' | 'not said' };
}

/** One frame, decoded once and drawn many times at any zoom, turn and window. */
export class Painter {
  constructor(file: DicomFile, frame?: number);
  static create(file: DicomFile, frame?: number): Promise<Painter>;
  readonly file: DicomFile; readonly frame: number; readonly width: number; readonly height: number; readonly channels: number;
  readonly auto: Window; readonly full: Window;
  /** Memory it holds, in bytes. */
  readonly size: number;
  /** RGBA, valid until the next call. `matrix` [a,b,c,d,e,f] maps screen to picture: u = ax+by+c, v = dx+ey+f. */
  draw(options: { matrix: ArrayLike<number>; width: number; height: number; window?: Window; invert?: boolean; overlays?: boolean }): Uint8ClampedArray;
  value(x: number, y: number): { stored: number; real: number } | null;
}

export interface Slice { file: DicomFile; frame: number; }
export interface Stack { slices: Slice[]; /** The slices lie in a row in the body. False without positions, and for many pictures of one place. */ placed: boolean;
  /** The files do not tell for sure which pictures belong together, so this stack may mix phases or scans. No volume is made of it. */ unsure: boolean; }
/** Sort files into stacks of parallel slices, in order of position. */
export function stacks(files: Iterable<DicomFile>): Stack[];

/** Slices as one block that can be cut in any direction. */
export class Volume {
  constructor(stack: Stack);
  readonly width: number; readonly height: number; readonly depth: number;
  readonly scale: { row: number; column: number; slice: number };
  readonly widestGap: number; readonly gaps: boolean;
  readonly right: number[]; readonly down: number[]; readonly normal: number[]; readonly origin: number[]; readonly size: number[];
  readonly center: number[];
  add(slice: number): this;
  fill(): this;
  view(name: 'axial' | 'coronal' | 'sagittal' | 'original'): { right: number[]; down: number[] };
  /** RGBA, valid until the next call. `at` is the patient point in the middle, `mm` the size of a screen pixel. */
  cut(options: { at?: ArrayLike<number> & number[]; right?: number[]; down?: number[]; mm: number; width: number; height: number; window?: Window; invert?: boolean; slab?: number; mode?: 'mean' | 'max' | 'min'; back?: number }): Uint8ClampedArray;
  /** Real value (HU on CT) at a patient point, or null outside. */
  value(point: number[]): number | null;
}
