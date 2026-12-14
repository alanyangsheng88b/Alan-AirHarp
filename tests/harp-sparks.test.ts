import test from 'node:test';
import assert from 'node:assert/strict';
import {Color} from 'three';
import {HarpSparks} from '../src/harp/spark-pool.ts';

test('every visible burst survives the old 512-slot wrap and quality changes',()=>{
  const pool=new HarpSparks();
  const geometry=pool.geometry;
  for(const [quality,max] of [['power',180],['balanced',330],['high',512]] as const){
    pool.setQuality(quality);
    for(let burst=0;burst<48;burst++){
      pool.emit({x:.3,y:.2},1,.5,23,false);
      pool.update(1/60,0);
      assert.equal(pool.alive,23);
      assert.equal(geometry.drawRange.count,23);
      for(let i=0;i<8;i++)pool.update(.1,0);
      assert.equal(pool.alive,0);
      assert.equal(geometry.drawRange.count,0);
    }
    for(let i=0;i<40;i++)pool.emit({x:.7,y:.4},.5,.25,23,false);
    pool.update(.01,0);
    assert.equal(pool.alive,max);
    assert.equal(geometry.drawRange.count,max);
    pool.update(1,0);
  }
  pool.emit({x:.2,y:.8},1,.5,490,false);
  pool.update(.01,0);
  pool.setQuality('power');
  assert.equal(pool.alive,180);
  assert.equal(geometry.drawRange.count,180);
  pool.emit({x:.6,y:.12},1,.7,3,true);
  pool.setQuality('high');
  assert.equal(pool.alive,180,'no stale points revived by a quality increase');
  geometry.dispose();
});

test('compaction moves the tail color, size, velocity and age once without stale attributes',t=>{
  const pool=new HarpSparks(),geometry=pool.geometry;
  // All lifetimes become .54s. Age the first group before appending a tail.
  t.mock.method(Math,'random',()=>.5);
  pool.emit({x:.1,y:.1},1,.2,12,false);
  pool.update(.41,0);
  pool.emit({x:.8,y:.6},0,.45,1,true);
  const last=pool.alive-1,size=geometry.getAttribute('aSize').getX(last);
  pool.update(.14,0);
  assert.equal(pool.alive,1);
  const p=geometry.getAttribute('position'),c=geometry.getAttribute('aColor'),tint=new Color().setHSL(.45,.9,.73);
  assert.deepEqual([p.getX(0),p.getY(0)],[Math.fround(.8),Math.fround(.6)]);
  assert.equal(geometry.getAttribute('aSize').getX(0),size);
  assert.deepEqual([c.getX(0),c.getY(0),c.getZ(0)],tint.toArray().map(Math.fround));
  assert.ok(Math.abs(geometry.getAttribute('aAlpha').getX(0)-(1-.14/.54)**2)<1e-6);
  geometry.dispose();
});

test('idle pool never marks GPU buffers dirty; only live attributes and ranges are uploaded',()=>{
  const pool=new HarpSparks(),geometry=pool.geometry;
  const attributes=['position','aAlpha','aSize','aColor'].map(key=>geometry.getAttribute(key));
  const versions=()=>attributes.map(a=>a.version);
  for(let i=0;i<120;i++)pool.update(.016,1);
  assert.deepEqual(versions(),[0,0,0,0]);
  pool.emit({x:.5,y:.2},1,.55,10,true);
  pool.update(.016,0);
  assert.deepEqual(versions(),[1,1,1,1]);
  assert.deepEqual(attributes.map(a=>a.updateRanges),[30,10,10,30].map(count=>[{start:0,count}]));
  pool.update(.016,1);
  assert.deepEqual(versions(),[2,2,1,1]);
  pool.update(1,0);
  pool.update(.016,1);
  assert.equal(geometry.drawRange.count,0);
  assert.deepEqual(versions(),[2,2,1,1]);
  geometry.dispose();
});
