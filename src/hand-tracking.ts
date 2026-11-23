import { FilesetResolver, HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';

const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';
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

/**
 * MediaPipe's handedness classifier assumes the input frame is already
 * mirrored (selfie view). We feed it the raw, unmirrored camera frame
 * instead (so the overlay canvas can share the same coordinate space as
 * the video and we mirror both together with a single CSS transform), so
 * the raw "Left"/"Right" label MediaPipe returns is the opposite of the
 * performer's actual hand. Swapping it here is the one place that
 * correction needs to happen — get this wrong and melody/timbre control
 * silently swap hands.
 */
function correctHandedness(rawLabel: string): Hand {
  return rawLabel === 'Right' ? 'left' : 'right';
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
