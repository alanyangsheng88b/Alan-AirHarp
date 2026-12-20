import {sanitizeNodeDSP,type NodeDSP} from './node-dsp-model';
type Factory=Pick<BaseAudioContext,'sampleRate'|'createGain'|'createBiquadFilter'|'createStereoPanner'|'createWaveShaper'|'createDelay'>;
export function createEventDSP<T>(ctx:Factory,destination:T,raw:NodeDSP|undefined,connect:(out:AudioNode,dest:T)=>void){
 const p=sanitizeNodeDSP(raw);if(!p.enabled)return null;
    const input=ctx.createGain(),filter=ctx.createBiquadFilter(),pan=ctx.createStereoPanner(),shape=ctx.createWaveShaper(),dry=ctx.createGain(),wet=ctx.createGain(),out=ctx.createGain(),delay=ctx.createDelay(1),echo=ctx.createGain();
    filter.type='lowpass';filter.frequency.value=Math.min(p.cutoff,ctx.sampleRate*.49);filter.Q.value=.001;pan.pan.value=p.pan;
    const curve=new Float32Array(513);for(let i=0;i<curve.length;i++)curve[i]=Math.tanh(3*(2*i/(curve.length-1)))/Math.tanh(3);shape.curve=curve;dry.gain.value=1-p.drive*.7;wet.gain.value=p.drive*.7;delay.delayTime.value=p.echoTime;echo.gain.value=p.echo;
    input.connect(filter);filter.connect(dry);filter.connect(shape);shape.connect(wet);dry.connect(pan);wet.connect(pan);pan.connect(out);pan.connect(delay);delay.connect(echo);echo.connect(out);connect(out,destination);

 const nodes=[input,filter,pan,shape,dry,wet,out,delay,echo];let done=false;return {input,echoTime:p.echoTime,dispose:()=>{if(done)return;done=true;for(const n of nodes)n.disconnect();}};
}
