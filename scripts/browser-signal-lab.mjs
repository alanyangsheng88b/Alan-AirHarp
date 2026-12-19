import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {measureScope,scopePhase} from '../src/scope-pro-model.ts';
import {SignalRing,signalDelay} from '../src/signal-ring.ts';
const browser=await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required']});
try{
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:4173/?smoke=1');
 const capture=await page.evaluate(async()=>{
  const ctx=new AudioContext({sampleRate:48000});
  try{
   await ctx.audioWorklet.addModule('/worklets/signal-capture-processor.js');
   const node=new AudioWorkletNode(ctx,'alan-signal-capture',{numberOfInputs:5,numberOfOutputs:1,outputChannelCount:[1]});
   const silent=ctx.createGain();silent.gain.value=0;node.connect(silent).connect(ctx.destination);
   const blocks=[];let done;
   const captured=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('AudioWorklet capture timeout')),10000);done=()=>{clearTimeout(timer);resolve(blocks);};});
   const length=ctx.sampleRate,at=ctx.currentTime+.1;
   for(let c=0;c<5;c++){
    const buf=ctx.createBuffer(1,length,ctx.sampleRate),v=buf.getChannelData(0);
    for(let i=0;i<length;i++){const t=i/ctx.sampleRate,cycle=(t*100)%1;v[i]=c===0?Math.sin(2*Math.PI*100*t):c===1?(cycle<.25?1:0):c===2?(cycle<.05?1:0):c===3?(cycle>=.05&&cycle<.30?1:0):Math.sin(2*Math.PI*100*t+Math.PI/2);}
    const s=ctx.createBufferSource();s.buffer=buf;s.connect(node,0,c);s.start(at);
   }
   node.port.onmessage=e=>{const {start,channels}=e.data;if(start>=Math.ceil(at*ctx.sampleRate)+128){blocks.push({start,channels:channels.map(x=>Array.from(x))});if(blocks.length===5)done();}};
   await ctx.resume();await captured;return {rate:ctx.sampleRate,blocks};
  }finally{await ctx.close();}
 });
 const rc=await page.evaluate(async()=>{
  const rate=48000,ctx=new OfflineAudioContext(2,4800,rate);
  await ctx.audioWorklet.addModule('/worklets/digital-rc-processor.js');
  const node=new AudioWorkletNode(ctx,'alan-digital-rc',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{frequency:100,duty:.25,tau:.001}});
  node.connect(ctx.destination);const b=await ctx.startRendering();
  node.disconnect();node.port.close();
  return {rate:b.sampleRate,input:Array.from(b.getChannelData(0)),output:Array.from(b.getChannelData(1))};
 });
 assert.equal(rc.input.length,4800);assert.equal(rc.output.length,4800);
 const rcMetrics=measureScope(Float32Array.from(rc.input),rc.rate);
 assert.ok(Math.abs(rcMetrics.frequency-100)<.2);assert.ok(Math.abs(rcMetrics.duty-.25)<.005);
 const alpha=-Math.expm1(-1/(rc.rate*.001));let prior=0,maxError=0;
 for(let i=0;i<rc.output.length;i++){const expected=prior+alpha*(rc.input[i]-prior);maxError=Math.max(maxError,Math.abs(rc.output[i]-expected));prior=rc.output[i];}
 assert.ok(maxError<1e-6,'actual digital RC recurrence');assert.ok(Math.max(...rc.output)>.8&&Math.max(...rc.output)<1);
 console.log('Signal Lab 2.3 actual AudioWorklet offline RC',JSON.stringify({rate:rc.rate,frames:rc.input.length,frequency:rcMetrics.frequency,duty:rcMetrics.duty,peak:Math.max(...rc.output),maxRecurrenceError:maxError,source:'actual digital samples, not hardware voltage'}));
 const ring=new SignalRing(capture.rate);
 for(const b of capture.blocks)ring.append(b.start,b.channels.map(c=>Float32Array.from(c)));
 const f=ring.snapshot();assert.equal(f.gaps,0);assert.equal(f.channels.length,5);
 const m=f.channels.map(c=>measureScope(c,f.rate));
 const phase=scopePhase(f.channels[0],f.channels[4],f.rate,m[0],m[4]);
 const delay=signalDelay(f,0,f.channels[0].length,1,3,.5,.5);
 assert.ok(m[4].frequency!==null&&Math.abs(m[4].frequency-100)<.2,'100 Hz frequency');assert.ok(m[1].duty!==null&&Math.abs(m[1].duty-.25)<.005,'25% PWM duty');assert.ok(Math.abs(m[1].period*m[1].duty-.0025)<.00005,'2.5 ms PWM pulse');assert.ok(m[2].duty!==null&&Math.abs(m[2].duty-.05)<.005,'5% trigger duty');assert.ok(phase!==null&&Math.abs(phase-90)<2,'90 degree phase');assert.ok(delay!==null&&Math.abs(((delay+.005)%.01+.01)%.01-.005-.0005)<.00005,'Gate to ADSR 0.5 ms modulo period');
 console.log('Signal Lab real browser AudioWorklet evidence',JSON.stringify({rate:f.rate,frames:f.endFrame-f.startFrame,gaps:f.gaps,frequency:m[4].frequency,pulseMs:m[1].period*m[1].duty*1000,phase,delayMs:delay*1000,source:'synthetic digital signals, actual browser AudioWorklet samples, not hardware voltage'}));
}finally{await browser.close();}
