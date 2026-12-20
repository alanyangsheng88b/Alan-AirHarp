import {sanitizeModular,type ModularPatch} from './modular-model.ts';
import {sanitizeRoutes,type ModRoute} from './studio-modulation.ts';
import {sanitizeTrackFxList,TRACK_COUNT,fxKinds,type Port,type TrackFx} from './track-fx-model.ts';
export type Wave = 'sine'|'triangle'|'square'|'sawtooth'|'pulse'|'noise'|'stack';
export type FilterKind = 'lowpass'|'highpass'|'bandpass'|'notch';
export type Patch = {modular?:ModularPatch;enabled:boolean;wave:Wave;mix:number;octave:number;detune:number;width:number;layer:number;attack:number;decay:number;sustain:number;release:number;filter:FilterKind;cutoff:number;q:number;env:number;filterDecay:number;velocity:number;delayOn:boolean;time:number;feedback:number;tone:number;wet:number;ping:boolean;sync:string;bpm:number;lfoRate:number;lfoDepth:number};
export const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
export const presets:Record<string,Partial<Patch>>={
 Pluck:{wave:'sawtooth',attack:.002,decay:.3,sustain:.05,release:.184,cutoff:800,env:3.2,filterDecay:.184},
 Harp:{wave:'triangle',attack:.004,decay:.6,sustain:.02,release:.8,cutoff:2500,env:1.4},
 Guitar:{wave:'triangle',attack:.003,decay:.36,sustain:.06,release:.25,cutoff:1100,env:2},
 Bell:{wave:'sine',attack:.002,decay:1.2,sustain:.04,release:1.4,cutoff:5000,env:.8,layer:.3,detune:7},
 Pad:{wave:'stack',attack:.65,decay:.8,sustain:.7,release:1.5,cutoff:1800,env:.5,layer:.7},
 Bass:{wave:'square',octave:-1,attack:.008,decay:.18,sustain:.55,release:.15,cutoff:450,env:2}
};
export const defaults:Patch={enabled:false,wave:'sawtooth',mix:.35,octave:0,detune:0,width:.5,layer:.25,attack:.002,decay:.3,sustain:.05,release:.184,filter:'lowpass',cutoff:800,q:.7,env:3.2,filterDecay:.184,velocity:0,delayOn:false,time:.375,feedback:.45,tone:2600,wet:.22,ping:true,sync:'free',bpm:120,lfoRate:4,lfoDepth:0};
export const bounds:Partial<Record<keyof Patch,[number,number,number]>>={mix:[0,1,.01],octave:[-2,2,1],detune:[-100,100,1],width:[.05,.95,.01],layer:[0,1,.01],attack:[.002,2,.001],decay:[.005,3,.005],sustain:[0,1,.01],release:[.005,4,.005],cutoff:[20,18000,1],q:[.1,12,.1],env:[-4,4,.1],filterDecay:[.005,3,.005],velocity:[0,1,.01],time:[.01,2,.001],feedback:[0,.78,.01],tone:[100,16000,10],wet:[0,1,.01],bpm:[30,240,1],lfoRate:[.1,20,.1],lfoDepth:[0,100,1]};
export const divisions:Record<string,number>={'4n':1,'8n':.5,'8d':.75,'8t':1/3,'16n':.25,'16d':.375,'16t':1/6};
export function delaySeconds(p:Patch){return clamp(p.sync==='free'?p.time:60/p.bpm*(divisions[p.sync]??1),.01,2);}
export function sanitize(value:unknown):Patch {
 const src=value&&typeof value==='object'?value as Record<string,unknown>:{}, p={...defaults};
 for(const key of Object.keys(bounds) as (keyof Patch)[]){const v=src[key];const b=bounds[key]!;if(typeof v==='number'&&Number.isFinite(v))Object.assign(p,{[key]:clamp(v,b[0],b[1])});}
 for(const key of ['enabled','delayOn','ping'] as const)if(typeof src[key]==='boolean')p[key]=src[key];
 if(['sine','triangle','square','sawtooth','pulse','noise','stack'].includes(String(src.wave)))p.wave=src.wave as Wave;
 if(['lowpass','highpass','bandpass','notch'].includes(String(src.filter)))p.filter=src.filter as FilterKind;
 if(src.sync==='free'||Object.hasOwn(divisions,String(src.sync)))p.sync=String(src.sync);const modular=sanitizeModular(src.modular);if(modular)p.modular=modular;
 return p;
}
export function envelopeAt(p:Patch,t:number,hold:number){
 if(t<0)return 0;
 const held=(x:number)=>x<p.attack?x/p.attack:x<p.attack+p.decay?1-(1-p.sustain)*(x-p.attack)/p.decay:p.sustain;
 return t<=hold?held(t):held(hold)*Math.max(0,1-(t-hold)/p.release);
}
export function echoGain(p:Patch,n:number){return n===0?1:p.wet*Math.pow(p.feedback,n-1);}
export function pulseCoefficients(width:number){const real=new Float32Array(65),imag=new Float32Array(65);for(let n=1;n<real.length;n++){real[n]=2*Math.sin(2*Math.PI*n*width)/(Math.PI*n);imag[n]=2*(1-Math.cos(2*Math.PI*n*width))/(Math.PI*n);}return {real,imag};}

