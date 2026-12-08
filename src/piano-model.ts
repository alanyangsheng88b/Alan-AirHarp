// Piano notes use seconds on the shared audio clock, MIDI pitch 21–108.
export type PianoNote={midi:number;at:number;duration:number;velocity:number;hand:'left'|'right'};
export type PianoFrame={notes:readonly PianoNote[];position:number;held:readonly number[];low:number;high:number;theme:string;hands:boolean;activeHands?:readonly {midi:number;hand:PianoNote['hand']}[]};
export const pianoBlack=(m:number)=>[1,3,6,8,10].includes(m%12);
export const pianoName=(m:number)=>['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][m%12]+(Math.floor(m/12)-1);
export function pianoKeys(low=21,high=108){let white=0;const keys=[];for(let midi=low;midi<=high;midi++){const black=pianoBlack(midi);keys.push({midi,black,x:black?white-.5:white});if(!black)white++;}return {keys,white};}
export const handFor=(midi:number):PianoNote['hand']=>midi<60?'left':'right';
export function validPianoNotes(notes:readonly PianoNote[]):PianoNote[]{if(notes.length>10000)throw Error('乐谱超过 10000 音符');return notes.filter(n=>Number.isInteger(n.midi)&&n.midi>=21&&n.midi<=108&&Number.isFinite(n.at)&&n.at>=0&&Number.isFinite(n.duration)&&n.duration>0&&Number.isFinite(n.velocity)&&n.velocity>0).map(n=>({...n,velocity:Math.min(1,n.velocity)})).sort((a,b)=>a.at-b.at||a.midi-b.midi);}
export function originalPiano():PianoNote[]{const notes:PianoNote[]=[];const melody=[60,64,67,72,69,67,64,62,65,69,72,76,74,72,69,67];melody.forEach((m,i)=>notes.push({midi:m,at:i*.5,duration:.43,velocity:.72,hand:'right'}));[48,45,41,43].forEach((m,i)=>{for(const d of [0,7,12])notes.push({midi:m+d,at:i*2,duration:1.75,velocity:.48,hand:'left'});});return validPianoNotes(notes);}
// Standard MIDI file format 0/1, PPQN and tempo events. Format 2/SMPTE intentionally rejected.
export function readPianoMidi(buffer:ArrayBuffer):PianoNote[]{const d=new DataView(buffer),tag=(p:number)=>String.fromCharCode(...new Uint8Array(buffer,p,4));if(d.byteLength<14||tag(0)!=='MThd'||d.getUint32(4)<6)throw Error('无效 MIDI');const format=d.getUint16(8),tracks=d.getUint16(10),ppq=d.getUint16(12);if(format>1||!ppq||ppq&0x8000||tracks>256)throw Error('仅支持 PPQN MIDI 0/1');let p=8+d.getUint32(4);const tempo=[{tick:0,us:500000}],raw:{midi:number;start:number;end:number;velocity:number}[]=[];for(let tr=0;tr<tracks;tr++){if(p+8>d.byteLength||tag(p)!=='MTrk')throw Error('MIDI 轨道损坏');const end=p+8+d.getUint32(p+4);p+=8;if(end>d.byteLength)throw Error('MIDI 截断');let tick=0,status=0;const held=new Map<number,{tick:number;v:number}[]>(),pedals=new Set<number>(),sustained=new Map<number,{midi:number;start:number;velocity:number}[]>();const flush=(ch:number)=>{for(const n of sustained.get(ch)??[])if(tick>n.start)raw.push({...n,end:tick});sustained.delete(ch);};const byte=()=>{if(p>=end)throw Error('MIDI 事件截断');return d.getUint8(p++);};const vlq=()=>{let v=0;for(let i=0;i<4;i++){const b=byte();v=v*128+(b&127);if(!(b&128))return v;}throw Error('MIDI VLQ 无效');};while(p<end){tick+=vlq();let b=byte();if(b<128){p--;b=status;}else if(b<240)status=b;if(b===255){status=0;const type=byte(),len=vlq();if(p+len>end)throw Error('MIDI meta 截断');if(type===81&&len===3){const us=d.getUint8(p)*65536+d.getUint8(p+1)*256+d.getUint8(p+2);if(us)tempo.push({tick,us});}p+=len;if(type===47)break;continue;}if(b===240||b===247){status=0;const length=vlq();p+=length;if(p>end)throw Error('MIDI sysex 截断');continue;}if(b<128||b>=240)throw Error('不支持的 MIDI 状态');const kind=b>>4,ch=b&15,midi=byte(),v=kind===12||kind===13?0:byte();if(ch===9)continue;const k=ch*128+midi;if(kind===11&&midi===64){if(v>=64)pedals.add(ch);else{pedals.delete(ch);flush(ch);}}else if(kind===9&&v){const q=held.get(k)??[];q.push({tick,v});held.set(k,q);}else if(kind===8||kind===9){const n=held.get(k)?.shift();if(n&&tick>n.tick){const note={midi,start:n.tick,velocity:n.v/127};if(pedals.has(ch)){const q=sustained.get(ch)??[];q.push(note);sustained.set(ch,q);}else raw.push({...note,end:tick});}}if(raw.length>10000)throw Error('MIDI 音符太多');}for(const ch of sustained.keys())flush(ch);p=end;}tempo.sort((a,b)=>a.tick-b.tick);const seconds=(t:number)=>{let s=0,last=0,us=500000;for(const e of tempo){if(e.tick>t)break;s+=(e.tick-last)*us/ppq/1e6;last=e.tick;us=e.us;}return s+(t-last)*us/ppq/1e6;};return validPianoNotes(raw.map(n=>({midi:n.midi,at:seconds(n.start),duration:seconds(n.end)-seconds(n.start),velocity:n.velocity,hand:handFor(n.midi)})));}
export function writePianoMidi(notes:readonly PianoNote[]):Uint8Array{const events:{tick:number;off:boolean;midi:number;velocity:number;channel:number}[]=[];for(const n of validPianoNotes(notes)){const tick=Math.round(n.at*960),end=Math.max(tick+1,Math.round((n.at+n.duration)*960)),channel=n.hand==='left'?1:0;events.push({tick,off:false,midi:n.midi,velocity:Math.max(1,Math.round(n.velocity*127)),channel},{tick:end,off:true,midi:n.midi,velocity:0,channel});}events.sort((a,b)=>a.tick-b.tick||Number(b.off)-Number(a.off));const bytes=[0,255,81,3,7,161,32];const vlq=(n:number)=>{const a=[n&127];while((n=Math.floor(n/128)))a.unshift((n&127)|128);return a;};let t=0;for(const e of events){bytes.push(...vlq(e.tick-t),(e.off?128:144)|e.channel,e.midi,e.velocity);t=e.tick;}bytes.push(0,255,47,0);const len=bytes.length;return new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,(len>>>24)&255,(len>>>16)&255,(len>>>8)&255,len&255,...bytes]);}

