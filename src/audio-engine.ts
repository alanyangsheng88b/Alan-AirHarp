import {PHYSICAL_VOICES,stealablePhysicalVoice,type AudioEventReport} from './realtime-sweep';
import {normalizePerformanceGain,outputSafetyCurve,performanceEngineVelocity} from './performance-dynamics';
import {pianoSamples,pianoSource,voiceToRetire,type PianoVoice} from './piano-samples';
import {fillAnatomyKick,sanitizeAnatomyKick,type AnatomyKick} from './sound-anatomy-model';
import {renderModularVoice} from './modular-voice';
import type {TransportVoiceHandle} from './transport-dispatch.ts';
import type {ModularPatch} from './modular-model';
import {sequencePeriod,activeSequenceStep,sequenceControlAt,type BeatWindow} from './sequencer-pro';
import {SignalRing} from './signal-ring';
import {analyzeSpectrum,VisualEventBus,rhythmKind} from './vj/audio-reactive';
import * as Tone from 'tone';
import {createEventDSP} from './event-dsp';
import {sanitizeNodeDSP,type NodeDSP} from './node-dsp-model';
import {TrackRack} from './track-fx-engine';
import {sanitizeTrackFxList,TRACK_COUNT,hasFxAutomation,fxAtBeat,macroGridBeat,type TrackFx} from './track-fx-model';
import {SoundDesignEngine} from './sound-design-engine';
import {defaults,sanitize,type Patch} from './sound-design-model';

export type EngineType = 'superwave' | 'karplus' | 'wavetable' | 'pad' | 'analog' | 'physical';
export type FilterType = 'lowpass' | 'bandpass' | 'highpass';

const VOICE_COUNT = 16; // at least 8 overlapping light-string plucks
const PITCH_RAMP_SECONDS = 0.04; // per spec: rampTo, not setValueAtTime, ~30-50ms
const PARAM_RAMP_SECONDS = 0.04;
const MUTE_RAMP_SECONDS = 0.08;
export const DEFAULT_REVERB_MIX = 0.28;
export const DEFAULT_DELAY_MIX = 0.22;
export const DEFAULT_CHORUS_MIX = 0.18;
export const DEFAULT_SUSTAIN = 0.75;
export const DEFAULT_BACKING_VOLUME = 0.7;

// Attack/decay/release are tuned per engine for character (a pad needs a
// slow swell, a pluck needs almost none); sustain *level* is the one piece
// shared across all of them and left as a live-adjustable control (see
// AudioEngine.setSustain), since "how much the note holds" is a much more
// generically useful knob than the timing shape underneath it.
const ENVELOPE_SHAPES: Record<EngineType, { attack: number; decay: number; release: number }> = {
  superwave: { attack: 0.02, decay: 0.15, release: 0.32 },
  karplus: { attack: 0.015, decay: 0.1, release: 0.35 },
  wavetable: { attack: 0.02, decay: 0.15, release: 0.32 },
  pad: { attack: 0.9, decay: 0.6, release: 1.8 },
  analog: { attack: 0.06, decay: 0.25, release: 0.6 },
  physical: { attack: .003, decay: .08, release: 1.6 },
};

function midiToFreq(midi: number): number {
  return Tone.Frequency(midi, 'midi').toFrequency();
}

export type Instrument = 'classical'|'steel'|'harp'|'guzheng'|'electric'|'light';
export type PluckProfile={reservationGeneration?:number;diagnosticNoteId?:number;performanceSource?:'gesture'|'pointer';brightness:number;decay:number;pitchBend:number;position?:number;damping?:number;sustain?:number;instrument?:Instrument;stringId?:number;holdPitch?:boolean;visualPosition?:import('./vj/audio-reactive').VJPosition};
interface Voice {
  readonly output: Tone.ToneAudioNode;
  trigger(freq: number, velocity: number, at?: number, profile?:PluckProfile): void;
  glideTo(freq: number): void;
  release(at?:number): void;
  setSustain(value: number): void;
  dispose(): void;
}

class SuperwaveVoice implements Voice {
  private osc:Tone.FatOscillator;
  private envelope: Tone.AmplitudeEnvelope;

  constructor(sustain: number,context=Tone.getContext()) {
    this.osc=new Tone.FatOscillator({context,type:'sawtooth',count:6,spread:28}).start();
    this.envelope=new Tone.AmplitudeEnvelope({context,...ENVELOPE_SHAPES.superwave,sustain});
    this.osc.connect(this.envelope);
  }

  get output(): Tone.ToneAudioNode {
    return this.envelope;
  }

  trigger(freq: number, velocity: number, at = Tone.now()): void {
    this.osc.frequency.setValueAtTime(freq, at);
    this.envelope.triggerAttack(at, velocity);
  }

  glideTo(freq: number): void {
    this.osc.frequency.rampTo(freq, PITCH_RAMP_SECONDS);
  }

  release(at?:number): void {
    this.envelope.triggerRelease(at);
  }

  setSustain(value: number): void {
    this.envelope.sustain = value;
  }

  dispose(): void {
    this.osc.dispose();
    this.envelope.dispose();
  }
}

class WorkletVoice implements Voice {
  private node: AudioWorkletNode;
  private envelope: Tone.AmplitudeEnvelope;
  private mode: 'message' | 'param';
  private physical: boolean;
  private scheduledPluck=false;

  constructor(processorName: 'ks-processor' | 'wavetable-processor' | 'physical-string-processor', mode: 'message' | 'param', shape: EngineType, sustain: number,context=Tone.getContext(),initialPluck?:{frequency:number;at:number;velocity:number},observe?:(e:AudioEventReport)=>void,cancelReservation?:(generation:number,active:boolean)=>void) {
    this.mode = mode;
    this.physical = shape === 'physical';
    this.envelope=new Tone.AmplitudeEnvelope({context,...ENVELOPE_SHAPES[shape],sustain});this.scheduledPluck=Boolean(initialPluck);
    // Tone.getContext().rawContext is NOT a native BaseAudioContext — Tone
    // builds it via the `standardized-audio-context` ponyfill, which fails
    // the browser's internal instanceof check inside `new AudioWorkletNode()`
    // ("parameter 1 is not of type 'BaseAudioContext'"). Tone.Context's own
    // createAudioWorkletNode() exists specifically to paper over this
    // (it picks the native or ponyfilled AudioWorkletNode to match), so it
    // has to be used instead of constructing the node directly.
    this.node = context.createAudioWorkletNode(processorName, {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      ...(initialPluck?{processorOptions:{pluck:initialPluck}}:{}),
    });
    if(this.physical)this.node.port.onmessage=({data})=>{
      if(data?.type==='reservation-cancelled'&&Number.isSafeInteger(data.generation)&&typeof data.active==='boolean')cancelReservation?.(data.generation,data.active);
      if(data&&Number.isSafeInteger(data.id)&&['excited','processor-saturated','cancelled'].includes(data.stage))observe?.(data);
    };
    Tone.connect(this.node, this.envelope);
  }

  get output(): Tone.ToneAudioNode {
    return this.envelope;
  }

  trigger(freq: number, velocity: number, at = Tone.now(),profile?:PluckProfile): void {
    if (this.mode === 'message') {
      if(!this.scheduledPluck)this.node.port.postMessage({ type: 'pluck', frequency: freq, brightness:profile?.brightness, decay:profile?.decay, position:profile?.position, ...(this.physical?{at,velocity,reservationGeneration:profile?.reservationGeneration,diagnosticNoteId:profile?.diagnosticNoteId,nominalFrequency:freq/Math.pow(2,(profile?.pitchBend??0)/12),damping:profile?.damping,sustain:profile?.sustain,instrument:profile?.instrument,holdPitch:profile?.holdPitch}: {}) });
    } else {
      const param = this.node.parameters.get('frequency')!;
      param.setValueAtTime(freq, at);
    }
    this.envelope.attack=this.physical ? .003 : profile&&this.mode==='message' ? .004+.022*(1-profile.brightness) : this.mode==='message'?ENVELOPE_SHAPES.karplus.attack:ENVELOPE_SHAPES.wavetable.attack;
    this.envelope.triggerAttack(at, velocity);
  }

  glideTo(freq: number): void {
    if (this.mode === 'message') {
      this.node.port.postMessage({ type: 'setFrequency', frequency: freq });
    } else {
      const param = this.node.parameters.get('frequency')!;
      param.linearRampToValueAtTime(freq, Tone.now() + PITCH_RAMP_SECONDS);
    }
  }

  damp():void {if(this.physical)this.node.port.postMessage({type:'damp'});else this.release();}

  cancelQueuedEnvelope(at:number):void {this.envelope.cancel(at);}

  release(at?:number): void {
    this.envelope.triggerRelease(at);
  }

  setSustain(value: number): void {
    this.envelope.sustain = value;
  }

  dispose(): void {
    this.node.disconnect();
    this.envelope.dispose();
  }
}

/** Slow-swelling detuned triangle stack with a light built-in vibrato — a
 * lush, evolving pad rather than a plucked or percussive voice. */
class PadVoice implements Voice {
  private osc:Tone.FatOscillator;
  private vibrato:Tone.LFO;
  private envelope: Tone.AmplitudeEnvelope;

