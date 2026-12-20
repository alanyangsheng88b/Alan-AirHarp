import test from 'node:test';
import assert from 'node:assert/strict';
import {InstancedMesh,Matrix4} from 'three';
import type {PianoFrame} from '../src/piano-model.ts';
import {createPianoPose} from '../src/vj/piano-pose.ts';
import {createKeybed,keySurface} from '../src/vj/piano-keybed.ts';

function setup(side:'left'|'right'='right',low=21,high=108){
  const pose=createPianoPose(side);
  const bed=createKeybed();
  function frame(notes:number[],dt=1/60,overrides:Partial<PianoFrame>={}){
    const p:PianoFrame={held:notes,low,high,position:0,hands:true,theme:'aurora',notes:[],...overrides};
    const held=new Set(notes);
    bed.update(p,held,dt);
    return pose.update(p,held,bed.keys,bed.width,dt);
  }
  return {pose,bed,frame};
}

test('rolled triad: sustained voices keep their fingers while the wrist moves and the other fingers clear them',()=>{
  for(const [low,high] of [[21,108],[48,83],[60,71]]){
    for(const side of ['left','right'] as const){
      const {pose,bed,frame}=setup(side,low,high);
      const [a,b,c]=side==='right'?[60,64,67]:[67,64,60];
      const fingers=new Map<number,number>();
      for(const notes of [[a],[b,a],[c,a,b],[c,a],[a]]){
        assert.equal(frame(notes,1/60,{activeHands:notes.map(midi=>({hand:side,midi}))}),true);
        const {digits}=pose;
        assert.equal(digits.filter(d=>d.key).length,notes.length);
        for(const midi of notes){
          const index=digits.findIndex(d=>d.key===bed.keys.get(midi));
          assert.ok(index>=0);
          if(fingers.has(midi))assert.equal(index,fingers.get(midi),'sustained MIDI '+midi);
          fingers.set(midi,index);
        }
        for(let i=1;i<digits.length;i++)assert.ok(digits[i].tip.x>digits[i-1].tip.x,'no crossed tips');
      }
      assert.equal(fingers.get(a),2);
    }
  }
});

test('each alternating C/C♯ pad meets its actual tilted key on the attack frame at 30, 60 and 120 Hz',()=>{
  for(const [low,high] of [[21,108],[48,83],[60,71]]){
    const {pose,bed,frame}=setup('right',low,high);
    const keys=bed.keyboard.getObjectByName('piano-pressed');
    assert.ok(keys instanceof InstancedMesh);
    const matrix=new Matrix4();
    for(const hz of [30,60,120]){
      for(let i=0;i<16;i++){
        const midi=60+i%2;
        frame([midi],1/hz);
        const {tip,key}=pose.digits[2];
        assert.equal(key,bed.keys.get(midi));
        assert.equal(keys.count,1);
        keys.getMatrixAt(0,matrix);
        const pad=tip.clone();
        pad.y-=pose.r*.72;
        pad.applyMatrix4(matrix.invert());
        assert.ok(Math.abs(pad.y-.5)<1e-6,'pad touches the top, not above/below it');
        assert.ok(Math.abs(pad.x)<1e-6&&Math.abs(pad.z)<.45,'within the playing surface');
      }
    }
  }
});

test('natural articulation: joint curl and wrist follow key travel; fast release clears returning black and white keys',()=>{
  for(const midi of [60,61]){
    const {pose,bed,frame}=setup('right',48,83);
    const {base,knuckle,joint,tip}=pose.digits[2];
    const arch=()=>knuckle.y-(base.y*.58+tip.y*.42);
    const curl=()=>base.z*.24+tip.z*.76-joint.z;
    frame([midi],.001);
    const initial={arch:arch(),curl:curl(),y:pose.palmY};
    frame([midi],.12);
    assert.ok(arch()>initial.arch+.02&&curl()>initial.curl+.02);
    assert.ok(pose.palmY<initial.y);
    const key=bed.keys.get(midi)!;
    for(let i=0;i<8;i++){
      assert.equal(frame([],1/120),true);
      assert.ok(pose.digits.every(d=>!d.key));
      assert.ok(tip.y-pose.r*.72>keySurface(key,tip.z),'the released pad clears the rising key');
    }
    frame([midi],1/120);
    assert.equal(pose.digits[2].key,key,'immediate re-attack');
    assert.equal(frame([],.2),false);
  }
});

test('pose stays illustrative: keybed keeps extra voices, tracked hands take priority and range changes rebind all contacts',()=>{
  const {pose,bed,frame}=setup();
  const notes=[60,61,62,63,64,65,66];
  const pressed=bed.keyboard.getObjectByName('piano-pressed');
  assert.ok(pressed instanceof InstancedMesh);
  frame(notes);
  assert.equal(pressed.count,7);
  assert.equal(pose.digits.filter(d=>d.key).length,5);
  assert.equal(frame(notes,1/60,{gestureEnabled:true}),false);
  assert.equal(frame(notes,1/60,{trackedHands:[{id:'right',score:.9,landmarks:[]}]}),false);
  assert.equal(frame(notes,1/60,{hands:false}),false);
  assert.equal(frame([61],1/60,{low:60,high:71}),true);
  assert.equal(pose.digits[2].key,bed.keys.get(61));
  assert.equal(pose.digits[2].tip.x,bed.keys.get(61)!.x);
  assert.equal(pressed.count,1);
});
