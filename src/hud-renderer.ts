import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { PitchGuideEntry } from './gesture-mapping';

const ACCENT = '#ff6a1a';
const LINE = 'rgba(255,255,255,0.55)';
const LINE_DIM = 'rgba(255,255,255,0.18)';
const DOT = 'rgba(255,255,255,0.85)';
const FONT = '12px "IBM Plex Mono", "SFMono-Regular", monospace';
const FONT_LARGE = '20px "IBM Plex Mono", "SFMono-Regular", monospace';

// MediaPipe Hands topology: pairs of landmark indices that form the skeleton.
const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export interface HudReadout {
  fps: number;
  noteName: string;
  noteActive: boolean;
  cutoffHz: number;
  scaleLabel: string;
  scaleNotes: string;
  engineLabel: string;
  rightHandPresent: boolean;
  leftHandPresent: boolean;
  muted: boolean;
}

export interface HandDrawInfo {
  landmarks: NormalizedLandmark[];
  active: boolean; // true = melody hand with pinch closed, or muting fist
}

/**
 * Two drawing surfaces, deliberately kept separate: `renderScene` (grid,
 * viewfinder corners, hand skeleton) is meant for a canvas that lives inside
 * the CSS-mirrored video container, so the skeleton lines up spatially with
 * the selfie-mirrored feed. `renderReadouts` (the corner text — FPS, note
 * name, cutoff...) is meant for a canvas OUTSIDE that mirrored container:
 * text drawn inside the mirror would render backwards.
 */
