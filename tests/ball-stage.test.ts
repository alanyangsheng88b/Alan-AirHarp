import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {BallStage} from '../src/harp/ball-stage.ts';
import {HarpModel} from '../src/harp/geometry.ts';
import {curvePoints,elasticImpulse,stepElastic} from '../src/harp/elastic-string.ts';
test('ball hits horizontal string and reverses vertical velocity',()=>{const m=new HarpModel(),s=m.add({x:.1,y:.5},{x:.9,y:.5},60)!;const b=new BallStage();b.spawn();let n=0;for(let i=0;i<240;i++){b.step(1/240,1,[s],(string,v,p,t)=>{n++;assert.equal(string,s);assert.ok(v>0);assert.ok(Math.abs(t-.5)<.02);assert.ok(Math.abs(p.y-.5)<.001);});if(n){assert.ok(b.balls[0].v.y<0);break;}}assert.equal(n,1);});
test('pause, auto, clear and cap',()=>{const b=new BallStage();b.paused=true;b.spawn();const y=b.balls[0].p.y;b.step(.1,1,[],()=>{});assert.equal(b.balls[0].p.y,y);b.paused=false;b.auto=true;b.clear();b.step(.1,1,[],()=>{});assert.equal(b.balls.length,1);for(let i=0;i<40;i++)b.spawn();assert.equal(b.balls.length,24);b.clear();assert.equal(b.balls.length,0);});
test('selectable classic and hybrid produce fixed-end oscillations, elastic preserves existing model',()=>{const m=new HarpModel(),s=m.add({x:.1,y:.5},{x:.9,y:.5},60)!;for(const mode of ['classic','hybrid','elastic'] as const){m.setPhysics(mode);assert.equal(s.physics,mode);elasticImpulse(s,.5,1);stepElastic(s,.04);assert.deepEqual(curvePoints(s)[0],s.a);assert.deepEqual(curvePoints(s).at(-1),s.b);assert.ok(curvePoints(s).some(p=>Math.abs(p.y-.5)>.00001));}});

test('multiple emitters launch independently with their own position, direction and size',()=>{const b=new BallStage();b.addEmitter();assert.equal(b.emitters.length,2);b.moveEmitter({x:.7,y:.3});b.current.angle=0;b.current.speed=.5;b.current.size=.025;b.spawn();assert.deepEqual(b.balls[0].p,{x:.7,y:.3});assert.equal(b.balls[0].v.x,.5);assert.equal(b.balls[0].size,.025);b.spawn(1);assert.deepEqual(b.balls[1].p,{x:.5,y:.24});b.removeEmitter();assert.equal(b.emitters.length,1);});

test('V1.21 beat emitter re-quantizes after BPM and subdivision changes without bursts',()=>{
 const b=new BallStage();b.gravity=0;b.current.mode='beat';b.current.frequency=1;
 const step=(time:number,bpm=120)=>b.step(0,1,[],()=>{},bpm,time);
 step(1.1);assert.equal(b.balls.length,0);step(1.5);assert.equal(b.balls.length,1);
 step(1.5);assert.equal(b.balls.length,1);
 step(1.6,60);assert.equal(b.current.next,2);step(2,60);assert.equal(b.balls.length,2);
 b.current.frequency=2;step(2.1,60);assert.equal(b.current.next,2.5);
 step(2.5,60);assert.equal(b.balls.length,3);step(10,60);assert.equal(b.balls.length,4);
 step(10,60);assert.equal(b.balls.length,4);
 step(.1,60);assert.equal(b.current.next,.5);step(.5,60);assert.equal(b.balls.length,5);
 b.clear();step(.6,60);assert.equal(b.balls.length,0);assert.equal(b.current.next,1);
});
test('V1.21 maximum speed minimum-radius ball hits a fixed string on portrait and landscape stages',()=>{
 for(const aspect of [.45,2.2]){
  const m=new HarpModel(),s=m.add({x:.1,y:.5},{x:.9,y:.5},60)!;const b=new BallStage();
  b.gravity=0;b.friction=0;b.current.size=.008;b.current.speed=1.8;b.moveEmitter({x:.5,y:.2});b.spawn();
  let hits=0;for(let i=0;i<70;i++){b.step(1/240,aspect,[s],()=>hits++);if(hits)break;}
  assert.equal(hits,1);assert.ok(b.balls[0].v.y<0);
 }
});

test('ball broad phase follows deformed strings and edits even within a hit callback',()=>{
 for(const aspect of [.48,2.1]){
  const model=new HarpModel(),s=model.add({x:.1,y:.5},{x:.9,y:.5},60)!;
  model.setPhysics('elastic');
  const stage=new BallStage();
  stage.gravity=stage.friction=0;
  stage.current.speed=1.2;
  stage.current.size=.008;
  stage.moveEmitter({x:.5,y:.49});
  stage.spawn();
  stage.spawn();
  const hits:number[]=[];
  stage.step(1/240,aspect,[s],(_s,_v,point)=>{
   hits.push(point.y);
   elasticImpulse(s,.5,1);
   const moved=curvePoints(s)[12].y;
   assert.ok(moved>.51);
   stage.balls[1].p.y=moved-.01;
  });
  assert.equal(hits.length,2);
  assert.ok(hits[1]>hits[0]+.01);
  s.a.y=s.b.y=.7;
  stage.clear();
  stage.moveEmitter({x:.5,y:.69});stage.spawn();
  stage.step(1/240,aspect,[s],(_s,_v,p)=>hits.push(p.y));
  assert.equal(hits[2],.7);
 }
});
