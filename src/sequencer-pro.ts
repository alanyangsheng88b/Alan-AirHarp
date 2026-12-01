import {envelopeLevel,type ModularPatch,type StepMode} from './modular-model.ts';
export type SequenceStep={index:number;start:number;end:number;pitch:number;mode:StepMode};
export type EnvelopePoint={time:number;value:number};
export function sequencePeriod(p:ModularPatch,bpm=120){return p.sequenceSync==='bpm'?60/Math.max(30,Math.min(240,Number.isFinite(bpm)?bpm:120))/(p.sequenceDivision??4):1/(p.stepRate??2);}
export function sequenceMode(p:ModularPatch,i:number):StepMode{
 if(p.stepModes){const m=p.stepModes[i]??'rest';return m==='gate'&&!p.sequenceGate||m==='trigger'&&!p.sequenceTrigger?'rest':m;}
 if((p.sequenceGate&&p.stepGates?.[i]===false)||(p.sequenceTrigger&&p.stepTriggers?.[i]!==true))return 'rest';
 return p.sequenceTrigger?'trigger':'gate';
}
export function sequencePlan(p:ModularPatch,duration:number,bpm=120):SequenceStep[]{
 const period=sequencePeriod(p,bpm),length=p.stepModes?8:Math.max(1,p.sequence?.length??8);
 if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(period)||period<=0)return [];
 const count=Math.min(4096,Math.ceil(duration/period-1e-9));
 return Array.from({length:count},(_,i)=>{const index=i%length;return {index,start:i*period,end:Math.min(duration,(i+1)*period),pitch:p.sequence?.[index]??0,mode:sequenceMode(p,index)};});
}
export function activeSequenceStep(steps:readonly SequenceStep[],elapsed:number):number{
 if(!Number.isFinite(elapsed)||elapsed<0||!steps.length)return -1;
 let lo=0,hi=steps.length-1;while(lo<=hi){const mid=(lo+hi)>>1,s=steps[mid];if(elapsed<s.start)hi=mid-1;else if(elapsed>=s.end)lo=mid+1;else return s.index;}return -1;
}
/** Each gate/trigger creates a fresh ADSR. Tie extends a preceding gate; orphan ties are silent. */
export function sequenceEnvelope(p:ModularPatch,steps:readonly SequenceStep[],peak:number):EnvelopePoint[]{
 const groups:{start:number;off:number}[]=[];const duty=p.gateDuty??.75;
 for(let i=0;i<steps.length;i++){const s=steps[i];if(s.mode!=='gate'&&s.mode!=='trigger')continue;let j=i;while(steps[j+1]?.mode==='tie')j++;const width=(s.end-s.start)*(s.mode==='trigger'?Math.min(.18,duty):duty);groups.push({start:s.start,off:j>i?steps[j].end:s.start+width});i=j;}
 const points:EnvelopePoint[]=[{time:0,value:0}];
 const add=(time:number,value:number)=>{const last=points[points.length-1];if(time===last.time){last.value=value;}else if(time>last.time)points.push({time,value});};
 for(let i=0;i<groups.length;i++){const g=groups[i],duration=g.off-g.start;if(duration<=0)continue;const next=groups[i+1]?.start??Infinity;
 // When a tied gate touches the next attack, reserve a short de-click release instead of a discontinuity.
 const off=Math.min(g.off,next-.002),held=Math.max(0,off-g.start);if(held<=0)continue;add(g.start,0);
 if(held>=p.attack)add(g.start+p.attack,peak);
 if(held>=p.attack+p.decay)add(g.start+p.attack+p.decay,peak*p.sustain);
 add(off,peak*envelopeLevel(p,held));const releaseEnd=Math.min(off+p.release,next);if(releaseEnd>off)add(releaseEnd,0);
 }
 return points;
}
