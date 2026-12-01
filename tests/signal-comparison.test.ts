import {test} from 'node:test';import assert from 'node:assert/strict';import {compareSignal} from '../src/signal-comparison.ts';import type {SignalFrame} from '../src/signal-ring.ts';
const p={frequency:100,duty:.25,resistance:1000,capacitance:1e-6,attack:.05,decay:.1,sustain:.6,release:.2,peak:1};
function frame():SignalFrame{const rate=48000,n=2400,gate=Float32Array.from({length:n},(_,i)=>i%480>=120&&i%480<240?1:0);return {rate,startFrame:0,endFrame:n,gaps:0,channels:[new Float32Array(n),gate,new Float32Array(n),new Float32Array(n),new Float32Array(n)]};}
test('PWM capture alignment and measurement retain real sampling coordinates',()=>{const x=compareSignal(frame(),0,2400,'pwm',p)!;assert.equal(x.startFrame,120);assert.equal(x.metrics.frequency,100);assert.equal(x.metrics.duty,.25);assert.ok(x.rmse!<.1);});
test('RC reference explicitly has no measured output error',()=>{const x=compareSignal(frame(),0,2400,'rc',p)!;assert.equal(x.rmse,null);assert.ok(Math.abs(x.cutoff-159.154943)<1e-6);assert.ok(x.reference.every(v=>v>=0&&v<=1));});
test('flat capture cannot fabricate a trigger',()=>{const f=frame();f.channels[1].fill(0);assert.equal(compareSignal(f,0,2400,'adsr',p),null);});
