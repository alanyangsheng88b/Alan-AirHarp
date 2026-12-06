export const VJ_STYLES=[
 {id:'hard-techno',label:'Hard Techno',power:145,bpm:160,scenes:[0,2,12,17]},
 {id:'techno',label:'Techno',power:115,bpm:132,scenes:[0,2,4,12]},
 {id:'house',label:'House',power:105,bpm:124,scenes:[3,15,17,18]},
 {id:'trance',label:'Trance',power:110,bpm:140,scenes:[10,11,12,15]},
 {id:'dubstep',label:'Dubstep',power:150,bpm:140,scenes:[1,5,7,13]},
 {id:'dnb',label:'Drum & Bass',power:135,bpm:174,scenes:[3,12,17,19]},
 {id:'hiphop',label:'Hip-Hop',power:90,bpm:90,scenes:[3,8,15,16]},
 {id:'ambient',label:'Ambient',power:45,bpm:75,scenes:[6,9,11,14]},
 {id:'classical',label:'Classical',power:60,bpm:100,scenes:[9,15,16,19]},
 {id:'cinematic',label:'Cinematic',power:85,bpm:95,scenes:[0,10,13,14]},
 {id:'custom',label:'自定义',power:100,bpm:120,scenes:Array.from({length:20},(_,i)=>i)}
] as const;
export type VJPreset={version:1;scene:number;style:string;power:number;bpm:number;quality:string;offset:number;aspect:string;auto:boolean;orbit:boolean;reduced:boolean;second:number;blendMode:string;mix:number;bloom:number;vignette:number;grain:number;exposure:number;feedback:number};
const bounded=(v:unknown,lo:number,hi:number,fallback:number)=>typeof v==='number'&&Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):fallback;
const pick=(v:unknown,allowed:readonly string[],fallback:string)=>typeof v==='string'&&allowed.includes(v)?v:fallback;
export function validatePreset(raw:unknown):VJPreset{
 if(!raw||typeof raw!=='object'||(raw as Record<string,unknown>).version!==1)throw Error('无效的 VJ 预设版本');
 const p=raw as Record<string,unknown>;return {version:1,scene:p.scene===20?20:Math.round(bounded(p.scene,0,19,0)),style:pick(p.style,VJ_STYLES.map(s=>s.id),'custom'),power:bounded(p.power,0,200,100),bpm:bounded(p.bpm,40,240,120),quality:pick(p.quality,['.65','1','1.5'],'1'),offset:bounded(p.offset,-150,150,0),aspect:pick(p.aspect,['16/9','9/16','1/1'],'16/9'),auto:p.auto===true,orbit:p.orbit!==false,reduced:p.reduced===true,second:p.second===20?20:Math.round(bounded(p.second,-1,19,-1)),blendMode:pick(p.blendMode,['crossfade','add','screen'],'crossfade'),mix:bounded(p.mix,0,100,35),bloom:bounded(p.bloom,0,100,35),vignette:bounded(p.vignette,0,100,25),grain:bounded(p.grain,0,100,0),exposure:bounded(p.exposure,50,150,100),feedback:bounded(p.feedback,0,90,35)};
}
export function nextScene(style:string,current:number){const s=VJ_STYLES.find(s=>s.id===style)??VJ_STYLES[VJ_STYLES.length-1];const list:readonly number[]=s.scenes;return list[(list.indexOf(current)+1)%list.length];}
