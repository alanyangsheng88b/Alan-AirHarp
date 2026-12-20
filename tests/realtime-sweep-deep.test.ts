import {ContinuousStringCollider,HarpModel} from '../src/harp/geometry.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sweepOffsetsMs,stealablePhysicalVoice,PHYSICAL_VOICES,harpInferenceInterval} from '../src/realtime-sweep.ts';
test('24 observed crossings have order, no first-note hold, bounded tail',()=>{
 const ms=Array.from({length:24},(_,i)=>100+i*1.3); const offsets=sweepOffsetsMs(ms);
 assert.equal(offsets[0],0);assert.ok(Math.abs(offsets.at(-1)!-10)<1e-8);
 assert.ok(offsets.every((v,i)=>i===0||v>offsets[i-1]));
 assert.deepEqual(sweepOffsetsMs([200,203,206]),[0,3,6]);
 assert.deepEqual(sweepOffsetsMs([200,200]),[0,0]);
 assert.deepEqual(sweepOffsetsMs([200,190]),[0,0]);
});
test('24 reservations protect a 25th burst from silently replacing an onset',()=>{
 const voices=Array.from({length:PHYSICAL_VOICES},(_,i)=>({start:1.02+i/1000,stop:3+i/1000}));
 assert.equal(stealablePhysicalVoice(voices,1.01,v=>v.start,v=>v.stop),undefined);
 assert.equal(stealablePhysicalVoice(voices,1.031,v=>v.start,v=>v.stop),undefined);
 assert.equal(stealablePhysicalVoice(voices,1.042,v=>v.start,v=>v.stop),voices[0]);
});

test('optimized inference floor is opt-in and remains budgeted after costly inference',()=>{
 assert.equal(harpInferenceInterval(false,7,false),28);
 assert.equal(harpInferenceInterval(true,7,false),38);
 assert.equal(harpInferenceInterval(true,8,true),23);
 assert.equal(harpInferenceInterval(false,8,true),16);
 assert.equal(harpInferenceInterval(true,70,true),119);
});

test('fast mode accepts observed 39ms returns but not near-string jitter or another hand',()=>{
 const m=new HarpModel();m.add({x:.12,y:.5},{x:.88,y:.5},60);
 const c=new ContinuousStringCollider(.09,75,250,.007,()=>{});c.setRapidReturn(true);
 const at=(hand:string,y:number,t:number)=>c.sample(hand,{x:.5,y},t,m.strings);
 at('left',.37,100);at('right',.63,100);
 assert.equal(at('left',.63,139).length,1);
 assert.equal(at('right',.37,178).length,0);
 assert.equal(at('left',.37,178).length,1);
 assert.equal(at('left',.505,217).length,0);
 c.lost('left');assert.equal(at('left',.39,256).length,0);
});
test('6-string ascending model at three observable speed regimes remains complete',()=>{
 const m=new HarpModel();for(let i=0;i<6;i++){const y=.25+i*.10;m.add({x:.12,y},{x:.88,y},60+i);}
 for(const step of [.045,.11,.56]){
  const c=new ContinuousStringCollider(.09,75,250,.007,()=>{});
  const strikes=[];
  let i=0;for(; .20+step*i<.89;i++)strikes.push(...c.sample('right',{x:.5,y:.20+step*i},100+40*i,m.strings));
  strikes.push(...c.sample('right',{x:.5,y:.90},100+40*i,m.strings));
  assert.deepEqual(strikes.map(x=>x.id),m.strings.map(s=>s.id));
 }
});