export type AutomationPoint={phase:number;key:'cutoff'|'q'|'mix'|'feedback'|'wet'|'detune';value:number};
export type GraphPosition={port:Port;x:number;y:number};
export function sanitizeGraphLayout(raw:unknown):GraphPosition[][]{const ports:readonly Port[]=['input',...fxKinds,'output'];return Array.from({length:TRACK_COUNT},(_,i)=>{const list=Array.isArray(raw)&&Array.isArray(raw[i])?raw[i]:[];const seen=new Set<Port>();const result:GraphPosition[]=[];for(const n of list){if(!n||!ports.includes(n.port)||seen.has(n.port)||!Number.isFinite(n.x)||!Number.isFinite(n.y))continue;seen.add(n.port);result.push({port:n.port,x:clamp(n.x,0,530),y:clamp(n.y,0,290)});}return result;});}
export type GraphView={x:number;y:number;w:number;h:number};
export type GraphGroup={id:number;ports:Port[]};
export type GraphWorkspace={view:GraphView;groups:GraphGroup[]};
export function sanitizeGraphWorkspace(raw:unknown):GraphWorkspace[]{const ports:readonly Port[]=['input',...fxKinds,'output'];return Array.from({length:TRACK_COUNT},(_,i)=>{const n=Array.isArray(raw)?raw[i]:null,v=n?.view,num=(x:unknown,lo:number,hi:number,f:number)=>typeof x==='number'&&Number.isFinite(x)?clamp(x,lo,hi):f,w=num(v?.w,220,1320,660);const seen=new Set<Port>(),ids=new Set<number>(),groups:GraphGroup[]=[];if(Array.isArray(n?.groups))for(const g of n.groups.slice(0,16)){if(!g||!Number.isInteger(g.id)||g.id<1||ids.has(g.id)||!Array.isArray(g.ports))continue;const members:Port[]=[...new Set<Port>(g.ports.filter((p:Port)=>ports.includes(p)&&!seen.has(p)))];if(members.length<2)continue;members.forEach(p=>seen.add(p));ids.add(g.id);groups.push({id:g.id,ports:members});}return {view:{x:num(v?.x,-1320,1320,0),y:num(v?.y,-700,700,0),w,h:w*350/660},groups};});}
export type SoundProject={graphWorkspace:GraphWorkspace[];graphLayout:GraphPosition[][];patch:Patch;tracks:(Patch|null)[];gesture:'off'|AutomationPoint['key'];gestureRight:'off'|AutomationPoint['key'];trackFx:TrackFx[];modulation:ModRoute[];automation:AutomationPoint[]};
export function sanitizeProject(value:unknown):SoundProject{
 const s=value&&typeof value==='object'?value as Record<string,unknown>:{};
 const tracks=Array.isArray(s.tracks)?s.tracks:[];
 const keys=['cutoff','q','mix','feedback','wet','detune'];
 const automation:AutomationPoint[]=[];
 if(Array.isArray(s.automation))for(const a of s.automation.slice(0,2048)){
  if(a&&keys.includes(a.key)&&Number.isFinite(a.phase)&&Number.isFinite(a.value)){const key=a.key as AutomationPoint['key'],b=bounds[key]!;automation.push({key,phase:clamp(a.phase,0,.999999),value:clamp(a.value,b[0],b[1])});}
 }
 return {graphWorkspace:sanitizeGraphWorkspace(s.graphWorkspace),graphLayout:sanitizeGraphLayout(s.graphLayout),patch:sanitize(s.patch),tracks:Array.from({length:TRACK_COUNT},(_,i)=>tracks[i]?sanitize(tracks[i]):null),gesture:keys.includes(String(s.gesture))?s.gesture as SoundProject['gesture']:'off',gestureRight:keys.includes(String(s.gestureRight))?s.gestureRight as SoundProject['gestureRight']:'off',trackFx:sanitizeTrackFxList(s.trackFx),modulation:sanitizeRoutes(s.modulation),automation};
}
export function automationValue(points:AutomationPoint[],key:AutomationPoint['key'],phase:number):number|undefined{
 const lane=points.filter(p=>p.key===key).sort((a,b)=>a.phase-b.phase);
 if(!lane.length)return undefined;
 const next=lane.find(p=>p.phase>=phase)??{...lane[0],phase:lane[0].phase+1};
 const prev=[...lane].reverse().find(p=>p.phase<=phase)??{...lane[lane.length-1],phase:lane[lane.length-1].phase-1};
 return next.phase===prev.phase?prev.value:prev.value+(next.value-prev.value)*(phase-prev.phase)/(next.phase-prev.phase);
}
