import test from 'node:test';
import assert from 'node:assert/strict';
import {RhythmPhysics} from '../src/vj/rhythm-physics.ts';
test('impulse rings and decays with signed rebound',()=>{const p=new RhythmPhysics();let min=0,max=0;for(let i=0;i<240;i++){const x=p.update(1/120,i===0?[1]:[]).impact;min=Math.min(min,x);max=Math.max(max,x);}assert.ok(max>.1&&min<-.01);assert.ok(Math.abs(p.update(.1,[]).impact)<.001);});
test('analytic oscillator agrees across frame rates',()=>{const run=(hz:number)=>{const p=new RhythmPhysics();let x=0;for(let i=0;i<hz;i++)x=p.update(1/hz,i===0?[1]:[]).impact;return x;};assert.ok(Math.abs(run(30)-run(120))<1e-8);});
test('strict silence freezes physical state',()=>{const p=new RhythmPhysics();const a=p.update(.03,[1]);assert.deepEqual(p.update(.1,[1],true),a);p.reset();assert.equal(p.update(.1,[]).impact,0);});
