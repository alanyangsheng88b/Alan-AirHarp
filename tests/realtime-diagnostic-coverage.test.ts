import {test} from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {ContinuousStringCollider,HarpModel} from '../src/harp/geometry.ts';
import {HarpRealtimeDiagnostics} from '../src/harp/realtime-diagnostics.ts';
test('diagnostic reports bounded record coverage across 600 real geometry strikes',()=>{
 const d=new HarpRealtimeDiagnostics(),m=new HarpModel();
 for(let i=0;i<24;i++){const y=.10+i*.034;assert.ok(m.add({x:.12,y},{x:.88,y},60));}
 const c=new ContinuousStringCollider(.09,75,250,.007,()=>{}),ids=m.strings.map(s=>s.id);let count=0,firstId:number|undefined;
 c.sample('right',{x:.5,y:.02},100,m.strings);
 for(let i=0;i<25;i++){const t=220+i*120,p={x:.5,y:i%2?.02:.96},expected=i%2?[...ids].reverse():ids;
  assert.deepEqual(c.observedIntersections('right',p,t,m.strings),expected);
  const hits=c.sample('right',p,t,m.strings);assert.deepEqual(hits.map(h=>h.id),expected);
  for(const h of hits){const id=d.note(i,h.id,60,performance.now(),0);firstId??=id;d.output({id,stage:'submitted',scheduled:.1});d.output({id,stage:count++%4===0?'rejected':'excited',frame:4800,sampleRate:48000});}
 }
 assert.equal(count,600);assert.ok(firstId);d.output({id:firstId,stage:'excited',frame:4800,sampleRate:48000});
 const a=d.snapshot(60,null);assert.equal(a.noteCoverage?.sessionRequests,600);assert.equal(a.noteCoverage.retainedRecords,240);assert.equal(a.noteCoverage.evictedRecords,360);assert.equal(a.noteCoverage.capacity,240);assert.equal(a.noteCoverage.unmatchedAudioReports,1);assert.equal(a.noteCoverage.outcomeCountScope,'retained-note-records');assert.equal(a.counts.noteRequests,240);assert.equal(a.counts.physicalOnsets,180);assert.equal(a.counts.rejected,60);
 d.watch({} as HTMLVideoElement,null,30);const r=d.snapshot(60,null);assert.equal(r.noteCoverage.sessionRequests,0);assert.equal(r.noteCoverage.evictedRecords,0);assert.equal(r.noteCoverage.unmatchedAudioReports,0);const next=d.note(1,1,60,performance.now(),0);d.output({id:next,stage:'excited'});assert.equal(d.snapshot(60,null).noteCoverage.sessionRequests,1);d.stop();
});
