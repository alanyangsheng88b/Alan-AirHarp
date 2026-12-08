import {pianoSamples,fillPianoFallback} from './piano-samples';
import {fillAnatomyKick,sanitizeAnatomyKick,type AnatomyKick} from './sound-anatomy-model';
import * as Tone from 'tone';
import type {BeatWindow} from './sequencer-pro';
import {renderModularVoice} from './modular-voice';
import {TrackRack} from './track-fx-engine';
import type {TrackFx} from './track-fx-model';
import type {ModularPatch} from './modular-model';
import {laneValue,type Keyframe} from './daw-model';
import {prepareOfflineEngine,scheduleOfflineLegacy,scheduleOfflineDrum,type EngineType,type DrumKind,createOfflineMaster,type MasterSnapshot} from './audio-engine';
import {scheduleSoundLayer} from './offline-sound-layer';
import type {Patch} from './sound-design-model';
import {createEventDSP} from './event-dsp';
import type {NodeDSP} from './node-dsp-model';
import {wavPCM,type PCMDepth} from './wav-pcm.ts';
export type StemNote={piano?:boolean;track:number;at:number;duration:number;midi:number;velocity:number;tempoBpm?:number;beatWindow?:BeatWindow;dsp?:NodeDSP;layer?:Patch}&({patch:ModularPatch;engine?:never;drum?:never}|{engine:EngineType;sustain:number;patch?:never;drum?:never}|{drum:DrumKind;patch?:never;engine?:never;anatomyKick?:AnatomyKick});
export type StemMix={volume:number;pan?:number};
export const wav16=(buffer:AudioBuffer)=>wavPCM(buffer,16);
export async function renderStem(notes:StemNote[],track:number,bars:number,barSeconds:number,bpm:number,fx:TrackFx,mix:StemMix,keys:Keyframe[],rate=44100,depth:PCMDepth=16,timeAtBar:(bar:number)=>number=bar=>bar*barSeconds,beatUnit=4,bpmAtBeat:(beat:number)=>number=()=>bpm){
 const duration=timeAtBar(bars)+6;
 if(!Number.isFinite(duration)||duration<=0||duration>300)throw Error('单次离线渲染上限 300 秒，请缩短编曲');
 if(rate!==44100&&rate!==48000)throw Error('仅支持 44.1 / 48 kHz');
 const legacy=notes.some(n=>!n.patch);if(notes.length>(legacy?256:8000))throw Error(legacy?'旧音源离线渲染每轨最多 256 音符，请拆分工程':'离线音符数量超限');
 const points=Array.from({length:Math.ceil(bars*32)+1},(_,i)=>{const at=i/32;return {at:timeAtBar(at),gain:laneValue(keys,track,'volume',at,mix.volume),pan:laneValue(keys,track,'pan',at,mix.pan??0),cutoff:laneValue(keys,track,'cutoff',at,20000)};});
 if(!legacy){
  const ctx=new OfflineAudioContext(2,Math.ceil(duration*rate),rate),unused=ctx.createGain();unused.gain.value=0;
  const rack=new TrackRack(ctx,ctx.destination,unused,unused,unused,{fx,bpm});
  for(const n of notes)if(n.patch){const g=createEventDSP(ctx,rack.input,n.dsp,(out,dest)=>out.connect(dest));renderModularVoice(ctx,g?.input??rack.input,n.patch,n.midi,n.velocity,n.at,n.duration,undefined,n.tempoBpm??bpm,n.at,n.beatWindow);}
  rack.offlineMacro(fx,bars*beatUnit,beat=>timeAtBar(beat/beatUnit),bpmAtBeat);rack.offlineMix(points);return wavPCM(await ctx.startRendering(),depth);
 }
 const context=new Tone.OfflineContext(2,duration,rate),unused=context.createGain(),dispose:(()=>void)[]=[];unused.gain.value=0;
 try{
  const engines=new Set(notes.flatMap(n=>n.engine?[n.engine]:[]));for(const type of engines)await prepareOfflineEngine(context,type);
  const output=new Tone.Gain({context,gain:1}).toDestination();dispose.push(()=>output.dispose());
  const rack=new TrackRack(context,output,unused,unused,unused,{fx,bpm});
  for(const n of notes)scheduleEvent(context,rack.input,n,dispose,bpm);
  rack.offlineMacro(fx,bars*beatUnit,beat=>timeAtBar(beat/beatUnit),bpmAtBeat);rack.offlineMix(points);const result=await context.render(),buffer=result.get();if(!buffer)throw Error('离线渲染没有返回 AudioBuffer');return wavPCM(buffer,depth);
 }finally{for(const fn of dispose)fn();context.dispose();}
}

