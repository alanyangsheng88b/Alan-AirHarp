import test from 'node:test';
import assert from 'node:assert/strict';
import { fillPianoFallback, pianoSource, voiceToRetire } from '../src/piano-samples.ts';

const reference=(rate:number,midi:number,i:number,length:number)=>{
 const frequency=440*2**((midi-69)/12),t=i/rate;
 let value=0;
 for(let h=1;h<=8;h++){
  const hz=frequency*h*Math.sqrt(1+.00015*h*h);
  if(hz<rate*.47)value+=Math.pow(h,-1.45)*Math.sin(2*Math.PI*hz*t)*Math.exp(-(.65+(h-1)*.55+(midi-21)*.012)*t);
 }
 return value*.42*Math.min(1,t/.006)*Math.min(1,(length/rate-t)/.12);
};
test('fast synthesis matches the previous analytic wave, envelope and high-note anti-alias cutoff',()=>{
 for(const [midi,rate] of [[21,44100],[60,48000],[108,44100],[36,96000]]){
  const data=new Float32Array(Math.ceil(rate*3.2));
  data.fill(7);
  fillPianoFallback(data,rate,midi);
  for(let i=0;i<data.length;i+=17){
   const error=Math.abs(data[i]-reference(rate,midi,i,data.length));
   assert.ok(error<.000001,'waveform error '+error);
  }
 }
});
function context(){
 const sampleRate=8000;
 let count=0;
 return {sampleRate,get count(){return count;},createBuffer(channels:number,length:number,rate:number){
  count++;assert.equal(rate,sampleRate);assert.equal(channels,1);
  const pcm=new Float32Array(length);
  return {getChannelData:()=>pcm,numberOfChannels:1,duration:length/rate} as unknown as AudioBuffer;
 }};
}
test('one fallback PCM buffer per pitch, bounded by context with live LRU and offline reuse',()=>{
 const live=context(),other=context();
 const quiet=pianoSource(live,60,.25),loud=pianoSource(live,60,.75);
 assert.equal(quiet.buffer,loud.buffer);
 assert.equal(quiet.gain*3,loud.gain);
 assert.notEqual(quiet.buffer,pianoSource(other,60,.25).buffer);
 for(let i=21;i<52;i++)pianoSource(live,i,.5);
 pianoSource(live,60,.5); // recently used, so pitch 21 should be evicted
 pianoSource(live,52,.5);
 assert.equal(quiet.buffer,pianoSource(live,60,.25).buffer);
 pianoSource(live,21,.25);
 assert.equal(live.count,34);
 const offline=context();
 for(let j=0;j<2;j++)for(let i=21;i<=108;i++)pianoSource(offline,i,.5,true);
 assert.equal(offline.count,88);
});
test('polyphony protection prefers fading voices before cutting held bass or scheduled attacks',()=>{
 const bass={start:0,releaseAt:Infinity},short={start:.3,releaseAt:.48},tail={start:.1,releaseAt:.2},queued={start:1,releaseAt:1.125};
 assert.equal(voiceToRetire([bass,short,queued,tail],.5),tail);
 assert.equal(voiceToRetire([bass,short,queued],.4),short);
 assert.equal(voiceToRetire([bass,queued],.4),bass);
 assert.equal(voiceToRetire([queued],.4),queued);
});
