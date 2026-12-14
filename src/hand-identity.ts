// Match the middle MCP in normalized image space, before per-instrument
// projection. Keep location, time and one displacement, never a camera image.
type Point = {x:number; y:number};
type Observation = {id:string; score:number; landmarks:readonly (Point & {z:number})[]};
export type PalmTrack = {at:number; palm:Point; motion?:Point & {ms:number}};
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

/** Keep a single measured displacement, not a trail of frames. Large jumps
 * or stale samples cannot steer the next association. */
export function rememberPalm(track: PalmTrack, point: Point, now: number) {
  const x = point.x - track.palm.x, y = point.y - track.palm.y, ms = now - track.at;
  const span2 = x*x + y*y;
  track.motion = ms >= 8 && ms <= observationGapMs && span2 >= .015**2 && span2 <= .2**2
    ? {x,y,ms} : undefined;
  track.palm = {x:point.x,y:point.y};
  track.at = now;
}

// Only used when the ordinary disjoint position gates fail. A short, bounded
// continuation of palm movement can identify the *observed* hand after a skip;
// it is never used as a finger, press location, or replacement video frame.
function expectedPalm(track: PalmTrack, now: number): Point {
  const m = track.motion, p = track.palm;
  if (!m) return p;
  const scale = Math.min(1.5, (now-track.at)/m.ms, .12/Math.hypot(m.x,m.y));
  return {x:p.x + m.x*scale, y:p.y + m.y*scale};
}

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
    let l = candidates.find(h => distance(h.landmarks[9], left.palm) < gate);
    let r = candidates.find(h => distance(h.landmarks[9], right.palm) < gate);
    const incomplete = candidates.length === 1 ? !l && !r : !l || !r;
    if (incomplete && (left.motion || right.motion)) {
      const a = expectedPalm(left, now), b = expectedPalm(right, now);
      const apart = distance(a,b);
      const sameOrder = (b.x-a.x)*(right.palm.x-left.palm.x) + (b.y-a.y)*(right.palm.y-left.palm.y) > 0;
      if (sameOrder && apart >= .18) {
        const tolerance = Math.min(.1, apart * .35);
        if (!l && left.motion) l = candidates.find(h => h !== r && distance(h.landmarks[9],a) < tolerance);
        if (!r && right.motion) r = candidates.find(h => h !== l && distance(h.landmarks[9],b) < tolerance);
      }
    }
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
