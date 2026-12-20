import test from 'node:test';
import assert from 'node:assert/strict';
import {RhythmPhysics} from '../src/vj/rhythm-physics.ts';
test('impulse rings and decays with signed rebound',()=>{const p=new RhythmPhysics();let min=0,max=0;for(let i=0;i<240;i++){const x=p.update(1/120,i===0?[1]:[]).impact;min=Math.min(min,x);max=Math.max(max,x);}assert.ok(max>.1&&min<-.01);assert.ok(Math.abs(p.update(.1,[]).impact)<.001);});
test('analytic oscillator agrees across frame rates',()=>{const run=(hz:number)=>{const p=new RhythmPhysics();let x=0;for(let i=0;i<hz;i++)x=p.update(1/hz,i===0?[1]:[]).impact;return x;};assert.ok(Math.abs(run(30)-run(120))<1e-8);});
test('strict silence freezes physical state',()=>{const p=new RhythmPhysics();const a=p.update(.03,[1]);assert.deepEqual(p.update(.1,[1],true),a);p.reset();assert.equal(p.update(.1,[]).impact,0);});

test('timed impulses preserve same-channel hits and are frame-rate independent',()=>{
 const events=[{at:.071,channel:0,strength:.7},{at:.078,channel:0,strength:.6},{at:.083,channel:2,strength:.8},{at:.147,channel:1,strength:.4},{at:.189,channel:4,strength:.5}];
 const run=(hz:number)=>{const p=new RhythmPhysics();let frame=p.update(0,[]);for(let i=1;i<=hz;i++){const end=i/hz,start=(i-1)/hz;frame=p.updateTimed(1/hz,events.filter(e=>e.at>start&&e.at<=end).map(e=>({...e,age:end-e.at})));if(i===Math.round(hz*.2))return frame;}return frame;};
 const a=run(30),b=run(60),c=run(120);for(const k of Object.keys(a) as (keyof typeof a)[]){assert.ok(Math.abs(a[k]-b[k])<1e-8);assert.ok(Math.abs(a[k]-c[k])<1e-8);}
 const p=new RhythmPhysics(),q=new RhythmPhysics();const x=p.updateTimed(.03,[{channel:0,strength:.5,age:.025},{channel:0,strength:.5,age:.01}]);const y=q.updateTimed(.03,[{channel:0,strength:.5,age:.025}]);assert.ok(x.impact>y.impact);
});
test('timed event at frame end changes velocity before displacement',()=>{
 const p=new RhythmPhysics();assert.equal(p.updateTimed(.03,[{channel:0,strength:1,age:0}]).impact,0);assert.ok(p.updateTimed(.01,[]).impact>0);
});
test('invalid timed inputs are ignored and strict freeze discards new hits',()=>{
 const p=new RhythmPhysics();const zero=p.updateTimed(.03,[{channel:99,strength:1,age:.01},{channel:0,strength:NaN,age:.01},{channel:0,strength:1,age:NaN}]);assert.equal(zero.impact,0);
 assert.deepEqual(p.updateTimed(.1,[{channel:0,strength:1,age:.05}],true),zero);
});
