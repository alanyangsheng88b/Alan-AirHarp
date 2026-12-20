import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createPianoScene} from '../src/vj/piano-scene.ts';
import type {PianoFrame} from '../src/piano-model.ts';
import type {Signal} from '../src/vj/scenes.ts';

function fixture(){
  const scene=createPianoScene();
  const play=(input:Partial<PianoFrame>,dt=1/60,reduced=false)=>scene.update({
    time:.7,dt,reduced,rms:.1,melody:.25,
    piano:{low:48,high:83,hands:true,theme:'aurora',position:0,held:[],notes:[],...input},
  } as Signal);
  const mesh=(name:string)=>{
    const m=scene.root.getObjectByName('piano-'+name);
    assert.ok(m instanceof T.InstancedMesh);
    return m;
  };
  const hand={id:'left',score:.95,landmarks:Array.from({length:21},(_,i)=>({x:.1+i*.003,y:.45-(i%4)*.09,z:-i*.003}))};
  const input={gestureEnabled:true,gestureDisplay:'ghost',trackedHands:[hand]};
  return {scene,play,mesh,input,hand};
}

test('3D pinch uses the index key, preserves moving contacts and distinguishes a desk thumb',()=>{
  const {play,mesh,input}=fixture();
  const pinch={...input,held:[61],gesturePressed:['handleft'],gestureContacts:[{id:'handleft',midi:61}]};
  play(pinch);
  const joints=mesh('joints-left'),lit=mesh('pressed'),tip=new T.Matrix4(),key=new T.Matrix4(),ink=new T.Color();
  joints.getColorAt(8,ink);assert.equal(ink.getHex(),0xffffff);
  joints.getColorAt(4,ink);assert.notEqual(ink.getHex(),0xffffff);
  function tipHeight(){
    joints.getMatrixAt(8,tip);
    lit.getMatrixAt(0,key);
    assert.equal(tip.elements[12],key.elements[12]);
    return tip.elements[13];
  }
  const height=tipHeight();
  play(pinch);
  assert.ok(tipHeight()<height,'unchanged camera, moving key');
  play({...input,held:[61],gesturePressed:['handleft:0'],gestureContacts:[{id:'handleft:0',midi:61}]});
  joints.getColorAt(4,ink);assert.equal(ink.getHex(),0xffffff);
  joints.getColorAt(8,ink);assert.notEqual(ink.getHex(),0xffffff);
});

test('3D camera pose cache ignores duplicate values, not mutations, and wakes hidden layers',()=>{
  const {play,mesh,input,hand}=fixture();
  play(input);
  const joints=mesh('joints-left'),bones=mesh('bones-left');
  const lines=joints.parent!.children.find(m=>m instanceof T.LineSegments) as T.LineSegments;
  const versions=()=>[joints.instanceMatrix.version,bones.instanceMatrix.version,lines.geometry.attributes.position.version];
  const v=versions();
  for(let i=0;i<60;i++)play(structuredClone(input));
  assert.deepEqual(versions(),v);
  hand.landmarks[8].x+=.04;
  play({...input,gestureDisplay:'overlay'});
  assert.deepEqual(versions(),[v[0]+1,v[1],v[2]+1]);
  play({...input,gestureDisplay:'solid'});
  assert.deepEqual(versions(),v.map(x=>x+1));
  hand.landmarks[7].y+=.08;
  play({...input,gestureDisplay:'solid'});
  play(input);
  assert.deepEqual(versions(),v.map(x=>x+2));
  play({gestureEnabled:true});
  assert.equal(joints.parent!.visible,false);
});

test('impacts upload only living sparks, vanish at rest and obey reduced motion and capacity',()=>{
  const {scene,play}=fixture();
  const sparks=scene.root.getObjectByName('piano-impacts');
  assert.ok(sparks instanceof T.Points&&sparks.layers.isEnabled(1));
  const attr=sparks.geometry.attributes.position;
  play({held:[60]});
  assert.equal(sparks.geometry.drawRange.count,12);
  assert.deepEqual(attr.updateRanges,[{start:0,count:36}]);
  play({held:[60]},.4);
  play({held:[60,61]},.1,true);
  assert.equal(sparks.geometry.drawRange.count,15);
  play({held:[]},.17);
  assert.equal(sparks.geometry.drawRange.count,3);
  assert.ok(Math.abs(attr.getX(0))<2,'surviving note remains on stage');
  play({},.6);
  assert.equal(sparks.visible,false);
  const version=attr.version;
  for(let i=0;i<60;i++)play({});
  assert.equal(attr.version,version);
  play({held:Array.from({length:36},(_,i)=>48+i)});
  assert.equal(sparks.geometry.drawRange.count,256);
  assert.ok([...attr.array].every(Number.isFinite));
});

test('same-pitch hand change recolors the active key without retriggering or conflating hands',()=>{
  const {play,mesh}=fixture();
  const input={held:[60],activeHands:[{midi:60,hand:'left' as 'left'|'right'}]};
  play(input,.25);
  const lit=mesh('pressed'),left=new T.Color(),right=new T.Color();
  lit.getColorAt(0,left);
  assert.equal(left.getHex(),0x4cb9ff);
  assert.equal(mesh('fingers-left').parent!.visible,true);
  assert.deepEqual(lit.instanceMatrix.updateRanges,[{start:0,count:16}]);
  input.activeHands[0].hand='right';
  play(input,.25);
  lit.getColorAt(0,right);
  assert.equal(right.getHex(),0xcf73ff);
  assert.equal(lit.count,1);
  assert.equal(mesh('fingers-right').parent!.visible,true);
});
