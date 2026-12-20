import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createPianoScene} from '../src/vj/piano-scene.ts';
import {fingerTips,handEdges} from '../src/gesture-piano.ts';
import type {PianoFrame} from '../src/piano-model.ts';
import type {Signal} from '../src/vj/scenes.ts';

function fixture(){
  const scene=createPianoScene();
  const play=(p:Partial<PianoFrame>)=>scene.update({time:1,dt:1/60,rms:0,melody:0,piano:{
    low:60,high:71,theme:'aurora',hands:true,position:0,notes:[],held:[],...p,
  }} as Signal);
  const batch=(name:string)=>{
    const mesh=scene.root.getObjectByName(name);
    assert.ok(mesh instanceof T.InstancedMesh,name);
    return mesh;
  };
  return {scene,play,batch};
}

const trackedHands=['left','right'].map((id,h)=>({id,score:.9,landmarks:Array.from({length:21},(_,i)=>({
  x:.25+h*.4+i*.005,y:.8-(i%4)*.105,z:-i*.002,
}))}));

test('tracked piano: six solid hand batches preserve all joints, bones, contact color and tilted key alignment',()=>{
  const {scene,play,batch}=fixture();
  const input={trackedHands,gestureEnabled:true,held:[61,67],gesturePressed:['handleft:1'],gestureContacts:[{id:'handleft:1',midi:61}]};
  play({...input,gestureDisplay:'solid'});
  let visible=0;
  const tracked:T.InstancedMesh[]=[];
  for(const side of ['left','right']){
    const joints=batch('piano-joints-'+side),bones=batch('piano-bones-'+side);
    assert.equal(joints.count,21);
    assert.equal(bones.count,handEdges.length);
    assert.ok([joints,bones].every(m=>m.layers.isEnabled(1)&&m.visible));
    joints.parent!.traverseVisible(o=>{if(o instanceof T.Mesh||o instanceof T.Line)visible++;});
    tracked.push(joints,bones);
    assert.equal(batch('piano-fingers-'+side).parent!.visible,false);
  }
  assert.equal(visible,6);
  const tip=new T.Matrix4(),key=new T.Matrix4(),ink=new T.Color(),joints=tracked[0];
  joints.getMatrixAt(fingerTips[1],tip);
  joints.getColorAt(fingerTips[1],ink);
  assert.equal(ink.getHex(),0xffffff);
  batch('piano-pressed').getMatrixAt(0,key);
  const contact=new T.Vector3().setFromMatrixPosition(tip);
  assert.ok(Math.abs(contact.x-key.elements[12])<1e-5,'C sharp center');
  contact.y-=.035;
  contact.applyMatrix4(key.invert());
  assert.ok(Math.abs(contact.y-.5)<1e-5,'tip follows the moving surface');
  play({...input,gestureDisplay:'ghost',gesturePressed:[]});
  joints.getColorAt(fingerTips[1],ink);
  assert.notEqual(ink.getHex(),0xffffff);
  assert.equal(tracked[1].material.transparent,true);
  play({...input,gestureDisplay:'overlay'});
  assert.equal(tracked[1].visible,false);
  assert.equal(joints.visible,true);
  play({gestureEnabled:true,trackedHands:[{...trackedHands[0],landmarks:[]}]});
  assert.ok(tracked.every(m=>!m.parent!.visible),'drop incomplete camera frames');
  let disposals=0;
  for(const mesh of tracked)mesh.addEventListener('dispose',()=>disposals++);
  scene.root.userData.disposeGpu();
  assert.equal(disposals,4);
});

test('piano roll: avoid repeat buffers while paused, move only visible instances, recolor mutable notes',()=>{
  const {play,batch}=fixture();
  const notes=[{midi:60,at:1,duration:.75,velocity:.65,hand:'left' as const}];
  play({notes});
  const bars=batch('piano-roll');
  const v=bars.instanceMatrix.version,c=bars.instanceColor!.version;
  play({notes:[{...notes[0]}]});
  assert.equal(bars.instanceMatrix.version,v);
  assert.equal(bars.instanceColor!.version,c);
  play({notes,position:.5});
  assert.equal(bars.instanceMatrix.version,v+1);
  assert.equal(bars.instanceColor!.version,c);
  assert.deepEqual(bars.instanceMatrix.updateRanges,[{start:0,count:16}]);
  notes[0].velocity=.4;
  play({notes,position:.5});
  assert.equal(bars.instanceColor!.version,c+1);
  assert.equal(bars.instanceMatrix.version,v+1);
  assert.ok(bars.geometry.hasAttribute('color'),'velocity gradient');
  play({notes,position:2});
  assert.equal(bars.count,0);
});

test('piano hands: short rests prepare the following score note without triggering or changing keys',()=>{
  const {play,batch}=fixture();
  const notes=[{midi:61,at:.24,duration:.3,velocity:.6,hand:'right' as const}];
  play({held:[60],notes});
  const palm=batch('piano-fingers-right').parent!.children[0],start=palm.position.x;
  for(let frame=0;frame<11;frame++)play({notes,position:.05+frame/60});
  assert.ok(palm.parent!.visible&&palm.position.x>start);
  assert.equal(batch('piano-pressed').count,0);
  play({gestureEnabled:true,notes,position:.23});
  assert.equal(palm.parent!.visible,false);
});
