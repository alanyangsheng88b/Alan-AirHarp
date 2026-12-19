import test from 'node:test';
import assert from 'node:assert/strict';
import {InstancedMesh,Matrix4} from 'three';
import type {PianoFrame} from '../src/piano-model.ts';
import {createPianoPose} from '../src/vj/piano-pose.ts';
import {createKeybed} from '../src/vj/piano-keybed.ts';

function fixture(low=48,high=83){
  const bed=createKeybed(),left=createPianoPose('left'),right=createPianoPose('right');
  const pressed=bed.keyboard.getObjectByName('piano-pressed');
  assert.ok(pressed instanceof InstancedMesh);
  function play(notes:number[],hz=60,activeHands?:PianoFrame['activeHands']){
    const frame:PianoFrame={notes:[],position:0,hands:true,low,high,held:notes,theme:'aurora',activeHands};
    const held=new Set(notes),dt=1/hz;
    bed.update(frame,held,dt);
    const visible=[left,right].map(pose=>pose.update(frame,held,bed.keys,bed.width,dt));
    assert.equal(pressed!.count,held.size,'no change to keybed polyphony');
    return visible;
  }
  return {bed,left,right,play,pressed};
}

test('36 keys: G4 + F5 lands on the outside fingers without a split or trailing idle fingers',()=>{
  for(const hz of [30,60,120])for(const onset of [[67],[77],[]]){
    const {bed,right,play}=fixture();
    if(onset.length)play(onset,hz);
    for(let i=0;i<12;i++){
      play(i%2?[67,77]:[77,67],hz);
      const d=right.digits;
      assert.equal(d[0].key,bed.keys.get(67));
      assert.equal(d[4].key,bed.keys.get(77));
      for(const {base,knuckle,joint,tip,key} of d){
        const length=base.distanceTo(knuckle)+knuckle.distanceTo(joint)+joint.distanceTo(tip);
        assert.ok(length<1.1,'no telescoping phalanges');
        assert.ok(Math.abs(tip.x-base.x)<(key ? .75 : .23));
      }
      for(let j=1;j<5;j++)assert.ok(d[j].tip.x>d[j-1].tip.x+.14,'distinct free digits');
    }
    play([77],hz);
    assert.equal(right.digits[4].key,bed.keys.get(77),'retained high voice on partial release');
  }
});

test('G3 + C4: thumbs remain on their respective sides; D3 + G3 remains a left-hand dyad',()=>{
  for(const [low,high] of [[48,83],[21,108]]){
    const {bed,left,right,play}=fixture(low,high);
    for(const bass of [55,59,55]){
      for(let i=0;i<8;i++){
        assert.deepEqual(play([bass,60]),[true,true]);
        const a=left.digits[4],b=right.digits[0],r=left.r+right.r;
        assert.ok(b.knuckle.x-a.knuckle.x>1.1*r);
        assert.ok(b.joint.x-a.joint.x>.95*r);
        assert.ok(b.tip.x-a.tip.x>.72*r,'pad envelopes stay separate');
        assert.ok(left.digits.some(d=>d.key===bed.keys.get(bass)));
        assert.ok(right.digits.some(d=>d.key===bed.keys.get(60)));
      }
    }
    play([50,55,67]);
    assert.deepEqual(left.digits.filter(d=>d.key).map(d=>d.key),[bed.keys.get(50),bed.keys.get(55)]);
    assert.ok(right.digits.some(d=>d.key===bed.keys.get(67)));
  }
});

test('unison and immediate handoffs follow the lit key in either direction, without a second ghost pose',()=>{
  const {play,bed}=fixture();
  const l={hand:'left' as const,midi:60},r={hand:'right' as const,midi:60};
  for(const owners of [[l],[r],[l,r],[r,l],[l]]){
    const isLeft=owners[0]===l;
    assert.deepEqual(play([60],120,owners),[isLeft,!isLeft]);
    assert.equal(bed.keys.get(60)!.left,isLeft);
  }
});

test('all ten pad targets touch white and black key faces throughout travel; split pitch pairs stay compact',()=>{
  const matrix=new Matrix4();
  for(const [low,high] of [[48,83],[21,108]])for(const hand of ['left','right'] as const){
    const {play,pressed,bed,...poses}=fixture(low,high);
    for(const notes of [[60,62,64,65,67],[61,63,66,68,70]]){
      for(const hz of [120,60,30]){
        play(notes,hz,notes.map(midi=>({midi,hand})));
        const pose=poses[hand];
        for(let i=0;i<5;i++){
          const d=pose.digits[i];
          assert.equal(d.key,bed.keys.get(notes[i]));
          const pad=d.tip.clone();
          pad.y-=pose.r*.72;
          pressed.getMatrixAt(i,matrix);
          pad.applyMatrix4(matrix.invert());
          assert.ok(Math.abs(pad.y-.5)<1e-6&&Math.abs(pad.x)<1e-6&&Math.abs(pad.z)<.45);
        }
      }
    }
    play([],4);
    play([60,61],60,[{midi:60,hand},{midi:61,hand}]);
    const index=poses[hand].digits.findIndex(d=>d.key===bed.keys.get(60));
    assert.equal(poses[hand].digits[index+1].key,bed.keys.get(61));
  }
});

test('impossible spans keep every pitch lit; the modeled hand follows a reachable cluster',()=>{
  const {bed,right,play}=fixture();
  play([81]);
  play([60,81]);
  assert.deepEqual(right.digits.filter(d=>d.key).map(d=>d.key),[bed.keys.get(81)],'held cluster wins ties');
  play([60,64,67,81]);
  assert.deepEqual(right.digits.filter(d=>d.key).map(d=>d.key),[60,64,67].map(m=>bed.keys.get(m)));
});
