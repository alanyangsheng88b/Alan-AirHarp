import {envelopeLevel,type ModularPatch,type StepMode} from './modular-model.ts';
import type {TempoMap} from './transport-pro.ts';
export type BeatWindow={map:TempoMap;beat:number};
export type SequenceStep={index:number;start:number;end:number;pitch:number;mode:StepMode;velocity?:number;duty?:number;ordinal?:number;gateEnd?:number;triggerEnd?:number};
export type EnvelopePoint={time:number;value:number};
export function sequencePeriod(p:ModularPatch,bpm=120){return p.sequenceSync==='bpm'?60/Math.max(30,Math.min(240,Number.isFinite(bpm)?bpm:120))/(p.sequenceDivision??4):1/(p.stepRate??2);}
export function sequenceMode(p:ModularPatch,i:number):StepMode{
 if(p.stepModes){const m=p.stepModes[i]??'rest';return m==='gate'&&!p.sequenceGate||m==='trigger'&&!p.sequenceTrigger?'rest':m;}
 if((p.sequenceGate&&p.stepGates?.[i]===false)||(p.sequenceTrigger&&p.stepTriggers?.[i]!==true))return 'rest';
 return p.sequenceTrigger?'trigger':'gate';
}
/** Stable pseudo-random value indexed by transport step; independent of scheduling order. */
export function sequenceRandom(seed:number,ordinal:number,salt=0){let n=(Math.imul(ordinal+1,0x9e3779b1)^Math.imul(seed+1,0x85ebca6b)^salt)>>>0;n=Math.imul(n^(n>>>16),0x7feb352d)>>>0;n=Math.imul(n^(n>>>15),0x846ca68b)>>>0;return ((n^(n>>>16))>>>0)/4294967296;}
export function sequenceIndex(p:ModularPatch,ordinal:number,length:number){const n=Math.max(1,length),k=Math.max(0,Math.floor(ordinal));switch(p.sequenceDirection){case 'reverse':return n-1-k%n;case 'pingpong':{const span=Math.max(1,2*n-2),i=k%span;return i<n?i:span-i;}case 'random':return Math.floor(sequenceRandom(p.sequenceSeed??1,k,0x1234)*n);default:return k%n;}}
export function sequencePlan(p:ModularPatch,duration:number,bpm=120,transportSeconds=0,window?:BeatWindow):SequenceStep[]{
 if(window&&p.sequenceSync==='bpm')return beatSequencePlan(p,duration,window);
 const period=sequencePeriod(p,bpm),length=p.stepModes?8:Math.max(1,p.sequence?.length??8);
 if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(period)||period<=0)return [];
 const phase=p.sequenceSync==='bpm'&&Number.isFinite(transportSeconds)?Math.max(0,transportSeconds):0,first=Math.floor(phase/period+1e-9),count=Math.min(4096,Math.ceil((phase+duration)/period-1e-9)-first);
 return Array.from({length:Math.max(0,count)},(_,i)=>{const ordinal=first+i,index=sequenceIndex(p,ordinal,length),start=Math.max(0,ordinal*period-phase),end=Math.min(duration,(ordinal+1)*period-phase),prob=p.stepProbability?.[index]??1,hit=prob>=1||prob>0&&sequenceRandom(p.sequenceSeed??1,ordinal,0x5678)<prob;return {index,ordinal,start,end,pitch:p.sequence?.[index]??0,mode:hit?sequenceMode(p,index):'rest',velocity:p.stepVelocity?.[index]??1,duty:p.stepDuty?.[index]};});
}
/** Use global quarter-note coordinates; both step boundaries and duty are mapped through the same TempoMap. */
export function beatSequencePlan(p:ModularPatch,duration:number,window:BeatWindow):SequenceStep[]{
 const {map,beat}=window,division=p.sequenceDivision??4,length=p.stepModes?8:Math.max(1,p.sequence?.length??8);
 if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(beat)||beat<0)return [];
 const origin=map.secondsAtBeat(beat),endBeat=map.beatAtSeconds(origin+duration),first=Math.floor(beat*division+1e-9),last=Math.ceil(endBeat*division-1e-9),count=Math.min(4096,Math.max(0,last-first));
 const local=(b:number)=>Math.max(0,Math.min(duration,map.secondsAtBeat(b)-origin));
 return Array.from({length:count},(_,i)=>{const ordinal=first+i,index=sequenceIndex(p,ordinal,length),startBeat=ordinal/division,end=(ordinal+1)/division,start=local(startBeat),stop=local(end),prob=p.stepProbability?.[index]??1,hit=prob>=1||prob>0&&sequenceRandom(p.sequenceSeed??1,ordinal,0x5678)<prob,mode=hit?sequenceMode(p,index):'rest',duty=p.stepDuty?.[index]??p.gateDuty??.75,width=mode==='trigger'?Math.min(.18,duty):duty,gateEnd=local((ordinal+width)/division),triggerEnd=Math.max(start,Math.min(stop,map.secondsAtBeat(startBeat)-origin+.01));return {index,ordinal,start,end:stop,pitch:p.sequence?.[index]??0,mode,velocity:p.stepVelocity?.[index]??1,duty,gateEnd,triggerEnd};});
}
export function sequenceGateOff(p:ModularPatch,s:SequenceStep){const duty=s.duty??p.gateDuty??.75;return s.gateEnd??s.start+(s.end-s.start)*(s.mode==='trigger'?Math.min(.18,duty):duty);}
export function sequenceTriggerOff(s:SequenceStep){return s.triggerEnd??Math.min(s.end,s.start+.01);}
export function activeSequenceStep(steps:readonly SequenceStep[],elapsed:number):number{
 if(!Number.isFinite(elapsed)||elapsed<0||!steps.length)return -1;
 let lo=0,hi=steps.length-1;while(lo<=hi){const mid=(lo+hi)>>1,s=steps[mid];if(elapsed<s.start)hi=mid-1;else if(elapsed>=s.end)lo=mid+1;else return s.index;}return -1;
}
/** Each gate/trigger creates a fresh ADSR. Tie extends a preceding gate; orphan ties are silent. */
export function sequenceEnvelope(p:ModularPatch,steps:readonly SequenceStep[],peak:number):EnvelopePoint[]{
 const groups:{start:number;off:number;velocity:number}[]=[];
 for(let i=0;i<steps.length;i++){const s=steps[i];if(s.mode!=='gate'&&s.mode!=='trigger')continue;let j=i;while(steps[j+1]?.mode==='tie')j++;groups.push({start:s.start,off:j>i?steps[j].end:sequenceGateOff(p,s),velocity:s.velocity??1});i=j;}
 const points:EnvelopePoint[]=[{time:0,value:0}];
 const add=(time:number,value:number)=>{const last=points[points.length-1];if(time===last.time){last.value=value;}else if(time>last.time)points.push({time,value});};
 for(let i=0;i<groups.length;i++){const g=groups[i],duration=g.off-g.start,amplitude=peak*g.velocity;if(duration<=0)continue;const next=groups[i+1]?.start??Infinity;
 // When a tied gate touches the next attack, reserve a short de-click release instead of a discontinuity.
 const off=Math.min(g.off,next-.002),held=Math.max(0,off-g.start);if(held<=0)continue;add(g.start,0);
 if(held>=p.attack)add(g.start+p.attack,amplitude);
 if(held>=p.attack+p.decay)add(g.start+p.attack+p.decay,amplitude*p.sustain);
 add(off,amplitude*envelopeLevel(p,held));const releaseEnd=Math.min(off+p.release,next);if(releaseEnd>off)add(releaseEnd,0);
 }
 return points;
}

export function sequenceControlAt(p:ModularPatch,steps:readonly SequenceStep[],envelope:readonly EnvelopePoint[],time:number){const i=steps.findIndex(s=>time>=s.start&&time<s.end),s=steps[i];let gate=0,trigger=0;if(s){if(s.mode==='gate'||s.mode==='trigger'){const tied=steps[i+1]?.mode==='tie';gate=tied||time<sequenceGateOff(p,s)?1:0;trigger=s.mode==='trigger'&&time<sequenceTriggerOff(s)?1:0;}else if(s.mode==='tie'){let k=i-1;while(k>=0&&steps[k].mode==='tie')k--;gate=k>=0&&['gate','trigger'].includes(steps[k].mode)?1:0;}}
 let adsr=0;for(let j=1;j<envelope.length;j++){const a=envelope[j-1],b=envelope[j];if(time>=a.time&&time<b.time){adsr=a.value+(b.value-a.value)*(time-a.time)/(b.time-a.time);break;}}return {cv:(s?.pitch??0)/24,gate,trigger,adsr};}
