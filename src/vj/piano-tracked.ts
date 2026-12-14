import * as T from 'three';
import {cameraToPiano,fingerTips,handEdges} from '../gesture-piano.ts';
import type {PianoFrame} from '../piano-model.ts';
import {keySurface,type RenderKey} from './piano-keybed.ts';

// Keep the 21 detector landmarks and their original links. This is the camera
// path, not the generated fingering path. One joint batch and one bone batch
// per hand replace the per-landmark draws; the line and palm remain optional.
export function createTrackedHand(side:'left'|'right'){
  const group=new T.Group();
  const tint=new T.Color(side==='left'?0x5af2df:0xffca78),white=new T.Color(0xffffff);
  const solid=new T.MeshStandardMaterial({color:tint,roughness:.6});
  const ghost=new T.MeshStandardMaterial({color:tint,transparent:true,opacity:.45,depthWrite:false,roughness:.65});
  const palm=new T.Mesh(new T.SphereGeometry(1,16,10),solid);
  const joints=new T.InstancedMesh(new T.SphereGeometry(.075,10,8),new T.MeshBasicMaterial({depthTest:false}),21);
  const bones=new T.InstancedMesh(new T.CylinderGeometry(.075,.09,1,10),solid,handEdges.length);
  const edges=new T.BufferAttribute(new Float32Array(handEdges.length*6),3).setUsage(T.DynamicDrawUsage);
  const line=new T.LineSegments(new T.BufferGeometry().setAttribute('position',edges),new T.LineBasicMaterial({color:tint,depthTest:false}));
  joints.name='piano-joints-'+side;
  bones.name='piano-bones-'+side;
  line.renderOrder=8;
  joints.renderOrder=9;
  joints.frustumCulled=bones.frustumCulled=line.frustumCulled=false;
  joints.instanceMatrix.setUsage(T.DynamicDrawUsage);
  bones.instanceMatrix.setUsage(T.DynamicDrawUsage);
  for(let i=0;i<21;i++)joints.setColorAt(i,tint);
  joints.instanceColor!.setUsage(T.DynamicDrawUsage);
  group.add(line,palm,bones,joints);
  group.visible=false;

  const positions=Array.from({length:21},()=>new T.Vector3());
  const pinchId='hand'+side;
  const fingerIds=fingerTips.map((_,i)=>pinchId+':'+i);
  let linesDirty=true,bonesDirty=true;
  const jointScale:number[]=Array.from({length:21},(_,i)=>(fingerTips as readonly number[]).includes(i)?1.25:1);
  const axis=new T.Vector3(0,1,0),delta=new T.Vector3(),transform=new T.Object3D();
  const x=new T.Vector3(),y=new T.Vector3(),z=new T.Vector3(),matrix=new T.Matrix4();

  function update(p:PianoFrame|undefined,keys:ReadonlyMap<number,RenderKey>){
    const hand=p?.trackedHands?.find(h=>h.id===side);
    group.visible=false;
    if(!hand||hand.landmarks.length!==21)return;
    const s=p?.gestureSettings;
    for(let i=0;i<21;i++){
      const v=hand.landmarks[i];
      if(!v||!Number.isFinite(v.x)||!Number.isFinite(v.y)||!Number.isFinite(v.z))return;
      const uv=s?cameraToPiano(v.x,v.y,s):null;
      positions[i].set(((uv?.x??v.x)-.5)*8,.33+T.MathUtils.clamp(-v.z*4,-.12,1),1.33+(uv?.y??v.y)*1.6);
    }

    group.visible=true;
    const translucent=p?.gestureDisplay==='ghost';
    line.visible=p?.gestureDisplay!=='solid';
    palm.visible=bones.visible=translucent||!line.visible;
    const pinch=p?.gesturePressed?.includes(pinchId);
    for(const [finger,tip] of fingerTips.entries()){
      // Pinch uses a single hand ID; the index finger selects the pitch.
      // In desk/air modes each of the five fingers has its own source ID.
      const id=finger===1&&pinch?pinchId:fingerIds[finger];
      const pressed=p?.gesturePressed?.includes(id);
      const size=pressed?1.8:1.25;
      if(jointScale[tip]!==size){
        jointScale[tip]=size;
        joints.setColorAt(tip,pressed?white:tint);
        joints.instanceColor!.needsUpdate=true;
      }
      const contact=p?.gestureContacts?.find(c=>c.id===id);
      const key=contact&&keys.get(contact.midi);
      if(key){
        const v=positions[tip];
        v.x=key.x;
        v.z=T.MathUtils.clamp(v.z,key.z-.4,key.z+.4);
        v.y=keySurface(key,v.z)+.035;
      }
    }

    // Render frames can outnumber camera frames. Compare *projected* values
    // after snapping tips, since the key can move under an unchanged hand.
    // A fresh object is not necessarily a new pose, nor is a reused object
    // necessarily unchanged. Defer work on hidden layers until shown.
    let changed=false;
    for(let i=0;i<21;i++){
      const r=jointScale[i],v=positions[i],offset=i*16,a=joints.instanceMatrix.array;
      if(a[offset]===Math.fround(r)&&a[offset+12]===Math.fround(v.x)
        &&a[offset+13]===Math.fround(v.y)&&a[offset+14]===Math.fround(v.z))continue;
      joints.setMatrixAt(i,matrix.makeScale(r,r,r).setPosition(v));
      changed=true;
    }
    if(changed){
      joints.instanceMatrix.needsUpdate=true;
      linesDirty=bonesDirty=true;
    }
    if(line.visible&&linesDirty){
      let i=0;
      for(const [a,b] of handEdges){
        const from=positions[a],to=positions[b];
        edges.setXYZ(i++,from.x,from.y,from.z);
        edges.setXYZ(i++,to.x,to.y,to.z);
      }
      edges.needsUpdate=true;
      linesDirty=false;
    }

    if(!palm.visible)return;
    bones.material=palm.material=translucent?ghost:solid;
    if(!bonesDirty)return;
    bonesDirty=false;
    palm.position.copy(positions[0]).add(positions[5]).add(positions[9]).add(positions[13]).add(positions[17]).multiplyScalar(.2);
    x.subVectors(positions[17],positions[5]);
    z.subVectors(positions[9],positions[0]);
    palm.scale.set(Math.max(.12,x.length()*.65),.12,Math.max(.15,z.length()*.65));
    if(z.lengthSq()>.0001){
      z.normalize();
      y.crossVectors(z,x);
      if(y.lengthSq()>1e-8){
        y.normalize();
        x.crossVectors(y,z);
        palm.quaternion.setFromRotationMatrix(matrix.makeBasis(x,y,z));
      }
    }
    for(let n=0;n<handEdges.length;n++){
      const [a,b]=handEdges[n],r=n<5?1.15:.85;
      delta.subVectors(positions[b],positions[a]);
      transform.position.copy(positions[a]).addScaledVector(delta,.5);
      transform.scale.set(r,Math.max(.001,delta.length()),r);
      transform.quaternion.setFromUnitVectors(axis,delta.normalize());
      transform.updateMatrix();
      bones.setMatrixAt(n,transform.matrix);
    }
    bones.instanceMatrix.needsUpdate=true;
  }
  return {group,update,dispose(){
    joints.dispose();
    bones.dispose();
    // disposeScene traverses only the material currently mounted on the mesh.
    (palm.material===solid?ghost:solid).dispose();
  }};
}