export class HudRenderer {
  private ctx: CanvasRenderingContext2D;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    this.ctx = ctx;
  }

  resize(width: number, height: number): void {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  renderScene(hands: HandDrawInfo[], pitchGuide: PitchGuideEntry[], options: { clear?: boolean } = {}): void {
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;
    if (options.clear !== false) ctx.clearRect(0, 0, w, h);

    this.drawGrid(w, h, pitchGuide);
    this.drawViewfinderCorners(w, h);
    for (const hand of hands) this.drawSkeleton(hand, w, h);
  }

  renderReadouts(hud: HudReadout, pitchGuide: PitchGuideEntry[], options: { clear?: boolean } = {}): void {
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;
    if (options.clear !== false) ctx.clearRect(0, 0, w, h);
    this.drawHud(w, h, hud);
    // Drawn here, not on the mirrored skeleton canvas, for the same reason
    // the rest of the HUD text is: labels need to stay legible. The lines
    // these labels sit on are drawn as part of the grid itself in
    // renderScene, so the guide reads as "this is the grid" rather than a
    // separate ruler bolted onto a corner.
    this.drawPitchGuideLabels(pitchGuide, w, h);
  }

  private drawPitchGuideLabels(guide: PitchGuideEntry[], w: number, h: number): void {
    if (guide.length === 0) return;
    const ctx = this.ctx;
    const margin = 10;
    // Scales up a bit with frame resolution, but with a floor big enough to
    // actually read at a glance against a busy, moving video background —
    // the previous 11px was too small to make out.
    const fontSize = Math.max(16, Math.round(h * 0.024));
    ctx.font = `700 ${fontSize}px "IBM Plex Mono", "SFMono-Regular", monospace`;
    ctx.textBaseline = 'middle';
    for (const entry of guide) {
      const y = entry.y * h;
      const color = entry.isRoot ? ACCENT : '#ffffff';
      this.chipLabel(entry.noteName, margin, y, 'left', color);
      this.chipLabel(entry.noteName, w - margin, y, 'right', color);
    }
  }

  /** A solid backing plate behind each label — legibility against arbitrary
   * webcam footage needs real contrast, not just a bigger font. */
  private chipLabel(text: string, x: number, y: number, align: 'left' | 'right' | 'center', color: string): void {
    const ctx = this.ctx;
    ctx.textAlign = align;
    const metrics = ctx.measureText(text);
    const padX = 6;
    const padY = 4;
    const textHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
    const boxW = metrics.width + padX * 2;
    const boxH = textHeight + padY * 2;
    const boxX = align === 'left' ? x - padX : align === 'right' ? x - boxW + padX : x - boxW / 2;
    ctx.fillStyle = 'rgba(8,8,8,0.72)';
    ctx.fillRect(boxX, y - boxH / 2, boxW, boxH);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  /** Horizontal lines sit exactly at each scale degree's Y position instead
   * of a uniform grid — this IS the "where do I put my hand" guide, spanning
   * the whole frame rather than a small ruler, and it's what's actually
   * playable rather than an arbitrary reference grid. Root-note rows (the
   * octave landmarks) get a faint accent tint so the ear/eye has a home base. */
  private drawGrid(w: number, h: number, pitchGuide: PitchGuideEntry[]): void {
    const ctx = this.ctx;
    const cols = 12;

    ctx.strokeStyle = LINE_DIM;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < cols; i++) {
      const x = (w / cols) * i;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    ctx.stroke();

    for (const entry of pitchGuide) {
      const y = entry.y * h;
      ctx.strokeStyle = entry.isRoot ? 'rgba(255,106,26,0.45)' : 'rgba(255,255,255,0.3)';
      ctx.lineWidth = entry.isRoot ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  }

  private drawViewfinderCorners(w: number, h: number): void {
    const ctx = this.ctx;
    const len = Math.min(w, h) * 0.05;
    const margin = 18;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 2;
    const corners: [number, number, number, number][] = [
      [margin, margin, 1, 1],
      [w - margin, margin, -1, 1],
      [margin, h - margin, 1, -1],
      [w - margin, h - margin, -1, -1],
    ];
    for (const [x, y, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x, y + len * dy);
      ctx.lineTo(x, y);
      ctx.lineTo(x + len * dx, y);
      ctx.stroke();
    }
  }

  private drawSkeleton(hand: HandDrawInfo, w: number, h: number): void {
    const ctx = this.ctx;
    const { landmarks, active } = hand;
    ctx.strokeStyle = active ? ACCENT : LINE;
    ctx.lineWidth = active ? 2.5 : 1.5;
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = landmarks[a];
      const pb = landmarks[b];
      ctx.moveTo(pa.x * w, pa.y * h);
      ctx.lineTo(pb.x * w, pb.y * h);
    }
    ctx.stroke();

    ctx.fillStyle = active ? ACCENT : DOT;
    for (const lm of landmarks) {
      ctx.beginPath();
      ctx.arc(lm.x * w, lm.y * h, active ? 3.2 : 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawHud(w: number, h: number, hud: HudReadout): void {
    const ctx = this.ctx;
    ctx.font = FONT;
    ctx.textBaseline = 'top';
    const pad = 24;
    const lineHeight = 16;

    // top-left: transport / tracking status
    this.textBlock(
      pad,
      pad,
      lineHeight,
      [
        `FPS ${hud.fps.toFixed(0)}`,
        `R.HAND ${hud.rightHandPresent ? 'LOCK' : '----'}`,
        `L.HAND ${hud.leftHandPresent ? 'LOCK' : '----'}`,
      ],
      'left',
    );

    // top-right: patch info + the notes actually available to play
    this.textBlock(
      w - pad,
      pad,
      lineHeight,
      [hud.engineLabel.toUpperCase(), hud.scaleLabel.toUpperCase(), hud.scaleNotes],
      'right',
    );

    // bottom-left: current note
    const noteColor = hud.noteActive ? ACCENT : 'rgba(255,255,255,0.75)';
    ctx.fillStyle = noteColor;
    ctx.font = FONT_LARGE;
    ctx.textAlign = 'left';
    ctx.fillText(hud.noteActive ? hud.noteName : '--', pad, h - pad - 22);

    // bottom-right: cutoff readout + mute state
    ctx.font = FONT;
    this.textBlock(
      w - pad,
      h - pad - lineHeight * (hud.muted ? 2 : 1),
      lineHeight,
      [...(hud.muted ? ['MUTE'] : []), `CUTOFF ${Math.round(hud.cutoffHz)}Hz`],
      'right',
    );

    // top-center: broadcast-style credit. Was bottom-center, which on mobile
    // sits directly under the controls panel — that panel spans the full
    // width there (unlike its corner placement on desktop) and covered it
    // completely. Top-center, below the corner readouts, stays clear of the
    // panel on every screen size. Was also 10px at 40% opacity with no
    // backing — unreadable on a phone and barely visible on desktop — so
    // it's now sized like the pitch guide labels, on the same solid chip
    // for contrast against arbitrary video content.
    const creditFontSize = Math.max(15, Math.round(h * 0.022));
    ctx.font = `700 ${creditFontSize}px "IBM Plex Mono", "SFMono-Regular", monospace`;
    ctx.textBaseline = 'middle';
    this.chipLabel('AIR-SYNTH · FLAVIA GAGLIO', w / 2, pad + 3 * lineHeight + 20, 'center', ACCENT);
  }

  private textBlock(x: number, y: number, lineHeight: number, lines: string[], align: 'left' | 'right'): void {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.textAlign = align;
    lines.forEach((line, i) => ctx.fillText(line, x, y + i * lineHeight));
  }
}
