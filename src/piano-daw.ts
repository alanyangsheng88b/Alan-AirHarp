import type {PianoNote} from './piano-model.ts';
import {meterBeats} from './rhythm-clock.ts';
import {projectTempoMap,type TempoPoint} from './transport-pro.ts';

type TrackEntry={track:number};
type RollSpan={bar?:number;phase:number;length:number};
type Tracks={
 nodes:readonly TrackEntry[];
 notes:readonly TrackEntry[];
 clips?:readonly TrackEntry[];
 keys?:readonly TrackEntry[];
};
type Timeline=Tracks & {
 bpm:number;
 meter:string;
 bars?:number;
 tempoMap?:readonly TempoPoint[];
};

const timelineSizes=[1,2,4,8,16,32,64,128];
const epsilon=1e-8;

/** A seemingly empty strip may still play a Clip or have existing automation. */
export function unusedTracks(p:Tracks,order:readonly number[]=[0,1,2,3,4,5,6,7,8,9]){
 const used=new Set<number>();
 for(const group of [p.nodes,p.notes,p.clips,p.keys])if(group)for(const e of group)used.add(e.track);
 return order.filter(t=>!used.has(t));
}

/** Validate the complete handoff before the caller stops or checkpoints a playing project.
 * Convert absolute endpoints, never a duration in isolation: tempo can change while held.
 * Do not split at bar lines; a split would retrigger the hammer and change the attack. */
export function preparePianoTransfer(notes:readonly PianoNote[],p:Timeline){
 if(!notes.length)throw Error('没有音符');
 if(p.notes.length+notes.length>640)throw Error('DAW 音符数量超限');
 const [track]=unusedTracks(p);
 if(track===undefined)throw Error('没有空轨');
 const tempo=projectTempoMap(p.tempoMap,p.bpm),beats=meterBeats(p.meter);
 const barAt=(s:number)=>{
  const v=tempo.beatAtSeconds(s)/beats;
  // Collapse only floating point noise immediately around an integral bar.
  return Math.abs(Math.round(v)-v)<1e-12?Math.round(v):v;
 };
 let end=p.bars??1;
 const mapped=notes.map(n=>{
  if(!Number.isInteger(n.midi)||n.midi<21||n.midi>108)throw Error('钢琴音域必须为 MIDI 21–108');
  if(!Number.isFinite(n.at)||n.at<0||!Number.isFinite(n.duration)||n.duration<=0||
     !Number.isFinite(n.velocity)||n.velocity<=0||n.velocity>1)throw Error('无效钢琴时值或力度');
  const start=barAt(n.at),stop=barAt(n.at+n.duration);
  if(!(stop>start))throw Error('无效钢琴时值');
  end=Math.max(end,stop);
  const bar=Math.floor(start);
  return {bar,phase:start-bar,length:stop-start,midi:n.midi,velocity:n.velocity};
 });
 const bars=timelineSizes.find(b=>b>=end);
 if(!bars)throw Error('超过 128 小节');
 return {track,bars,notes:mapped};
}

/** Legacy cycle events retain their 1-bar limit. Longer values require an explicit,
 * non-repeating timeline note, bounded by the end of the arrangement. */
export function validRollDuration(e:RollSpan,bars:number,note:boolean){
 return Number.isFinite(e.length)&&e.length>0&&(e.length<=1||
  note&&e.bar!==undefined&&e.length<=128&&e.bar+e.phase+e.length<=bars+epsilon);
}

/** Both drawing and hit-testing use this half-open window. A continuation may be
 * selected but must never show a fresh velocity stem or a false resize handle. */
export function rollInterval(e:RollSpan,viewStart:number,visibleBars:number){
 const start=(e.bar??0)+e.phase-viewStart,end=start+e.length;
 if(end<=0||start>=visibleBars)return null;
 return {start:Math.max(0,start),end:Math.min(visibleBars,end),attack:start>=0,release:end<=visibleBars};
}
