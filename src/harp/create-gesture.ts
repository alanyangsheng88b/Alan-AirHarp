import type { Vec2 } from './geometry';

export type GestureHandId = 'left' | 'right';
export type GestureInput = { id: GestureHandId; point: Vec2; pinched: boolean };
export type StringDraft = { a: Vec2; b: Vec2 };
export type GestureCreationResult = { draft: StringDraft | null; commits: StringDraft[]; released: GestureHandId[] };
type Pending = StringDraft & { missingSince: number | null };
const clone = (p: Vec2): Vec2 => ({ x: p.x, y: p.y });

/** Transitions from pinch preview to durable string.
 * A single temporarily missing MediaPipe hand does not destroy its draft.
 * Release of an observed pinch commits immediately; tracking loss commits
 * the last valid endpoints after a short grace period.
 */
export class PinchStringCreator {
  private singles = new Map<GestureHandId, Pending>();
  private pair: Pending | null = null;
  private readonly lostGraceMs: number;
  constructor(lostGraceMs = 180) { this.lostGraceMs = lostGraceMs; }
  reset(): void { this.singles.clear(); this.pair = null; }
  update(hands: GestureInput[], now: number): GestureCreationResult {
    const empty = (): GestureCreationResult => ({ draft: null, commits: [], released: [] });
    const seen = new Map<GestureHandId, GestureInput>(hands.map(h => [h.id,h]));
    const left = seen.get('left'), right = seen.get('right');

    if (left?.pinched && right?.pinched) {
      this.singles.clear();
      this.pair = { a: clone(left.point), b: clone(right.point), missingSince: null };
      return { ...empty(), draft: { a: this.pair.a, b: this.pair.b } };
    }

    if (this.pair) {
      const released = hands.some(h => !h.pinched);
      if (released) {
        const committed = { a: clone(this.pair.a), b: clone(this.pair.b) };
        this.pair = null;
        this.singles.clear();
        return { draft: null, commits: [committed], released: ['left','right'] };
      }
      if (this.pair.missingSince === null) this.pair.missingSince = now;
      if (now - this.pair.missingSince >= this.lostGraceMs) {
        const committed = { a: clone(this.pair.a), b: clone(this.pair.b) };
        this.pair = null;
        return { draft: null, commits: [committed], released: ['left','right'] };
      }
      return { ...empty(), draft: { a: this.pair.a, b: this.pair.b } };
    }

    const result = empty();
    for (const hand of hands) {
      const old = this.singles.get(hand.id);
      if (hand.pinched) {
        if (!old) this.singles.set(hand.id, { a: clone(hand.point), b: clone(hand.point), missingSince: null });
        else { old.b = clone(hand.point); old.missingSince = null; }
      } else if (old) {
        result.commits.push({ a: clone(old.a), b: clone(old.b) });
        result.released.push(hand.id);
        this.singles.delete(hand.id);
      }
    }
    for (const [id, state] of this.singles) {
      if (seen.has(id)) continue;
      if (state.missingSince === null) state.missingSince = now;
      if (now - state.missingSince >= this.lostGraceMs) {
        result.commits.push({ a: clone(state.a), b: clone(state.b) });
        result.released.push(id);
        this.singles.delete(id);
      }
    }
    const active = this.singles.values().next().value as Pending | undefined;
    result.draft = active ? { a: active.a, b: active.b } : null;
    return result;
  }
}
