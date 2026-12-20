import type {GestureHand} from './gesture-piano.ts';

const minFrames = 5, minDuration = 120, maxGap = 145, drift = .028;

/** Reject whole-hand drift and single-finger presses; use a median to ignore small jitter. */
export class PianoCalibration {
  private samples: {at:number; hands:GestureHand[]}[] = [];
  reset() { this.samples = []; }
  sample(hands: readonly GestureHand[], at:number): {count:number; neutral?:GestureHand[]} {
    if (!hands.length || !Number.isFinite(at)) { this.reset(); return {count:0}; }
    const copy = hands.map(h => ({...h,landmarks:h.landmarks.map(p=>({...p}))})).sort((a,b)=>a.id.localeCompare(b.id));
    const first = this.samples[0], last = this.samples.at(-1);
    if (last && at<=last.at) return {count:Math.min(this.samples.length,minFrames)};
    if (first && last && (at-last.at>maxGap || first.hands.length!==copy.length ||
      copy.some((h,i)=>h.id!==first.hands[i].id || h.landmarks.some((p,j)=>{
        const base=first.hands[i].landmarks[j];
        return Math.hypot(p.x-base.x,p.y-base.y,p.z-base.z)>drift;
      })))) this.reset();
    this.samples.push({at,hands:copy});
    // Bounded even if a virtual camera delivers many samples in 120 ms.
    if (this.samples.length>20) this.samples.splice(1,1);
    if (this.samples.length<minFrames || at-this.samples[0].at<minDuration) return {count:Math.min(this.samples.length,minFrames)};
    const median=(xs:number[])=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];
    const neutral=copy.map((h,i)=>({...h,landmarks:h.landmarks.map((_,j)=>({
      x:median(this.samples.map(f=>f.hands[i].landmarks[j].x)),
      y:median(this.samples.map(f=>f.hands[i].landmarks[j].y)),
      z:median(this.samples.map(f=>f.hands[i].landmarks[j].z)),
    }))}));
    this.reset();
    return {count:minFrames,neutral};
  }
}
