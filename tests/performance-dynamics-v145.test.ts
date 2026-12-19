import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {DEFAULT_PERFORMANCE_FLOOR, normalizePerformanceGain, performanceVelocity, performanceEngineVelocity} from '../src/performance-dynamics.ts';
test('weak triggered gestures stay distinct while gaining useful velocity',()=>{
 const inputs=[.17,.22,.35,.55,.85,1];
 const v=inputs.map(input=>performanceVelocity({input,stringVolume:.75}));
 assert.ok(v[0]>.24);assert.ok(v[0]<.32);assert.equal(v.at(-1),.75);
 assert.ok(v.every((x,i)=>!i||x>v[i-1]));
 for(const curve of ['soft','standard','strong'] as const) {
   const samples=inputs.map(input=>performanceVelocity({input,curve,floor:.20,stringVolume:.75}));
   assert.ok(samples.every((x,i)=>!i||x>samples[i-1]));
 }
 assert.ok(performanceVelocity({input:.25,curve:'soft'})>performanceVelocity({input:.25}));
 assert.ok(performanceVelocity({input:.25,curve:'strong'})<performanceVelocity({input:.25}));
});
test('invalid inputs and deliberate mute remain zero, including when floor enabled',()=>{
 for(const input of [0,-.1,Number.NaN,Number.POSITIVE_INFINITY])assert.equal(performanceVelocity({input,floor:.35}),0);
 assert.equal(performanceVelocity({input:.2,stringVolume:0}),0);
 assert.equal(performanceVelocity({input:.2,floor:0}),.2);
 assert.equal(performanceVelocity({input:.2,floor:Number.NaN}),DEFAULT_PERFORMANCE_FLOOR+(1-DEFAULT_PERFORMANCE_FLOOR)*.2);
 assert.equal(normalizePerformanceGain(Number.NaN,.75),.75);
 assert.equal(normalizePerformanceGain(12),1);
 assert.equal(normalizePerformanceGain(-12),0);
});
test('compensation is bounded, no-op elsewhere, and cannot unmute zero',()=>{
 assert.equal(performanceEngineVelocity(.43,false,'physical','electric'),.43);
 assert.equal(performanceEngineVelocity(.43,true,'superwave','electric'),.43);
 assert.equal(performanceEngineVelocity(0,true,'physical','electric'),0);
 assert.ok(performanceEngineVelocity(.43,true,'physical','electric')>.43);
 assert.ok(performanceEngineVelocity(.43,true,'physical','classical')<.43);
 assert.equal(performanceEngineVelocity(.95,true,'physical','electric'),1);
 assert.equal(performanceEngineVelocity(.43,true,'physical','unknown'),.43);
});

import {performanceGridTime} from '../src/performance-dynamics.ts';
test('opt-in gesture snap uses real next beat, budget and future guard',()=>{
 assert.deepEqual(performanceGridTime(1.17,t=>t,t=>t),{at:1.25,beat:1.25});
 assert.equal(performanceGridTime(1.1,t=>t,t=>t),null);
 assert.equal(performanceGridTime(1.249,t=>t,t=>t),null);
 assert.equal(performanceGridTime(1,t=>t,()=>.8),null);
});
test('emergency output ceiling is transparent to normal samples and monotone near full scale', async()=>{
 const {outputSafetyCurve,shapeOutputSafetySample}=await import('../src/performance-dynamics.ts');
 for(const v of [-.85,-.5,0,.3,.85])assert.equal(shapeOutputSafetySample(v),v);
 assert.equal(shapeOutputSafetySample(1.29),.98);
 assert.equal(shapeOutputSafetySample(-4),-.98);
 const c=outputSafetyCurve();
 assert.equal(c[2048],0);assert.ok(c[4096]<=.980001&&c[4096]>.97);
 assert.ok(c.every((x,i)=>i===0||x>=c[i-1]));
});
