import type {RhythmProject} from './rhythm-lab';
import {clipEvents} from './daw-model.ts';
import {swingPhase,trackOccurrences} from './rhythm-clock.ts';

export const channelColors=['#cc86ff','#4ff6c0','#6badff','#50e8ff','#ff86d7','#ac9bff','#ffad76','#80dbc6','#c090ff','#98bbff'];
export const drumPads=['kick','snare','hat','open','clap','tom','rim','bell'] as const;
export type DrumPad=typeof drumPads[number];
export const drumMidi={kick:36,snare:38,hat:42,open:46,clap:39,tom:45,rim:37,bell:56};

/** Self-contained, only loaded at explicit request. All layers remain editable
 * through normal project events, clip tools, and automation. */
export function nightSignal():RhythmProject{
 const p:RhythmProject={bpm:112,meter:'4/4',density:4,gridSteps:16,ratio:'single',scale:'minor',swing:.08,
  snap:true,linked:false,metro:false,loop:true,bars:8,
  sounds:['kick','bass','synth','piano','pluck','bell','snare','hat','tom','clap'],
  mix:[.74,.62,.36,.57,.49,.34,1,1,1,1].map((volume,i)=>({volume,mute:false,solo:false,pan:[0,0,-.13,.09,.26,-.23][i]??0})),
  cues:['前奏','主歌','副歌','尾奏'].map((label,i)=>({bar:i*2,label,scene:i,camera:0})),
  keys:[.22,.45,.36,.49,.68,.56,.7,.3].map((value,i)=>({track:3,param:'volume',at:i,curve:'smooth',value})),
  nodes:[],notes:[],clips:[]};
 let id=1;
 for(let bar=0;bar<8;bar++){
  const root=[57,53,60,55,57,53,60,55][bar];
  const event=(track:number,step:number,midi:number,duration:number,velocity:number)=>
   ({id:id++,bar,track,phase:step/16,length:duration/16,midi,velocity,muted:false,color:channelColors[track]});
  for(let i=0;i<16;i+=2){
   const sound=i%4!==0?'hat':i%8===0?'kick':'snare';
   p.nodes.push({...event(0,i,drumMidi[sound],1,sound==='hat'?.31:.73),sound});
  }
  if(bar)for(const i of [0,6,8,11,14])p.nodes.push(event(1,i,root+(i===11?7:0),i===0?4:1.75,.61));
  const chord=[0,bar===0||bar===4?3:4,7];
  for(const step of [0,8])for(const interval of chord)p.notes.push(event(3,step,root+interval,6.5,.64));
  if(bar>0&&bar<7)for(const [i,offset] of [7,12,14,12,7,0].entries())
   p.notes.push(event(4,[0,3,6,8,11,14][i],root+offset,1.45,.44));
  if(bar%2!==0)for(const step of [10,13])p.nodes.push(event(5,step,root+12,.8,.35));
  if(bar%2===0)p.clips!.push({id:bar/2+1,name:'星流 '+(bar/2+1),track:2,start:bar,duration:2,rate:1,offset:0,
   notes:Array.from({length:8},(_,i)=>({at:i/4,length:.17,midi:root+[0,7,12,7,14,12,7,0][i],velocity:.35}))});
 }
 return p;
}

export function tapTempo(times:readonly number[],now:number){
 const gap=now-(times.at(-1)??-Infinity);
 const taps=(gap>2100||gap<=0?[]:times.slice(-5)).concat(now);
 const bpm=taps.length>1?Math.max(30,Math.min(240,Math.round(60_000*(taps.length-1)/(now-taps[0])))):null;
 return {taps,bpm};
}

export function deskPoint(x:number,y:number,height:number,bars:number,steps:number,first:number,snap:boolean){
 const raw=Math.max(0,Math.min(1,x))*bars;
 const at=snap?Math.min(bars-1/steps,Math.round(raw*steps)/steps):Math.min(bars-.000001,raw);
 const lane=Math.floor((y*height-32)*6/Math.max(1,height-32));
 return {at,track:lane>=0&&lane<6?first+lane:null};
}

type Mark={at:number;length:number;midi:number;velocity:number;clip?:number};
/** Clip MIDI previews and explicit or cyclic notes use actual project coordinates.
 * Bound dense polymetric material to a visible-resolution occupancy preview. */
export function laneOverview(p:RhythmProject){
 const rows:Mark[][]=Array.from({length:10},()=>[]);
 const bars=p.bars??1,master=p.gridSteps??Number(p.meter.split('/')[0])*p.density;
 for(const group of [p.nodes,p.notes])for(const n of group){
  const row=rows[n.track];
  if(!row||row.length>=4096)continue;
  const steps=p.mix?.[n.track]?.steps??master,cycle=n.bar===undefined?steps/master:1;
  const phase=swingPhase(n.phase,steps,p.swing);
  const times=n.bar!==undefined?[n.bar+phase]:trackOccurrences(phase,0,bars,steps,master);
  for(const at of times){
   if(row.length>=4096)break;
   row.push({at,length:n.length*cycle,midi:n.sound&&Object.hasOwn(drumMidi,n.sound)?drumMidi[n.sound as DrumPad]:n.midi,velocity:n.muted?0:n.velocity});
  }
 }
 for(const c of p.clips??[])for(const n of clipEvents(c)){
  if(rows[c.track].length>=4096)break;
  rows[c.track].push({...n,clip:c.id});
 }
 return rows;
}
