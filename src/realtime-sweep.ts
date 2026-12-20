// Audio seconds are deliberately separate from camera/DOM milliseconds.
export const PHYSICAL_VOICES=24;
export const FIRST_ATTACK_GUARD=.018;
export function stealablePhysicalVoice<T>(voices:readonly T[],now:number,
    start:(voice:T)=>number,stop:(voice:T)=>number):T|undefined{
 let best:T|undefined,end=Infinity;
 for(const voice of voices){
  const at=start(voice), until=stop(voice);
  if(at+FIRST_ATTACK_GUARD<=now&&until<end){best=voice;end=until;}
 }
 return best;
}
export function sweepOffsetsMs(observedAt:readonly number[], budgetMs=10):number[]{
 if(!observedAt.length)return [];
 if(!observedAt.every(Number.isFinite)||observedAt.some((v,i)=>i>0&&v<observedAt[i-1]))return observedAt.map(()=>0);
 const first=observedAt[0],span=observedAt.at(-1)!-first;
 if(span<=0)return observedAt.map(()=>0);
 const scale=Math.min(1,Math.max(0,Math.min(budgetMs,10))/span);
 return observedAt.map(x=>(x-first)*scale);
}
export type AudioEventReport={id:number;stage:'submitted'|'rejected'|'excited'|'processor-saturated'|'cancelled';scheduled?:number;frame?:number;sampleRate?:number;reason?:string};

export function harpInferenceInterval(mobile:boolean,lastInferenceMs:number,fast:boolean):number{
 const ms=Number.isFinite(lastInferenceMs)?Math.max(0,lastInferenceMs):85;
 if(!fast)return mobile?Math.max(38,Math.min(85,ms*1.7)):Math.max(28,ms*1.35);
 // Opt-in: slack for camera + audio/control on the same main thread.
 // Never try to catch up on missed frames; the tracker only exposes latest.
 return Math.max(mobile?23:16,ms*1.7);
}
