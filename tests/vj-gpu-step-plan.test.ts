import test from 'node:test';
import assert from 'node:assert/strict';
import {physicalSteps} from '../src/vj/gpu-step-plan.ts';
test('subframe GPU plan preserves same-channel transients in order',()=>{
 const steps=physicalSteps(.033,[{channel:0,strength:.5,age:.005,midi:69},{channel:0,strength:.7,age:.025,midi:48}]);
 assert.deepEqual(steps.filter(s=>s.hit).map(s=>s.hit?.midi),[48,69]);
 assert.ok(Math.abs(steps.reduce((a,s)=>a+s.dt,0)-.033)<1e-12);
 assert.ok(steps.every(s=>s.dt<=1/120+1e-12));
});
test('silence freezes, invalid hits ignored, end-of-frame hit retained',()=>{
 assert.deepEqual(physicalSteps(.03,[{channel:0,strength:1,age:0}],true),[]);
 const steps=physicalSteps(.03,[{channel:9,strength:1,age:0},{channel:1,strength:NaN,age:0},{channel:0,strength:1,age:0}]);
 assert.equal(steps.filter(s=>s.hit).length,1);assert.equal(steps.at(-1)?.hit?.channel,0);
});

test('lower integration frequency preserves every independent hit and total time',()=>{
 const hits=[{channel:0,strength:1,age:.071},{channel:0,strength:.5,age:.041},{channel:3,strength:.8,age:.001}];
 const fine=physicalSteps(.09,hits,false,120),coarse=physicalSteps(.09,hits,false,60);
 assert.ok(coarse.length<fine.length);
 assert.deepEqual(coarse.filter(s=>s.hit).map(s=>s.hit),fine.filter(s=>s.hit).map(s=>s.hit));
 assert.ok(Math.abs(coarse.reduce((a,s)=>a+s.dt,0)-.09)<1e-12);
 assert.ok(coarse.every(s=>s.dt<=1/60+1e-12));
});
