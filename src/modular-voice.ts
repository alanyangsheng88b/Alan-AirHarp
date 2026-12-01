import {envelopeLevel,type ModularPatch} from './modular-model.ts';
type Factory=Pick<BaseAudioContext,'createOscillator'|'createGain'|'createBiquadFilter'|'sampleRate'>;
/** Shared by real-time and native OfflineAudioContext. No wall-clock timing. */
export function renderModularVoice(ctx:Factory,dest:AudioNode,p:ModularPatch,midi:number,velocity:number,at:number,duration:number){
 const filter=ctx.createBiquadFilter(),vca=ctx.createGain(),tremolo=ctx.createGain(),nodes:AudioNode[]=[filter,vca,tremolo],sources:OscillatorNode[]=[];
 const stop=at+Math.max(.025,duration),end=stop+p.release+.01,peak=(p.gateConnected===false?0:Math.max(0,Math.min(1,velocity)))*p.level;
 const specs=[{wave:p.wave,octave:p.octave,detune:0,level:1},...(p.oscillators??[])],sum=specs.reduce((s,o)=>s+o.level,0);
 const oscillators=specs.map(o=>{const osc=ctx.createOscillator(),mix=ctx.createGain();osc.type=o.wave;osc.frequency.value=Math.min(ctx.sampleRate*.42,440*Math.pow(2,((p.pitchConnected===false?60:midi)-69)/12+o.octave));osc.detune.value=o.detune;mix.gain.value=o.level/sum;osc.connect(mix);mix.connect(filter);sources.push(osc);nodes.push(osc,mix);return osc;});
 filter.type='lowpass';filter.frequency.value=Math.min(ctx.sampleRate*.45,p.cutoff);filter.Q.value=p.q;filter.connect(vca);vca.connect(tremolo);tremolo.connect(dest);
 const lfos=[{rate:p.rate,pitch:p.pitch,filter:p.filter,amp:p.amp,routes:p.routes},...(p.lfos??[])];
 const total=(k:'pitch'|'filter'|'amp')=>lfos.reduce((s,l)=>s+(l.routes.includes(k)?l[k]:0),0);
 const maxFilter=Math.max(0,Math.min(filter.frequency.value-20,ctx.sampleRate*.45-filter.frequency.value));
 const scale=(k:'pitch'|'filter'|'amp',limit:number)=>Math.min(1,limit/Math.max(1e-9,total(k)));
 const ampScale=scale('amp',.8);tremolo.gain.value=1-total('amp')*ampScale*.5;
 for(const spec of lfos){if(!spec.routes.length)continue;const lfo=ctx.createOscillator();lfo.type='sine';lfo.frequency.value=spec.rate;sources.push(lfo);nodes.push(lfo);
  const cable=(param:AudioParam,depth:number)=>{if(depth<=0)return;const g=ctx.createGain();g.gain.value=depth;lfo.connect(g);g.connect(param);nodes.push(g);};
  if(spec.routes.includes('pitch'))for(const osc of oscillators)cable(osc.detune,spec.pitch*scale('pitch',100));
  if(spec.routes.includes('filter'))cable(filter.frequency,spec.filter*scale('filter',maxFilter));
  if(spec.routes.includes('amp'))cable(tremolo.gain,spec.amp*ampScale*.5);
 }
 vca.gain.value=0;vca.gain.setValueAtTime(0,at);const attack=at+p.attack,decay=attack+p.decay;if(stop>=attack)vca.gain.linearRampToValueAtTime(peak,attack);if(stop>=decay)vca.gain.linearRampToValueAtTime(peak*p.sustain,decay);vca.gain.linearRampToValueAtTime(peak*envelopeLevel(p,stop-at),stop);vca.gain.linearRampToValueAtTime(0,stop+p.release);
 for(const source of sources){source.start(at);source.stop(end);}oscillators[0].onended=()=>{for(const n of nodes)try{n.disconnect();}catch{}};return end;
}
