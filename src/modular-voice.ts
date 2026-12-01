import {envelopeLevel,modularCables,heldCV,cvRoutes,type ModularPatch} from './modular-model.ts';
import {sequencePlan,sequenceEnvelope,type SequenceStep,type EnvelopePoint} from './sequencer-pro.ts';
type Factory=Pick<BaseAudioContext,'createOscillator'|'createGain'|'createBiquadFilter'|'createBuffer'|'createBufferSource'|'createConstantSource'|'sampleRate'>;
export type ModularMonitor={audio:AnalyserNode;seq:AnalyserNode;hold:AnalyserNode;sequence?:{at:number;steps:SequenceStep[];envelope:EnvelopePoint[];patch:ModularPatch}};
const noiseCache=new WeakMap<Factory,AudioBuffer>();
/** Shared by real-time and native OfflineAudioContext. No wall-clock timing. */
export function renderModularVoice(ctx:Factory,dest:AudioNode,p:ModularPatch,midi:number,velocity:number,at:number,duration:number,monitor?:ModularMonitor,bpm=120,transportSeconds=0){
 const filter=ctx.createBiquadFilter(),vca=ctx.createGain(),tremolo=ctx.createGain(),nodes:AudioNode[]=[filter,vca,tremolo],sources:AudioScheduledSourceNode[]=[],mixer=ctx.createGain(),output=ctx.createGain(),ports=new Map<string,AudioNode>([['mix',mixer],['filter',filter],['amp',vca],['out',output]]);nodes.push(mixer,output);output.gain.value=p.audioCables===undefined?1:.65;const gateStage=ctx.createGain();nodes.push(gateStage);output.connect(gateStage);gateStage.connect(dest);if(monitor)gateStage.connect(monitor.audio);
 const stop=at+Math.max(.025,duration),end=stop+p.release+.01,peak=(p.gateConnected===false?0:Math.max(0,Math.min(1,velocity)))*p.level;
 const steps=sequencePlan(p,stop-at,bpm,transportSeconds),sequenced=!!(p.sequenceGate||p.sequenceTrigger),envelope=sequenced?sequenceEnvelope(p,steps,peak):[];if(monitor&&(!monitor.sequence||at>=monitor.sequence.at))monitor.sequence={at,steps:p.sequence?.length||sequenced?steps:[],envelope,patch:p};
 const specs=[{wave:p.wave,octave:p.octave,detune:0,level:1},...(p.oscillators??[])],sum=Math.max(1,specs.reduce((s,o)=>s+o.level,0)+(p.noise??0));
 const oscillators=specs.map((o,i)=>{const osc=ctx.createOscillator(),mix=ctx.createGain();osc.type=o.wave;osc.frequency.value=Math.min(ctx.sampleRate*.42,440*Math.pow(2,((p.pitchConnected===false?60:midi)-69)/12+o.octave));osc.detune.value=o.detune;mix.gain.value=o.level/sum;osc.connect(mix);ports.set('osc'+i,mix);sources.push(osc);nodes.push(osc,mix);return osc;});
 filter.type='lowpass';filter.frequency.value=Math.min(ctx.sampleRate*.45,p.cutoff);filter.Q.value=p.q;vca.connect(tremolo);const noise=ctx.createGain();noise.gain.value=(p.noise??0)/sum;nodes.push(noise);ports.set('noise',noise);if(p.noise){const src=ctx.createBufferSource();let buffer=noiseCache.get(ctx);if(!buffer){buffer=ctx.createBuffer(1,Math.floor(ctx.sampleRate),ctx.sampleRate);const data=buffer.getChannelData(0);let seed=1234;for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=seed/2147483648-1;}noiseCache.set(ctx,buffer);}src.buffer=buffer;src.loop=true;src.connect(noise);sources.push(src);nodes.push(src);}const cables=modularCables(p);for(const e of cables){const from=e.from==='amp'?tremolo:ports.get(e.from),to=ports.get(e.to);if(from&&to){const gain=ctx.createGain();gain.gain.value=e.to==='mix'||p.audioCables===undefined?1:1/Math.max(1,cables.filter(c=>c.to===e.to).length);from.connect(gain);gain.connect(to);nodes.push(gain);}}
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
 if(sequenced){vca.gain.value=1;const g=gateStage.gain;g.value=0;for(const [i,q] of envelope.entries()){if(i===0)g.setValueAtTime(q.value,at+q.time);else g.linearRampToValueAtTime(q.value,at+q.time);}}else{vca.gain.value=0;vca.gain.setValueAtTime(0,at);const attack=at+p.attack,decay=attack+p.decay;if(stop>=attack)vca.gain.linearRampToValueAtTime(peak,attack);if(stop>=decay)vca.gain.linearRampToValueAtTime(peak*p.sustain,decay);vca.gain.linearRampToValueAtTime(peak*envelopeLevel(p,stop-at),stop);vca.gain.linearRampToValueAtTime(0,stop+p.release);}
 // Separate sample-clock control sources; CV is normalized ±1, not hardware voltage.
 const cv=(kind:'seq'|'hold')=>{const routes=cvRoutes(p,kind),seq=kind==='seq',rate=seq?p.stepRate??2:p.holdRate??4,depth=p.holdDepth??0,active=seq?!!p.sequence?.length:depth>0;if(!active)return;
 const src=ctx.createConstantSource();src.offset.value=0;if(seq){for(const s of steps)src.offset.setValueAtTime(s.pitch/24,at+s.start);}else{const count=Math.min(4096,Math.ceil((end-at)*rate));for(let i=0;i<count;i++)src.offset.setValueAtTime(heldCV(i)*depth/100,at+i/rate);}sources.push(src);nodes.push(src);if(monitor)src.connect(monitor[kind]);
 const cable=(param:AudioParam,amount:number)=>{const g=ctx.createGain();g.gain.value=amount;src.connect(g);g.connect(param);nodes.push(g);};
 if(routes.includes('pitch'))for(const osc of oscillators)cable(osc.detune,seq?2400:100);
 if(routes.includes('filter'))cable(filter.frequency,Math.max(0,maxFilter*(1-scale('filter',maxFilter)*total('filter')/Math.max(1,maxFilter)))*.5);
 if(routes.includes('amp'))cable(tremolo.gain,.08);
 };cv('seq');cv('hold');
 // Sequenced ADSR is scheduled on the final VCA, including bypassed audio paths.
 for(const source of sources){source.start(at);source.stop(end);}oscillators[0].onended=()=>{for(const n of nodes)try{n.disconnect();}catch{}};return end;
}
