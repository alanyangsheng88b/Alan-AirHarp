import * as Tone from 'tone';
import {clamp,defaults,delaySeconds,envelopeAt,pulseCoefficients,sanitize,type Patch} from './sound-design-model';
type LayerVoice={end:number;release:(t:number)=>void;glide:(hz:number)=>void;kill:()=>void};
type AudioFactory=ReturnType<typeof Tone.getContext>;
const smooth=(param:AudioParam,value:number,t:number)=>{param.cancelScheduledValues(t);param.setTargetAtTime(value,t,.025);};
export class SoundDesignEngine {
 private ctx:AudioFactory=Tone.getContext();
 private patch:Patch={...defaults};
 private voices:LayerVoice[]=[];
 private held:LayerVoice|null=null;
 private noise:AudioBuffer|null=null;
 private input=this.ctx.createGain();
 private taps=[this.ctx.createDelay(2),this.ctx.createDelay(2)];
 private tones=[this.ctx.createBiquadFilter(),this.ctx.createBiquadFilter()];
 private pans=[this.ctx.createStereoPanner(),this.ctx.createStereoPanner()];
 private self=[this.ctx.createGain(),this.ctx.createGain()];
 private cross=[this.ctx.createGain(),this.ctx.createGain()];
 private wet=this.ctx.createGain();
 private synthGain=this.ctx.createGain();
 private response=this.ctx.createBiquadFilter();
 private pre=this.ctx.createAnalyser();private post=this.ctx.createAnalyser();
 private left=this.ctx.createAnalyser();private right=this.ctx.createAnalyser();
 private wavePre=new Float32Array(1024);private wavePost=new Float32Array(1024);
 private dbPre=new Float32Array(512);private dbPost=new Float32Array(512);
 private l=new Float32Array(1024);private r=new Float32Array(1024);
 private frequencies=Float32Array.from({length:128},(_,i)=>20*Math.pow(1000,i/127));
 private magnitudes=new Float32Array(128);private phases=new Float32Array(128);
 private last:{at:number;hold:number;patch:Patch}|null=null;
 constructor(bus:Tone.Gain,filter:Tone.Filter,returnBus:Tone.Panner,output:Tone.Limiter){
  this.input.gain.value=0;this.wet.gain.value=0;this.synthGain.gain.value=0;
  Tone.connect(this.synthGain,bus);Tone.connect(filter,this.input);Tone.connect(this.wet,returnBus);
  this.input.connect(this.taps[0]);
  for(let i=0;i<2;i++){
   this.taps[i].delayTime.value=.375;this.tones[i].type='lowpass';this.tones[i].frequency.value=2600;this.tones[i].Q.value=.0001;
   this.self[i].gain.value=0;this.cross[i].gain.value=0;
   this.taps[i].connect(this.tones[i]);this.tones[i].connect(this.pans[i]);this.pans[i].connect(this.wet);
   this.tones[i].connect(this.self[i]);this.self[i].connect(this.taps[i]);
   this.tones[i].connect(this.cross[i]);this.cross[i].connect(this.taps[1-i]);
  }
  for(const a of [this.pre,this.post,this.left,this.right]){a.fftSize=1024;a.smoothingTimeConstant=.6;}
  Tone.connect(bus,this.pre);Tone.connect(output,this.post);
  const split=this.ctx.createChannelSplitter(2);Tone.connect(output,split);split.connect(this.left,0);split.connect(this.right,1);
 }
 apply(p:Patch){
  this.patch=sanitize(p);p=this.patch;const t=Tone.immediate();
  smooth(this.synthGain.gain,p.enabled?p.mix*.48:0,t);
  smooth(this.input.gain,p.delayOn?1:0,t);smooth(this.wet.gain,p.delayOn?p.wet:0,t);
  for(let i=0;i<2;i++){
   smooth(this.taps[i].delayTime,delaySeconds(p),t);smooth(this.tones[i].frequency,p.tone,t);
   smooth(this.pans[i].pan,p.ping?(i===0?-.85:.85):0,t);
   smooth(this.self[i].gain,p.delayOn&&!p.ping?p.feedback:0,t);smooth(this.cross[i].gain,p.delayOn&&p.ping?p.feedback:0,t);
  }
  this.response.type=p.filter;this.response.frequency.value=Math.min(p.cutoff,this.ctx.sampleRate*.48);this.response.Q.value=p.q;
 }
 trigger(hz:number,velocity:number,at:number,duration:number|null,override?:Patch){
  const p=override??this.patch;if(!p.enabled||p.mix<=0)return;
  const t=Math.max(Tone.immediate()+.003,at),v=clamp(velocity,.01,1);
  const f=clamp(hz*Math.pow(2,p.octave),20,12000);
  const filter=this.ctx.createBiquadFilter(),amp=this.ctx.createGain();
  filter.type=p.filter;filter.Q.value=p.q;
  const cutoff=clamp(p.cutoff,20,this.ctx.sampleRate*.45);
  filter.frequency.setValueAtTime(clamp(cutoff*Math.pow(2,p.env*(1-p.velocity+p.velocity*v)),20,this.ctx.sampleRate*.45),t);
  filter.frequency.exponentialRampToValueAtTime(cutoff,t+p.filterDecay);
  amp.gain.setValueAtTime(0,t);amp.gain.linearRampToValueAtTime(v*.45,t+p.attack);amp.gain.linearRampToValueAtTime(v*.45*p.sustain,t+p.attack+p.decay);
  filter.connect(amp);amp.connect(this.synthGain);
  const stops:((time:number)=>void)[]=[],glides:((freq:number)=>void)[]=[],nodes:AudioNode[]=[filter,amp];
  const osc=(wave:OscillatorType|'pulse',offset:number,gain:number,ratio=1)=>{
   const o=this.ctx.createOscillator(),g=this.ctx.createGain();g.gain.value=gain;
   if(wave==='pulse'){const c=pulseCoefficients(p.width);o.setPeriodicWave(this.ctx.createPeriodicWave(c.real,c.imag));}else o.type=wave;
   o.frequency.value=f*ratio;o.detune.value=offset;o.connect(g);g.connect(filter);o.start(t);
   stops.push(time=>o.stop(time));glides.push(freq=>smooth(o.frequency,clamp(freq*Math.pow(2,p.octave)*ratio,20,12000),Tone.immediate()));nodes.push(o,g);
  };
  if(p.wave==='noise'){
   if(!this.noise){this.noise=this.ctx.createBuffer(1,this.ctx.sampleRate,this.ctx.sampleRate);const data=this.noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;}
   const s=this.ctx.createBufferSource();s.buffer=this.noise;s.loop=true;s.connect(filter);s.start(t);stops.push(time=>s.stop(time));nodes.push(s);
  }else{
   osc(p.wave==='stack'?'sawtooth':p.wave,p.detune,1-p.layer);
   if(p.layer>0)osc(p.wave==='stack'?'triangle':p.wave,p.detune+12,p.layer,p.wave==='stack'?1:2);
  }
  this.voices=this.voices.filter(x=>x.end>Tone.immediate());
  if(this.voices.length>=12){const oldest=this.voices.shift();oldest?.kill();}
  let killed=false, timer:number|undefined;
  const cleanup=()=>{if(killed)return;killed=true;for(const n of nodes)n.disconnect();this.voices=this.voices.filter(x=>x!==voice);if(this.held===voice)this.held=null;};
  const voice:LayerVoice={end:Infinity,glide:freq=>glides.forEach(g=>g(freq)),kill:()=>{if(timer!==undefined)clearTimeout(timer);for(const s of stops)try{s(Tone.immediate()+.005);}catch{}cleanup();},release:time=>{
   if(killed||voice.end!==Infinity)return;
   const rel=Math.max(t+.001,time),level=v*.45*envelopeAt(p,rel-t,rel-t);
   amp.gain.cancelScheduledValues(rel);amp.gain.setValueAtTime(level,rel);amp.gain.linearRampToValueAtTime(0,rel+p.release);
   voice.end=rel+p.release+.03;for(const s of stops)s(voice.end);
   timer=window.setTimeout(cleanup,Math.max(0,(voice.end-Tone.immediate())*1000)+80);
   this.last={at:t,hold:rel-t,patch:p};
  }};
  this.voices.push(voice);this.last={at:t,hold:duration??Infinity,patch:p};
  if(duration===null){this.held?.release(t);this.held=voice;}else voice.release(t+Math.max(.025,duration));
 }
 release(){this.held?.release(Tone.immediate());this.held=null;}
 glide(hz:number){this.held?.glide(hz);}
 get envelope(){return this.last?envelopeAt(this.last.patch,Tone.immediate()-this.last.at,this.last.hold):0;}
 get responseCurve(){this.response.getFrequencyResponse(this.frequencies,this.magnitudes,this.phases);return this.magnitudes;}
 get samples(){
  this.pre.getFloatTimeDomainData(this.wavePre);this.post.getFloatTimeDomainData(this.wavePost);this.pre.getFloatFrequencyData(this.dbPre);this.post.getFloatFrequencyData(this.dbPost);this.left.getFloatTimeDomainData(this.l);this.right.getFloatTimeDomainData(this.r);
  const meter=(s:Float32Array)=>{let peak=0,sum=0;for(const n of s){peak=Math.max(peak,Math.abs(n));sum+=n*n;}return {peak,rms:Math.sqrt(sum/s.length)};};
  return {pre:this.wavePre,post:this.wavePost,preDb:this.dbPre,postDb:this.dbPost,left:meter(this.l),right:meter(this.r),sampleRate:this.ctx.sampleRate,envelope:this.envelope,response:this.responseCurve};
 }
}
