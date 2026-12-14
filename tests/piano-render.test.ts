import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createPianoScene} from '../src/vj/piano-scene.ts';
import type {PianoFrame} from '../src/piano-model.ts';
import type {Signal} from '../src/vj/scenes.ts';

function tick(scene:ReturnType<typeof createPianoScene>, piano:Partial<PianoFrame>={}, dt=1/60) {
  scene.update({time:1,dt,rms:0,melody:0,piano:{
    notes:[], position:0, held:[], low:21, high:108, theme:'aurora', hands:true,...piano
  }} as Signal);
}
function batch(scene:ReturnType<typeof createPianoScene>,name:string) {
  const obj=scene.root.getObjectByName(name);
  assert.ok(obj instanceof T.InstancedMesh,name+' should render in one batch');
  return obj;
}
function matrix(mesh:T.InstancedMesh,index:number){
  const m=new T.Matrix4();
  mesh.getMatrixAt(index,m);
  assert.ok(m.elements.every(Number.isFinite));
  return m;
}
test('piano: all 88 keys and 192 bars use at most four batches, preserving hand colors and range changes',()=>{
  const scene=createPianoScene();
  const notes=Array.from({length:192},(_,i)=>({midi:21+i%88,at:i/100,duration:.4,velocity:.85,hand:i%2?'right' as const:'left' as const}));
  tick(scene,{notes,held:[21,22,108]});
  const white=batch(scene,'piano-white'),black=batch(scene,'piano-black'),lit=batch(scene,'piano-pressed'),roll=batch(scene,'piano-roll');
  assert.deepEqual([white.count,black.count,lit.count,roll.count],[50,35,3,192]);
  const left=new T.Color(),right=new T.Color();
  roll.getColorAt(0,left); roll.getColorAt(1,right);
  assert.ok(!left.equals(right));
  for(const mesh of [white,black,lit,roll]){
    assert.ok(mesh.layers.isEnabled(1));
    for(let i=0;i<mesh.count;i++)matrix(mesh,i);
  }
  tick(scene,{low:60,high:71});
  assert.deepEqual([white.count,black.count,lit.count,roll.count],[7,5,0,0]);
  const version=white.instanceMatrix.version;
  tick(scene,{low:60,high:71});
  assert.equal(white.instanceMatrix.version,version,'idle keyboard should not upload again');
  let disposed=0;
  for(const mesh of [white,black,lit,roll])mesh.addEventListener('dispose',()=>disposed++);
  scene.root.userData.disposeGpu();
  assert.equal(disposed,4);
});

test('piano: keys pivot at the back and return gradually, without frame-rate dependence',()=>{
  const a=createPianoScene(), b=createPianoScene();
  tick(a,{held:[60]},1/30);
  for(let i=0;i<2;i++)tick(b,{held:[60]});
  const ma=matrix(batch(a,'piano-pressed'),0), mb=matrix(batch(b,'piano-pressed'),0);
  assert.deepEqual(ma.elements,mb.elements);
  const front=(m:T.Matrix4)=>new T.Vector3(0,.5,.5).applyMatrix4(m).y;
  assert.ok(front(ma)<new T.Vector3(0,.5,-.5).applyMatrix4(ma).y);
  tick(a);
  const recovered=front(matrix(batch(a,'piano-white'),23)); // C4
  assert.ok(recovered>front(ma)&&recovered<.11);
});

test('piano: generated fingers stay articulated across short rests; never impersonate tracking',()=>{
  const scene=createPianoScene();
  tick(scene,{held:[48,52,55,60,61,64]});
  for(const hand of ['left','right']){
    const joints=batch(scene,'piano-fingers-'+hand);
    assert.ok(joints.parent!.visible);
    assert.equal(joints.count,15);
    for(let i=0;i<joints.count;i++)matrix(joints,i);
  }
  tick(scene);
  const right=batch(scene,'piano-fingers-right');
  assert.ok(right.parent!.visible,'do not blink between neighboring notes');
  tick(scene,{held:[61],gestureEnabled:true});
  assert.ok(!right.parent!.visible);
  tick(scene,{held:[60],hands:false});
  assert.ok(!right.parent!.visible);
  tick(scene,{held:[60]});
  for(let i=0;i<20;i++)tick(scene);
  assert.ok(!right.parent!.visible,'release after a long rest');
});
