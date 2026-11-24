import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {HarpModel,ContinuousStringCollider} from '../src/harp/geometry.ts';
import {curvePoints,elasticGrab,elasticMove,elasticRelease,elasticStretch,stepElastic} from '../src/harp/elastic-string.ts';
function setup(pull:number){
 const model=new HarpModel(),s=model.add({x:.1,y:.5},{x:.9,y:.5},60,0)!;
 assert.equal(elasticGrab(s,'left',.5,{x:.5,y:.5},0),true);
 elasticMove(s,'left',{x:.5,y:.5+pull},200);
 for(let i=0;i<60;i++)stepElastic(s,1/60);
 return {model,s};
}
test('release energy and mapped audio velocity grow with pull distance',()=>{
 const a=setup(.08),b=setup(.25);
 assert.ok(elasticStretch(b.s)>elasticStretch(a.s));
 const small=elasticRelease(a.s,'left')!,large=elasticRelease(b.s,'left')!;
 assert.ok(large.energy>small.energy);assert.ok(large.velocity>small.velocity);
 assert.ok(large.pitchBend>small.pitchBend);assert.ok(large.durationMs>small.durationMs);
 assert.equal(elasticRelease(b.s,'left'),null);
});
test('rebound crosses rest position and decays, endpoints are immutable',()=>{
 const {s}=setup(.22);elasticRelease(s,'left');
 let negative=false;
 for(let i=0;i<240;i++){
  stepElastic(s,1/60);const p=curvePoints(s);
  assert.deepEqual(p[0],s.a);assert.deepEqual(p.at(-1),s.b);
  assert.ok(p.every(v=>Number.isFinite(v.x+v.y)));
  if(p[12].y<.49)negative=true;
 }
 assert.equal(negative,true);
 assert.ok(curvePoints(s).every(p=>Math.abs(p.y-.5)<.015));
});
test('swept collision hits visible pulled curve, not rest line',()=>{
 const {s}=setup(.24),c=new ContinuousStringCollider();
 const p=curvePoints(s)[12];assert.ok(p.y>.7);
 c.sample('free',{x:p.x,y:.43},0,[s]);
 assert.equal(c.sample('free',{x:p.x,y:.57},40,[s]).length,0);
 c.sample('free',{x:p.x,y:p.y-.045},80,[s]);
 const hits=c.sample('free',{x:p.x,y:p.y+.045},120,[s]);
 assert.equal(hits.length,1);assert.ok(Math.abs(hits[0].point.y-p.y)<.002);
});
test('large time step and out-of-range pulls stay finite and capped',()=>{
 const {s}=setup(.1);
 elasticMove(s,'left',{x:30,y:30},300);stepElastic(s,100);
 assert.ok(curvePoints(s).every(p=>Number.isFinite(p.x+p.y)));
 assert.ok(elasticStretch(s)<=1.5);
});
