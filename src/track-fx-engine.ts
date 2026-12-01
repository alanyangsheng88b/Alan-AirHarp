import * as Tone from 'tone';
import {fxDelay,rackKey,sanitizeTrackFx,type TrackFx,type FxKind} from './track-fx-model';
type Factory=ReturnType<typeof Tone.getContext>;
type Tap={pre:AnalyserNode;post:AnalyserNode;a:Float32Array<ArrayBuffer>;b:Float32Array<ArrayBuffer>;reduction?:()=>number};
type Graph={taps:Map<FxKind,Tap>;entry:GainNode;fade:GainNode;nodes:AudioNode[];osc:OscillatorNode[];updates:((p:TrackFx,bpm:number)=>void)[];key:string;timer?:number};
const ramp=(p:AudioParam,v:number,t:number)=>{p.cancelScheduledValues(t);p.setTargetAtTime(v,t,.025);};
export class TrackRack{
 readonly input:GainNode;private output:GainNode;private pan:StereoPannerNode;private panValue=0;private mixGain:GainNode;private mixValue=1;private cutoff:BiquadFilterNode;private cutoffValue=20000;private pre:AnalyserNode;private post:AnalyserNode;
 // A 170 ms window at 48 kHz avoids missing short plucks between UI frames.
 private a=new Float32Array(8192);private b=new Float32Array(8192);
 private ctx:Factory;private current:Graph|null=null;private retired:Graph[]=[];private impulse:AudioBuffer|null=null;
 constructor(ctx:Factory,bus:Tone.Gain){this.ctx=ctx;this.input=ctx.createGain();this.output=ctx.createGain();this.pan=ctx.createStereoPanner();this.mixGain=ctx.createGain();this.cutoff=ctx.createBiquadFilter();this.cutoff.type='lowpass';this.cutoff.frequency.value=Math.min(20000,ctx.sampleRate*.49);this.cutoff.Q.value=.707;this.pre=ctx.createAnalyser();this.post=ctx.createAnalyser();this.pre.fftSize=this.a.length;this.post.fftSize=this.b.length;this.input.connect(this.pre);this.output.connect(this.cutoff);this.cutoff.connect(this.pan);this.pan.connect(this.mixGain);this.mixGain.connect(this.post);Tone.connect(this.mixGain,bus);this.apply(sanitizeTrackFx(null),120);}
 private ir(){if(this.impulse)return this.impulse;const n=Math.floor(this.ctx.sampleRate*1.7),b=this.ctx.createBuffer(2,n,this.ctx.sampleRate);let seed=1234567;for(let c=0;c<2;c++){const a=b.getChannelData(c);for(let i=0;i<n;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;a[i]=(seed/4294967296*2-1)*Math.pow(1-i/n,3)*.35;}}this.impulse=b;return b;}
 private build(p:TrackFx,bpm:number):Graph{
  const ctx=this.ctx,t=Tone.immediate(),entry=ctx.createGain(),fade=ctx.createGain(),nodes:AudioNode[]=[entry,fade],osc:OscillatorNode[]=[],updates:Graph['updates']=[];
  const taps=new Map<FxKind,Tap>();let last:AudioNode=entry;const add=<T extends AudioNode>(n:T)=>{nodes.push(n);return n;};
  const insert=(start:AudioNode,end:AudioNode=start)=>{last.connect(start);last=end;};
  const parallel=(processor:AudioNode,end:AudioNode,wetValue:(p:TrackFx)=>number)=>{const input=add(ctx.createGain()),out=add(ctx.createGain()),dry=add(ctx.createGain()),wet=add(ctx.createGain());input.connect(dry);dry.connect(out);input.connect(processor);end.connect(wet);wet.connect(out);insert(input,out);const set=(v:TrackFx,initial=false)=>{const w=wetValue(v);if(initial){dry.gain.value=1-w;wet.gain.value=w;}else{ramp(dry.gain,1-w,Tone.immediate());ramp(wet.gain,w,Tone.immediate());}};set(p,true);updates.push(v=>set(v));};
  for(const kind of p.order.filter(k=>p.enabled.includes(k))){const before=last;let reduction:(()=>number)|undefined;
   if(kind==='eq'){const eq=add(ctx.createBiquadFilter());eq.type='highshelf';eq.frequency.value=1800;eq.gain.value=p.eq;insert(eq);updates.push(v=>ramp(eq.gain,v.eq,Tone.immediate()));}
   else if(kind==='distortion'){const shape=add(ctx.createWaveShaper());shape.oversample='2x';const curve=new Float32Array(1025);for(let i=0;i<curve.length;i++){const x=2*i/(curve.length-1)-1;curve[i]=Math.tanh(3*x)/Math.tanh(3);}shape.curve=curve;parallel(shape,shape,v=>v.drive*.8);}
   else if(kind==='compressor'){const c=add(ctx.createDynamicsCompressor());c.threshold.value=p.threshold;c.ratio.value=p.ratio;c.attack.value=.005;c.release.value=.15;reduction=()=>c.reduction;insert(c);updates.push(v=>{ramp(c.threshold,v.threshold,Tone.immediate());ramp(c.ratio,v.ratio,Tone.immediate());});}
   else if(kind==='delay'){const d=add(ctx.createDelay(2)),fb=add(ctx.createGain()),lp=add(ctx.createBiquadFilter());d.delayTime.value=fxDelay(p,bpm);fb.gain.value=p.feedback;lp.type='lowpass';lp.frequency.value=3200;lp.Q.value=.001;d.connect(lp);lp.connect(fb);fb.connect(d);parallel(d,lp,v=>v.delayWet);updates.push((v,b)=>{const now=Tone.immediate();ramp(d.delayTime,fxDelay(v,b),now);ramp(fb.gain,v.feedback,now);});}
   else if(kind==='reverb'){const c=add(ctx.createConvolver());c.buffer=this.ir();parallel(c,c,v=>v.reverbWet);}
   else if(kind==='chorus'){const d=add(ctx.createDelay(.1)),l=add(ctx.createOscillator()),g=add(ctx.createGain());d.delayTime.value=.018;l.frequency.value=.8;g.gain.value=.004;l.connect(g);g.connect(d.delayTime);l.start(t);osc.push(l);parallel(d,d,v=>v.chorusWet);}
   else if(kind==='phaser'){const filters=Array.from({length:4},()=>{const f=add(ctx.createBiquadFilter());f.type='allpass';f.frequency.value=800;f.Q.value=.6;return f;});for(let i=1;i<filters.length;i++)filters[i-1].connect(filters[i]);const l=add(ctx.createOscillator()),g=add(ctx.createGain());l.frequency.value=.55;g.gain.value=520;l.connect(g);filters.forEach(f=>g.connect(f.frequency));l.start(t);osc.push(l);parallel(filters[0],filters[3],v=>v.phaserWet);}
   const pre=add(ctx.createAnalyser()),post=add(ctx.createAnalyser());pre.fftSize=512;post.fftSize=512;before.connect(pre);last.connect(post);taps.set(kind,{pre,post,a:new Float32Array(512),b:new Float32Array(512),reduction});
  }
  last.connect(fade);fade.gain.value=0;fade.connect(this.output);this.input.connect(entry);return {entry,fade,nodes,osc,updates,key:rackKey(p),taps};
 }
 private dispose(g:Graph){if(g.timer!==undefined)window.clearTimeout(g.timer);try{this.input.disconnect(g.entry);}catch{}for(const o of g.osc)try{o.stop();}catch{}for(const n of g.nodes)n.disconnect();this.retired=this.retired.filter(x=>x!==g);}
 apply(raw:TrackFx,bpm:number){const p=sanitizeTrackFx(raw),t=Tone.immediate();ramp(this.output.gain,p.gain,t);if(this.current?.key===rackKey(p)){for(const update of this.current.updates)update(p,bpm);return;}const old=this.current,next=this.build(p,bpm);this.current=next;if(!old){next.fade.gain.value=1;return;}next.fade.gain.setValueAtTime(0,t);next.fade.gain.linearRampToValueAtTime(1,t+.05);const prev=old.fade.gain;prev.cancelScheduledValues(t);prev.setValueAtTime(prev.value,t);prev.linearRampToValueAtTime(0,t+.05);this.retired.push(old);old.timer=window.setTimeout(()=>this.dispose(old),160);while(this.retired.length>3)this.dispose(this.retired[0]);}
 setPan(value:number){if(value===this.panValue)return;this.panValue=value;ramp(this.pan.pan,value,Tone.immediate());}
 setMixGain(value:number){if(value===this.mixValue)return;this.mixValue=value;ramp(this.mixGain.gain,value,Tone.immediate());}
 setCutoff(value:number){if(value===this.cutoffValue)return;this.cutoffValue=value;ramp(this.cutoff.frequency,Math.min(value,this.ctx.sampleRate*.49),Tone.immediate());}
 get analysisOutput(){return this.mixGain;}
 effectSamples(kind:FxKind){const t=this.current?.taps.get(kind);if(!t)return null;t.pre.getFloatTimeDomainData(t.a);t.post.getFloatTimeDomainData(t.b);return {pre:t.a,post:t.b,reduction:t.reduction?.()};}
 samples(){this.pre.getFloatTimeDomainData(this.a);this.post.getFloatTimeDomainData(this.b);const meter=(a:Float32Array)=>{let peak=0,s=0;for(const v of a){peak=Math.max(peak,Math.abs(v));s+=v*v;}return {peak,rms:Math.sqrt(s/a.length)};};return {pre:meter(this.a),post:meter(this.b),order:this.current?.key??''};}
}