/** Select a time interval in score seconds; preserve note attacks and clip ends. */
export function pianoSection(notes:readonly PianoNote[],from:number,to:number):PianoNote[]{
 if(!Number.isFinite(from)||!Number.isFinite(to)||from<0||to<=from)throw Error('无效练习区间');
 return notes.filter(n=>n.at>=from&&n.at<to).map(n=>({...n,duration:Math.min(n.duration,to-n.at)}));
}
/** Nearest unmatched onset, with timing deviation measured in real playback seconds. */
export function matchPianoNote(notes:readonly PianoNote[],matched:ReadonlySet<number>,midi:number,position:number,speed:number,tolerance=.22){
 let index=-1,error=Infinity;for(let i=0;i<notes.length;i++){const n=notes[i];if(n.at>position+tolerance*speed)break;if(n.midi!==midi||matched.has(i))continue;const delta=(position-n.at)/speed;if(Math.abs(delta)<=tolerance&&Math.abs(delta)<Math.abs(error)){index=i;error=delta;}}
 return {index,error};
}

/** Staff positions in logical pixels: treble E4 and bass G2 are bottom lines. */
export function pianoStaffStep(midi:number,hand:PianoNote['hand']){
 const step=(m:number)=>Math.floor(m/12)*7+[0,0,1,2,2,3,3,4,5,5,6,6][m%12];
 return (hand==='left'?138:74)-(step(midi)-step(hand==='left'?43:64))*4;
}
/** Deterministic chord-local finger assignment (not a biomechanical fingering solver). */
export function pianoFingering(notes:readonly PianoNote[]){
 const result=notes.map(()=>3);
 for(const hand of ['left','right'] as const){const groups=new Map<number,number[]>();notes.forEach((n,i)=>{if(n.hand!==hand)return;const t=Math.round(n.at*50),g=groups.get(t)??[];g.push(i);groups.set(t,g);});
 for(const group of groups.values()){group.sort((a,b)=>notes[a].midi-notes[b].midi);group.forEach((i,j)=>{const finger=group.length===1?3:1+Math.round(j*4/(group.length-1));result[i]=hand==='left'?6-finger:finger;});}}
 return result;
}
