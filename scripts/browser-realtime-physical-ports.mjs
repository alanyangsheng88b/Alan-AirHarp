import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { useProductionFixture } from './qa-production-fixture.mjs';
const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const c=await b.newContext();const origin='http://127.0.0.1:4173';const url=origin+'/qa-physical-ports';await useProductionFixture(c,url);
 const p=await c.newPage();await p.route(url,r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><button>Run native physical ports test</button>'}));
 await p.goto(url);await p.evaluate((code)=>{
  window.done=new Promise((resolve,reject)=>document.querySelector('button').onclick=async()=>{
   try{
    const ctx=new AudioContext({sampleRate:48000});await ctx.resume();
    const processorUrl=URL.createObjectURL(new Blob([code],{type:'application/javascript'})); await ctx.audioWorklet.addModule(processorUrl); URL.revokeObjectURL(processorUrl);
    const captureUrl=URL.createObjectURL(new Blob([`class Capture extends AudioWorkletProcessor {
      constructor({processorOptions:o}){super();this.start=o.start;this.samples=Array.from({length:4},()=>new Float32Array(20000));this.done=false}
      process(inputs){if(this.done)return false;const src=inputs[0];if(currentFrame+128<this.start)return true;for(let k=0;k<128;k++){const i=currentFrame+k-this.start;if(i<0||i>=20000)continue;for(let c=0;c<4;c++)this.samples[c][i]=src[c]?.[k]??0;}if(currentFrame+128>=this.start+20000){this.done=true;this.port.postMessage(this.samples);}return true}
    }registerProcessor('capture-order-probe',Capture);`],{type:'application/javascript'}));
    await ctx.audioWorklet.addModule(captureUrl);URL.revokeObjectURL(captureUrl);
    const start=Math.round((ctx.currentTime+.09)*ctx.sampleRate),t=start/ctx.sampleRate;
    const cap=new AudioWorkletNode(ctx,'capture-order-probe',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:4,channelCountMode:'explicit',processorOptions:{start}});
    const sink=ctx.createGain(); sink.gain.value=0;cap.connect(sink).connect(ctx.destination);
    const merge=ctx.createChannelMerger(4);merge.connect(cap);
    const nodes=Array.from({length:4},(_,i)=>{const n=new AudioWorkletNode(ctx,'physical-string-processor',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[1]});n.connect(merge,0,i);return n});
    const captured=new Promise(r=>cap.port.onmessage=({data})=>r(data));
    const send=(key,pitch,seconds)=>nodes[key].port.postMessage({type:'pluck',frequency:pitch,nominalFrequency:pitch,at:t+seconds,position:.33,instrument:'classical',velocity:.8,damping:.45,sustain:1});
    send(0,220,.05);send(0,330,.14);send(1,220,.14);send(1,330,.05);send(2,220,.05);nodes[2].port.postMessage({type:'damp'});send(3,220,.05);
    const channels=await captured;const rate=ctx.sampleRate;
    const rows=channels.map((a,i)=>{const f=a.findIndex(x=>Math.abs(x)>.005),rms=(beg,end)=>Math.sqrt(a.slice(Math.round(rate*beg),Math.round(rate*end)).reduce((s,x)=>s+x*x,0)/Math.round(rate*(end-beg)));
      return {case:['early then late, same voice','late then early, same voice','damping pending','undamped control'][i],firstSample:f,firstMs:f<0?null:f/rate*1000,rmsEarly:rms(.06,.11),rmsLate:rms(.15,.21)}});
    resolve({scope:'native Chromium AudioWorklet physical DSP + frame-indexed PCM, zero gain at speakers',rate,rows});await ctx.close();
   }catch(e){reject(e.message)}
  });
 }, readFileSync(process.env.AIRHARP_TEST_DIST+'/worklets/physical-string-processor.js','utf8'));
 await p.getByRole('button').click();const result=await p.evaluate(()=>Promise.race([window.done,new Promise((_,r)=>setTimeout(()=>r('worklet timeout'),12000))]));console.log(JSON.stringify(result));
 if(process.env.AIRHARP_EXPECT_PHYSICAL_GUARDS==='1'){
  const [early,late,damped,control]=result.rows;
  assert.ok(early.firstMs>=49&&early.firstMs<52&&early.rmsEarly>.005);
  assert.ok(late.firstMs>=139&&late.firstMs<142&&late.rmsEarly===0);
  assert.equal(damped.firstSample,-1);assert.ok(control.firstSample>=2399&&control.firstSample<2496);
 }
}finally{await b.close()}
