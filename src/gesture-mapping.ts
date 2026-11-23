import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { Hand, TrackedHand } from './hand-tracking';

// --- Landmark indices (MediaPipe Hands topology) ---
const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_MCP = 5;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;
const MIDDLE_TIP = 12;
const RING_MCP = 13;
const RING_TIP = 16;
const PINKY_MCP = 17;
const PINKY_TIP = 20;

function dist(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Wrist-to-middle-MCP span is a stable proxy for "hand size in frame", used
 * to make pinch/fist thresholds invariant to how close the hand is to the camera. */
function handSpan(lm: NormalizedLandmark[]): number {
  return Math.max(dist(lm[WRIST], lm[MIDDLE_MCP]), 1e-4);
}

export type ScaleName =
  | 'minorPentatonic'
  | 'majorPentatonic'
  | 'naturalMajor'
  | 'naturalMinor'
  | 'dorian'
  | 'hijaz';

export const SCALES: Record<ScaleName, { label: string; intervals: number[] }> = {
  minorPentatonic: { label: 'Minor Pentatonic', intervals: [0, 3, 5, 7, 10] },
  majorPentatonic: { label: 'Major Pentatonic', intervals: [0, 2, 4, 7, 9] },
  naturalMajor: { label: 'Major (Natural)', intervals: [0, 2, 4, 5, 7, 9, 11] },
  naturalMinor: { label: 'Minor (Natural)', intervals: [0, 2, 3, 5, 7, 8, 10] },
  dorian: { label: 'Dorian', intervals: [0, 2, 3, 5, 7, 9, 10] },
  hijaz: { label: 'Hijaz (Phrygian Dominant)', intervals: [0, 1, 4, 5, 7, 8, 10] },
};

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiToNoteName(midi: number): string {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${name}${octave}`;
}

export function noteNameToMidi(name: string, octave: number): number {
  const idx = NOTE_NAMES.indexOf(name);
  return (octave + 1) * 12 + idx;
}

/** The pitch classes in the current scale, in ascending order from the root
 * — e.g. C Minor Pentatonic -> ["C", "Eb"-spelled-as-D#, "F", "G", "Bb"-as-A#].
 * Shown in the HUD so the note names are visible before/while playing. */
export function scaleNoteNames(rootMidi: number, scale: ScaleName): string[] {
  return SCALES[scale].intervals.map((interval) => NOTE_NAMES[((rootMidi + interval) % 12 + 12) % 12]);
}

// The comfortable vertical range the right hand needs to cover to reach the
// full pitch span — deliberately short of the frame's actual top/bottom
// edges, so the highest and lowest notes don't require an uncomfortable
// reach. `pitchGuide()` below places its on-screen note labels using these
// same bounds, so what's drawn always matches what quantizeToScale expects.
// Extends further down than the bottom-right controls panel's top edge —
// that's fine, since the guide always duplicates its label on the left
// edge too, which the panel never covers.
export const PITCH_Y_MIN = 0.12;
export const PITCH_Y_MAX = 0.82;

function pitchT(normalizedY: number): number {
  const usable = clamp((normalizedY - PITCH_Y_MIN) / (PITCH_Y_MAX - PITCH_Y_MIN), 0, 1);
  return 1 - usable; // hand up (small y) -> higher pitch
}

function degreeToMidi(degreeIndex: number, rootMidi: number, intervals: number[]): number {
  const octave = Math.floor(degreeIndex / intervals.length);
  const degreeInOctave = degreeIndex % intervals.length;
  return rootMidi + octave * 12 + intervals[degreeInOctave];
}

/**
 * Maps a normalized [0,1] value (0 = top of frame, 1 = bottom) to the
 * *nearest* scale degree's MIDI note. Used only for the HUD's displayed
 * note name and the pitch guide's reference lines — the audio itself plays
 * continuousPitch() below, not this, so a discrete "nearest note" name is
 * still shown even though pitch glides continuously between them.
 */
export function quantizeToScale(normalizedY: number, rootMidi: number, scale: ScaleName, octaveSpan = 1): number {
  const intervals = SCALES[scale].intervals;
  const t = pitchT(normalizedY);
  const totalDegrees = intervals.length * octaveSpan;
  const degreeIndex = Math.round(t * (totalDegrees - 1));
  return degreeToMidi(degreeIndex, rootMidi, intervals);
}

/**
 * Theremin-style continuous pitch: instead of snapping to the nearest scale
 * degree, this interpolates the actual pitch between the two neighboring
 * degrees the hand is between, so moving the hand sweeps smoothly through
 * every frequency in between rather than jumping step to step. The scale
 * degrees are still exactly in tune at their marked position (matching
 * pitchGuide's lines) — they're just no longer the *only* reachable
 * pitches. Interpolating the neighbors' actual MIDI values (not degree
 * index directly) keeps this correct even though scale steps aren't evenly
 * spaced in semitones (e.g. minor pentatonic's 3-2-2-3-2 gaps).
 */
export function continuousPitch(normalizedY: number, rootMidi: number, scale: ScaleName, octaveSpan = 1): number {
  const intervals = SCALES[scale].intervals;
  const t = pitchT(normalizedY);
  const totalDegrees = intervals.length * octaveSpan;
  const degreeFloat = t * (totalDegrees - 1);
  const degreeLow = Math.floor(degreeFloat);
  const degreeHigh = Math.min(degreeLow + 1, totalDegrees - 1);
  const frac = degreeFloat - degreeLow;
  const midiLow = degreeToMidi(degreeLow, rootMidi, intervals);
  const midiHigh = degreeToMidi(degreeHigh, rootMidi, intervals);
  return midiLow + (midiHigh - midiLow) * frac;
}

export interface PitchGuideEntry {
  y: number; // normalized [0,1] frame position — where to hold the hand
  noteName: string;
  isRoot: boolean; // true at the tonic of each octave, a visual "home base"
}

/** The on-screen home position for every note in the current scale, in the
 * same frame-normalized Y space quantizeToScale reads from — this is what
 * lets the HUD draw "hold your hand here for D3" instead of leaving pitch
 * as a blind up/down search. */
export function pitchGuide(rootMidi: number, scale: ScaleName, octaveSpan = 1): PitchGuideEntry[] {
  const intervals = SCALES[scale].intervals;
  const totalDegrees = intervals.length * octaveSpan;
  const entries: PitchGuideEntry[] = [];
  for (let d = 0; d < totalDegrees; d++) {
    const t = d / (totalDegrees - 1);
    const y = PITCH_Y_MIN + (1 - t) * (PITCH_Y_MAX - PITCH_Y_MIN);
    const midi = degreeToMidi(d, rootMidi, intervals);
    entries.push({ y, noteName: midiToNoteName(midi), isRoot: d % intervals.length === 0 });
  }
  return entries;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Maps normalized Y (0 top .. 1 bottom) to Hz exponentially, since pitch/cutoff
 * perception is logarithmic — a linear Hz mapping feels "wrong" for half the hand's travel. */
export function mapCutoffHz(normalizedY: number, minHz = 150, maxHz = 9000): number {
  const t = 1 - clamp(normalizedY, 0, 1); // hand up -> brighter
  return minHz * Math.pow(maxHz / minHz, t);
}

export function mapResonanceQ(normalizedX: number, minQ = 0.3, maxQ = 12): number {
  return lerp(minQ, maxQ, clamp(normalizedX, 0, 1));
}

/**
 * Wraps a control value with one-pole exponential smoothing plus a
 * presence-aware freeze/decay behavior: while the source hand is visible
 * the value tracks it (smoothed); the instant it disappears the value
 * freezes for `freezeMs` (covers brief occlusion/tracking dropout) before
 * gliding toward a safe default over the following frames. It never jumps.
 */
class ManagedSignal {
  private smoothed: number;
  private lastSeenAt = -Infinity;
  private safeDefault: number;
  private alpha: number;
  private freezeMs: number;

  constructor(safeDefault: number, alpha: number, freezeMs = 300) {
    this.safeDefault = safeDefault;
    this.alpha = alpha;
    this.freezeMs = freezeMs;
    this.smoothed = safeDefault;
  }

  update(raw: number | null, nowMs: number): number {
    if (raw !== null) {
      this.lastSeenAt = nowMs;
      this.smoothed += this.alpha * (raw - this.smoothed);
    } else if (nowMs - this.lastSeenAt > this.freezeMs) {
      this.smoothed += this.alpha * (this.safeDefault - this.smoothed);
    }
    return this.smoothed;
  }

  get value(): number {
    return this.smoothed;
  }
}

interface PinchResult {
  pinched: boolean;
  justOn: boolean;
  justOff: boolean;
  velocity: number;
}

/** Hysteresis avoids rapid on/off chatter when the pinch distance hovers near
 * a single threshold; tracking the tightest point of the pinch gives velocity. */
class PinchTracker {
  private pinched = false;
  private minRatioThisPinch = Infinity;
  private onThreshold: number;
  private offThreshold: number;

  constructor(onThreshold = 0.35, offThreshold = 0.5) {
    this.onThreshold = onThreshold;
    this.offThreshold = offThreshold;
  }

  update(ratio: number | null): PinchResult {
    if (ratio === null) {
      const wasPinched = this.pinched;
      this.pinched = false;
      return { pinched: false, justOn: false, justOff: wasPinched, velocity: 0 };
    }

    let justOn = false;
    let justOff = false;

    if (!this.pinched && ratio < this.onThreshold) {
      this.pinched = true;
      justOn = true;
      this.minRatioThisPinch = ratio;
    } else if (this.pinched && ratio > this.offThreshold) {
      this.pinched = false;
      justOff = true;
    } else if (this.pinched) {
      this.minRatioThisPinch = Math.min(this.minRatioThisPinch, ratio);
    }

    const velocity = clamp(1 - this.minRatioThisPinch / this.onThreshold, 0.45, 1);
    return { pinched: this.pinched, justOn, justOff, velocity };
  }
}

/** Requires several consecutive confirming frames before flipping state, so a
 * single noisy frame near the boundary can't toggle mute on and off rapidly. */
class DebouncedFlag {
  private state = false;
  private streak = 0;
  private enterThreshold: number;
  private exitThreshold: number;
  private framesToConfirm: number;

  constructor(enterThreshold: number, exitThreshold: number, framesToConfirm = 3) {
    this.enterThreshold = enterThreshold;
    this.exitThreshold = exitThreshold;
    this.framesToConfirm = framesToConfirm;
  }

  update(value: number | null): boolean {
    if (value === null) {
      this.streak = 0;
      return this.state;
    }
    const wantsOn = this.state ? value < this.exitThreshold : value < this.enterThreshold;
    if (wantsOn !== this.state) {
      this.streak++;
      if (this.streak >= this.framesToConfirm) {
        this.state = wantsOn;
        this.streak = 0;
      }
    } else {
      this.streak = 0;
    }
    return this.state;
  }
}

export interface NoteState {
  active: boolean;
  justTriggered: boolean;
  justReleased: boolean;
  midi: number;
  noteName: string;
  velocity: number;
  pan: number;
}

export interface TimbreState {
  cutoffHz: number;
  resonanceQ: number;
  muted: boolean;
}

export interface ControlState {
  note: NoteState;
  timbre: TimbreState;
  rightHandPresent: boolean;
  leftHandPresent: boolean;
  rightHandLandmarks: NormalizedLandmark[] | null;
  leftHandLandmarks: NormalizedLandmark[] | null;
}

export interface GestureSettings {
  scale: ScaleName;
  rootMidi: number;
}

const SMOOTHING_ALPHA = 0.25;
// Pitch gets its own, snappier smoothing constant: the heavy smoothing on
// the other signals exists partly to hide flicker at hard quantization
// boundaries, a problem continuousPitch() no longer has (there's no boundary
// to flicker across). Less smoothing here means hand motion reads as
// immediate rather than laggy, which matters far more for a theremin-style
// continuous pitch than for a slower-moving parameter like cutoff.
const PITCH_SMOOTHING_ALPHA = 0.45;

export class GestureMapper {
  private pitchY = new ManagedSignal(0.5, PITCH_SMOOTHING_ALPHA);
  private panX = new ManagedSignal(0.5, SMOOTHING_ALPHA);
  // Safe default lands on a bright-ish, pleasant cutoff (~3.2kHz) rather than
  // the darkest possible setting: this value is what's actually used before
  // the left hand is ever shown, not just a post-departure fallback, so a
  // fully closed filter here would leave the instrument nearly inaudible
  // for anyone who hasn't touched the timbre hand yet.
  private cutoffY = new ManagedSignal(0.25, SMOOTHING_ALPHA);
  private resonanceX = new ManagedSignal(0.15, SMOOTHING_ALPHA);

  private pinchTracker = new PinchTracker();
  private fistFlag = new DebouncedFlag(0.55, 0.68);

  update(frame: TrackedHand[], nowMs: number, settings: GestureSettings): ControlState {
    let right = frame.find((h) => h.hand === 'right') ?? null;
    const left = frame.find((h) => h.hand === 'left') ?? null;
    // With only one hand in frame, always let it play melody too, even if
    // it was classified as the "left" (timbre) hand — MediaPipe's
    // handedness label depends on a mirroring assumption that's easy to
    // get backwards, and a lone hand producing no sound at all reads as
    // broken far worse than a lone hand doing double duty.
    if (!right && left && frame.length === 1) right = left;

    // --- Right hand: melody ---
    const rawPitchY = right ? right.landmarks[MIDDLE_MCP].y : null;
    const rawPanDisplayX = right ? 1 - right.landmarks[MIDDLE_MCP].x : null; // see hand-tracking.ts: raw x is un-mirrored
    const pinchRatio = right ? dist(right.landmarks[THUMB_TIP], right.landmarks[INDEX_TIP]) / handSpan(right.landmarks) : null;

    const smoothedPitchY = this.pitchY.update(rawPitchY, nowMs);
    const smoothedPanX = this.panX.update(rawPanDisplayX, nowMs);
    const pinch = this.pinchTracker.update(pinchRatio);

    // Playback pitch is fully continuous (theremin-style — see
    // continuousPitch's doc comment); the nearest scale degree is computed
    // separately purely to label the HUD's "current note" readout, since a
    // player still benefits from seeing which target they're closest to.
    const midi = continuousPitch(smoothedPitchY, settings.rootMidi, settings.scale);
    const nearestMidi = quantizeToScale(smoothedPitchY, settings.rootMidi, settings.scale);

    const note: NoteState = {
      active: pinch.pinched,
      justTriggered: pinch.justOn,
      justReleased: pinch.justOff,
      midi,
      noteName: midiToNoteName(nearestMidi),
      velocity: pinch.velocity,
      pan: clamp((smoothedPanX - 0.5) * 2, -1, 1) * 0.3, // +/-30%, kept subtle per spec
    };

    // --- Left hand: timbre ---
    const rawCutoffY = left ? left.landmarks[MIDDLE_MCP].y : null;
    const rawResonanceDisplayX = left ? 1 - left.landmarks[MIDDLE_MCP].x : null;
    const curl = left ? averageFingerCurl(left.landmarks) : null;

    const smoothedCutoffY = this.cutoffY.update(rawCutoffY, nowMs);
    const smoothedResonanceX = this.resonanceX.update(rawResonanceDisplayX, nowMs);
    const muted = this.fistFlag.update(curl);

    const timbre: TimbreState = {
      cutoffHz: mapCutoffHz(smoothedCutoffY),
      resonanceQ: mapResonanceQ(smoothedResonanceX),
      muted,
    };

    return {
      note,
      timbre,
      rightHandPresent: right !== null,
      leftHandPresent: left !== null,
      rightHandLandmarks: right?.landmarks ?? null,
      leftHandLandmarks: left?.landmarks ?? null,
    };
  }
}

/** Average fingertip-to-knuckle distance (index/middle/ring/pinky) relative to
 * hand span: low values mean all four fingers are curled in -> a fist. */
function averageFingerCurl(lm: NormalizedLandmark[]): number {
  const span = handSpan(lm);
  const pairs: [number, number][] = [
    [INDEX_TIP, INDEX_MCP],
    [MIDDLE_TIP, MIDDLE_MCP],
    [RING_TIP, RING_MCP],
    [PINKY_TIP, PINKY_MCP],
  ];
  const sum = pairs.reduce((acc, [tip, mcp]) => acc + dist(lm[tip], lm[mcp]) / span, 0);
  return sum / pairs.length;
}

export function handToRole(hand: Hand): 'melody' | 'timbre' {
  return hand === 'right' ? 'melody' : 'timbre';
}
