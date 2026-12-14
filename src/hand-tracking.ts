import {rememberPalm, selectHands, usableObservation, type PalmTrack} from './hand-identity.ts';
import { FilesetResolver, HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';

const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export type Hand = 'left' | 'right';

export interface TrackedHand {
  hand: Hand;
  landmarks: NormalizedLandmark[];
  score: number;
}

export interface HandTrackingFrame {
  hands: TrackedHand[];
  timestampMs: number;
}

/** Tasks Hand Landmarker labels the subject's raw unmirrored hands.
 * CSS display mirroring does not change the detector input. */
function correctHandedness(rawLabel: string): Hand {
  return rawLabel === 'Left' ? 'left' : 'right';
}

export class HandTracker {
  private palms = new Map<Hand, PalmTrack>();
  private landmarker: HandLandmarker | null = null;
  private initPromise: Promise<void> | null = null;

  private cursor: {
    video: HTMLVideoElement;
    stream: HTMLVideoElement['srcObject'];
    native: boolean;
    pending: number | null;
    previousTime: number;
  } | null = null;

  // Called only after the caller's visibility, readyState and CPU-budget checks.
  // One pending callback is enough: when rendering falls behind, the next poll
  // takes the latest decoded image, never a queued backlog of old images.
  takeFrame(video: HTMLVideoElement): boolean {
    if (!this.cursor || this.cursor.video !== video || this.cursor.stream !== video.srcObject) {
      this.resetFrames();
      this.cursor = {video, stream: video.srcObject, native: typeof video.requestVideoFrameCallback === 'function',
        pending: null, previousTime: -1};
    }
    const cursor = this.cursor;
    if (cursor.pending !== null) return false;
    if (cursor.native) {
      try {
        cursor.pending = video.requestVideoFrameCallback(() => {
          if (cursor === this.cursor) cursor.pending = null;
        });
        return true;
      } catch {
        // Some embedded WebViews expose an unimplemented callback API.
        cursor.native = false;
      }
    }
    const time = video.currentTime;
    if (!Number.isFinite(time) || time === cursor.previousTime) return false;
    cursor.previousTime = time;
    return true;
  }

  resetFrames(): void {
    this.palms.clear();
    const cursor = this.cursor;
    this.cursor = null;
    if (cursor && cursor.pending !== null) {
      cursor.video.cancelVideoFrameCallback?.(cursor.pending);
    }
  }

  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
      const opts = (delegate: 'GPU' | 'CPU') => ({
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        numHands: 2,
        runningMode: 'VIDEO' as const,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      try { this.landmarker = await HandLandmarker.createFromOptions(vision, opts('GPU')); }
      catch { this.landmarker = await HandLandmarker.createFromOptions(vision, opts('CPU')); }
    })().catch((error) => { this.initPromise = null; throw error; });
    return this.initPromise;
  }

  get ready(): boolean {
    return this.landmarker !== null;
  }

  detect(video: HTMLVideoElement, timestampMs: number): HandTrackingFrame {
    if (!this.landmarker) return { hands: [], timestampMs };
    const result = this.landmarker.detectForVideo(video, timestampMs);
    const candidates = result.landmarks.map((landmarks, i) => {
      const category = result.handedness[i]?.[0];
      return {
        id: correctHandedness(category?.categoryName ?? 'Left'),
        landmarks,
        score: category?.score ?? 0,
      };
    }).filter(usableObservation);
    // Stabilize once at the camera boundary for calibration, strings, drawing,
    // synth, rhythm, piano and VJ. Keep the detector's score unchanged.
    const hands: TrackedHand[] = [];
    for (const {id:hand, landmarks, score} of selectHands(candidates, this.palms, timestampMs).values()) {
      const track = this.palms.get(hand) ?? {at:timestampMs, palm:landmarks[9]};
      rememberPalm(track, landmarks[9], timestampMs);
      this.palms.set(hand, track);
      hands.push({hand, landmarks, score});
    }
    return { hands, timestampMs };
  }

  dispose(): void {
    this.resetFrames();
    this.landmarker?.close();
    this.landmarker = null;
    this.initPromise = null;
  }
}