  constructor(sustain: number,context=Tone.getContext()) {
    this.osc=new Tone.FatOscillator({context,type:'triangle',count:5,spread:40}).start();
    this.vibrato=new Tone.LFO({context,frequency:3.2,min:-3,max:3}).start();
    this.envelope=new Tone.AmplitudeEnvelope({context,...ENVELOPE_SHAPES.pad,sustain});
    this.osc.connect(this.envelope);
    this.vibrato.connect(this.osc.detune);
  }

  get output(): Tone.ToneAudioNode {
    return this.envelope;
  }

  trigger(freq: number, velocity: number, at = Tone.now()): void {
    this.osc.frequency.setValueAtTime(freq, at);
    this.envelope.triggerAttack(at, velocity);
  }

  glideTo(freq: number): void {
    this.osc.frequency.rampTo(freq, PITCH_RAMP_SECONDS * 3); // slower glide fits the pad's swell
  }

  release(at?:number): void {
    this.envelope.triggerRelease(at);
  }

  setSustain(value: number): void {
    this.envelope.sustain = value;
  }

  dispose(): void {
    this.osc.dispose();
    this.vibrato.dispose();
    this.envelope.dispose();
  }
}

/** A tight sawtooth unison over a square sub-oscillator an octave down —
 * the thin-but-wide, slightly dirty unison plus a fat low end is the
 * vintage-analog-synth character (think 80s horror-score leads/basses),
 * not a clone of any specific patch. */
class AnalogVoice implements Voice {
  private osc:Tone.FatOscillator;
  private sub:Tone.Oscillator;
  private subGain:Tone.Gain;
  private envelope: Tone.AmplitudeEnvelope;

  constructor(sustain: number,context=Tone.getContext()) {
    this.osc=new Tone.FatOscillator({context,type:'sawtooth',count:3,spread:12}).start();
    this.sub=new Tone.Oscillator({context,type:'square'}).start();
    this.subGain=new Tone.Gain({context,gain:.4});
    this.envelope=new Tone.AmplitudeEnvelope({context,...ENVELOPE_SHAPES.analog,sustain});
    this.osc.connect(this.envelope);
    this.sub.connect(this.subGain);
    this.subGain.connect(this.envelope);
  }

  get output(): Tone.ToneAudioNode {
    return this.envelope;
  }

  trigger(freq: number, velocity: number, at = Tone.now()): void {
    this.osc.frequency.setValueAtTime(freq, at);
    this.sub.frequency.setValueAtTime(freq / 2, at);
    this.envelope.triggerAttack(at, velocity);
  }

  glideTo(freq: number): void {
    this.osc.frequency.rampTo(freq, PITCH_RAMP_SECONDS);
    this.sub.frequency.rampTo(freq / 2, PITCH_RAMP_SECONDS);
  }

  release(at?:number): void {
    this.envelope.triggerRelease(at);
  }

  setSustain(value: number): void {
    this.envelope.sustain = value;
  }

  dispose(): void {
    this.osc.dispose();
    this.sub.dispose();
    this.subGain.dispose();
    this.envelope.dispose();
  }
}

// Plain-JS worklet files served statically from /public (see the files
// themselves for why they aren't TypeScript run through the bundler).
// import.meta.env.BASE_URL carries the /air-synth/ GitHub Pages subpath in
// production and '/' in dev, so this resolves correctly in both.
const workletModules: Record<'karplus' | 'wavetable' | 'physical', string> = {
  physical: `${import.meta.env.BASE_URL}worklets/physical-string-processor.js`,
  karplus: `${import.meta.env.BASE_URL}worklets/karplus-strong-processor.js`,
  wavetable: `${import.meta.env.BASE_URL}worklets/wavetable-processor.js`,
};

