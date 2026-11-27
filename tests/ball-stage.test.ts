import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {BallStage} from '../src/harp/ball-stage.ts';
import {HarpModel} from '../src/harp/geometry.ts';
import {curvePoints,elasticImpulse,stepElastic} from '../src/harp/elastic-string.ts';
test('ball hits horizontal string and reverses vertical velocity',()=>{const m=new HarpModel(),s=m.add({x:.1,y:.5},{x:.9,y:.5},60)!;const b=new BallStage();b.spawn();let n=0;for(let i=0;i<240;i++){b.step(1/240,1,[s],(string,v,p,t)=>{n++;assert.equal(string,s);assert.ok(v>0);assert.ok(Math.abs(t-.5)<.02);assert.ok(Math.abs(p.y-.5)<.001);});if(n){assert.ok(b.balls[0].v.y<0);break;}}assert.equal(n,1);});
test('pause, auto, clear and cap',()=>{const b=new BallStage();b.paused=true;b.spawn();const y=b.balls[0].p.y;b.step(.1,1,[],()=>{});assert.equal(b.balls[0].p.y,y);b.paused=false;b.auto=true;b.clear();b.step(.1,1,[],()=>{});assert.equal(b.balls.length,1);for(let i=0;i<40;i++)b.spawn();assert.equal(b.balls.length,24);b.clear();assert.equal(b.balls.length,0);});
test('selectable classic and hybrid produce fixed-end oscillations, elastic preserves existing model',()=>{const m=new HarpModel(),s=m.add({x:.1,y:.5},{x:.9,y:.5},60)!;for(const mode of ['classic','hybrid','elastic'] as const){m.setPhysics(mode);assert.equal(s.physics,mode);elasticImpulse(s,.5,1);stepElastic(s,.04);assert.deepEqual(curvePoints(s)[0],s.a);assert.deepEqual(curvePoints(s).at(-1),s.b);assert.ok(curvePoints(s).some(p=>Math.abs(p.y-.5)>.00001));}});

test('multiple emitters launch independently with their own position, direction and size',()=>{const b=new BallStage();b.addEmitter();assert.equal(b.emitters.length,2);b.moveEmitter({x:.7,y:.3});b.current.angle=0;b.current.speed=.5;b.current.size=.025;b.spawn();assert.deepEqual(b.balls[0].p,{x:.7,y:.3});assert.equal(b.balls[0].v.x,.5);assert.equal(b.balls[0].size,.025);b.spawn(1);assert.deepEqual(b.balls[1].p,{x:.5,y:.24});b.removeEmitter();assert.equal(b.emitters.length,1);});
