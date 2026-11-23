import type { Vec2 } from './geometry';

export type GestureHandId = 'left' | 'right';
export type GestureInput = { id: GestureHandId; point: Vec2; pinched: boolean };
export type StringDraft = { a: Vec2; b: Vec2 };
export type GesturePhase = 'IDLE' | 'PINCH_START' | 'DRAGGING' | 'RELEASE' | 'COMMITTED';
export type GestureCreationResult = {
  draft: StringDraft | null; commits: StringDraft[]; released: GestureHandId[];
  phase: GesturePhase; cancelled?: 'tracking-lost';
};
type Pending = StringDraft & { missingSince: number | null; startedAt: number };
const clone = (p: Vec2): Vec2 => ({ x: p.x, y: p.y });
const asDraft = (p: Pending): StringDraft => ({ a: clone(p.a), b: clone(p.b) });
const empty = (): GestureCreationResult => ({ draft: null, commits: [], released: [], phase: 'IDLE' });

/** IDLE > PINCH_START > DRAGGING > RELEASE > COMMITTED.
 * Unobserved tracking loss is NEVER interpreted as the user releasing.
 * A short dropout preserves endpoints; a long dropout cancels. */
export class PinchStringCreator {
  private singles = new Map<GestureHandId, Pending>();
  private pair: Pending | null = null;
  private blocked = new Set<GestureHandId>();
  private readonly lostGraceMs: number;
  constructor(lostGraceMs = 900) { this.lostGraceMs = lostGraceMs; }
  reset(): void { this.singles.clear(); this.pair = null; this.blocked.clear(); }
  get phase(): GesturePhase { return this.pair || this.singles.size ? 'DRAGGING' : 'IDLE'; }
  update(hands: GestureInput[], now: number): GestureCreationResult {
    const seen = new Map<GestureHandId, GestureInput>(hands.map(h => [h.id, h]));
    const left = seen.get('left'), right = seen.get('right');
    for (const hand of hands) if (!hand.pinched) this.blocked.delete(hand.id);

    if (this.pair) {
      if ((left && !left.pinched) || (right && !right.pinched)) {
        const draft = asDraft(this.pair);
        this.pair = null; this.singles.clear();
        this.blocked.add('left'); this.blocked.add('right');
        return { ...empty(), commits: [draft], released: ['left', 'right'], phase: 'COMMITTED' };
      }
      if (left?.pinched) this.pair.a = clone(left.point);
      if (right?.pinched) this.pair.b = clone(right.point);
      if (left?.pinched && right?.pinched) this.pair.missingSince = null;
      else if (this.pair.missingSince === null) this.pair.missingSince = now;
      if (this.pair.missingSince !== null && now - this.pair.missingSince > this.lostGraceMs) {
        this.pair = null; this.blocked.add('left'); this.blocked.add('right');
        return { ...empty(), cancelled: 'tracking-lost' };
      }
      return { ...empty(), draft: asDraft(this.pair), phase: 'DRAGGING' };
    }

    if (left?.pinched && right?.pinched && !this.blocked.has('left') && !this.blocked.has('right')) {
      this.singles.clear();
      this.pair = { a: clone(left.point), b: clone(right.point), missingSince: null, startedAt: now };
      return { ...empty(), draft: asDraft(this.pair), phase: 'PINCH_START' };
    }

    const result = empty();
    for (const hand of hands) {
      const old = this.singles.get(hand.id);
      if (hand.pinched && !this.blocked.has(hand.id)) {
        if (!old) {
          this.singles.set(hand.id, { a: clone(hand.point), b: clone(hand.point), missingSince: null, startedAt: now });
          result.phase = 'PINCH_START';
        } else { old.b = clone(hand.point); old.missingSince = null; result.phase = 'DRAGGING'; }
      } else if (!hand.pinched && old) {
        result.commits.push(asDraft(old)); result.released.push(hand.id);
        this.singles.delete(hand.id); result.phase = 'COMMITTED';
      }
    }
    for (const [id, pending] of this.singles) {
      if (seen.has(id)) continue;
      if (pending.missingSince === null) pending.missingSince = now;
      if (now - pending.missingSince > this.lostGraceMs) {
        this.singles.delete(id); this.blocked.add(id); result.cancelled = 'tracking-lost';
      }
    }
    const current = this.singles.values().next().value as Pending | undefined;
    result.draft = current ? asDraft(current) : null;
    if (result.phase === 'IDLE' && current) result.phase = 'DRAGGING';
    return result;
  }
}
