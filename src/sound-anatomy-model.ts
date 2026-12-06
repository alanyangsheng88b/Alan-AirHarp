/** Educational kick model, not a measurement of the Tone drum engine. */
export const midiHz=(midi:number)=>440*Math.pow(2,(midi-69)/12);
export const beatMs=(bpm:number)=>60000/Math.max(30,Math.min(240,bpm));
export function kickSample(t:number,hz:number,decay:number,drive:number){
 if(t<0||t>=decay)return 0;
 const tau=.016,start=hz*8;
 const phase=2*Math.PI*(hz*t+(start-hz)*tau*(1-Math.exp(-t/tau)));
 const envelope=Math.min(1,t/.0015)*Math.exp(-4*t/decay)*Math.min(1,(decay-t)/.008);
 return Math.tanh(Math.sin(phase)*drive)*envelope/Math.tanh(drive);
}
export const hardcoreLayers=[
 {sound:'kick',label:'底鼓',color:'#c67555',steps:[0,4,8,12,14],midi:53},
 {sound:'clap',label:'拍手 / 军鼓',color:'#54b5bc',steps:[4,12],midi:60},
 {sound:'hat',label:'踩镲',color:'#d7b773',steps:[2,3,6,7,10,11,14,15],midi:60},
 {sound:'synth',label:'合成器',color:'#a68bd4',steps:[0,4,7,10],midi:65},
] as const;

export const anatomyPresets=[
 {name:'Hardcore',bpm:180,layers:hardcoreLayers},
 {name:'House',bpm:124,layers:[{sound:'kick',steps:[0,4,8,12],midi:60},{sound:'clap',steps:[4,12],midi:60},{sound:'hat',steps:[2,6,10,14],midi:60},{sound:'bass',steps:[2,6,9,14],midi:48}]},
 {name:'Techno',bpm:136,layers:[{sound:'kick',steps:[0,4,8,12],midi:60},{sound:'rim',steps:[3,11],midi:60},{sound:'hat',steps:[0,2,4,6,8,10,12,14,15],midi:60},{sound:'bass',steps:[1,5,9,13],midi:48}]},
 {name:'Trance',bpm:138,layers:[{sound:'kick',steps:[0,4,8,12],midi:60},{sound:'clap',steps:[4,12],midi:60},{sound:'hat',steps:[2,6,10,14],midi:60},{sound:'bass',steps:[2,6,10,14],midi:48},{sound:'synth',steps:[1,3,5,7,9,11,13,15],midi:69}]},
 {name:'Dubstep',bpm:140,layers:[{sound:'kick',steps:[0,3,10],midi:60},{sound:'snare',steps:[8],midi:60},{sound:'hat',steps:[0,2,6,9,12,15],midi:60},{sound:'bass',steps:[0,6,10,14],midi:48}]},
 {name:'Drum & Bass',bpm:174,layers:[{sound:'kick',steps:[0,10],midi:60},{sound:'snare',steps:[4,12],midi:60},{sound:'hat',steps:[0,2,4,6,8,10,12,14,15],midi:60},{sound:'bass',steps:[0,3,8,11],midi:48}]},
 {name:'Ambient',bpm:65,layers:[{sound:'kick',steps:[0],midi:60},{sound:'open',steps:[8],midi:60},{sound:'synth',steps:[0,8],midi:64},{sound:'bass',steps:[0],midi:48}]}
] as const;

/** Parameters shared by live Transport, offline rendering and teaching preview. Seconds and Hz. */
export type AnatomyKick={hz:number;duration:number;drive:number;attack:number;decay:number;sustain:number;release:number;pitchRatio:number;pitchDecay:number;cutoff:number};
export const defaultAnatomyKick:AnatomyKick={hz:midiHz(29),duration:.3,drive:3,attack:.0015,decay:.12,sustain:.08,release:.08,pitchRatio:8,pitchDecay:.016,cutoff:12000};
export function sanitizeAnatomyKick(value:unknown):AnatomyKick{
 const raw=value&&typeof value==='object'?value as Record<string,unknown>:{};
 const bounded=(key:keyof AnatomyKick,min:number,max:number)=>{const v=raw[key];return typeof v==='number'&&Number.isFinite(v)?Math.min(max,Math.max(min,v)):defaultAnatomyKick[key];};
 return {hz:bounded('hz',25,150),duration:bounded('duration',.06,.5),drive:bounded('drive',.01,8),attack:bounded('attack',.0005,.04),decay:bounded('decay',.005,.4),sustain:bounded('sustain',0,1),release:bounded('release',.005,.4),pitchRatio:bounded('pitchRatio',1,16),pitchDecay:bounded('pitchDecay',.002,.08),cutoff:bounded('cutoff',80,18000)};
}
export function anatomyEnvelope(t:number,p:AnatomyKick){
 if(t<0||t>=p.duration)return 0;
 const attack=Math.min(p.attack,p.duration*.4),release=Math.min(p.release,p.duration-attack),decay=Math.min(p.decay,p.duration-attack-release),level=t<attack?t/attack:1-(1-p.sustain)*Math.min(1,(t-attack)/Math.max(.0001,decay));
 return level*Math.min(1,(p.duration-t)/release);
}
export function anatomyKickSample(t:number,p:AnatomyKick){
 const phase=2*Math.PI*p.hz*(t+(p.pitchRatio-1)*p.pitchDecay*(1-Math.exp(-t/p.pitchDecay)));
 return Math.tanh(Math.sin(phase)*p.drive)/Math.tanh(p.drive)*anatomyEnvelope(t,p);
}
export function fillAnatomyKick(samples:Float32Array,rate:number,raw:AnatomyKick,velocity=1){
 const p=sanitizeAnatomyKick(raw),a=1-Math.exp(-2*Math.PI*Math.min(rate*.45,p.cutoff)/rate);let y=0;
 for(let i=0;i<samples.length;i++){const t=i/rate;y+=a*(anatomyKickSample(t,p)-y);samples[i]=i===samples.length-1?0:y*Math.min(1,Math.max(0,velocity))*.45*Math.min(1,Math.max(0,(samples.length-1-i)/(rate*.002)));}
}
