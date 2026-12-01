import {envelopeLevel,type ModularPatch} from './modular-model.ts';
type Factory=Pick<BaseAudioContext,'createOscillator'|'createGain'|'createBiquadFilter'|'sampleRate'>;
/** Shared by real-time and native OfflineAudioContext. No wall-clock timing. */
export function renderModularVoice(ctx:Factory,dest:AudioNode,p:ModularPatch,midi:number,velocity:number,at:number,duration:number){
 const osc=ctx.createOscillator(),lfo=ctx.createOscillator(),filter=ctx.createBiquadFilter(),vca=ctx.createGain(),tremolo=ctx.createGain(),nodes:AudioNode[]=[osc,lfo,filter,vca,tremolo];const stop=at+Math.max(.025,duration),end=stop+p.release+.01,peak=Math.max(0,Math.min(1,velocity))*p.level;
 osc.type=p.wave;osc.frequency.value=Math.min(ctx.sampleRate*.42,440*Math.pow(2,(midi-69)/12+p.octave));lfo.type='sine';lfo.frequency.value=p.rate;filter.type='lowpass';filter.frequency.value=Math.min(ctx.sampleRate*.45,p.cutoff);filter.Q.value=p.q;
 osc.connect(filter);filter.connect(vca);vca.connect(tremolo);tremolo.connect(dest);tremolo.gain.value=p.routes.includes('amp')?1-p.amp*.5:1;
 const cable=(param:AudioParam,depth:number)=>{const g=ctx.createGain();g.gain.value=depth;lfo.connect(g);g.connect(param);nodes.push(g);};
 if(p.routes.includes('pitch'))cable(osc.detune,p.pitch);if(p.routes.includes('filter'))cable(filter.frequency,Math.min(p.filter,p.cutoff-20,Math.max(0,ctx.sampleRate*.45-p.cutoff)));if(p.routes.includes('amp'))cable(tremolo.gain,p.amp*.5);
 vca.gain.value=0;vca.gain.setValueAtTime(0,at);const attack=at+p.attack,decay=attack+p.decay;if(stop>=attack)vca.gain.linearRampToValueAtTime(peak,attack);if(stop>=decay)vca.gain.linearRampToValueAtTime(peak*p.sustain,decay);vca.gain.linearRampToValueAtTime(peak*envelopeLevel(p,stop-at),stop);vca.gain.linearRampToValueAtTime(0,stop+p.release);
 osc.start(at);lfo.start(at);osc.stop(end);lfo.stop(end);osc.onended=()=>{for(const n of nodes)try{n.disconnect();}catch{}};return end;
}
