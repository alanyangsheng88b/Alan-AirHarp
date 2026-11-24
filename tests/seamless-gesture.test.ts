import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {SeamlessGestures,type GestureInput} from '../src/harp/seamless-gesture.ts';
import {ContinuousStringCollider,HarpModel} from '../src/harp/geometry.ts';
const h=(id:'left'|'right',x:number,y:number,pinched=false):GestureInput=>({id,point:{x,y},raw:{x,y},pinched});
test('100 open sweeps never create; 16 strings struck in order',()=>{
 const g=new SeamlessGestures(),c=new ContinuousStringCollider(.09,75,250,.007),m=new HarpModel();
 for(let i=0;i<16;i++)m.add({x:.1,y:.1+i*.05},{x:.9,y:.1+i*.05},48+i);
 let t=0;
 for(let i=0;i<100;i++){const a=h('right',.5,0),b=h('right',.5,1);
  assert.equal(g.update([a],t).commits.length,0);c.sample('right',a.raw,t,m.strings);
  assert.equal(g.update([b],t+35).commits.length,0);assert.equal(c.sample('right',b.raw,t+35,m.strings).length,16);c.lost('right');t+=300;}
});
test('30 stable pinch gestures commit once each',()=>{
 const g=new SeamlessGestures();
 for(let i=0;i<30;i++){const t=i*800;g.update([h('left',.1,.5)],t);
  g.update([h('left',.1,.5,true)],t+20);g.update([h('left',.2,.5,true)],t+160);g.update([h('left',.8,.5,true)],t+200);
  assert.equal(g.update([h('left',.8,.5)],t+230).commits.length,0);
  assert.equal(g.update([h('left',.8,.5)],t+310).commits.length,1);
  assert.equal(g.update([h('left',.8,.5)],t+380).commits.length,0);}
});
test('left drawing does not block right sweep; both can draw independently',()=>{
 const g=new SeamlessGestures(),c=new ContinuousStringCollider(),m=new HarpModel();m.add({x:.1,y:.5},{x:.9,y:.5},60);
 g.update([h('left',.1,.2),h('right',.5,.2)],0);
 g.update([h('left',.1,.2,true),h('right',.5,.2)],20);
 const a=g.update([h('left',.7,.2,true),h('right',.5,.2)],160);assert.deepEqual(a.blocked,['left']);
 c.sample('right',{x:.5,y:.2},160,m.strings);
 const b=g.update([h('left',.8,.2,true),h('right',.5,.8)],195);assert.deepEqual(b.blocked,['left']);assert.equal(c.sample('right',{x:.5,y:.8},195,m.strings).length,1);
 g.update([h('left',.8,.2,true),h('right',.1,.7,true)],220);
 assert.equal(g.update([h('left',.8,.2,true),h('right',.8,.7,true)],360).drafts.length,2);
});
test('tracking loss, reacquisition closed and short pinches cannot commit',()=>{
 const g=new SeamlessGestures();g.update([h('left',.1,.5)],0);g.update([h('left',.1,.5,true)],20);g.update([h('left',.8,.5,true)],160);
 assert.equal(g.update([],180).cancelled,true);
 assert.equal(g.update([h('left',.8,.5,true)],200).drafts.length,0);
 assert.equal(g.update([h('left',.8,.5)],300).commits.length,0);
 g.update([h('left',.1,.5,true)],330);assert.equal(g.update([h('left',.8,.5)],380).commits.length,0);
});

test('simultaneous two-hand pinch creates one shared string and loss cancels',()=>{
 const g=new SeamlessGestures(),p=(a:number,b:number,on=true)=>[h('left',a,.4,on),h('right',b,.4,on)];
 g.update(p(.45,.55,false),0);g.update(p(.45,.55),20);
 assert.equal(g.update(p(.3,.7),160).drafts.length,1);
 assert.equal(g.update(p(.1,.9),200).drafts.length,1);
 assert.equal(g.update(p(.1,.9,false),230).commits.length,0);
 assert.equal(g.update(p(.1,.9,false),310).commits.length,1);
 g.update(p(.45,.55),340);g.update(p(.1,.9),480);
 assert.equal(g.update([h('right',.9,.4,false)],500).cancelled,true);
 assert.equal(g.update(p(.1,.9,false),580).commits.length,0);
});
