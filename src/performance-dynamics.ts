/** Applies only to accepted camera-harp events, not external MIDI, mouse, or stored notes. */
export type PerformanceCurve='soft'|'standard'|'strong';
export const DEFAULT_PERFORMANCE_FLOOR=.22;
const exponents={soft:.68,standard:1,strong:1.45} as const;
const clamp=(value:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,value));

export function normalizePerformanceGain(value:number,fallback=1):number{
 return Number.isFinite(value)?clamp(value,0,1):fallback;
}
export function performanceVelocity({input,curve='standard',floor=DEFAULT_PERFORMANCE_FLOOR,stringVolume=1}:{input:number;curve?:PerformanceCurve;floor?:number;stringVolume?:number}){
 if(!Number.isFinite(input)||input<=0||!Number.isFinite(stringVolume)||stringVolume<=0)return 0;
 const inf=Number.isFinite(floor)?clamp(floor,0,.45):DEFAULT_PERFORMANCE_FLOOR;
 const shape=Object.hasOwn(exponents,curve)?exponents[curve]:exponents.standard;
 return (inf+(1-inf)*Math.pow(Math.min(1,input),shape))*Math.min(1,stringVolume);
}
/** Measured preset worklet differences are nudged with a conservative static table.
 * Does not normalize whole audio, mix or third-party audio across engines. */
const physicalBalance={classical:.80,steel:.91,harp:1,guzheng:1.12,electric:1.25,light:.92} as const;
export function performanceEngineVelocity(velocity:number,balanced:boolean,engine:string,instrument?:string){
 const v=normalizePerformanceGain(velocity,0);
 const trim=balanced&&engine==='physical'&&instrument&&Object.hasOwn(physicalBalance,instrument)
  ?physicalBalance[instrument as keyof typeof physicalBalance]:1;
 return Math.min(1,v*trim);
}

/** Bounded future-only snap on the current audio clock; otherwise play live. */
export function performanceGridTime(now:number,beatAt:(at:number)=>number,timeAt:(beat:number)=>number,maxWait=.08){
 if(!Number.isFinite(now))return null;
 const earliest=now+.012,beat=beatAt(earliest);
 if(!Number.isFinite(beat))return null;
 const pulse=Math.ceil(beat*4-1e-7)/4,at=timeAt(pulse);
 return Number.isFinite(at)&&at>=earliest-.00001&&at-now<=maxWait+1e-8?{at,beat:pulse}:null;
}
/** Transparent until the safety knee, C¹ transition to a finite peak bound.
 * Native WaveShaper clamps over-range indices even if the compressor overshoots. */
export function shapeOutputSafetySample(sample:number):number{
 const knee=.85, limit=.98, magnitude=Math.abs(sample);
 if(!Number.isFinite(magnitude))return 0;
 if(magnitude<=knee)return sample;
 if(magnitude>=1)return Math.sign(sample)*limit;
 const t=(magnitude-knee)/(1-knee);
 return Math.sign(sample)*(knee+(limit-knee)*(3*t*t-2*t*t*t)+(1-knee)*t*(1-t)*(1-t));
}
export function outputSafetyCurve():Float32Array<ArrayBuffer>{
 return Float32Array.from({length:4097},(_,i)=>shapeOutputSafetySample(i/2048-1));
}
