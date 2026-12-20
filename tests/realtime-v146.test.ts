import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ContinuousStringCollider,HarpModel} from '../src/harp/geometry.ts';
const field=(ys:number[])=>{const m=new HarpModel();for(const y of ys)m.add({x:.12,y},{x:.88,y},60);return m;};
test('armed elastic contact must not lose a recorded high-speed crossing',()=>{
 const m=field([.3,.5,.6,.7]), c=new ContinuousStringCollider(.09,75,250,.007,()=>{});
 for(const [t,y] of [[0,.42],[35,.48]])assert.equal(c.sample('right',{x:.5,y},t,m.strings).length,0);
 assert.deepEqual(c.sample('right',{x:.5,y:.73},70,m.strings).map(h=>h.id),m.strings.slice(1).map(s=>s.id));
});
test('high-rate samples accumulate instead of repeatedly overwriting the sweep start',()=>{
 const m=field([.5]),c=new ContinuousStringCollider();
 const hits=[.32,.41,.51,.62].flatMap((y,i)=>c.sample('pointer',{x:.5,y},100+i*3,m.strings));
 assert.equal(hits.length,1);
});
test('short elastic release stays single and preserves its pluck profile',()=>{
 const m=field([.5]),c=new ContinuousStringCollider(.09,75,250,.007,()=>{});
 c.sample('r',{x:.5,y:.42},10,m.strings);
 c.sample('r',{x:.5,y:.48},45,m.strings);
 const hits=c.sample('r',{x:.5,y:.526},80,m.strings);
 assert.equal(hits.length,1); assert.ok(hits[0].release);
 assert.equal(c.sample('r',{x:.5,y:.48},115,m.strings).length,0);
});
test('24 strings in both directions, retreat, loss, and jitter are not predicted into notes',()=>{
 const m=field(Array.from({length:24},(_,i)=>.10+i*.034)), c=new ContinuousStringCollider(.09,75,250,.007,()=>{});
 const ids=m.strings.map(s=>s.id);
 c.sample('r',{x:.52,y:.02},100,m.strings); assert.deepEqual(c.sample('r',{x:.52,y:.96},135,m.strings).map(h=>h.id),ids);
 assert.deepEqual(c.sample('r',{x:.52,y:.02},235,m.strings).map(h=>h.id),ids.slice().reverse());
 c.lost('r');assert.equal(c.sample('r',{x:.52,y:.96},260,m.strings).length,0);
 const n=field([.5]);c.reset();c.sample('r',{x:.52,y:.42},300,n.strings);c.sample('r',{x:.52,y:.48},335,n.strings);
 assert.equal(c.sample('r',{x:.52,y:.25},370,n.strings).length,0);
 c.reset();c.sample('r',{x:.52,y:.498},400,n.strings);assert.equal(c.sample('r',{x:.52,y:.502},433,n.strings).length,0);
});
