import * as Tone from 'tone';
import {clamp,delaySeconds,envelopeAt,pulseCoefficients,type Patch} from './sound-design-model';
type Factory=Pick<BaseAudioContext,'sampleRate'|'createBiquadFilter'|'createGain'|'createOscillator'|'createBuffer'|'createBufferSource'|'createPeriodicWave'|'createDelay'|'createStereoPanner'>;
const noiseBuffers=new WeakMap<Factory,AudioBuffer>();
/** Same oscillator, filter-envelope and gain law as SoundDesignEngine; schedule exclusively on the offline sample clock. */
export function scheduleSoundLayer(ctx:Factory,dest:AudioNode,p:Patch,midi:number,velocity:number,t:number,duration:number){
 if(!p.enabled||p.mix<=0)return ()=>{};
 const v=clamp(velocity,.01,1),f=clamp(440*Math.pow(2,(midi-69)/12+p.octave),20,12000),rel=t+Math.max(.025,duration),end=rel+p.release+.03;
 const filter=ctx.createBiquadFilter(),amp=ctx.createGain(),mix=ctx.createGain(),lfo=ctx.createOscillator(),lfoGain=ctx.createGain(),nodes:AudioNode[]=[filter,amp,mix,lfo,lfoGain];
 const cutoff=clamp(p.cutoff,20,ctx.sampleRate*.45);filter.type=p.filter;filter.Q.value=p.q;filter.frequency.setValueAtTime(clamp(cutoff*Math.pow(2,p.env*(1-p.velocity+p.velocity*v)),20,ctx.sampleRate*.45),t);filter.frequency.exponentialRampToValueAtTime(cutoff,t+p.filterDecay);mix.gain.value=p.mix*.48;filter.connect(amp);amp.connect(mix);mix.connect(dest);
 amp.gain.setValueAtTime(0,t);if(rel>=t+p.attack)amp.gain.linearRampToValueAtTime(v*.45,t+p.attack);if(rel>=t+p.attack+p.decay)amp.gain.linearRampToValueAtTime(v*.45*p.sustain,t+p.attack+p.decay);amp.gain.linearRampToValueAtTime(v*.45*envelopeAt(p,rel-t,rel-t),rel);amp.gain.linearRampToValueAtTime(0,rel+p.release);
 lfo.frequency.value=p.lfoRate;lfoGain.gain.value=p.lfoDepth;lfo.connect(lfoGain);lfo.start(t);lfo.stop(end);
 const osc=(wave:OscillatorType|'pulse',offset:number,gain:number,ratio=1)=>{const o=ctx.createOscillator(),g=ctx.createGain();g.gain.value=gain;if(wave==='pulse'){const c=pulseCoefficients(p.width);o.setPeriodicWave(ctx.createPeriodicWave(c.real,c.imag));}else o.type=wave;o.frequency.value=f*ratio;o.detune.value=offset;lfoGain.connect(o.detune);o.connect(g);g.connect(filter);o.start(t);o.stop(end);nodes.push(o,g);};
 if(p.wave==='noise'){let buffer=noiseBuffers.get(ctx);if(!buffer){buffer=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);const samples=buffer.getChannelData(0);let seed=21931;for(let i=0;i<samples.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;samples[i]=seed/2147483648-1;}noiseBuffers.set(ctx,buffer);}const s=ctx.createBufferSource();s.buffer=buffer;s.loop=true;s.connect(filter);s.start(t);s.stop(end);nodes.push(s);}else{osc(p.wave==='stack'?'sawtooth':p.wave,p.detune,1-p.layer);if(p.layer>0)osc(p.wave==='stack'?'triangle':p.wave,p.detune+12,p.layer,p.wave==='stack'?1:2);}
 return ()=>{for(const n of nodes)n.disconnect();};
}
/** Identical two-tap low-pass filtered self/cross feedback topology to live global delay. */
export function createOfflineDesignDelay(ctx:Factory,source:Tone.ToneAudioNode,output:Tone.ToneAudioNode,p:Patch){
 const input=ctx.createGain(),wet=ctx.createGain(),nodes:AudioNode[]=[input,wet],taps=[ctx.createDelay(2),ctx.createDelay(2)],tones=[ctx.createBiquadFilter(),ctx.createBiquadFilter()],pans=[ctx.createStereoPanner(),ctx.createStereoPanner()],self=[ctx.createGain(),ctx.createGain()],cross=[ctx.createGain(),ctx.createGain()];
 nodes.push(...taps,...tones,...pans,...self,...cross);input.gain.value=p.delayOn?1:0;wet.gain.value=p.delayOn?p.wet:0;Tone.connect(source,input);Tone.connect(wet,output);input.connect(taps[0]);
 for(let i=0;i<2;i++){taps[i].delayTime.value=delaySeconds(p);tones[i].type='lowpass';tones[i].frequency.value=Math.min(p.tone,ctx.sampleRate*.49);tones[i].Q.value=.0001;pans[i].pan.value=p.ping?(i===0?-.85:.85):0;self[i].gain.value=p.delayOn&&!p.ping?p.feedback:0;cross[i].gain.value=p.delayOn&&p.ping?p.feedback:0;taps[i].connect(tones[i]);tones[i].connect(pans[i]);pans[i].connect(wet);tones[i].connect(self[i]);self[i].connect(taps[i]);tones[i].connect(cross[i]);cross[i].connect(taps[1-i]);}
 return ()=>{for(const n of nodes)n.disconnect();};
}
