// Original V1.24 feature bus: scheduled events are separate from measured audio.
export type VJKind='kick'|'bass'|'snare'|'hat'|'melody';
export type VJPosition={x:number;y:number;source:'harp'|'ball'|'draw'|'rhythm'|'synth'};
export type VJEvent={kind:VJKind;at:number;velocity:number;midi:number;id?:number;duration?:number;track?:number;position?:VJPosition;scope?:'transport'};
export type SixBands={sub:number;bass:number;lowMid:number;mid:number;highMid:number;treble:number};
export type VJLevels={bands?:SixBands;rms:number;peak:number;low:number;mid:number;high:number;spectrum:number[]};
export const silent=():VJLevels=>({rms:0,peak:0,low:0,mid:0,high:0,spectrum:[]});
export const clamp=(x:number)=>Math.max(0,Math.min(1,Number.isFinite(x)?x:0));
export const rhythmKind=(k:string):VJKind=>k==='kick'?'kick':k==='bass'?'bass':k==='hat'||k==='open'?'hat':k==='snare'||k==='clap'||k==='tom'||k==='rim'?'snare':'melody';
export class VisualEventBus{
 private queues=new Map<string,VJEvent[]>([['default',[]]]);
 private sequence=0;
 subscribe(name:string){if(!this.queues.has(name))this.queues.set(name,[]);}
 unsubscribe(name:string){if(name!=='default')this.queues.delete(name);}
 emit(e:VJEvent){if(!Number.isFinite(e.at)||!Number.isFinite(e.midi))return;const id=++this.sequence;for(const queue of this.queues.values()){queue.push({...e,id,velocity:clamp(e.velocity),position:e.position?{...e.position,x:clamp(e.position.x),y:clamp(e.position.y)}:undefined});queue.sort((a,b)=>a.at-b.at||(a.id??0)-(b.id??0));if(queue.length>1024)queue.splice(0,queue.length-1024);}}
 drain(now:number,offset=0,maxAge=.25,consumer='default'){const result:VJEvent[]=[];const queue=this.queues.get(consumer);if(!queue||!Number.isFinite(now)||!Number.isFinite(offset))return result;const t=now+offset;while(queue.length&&queue[0].at<=t){const e=queue.shift()!;if(t-e.at<maxAge)result.push(e);}return result;}
 /** Cancel only not-yet-consumed future events of this transport, across all visual consumers. */
 cancelFuture(scope:'transport',from:number){if(!Number.isFinite(from))return 0;const ids=new Set<number>();for(const queue of this.queues.values()){for(let i=queue.length-1;i>=0;i--){const e=queue[i];if(e.scope===scope&&e.at>=from){if(e.id!==undefined)ids.add(e.id);queue.splice(i,1);}}}return ids.size;}
 clear(consumer?:string){if(consumer!==undefined){const q=this.queues.get(consumer);if(q)q.length=0;}else for(const q of this.queues.values())q.length=0;}
}
export class AudioReactiveEngine{
 readonly envelopes:Record<VJKind,number>={kick:0,bass:0,snare:0,hat:0,melody:0};
 readonly release:Record<VJKind,number>={kick:.12,bass:.22,snare:.14,hat:.065,melody:.38};
 private previous:number[]=[];private fluxMean=0;private lastOnset=-Infinity;private intervals:number[]=[];
 onset=0;onsetPulse=false;flux=0;estimatedBpm=0;confidence=0;pitch=60;
 update(f:VJLevels,events:VJEvent[],dt:number,now:number){
  for(const k of Object.keys(this.envelopes) as VJKind[])this.envelopes[k]*=Math.exp(-dt/Math.max(.03,this.release[k]));
  this.onsetPulse=false;this.onset*=Math.exp(-dt/.14);if(now-this.lastOnset>2.5){this.confidence=0;this.intervals=[];}
  this.flux=f.spectrum.length&&this.previous.length===f.spectrum.length?f.spectrum.reduce((s,v,i)=>s+Math.max(0,v-this.previous[i]),0)/f.spectrum.length:0;
  this.previous=f.spectrum.slice();this.fluxMean+=(this.flux-this.fluxMean)*.08;
  if(f.rms>.007&&this.flux>Math.max(.0018,this.fluxMean*2.5)&&now-this.lastOnset>.15){
   this.onset=1;this.onsetPulse=true;const interval=now-this.lastOnset;
   if(interval>.24&&interval<1.2){this.intervals.push(interval);if(this.intervals.length>12)this.intervals.shift();const sorted=[...this.intervals].sort((a,b)=>a-b),median=sorted[Math.floor(sorted.length/2)];this.estimatedBpm=60/median;this.confidence=sorted.length>=4?sorted.filter(x=>Math.abs(x-median)<median*.12).length/sorted.length:0;}
   this.lastOnset=now;
  }
  for(const e of events){this.envelopes[e.kind]=Math.max(this.envelopes[e.kind],e.velocity);if(e.kind==='melody'||e.kind==='bass')this.pitch=e.midi;}
  return this.envelopes;
 }
 reset(){this.onsetPulse=false;this.previous=[];this.intervals=[];this.estimatedBpm=0;this.confidence=0;this.lastOnset=-Infinity;this.flux=0;this.fluxMean=0;this.onset=0;for(const k of Object.keys(this.envelopes) as VJKind[])this.envelopes[k]=0;}
}
export const beatSeconds=(bpm:number)=>60/Math.max(1,bpm);

export const bandRanges=[[20,60],[60,250],[250,500],[500,2000],[2000,6000],[6000,20000]] as const;
export function analyzeSpectrum(db:ArrayLike<number>,sampleRate:number){
 const sums=[0,0,0,0,0,0],counts=[0,0,0,0,0,0],spectrum:number[]=[];
 const binsPerGroup=Math.max(1,Math.ceil(db.length/128));let sum=0,n=0;
 for(let i=1;i<db.length;i++){const hz=i*sampleRate/(2*db.length),v=clamp(Math.pow(10,Number(db[i])/20));const band=bandRanges.findIndex(r=>hz>=r[0]&&hz<r[1]);if(band>=0){sums[band]+=v*v;counts[band]++;}sum+=v*v;n++;if(n>=binsPerGroup||i===db.length-1){spectrum.push(Math.sqrt(sum/n));sum=0;n=0;}}
 const v=sums.map((s,i)=>clamp(Math.sqrt(s/Math.max(1,counts[i]))*[3,3,4,4,5,5][i]));
 return {bands:{sub:v[0],bass:v[1],lowMid:v[2],mid:v[3],highMid:v[4],treble:v[5]},low:Math.max(v[0],v[1]),mid:Math.max(v[2],v[3]),high:Math.max(v[4],v[5]),spectrum};
}
