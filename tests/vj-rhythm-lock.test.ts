import test from 'node:test';
import assert from 'node:assert/strict';
import {RhythmLock} from '../src/vj/rhythm-lock.ts';
const input={dt:1/60,now:0,internal:true,position:0,bpm:160,confidence:1,onset:false,audible:true,strict:true,drive:1};
test('internal phase uses transport position and not animation time',()=>{const r=new RhythmLock();let x=r.update(input);assert.equal(x.beatPhase,0);x=r.update({...input,now:19,position:.375});assert.equal(x.beatPhase,.5);assert.equal(x.barPhase,.375);});
test('strict silence freezes motion and never emits beats',()=>{const r=new RhythmLock();const x=r.update(input);for(let j=1;j<100;j++){const s=r.update({...input,now:j,position:j/4,audible:false});assert.equal(s.motionDt,0);assert.equal(s.time,x.time);assert.equal(s.beat,0);}});
test('uncertain external signal cannot generate synthetic grid hits',()=>{const r=new RhythmLock();for(let j=0;j<100;j++){const s=r.update({...input,internal:false,confidence:.3,now:j/10,onset:j%4===0});assert.equal(s.locked,false);assert.equal(s.beat,0);}});
test('internal beat and bar boundaries are independent of frame rate',()=>{for(const bpm of [60,90,120,128,140,160,174]){const r=new RhythmLock();let hits=0;for(let j=0;j<6000;j++){const pos=j/60*bpm/240;hits+=r.update({...input,bpm,position:pos,now:j/60}).beat;}assert.equal(hits,Math.floor(5999/60*bpm/60));}});
