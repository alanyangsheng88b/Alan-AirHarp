import type {RhythmProject} from './rhythm-lab.ts';
import {beatVoices,level,pattern,percussionTrack,type BeatVoice} from './rhythm-step-model.ts';
import {drumMidi} from './rhythm-workstation-model.ts';

export type BeatTemplate={id:string;name:string;bpm:number;rows:ReadonlyArray<readonly number[]>};
export const beatTemplates:readonly BeatTemplate[]=[
 {id:'basic',name:'基础四拍',bpm:100,rows:[[0,4,8,12],[4,12],[0,2,4,6,8,10,12,14]]},
 {id:'pop',name:'流行音乐',bpm:110,rows:[[0,6,8,10],[4,12],[0,2,4,6,8,10,12,14]]},
 {id:'electronic',name:'电子舞曲',bpm:124,rows:[[0,4,8,12],[4,12],[2,6,10,14]]},
 {id:'hiphop',name:'Hip-Hop',bpm:88,rows:[[0,3,7,10],[4,12],[0,3,6,8,11,14]]},
 {id:'funk',name:'Funk',bpm:108,rows:[[0,3,8,10,15],[4,7,12],[0,2,3,6,8,10,11,14]]},
 {id:'jazz',name:'摇摆爵士',bpm:96,rows:[[0,8],[4,12],[0,3,4,7,8,11,12,15]]},
 {id:'calm',name:'舒缓伴奏',bpm:72,rows:[[0,8],[12],[2,6,10,14]]},
];
type Hit=RhythmProject['nodes'][number];
export function templateEvents(template:BeatTemplate){
 return template.rows.flatMap((row,i)=>row.map(step=>({step,voice:beatVoices[i],velocity:level[beatVoices[i]]}))).sort((a,b)=>a.step-b.step);
}
/** Adds missing template events only, preserving all notes, tracks and project tempo. */
export function layerTemplate(project:RhythmProject,bar:number,template:BeatTemplate,before:()=>void,make:(phase:number,track:number,midi:number)=>Hit){
 if(project.meter!=='4/4')return {count:0,reason:'此模板为 4/4；请先确认当前工程拍号。'};
 if(!Number.isInteger(bar)||bar<0||bar>=(project.bars??1))return {count:0,reason:'没有可应用的小节'};
 const rows=pattern(project,bar,16),missing=templateEvents(template).filter(e=>!rows[e.voice][e.step].hit);
 if(!missing.length)return {count:0,reason:'本小节已有这些鼓点，未修改'};
 if(project.nodes.length+missing.length>640)return {count:0,reason:'节拍容量不足，未修改'};
 const tracks=Object.fromEntries(beatVoices.map(v=>[v,percussionTrack(project,v)])) as Record<BeatVoice,number>;
 before();
 for(const e of missing){
   const hit=make(e.step/16,tracks[e.voice],drumMidi[e.voice]);hit.bar=bar;hit.velocity=e.velocity;hit.sound=e.voice;project.nodes.push(hit);
 }
 return {count:missing.length,reason:'已添加 '+missing.length+' 个鼓点；速度、旧鼓点和旋律不变。'};
}
