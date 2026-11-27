import {test} from 'node:test';
import assert from 'node:assert/strict';
import {measureTHD} from '../src/harmonic-distortion.ts';
const rate=48000, f=1000;
test('known 3% and 4% harmonics yield 5% THD',()=>{
 const x=Float32Array.from({length:4800},(_,i)=>{const p=2*Math.PI*f*i/rate;return .5*Math.sin(p)+.015*Math.sin(2*p)+.02*Math.cos(3*p)+.1;});
 const m=measureTHD(x,rate,f);
 assert.ok(m);assert.ok(Math.abs(m.percent-5)<.001);
});
test('pure tone and invalid captures',()=>{
 const x=Float32Array.from({length:4800},(_,i)=>.5*Math.sin(2*Math.PI*f*i/rate));
 assert.ok(measureTHD(x,rate,f)!.percent<.001);
 assert.equal(measureTHD(new Float32Array(4800),rate,f),null);
 assert.equal(measureTHD(x,rate,20000),null);
 assert.equal(measureTHD(x.subarray(0,100),rate,f),null);
});
