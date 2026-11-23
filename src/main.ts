import './style.css';
import { HandTracker, type TrackedHand } from './hand-tracking';
import {
  GestureMapper,
  noteNameToMidi,
  scaleNoteNames,
  pitchGuide,
  SCALES,
  type ScaleName,
  type ControlState,
} from './gesture-mapping';
import { AudioEngine, type EngineType, type FilterType } from './audio-engine';
import { HudRenderer, type HandDrawInfo } from './hud-renderer';
import { UiControls, ENGINE_LABELS } from './ui-controls';

const NO_HAND_WARNING_MS = 2000;

function isBrowserSupported(): boolean {
  return (
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof AudioWorklet !== 'undefined' &&
    typeof AudioContext !== 'undefined'
  );
}

class App {
  private video: HTMLVideoElement;
  private canvas: HTMLCanvasElement;
  private hud: HudRenderer;
  private hudTextCanvas: HTMLCanvasElement;
  private hudText: HudRenderer;
  private ui: UiControls;
  private handTracker = new HandTracker();
  private gestureMapper = new GestureMapper();
  private audioEngine = new AudioEngine();

  private scale: ScaleName = 'minorPentatonic';
  private rootMidi = noteNameToMidi('C', 3);

  private running = false;
  // Blocks the per-frame tracking-status update (below) from immediately
  // overwriting a "Loading…" message — that loop runs every frame and
  // would otherwise stomp it within one frame of it being shown. Used for
  // both engine switches and backing-track loads.
  private statusBusy = false;
  private lastFrameTime = performance.now();
  private fps = 0;
  private lastAnyHandSeenAt = performance.now();
  private fatalError = false;

