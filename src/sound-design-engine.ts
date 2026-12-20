import * as Tone from 'tone';
import {clamp,defaults,delaySeconds,envelopeAt,pulseCoefficients,sanitize,type Patch} from './sound-design-model';
type LayerVoice={end:number;release:(t:number)=>void;glide:(hz:number)=>void;kill:()=>void;fade:()=>void;update:(p:Patch)=>void;global:boolean};
type AudioFactory=ReturnType<typeof Tone.getContext>;
const smooth=(param:AudioParam,value:number,t:number)=>{param.cancelScheduledValues(t);param.setTargetAtTime(value,t,.025);};
export class SoundDesignEngine {
 private ctx:AudioFactory=Tone.getContext();
 private patch:Patch={...defaults};
 private voices:LayerVoice[]=[];
 private held:LayerVoice|null=null;private compareVoice:LayerVoice|null=null;
 private auditionVoice:LayerVoice|null=null;private auditionAt=0;private auditionTimer:number|undefined;
 private noise:AudioBuffer|null=null;
 private input=this.ctx.createGain();
 private taps=[this.ctx.createDelay(2),this.ctx.createDelay(2)];
 private tones=[this.ctx.createBiquadFilter(),this.ctx.createBiquadFilter()];
 private pans=[this.ctx.createStereoPanner(),this.ctx.createStereoPanner()];
 private self=[this.ctx.createGain(),this.ctx.createGain()];
 private cross=[this.ctx.createGain(),this.ctx.createGain()];
 private wet=this.ctx.createGain();
 private synthGain=this.ctx.createGain();
 private response=this.ctx.createBiquadFilter();private delayPre=this.ctx.createAnalyser();private delayPost=this.ctx.createAnalyser();private delayA=new Float32Array(512);private delayB=new Float32Array(512);
 private pre=this.ctx.createAnalyser();private post=this.ctx.createAnalyser();private filterPre=this.ctx.createAnalyser();private filterPost=this.ctx.createAnalyser();
 private left=this.ctx.createAnalyser();private right=this.ctx.createAnalyser();private layerAnalyser=this.ctx.createAnalyser();
 private wavePre=new Float32Array(1024);private wavePost=new Float32Array(1024);
 private dbPre=new Float32Array(512);private dbPost=new Float32Array(512);private filterPreDb=new Float32Array(512);private filterPostDb=new Float32Array(512);
 private l=new Float32Array(1024);private r=new Float32Array(1024);private layerSamples=new Float32Array(1024);
 private frequencies=Float32Array.from({length:128},(_,i)=>20*Math.pow(1000,i/127));
 private magnitudes=new Float32Array(128);private phases=new Float32Array(128);
 private last:{at:number;hold:number;patch:Patch}|null=null;
 constructor(bus:Tone.Gain,filter:Tone.Filter,returnBus:Tone.Panner,output:Tone.Limiter){
  this.input.gain.value=0;this.wet.gain.value=0;this.synthGain.gain.value=1;
  Tone.connect(this.synthGain,bus);Tone.connect(filter,this.input);Tone.connect(this.wet,returnBus);
  this.input.connect(this.taps[0]);this.delayPre.fftSize=512;this.delayPost.fftSize=512;this.input.connect(this.delayPre);this.wet.connect(this.delayPost);
  for(let i=0;i<2;i++){
   this.taps[i].delayTime.value=.375;this.tones[i].type='lowpass';this.tones[i].frequency.value=2600;this.tones[i].Q.value=.0001;
   this.self[i].gain.value=0;this.cross[i].gain.value=0;
   this.taps[i].connect(this.tones[i]);this.tones[i].connect(this.pans[i]);this.pans[i].connect(this.wet);
   this.tones[i].connect(this.self[i]);this.self[i].connect(this.taps[i]);
   this.tones[i].connect(this.cross[i]);this.cross[i].connect(this.taps[1-i]);
  }
  for(const a of [this.pre,this.post,this.left,this.right,this.layerAnalyser,this.filterPre,this.filterPost]){a.fftSize=1024;a.smoothingTimeConstant=.6;}
  Tone.connect(bus,this.pre);Tone.connect(output,this.post);this.synthGain.connect(this.layerAnalyser);
  const split=this.ctx.createChannelSplitter(2);Tone.connect(output,split);split.connect(this.left,0);split.connect(this.right,1);
 }
 apply(p:Patch){
  const previous=this.patch;this.patch=sanitize(p);p=this.patch;const t=Tone.immediate();
  if(previous.filter!==p.filter||previous.cutoff!==p.cutoff||previous.q!==p.q||previous.mix!==p.mix||previous.enabled!==p.enabled||previous.lfoDepth!==p.lfoDepth||previous.lfoRate!==p.lfoRate||previous.detune!==p.detune)for(const voice of this.voices)if(voice.global)voice.update(p);
  smooth(this.input.gain,p.delayOn?1:0,t);smooth(this.wet.gain,p.delayOn?p.wet:0,t);
  for(let i=0;i<2;i++){
   smooth(this.taps[i].delayTime,delaySeconds(p),t);smooth(this.tones[i].frequency,p.tone,t);
   smooth(this.pans[i].pan,p.ping?(i===0?-.85:.85):0,t);
   smooth(this.self[i].gain,p.delayOn&&!p.ping?p.feedback:0,t);smooth(this.cross[i].gain,p.delayOn&&p.ping?p.feedback:0,t);
  }
  this.response.type=p.filter;this.response.frequency.value=Math.min(p.cutoff,this.ctx.sampleRate*.48);this.response.Q.value=p.q;
 }
 trigger(hz:number,velocity:number,at:number,duration:number|null,override?:Patch,preview=false,destination?:GainNode,compare=false,pitchPath?:readonly {seconds:number;hz:number}[]){
  const p=override??this.patch;if(!p.enabled||p.mix<=0)return;
  const t=Math.max(Tone.immediate()+.003,at),v=clamp(velocity,.01,1);
  const f=clamp(hz*Math.pow(2,p.octave),20,12000);
  const filter=this.ctx.createBiquadFilter(),amp=this.ctx.createGain(),mix=this.ctx.createGain();mix.gain.value=p.mix*.48;if(compare){mix.gain.setValueAtTime(0,t);mix.gain.linearRampToValueAtTime(p.mix*.48,t+.045);}
  filter.type=p.filter;filter.Q.value=p.q;
  const cutoff=clamp(p.cutoff,20,this.ctx.sampleRate*.45);
  filter.frequency.setValueAtTime(clamp(cutoff*Math.pow(2,p.env*(1-p.velocity+p.velocity*v)),20,this.ctx.sampleRate*.45),t);
  filter.frequency.exponentialRampToValueAtTime(cutoff,t+p.filterDecay);
  amp.gain.setValueAtTime(0,t);amp.gain.linearRampToValueAtTime(v*.45,t+p.attack);amp.gain.linearRampToValueAtTime(v*.45*p.sustain,t+p.attack+p.decay);
  filter.connect(amp);filter.connect(this.filterPost);amp.connect(mix);mix.connect(destination??this.synthGain);if(destination)mix.connect(this.layerAnalyser);
  const stops:((time:number)=>void)[]=[],glides:((freq:number)=>void)[]=[],detunes:((value:number)=>void)[]=[],nodes:AudioNode[]=[filter,amp,mix];
  const lfo=this.ctx.createOscillator(),lfoGain=this.ctx.createGain();lfo.frequency.value=p.lfoRate;lfoGain.gain.value=p.lfoDepth;lfo.connect(lfoGain);lfo.start(t);stops.push(time=>lfo.stop(time));nodes.push(lfo,lfoGain);
  const osc=(wave:OscillatorType|'pulse',offset:number,gain:number,ratio=1)=>{
   const o=this.ctx.createOscillator(),g=this.ctx.createGain();g.gain.value=gain;
   if(wave==='pulse'){const c=pulseCoefficients(p.width);o.setPeriodicWave(this.ctx.createPeriodicWave(c.real,c.imag));}else o.type=wave;
   o.frequency.value=f*ratio;if(pitchPath?.length){o.frequency.setValueAtTime(f*ratio,t);for(const q of pitchPath)if(q.seconds>0)o.frequency.exponentialRampToValueAtTime(clamp(q.hz*Math.pow(2,p.octave)*ratio,20,12000),t+q.seconds);}o.detune.value=offset;detunes.push(value=>smooth(o.detune,value+offset-p.detune,Tone.immediate()));lfoGain.connect(o.detune);o.connect(g);g.connect(filter);g.connect(this.filterPre);o.start(t);
   stops.push(time=>o.stop(time));glides.push(freq=>smooth(o.frequency,clamp(freq*Math.pow(2,p.octave)*ratio,20,12000),Tone.immediate()));nodes.push(o,g);
  };
  if(p.wave==='noise'){
   if(!this.noise){this.noise=this.ctx.createBuffer(1,this.ctx.sampleRate,this.ctx.sampleRate);const data=this.noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;}
   const s=this.ctx.createBufferSource();s.buffer=this.noise;s.loop=true;s.connect(filter);s.connect(this.filterPre);s.start(t);stops.push(time=>s.stop(time));nodes.push(s);
  }else{
   osc(p.wave==='stack'?'sawtooth':p.wave,p.detune,1-p.layer);
   if(p.layer>0)osc(p.wave==='stack'?'triangle':p.wave,p.detune+12,p.layer,p.wave==='stack'?1:2);
  }
  this.voices=this.voices.filter(x=>x.end>Tone.immediate());
  if(this.voices.length>=12){const oldest=this.voices.shift();oldest?.kill();}
  let killed=false, timer:number|undefined,liveCutoff=p.cutoff;
  const cleanup=()=>{if(killed)return;killed=true;for(const n of nodes)n.disconnect();this.voices=this.voices.filter(x=>x!==voice);if(this.held===voice)this.held=null;if(this.auditionVoice===voice)this.auditionVoice=null;if(this.compareVoice===voice)this.compareVoice=null;};
  const voice:LayerVoice={end:Infinity,global:!override,fade:()=>{if(killed)return;const now=Tone.immediate();mix.gain.cancelAndHoldAtTime(now);mix.gain.linearRampToValueAtTime(0,now+.045);window.setTimeout(()=>voice.kill(),85);},update:next=>{const n=Tone.immediate();smooth(mix.gain,next.enabled?next.mix*.48:0,n);if(filter.type!==next.filter)filter.type=next.filter;smooth(filter.Q,next.q,n);if(next.cutoff!==liveCutoff){liveCutoff=next.cutoff;smooth(filter.frequency,Math.min(next.cutoff,this.ctx.sampleRate*.45),n);}smooth(lfo.frequency,next.lfoRate,n);smooth(lfoGain.gain,next.lfoDepth,n);detunes.forEach(d=>d(next.detune));},glide:freq=>glides.forEach(g=>g(freq)),kill:()=>{if(timer!==undefined)clearTimeout(timer);for(const s of stops)try{s(Tone.immediate()+.005);}catch{}cleanup();},release:time=>{
   if(killed||voice.end!==Infinity)return;
   const rel=Math.max(t+.001,time),level=v*.45*envelopeAt(p,rel-t,rel-t);
   amp.gain.cancelScheduledValues(rel);if(rel<t+p.attack+p.decay)amp.gain.linearRampToValueAtTime(level,rel);else amp.gain.setValueAtTime(level,rel);amp.gain.linearRampToValueAtTime(0,rel+p.release);
   voice.end=rel+p.release+.03;for(const s of stops)s(voice.end);
   timer=window.setTimeout(cleanup,Math.max(0,(voice.end-Tone.immediate())*1000)+80);
   this.last={at:t,hold:rel-t,patch:p};
  }};
  this.voices.push(voice);this.last={at:t,hold:duration??Infinity,patch:p};
  if(compare){this.compareVoice?.fade();this.compareVoice=voice;voice.release(t+Math.max(.025,duration??2));}else if(preview){this.stopAudition();this.auditionVoice=voice;this.auditionAt=t;this.auditionTimer=window.setTimeout(()=>this.stopAudition(),5000);}else if(duration===null){this.held?.release(t);this.held=voice;}else voice.release(t+Math.max(.025,duration));
  return voice;
 }
 stopComparison(){this.compareVoice?.fade();this.compareVoice=null;}
 stopAudition(){if(this.auditionTimer!==undefined)window.clearTimeout(this.auditionTimer);this.auditionTimer=undefined;this.auditionVoice?.release(Math.max(Tone.immediate(),this.auditionAt+.30));this.auditionVoice=null;}
 release(){this.held?.release(Tone.immediate());this.held=null;}
 glide(hz:number){this.held?.glide(hz);}
 get envelope(){return this.last?envelopeAt(this.last.patch,Tone.immediate()-this.last.at,this.last.hold):0;}
 get responseCurve(){this.response.getFrequencyResponse(this.frequencies,this.magnitudes,this.phases);return this.magnitudes;}
 delaySamples(){this.delayPre.getFloatTimeDomainData(this.delayA);this.delayPost.getFloatTimeDomainData(this.delayB);return {pre:this.delayA,post:this.delayB};}
 get analysisStereo(){this.left.getFloatTimeDomainData(this.l);this.right.getFloatTimeDomainData(this.r);let left=0,right=0;for(const x of this.l)left=Math.max(left,Math.abs(x));for(const x of this.r)right=Math.max(right,Math.abs(x));return {left,right};}
 get samples(){
  this.pre.getFloatTimeDomainData(this.wavePre);this.post.getFloatTimeDomainData(this.wavePost);this.pre.getFloatFrequencyData(this.dbPre);this.post.getFloatFrequencyData(this.dbPost);this.filterPre.getFloatFrequencyData(this.filterPreDb);this.filterPost.getFloatFrequencyData(this.filterPostDb);this.left.getFloatTimeDomainData(this.l);this.right.getFloatTimeDomainData(this.r);this.layerAnalyser.getFloatTimeDomainData(this.layerSamples);
  const meter=(s:Float32Array)=>{let peak=0,sum=0;for(const n of s){peak=Math.max(peak,Math.abs(n));sum+=n*n;}return {peak,rms:Math.sqrt(sum/s.length)};};
  return {pre:this.wavePre,post:this.wavePost,preDb:this.dbPre,postDb:this.dbPost,filterPreDb:this.filterPreDb,filterPostDb:this.filterPostDb,left:meter(this.l),right:meter(this.r),layer:meter(this.layerSamples),sampleRate:this.ctx.sampleRate,envelope:this.envelope,response:this.responseCurve};
 }
}
