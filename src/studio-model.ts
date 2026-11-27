import type {Patch} from './sound-design-model';
export type StudioSnapshot={patch:Patch;volume:number;preset:string};
const copy=(s:StudioSnapshot):StudioSnapshot=>({...s,patch:{...s.patch}});
export class StudioHistory{
 private past:StudioSnapshot[]=[];private future:StudioSnapshot[]=[];
 get canUndo(){return this.past.length>0;}get canRedo(){return this.future.length>0;}
 push(s:StudioSnapshot){if(JSON.stringify(this.past.at(-1))!==JSON.stringify(s)){this.past.push(copy(s));if(this.past.length>80)this.past.shift();}this.future=[];}
 undo(current:StudioSnapshot){const v=this.past.pop();if(v)this.future.push(copy(current));return v&&copy(v);}
 redo(current:StudioSnapshot){const v=this.future.pop();if(v)this.past.push(copy(current));return v&&copy(v);}
}
export const cutoffFromPosition=(x:number)=>20*Math.pow(900,Math.max(0,Math.min(100,x))/100);
export const cutoffPosition=(hz:number)=>100*Math.log(Math.max(20,Math.min(18000,hz))/20)/Math.log(900);

// Normalized difference pitch estimate for monophonic signals only.
// Require enough periods within the actual analyser buffer; reject silence and weak periodicity.
export function estimatePitch(samples:ArrayLike<number>,sampleRate:number):number|null{
 const n=samples.length;if(n<256||!Number.isFinite(sampleRate)||sampleRate<=0)return null;
 let mean=0;for(let i=0;i<n;i++)mean+=samples[i];mean/=n;
 let sum=0;for(let i=0;i<n;i++)sum+=(samples[i]-mean)**2;if(Math.sqrt(sum/n)<.003)return null;
 const min=Math.max(2,Math.floor(sampleRate/1600)),max=Math.min(Math.floor(n/3),Math.floor(sampleRate/80));
 if(max<=min+2)return null;
 const d=new Float64Array(max+1);let accum=0;const window=n-max;
 for(let lag=1;lag<=max;lag++){let v=0;for(let i=0;i<window;i++){const x=samples[i]-samples[i+lag];v+=x*x;}accum+=v;d[lag]=accum>0?v*lag/accum:1;}
 for(let lag=min;lag<max;lag++){if(d[lag]>.12)continue;while(lag+1<=max&&d[lag+1]<d[lag])lag++;if(lag>=max)return null;
 const a=d[lag-1],b=d[lag],c=d[lag+1],den=a-2*b+c,delta=Math.abs(den)>1e-10?Math.max(-.5,Math.min(.5,.5*(a-c)/den)):0;return sampleRate/(lag+delta);}
 return null;
}
