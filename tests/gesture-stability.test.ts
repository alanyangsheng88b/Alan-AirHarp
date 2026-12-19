import test from 'node:test';
import assert from 'node:assert/strict';
import {GesturePiano, fingerTips, type GestureSettings, type GestureHand} from '../src/gesture-piano.ts';

const desk:GestureSettings={mode:'desk',left:0,right:1,top:0,bottom:1,threshold:.16,low:48,high:83};
const air:GestureSettings={...desk,mode:'air'};
// Synthetic normalized gestures: 1 unit of travel = wrist-to-palm distance.
function pose(side:'left'|'right', travel:number, mode=desk.mode):GestureHand {
 const x=side==='left'?.27:.72;
 const landmarks=Array.from({length:21},(_,i)=>({x,y:i===0?.81:.61,z:0}));
 fingerTips.forEach((tip,i)=>{landmarks[tip]={x:x+(i-2)*.06,y:.64+(mode==='air'?.2*travel:0),z:mode==='desk'?.2*travel:0};});
 return {id:side,landmarks,score:.91};
}
const chord=(depth:number,mode=desk.mode)=>[pose('left',depth,mode),pose('right',depth,mode)];

test('a held ten-finger chord never jumps hands during ambiguous classification',()=>{
 const p=new GesturePiano();
 p.update(chord(0),0,desk);
 const strike=p.update([pose('left',.51),pose('right',0)],40,desk);
 assert.equal(strike.length,5);
 assert.ok(strike.every(e=>e.down&&e.id.startsWith('handleft:')));
 for(let i=2;i<14;i++){
  const a=pose('left',.51),b=pose('right',0);
  a.id='right'; b.id=i<7?'left':'right';
  assert.deepEqual(p.update(i%2?[a,b]:[b,a],40*i,desk),[]);
 }
 assert.deepEqual(p.reset().map(e=>e.id).sort(),strike.map(e=>e.id).sort());
});

test('a one-frame marginal depth spike is silent, sustained soft strikes still sound on mobile',()=>{
 for(const ms of [33,48,85,100,135,170]){
  const p=new GesturePiano();
  p.update(chord(0),0,desk);
  assert.deepEqual(p.update(chord(.25),ms,desk),[]);
  assert.deepEqual(p.update(chord(0),2*ms,desk),[]);
  const on=[...p.update(chord(.25),3*ms,desk),...p.update(chord(.25),4*ms,desk)];
  assert.equal(on.length,10);
  assert.ok(on.every(e=>e.down));
 }
});

test('slow neutral drift cannot create a phantom chord or swallow a deliberate strike',()=>{
 for(const s of [desk,air]) for(const ms of [33,85]){
  const p=new GesturePiano();
  const count=Math.ceil(1400/ms),drift=(n:number)=>n*ms*.00022;
  for(let n=0;n<=count;n++) assert.deepEqual(p.update(chord(drift(n),s.mode),ms*n,s),[]);
  assert.equal(p.update(chord(drift(count)+.45,s.mode),ms*(count+1),s).filter(e=>e.down).length,10);
  for(let n=2;n<18;n++) assert.deepEqual(p.update(chord(drift(count)+.4,s.mode),ms*(count+n),s),[]);
  assert.equal(p.reset().length,10);
 }
});

test('a rapid chord with one neutral frame between attacks rearticulates each finger exactly once',()=>{
 for(const s of [desk,air]) for(const ms of [28,33,40,55,85]){
  const p=new GesturePiano(),events=[];
  p.update(chord(0,s.mode),0,s);
  for(let n=1;n<=19;n++) events.push(...p.update(chord(n%2?.5:0,s.mode),n*ms,s));
  events.push(...p.reset());
  assert.equal(events.length,200,'10 repeated ten-finger strikes and releases, '+s.mode+' '+ms+'ms');
  const active=new Set<string>();
  for(const e of events){
   assert.equal(active.has(e.id),!e.down);
   if(e.down) active.add(e.id); else active.delete(e.id);
  }
  assert.equal(active.size,0);
 }
});

test('brief mobile occlusion preserves sounding keys; lost hands release once and do not revive',()=>{
 const p=new GesturePiano();
 p.update(chord(0),0,desk);
 assert.equal(p.update(chord(.5),85,desk).length,10);
 assert.deepEqual(p.update([pose('right',.5)],170,desk),[]);
 assert.deepEqual(p.status,{hands:1,held:10,occluded:1});
 assert.deepEqual(p.update(chord(.5),255,desk),[]);
 assert.deepEqual(p.status,{hands:2,held:10,occluded:0});
 const off=p.update([],405,desk);
 assert.equal(off.length,10);
 assert.ok(off.every(e=>!e.down));
 assert.deepEqual(p.update(chord(.5),490,desk),[]);
 assert.deepEqual(p.update(chord(.5),575,desk),[]);
 assert.deepEqual(p.status,{hands:2,held:0,occluded:0});
});

test('explicit calibration rejects unusable poses and cannot silently drop notes or arm depressed hands',()=>{
 const p=new GesturePiano(),flat=pose('left',0);
 flat.landmarks[0].y=flat.landmarks[9].y;
 for(const bad of [[],[flat],[pose('left',0),pose('left',0)],[{...pose('left',0),score:0}]]){
  assert.equal(p.canCalibrate(bad),false);
  assert.equal(p.calibrate(bad),false);
 }
 const reference=chord(.13);
 assert.equal(p.canCalibrate(reference),true);
 assert.equal(p.calibrate(reference),true);
 for(const h of reference) for(const t of fingerTips) h.landmarks[t].z+=.1;
 assert.deepEqual(p.update(chord(.63),0,desk),[]); // already depressed at reacquisition
 assert.deepEqual(p.update(chord(.63),40,desk),[]);
 p.update(chord(.13),80,desk);
 p.update(chord(.13),120,desk);
 assert.equal(p.update(chord(.63),160,desk).length,10);
 assert.equal(p.calibrate(chord(.4)),false);
 assert.equal(p.reset(true).length,10);
 assert.deepEqual(p.status,{hands:0,held:0,occluded:0});
 assert.deepEqual(p.update(chord(.63),200,desk),[]);
 assert.deepEqual(p.update(chord(.63),240,desk),[]);
 p.reset();
 assert.deepEqual(p.update(chord(.63),0,desk),[]);
 assert.equal(p.update(chord(1.13),40,desk).length,10);
});
