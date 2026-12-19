import type {RhythmProject} from './rhythm-lab.ts';
import {beatVoices,columns,level,pattern,percussionTrack,type BeatVoice} from './rhythm-step-model.ts';
import {drumMidi} from './rhythm-workstation-model.ts';

export type BeatTemplate={id:string;name:string;bpm:number;rows:ReadonlyArray<readonly number[]>;meter?:string;velocities?:ReadonlyArray<readonly number[]>};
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
 return template.rows.flatMap((row,i)=>row.map((step,j)=>({step,voice:beatVoices[i],velocity:template.velocities?.[i]?.[j]??level[beatVoices[i]]}))).sort((a,b)=>a.step-b.step);
}
/** Adds missing template events only, preserving all notes, tracks and project tempo. */
export function layerTemplate(project:RhythmProject,bar:number,template:BeatTemplate,before:()=>void,make:(phase:number,track:number,midi:number)=>Hit){
 const meter=template.meter??'4/4';
 if(project.meter!==meter)return {count:0,reason:'此模板为 '+meter+'；请先确认当前工程拍号。'};
 if(!Number.isInteger(bar)||bar<0||bar>=(project.bars??1))return {count:0,reason:'没有可应用的小节'};
 const rows=pattern(project,bar,16),missing=templateEvents(template).filter(e=>!rows[e.voice][e.step].hit);
 if(!missing.length)return {count:0,reason:'本小节已有这些鼓点，未修改'};
 if(project.nodes.length+missing.length>640)return {count:0,reason:'节拍容量不足，未修改'};
 const tracks=Object.fromEntries(beatVoices.map(v=>[v,percussionTrack(project,v)])) as Record<BeatVoice,number>;
 before();
 for(const e of missing){
   const hit=make(e.step/columns(meter,16),tracks[e.voice],drumMidi[e.voice]);hit.bar=bar;hit.velocity=e.velocity;hit.sound=e.voice;project.nodes.push(hit);
 }
 return {count:missing.length,reason:'已添加 '+missing.length+' 个鼓点；速度、旧鼓点和旋律不变。'};
}

export const customTemplateKey='alan-airharp-rhythm-templates-v1';
export const maxCustomTemplates=12;
const validMeter=(meter:unknown):meter is string=>typeof meter==='string'&&/^(?:[1-9]|1[0-6])\/[248]$/.test(meter);
const validName=(name:unknown):name is string=>typeof name==='string'&&name.trim()===name&&name.length>0&&name.length<=32&&!/[\u0000-\u001f]/.test(name);
function isCustom(value:unknown):value is BeatTemplate{
 if(!value||typeof value!=='object')return false;
 const t=value as Partial<BeatTemplate>;
 if(typeof t.id!=='string'||!/^custom:[a-z0-9-]{1,64}$/.test(t.id)||!validName(t.name)||!Number.isFinite(t.bpm)||(t.bpm??0)<30||(t.bpm??0)>240||!validMeter(t.meter)||!Array.isArray(t.rows)||t.rows.length!==3||!Array.isArray(t.velocities)||t.velocities.length!==3)return false;
 const width=columns(t.meter,16);
 return t.rows.some(row=>Array.isArray(row)&&row.length>0)&&t.rows.every((row,i)=>{
  const vel=t.velocities?.[i];
  return Array.isArray(row)&&Array.isArray(vel)&&row.length===vel.length&&row.length<=width&&row.every((step,j)=>Number.isInteger(step)&&step>=0&&step<width&&(j===0||step>row[j-1])&&typeof vel[j]==='number'&&Number.isFinite(vel[j])&&vel[j]>=0&&vel[j]<=1);
 });
}
export function readCustomTemplates(raw:string|null):BeatTemplate[]{
 if(!raw||raw.length>65536)return [];
 try{const data:unknown=JSON.parse(raw);if(!Array.isArray(data))return [];
 const seen=new Set<string>();return data.filter(isCustom).filter(t=>{if(seen.has(t.id))return false;seen.add(t.id);return true;}).slice(0,maxCustomTemplates);
 }catch{return [];}
}
export function captureTemplate(project:RhythmProject,bar:number,name:string,id:string){
 if(!validName(name))return {reason:'请输入 1–32 个字符的模板名称。'};
 if(!validMeter(project.meter)||!Number.isInteger(bar)||bar<0||bar>=(project.bars??1))return {reason:'无法读取当前小节。'};
 const grid=pattern(project,bar,16),rows:number[][]=[],velocities:number[][]=[];
 for(const voice of beatVoices){
  const cells=grid[voice];
  if(cells.some(c=>c.on&&c.locked))return {reason:'本小节含叠加或跨小节鼓点，不能无损另存为模板。'};
  const steps:number[]=[],levels:number[]=[];
  cells.forEach((c,i)=>{if(c.on&&c.hit){steps.push(i);levels.push(c.hit.velocity);}});rows.push(steps);velocities.push(levels);
 }
 if(!rows.some(row=>row.length))return {reason:'先在当前小节添加底鼓、军鼓或闭镲。'};
 const template={id,name,bpm:project.bpm,meter:project.meter,rows,velocities};
 return isCustom(template)?{template,reason:'已保存本小节鼓点与力度。'}:{reason:'小节数据超出模板范围。'};
}