  // Recording
  private recordCanvas: HTMLCanvasElement;
  private recordHud: HudRenderer;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];

  constructor(root: HTMLElement) {
    this.video = document.getElementById('camera') as HTMLVideoElement;
    this.canvas = document.getElementById('overlay') as HTMLCanvasElement;
    this.hud = new HudRenderer(this.canvas);
    this.hudTextCanvas = document.getElementById('hud-text') as HTMLCanvasElement;
    this.hudText = new HudRenderer(this.hudTextCanvas);

    this.recordCanvas = document.createElement('canvas');
    this.recordHud = new HudRenderer(this.recordCanvas);

    this.ui = new UiControls(root, {
      onScaleChange: (scale) => (this.scale = scale),
      onRootChange: (note, octave) => (this.rootMidi = noteNameToMidi(note, octave)),
      onEngineChange: (engine) => void this.switchEngine(engine as EngineType),
      onFilterTypeChange: (type) => this.audioEngine.setFilterType(type as FilterType),
      onReverbChange: (mix) => this.audioEngine.setReverbMix(mix),
      onDelayChange: (mix) => this.audioEngine.setDelayMix(mix),
      onChorusChange: (mix) => this.audioEngine.setChorusMix(mix),
      onSustainChange: (value) => this.audioEngine.setSustain(value),
      onBackingFileSelected: (file) => void this.loadBackingTrack(file),
      onBackingToggle: () => this.ui.setBackingPlaying(this.audioEngine.toggleBackingTrackPlayback()),
      onBackingVolumeChange: (value) => this.audioEngine.setBackingVolume(value),
      onRecordToggle: () => this.toggleRecording(),
      onDismissOnboarding: () => void this.bootstrap(),
    });

    if (!isBrowserSupported()) {
      this.fatalError = true;
      this.ui.showStatus(
        "This browser doesn't support the camera and audio features Air-Synth needs. Try a recent Chrome, Edge, or Safari.",
        'error',
      );
    }
  }

  private async bootstrap(): Promise<void> {
    if (this.fatalError || this.running) return;
    this.ui.hideStatus();

    try {
      // Audio must start first, before anything else async: mobile Safari
      // only unlocks AudioContext when resume() happens synchronously-ish
      // within the click's gesture window. Awaiting the camera permission
      // prompt (which can take an arbitrary number of seconds) before
      // starting audio breaks that association on iOS, leaving playback
      // silently locked even though tracking and video work fine.
      const audioStart = this.audioEngine.start();

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      this.video.srcObject = stream;
      await this.video.play();
      await this.waitForVideoDimensions();

      this.canvas.width = this.video.videoWidth;
      this.canvas.height = this.video.videoHeight;
      this.hud.resize(this.canvas.width, this.canvas.height);
      this.hudTextCanvas.width = this.video.videoWidth;
      this.hudTextCanvas.height = this.video.videoHeight;
      this.hudText.resize(this.hudTextCanvas.width, this.hudTextCanvas.height);
      this.recordCanvas.width = this.video.videoWidth;
      this.recordCanvas.height = this.video.videoHeight;
      this.recordHud.resize(this.recordCanvas.width, this.recordCanvas.height);

      await Promise.all([this.handTracker.init(), audioStart]);

      this.running = true;
      this.lastAnyHandSeenAt = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    } catch (err) {
      this.handleBootstrapError(err);
    }
  }

  private waitForVideoDimensions(): Promise<void> {
    if (this.video.videoWidth > 0) return Promise.resolve();
    return new Promise((resolve) => {
      this.video.addEventListener('loadedmetadata', () => resolve(), { once: true });
    });
  }

  private async switchEngine(engine: EngineType): Promise<void> {
    // Loading karplus/wavetable the first time fetches and compiles a
    // worklet module and builds 4 fresh voices, which can take over a
    // second — noteOn() is guarded against firing mid-switch, but without
    // this status message a pinch that lands in that window just produces
    // silence with no indication why.
    this.statusBusy = true;
    this.ui.showStatus(`Loading ${ENGINE_LABELS[engine]}…`, 'info');
    try {
      await this.audioEngine.setEngine(engine);
      this.ui.hideStatus();
    } catch {
      this.ui.showStatus(`Couldn't load the ${ENGINE_LABELS[engine]} engine — staying on the current one.`, 'error');
    } finally {
      this.statusBusy = false;
    }
  }

  private async loadBackingTrack(file: File): Promise<void> {
    this.statusBusy = true;
    this.ui.showStatus(`Loading "${file.name}"…`, 'info');
    try {
      await this.audioEngine.loadBackingTrack(file);
      this.ui.hideStatus();
      this.ui.setBackingTrackReady(file.name);
      this.ui.setBackingPlaying(true);
    } catch {
      this.ui.showStatus(`Couldn't load "${file.name}" — is it a supported audio format?`, 'error');
    } finally {
      this.statusBusy = false;
    }
  }

  private handleBootstrapError(err: unknown): void {
    const name = err instanceof DOMException ? err.name : '';
    let message = "Couldn't start Air-Synth. Please try again.";
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      message = 'Camera access was denied. Allow camera permission for this site in your browser settings, then reload.';
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      message = 'No camera was found on this device.';
    } else if (name === 'NotReadableError') {
      message = 'The camera is already in use by another application.';
    }
    this.ui.showStatus(message, 'error');
  }

  private loop(nowMs: number): void {
    requestAnimationFrame((t) => this.loop(t));
    if (!this.running) return;

    const dt = nowMs - this.lastFrameTime;
    this.lastFrameTime = nowMs;
    if (dt > 0) this.fps += (1000 / dt - this.fps) * 0.1;

    const frame = this.handTracker.detect(this.video, nowMs);
    const controls = this.gestureMapper.update(frame.hands, nowMs, { scale: this.scale, rootMidi: this.rootMidi });

    this.applyAudio(controls);
    this.updateTrackingStatus(frame.hands, nowMs);
    this.renderOverlays(frame.hands, controls);
  }

  private applyAudio(controls: ControlState): void {
    if (controls.note.justTriggered) {
      this.audioEngine.noteOn(controls.note.midi, controls.note.velocity);
      this.ui.dismissOnboarding();
    } else if (controls.note.active) {
      this.audioEngine.glideTo(controls.note.midi);
    }
    if (controls.note.justReleased) {
      this.audioEngine.noteOff();
    }

    this.audioEngine.setFilter(controls.timbre.cutoffHz, controls.timbre.resonanceQ);
    this.audioEngine.setPan(controls.note.pan);
    this.audioEngine.setMuted(controls.timbre.muted);
  }

  private updateTrackingStatus(hands: TrackedHand[], nowMs: number): void {
    if (this.fatalError || this.statusBusy) return;
    if (hands.length > 0) this.lastAnyHandSeenAt = nowMs;

    const silentFor = nowMs - this.lastAnyHandSeenAt;
    if (silentFor > NO_HAND_WARNING_MS) {
      this.ui.showStatus('No hands detected — step into frame, with good lighting on your hands.', 'info');
    } else {
      this.ui.hideStatus();
    }
  }

  private renderOverlays(hands: TrackedHand[], controls: ControlState): void {
    const drawInfo: HandDrawInfo[] = hands.map((h) => ({
      landmarks: h.landmarks,
      active: h.hand === 'right' ? controls.note.active : controls.timbre.muted,
    }));

    const hudData = {
      fps: this.fps,
      noteName: controls.note.noteName,
      noteActive: controls.note.active,
      cutoffHz: controls.timbre.cutoffHz,
      scaleLabel: SCALES[this.scale].label,
      scaleNotes: scaleNoteNames(this.rootMidi, this.scale).join(' '),
      engineLabel: this.audioEngine.currentEngine,
      rightHandPresent: controls.rightHandPresent,
      leftHandPresent: controls.leftHandPresent,
      muted: controls.timbre.muted,
    };

    const guide = pitchGuide(this.rootMidi, this.scale);

    this.hud.renderScene(drawInfo, guide);
    this.hudText.renderReadouts(hudData, guide);

    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
      const ctx = this.recordCanvas.getContext('2d')!;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.translate(this.recordCanvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(this.video, 0, 0, this.recordCanvas.width, this.recordCanvas.height);
      // Skeleton drawn while still flipped, so it lines up with the mirrored
      // video underneath it; restore to identity transform before the text
      // readouts so they come out legible rather than backwards.
      this.recordHud.renderScene(drawInfo, guide, { clear: false });
      ctx.restore();
      this.recordHud.renderReadouts(hudData, guide, { clear: false });
    }
  }

  private toggleRecording(): void {
    if (!this.running) return;
    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
      this.mediaRecorder.stop();
      return;
    }
    this.startRecording();
  }

  private startRecording(): void {
    const videoStream = this.recordCanvas.captureStream(30);
    const audioStream = this.audioEngine.getRecordingDestinationStream();
    const combined = new MediaStream([...videoStream.getVideoTracks(), ...audioStream.getAudioTracks()]);

    const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
    this.mediaRecorder = new MediaRecorder(combined, mimeType ? { mimeType } : undefined);
    this.recordedChunks = [];

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.recordedChunks.push(e.data);
    };
    this.mediaRecorder.onstop = () => this.saveRecording();
    this.mediaRecorder.start();
    this.ui.setRecording(true);
  }

  private saveRecording(): void {
    const blob = new Blob(this.recordedChunks, { type: 'video/webm' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `air-synth-${new Date().toISOString().replace(/[:.]/g, '-')}.webm`;
    a.click();
    URL.revokeObjectURL(url);
    this.ui.setRecording(false);
  }
}

const appRoot = document.getElementById('app');
if (appRoot) new App(appRoot);