export type DrumKind='kick'|'snare'|'hat'|'clap'|'open'|'tom'|'rim'|'bell';
type DrumBank={kick:Tone.MembraneSynth;snare:Tone.NoiseSynth;hat:Tone.NoiseSynth};
function makeDrums(context=Tone.getContext()):DrumBank{return {
 kick:new Tone.MembraneSynth({context,pitchDecay:.035,octaves:4,envelope:{attack:.001,decay:.13,sustain:0,release:.035}}),
 snare:new Tone.NoiseSynth({context,noise:{type:'white'},envelope:{attack:.001,decay:.075,sustain:0,release:.02}}),
 hat:new Tone.NoiseSynth({context,noise:{type:'white'},envelope:{attack:.001,decay:.025,sustain:0,release:.02}})
};}
function triggerDrum(drums:DrumBank,kind:DrumKind,velocity:number,at:number,midi:number,gate:number){
 const v=Math.max(.01,Math.min(1,velocity))*.35;
 if(kind==='kick'||kind==='tom'||kind==='rim'||kind==='bell'){const root=kind==='kick'?36:kind==='tom'?45:kind==='rim'?69:81;drums.kick.triggerAttackRelease(midiToFreq(root+midi-60),Math.max(.018,Math.min(.3,gate)),at,v);}
 else if(kind==='hat'||kind==='open')drums.hat.triggerAttackRelease(kind==='hat'?.025:Math.min(.24,gate),at,v);
 else drums.snare.triggerAttackRelease(kind==='clap'?.035:.06,at,v);
}
export async function prepareOfflineEngine(context:Tone.OfflineContext,type:EngineType){
 if(type==='karplus'||type==='wavetable'||type==='physical'){
  const worklet=context.rawContext.audioWorklet;if(!worklet)throw Error('当前浏览器离线 AudioWorklet 不可用: '+type);
  await worklet.addModule(workletModules[type]);
 }
}
export function scheduleOfflineLegacy(context:Tone.OfflineContext,dest:AudioNode,type:EngineType,sustain:number,midi:number,velocity:number,at:number,duration:number){
 const freq=midiToFreq(midi),v=Math.max(.05,Math.min(1,velocity)),pluck={frequency:freq,at,velocity:v};
 let voice:Voice;
 switch(type){
  case 'superwave':voice=new SuperwaveVoice(sustain,context);break;
  case 'pad':voice=new PadVoice(sustain,context);break;
  case 'analog':voice=new AnalogVoice(sustain,context);break;
  case 'karplus':voice=new WorkletVoice('ks-processor','message','karplus',sustain,context,pluck);break;
  case 'physical':voice=new WorkletVoice('physical-string-processor','message','physical',sustain,context,pluck);break;
  case 'wavetable':voice=new WorkletVoice('wavetable-processor','param','wavetable',sustain,context);break;
 }
 Tone.connect(voice.output,dest);voice.trigger(freq,v,at);voice.release(at+Math.max(duration,type==='physical'?1.2:type==='pad'?1:0));return ()=>voice.dispose();
}
export function scheduleOfflineDrum(context:Tone.OfflineContext,dest:AudioNode,kind:DrumKind,midi:number,velocity:number,at:number,duration:number){
 const drums=makeDrums(context);for(const drum of Object.values(drums))Tone.connect(drum,dest);
 triggerDrum(drums,kind,velocity,at,midi,duration);return ()=>{for(const drum of Object.values(drums))drum.dispose();};
}
export type MasterSnapshot={designDelay?:Patch;cutoff:number;q:number;filter:FilterType;distortion:number;reverb:number;delay:number;chorus:number;pan:number;volume:number;low:number;mid:number;high:number;threshold:number;ratio:number;phaser:number};
export const defaultMaster:MasterSnapshot={cutoff:2000,q:.5,filter:'lowpass',distortion:1,reverb:DEFAULT_REVERB_MIX,delay:DEFAULT_DELAY_MIX,chorus:DEFAULT_CHORUS_MIX,pan:0,volume:1,low:0,mid:0,high:0,threshold:-18,ratio:3,phaser:0};
import {createOfflineDesignDelay} from './offline-sound-layer';
export async function createOfflineMaster(context:Tone.OfflineContext,p:MasterSnapshot,levels:readonly number[]){
 const voice=new Tone.Gain({context,gain:1}),sat=new Tone.Distortion({context,distortion:.12,oversample:'2x',wet:p.distortion}),filter=new Tone.Filter({context,type:p.filter,frequency:p.cutoff,Q:p.q}),pan=new Tone.Panner({context,pan:p.pan}),volume=new Tone.Gain({context,gain:p.volume}),eq=new Tone.EQ3({context,low:p.low,mid:p.mid,high:p.high}),compressor=new Tone.Compressor({context,threshold:p.threshold,ratio:p.ratio,attack:.005,release:.15}),limiter=new Tone.Limiter({context,threshold:-1}),peakSafety=new Tone.WaveShaper({context,curve:outputSafetyCurve()});
 const delay=new Tone.PingPongDelay({context,delayTime:.28,feedback:.32,wet:1}),reverb=new Tone.Reverb({context,decay:3.2,wet:1,preDelay:.02}),chorus=new Tone.Chorus({context,frequency:1.4,delayTime:3.5,depth:.7,wet:1}).start(),groupA=new Tone.Gain({context,gain:levels[0]??1}),groupB=new Tone.Gain({context,gain:levels[1]??1});
 const sends=[new Tone.Gain({context,gain:p.designDelay?.delayOn?0:p.delay}),new Tone.Gain({context,gain:p.reverb}),new Tone.Gain({context,gain:p.chorus})];
 const nodes:Tone.ToneAudioNode[]=[voice,sat,filter,pan,volume,eq,compressor,limiter,peakSafety,delay,reverb,chorus,groupA,groupB,...sends];let disposeDesign:(()=>void)|undefined;const dispose=()=>{disposeDesign?.();for(const n of nodes)n.dispose();};
 try{groupA.connect(voice);groupB.connect(voice);voice.chain(sat,filter,pan);filter.chain(sends[0],delay,pan);filter.chain(sends[1],reverb,pan);filter.chain(sends[2],chorus,pan);
 if(p.phaser>0){const phaser=new Tone.Phaser({context,frequency:.6,octaves:3,baseFrequency:350,wet:1}),send=new Tone.Gain({context,gain:p.phaser});nodes.push(phaser,send);filter.chain(send,phaser,pan);}
 if(p.designDelay?.delayOn)disposeDesign=createOfflineDesignDelay(context,filter,pan,p.designDelay);pan.chain(volume,eq,compressor,limiter,peakSafety,context.destination);await reverb.ready;return {groupA,groupB,delay,reverb,dispose};}catch(e){dispose();throw e;}
}
export class AudioEngine {
  private rhythmDrums=new Map<number,{kick:Tone.MembraneSynth;snare:Tone.NoiseSynth;hat:Tone.NoiseSynth}>();
  private trackRacks:TrackRack[]=[];private trackGroupA:Tone.Gain|null=null;private trackGroupB:Tone.Gain|null=null;private groupLevels=[1,1];private trackFx:TrackFx[]=sanitizeTrackFxList(null);private fxBpm=120;private macroBeat:number|null=null;private macroPosition:number|null=null;
   get macroPlayback(){return {beat:this.macroPosition,effectiveBeat:this.macroBeat};}private voiceRoutes=new WeakMap<Voice,GainNode|Tone.Gain>();private activeEventGraphs=0;
  setTrackEffects(fx:TrackFx[],bpm:number){this.trackFx=sanitizeTrackFxList(fx);this.fxBpm=bpm;for(let i=0;i<this.trackRacks.length;i++)this.trackRacks[i].apply(this.macroBeat===null?this.trackFx[i]:fxAtBeat(this.trackFx[i],this.macroBeat),bpm);}
  setMacroBeat(beat:number|null){this.macroPosition=beat;const next=beat===null?null:macroGridBeat(beat);if(next===this.macroBeat)return;this.macroBeat=next;for(let i=0;i<this.trackRacks.length;i++){const fx=this.trackFx[i];if(hasFxAutomation(fx))this.trackRacks[i].apply(next===null?fx:fxAtBeat(fx,next),this.fxBpm);}}
  createTrackStems(){return this.trackRacks.map(r=>r.createStem());}
  setTrackRouting(track:number,group:number,delay:number,reverb:number){this.trackRacks[track]?.setRouting(group===1?1:0,Math.max(0,Math.min(1,delay)),Math.max(0,Math.min(1,reverb)));}
  setGroupLevels(a:number,b:number){if(a!==this.groupLevels[0])this.trackGroupA?.gain.rampTo(a,PARAM_RAMP_SECONDS);if(b!==this.groupLevels[1])this.trackGroupB?.gain.rampTo(b,PARAM_RAMP_SECONDS);this.groupLevels=[a,b];}
  getTrackStereo(track:number){return this.trackRacks[track]?.stereoPeak()??{left:0,right:0};}
  getTrackSamples(){return this.trackRacks.map(r=>r.samples());}
  setTrackCutoff(track:number,value:number){this.trackRacks[track]?.setCutoff(Math.max(80,Math.min(20000,value)));}
  setTrackMixGain(track:number,gain:number){this.trackRacks[track]?.setMixGain(Math.max(0,Math.min(1,gain)));}
  private modularMonitors=new Map<number,import('./modular-voice').ModularMonitor>();
  private signalWorklet:Promise<void>|null=null;
  private signalCaptures=new Map<number,{ring:SignalRing;node?:AudioWorkletNode;pending?:Promise<void>;error?:string}>();
  private prepareSignalCapture(track:number,m:import('./modular-voice').ModularMonitor){const ctx=Tone.getContext();let capture=this.signalCaptures.get(track);if(!capture){capture={ring:new SignalRing(ctx.sampleRate)};this.signalCaptures.set(track,capture);}const c=capture;if(c.pending)return c.pending;if(c.node)return Promise.resolve();c.pending=(async()=>{try{if(!this.signalWorklet)this.signalWorklet=ctx.rawContext.audioWorklet.addModule(`${import.meta.env.BASE_URL}worklets/signal-capture-processor.js`);await this.signalWorklet;const node=ctx.createAudioWorkletNode('alan-signal-capture',{numberOfInputs:5,numberOfOutputs:1,outputChannelCount:[1],channelCount:1,channelCountMode:'explicit',channelInterpretation:'speakers'});const inputs=[m.seq,m.controls.gate,m.controls.trigger,m.controls.adsr,m.audio];inputs.forEach((n,i)=>n.connect(node,0,i));const sink=ctx.createGain();sink.gain.value=0;node.connect(sink);Tone.connect(sink,ctx.destination);node.port.onmessage=e=>{const d=e.data;if(d&&Array.isArray(d.channels))c.ring.append(d.start,d.channels);};c.node=node;}catch(e){c.error=String(e);}})();return c.pending;}
  signalDiagnostics(){return [...this.signalCaptures].map(([track,c])=>({track,...c.ring.status(),error:c.error??null}));}
  readSignalFrame(track:number){const c=this.signalCaptures.get(track);return {frame:c?.ring.snapshot()??null,error:c?.error??null};}
  async prepareSignalMonitor(track:number){await this.prepareSignalCapture(track,this.modularMonitor(track));}
  private modularMonitor(track:number){let m=this.modularMonitors.get(track);if(!m){const ctx=Tone.getContext(),make=(size=1024)=>{const a=ctx.createAnalyser();a.fftSize=size;return a;};m={audio:make(8192),seq:make(),hold:make(),controls:{gate:ctx.createGain(),trigger:ctx.createGain(),adsr:ctx.createGain()}};this.modularMonitors.set(track,m);}return m;}
  readModularStep(track:number){const s=this.modularMonitors.get(track)?.sequence;if(!s||this.audioState!=='running')return -1;return activeSequenceStep(s.steps,Tone.immediate()-s.at);}
  readModularTrace(track:number){const s=this.modularMonitors.get(track)?.sequence;if(!s||this.audioState!=='running'||!s.steps.length)return null;const now=Tone.immediate()-s.at;if(now<0||now>s.steps[s.steps.length-1].end+s.patch.release)return null;const span=1;return Array.from({length:160},(_,i)=>sequenceControlAt(s.patch,s.steps,s.envelope,Math.max(0,now-span+i/(159)*span)));}
  readModularMonitor(track:number,wave:Float32Array<ArrayBuffer>,spectrum:Float32Array<ArrayBuffer>,cv:Float32Array<ArrayBuffer>){const m=this.modularMonitors.get(track);if(!m||this.audioState!=='running')return null;m.audio.getFloatTimeDomainData(wave);m.audio.getFloatFrequencyData(spectrum);m.seq.getFloatTimeDomainData(cv);const seq=cv[cv.length-1];m.hold.getFloatTimeDomainData(cv);return {seq,hold:cv[cv.length-1],rate:Tone.getContext().sampleRate};}
  auditionModular(track:number,p:ModularPatch){const dest=this.trackInput(track);if(!dest||this.audioState!=='running')return false;renderModularVoice(Tone.getContext(),dest,p,60,.75,Tone.immediate()+.035,p.sequence?.length||p.stepModes?Math.min(32,Math.max(.8,(p.stepModes?8:p.sequence?.length??8)*sequencePeriod(p,this.fxBpm))):.8,this.modularMonitor(track),this.fxBpm);return true;}
  auditionTrackNote(track:number,midi:number,piano=false){if(!this.started||this.audioState!=='running')return false;const at=Tone.now()+.03;if(piano){const release=this.pianoAttack(midi,.65,at,track);release?.(at+.5);return !!release;}this.pluckAt(midi,.5,260,at,undefined,track);return true;}
  setTrackPan(track:number,pan:number){this.trackRacks[track]?.setPan(Math.max(-1,Math.min(1,pan)));}
  // Procedural piano partials, same Tone clock, track rack, master and recording path.
  private pianoVoices=new Set<PianoVoice>();
  preparePianoSamples(notes:readonly {midi:number;velocity:number}[],progress:(done:number,total:number)=>void){return pianoSamples.prepare(notes,b=>Tone.getContext().decodeAudioData(b),progress);}
  pianoAttack(midi:number,velocity:number,at:number,track=9,dsp?:NodeDSP):((when:number)=>void)|null{
    if(!this.started||this.audioState!=='running'||!Number.isInteger(midi)||midi<21||midi>108)return null;
    const ctx=Tone.getContext(),start=Math.max(ctx.immediate()+.003,at),sound=pianoSource(ctx,midi,velocity);
    if(!sound.sampled&&pianoSamples.enabled)void pianoSamples.load(midi,velocity,b=>ctx.decodeAudioData(b)).catch(()=>{});
    if(this.pianoVoices.size>=40){
      const victim=voiceToRetire(this.pianoVoices,ctx.immediate());
      if(victim){this.pianoVoices.delete(victim);victim.retire();}
    }
    const src=ctx.createBufferSource(),gain=ctx.createGain(),target=this.trackInput(track)??this.voiceBus;
    const graph=createEventDSP(ctx,target,dsp,(out,dest)=>Tone.connect(out,dest));
    src.buffer=sound.buffer;src.playbackRate.value=sound.rate;gain.gain.value=sound.gain;
    src.connect(gain);Tone.connect(gain,graph?.input??target);
    const voice:PianoVoice={start,releaseAt:Infinity,retire:()=>release(ctx.immediate(),true)};
    const release=(when:number,retiring=false)=>{
      const t=Math.max(ctx.immediate(),when);
      if(t>=voice.releaseAt&&!retiring)return;
      voice.releaseAt=t;
      try{
        if(t<=start){
          gain.gain.cancelScheduledValues(t);gain.gain.setValueAtTime(0,start);src.stop(start);
        }else if(retiring){
          // Stop a stolen voice promptly, without an abrupt waveform cut.
          if(gain.gain.cancelAndHoldAtTime)gain.gain.cancelAndHoldAtTime(t);
          else gain.gain.cancelScheduledValues(t);
          gain.gain.setTargetAtTime(0,t,.002);src.stop(t+.012);
        }else{
          gain.gain.cancelScheduledValues(t);gain.gain.setTargetAtTime(0,t,.035);src.stop(t+.18);
        }
      }catch{}
    };
    this.pianoVoices.add(voice);
    src.onended=()=>{src.disconnect();gain.disconnect();graph?.dispose();this.pianoVoices.delete(voice);};
    src.start(start);this.visualEvents.emit({kind:'melody',at:start,velocity,midi,track});return release;
  }
  private anatomyBuffers=new Map<string,AudioBuffer>();
  private playAnatomyKick(raw:AnatomyKick,velocity:number,at:number,track?:number,input?:GainNode){
    const p=sanitizeAnatomyKick(raw),ctx=Tone.getContext(),key=JSON.stringify(p);let buffer=this.anatomyBuffers.get(key);
    if(!buffer){buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*p.duration),ctx.sampleRate);fillAnatomyKick(buffer.getChannelData(0),ctx.sampleRate,p);if(this.anatomyBuffers.size>=16)this.anatomyBuffers.delete(this.anatomyBuffers.keys().next().value!);this.anatomyBuffers.set(key,buffer);}
    const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=buffer;gain.gain.value=Math.max(0,Math.min(1,velocity));source.connect(gain);Tone.connect(gain,input??this.trackInput(track)??this.voiceBus);
    source.onended=()=>{source.disconnect();gain.disconnect();};source.start(at);return source;
  }
  auditionAnatomyKick(p:AnatomyKick,track?:number){
    if(!this.started||this.audioState!=='running')return null;
    return this.playAnatomyKick(p,.8,Tone.immediate()+.01,track);
  }
  readTrackSpectrum(track:number,buffer:Float32Array<ArrayBuffer>){if(!this.started||this.audioState!=='running')return false;const tap=this.analysisTap('track'+track+'post',buffer.length*2,'mono','rhythm-spectrum');if(!tap)return false;tap.getFloatFrequencyData(buffer);return true;}
  private trackInput(track?:number){return track!==undefined&&Number.isInteger(track)?this.trackRacks[track]?.input:undefined;}
  private routeVoice(voice:Voice,track?:number,destination?:GainNode){const input=destination??this.trackInput(track)??this.voiceBus;if((this.voiceRoutes.get(voice)??this.voiceBus)===input)return;voice.output.disconnect();Tone.connect(voice.output,input);this.voiceRoutes.set(voice,input);}
  // Each overridden hit gets its own bounded, non-feedback insert, before the track rack.
  private eventRoute(track:number|undefined,raw:NodeDSP|undefined,at:number,gate:number){
    const p=sanitizeNodeDSP(raw);if(!p.enabled||this.activeEventGraphs>=64)return null;
    const graph=createEventDSP(Tone.getContext(),this.trackInput(track)??this.voiceBus,p,(out,dest)=>Tone.connect(out,dest));if(!graph)return null;
    this.activeEventGraphs++;const lifetime=Math.max(0,at-Tone.immediate())+Math.max(5,gate+5)+graph.echoTime;let done=false;const cleanup=()=>{if(done)return;done=true;graph.dispose();this.activeEventGraphs--;};window.setTimeout(cleanup,lifetime*1000);return {input:graph.input,cleanup,lifetime};
  }
  rhythmHit(kind:'kick'|'snare'|'hat'|'pluck'|'clap'|'open'|'tom'|'rim'|'bell'|'bass'|'synth',velocity:number,at:number,track?:number,midi=60,gate=.1,patch?:Patch,dsp?:NodeDSP,position?:import('./vj/audio-reactive').VJPosition,transportSeconds=0,beatWindow?:BeatWindow,anatomyKick?:AnatomyKick):TransportVoiceHandle|void {
    if(!this.started)return;
    this.visualEvents.emit({kind:rhythmKind(kind),at,velocity,midi,duration:gate,track,position,scope:beatWindow?'transport':undefined});
    if(kind==='pluck'||kind==='bass'||kind==='synth'){return this.pluckAt(kind==='bass'?midi-12:midi,velocity*.55,Math.max(25,gate*1000),at,undefined,track,patch,dsp,null,undefined,transportSeconds,beatWindow);}
    const event=this.eventRoute(track,dsp,at,gate),input=event?.input??this.trackInput(track),id=track??-1;
    if(kind==='kick'&&anatomyKick){const p=sanitizeAnatomyKick(anatomyKick),source=this.playAnatomyKick(p,velocity,at,track,input),resolved=patch??(track===undefined?undefined:this.soundTracks[track]??undefined);if(resolved)this.soundDesign?.trigger(midiToFreq(midi),velocity,at,gate,resolved,false,input);return {at,end:at+p.duration,cancel:now=>{try{source.stop(Math.max(now,Tone.immediate()));}catch{}}};}let drums=event?undefined:this.rhythmDrums.get(id);
    if(!drums){
      drums=makeDrums();const {kick,snare,hat}=drums;
      for(const drum of [kick,snare,hat]){if(input)Tone.connect(drum,input);else drum.connect(this.voiceBus);}
      if(event){window.setTimeout(()=>{kick.dispose();snare.dispose();hat.dispose();},event.lifetime*1000);}else this.rhythmDrums.set(id,drums);
    }
    try{triggerDrum(drums,kind,velocity,at,midi,gate);}catch{/* Simultaneous same-voice hits may be coalesced. */}const resolvedPatch=patch??(track===undefined?undefined:this.soundTracks[track]??undefined);if(resolvedPatch)this.soundDesign?.trigger(midiToFreq(midi),velocity,at,gate,resolvedPatch,false,input);
  }
  private soundDesign:SoundDesignEngine|null=null;
  private soundPatch:Patch={...defaults};
  private legacyDelayMix=DEFAULT_DELAY_MIX;
  private soundTracks:(Patch|null)[]=Array.from({length:TRACK_COUNT},()=>null);
  setSoundTracks(tracks:(Patch|null)[]):void{this.soundTracks=Array.from({length:TRACK_COUNT},(_,i)=>tracks[i]?sanitize(tracks[i]):null);}
  private designPhaser:Tone.Phaser|null=null;
  private designPhaserSend:Tone.Gain|null=null;
  setSoundPhaser(mix:number):void{if(!this.started)return;if(!this.designPhaser&&mix>0){this.designPhaser=new Tone.Phaser({frequency:.6,octaves:3,baseFrequency:350,wet:1});this.designPhaserSend=new Tone.Gain(0);this.filter.chain(this.designPhaserSend,this.designPhaser,this.panner);this.tapGlobal('phaser',this.designPhaserSend,this.designPhaser);}this.designPhaserSend?.gain.rampTo(Math.max(0,Math.min(.6,mix)),PARAM_RAMP_SECONDS);}
  setSoundEQ(low:number,mid:number,high:number):void{if(this.started){this.eq.low.rampTo(low,PARAM_RAMP_SECONDS);this.eq.mid.rampTo(mid,PARAM_RAMP_SECONDS);this.eq.high.rampTo(high,PARAM_RAMP_SECONDS);}}
  setSoundCompressor(threshold:number,ratio:number):void{if(this.started){this.compressor.threshold.rampTo(threshold,PARAM_RAMP_SECONDS);this.compressor.ratio.rampTo(ratio,PARAM_RAMP_SECONDS);}}
  setSoundDesign(p:Patch):void {this.soundPatch=sanitize(p);if(this.soundDesign){this.soundDesign.apply(this.soundPatch);this.delaySend.gain.rampTo(this.soundPatch.delayOn?0:this.legacyDelayMix,PARAM_RAMP_SECONDS);}}
  getSoundDesignSamples(){return this.soundDesign?.samples??null;}
  get modulationClock(){return this.started&&this.audioState==='running'?Tone.immediate():null;}
  get modulationEnvelope(){return this.soundDesign?.envelope??0;}
  get effectiveSoundPatch(){return {...this.soundPatch};}
  readonly visualEvents=new VisualEventBus();
  private analysisTaps=new Map<string,AnalyserNode>();private analysisSplitters=new Map<string,ChannelSplitterNode>();
  private analysisPoint(key:string):Tone.ToneAudioNode|AudioNode|undefined{
    if(key==='voice')return this.voiceBus;if(key==='performance')return this.masterGain;if(key==='mix')return this.outputBus;if(key==='prelimit')return this.compressor;if(key==='postlimit')return this.peakSafety;if(key==='distortion')return this.saturator;if(key==='filter')return this.filter;if(key==='eq')return this.eq;
    const match=/^track([0-9])(pre|post)$/.exec(key);if(match){const rack=this.trackRacks[Number(match[1])];return match[2]==='pre'?rack?.input:rack?.analysisOutput;}return undefined;
  }
  private analysisTap(key:string,n:number,channel='mono',group='live'){const id=group+':'+key+':'+channel;let tap=this.analysisTaps.get(id);if(!tap){const source=this.analysisPoint(key);if(!source)return null;const ctx=Tone.getContext();tap=ctx.createAnalyser();if(channel==='mono')Tone.connect(source,tap);else{let split=this.analysisSplitters.get(key);if(!split){split=ctx.createChannelSplitter(2);Tone.connect(source,split);this.analysisSplitters.set(key,split);}split.connect(tap,channel==='left'?0:1);}this.analysisTaps.set(id,tap);}if(tap.fftSize!==n)tap.fftSize=n;return tap;}
  readAnalysis(a:string,b:string,x:Float32Array<ArrayBuffer>,y:Float32Array<ArrayBuffer>,channelA='mono',channelB=channelA,group='live'){if(!this.started||this.audioState!=='running'||x.length!==y.length)return null;const p=this.analysisTap(a,x.length,channelA,group),q=this.analysisTap(b,y.length,channelB,group);if(!p||!q)return null;const ctx=Tone.getContext(),time=Tone.immediate();p.getFloatTimeDomainData(x);if(a===b&&channelA===channelB)y.set(x);else q.getFloatTimeDomainData(y);return {time,rate:ctx.sampleRate,...(this.soundDesign?.analysisStereo??{left:0,right:0})};}
  playAnalysisSignal(kind:string,hz:number,amplitude:number,panValue=0){if(!this.started||this.audioState!=='running')return false;const ctx=Tone.getContext(),t=Tone.immediate()+.025,frequency=Math.max(20,Math.min(18000,hz)),level=Math.max(0,Math.min(.2,amplitude)),gain=ctx.createGain();gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(level,t+.015);gain.gain.setValueAtTime(level,t+.8);gain.gain.linearRampToValueAtTime(0,t+.95);const pan=ctx.createStereoPanner();pan.pan.value=Math.max(-1,Math.min(1,panValue));gain.connect(pan);Tone.connect(pan,this.voiceBus);if(['white','pink','pulse'].includes(kind)){const n=Math.floor(ctx.sampleRate),buffer=ctx.createBuffer(1,n,ctx.sampleRate),samples=buffer.getChannelData(0);let pink=0;for(let i=0;i<n;i++){const w=Math.random()*2-1;pink=.98*pink+.02*w;samples[i]=kind==='white'?w:kind==='pink'?Math.max(-1,Math.min(1,pink*5)):i%Math.max(1,Math.round(ctx.sampleRate/frequency))<Math.max(1,Math.round(ctx.sampleRate/frequency*.04))?1:0;}const src=ctx.createBufferSource();src.buffer=buffer;src.connect(gain);src.onended=()=>{src.disconnect();gain.disconnect();pan.disconnect();};src.start(t);src.stop(t+1);}else{const osc=ctx.createOscillator();osc.type=kind==='sweep'?'sine':(['sine','triangle','square','sawtooth'].includes(kind)?kind:'sine') as OscillatorType;osc.frequency.setValueAtTime(frequency,t);if(kind==='sweep')osc.frequency.exponentialRampToValueAtTime(Math.min(18000,frequency*20),t+.9);osc.connect(gain);osc.onended=()=>{osc.disconnect();gain.disconnect();pan.disconnect();};osc.start(t);osc.stop(t+1);}return true;}
  private globalTaps=new Map<string,{pre:AnalyserNode;post:AnalyserNode;a:Float32Array<ArrayBuffer>;b:Float32Array<ArrayBuffer>}>();
  private tapGlobal(key:string,pre:Tone.ToneAudioNode,post:Tone.ToneAudioNode){if(this.globalTaps.has(key))return;const ctx=Tone.getContext(),a=ctx.createAnalyser(),b=ctx.createAnalyser();a.fftSize=512;b.fftSize=512;Tone.connect(pre,a);Tone.connect(post,b);this.globalTaps.set(key,{pre:a,post:b,a:new Float32Array(512),b:new Float32Array(512)});}
  getGlobalEffectSamples(key:string){if(key==='delay'&&this.soundPatch.delayOn)return this.soundDesign?.delaySamples()??null;const t=this.globalTaps.get(key);if(!t)return null;t.pre.getFloatTimeDomainData(t.a);t.post.getFloatTimeDomainData(t.b);return {pre:t.a,post:t.b,reduction:key==='compressor'?this.compressorReduction:undefined};}
  get compressorReduction(){return this.started?this.compressor.reduction:0;}
  getTrackEffectSamples(track:number,kind:import('./track-fx-model').UnifiedPort,path:readonly number[]=[]){return this.trackRacks[track]?.effectSamples(kind,path)??null;}
  auditionSound(hold=false,midi=69):boolean {if(!this.started||this.audioState!=='running')return false;if(this.soundPatch.enabled&&this.soundPatch.mix>0){return Boolean(this.soundDesign?.trigger(midiToFreq(midi),.75,Tone.immediate()+.02,hold?null:.65,undefined,hold));}if(this.switching||!this.voices.length)return false;this.pluck(midi,.65,350);return true;}
  stopSoundAudition(){this.soundDesign?.stopAudition();}
  auditionComparison(p:Patch,duration:number,midi=69):boolean{if(!this.started||this.audioState!=='running')return false;return Boolean(this.soundDesign?.trigger(midiToFreq(midi),.75,Tone.immediate()+.008,duration,sanitize({...p,enabled:true}),false,undefined,true));}
  stopComparison(){this.soundDesign?.stopComparison();}
  scheduleDrawing(midi:number,velocity:number,duration:number,at:number,patch:Patch,pitchPath?:readonly {seconds:number;midi:number}[],position?:import('./vj/audio-reactive').VJPosition){
    if(!this.started||this.audioState!=='running')return null;
    const voice=this.soundDesign?.trigger(midiToFreq(midi),velocity,at,duration,sanitize({...patch,enabled:true}),false,undefined,false,pitchPath?.map(p=>({seconds:p.seconds,hz:midiToFreq(p.midi)})));
    if(voice)this.visualEvents.emit({kind:'melody',at,velocity,midi,duration,position});
    return voice?{end:voice.end,stop:()=>voice.fade()}:null;
  }
  auditionTrack(track:number){if(!this.started||this.audioState!=='running'||this.switching||!this.voices.length||!this.trackInput(track))return false;/* Use the scheduled audio clock and allow slow-attack voices to become audible, including under software-rendered browser load. */this.pluckAt(69,.7,1200,Tone.now()+.05,undefined,track);return true;}
  private started = false;
  private startPromise: Promise<void> | null = null;
  private recordingDestination: MediaStreamAudioDestinationNode | null = null;
  private generation = new WeakMap<Voice, number>();
  private requestedEngine: EngineType = 'superwave';
  private workletsLoaded = new Set<string>();

  private voiceBus!: Tone.Gain;
  private harpPerformanceBus!: GainNode;
  private harpPerformanceVolume=1;
  private harpPerformanceBalance=true;
  private saturator!: Tone.Distortion;
  private filter!: Tone.Filter;
  private reverb!: Tone.Reverb;
  private delay!: Tone.PingPongDelay;
  private chorus!: Tone.Chorus;
  private reverbSend!: Tone.Gain;
  private delaySend!: Tone.Gain;
  private chorusSend!: Tone.Gain;
  private panner!: Tone.Panner;
  private masterGain!: Tone.Gain;
  private outputBus!: Tone.Gain;
  private limiter!: Tone.Limiter;
  private peakSafety!: Tone.WaveShaper;
  private compressor!: Tone.Compressor;
  private eq!: Tone.EQ3;
  private backingGain!: Tone.Gain;
  private backingLevel=DEFAULT_BACKING_VOLUME;
  private backingPlayer: Tone.Player | null = null;
  private backingMap: import('./vj/beat-map').BeatMap|null=null;
  private backingStart=0;
  private backingOffset=0;
  private backingPeaks:number[]=[];
  private backingWorker:Worker|null=null;
  private backingAnalysis:'idle'|'analyzing'|'ready'|'failed'='idle';
  private backingRevision=0;
  private backingObjectUrl: string | null = null;

  private engineType: EngineType = 'superwave';
  private voices: Voice[] = [];
  private voiceUntil = new WeakMap<Voice,number>();
  private voiceStart = new WeakMap<Voice,number>();
  private audioObserver?:(e:AudioEventReport)=>void;
  setRealtimeAudioObserver(observer?:(e:AudioEventReport)=>void){this.audioObserver=observer;}
  private reportPluck(profile:PluckProfile|undefined,stage:'submitted'|'rejected',scheduled:number,reason?:string){
    if(profile?.diagnosticNoteId!==undefined)this.audioObserver?.({id:profile.diagnosticNoteId,stage,scheduled,reason});
  }
  private stringVoices = new Map<number,{voice:Voice;token:number;until:number}>();
  private voiceStrings=new Map<Voice,{id:number;token:number}>();
  private heldVoice: Voice | null = null;
  private sustain = DEFAULT_SUSTAIN;
  private switching = false;
  private engineQueue: Promise<void> = Promise.resolve();
  private waveform!: Tone.Waveform;
  private spectrum!: Tone.FFT;

  async start(): Promise<void> {
    if (this.started) { if (Tone.getContext().state !== 'running') await Tone.start(); return; }
    if (!this.startPromise) this.startPromise = this.initialize().catch(error => { this.startPromise = null; throw error; });
    await this.startPromise;
  }
  private async initialize(): Promise<void> {
    await Tone.start();

    this.voiceBus = new Tone.Gain(1);
    this.harpPerformanceBus=Tone.getContext().createGain();
    this.harpPerformanceBus.gain.value=this.harpPerformanceVolume;
    Tone.connect(this.harpPerformanceBus,this.voiceBus);
    this.saturator = new Tone.Distortion({ distortion: 0.12, oversample: '2x' });
    this.filter = new Tone.Filter({ type: 'lowpass', frequency: 2000, Q: 0.5 });
    this.reverb = new Tone.Reverb({ decay: 3.2, wet: 1, preDelay: 0.02 });
    this.delay = new Tone.PingPongDelay({ delayTime: 0.28, feedback: 0.32, wet: 1 });
    this.chorus = new Tone.Chorus({ frequency: 1.4, delayTime: 3.5, depth: 0.7, wet: 1 }).start();

    // Reverb, delay and chorus are independent parallel sends (each its own
    // UI slider — see ui-controls.ts) rather than one combined wet/dry
    // crossfade: a single "space" knob couldn't give separate control over
    // three effects with very different characters. The dry filter output
    // and all three effect returns connect straight into the panner, which
    // sums multiple inputs automatically in the Web Audio graph.
    this.reverbSend = new Tone.Gain(DEFAULT_REVERB_MIX);
    this.delaySend = new Tone.Gain(DEFAULT_DELAY_MIX);
    this.chorusSend = new Tone.Gain(DEFAULT_CHORUS_MIX);
    this.panner = new Tone.Panner(0);
    this.masterGain = new Tone.Gain(1);

    this.voiceBus.connect(this.saturator);
    this.saturator.connect(this.filter);
    this.filter.connect(this.panner); // dry, always present
    this.filter.connect(this.reverbSend);
    this.reverbSend.connect(this.reverb);
    this.reverb.connect(this.panner);
    this.filter.connect(this.delaySend);
    this.delaySend.connect(this.delay);
    this.delay.connect(this.panner);
    this.filter.connect(this.chorusSend);
    this.chorusSend.connect(this.chorus);
    this.chorus.connect(this.panner);
    this.panner.connect(this.masterGain);

    // outputBus sits after masterGain (the fist-mute control) specifically
    // so a backing track keeps playing through a mute pause instead of
    // cutting with the synth, and is what the recording stream taps — a
    // backing track loaded here is mixed into the same graph the synth
    // uses, so Record captures both together. Capturing external
    // audio (another tab, another app) isn't possible without an
    // intrusive screen-share-with-audio permission prompt, so an
    // in-app track is the reliable way to record a performance over one.
    this.outputBus = new Tone.Gain(1);
    this.backingGain = new Tone.Gain(this.backingLevel);
    this.masterGain.connect(this.outputBus);
    this.backingGain.connect(this.outputBus);
    this.eq=new Tone.EQ3();
    this.compressor=new Tone.Compressor({threshold:-18,ratio:3,attack:.005,release:.15});
    this.limiter=new Tone.Limiter(-1);
    this.peakSafety=new Tone.WaveShaper(outputSafetyCurve());
    this.outputBus.chain(this.eq,this.compressor,this.limiter,this.peakSafety,Tone.Destination);
    this.tapGlobal('eq',this.outputBus,this.eq);this.tapGlobal('distortion',this.voiceBus,this.saturator);this.tapGlobal('compressor',this.eq,this.compressor);this.tapGlobal('delay',this.delaySend,this.delay);this.tapGlobal('reverb',this.reverbSend,this.reverb);this.tapGlobal('chorus',this.chorusSend,this.chorus);
    this.waveform = new Tone.Waveform(512);
    this.peakSafety.connect(this.waveform);
    // Post-FX bus: includes backing track and all five Air-Synth engines.
    this.spectrum = new Tone.FFT(2048);
    this.peakSafety.connect(this.spectrum);

    // Reverb generates its IR offline and fills its convolver when ready.
    // It is a parallel send: don't stall the dry path (or the first stroke)
    // on OfflineAudioContext. The requested send stays connected throughout.
    void this.reverb.ready.catch(error => console.warn('Reverb IR unavailable',error));

    const groupA=this.trackGroupA=new Tone.Gain(this.groupLevels[0]),groupB=this.trackGroupB=new Tone.Gain(this.groupLevels[1]);groupA.connect(this.voiceBus);groupB.connect(this.voiceBus);this.trackRacks=Array.from({length:TRACK_COUNT},()=>new TrackRack(Tone.getContext(),groupA,groupB,this.delay,this.reverb));this.setTrackEffects(this.trackFx,this.fxBpm);
    this.soundDesign=new SoundDesignEngine(this.voiceBus,this.filter,this.panner,this.limiter);
    this.setSoundDesign(this.soundPatch);
    this.started = true;
    await this.setEngine('superwave');
  }

  get isStarted(): boolean {
    return this.started;
  }

  get isSwitchingEngine(): boolean {
    return this.switching;
  }

  async setEngine(type: EngineType): Promise<void> {
    if (!this.started) return;
    this.requestedEngine = type;
    // Serialize all asynchronous engine loads to avoid overlapping worklet
    // registration, prematurely disposed voices, and stale switch completion.
    const task = this.engineQueue.catch(() => undefined).then(async () => {
      if (type !== this.requestedEngine) return;
      this.switching = true;
      let next: Voice[] = [];
      try {
        if (type === 'karplus' || type === 'wavetable' || type === 'physical') await this.ensureWorkletLoaded(type);
        if (type !== this.requestedEngine) return;
        // Warm a small pool and grow on actual polyphony, rather than starting up to 96 idle oscillators at each switch.
        for(let i=0;i<(type==='physical'?PHYSICAL_VOICES:4);i++)next.push(this.createVoice(type));
        for(const v of next){
          const input=type==='physical'?this.harpPerformanceBus:this.voiceBus;
          Tone.connect(v.output,input);this.voiceRoutes.set(v,input);
        }
        this.heldVoice?.release();
        this.heldVoice = null;
        for (const old of this.voices) {this.generation.delete(old);old.dispose();}
        this.voices = next;
        this.voiceStrings.clear();this.stringVoices.clear();
        this.engineType = type;
        this.voiceUntil = new WeakMap<Voice,number>();this.voiceStart=new WeakMap();
      } catch (error) {
        for (const v of next) v.dispose();
        throw error;
      } finally {
        this.switching = false;
      }
    });
    this.engineQueue = task;
    return task;
  }

  get offlineMaster():MasterSnapshot{if(!this.started)return {...defaultMaster,designDelay:this.soundPatch};return {designDelay:this.soundPatch,cutoff:Number(this.filter.frequency.value),q:this.filter.Q.value,filter:this.filter.type as FilterType,distortion:this.saturator.wet.value,reverb:this.reverbSend.gain.value,delay:this.delaySend.gain.value,chorus:this.chorusSend.gain.value,pan:this.panner.pan.value,volume:this.outputBus.gain.value,low:this.eq.low.value,mid:this.eq.mid.value,high:this.eq.high.value,threshold:this.compressor.threshold.value,ratio:this.compressor.ratio.value,phaser:this.designPhaserSend?.gain.value??0};}
  get currentSustain():number{return this.sustain;}
  get currentEngine(): EngineType {
    return this.engineType;
  }

  private async ensureWorkletLoaded(type: 'karplus' | 'wavetable' | 'physical'): Promise<void> {
    if (this.workletsLoaded.has(type)) return;
    // Tone.Context.addAudioWorkletModule() caches a single shared promise
    // per context regardless of which URL was requested — loading a second,
    // different worklet module after the first silently no-ops instead of
    // actually fetching it, leaving that processor name unregistered with
    // no thrown error (confirmed by testing each worklet's raw DSP output
    // in isolation, where both measure fine; the module just never loads
    // the second time around). Calling the native audioWorklet.addModule
    // directly bypasses Tone's broken cache; workletsLoaded above is this
    // class's own per-type guard against reloading the same module twice.
    const addModule = async () => {
      const url = workletModules[type];
      const task = Tone.getContext().rawContext.audioWorklet.addModule(url);
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          task,
          new Promise<never>((_, reject) => {
            timeout = setTimeout(() => reject(new Error('AudioWorklet load timed out: ' + url)), 6500);
          }),
        ]);
      } finally {
        if (timeout !== undefined) clearTimeout(timeout);
      }
    };
    try { await addModule(); }
    catch { await addModule(); }
    this.workletsLoaded.add(type);
  }

  private createVoice(type: EngineType): Voice {
    switch (type) {
      case 'superwave':
        return new SuperwaveVoice(this.sustain);
      case 'physical': {
        const voice:WorkletVoice=new WorkletVoice('physical-string-processor','message','physical',this.sustain,Tone.getContext(),undefined,e=>this.audioObserver?.(e),(token,active)=>this.recoverCancelledPhysicalVoice(voice,token,active));
        return voice;
      }
      case 'karplus':
        return new WorkletVoice('ks-processor', 'message', 'karplus', this.sustain);
      case 'wavetable':
        return new WorkletVoice('wavetable-processor', 'param', 'wavetable', this.sustain);
      case 'pad':
        return new PadVoice(this.sustain);
      case 'analog':
        return new AnalogVoice(this.sustain);
    }
  }

  // The worklet, not wall-clock inference, confirms cancellation before onset.
  // A stale ACK or one while an earlier note is still ringing never frees the slot.
  private recoverCancelledPhysicalVoice(voice:WorkletVoice,token:number,active:boolean):void{
    if(active||this.engineType!=='physical'||voice===this.heldVoice||!this.voices.includes(voice)||this.generation.get(voice)!==token)return;
    const now=Tone.immediate();
    voice.cancelQueuedEnvelope(now);
    this.generation.set(voice,token+1); // invalidate the old scheduled release
    this.voiceUntil.set(voice,now);this.voiceStart.delete(voice);
    this.voiceStrings.delete(voice);
    for(const [id,entry] of this.stringVoices)if(entry.voice===voice&&entry.token===token)this.stringVoices.delete(id);
  }

  private acquireVoice(at:number,until:number):Voice|undefined {
    const now=Tone.immediate(), physical=this.engineType==='physical';
    let voice=this.voices.find(v=>v!==this.heldVoice&&(this.voiceUntil.get(v)??0)<=now);
    if(!voice&&this.voices.length<(physical?PHYSICAL_VOICES:VOICE_COUNT)){
      voice=this.createVoice(this.engineType);voice.output.connect(this.voiceBus);this.voices.push(voice);
    }
    if(!voice){
      const eligible=this.voices.filter(v=>v!==this.heldVoice);
      voice=physical?stealablePhysicalVoice(eligible,now,v=>this.voiceStart.get(v)??0,v=>this.voiceUntil.get(v)??0):
        eligible.reduce<Voice|undefined>((old,v)=>!old||(this.voiceUntil.get(v)??0)<(this.voiceUntil.get(old)??0)?v:old,undefined);
    }
    if(!voice)return;
    this.voiceStart.set(voice,at);
    this.voiceUntil.set(voice,Math.max(at,until));return voice;
  }
  noteOn(midi: number, velocity: number,patch?:Patch,position?:import('./vj/audio-reactive').VJPosition): void {
    if (!this.started || this.switching || this.voices.length === 0) return;
    this.visualEvents.emit({kind:'melody',at:Tone.immediate(),velocity,midi,position});
    if(this.heldVoice){this.heldVoice.release();this.voiceUntil.set(this.heldVoice,Tone.now()+ENVELOPE_SHAPES[this.engineType].release);this.heldVoice=null;}
    const voice=this.acquireVoice(Tone.now(),Infinity);if(!voice)return;
    this.generation.set(voice, (this.generation.get(voice) ?? 0) + 1);
    this.voiceStrings.delete(voice);
    this.routeVoice(voice);voice.trigger(midiToFreq(midi), velocity);
    this.heldVoice = voice;
    this.soundDesign?.trigger(midiToFreq(midi),velocity,Tone.now(),null,patch);
  }

  /** Polyphonic one-shot pluck. Unlike noteOn/noteOff, does not mutate
   * the continuous Air-Synth held voice, so independent strings can ring. */
  pluck(midi: number, velocity = 0.75, durationMs = 180,profile?:PluckProfile,patch?:Patch): void {
    this.pluckAt(midi, velocity, durationMs, this.engineType==='physical'?Tone.immediate()+.008:Tone.now(),profile,undefined,patch);
  }
  /** Tone.Transport passes a timestamp on the audio clock for tight arpeggio timing. */
  pluckAt(midi: number, velocity = 0.75, durationMs = 180, at = Tone.now(),profile?:PluckProfile,track?:number,patch?:Patch,dsp?:NodeDSP,visualKind:'melody'|'bass'|null='melody',visualPosition?:import('./vj/audio-reactive').VJPosition,transportSeconds=0,beatWindow?:BeatWindow): TransportVoiceHandle|void {
    if (!this.started || this.switching || this.voices.length === 0){this.reportPluck(profile,'rejected',at,'engine-unavailable');return;}
    const performance=track===undefined&&profile?.performanceSource!==undefined;
    // Floor shaping is upstream of individual string volume. Do not revive a mute in the legacy clamp.
    if(performance&&(!Number.isFinite(velocity)||velocity<=0)){this.reportPluck(profile,'rejected',at,'muted');return;}
    const amp=performance?performanceEngineVelocity(velocity,this.harpPerformanceBalance,this.engineType,profile?.instrument):Math.max(0.05,Math.min(1,velocity));
    const performanceInput=performance?this.harpPerformanceBus:undefined;
    const present=()=>{if(visualKind)this.visualEvents.emit({kind:visualKind,at,velocity,midi,duration:durationMs/1000,track,position:visualPosition??profile?.visualPosition,scope:beatWindow?'transport':undefined});};
    const resolved=patch??(track===undefined?undefined:this.soundTracks[track]??undefined),modular=resolved?.modular;if(modular?.enabled&&track!==undefined){present();const route=this.eventRoute(track,dsp,at,durationMs/1000),dest=route?.input??this.trackInput(track);let handle:TransportVoiceHandle|undefined;if(dest)renderModularVoice(Tone.getContext(),dest,modular,midi,velocity,Math.max(Tone.immediate()+.003,at),durationMs/1000,this.modularMonitor(track),this.fxBpm,transportSeconds,beatWindow,beatWindow?(h=>{handle=h;}):undefined);return handle;}
    const holdMs=this.engineType==='physical'?Math.max(durationMs,1200*(profile?.sustain??1)):this.engineType==='pad'?Math.max(durationMs,1000):durationMs;
    const voice=this.acquireVoice(at,at+holdMs/1000+ENVELOPE_SHAPES[this.engineType].release+.05);
    if(!voice){this.reportPluck(profile,'rejected',at,'polyphony-cap');return;}
    present();
    const token = (this.generation.get(voice) ?? 0) + 1;
    this.generation.set(voice, token);
    if(profile?.stringId!==undefined)this.voiceStrings.set(voice,{id:profile.stringId,token});else this.voiceStrings.delete(voice);
    const event=this.eventRoute(track,dsp,at,durationMs/1000);this.routeVoice(voice,track,event?.input??performanceInput);voice.trigger(midiToFreq(midi+(profile?.pitchBend??0)),amp,at,this.engineType==='physical'&&profile?{...profile,reservationGeneration:token}:profile);this.reportPluck(profile,'submitted',at);
    this.soundDesign?.trigger(midiToFreq(midi+(profile?.pitchBend??0)),velocity,at,durationMs/1000,patch??(track===undefined?undefined:this.soundTracks[track]??undefined),false,event?.input??this.trackInput(track)??performanceInput);
    if(this.engineType!=='physical'&&profile&&!profile.holdPitch&&Math.abs(profile.pitchBend)>.001){
      const bendDelay=Math.max(0,(at-Tone.immediate())*1000)+35;
      Tone.getContext().setTimeout(()=>{if(this.generation.get(voice)===token)voice.glideTo(midiToFreq(midi));},bendDelay/1000);
    }
    const delayMs = Math.max(0, (at - Tone.immediate()) * 1000) + holdMs;
    if(profile?.stringId!==undefined){if(this.stringVoices.size>=64)this.stringVoices.delete(this.stringVoices.keys().next().value!);this.stringVoices.set(profile.stringId,{voice,token,until:Tone.immediate()+delayMs/1000});}
    // Release on the audio clock, not wall time; protect reused voices by generation.
    Tone.getContext().setTimeout(() => { if (this.generation.get(voice) === token) voice.release(); }, delayMs / 1000);
  }
  dampString(id:number):void{
    for(const [voice,entry] of this.voiceStrings)if(entry.id===id&&this.generation.get(voice)===entry.token){
      if(voice instanceof WorkletVoice)voice.damp();else voice.release();
      this.voiceStrings.delete(voice);
    }
    this.stringVoices.delete(id);
  }
  bendString(id:number,midi:number):boolean {
    if(!this.started||this.switching||this.engineType!=='physical')return false;
    const entry=this.stringVoices.get(id);
    if(!entry||entry.until<=Tone.immediate()||this.generation.get(entry.voice)!==entry.token||!this.voices.includes(entry.voice)){this.stringVoices.delete(id);return false;}
    entry.voice.glideTo(midiToFreq(midi));return true;
  }
  get audioState(): string { return Tone.getContext().state; }
  async resume(): Promise<boolean> {
    if (!this.started) { await this.start(); return this.started; }
    await Tone.start();
    return Tone.getContext().state === 'running';
  }

  setMasterVolume(value: number): void {
    if (!this.started) return;
    this.outputBus.gain.rampTo(Math.max(0, Math.min(1, value)), PARAM_RAMP_SECONDS);
  }

  /** Separate native bus for camera/mouse harp performances, not Piano/Draw/DAW. */
  setPerformanceVolume(value:number):void{
    this.harpPerformanceVolume=normalizePerformanceGain(value,this.harpPerformanceVolume);
    if(!this.harpPerformanceBus)return;
    const gain=this.harpPerformanceBus.gain,now=Tone.immediate();
    if(typeof gain.cancelAndHoldAtTime==='function')gain.cancelAndHoldAtTime(now);
    else{gain.cancelScheduledValues(now);gain.setValueAtTime(gain.value,now);}
    gain.linearRampToValueAtTime(this.harpPerformanceVolume,now+PARAM_RAMP_SECONDS);
  }
  setPerformanceBalance(enabled:boolean):void{this.harpPerformanceBalance=enabled===true;}

  get audioClockSeconds(){return Tone.immediate();}
  getOutputLevels(): { rms: number; peak: number } {
    if (!this.started) return { rms: 0, peak: 0 };
    const samples = this.waveform.getValue();
    let peak = 0, sum = 0;
    for (let i = 0; i < samples.length; i++) {
      const n = Number(samples[i]);
      peak = Math.max(peak, Math.abs(n));
      sum += n * n;
    }
    return { peak, rms: Math.sqrt(sum / Math.max(1, samples.length)) };
  }

  /** Real post-master spectrum (dB -> amplitude), separate from note-event animation. */
  getVisualLevels() {
    const level=this.getOutputLevels();
    if(!this.started)return {...level,low:0,mid:0,high:0,spectrum:[] as number[],bands:undefined};
    return {...level,...analyzeSpectrum(this.spectrum.getValue(),Tone.getContext().sampleRate)};
  }

  glideTo(midi: number): void {
    this.heldVoice?.glideTo(midiToFreq(midi));
    this.soundDesign?.glide(midiToFreq(midi));
  }

  noteOff(): void {
    this.soundDesign?.release();
    if(this.heldVoice){this.heldVoice.release();this.voiceUntil.set(this.heldVoice,Tone.now()+ENVELOPE_SHAPES[this.engineType].release);}
    this.heldVoice = null;
  }

  setFilter(cutoffHz: number, resonanceQ: number): void {
    if (!this.started) return;
    this.filter.frequency.rampTo(cutoffHz, PARAM_RAMP_SECONDS);
    this.filter.Q.rampTo(resonanceQ, PARAM_RAMP_SECONDS);
  }

  setFilterType(type: FilterType): void {
    if (!this.started) return;
    this.filter.type = type;
  }

  setReverbMix(mix: number): void {
    if (!this.started) return;
    this.reverbSend.gain.rampTo(mix, PARAM_RAMP_SECONDS);
  }

  setDelayMix(mix: number): void {
    if (!this.started) return;
    this.legacyDelayMix=mix;
    this.delaySend.gain.rampTo(this.soundPatch.delayOn?0:mix, PARAM_RAMP_SECONDS);
  }

  setChorusMix(mix: number): void {
    if (!this.started) return;
    this.chorusSend.gain.rampTo(mix, PARAM_RAMP_SECONDS);
  }

  /** Applies immediately to every pooled voice (not just the held one) and
   * is remembered for voices created after future engine switches — sustain
   * reads as a global instrument property, not a per-note one-off. */
  setSustain(value: number): void {
    this.sustain = value;
    for (const voice of this.voices) voice.setSustain(value);
  }

  setDistortion(value:number):void {if(this.started)this.saturator.wet.rampTo(value,PARAM_RAMP_SECONDS);}
  setEQ(value:number):void {if(this.started){this.eq.low.rampTo(-value*6,PARAM_RAMP_SECONDS);this.eq.high.rampTo(value*6,PARAM_RAMP_SECONDS);}}
  setCompression(value:number):void {if(this.started)this.compressor.ratio.rampTo(1+value*7,PARAM_RAMP_SECONDS);}
  setPan(pan: number): void {
    if (!this.started) return;
    this.panner.pan.rampTo(pan, PARAM_RAMP_SECONDS);
  }

  setMuted(muted: boolean): void {
    if (!this.started) return;
    this.masterGain.gain.rampTo(muted ? 0 : 1, MUTE_RAMP_SECONDS);
  }

  getRecordingDestinationStream(): MediaStream {
    if (!this.recordingDestination) {
      this.recordingDestination = Tone.getContext().createMediaStreamDestination();
      this.peakSafety.connect(this.recordingDestination);
    }
    return this.recordingDestination.stream;
  }

  /** Loads a user-supplied audio file as a looping backing track, mixed
   * into the same graph the synth uses (see outputBus in start() for why),
   * so pressing Record captures both together with no extra permissions. */
  async loadBackingTrack(file: File): Promise<void> {
    if (!this.started) return;
    const url = URL.createObjectURL(file);
    const player = new Tone.Player();
    try {
      await player.load(url);
    } catch (err) {
      player.dispose();
      URL.revokeObjectURL(url);
      throw err;
    }
    // Only tear down the previous track once the new one has loaded
    // successfully, so a failed file doesn't silently stop whatever was
    // already playing.
    this.backingWorker?.terminate();
    this.backingWorker=null;
    this.backingPlayer?.dispose();
    if (this.backingObjectUrl) URL.revokeObjectURL(this.backingObjectUrl);
    this.backingObjectUrl = url;
    player.loop = true;
    player.connect(this.backingGain);
    this.backingOffset=0;this.backingRevision++;
    this.backingStart=Tone.now();player.start(this.backingStart);
    this.backingPlayer = player;this.backingMap=null;this.backingPeaks=[];
    this.backingAnalysis='analyzing';
    const buffer=player.buffer.get();
    if(!buffer){this.backingAnalysis='failed';return;}
    try{
      const worker=new Worker(new URL('./vj/beat-map.worker.ts',import.meta.url),{type:'module'});
      this.backingWorker=worker;
      const finish=(data?:{map?:import('./vj/beat-map').BeatMap;peaks?:number[]})=>{
        worker.terminate();
        if(this.backingWorker!==worker||this.backingPlayer!==player)return;
        this.backingWorker=null;
        if(data?.map){this.backingMap=data.map;this.backingPeaks=data.peaks??[];this.backingAnalysis='ready';}
        else this.backingAnalysis='failed';
      };
      worker.onmessage=e=>finish(e.data);
      worker.onerror=()=>finish();
      worker.onmessageerror=()=>finish();
      const samples=buffer.getChannelData(0).slice();
      worker.postMessage({samples,sampleRate:buffer.sampleRate},[samples.buffer]);
    }catch{
      this.backingWorker?.terminate();this.backingWorker=null;this.backingAnalysis='failed';
    }
  }

  private backingPosition(at=Tone.immediate()){
    const duration=this.backingPlayer?.buffer.duration??0;
    if(!(duration>0))return 0;
    const elapsed=this.backingTrackPlaying?Math.max(0,at-this.backingStart):0;
    return (this.backingOffset+elapsed)%duration;
  }

  get backingTimeline(){
    const player=this.backingPlayer;if(!player)return null;
    return {map:this.backingMap,peaks:this.backingPeaks,seconds:this.backingPosition(),duration:player.buffer.duration,playing:this.backingTrackPlaying,status:this.backingAnalysis,revision:this.backingRevision};
  }

  get backingBeatMap(){const map=this.backingMap;if(!map||!this.backingTrackPlaying)return null;return {map,seconds:this.backingPosition(),revision:this.backingRevision};}

  seekBackingTrack(seconds:number):void{
    const player=this.backingPlayer,duration=player?.buffer.duration??0;
    if(!player||!(duration>0)||!Number.isFinite(seconds))return;
    const offset=Math.max(0,Math.min(Math.max(0,duration-.001),seconds));
    const at=Tone.now();
    if(this.backingTrackPlaying)player.seek(offset,at);
    this.backingOffset=offset;this.backingStart=at;this.backingRevision++;
  }

  get hasBackingTrack(): boolean {
    return this.backingPlayer !== null;
  }

  get backingTrackPlaying(): boolean {
    return this.backingPlayer?.state === 'started';
  }

  toggleBackingTrackPlayback(): boolean {
    if (!this.backingPlayer) return false;
    if (this.backingPlayer.state === 'started') {
      const at=Tone.now();this.backingOffset=this.backingPosition(at);
      this.backingPlayer.stop(at);
    } else {
      this.backingStart=Tone.now();this.backingPlayer.start(this.backingStart,this.backingOffset);
    }
    this.backingRevision++;
    return this.backingTrackPlaying;
  }

  setBackingVolume(volume: number): void {
    this.backingLevel=Number.isFinite(volume)?Math.max(0,Math.min(1,volume)):DEFAULT_BACKING_VOLUME;
    if (!this.started) return;
    this.backingGain.gain.rampTo(this.backingLevel, PARAM_RAMP_SECONDS);
  }
}
