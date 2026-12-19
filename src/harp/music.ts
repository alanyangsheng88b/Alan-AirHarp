export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export type ChordKind = 'major' | 'minor' | 'dom7' | 'maj7' | 'min7';
export type ArpDirection = 'up' | 'down' | 'updown' | 'random';
export const CHORDS: Record<ChordKind, readonly number[]> = {
  major: [0, 4, 7], minor: [0, 3, 7], dom7: [0, 4, 7, 10],
  maj7: [0, 4, 7, 11], min7: [0, 3, 7, 10],
};
export const midiName = (midi: number): string =>
  NOTE_NAMES[((Math.round(midi) % 12) + 12) % 12] + (Math.floor(Math.round(midi) / 12) - 1);
export function snapToScale(midi: number, rootMidi: number, intervals: readonly number[]): number {
  const options: number[] = [];
  for (let oct = -8; oct <= 8; oct++)
    for (const degree of intervals) options.push(rootMidi + oct * 12 + degree);
  options.sort((a,b) => Math.abs(a - midi) - Math.abs(b - midi) || a - b);
  return Math.max(24, Math.min(108, options[0] ?? midi));
}
export function chordNotes(root: number, kind: ChordKind): number[] {
  return CHORDS[kind].map(i => Math.max(24, Math.min(108, root + i)));
}
export function arpIndex(step: number, length: number, direction: ArpDirection, random = Math.random): number {
  if (length <= 1) return 0;
  if (direction === 'random') return Math.floor(random() * length);
  if (direction === 'down') return length - 1 - (step % length);
  if (direction === 'up') return step % length;
  const period = length * 2 - 2;
  const pos = step % period;
  return pos < length ? pos : period - pos;
}

export const DEFAULT_TENSION=.85;
export const normalizedTension=(v:number)=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):DEFAULT_TENSION;
export function tensionPitch(tension:number):number {
 return 6*Math.log2((.32+.85*normalizedTension(tension))/(.32+.85*DEFAULT_TENSION));
}
export function geometryMidi(a:{x:number;y:number},b:{x:number;y:number},root:number,intervals:readonly number[]):number {
 const length=Math.max(.06,Math.hypot(b.x-a.x,b.y-a.y));
 return snapToScale(root+12+24*(.5-(a.y+b.y)/2)-12*Math.log2(length/.65),root,intervals);
}
