import test from 'node:test';
import assert from 'node:assert/strict';
import {PianoCamera} from '../src/vj/piano-camera.ts';
const frame=(held:number[],low=48,high=83)=>({notes:[],position:0,held,low,high,theme:'default',hands:true});
test('The overview uses the established camera framing',()=>{
 const c=new PianoCamera(),s=c.frame(frame([60,64]),2,.017,false,true);
 assert.deepEqual(s.focus,[0,0,.15]);
 assert.deepEqual(s.position,[0,7.9*.7,7.9*.72]);
});
test('Close-up follows visible keys and expands to fit separated notes',()=>{
 const a=new PianoCamera(),b=new PianoCamera();
 const central=a.frame(frame([68,71]),1.6,.017,true,true);
 const separated=b.frame(frame([21,108],21,108),1.6,.017,true,true);
 assert.ok(central.focus[0]>0);
 assert.ok(central.focus[2]>2);
 assert.ok(separated.position[1]>central.position[1]);
 assert.ok(a.frame(frame([108]),1.6,.017,true,true).focus[0]>0,'out-of-view note does not drag focus off screen');
});
test('Transitions are finite, eased, and reset when leaving the piano',()=>{
 const c=new PianoCamera(),start=c.frame(frame([60]),1.3,0,false);
 const toward=c.frame(frame([60]),1.3,.017,true);
 assert.ok(toward.focus[2]>start.focus[2]&&toward.focus[2]<2.5);
 const odd=c.frame(frame([60]),0,NaN,true);
 assert.ok([...odd.position,...odd.focus].every(Number.isFinite));
 c.reset();assert.deepEqual(c.frame(frame([60]),1.3,0,false),start);
});
