// Match the middle MCP in normalized image space, before per-instrument
// projection. Keep only the palm location and its timestamp, never an image.
type Point = {x:number; y:number};
type Observation = {id:string; score:number; landmarks:readonly (Point & {z:number})[]};
export type PalmTrack = {at:number; palm:Point};
export const observationGapMs = 180;

export function usableObservation(h: Observation): boolean {
  if (!Number.isFinite(h.score) || h.score < .5 || h.landmarks.length !== 21) return false;
  for (const p of h.landmarks) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return false;
  }
  return true;
}

const distance = (a: Point, b: Point) => Math.hypot(a.x-b.x, a.y-b.y);
const recent = (track: PalmTrack | undefined, now: number): track is PalmTrack =>
  !!track && now >= track.at && now - track.at <= observationGapMs;

/** The camera and direct landmark replay must make the same ownership decision.
 * Never extrapolate missing fingers, wait for another frame or mutate inputs. */
export function selectHands<T extends Observation>(
  candidates: readonly T[], tracks: ReadonlyMap<string, PalmTrack>, now: number,
): Map<string,T> {
  const selected = new Map<string,T>();
  const left = tracks.get('left'), right = tracks.get('right');
  if (candidates.length && candidates.length <= 2 && recent(left, now) && recent(right, now) &&
      candidates.every(h => h.id === 'left' || h.id === 'right')) {
    // Non-overlapping gates. If a palm is obscured, still match the visible
    // one to its own owner. Ambiguous crossings fall back to the classifier.
    const gate = Math.min(.14, distance(left.palm, right.palm) * .4);
    const l = candidates.find(h => distance(h.landmarks[9], left.palm) < gate);
    const r = candidates.find(h => distance(h.landmarks[9], right.palm) < gate);
    if (candidates.length === 1 ? l || r : l && r) {
      if (l) selected.set('left', l.id === 'left' ? l : {...l, id:'left'});
      if (r) selected.set('right', r.id === 'right' ? r : {...r, id:'right'});
      return selected;
    }
  }

  // With no unique assignment, do not invent a second hand. Prefer the
  // continuing palm over a duplicate; use classification score on cold start.
  for (const h of candidates) {
    const other = selected.get(h.id);
    if (other) {
      const track = tracks.get(h.id);
      if (recent(track, now)) {
        if (distance(track.palm, other.landmarks[9]) <= distance(track.palm, h.landmarks[9])) continue;
      } else if (other.score >= h.score) continue;
    }
    selected.set(h.id,h);
  }
  return selected;
}
