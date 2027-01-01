// Types for the <dicom-viewer> element.
import type { Bytes, Window, Scale, Region } from './index.js';

export interface SeriesInfo { id: number; count: number; width: number; height: number; modality: string; /** What the files call it. A word that is not the same in all files of the series is left out. */ label: string; solid: boolean;
  /** What tells this set from others of the same series, such as 'TE 35'. */ extra: string; number: number; plane: string; /** The file's own words about contrast, '' when it says nothing. */ agent: string; /** Those words surely mean that contrast was given. */ contrast: boolean; /** It may mix phases that the files do not tell apart. */ unsure: boolean; /** Study date as stored, YYYYMMDD. */ date: string; /** Frame of reference: series of one patient that share it are linked. Differs between patients, see 'Whose pictures are they?' in docs/API.md. */ space: string; study: string; }
export interface OpenResult { stacks: SeriesInfo[]; /** Files that could not be shown, [name, reason], and with 'partly shown' as a third entry files with fewer pictures than they say. */ problems: [string, string, 'partly shown'?][]; }
export type Tool = 'light' | 'pan' | 'scroll' | 'cross' | 'length' | 'angle' | 'loupe' | 'match';
export type Layout = 1 | 2 | 4 | 6 | 'planes' | 'days';
export interface Shown {
  width: number; height: number; channels: number; frame: number; windows: Window[]; auto: Window; full: Window; scale: Scale; regions: Region[];
  overlays: number; compression: string; /** Values are Hounsfield units. */ hounsfield: boolean; bits: number; name?: string;
  patient: { name: string; id: string; born: string; sex: string; age: string };
  study: { date: string; /** Day and time at which the film was taken, by the acquisition's own tags; empty when the file does not give both. */ taken?: string; description: string; series: string; /** How this film was taken, such as PA or LL. */ view: string; maker: string; modality: string };
}
export interface ViewerState {
  stack: number; index: number; window: Window; invert: boolean; turn: number; flip: boolean; zoom: number; info: Shown;
  measurements: { slice: number | string; points: [number, number][]; /** As it reads on its own film. */ text: string }[];
  /** The two spots of the film on show, in its own pixels; once it lies in one frame with another film, how much larger it is drawn than its own scale says (null without a scale) and its tilt in degrees to the right. */
  match: { points: [number, number][]; size: number | null; tilt: number | null } | null;
  layout: Layout; link: boolean; /** Crossing point in the body, in mm. */ point: [number, number, number] | null; panes: { stack: number | null; index: number | null }[];
}
type Source = string | URL | Blob | Bytes;

/**
 * <dicom-viewer src="a.dcm b.dcm" layout="auto" bare no-open hide-patient></dicom-viewer>
 * Events (all bubble): dicom-ready, dicom-change, dicom-error, dicom-measure, and dicom-save, which a page can
 * cancel to keep the picture itself instead of downloading it.
 */
export class DicomViewer extends HTMLElement {
  /** `keep` adds to the open files; what was drawn or set by hand stays with its picture. */
  open(list: Source | Iterable<Source>, options?: { keep?: boolean; layout?: Layout | 'auto' }): Promise<OpenResult>;
  readonly state: ViewerState | null | undefined;
  set(change: { index?: number; window?: Window; invert?: boolean; turn?: number; flip?: boolean; tool?: Tool; layout?: Layout; /** Two spots of the film on show, in its own pixels, or an empty list to take them away. Films of one patient that have them are laid on each other. */ match?: [number, number][]; /** Put this series into the chosen place. */ stack?: number; link?: boolean; /** Go to this point of the body, in mm. */ point?: [number, number, number] }): Promise<void>;
  /** Resolves when everything asked for is on the screen. */
  idle(): Promise<void>;
  /**
   * Geometry of place `k`, for drawing over a picture. Screen points are device pixels from the top left of the place.
   * 'screen' (picture x, y) and 'picture' (screen x, y) go between the two; 'body' (picture x, y) and 'from_body' (x, y, z)
   * to the patient and back; 'matrix' is the six numbers from screen to picture; 'zoom' is [screen pixels per unit, mm per unit].
   */
  ask(what: 'screen' | 'picture' | 'body' | 'from_body' | 'matrix' | 'zoom', k: number, ...numbers: number[]): number[] | undefined;
  /** The picture on show at its own full size, as it looks now, without measurements. */
  toImage(options?: { type?: 'png' | 'jpeg'; quality?: number; bits?: 8 | 16; overlays?: boolean }): Promise<Blob>;
  toBytes(): Promise<Uint8Array>;
  /** Show a line of text over the empty viewer, for a page that is still fetching. The next `open` clears it. */
  note(text: string, bad?: boolean): void;
  /** Show a line for a while without covering the picture. */
  flash(text: string): void;
  /** Stop a running cine loop. */
  stop(): void;
}
declare global {
  interface HTMLElementTagNameMap { 'dicom-viewer': DicomViewer; }
  interface HTMLElementEventMap {
    'dicom-ready': CustomEvent<OpenResult>; 'dicom-change': CustomEvent<{ stack: number; index: number }>; 'dicom-error': CustomEvent<{ message: string }>;
    'dicom-measure': CustomEvent<{ text: string; points: [number, number][] }>; 'dicom-save': CustomEvent<{ blob: Blob }>;
  }
}
