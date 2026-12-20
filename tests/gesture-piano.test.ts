import test from 'node:test';import assert from 'node:assert/strict';
import {GesturePiano,cameraPianoKey,fingerTips,cameraToPiano,pianoToCamera,validCalibrationQuad,type GestureHand,type GestureSettings} from '../src/gesture-piano.ts';
import {pianoKeys} from '../src/piano-model.ts';
const s:GestureSettings={mode:'desk',left:0,right:1,top:0,bottom:1,threshold:.16,low:60,high:71};
const hand=(z:number,id='left',score=1):GestureHand=>({id,score,landmarks:Array.from({length:21},(_,i)=>({x:.1+Math.floor(i/4)*.12,y:i===0?.85:i===9?.65:.75,z:(fingerTips as readonly number[]).includes(i)?z:0}))});
test('white and black key mapping with calibrated bounds',()=>{assert.equal(cameraPianoKey(.02,.8,s),60);assert.equal(cameraPianoKey(1/7,.2,s),61);assert.equal(cameraPianoKey(-.1,.4,s),null);});
test('two hands, ten independent attacks, no repeat and loss release',()=>{const p=new GesturePiano();assert.equal(p.update([hand(0),hand(0,'right')],0,s).length,0);const e=p.update([hand(.15),hand(.15,'right')],40,s);assert.equal(e.length,10);assert.ok(e.every(v=>v.down&&v.velocity>=.12&&v.velocity<=1));assert.equal(p.update([hand(.15),hand(.15,'right')],80,s).length,0);const off=p.update([],240,s);assert.equal(off.length,10);assert.ok(off.every(v=>!v.down));});
test('release hysteresis, reset and low classification score',()=>{const p=new GesturePiano();p.update([hand(0)],0,s);assert.equal(p.update([hand(.15)],40,s).length,5);assert.equal(p.update([hand(0)],80,s).length,0);assert.equal(p.update([hand(0)],120,s).length,5);assert.equal(p.reset().length,0);assert.equal(p.update([hand(.2,'left',.1)],160,s).length,0);});

test('projective calibration round trip and key alignment',()=>{const q={...s,quad:[{x:.2,y:.1},{x:.8,y:.2},{x:.94,y:.9},{x:.06,y:.82}] as const};assert.ok(validCalibrationQuad(q.quad));for(const [u,v] of [[.1,.8],[.5,.5],[.9,.2]]){const p=pianoToCamera(u,v,q),back=cameraToPiano(p.x,p.y,q)!;assert.ok(Math.abs(back.x-u)<1e-8&&Math.abs(back.y-v)<1e-8);}const p=pianoToCamera(.03,.8,q);assert.equal(cameraPianoKey(p.x,p.y,q),60);assert.equal(validCalibrationQuad([q.quad[0],q.quad[2],q.quad[1],q.quad[3]]),false);});

// Replay only synthetic, normalized camera frames. These are not hardware accuracy figures.
const perspective: GestureSettings = {
  ...s, quad: [{x:.18,y:.08},{x:.85,y:.16},{x:.98,y:.95},{x:.03,y:.83}],
};
function indexAt(whiteX:number, z:number, settings=s, y=.77) {
  const h=hand(0);
  const point=pianoToCamera(whiteX/7,y,settings);
  return {...h,landmarks:h.landmarks.map((p,i)=>i===8?{...point,z}:p)};
}

test('black keys hit the full .62-width overlay, including in perspective',()=>{
  for(const settings of [s,perspective]){
    for(const [x,key] of [[.695,61],[1.305,61],[1.315,62],[3,65]]){
      const p=pianoToCamera(x/7,.28,settings);
      assert.equal(cameraPianoKey(p.x,p.y,settings),key);
    }
  }
});

