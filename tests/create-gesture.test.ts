import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { HarpModel } from '../src/harp/geometry.ts';
import { PinchStringCreator, type GestureInput } from '../src/harp/create-gesture.ts';

const hand=(id:'left'|'right',x:number,y:number,pinched:boolean):GestureInput=>({id,point:{x,y},pinched});
test('single pinch release fixes endpoints instead of deleting preview',()=>{
  const c=new PinchStringCreator();
  c.update([hand('left',.1,.2,true)],100);
  const move=c.update([hand('left',.85,.6,true)],130);
  assert.ok(move.draft);
  const end=c.update([hand('left',.85,.6,false)],150);
  assert.equal(end.commits.length,1);
  const m=new HarpModel();assert.ok(m.add(end.commits[0].a,end.commits[0].b,60));
  assert.equal(m.strings.length,1);
  assert.equal(c.update([],200).commits.length,0);
});
test('single-hand landmark dropout preserves preview then cancels without false commit',()=>{
  const c=new PinchStringCreator();
  c.update([hand('right',.1,.2,true)],100);
  c.update([hand('right',.8,.6,true)],120);
  assert.ok(c.update([],150).draft);
  assert.ok(c.update([],250).draft);
  assert.equal(c.update([],332).commits.length,0);
  const lost=c.update([],1100);assert.equal(lost.commits.length,0);
  assert.equal(lost.cancelled,'tracking-lost');
});
test('short accidental pinch can be filtered by the physical HarpModel',()=>{
  const c=new PinchStringCreator();c.update([hand('left',.3,.3,true)],100);
  const result=c.update([hand('left',.3,.3,false)],140);
  const model=new HarpModel();
  assert.equal(model.add(result.commits[0].a,result.commits[0].b,60),null);
});
test('two hands pinching create one string on opening either hand',()=>{
  const c=new PinchStringCreator();
  c.update([hand('left',.18,.25,true),hand('right',.82,.65,true)],100);
  const end=c.update([hand('left',.18,.25,false),hand('right',.82,.65,true)],130);
  assert.equal(end.commits.length,1);
  assert.equal(end.commits[0].a.x,.18);
  assert.equal(end.commits[0].b.x,.82);
  assert.equal(c.update([],400).commits.length,0);
});
test('two hands disappearing together do not silently generate a new string',()=>{
  const c=new PinchStringCreator();
  c.update([hand('left',.2,.3,true),hand('right',.8,.7,true)],100);
  assert.ok(c.update([],125).draft);
  assert.equal(c.update([],310).commits.length,0);
  assert.equal(c.update([],1100).cancelled,'tracking-lost');
});
test('temporary tracking loss followed by recovery does not prematurely commit',()=>{
  const c=new PinchStringCreator();
  c.update([hand('left',.2,.2,true)],100);
  c.update([hand('left',.7,.2,true)],110);
  c.update([],125);
  assert.ok(c.update([hand('left',.8,.2,true)],200).draft);
  assert.equal(c.update([],210).commits.length,0);
  assert.equal(c.update([hand('left',.8,.2,false)],230).commits.length,1);
});
test('reset cancels unfinished drafts when switching modes',()=>{
  const c=new PinchStringCreator();
  c.update([hand('left',.2,.2,true)],100);
  c.reset();assert.equal(c.update([],400).commits.length,0);
});
