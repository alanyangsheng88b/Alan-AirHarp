import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {cutCrystal,buildCity,buildClockwork} from '../src/vj/visual-geometry.ts';
import {createCrystalStage} from '../src/vj/crystal-stage.ts';
import type {Signal} from '../src/vj/scenes.ts';

const signal=(values:Partial<Signal>={})=>({
  time:1,dt:1/60,gpuQuality:1,reduced:false,beat:0,downbeat:0,power:1,
  bass:0,snare:0,hat:0,low:0,mid:0,high:0,kick:0,melody:0,onset:0,...values,
}) as Signal;

// The cut surfaces deliberately split flat normals. Check the geometric
// seams by coordinates rather than assuming an indexed vertex layout.
function assertClosed(shape:T.BufferGeometry){
  const p=shape.getAttribute('position'),n=shape.getAttribute('normal');
  const edges=new Map<string,number>();
  const coord=(i:number)=>[p.getX(i),p.getY(i),p.getZ(i)].join(',');
  const vector=new T.Vector3();
  let volume=0;
  for(let i=0;i<p.count;i+=3){
    const a=new T.Vector3().fromBufferAttribute(p,i);
    const b=new T.Vector3().fromBufferAttribute(p,i+1);
    const c=new T.Vector3().fromBufferAttribute(p,i+2);
    volume+=a.dot(b.cross(c));
    for(let j=0;j<3;j++){
      assert.ok(Math.abs(vector.fromBufferAttribute(n,i+j).lengthSq()-1)<1e-5);
      const edge=coord(i+j)+'/'+coord(i+(j+1)%3);
      edges.set(edge,(edges.get(edge)??0)+1);
    }
  }
  assert.ok(volume>0,'outward winding');
  for(const [edge,count] of edges){
    assert.equal(count,1,'duplicate triangle edge');
    assert.ok(edges.has(edge.split('/').reverse().join('/')),'open seam');
  }
}

test('crystal: sealed facets and tips; all 100 shards still move in one draw',()=>{
  for(const shard of [false,true])assertClosed(cutCrystal(shard));
  const scene=createCrystalStage();
  const dust=scene.root.children.find(item=>item instanceof T.Points);
  const shards=scene.root.children.find(item=>item instanceof T.InstancedMesh);
  assert.ok(dust instanceof T.Points&&shards instanceof T.InstancedMesh);
  assert.equal(shards.count,100);
  scene.update(signal());
  const start=shards.instanceMatrix.array.slice(0,16);
  scene.update(signal({snare:1,reduced:true}));
  assert.notDeepEqual(shards.instanceMatrix.array.slice(0,16),start);
  assert.equal(dust.geometry.drawRange.count,3000);
  scene.root.userData.disposeGpu();
});

test('clockwork: four closed rotors counter-rotate; light tier omits only fasteners',()=>{
  const root=new T.Group();
  const update=buildClockwork(root,[0x49d9ff,0xa27aff,0xff7a48,0x99f6dd]);
  update(signal({beat:1}),.7,.3);
  let released=0;
  const fasteners:T.InstancedMesh[]=[];
  for(let i=0;i<4;i++){
    const shell=root.getObjectByName('vj-gear-'+i);
    assert.ok(shell instanceof T.Mesh);
    assertClosed(shell.geometry);
    const assembly=shell.parent!;
    assert.equal(Math.sign(assembly.rotation.z),i%2?-1:1);
    const pins=assembly.children.find(item=>item instanceof T.InstancedMesh);
    assert.ok(pins instanceof T.InstancedMesh&&pins.visible&&pins.count===28);
    pins.addEventListener('dispose',()=>released++);
    fasteners.push(pins);
  }
  update(signal({gpuQuality:.65}),.2,.1);
  assert.ok(fasteners.every(item=>!item.visible));
  root.userData.disposeGpu();
  assert.equal(released,4);
});

test('city: all 196 animated columns keep the same base and attached lights at both detail levels',()=>{
  const root=new T.Group();
  const random=(i:number)=>i%13/13;
  const update=buildCity(root,random);
  const towers=root.getObjectByName('vj-city-towers'),lights=root.getObjectByName('vj-city-lights');
  assert.ok(towers instanceof T.InstancedMesh&&lights instanceof T.InstancedMesh);
  assert.equal(towers.count,196);
  assert.equal(towers.instanceMatrix,lights.instanceMatrix);
  for(const quality of [1,.8]){
    update(signal({mid:.6,snare:.8,gpuQuality:quality}),quality,.74);
    const a=towers.instanceMatrix.array;
    for(let i=0;i<196;i++){
      const h=.2+1.25*random(i)+2*quality*random(i+2)+.6*3*Math.abs(Math.sin(i))+.8*.7*(i%2);
      assert.ok(Math.abs(a[i*16+5]-h)<1e-6);
      assert.ok(Math.abs(a[i*16+13]-h/2+1.6)<1e-6);
    }
    const full=lights.geometry.getAttribute('position').count;
    assert.equal(lights.geometry.drawRange.count,quality===1?full:full/2);
  }
  root.userData.disposeGpu();
});
