import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { ContinuousStringCollider, HarpModel, sweptIntersection } from '../src/harp/geometry.ts';
const harp = () => { const m = new HarpModel(); m.add({x:.1,y:.5},{x:.9,y:.5},60,0); return m; };
test('fast crossing produces exactly one struck string', () => {
  const c = new ContinuousStringCollider(); const m = harp();
  assert.equal(c.sample('index',{x:.5,y:.3},100,m.strings).length,0);
  const hits=c.sample('index',{x:.5,y:.7},120,m.strings);
  assert.equal(hits.length,1); assert.equal(hits[0].id,m.strings[0].id);
});
test('slow approach without crossing never triggers', () => {
  const c = new ContinuousStringCollider(); const m = harp();
  c.sample('i',{x:.5,y:.1},0,m.strings);
  assert.equal(c.sample('i',{x:.5,y:.45},100,m.strings).length,0);
});
test('stationary fingertip and jitter have no false positive',()=>{
  const c=new ContinuousStringCollider(), m=harp();c.sample('i',{x:.5,y:.497},100,m.strings);
  assert.equal(c.sample('i',{x:.5,y:.502},133,m.strings).length,0);
});
test('debounce repeated crossing',()=>{
  const c=new ContinuousStringCollider(), m=harp();c.sample('i',{x:.5,y:.4},100,m.strings);
  assert.equal(c.sample('i',{x:.5,y:.6},116,m.strings).length,1);
  c.sample('i',{x:.5,y:.4},132,m.strings);
  assert.equal(c.sample('i',{x:.5,y:.6},148,m.strings).length,0);
});
test('continuous arpeggio strikes successive independent strings',()=>{
  const m=new HarpModel();m.add({x:.1,y:.3},{x:.9,y:.3},60);m.add({x:.1,y:.6},{x:.9,y:.6},64);
  const c=new ContinuousStringCollider();c.sample('r',{x:.5,y:.2},100,m.strings);
  assert.equal(c.sample('r',{x:.5,y:.8},130,m.strings).length,2);
});
test('tracking gap discards previous movement',()=>{
  const c=new ContinuousStringCollider(),m=harp();c.sample('i',{x:.5,y:.3},100,m.strings);
  c.lost('i');assert.equal(c.sample('i',{x:.5,y:.7},120,m.strings).length,0);
});
test('left and right independent without spurious repeated note',()=>{
  const c=new ContinuousStringCollider(),m=harp();c.sample('left',{x:.35,y:.4},100,m.strings);
  c.sample('right',{x:.6,y:.4},100,m.strings);
  assert.equal(c.sample('left',{x:.35,y:.6},120,m.strings).length,1);
  assert.equal(c.sample('right',{x:.6,y:.6},120,m.strings).length,0);
});
test('parallel sweep does not collide',()=>{
  assert.equal(sweptIntersection({x:.1,y:.51},{x:.9,y:.51},{x:.1,y:.5},{x:.9,y:.5}),null);
});
test('eight strings supported',()=>{const m=new HarpModel();m.defaultStrings(48,[0,2,4,5,7,9,11]);assert.equal(m.strings.length,8);});

test('sixteen-string sweep returns ordered intersections both ways',()=>{const m=new HarpModel();for(let i=0;i<16;i++){const y=.1+i*.05;m.add({x:.1,y},{x:.9,y},60+i);}const c=new ContinuousStringCollider();c.sample('a',{x:.5,y:0},100,m.strings);assert.deepEqual(c.sample('a',{x:.5,y:1},130,m.strings).map(x=>x.id),m.strings.map(x=>x.id));c.reset();c.sample('a',{x:.5,y:1},300,m.strings);assert.deepEqual(c.sample('a',{x:.5,y:0},330,m.strings).map(x=>x.id),m.strings.map(x=>x.id).reverse());});
