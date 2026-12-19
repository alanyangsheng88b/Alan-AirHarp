import type {RhythmProject} from './rhythm-lab';
import {trackOccurrences} from './rhythm-clock.ts';
import {drumMidi} from './rhythm-workstation-model.ts';

export const beatVoices=['kick','snare','hat'] as const;
export type BeatVoice=typeof beatVoices[number];
export type Stroke={voice:BeatVoice;bar:number;first:number;last:number;enable:boolean;resolution?:8|16};
export const voiceNames={kick:'底鼓',snare:'军鼓',hat:'闭镲'};
export const level={kick:.84,snare:.69,hat:.49};
type Hit=RhythmProject['nodes'][number];
type Cell={hit?:Hit;locked?:boolean;on:boolean};

// The quick grid projects eighths; the professional grid projects sixteenths.
// Do not round deliberately off-grid notes into nearby editable steps.
export function columns(meter:string,resolution:8|16=8){
 const [n,d]=meter.split('/').map(Number);
 return n*(resolution===16?16:8)/d;
}

export function pattern(project:RhythmProject,bar:number,resolution:8|16=8){
 const size=columns(project.meter,resolution),master=project.gridSteps??Number(project.meter.split('/')[0])*project.density;
 const blank=()=>Array.from({length:size},():Cell=>({on:false}));
 const rows={kick:blank(),snare:blank(),hat:blank()};
 for(const hit of project.nodes){
  const voice=hit.sound??project.sounds[hit.track]??'hat';
  if(voice!=='kick'&&voice!=='snare'&&voice!=='hat')continue;
  if(hit.bar!==undefined&&hit.bar!==bar)continue;
  const steps=project.mix?.[hit.track]?.steps??master;
  const repeated=hit.bar===undefined&&((project.bars??1)>1||steps!==master);
  const phases=repeated?trackOccurrences(hit.phase,bar,bar+1,steps,master).map(t=>t-bar):[hit.phase];
  for(const phase of phases){
   const col=Math.round(phase*size);
   if(col>=size||Math.abs(phase*size-col)>1e-6)continue;
   const cell=rows[voice][col];
   // A single click must not mutate another bar, or flatten multiple layers.
   cell.locked=repeated||!!cell.hit;
   cell.on||=!hit.muted;
   cell.hit=hit;
  }
 }
 return rows;
}

export function percussionTrack(project:RhythmProject,voice:BeatVoice){
 const solo=project.mix?.some(m=>m.solo);
 const audible=(i:number)=>!project.mix?.[i]?.mute&&(!solo||project.mix?.[i]?.solo)&&(project.mix?.[i]?.volume??1)>0;
 const related=project.nodes.find(n=>(n.sound??project.sounds[n.track])===voice&&audible(n.track));
 if(related)return related.track;
 const named=project.sounds.findIndex((sound,i)=>sound===voice&&audible(i));
 if(named>=0)return named;
 const drum=project.sounds.findIndex((sound,i)=>Object.hasOwn(drumMidi,sound)&&audible(i));
 if(drum>=0)return drum;
 return Math.max(0,project.sounds.findIndex((_,i)=>audible(i)));
}

/** Clip notes, FX, linked melody, transport and mixer are never rewritten.
 * Only untouched hits created by this gesture editor can be deleted. Existing
 * hits switch mute in place so their ID, timing and detailed settings survive. */
export class StepEditor{
 private fresh=new WeakMap<Hit,string>();
 edit(project:RhythmProject,stroke:Stroke,before:()=>void,make:(phase:number,track:number,midi:number)=>Hit){
  const {bar,voice,first,last,enable,resolution=8}=stroke,size=columns(project.meter,resolution);
  if(!beatVoices.includes(voice)||!Number.isInteger(bar)||bar<0||bar>=(project.bars??1)||
      ![first,last].every(i=>Number.isInteger(i)&&i>=0&&i<size))return {count:0,reason:'小节或拍位无效'};
  const rows=pattern(project,bar,resolution),track=percussionTrack(project,voice);
  const changes:number[]=[],hits:Hit[]=[];
  let locked=false;
  for(let i=Math.min(first,last);i<=Math.max(first,last);i++){
   const cell=rows[voice][i];
   if(cell.locked){locked=true;continue;}
   if(cell.on===enable)continue;
   if(cell.hit)hits.push(cell.hit);else changes.push(i);
  }
  if(project.nodes.length+changes.length>640)return {count:0,reason:'节拍已达上限，先取消部分鼓点'};
  const count=changes.length+hits.length;
  if(!count)return {count,reason:locked?'跨小节或叠加鼓点，请在节奏演奏中调整':'该拍位未改变'};
  before();
  for(const hit of hits){
   if(!enable&&this.fresh.get(hit)===JSON.stringify(hit)&&!project.notes.some(n=>n.link===hit.id)){
    project.nodes.splice(project.nodes.indexOf(hit),1);
   }else hit.muted=!enable;
  }
  for(const col of changes){
   const hit=make(col/size,track,drumMidi[voice]);
   hit.bar=bar;hit.sound=voice;hit.velocity=level[voice];
   this.fresh.set(hit,JSON.stringify(hit));
   project.nodes.push(hit);
  }
  return {count,reason:(enable?'已加':'已取消')+count+' 个'+voiceNames[voice]+(locked?' · 已保留叠加或循环':'')};
 }
}
