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
  private landmarker: HandLandmarker | null = null;
  private initPromise: Promise<void> | null = null;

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
    const hands: TrackedHand[] = result.landmarks.map((landmarks, i) => {
      const category = result.handedness[i]?.[0];
      return {
        hand: correctHandedness(category?.categoryName ?? 'Left'),
        landmarks,
        score: category?.score ?? 0,
      };
    });
    return { hands, timestampMs };
  }

  dispose(): void {
    this.landmarker?.close();
    this.landmarker = null;
    this.initPromise = null;
  }
}
