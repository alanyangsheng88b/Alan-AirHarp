// Independent, silent experiment: actual DSP samples, not calibrated voltage.
// Channel 0 is PWM, channel 1 is the causal first-order digital low pass.
class DigitalRC extends AudioWorkletProcessor {
 constructor(options){super();const p=options.processorOptions||{};this.frequency=Math.max(1,Math.min(sampleRate/8,Number(p.frequency)||100));this.duty=Math.max(.01,Math.min(.99,Number(p.duty)||.25));this.tau=Math.max(1e-9,Number(p.tau)||.001);this.alpha=-Math.expm1(-1/(sampleRate*this.tau));this.index=0;this.value=0;}
 process(_inputs,outputs){const x=outputs[0]?.[0],y=outputs[0]?.[1];if(!x||!y)return true;for(let i=0;i<x.length;i++){const phase=(this.index++*this.frequency/sampleRate)%1;const v=phase<this.duty?1:0;x[i]=v;this.value+=this.alpha*(v-this.value);y[i]=this.value;}return true;}
}
registerProcessor('alan-digital-rc',DigitalRC);
