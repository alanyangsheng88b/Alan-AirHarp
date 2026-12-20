/** Quarter-note coordinates; linear ramps are linear in beat space. */
export type TempoPoint={beat:number;bpm:number;curve?:'step'|'linear';endBpm?:number};
export class TempoMap{
 private readonly points:TempoPoint[];
 private readonly beats:number[];
 private readonly seconds:number[]=[0];
 constructor(points:readonly TempoPoint[]){
  if(!points.length||points[0].beat!==0)throw Error('Tempo map must start at zero');
  this.points=points.map((p,i)=>{if(!Number.isFinite(p.beat)||!Number.isFinite(p.bpm)||p.bpm<30||p.bpm>240||(i>0&&p.beat<=points[i-1].beat)||(p.curve!==undefined&&p.curve!=='step'&&p.curve!=='linear')||(p.endBpm!==undefined&&(!Number.isFinite(p.endBpm)||p.endBpm<30||p.endBpm>240||p.curve!=='linear')))throw Error('Invalid tempo point');return {...p};});
  this.beats=this.points.map(p=>p.beat);
  for(let i=1;i<this.points.length;i++)this.seconds.push(this.seconds[i-1]+this.segmentSeconds(i-1,this.beats[i]-this.beats[i-1]));
 }
 get entries():readonly TempoPoint[]{return this.points.map(p=>({...p}));}
 private slope(i:number){const p=this.points[i],q=this.points[i+1];return p.curve==='linear'&&q?((p.endBpm??q.bpm)-p.bpm)/(q.beat-p.beat):0;}
 private segmentSeconds(i:number,b:number){const bpm=this.points[i].bpm,k=this.slope(i);return Math.abs(k)<1e-10?60*b/bpm:60*Math.log1p(k*b/bpm)/k;}
 private segmentAt(values:readonly number[],v:number){let lo=0,hi=values.length;while(lo+1<hi){const m=(lo+hi)>>1;if(values[m]<=v)lo=m;else hi=m;}return lo;}
 secondsAtBeat(b:number){if(!Number.isFinite(b))throw Error('Invalid beat');if(b<0)return b*60/this.points[0].bpm;const i=this.segmentAt(this.beats,b);return this.seconds[i]+this.segmentSeconds(i,b-this.beats[i]);}
 beatAtSeconds(s:number){if(!Number.isFinite(s))throw Error('Invalid seconds');if(s<0)return s*this.points[0].bpm/60;const i=this.segmentAt(this.seconds,s),dt=s-this.seconds[i],k=this.slope(i),bpm=this.points[i].bpm;return this.beats[i]+(Math.abs(k)<1e-10?dt*bpm/60:bpm*Math.expm1(k*dt/60)/k);}
 bpmAtBeat(b:number){const i=this.segmentAt(this.beats,b);return this.points[i].bpm+this.slope(i)*Math.max(0,b-this.beats[i]);}
}
/** All timestamps use the caller's AudioContext clock, never wall time. */
export class TransportClock{
 private map:TempoMap;private origin=0;private frozen=0;private running=false;
 constructor(bpm=120){this.map=new TempoMap([{beat:0,bpm}]);}
 get tempoMap(){return this.map;}
 reset(bpm:number,beat=0,points?:readonly TempoPoint[]){this.map=new TempoMap(points??[{beat:0,bpm}]);this.frozen=Math.max(0,beat);this.running=false;}
 start(at:number){if(this.running)return;this.origin=at-this.map.secondsAtBeat(this.frozen);this.running=true;}
 pause(at:number){if(!this.running)return;this.frozen=Math.max(0,this.beatAt(at));this.running=false;}
 seek(beat:number,at:number){this.frozen=Math.max(0,beat);if(this.running)this.origin=at-this.map.secondsAtBeat(this.frozen);}
 beatAt(at:number){return this.running?this.map.beatAtSeconds(at-this.origin):this.frozen;}
 audioTimeAt(beat:number){return this.origin+this.map.secondsAtBeat(beat);}
 /** Set tempo at the committed lookahead boundary, without remapping queued events. */
 setTempo(bpm:number,beat:number){if(!Number.isFinite(beat)||beat<0)throw Error('Invalid tempo change beat');const entries=this.map.entries,points=entries.filter(p=>p.beat<beat);const last=points.at(-1),next=entries[points.length];if(last?.curve==='linear'&&next){const f=(beat-last.beat)/(next.beat-last.beat);last.endBpm=last.bpm+((last.endBpm??next.bpm)-last.bpm)*f;}points.push({beat,bpm});this.map=new TempoMap(points);}
 duration(a:number,b:number){return this.map.secondsAtBeat(b)-this.map.secondsAtBeat(a);}
 snapshot(at:number,rate:number,beatsPerBar=4,ppq=480){const beat=Math.max(0,this.beatAt(at)),bar=Math.floor(beat/beatsPerBar),within=beat-bar*beatsPerBar;return {beat,bar,beatInBar:Math.floor(within),tick:Math.floor((within%1)*ppq),audioTime:at,sampleFrame:Math.round(at*rate),bpm:this.map.bpmAtBeat(beat),running:this.running};}
}
/** Independent of event traversal and lookahead window sizes. */
export function transportEventRandom(id:number,ratchet:number,barPosition:number,seed=123456){
 let n=(Math.imul(id,0x9e3779b1)^Math.imul(ratchet+1,0x85ebca6b)^Math.imul(Math.round(barPosition*1e6),0xc2b2ae35)^seed)>>>0;
 n=Math.imul(n^(n>>>16),0x7feb352d)>>>0;n=Math.imul(n^(n>>>15),0x846ca68b)>>>0;return ((n^(n>>>16))>>>0)/4294967296;
}
export function transportEventHit(p:number,id:number,j:number,n:number,seed=123456){return p>=1||p>0&&transportEventRandom(id,j,n,seed)<p;}

/** JSON project validation; historical projects use a constant BPM. */
export function projectTempoMap(raw:unknown,bpm:number):TempoMap{
 if(raw===undefined)return new TempoMap([{beat:0,bpm}]);
 if(!Array.isArray(raw)||!raw.length||raw.length>256||raw.some(p=>!p||typeof p!=='object'||typeof p.beat!=='number'||typeof p.bpm!=='number'||p.beat>1000000))throw Error('无效 Tempo Map（最多 256 个速度点）');
 return new TempoMap(raw.map(p=>({beat:p.beat,bpm:p.bpm,curve:p.curve,endBpm:p.endBpm})));
}
export function parseTempoText(text:string,bpm:number){const rows=text.trim().split(/\n+/).filter(Boolean);if(!text.trim())return undefined;const pts=rows.map(row=>{const [beat,rate,curve='step',end,...rest]=row.trim().split(/\s+/);if(rest.length||!beat||!rate)throw Error('每行格式：Beat BPM step/linear [渐变终点 BPM]');return {beat:Number(beat),bpm:Number(rate),curve,endBpm:end===undefined?undefined:Number(end)};});return projectTempoMap(pts,bpm).entries.map(p=>({...p}));}
export function formatTempoText(points:readonly TempoPoint[]|undefined){return points?.map(p=>[p.beat,p.bpm,p.curve??'step',p.endBpm].filter(v=>v!==undefined).join(' ')).join('\n')??'';}
