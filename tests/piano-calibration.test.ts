import test from 'node:test';import assert from 'node:assert/strict';
import {PianoCalibration} from '../src/piano-calibration.ts';
import {CameraSession} from '../src/camera-session.ts';
const hand=(dx=0,dz=0,id='left')=>({id,score:.97,landmarks:Array.from({length:21},(_,i)=>({x:.3+dx+i*.006,y:.5,z:i===8?dz:0}))});
test('calibration requires independent stable frames over at least 120 ms, then returns median fingertips',()=>{
 const c=new PianoCalibration();for(const t of [0,20,40,60,80,100]) assert.equal(c.sample([hand(0,t===40?.02:0)],t).neutral,undefined);
 assert.equal(c.sample([hand(0,.004)],120).neutral?.[0].landmarks[8].z,0);
});
test('moving one finger, changing hands, and discontinuities restart calibration',()=>{
 const c=new PianoCalibration();for(const t of [0,30,60,90]) c.sample([hand(),hand(0,0,'right')],t);
 assert.equal(c.sample([hand(0,.05),hand(0,0,'right')],120).count,1);
 assert.equal(c.sample([hand()],160).count,1);assert.equal(c.sample([hand()],160).count,1);
 assert.equal(c.sample([hand()],310).count,1);assert.equal(c.sample([],340).count,0);
 assert.equal(c.sample([hand()],380).count,1);
});
test('permission arriving after cancellation cannot enable a stream and stops every late track',()=>{
 const camera=new CameraSession();const old=camera.invalidate();const latest=camera.invalidate();let stopped=0;
 const stream={getTracks:()=>[{stop:()=>stopped++},{stop:()=>stopped++}]};
 assert.equal(camera.accept(old,stream),false);assert.equal(stopped,2);
 assert.equal(camera.accept(latest,stream),true);assert.equal(stopped,2);
 camera.invalidate();assert.equal(camera.current(latest),false);
});