function scheduleEvent(context:Tone.OfflineContext,dest:AudioNode,n:StemNote,dispose:(()=>void)[],bpm:number){const graph=createEventDSP(context,dest,n.dsp,(out,target)=>Tone.connect(out,target)),input=graph?.input??dest;if(graph)dispose.push(graph.dispose);if(n.piano){const sample=pianoSamples.enabled?pianoSamples.lookup(n.midi,n.velocity):null,buffer=sample?.buffer??context.createBuffer(1,Math.ceil(context.sampleRate*3.2),context.sampleRate);if(!sample)fillPianoFallback(buffer.getChannelData(0),context.sampleRate,n.midi);const source=context.createBufferSource(),gain=context.createGain();source.buffer=buffer;source.playbackRate.value=sample?.rate??1;gain.gain.value=Math.max(.02,Math.min(1,n.velocity))*(sample?.buffer?.numberOfChannels===2?.32:.23);source.connect(gain);Tone.connect(gain,input);source.start(n.at);gain.gain.setTargetAtTime(0,n.at+n.duration,.035);source.stop(n.at+n.duration+.18);dispose.push(()=>{source.disconnect();gain.disconnect();});}else if(n.patch)renderModularVoice(context,input,n.patch,n.midi,n.velocity,n.at,n.duration,undefined,n.tempoBpm??bpm,n.at,n.beatWindow);else if(n.engine)dispose.push(scheduleOfflineLegacy(context,input,n.engine,n.sustain,n.midi,n.velocity,n.at,n.duration));else if(n.drum==='kick'&&n.anatomyKick){const p=sanitizeAnatomyKick(n.anatomyKick),b=context.createBuffer(1,Math.ceil(context.sampleRate*p.duration),context.sampleRate);fillAnatomyKick(b.getChannelData(0),context.sampleRate,p,n.velocity);const source=context.createBufferSource();source.buffer=b;source.connect(input);source.start(n.at);dispose.push(()=>source.disconnect());}else if(n.drum)dispose.push(scheduleOfflineDrum(context,input,n.drum,n.midi,n.velocity,n.at,n.duration));if(!n.patch&&n.layer?.enabled)dispose.push(scheduleSoundLayer(context,input,n.layer,n.midi,n.velocity,n.at,n.duration));}
export type ProjectTrack={track:number;fx:TrackFx;mix:StemMix&{bus?:number;delaySend?:number;reverbSend?:number}};
/** All supported events share the same offline context, master and FX sends. */
export async function renderProjectMix(notes:StemNote[],tracks:ProjectTrack[],bars:number,barSeconds:number,bpm:number,keys:Keyframe[],master:MasterSnapshot,levels:readonly number[],rate=44100,depth:PCMDepth=16,bus?:0|1,timeAtBar:(bar:number)=>number=bar=>bar*barSeconds,beatUnit=4,bpmAtBeat:(beat:number)=>number=()=>bpm){
 const duration=timeAtBar(bars)+6;
 if(!Number.isFinite(duration)||duration<=0||duration>300||![44100,48000].includes(rate))throw Error('无效工程长度或采样率');
 if(notes.length>2000||notes.filter(n=>!n.patch).length>512)throw Error('工程离线渲染容量上限，请拆分工程');
 const context=new Tone.OfflineContext(2,duration,rate),dispose:(()=>void)[]=[];
 try{
  for(const type of new Set(notes.flatMap(n=>n.engine?[n.engine]:[])))await prepareOfflineEngine(context,type);
  const graph=bus===undefined?await createOfflineMaster(context,master,levels):(()=>{const groupA=new Tone.Gain({context,gain:bus===0?levels[0]??1:0}).toDestination(),groupB=new Tone.Gain({context,gain:bus===1?levels[1]??1:0}).toDestination(),delay=context.createGain(),reverb=context.createGain();delay.gain.value=reverb.gain.value=0;return {groupA,groupB,delay,reverb,dispose:()=>{groupA.dispose();groupB.dispose();delay.disconnect();reverb.disconnect();}};})();dispose.push(graph.dispose);
  for(const {track,fx,mix} of tracks){
   const rack=new TrackRack(context,graph.groupA,graph.groupB,graph.delay,graph.reverb,{fx,bpm});rack.offlineRouting(mix.bus??0,mix.delaySend??0,mix.reverbSend??0);
   for(const n of notes.filter(n=>n.track===track))scheduleEvent(context,rack.input,n,dispose,bpm);
   rack.offlineMacro(fx,bars*beatUnit,beat=>timeAtBar(beat/beatUnit),bpmAtBeat);rack.offlineMix(Array.from({length:Math.ceil(bars*32)+1},(_,i)=>{const at=i/32;return {at:timeAtBar(at),gain:laneValue(keys,track,'volume',at,mix.volume),pan:laneValue(keys,track,'pan',at,mix.pan??0),cutoff:laneValue(keys,track,'cutoff',at,20000)};}));
  }
  const result=await context.render(),buffer=result.get();if(!buffer)throw Error('母线渲染未返回 AudioBuffer');return wavPCM(buffer,depth);
 }finally{for(const fn of dispose.reverse())fn();context.dispose();}
}
