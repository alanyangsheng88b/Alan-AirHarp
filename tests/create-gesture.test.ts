import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {PinchStringCreator,type GestureInput} from '../src/harp/create-gesture.ts';
const h=(id:'left'|'right',x:number,pinched:boolean):GestureInput=>({id,point:{x,y:.5},pinched});
test('30 single transactions commit exactly once after stable release',()=>{
 const c=new PinchStringCreator();let total=0;
 for(let i=0;i<30;i++){const t=i*1000;c.update([h('left',.1,true)],t);
 c.update([h('left',.2,true)],t+140);c.update([h('left',.8,true)],t+200);
 assert.equal(c.update([h('left',.8,false)],t+230).commits.length,0);
 total+=c.update([h('left',.8,false)],t+320).commits.length;
 assert.equal(c.update([h('left',.8,false)],t+650).commits.length,0);}
 assert.equal(total,30);
});
test('30 two-hand tracking losses never commit, including release of remaining hand',()=>{
 for(let i=0;i<30;i++){const c=new PinchStringCreator();c.update([h('left',.3,true),h('right',.7,true)],0);
 c.update([h('left',.1,true),h('right',.9,true)],140);
 const lost=c.update([h('left',.1,false)],160);assert.equal(lost.cancelled,'tracking-lost');assert.equal(lost.commits.length,0);
 assert.equal(c.update([h('left',.1,false)],260).commits.length,0);}
});
test('pair confirms one commit only after release',()=>{
 const c=new PinchStringCreator();c.update([h('left',.3,true),h('right',.7,true)],0);
 c.update([h('left',.1,true),h('right',.9,true)],140);
 assert.equal(c.update([h('left',.1,false),h('right',.9,true)],160).commits.length,0);
 assert.equal(c.update([h('left',.1,false),h('right',.9,true)],250).commits.length,1);
 assert.equal(c.update([h('left',.1,false),h('right',.9,true)],350).commits.length,0);
});
test('50 short pinches do not commit',()=>{for(let i=0;i<50;i++){const c=new PinchStringCreator();c.update([h('left',.2,true)],0);assert.equal(c.update([h('left',.8,false)],60).commits.length,0);}});
test('reset cancels transaction',()=>{const c=new PinchStringCreator();c.update([h('left',.1,true)],0);c.update([h('left',.9,true)],140);c.reset();assert.equal(c.update([h('left',.9,false)],300).commits.length,0);});