test('a small strike wobble is filtered in key space; a fast leap has no frame delay',()=>{
  for(const settings of [s,perspective]){
    const p=new GesturePiano();
    p.update([indexAt(.92,0,settings)],0,settings);
    const attack=p.update([indexAt(1.016,.15,settings)],40,settings);
    assert.deepEqual(attack.map(e=>[e.id,e.midi,e.down]),[['handleft:1',60,true]]);
    p.update([indexAt(1.01,0,settings)],80,settings);
    assert.deepEqual(p.update([indexAt(.98,0,settings)],120,settings),[
      {id:'handleft:1',midi:60,velocity:0,down:false},
    ]);
    assert.deepEqual(p.update([indexAt(4.5,.14,settings)],160,settings).map(e=>e.midi),[67]);
  }
});

test('brief edge noise does not cut a note, but leaving the keyboard releases exactly once',()=>{
  const p=new GesturePiano();
  p.update([indexAt(.17,0)],0,s);
  assert.equal(p.update([indexAt(.12,.15)],40,s).length,1);
  assert.deepEqual(p.update([indexAt(-.04,.15)],80,s),[]);
  assert.deepEqual(p.update([indexAt(.03,.15)],120,s),[]);
  assert.deepEqual(p.update([indexAt(-.04,.15)],160,s),[]);
  assert.deepEqual(p.update([indexAt(-.04,.15)],250,s),[
    {id:'handleft:1',midi:60,velocity:0,down:false},
  ]);
  assert.deepEqual(p.update([indexAt(.12,.15)],280,s),[]);
  assert.deepEqual(p.reset(),[]);
  p.update([indexAt(.17,0)],300,s);
  assert.equal(p.update([indexAt(-.01,.15)],340,s).length,0,'outside cannot attack');
  assert.deepEqual(p.update([indexAt(.30,.15)],380,s),[],'entering depressed must not retrigger');
});

test('two hands keep their notes through a duplicate frame, a label collision and a brief dropout',()=>{
  const p=new GesturePiano();
  const right=(z:number,id='right')=>{
    const h=hand(z,id);
    return {...h,landmarks:h.landmarks.map(v=>({...v,x:v.x+.22}))};
  };
  p.update([hand(0),right(0)],0,s);
  assert.equal(p.update([right(.15),hand(0)],40,s).length,5);
  assert.deepEqual(p.update([hand(.15),right(0)],40,s),[]);
  assert.deepEqual(p.update([hand(.15),right(0)],32,s),[]);
  assert.deepEqual(p.update([right(.15,'left'),hand(0)],80,s),[]);
  assert.deepEqual(p.update([hand(0),right(.15)],120,s),[]);
  const off=p.update([hand(.15,'left',NaN)],300,s);
  assert.equal(off.length,5);
  assert.ok(off.every(e=>!e.down&&e.id.startsWith('handright:')));
  assert.deepEqual(p.reset(),[]);
});

test('air mode follows y travel, without letting a nonfinite score play',()=>{
  const p=new GesturePiano(), air:GestureSettings={...s,mode:'air'};
  p.update([indexAt(1,0,air,.34)],0,air);
  const low=indexAt(1,0,air,.48);
  assert.deepEqual(p.update([{...low,score:NaN}],38,air),[]);
  assert.deepEqual(p.update([low],76,air).map(e=>[e.midi,e.down]),[[61,true]]);
  assert.deepEqual(p.update([indexAt(-1,0,air,.48)],114,air).map(e=>[e.midi,e.down]),[[61,false]]);
});

test('88 rendered key centers map back to the intended notes before and after moving a corner',()=>{
  const corner={x:.18,y:.08};
  const full:GestureSettings={...s,low:21,high:108,quad:[corner,{x:.85,y:.16},{x:.98,y:.95},{x:.03,y:.83}]};
  const layout=pianoKeys(full.low,full.high);
  assert.equal(layout.keys.length,88);
  for(const x of [.18,.04]){
    corner.x=x;
    assert.equal(pianoToCamera(0,0,full).x,x);
    for(const k of layout.keys){
      const p=pianoToCamera((k.x+.5)/layout.white,k.black?.28:.77,full);
      assert.equal(cameraPianoKey(p.x,p.y,full),k.midi);
    }
  }
});
