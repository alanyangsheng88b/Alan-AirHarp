import {clampWidth} from './player-controls.ts';
import { HarpModel, distance, type LightString, type Vec2 } from './geometry.ts';

export type Endpoint = 'a' | 'b' | 'both';
export type StringSnapshot = LightString[];
const clone = (strings: readonly LightString[]): StringSnapshot =>
  strings.map(s => ({ ...s, a: { ...s.a }, b: { ...s.b } }));
const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value));

/** One shared, side-effect-free data model for pointer and camera editing.
 * Record one undo snapshot per gesture (not one per animation frame). */
export class StringEditor {
  private past: StringSnapshot[] = [];
  private future: StringSnapshot[] = [];
  private gestureStart: StringSnapshot | null = null;
  readonly model: HarpModel;
  constructor(model: HarpModel) { this.model = model; }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
  begin(): void { if (!this.gestureStart) this.gestureStart = clone(this.model.strings); }
  end(): void {
    if (!this.gestureStart) return;
    if (JSON.stringify(this.gestureStart) !== JSON.stringify(this.model.strings))
      this.record(this.gestureStart);
    this.gestureStart = null;
  }
  cancel(): void {
    if (!this.gestureStart) return;
    this.model.restore(this.gestureStart);
    this.gestureStart = null;
  }
  private record(before: StringSnapshot): void {
    this.past.push(before);
    if (this.past.length > 70) this.past.shift();
    this.future = [];
  }
  perform(change: () => void): void {
    const before = clone(this.model.strings);
    change();
    if (JSON.stringify(before) !== JSON.stringify(this.model.strings)) this.record(before);
  }
  undo(): boolean {
    this.cancel();
    const before = this.past.pop();
    if (!before) return false;
    this.future.push(clone(this.model.strings));
    this.model.restore(before);
    return true;
  }
  redo(): boolean {
    this.cancel();
    const next = this.future.pop();
    if (!next) return false;
    this.past.push(clone(this.model.strings));
    this.model.restore(next);
    return true;
  }
  find(id: number): LightString | undefined { return this.model.strings.find(s => s.id === id); }
  move(id: number, delta: Vec2, endpoint: Endpoint = 'both'): boolean {
    const s = this.find(id);
    if (!s || s.locked) return false;
    const translate = (p: Vec2): Vec2 =>
      ({ x: clamp(p.x + delta.x, 0, 1), y: clamp(p.y + delta.y, 0, 1) });
    const a = endpoint !== 'b' ? translate(s.a) : s.a;
    const b = endpoint !== 'a' ? translate(s.b) : s.b;
    if (distance(a, b) < 0.06) return false;
    s.a = a; s.b = b;
    return true;
  }
  set(id: number, patch: Partial<Pick<LightString, 'midi' | 'volume' | 'color' | 'sustain' | 'locked' | 'width'>>): void {
    const s = this.find(id);
    if (!s) return;
    if (patch.midi !== undefined) {s.midi = clamp(Math.round(patch.midi), 24, 108);s.manualMidi=true;}
    if (patch.volume !== undefined) s.volume = clamp(patch.volume, 0, 1);
    if (patch.color !== undefined) s.color = clamp(patch.color, 0, 1);
    if (patch.sustain !== undefined) s.sustain = clamp(patch.sustain, 0.1, 3);
    if (patch.width !== undefined) s.width = clampWidth(patch.width);
    if (patch.locked !== undefined) s.locked = patch.locked;
  }
  duplicate(id: number, now = performance.now()): LightString | null {
    const s = this.find(id);
    if (!s) return null;
    const offset = { x: 0, y: 0.045 };
    const result = this.model.add(
      { x: Math.min(1, s.a.x + offset.x), y: Math.min(1, s.a.y + offset.y) },
      { x: Math.min(1, s.b.x + offset.x), y: Math.min(1, s.b.y + offset.y) },
      s.midi, now
    );
    if (result) {result.manualMidi=s.manualMidi;result.width=s.width;this.set(result.id, { volume: s.volume, sustain: s.sustain, color: s.color });}
    return result;
  }
}
