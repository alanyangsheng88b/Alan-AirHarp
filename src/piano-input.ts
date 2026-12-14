/** Shared by keycaps, keyboard events and unit tests; no DOM or sound clock. */
export const pianoCodes=['KeyA','KeyW','KeyS','KeyE','KeyD','KeyF','KeyT','KeyG','KeyY','KeyH','KeyU','KeyJ','KeyK','KeyO','KeyL','KeyP','Semicolon'] as const;
const labels='AWS EDFTGYHUJKOLP;'.replaceAll(' ','');
export function pianoTyping(low:number,high:number){
 // Prefer middle C when the selected range includes it; otherwise use its
 // first fully visible C (or the first visible note in a partial octave).
 const firstC=Math.ceil(low/12)*12;
 const base=low<=60&&high>=60?60:firstC<=high?firstC:low;
 return pianoCodes.map((code,i)=>({code,label:labels[i],midi:base+i})).filter(k=>k.midi<=high);
}
export function pianoVelocity(pointerType:string,pressure:number){
 // Most touchscreens report a fixed 0.5; don't mistake it for force.
 return pointerType==='pen'&&Number.isFinite(pressure)&&pressure>0?Math.max(.06,Math.min(1,pressure)):.75;
}
export type PendingPianoInput={tapped:boolean};
export function releasePianoTime(now:number,attack:number,natural=true){
 return natural?Math.max(now,attack+.025):now;
}

/** Waiting on a chord freezes judging at the same onset as the display. */
export function practiceWaitPosition(notes:readonly {at:number}[],matched:ReadonlySet<number>,position:number){
 return notes.find((note,i)=>note.at<=position&&!matched.has(i))?.at??position;
}
