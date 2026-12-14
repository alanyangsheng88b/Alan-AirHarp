import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {pianoKeys,type PianoFrame} from '../piano-model.ts';

export type RenderKey = {
  x:number; z:number; black:boolean; travel:number; down:boolean;
};
const hinge=(key:RenderKey)=>key.black ? 1.365 : 1.33;
const angle=(key:RenderKey)=>key.travel*(key.black ? .062 : .048);

// The key pivots around its rear top edge. Project both modelled and tracked
// fingertips onto that same tilted surface, not the key's unpressed center.
export function keySurface(key:RenderKey,z:number) {
  return (key.black ? .32 : .11) - Math.tan(angle(key))*(z-hinge(key));
}

function instances(name:string,geometry:T.BufferGeometry,material:T.Material,count:number) {
  const batch=new T.InstancedMesh(geometry,material,count);
  batch.name=name;
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  // Keys may be added and moved after the first frame; do not cull using
  // the initial, potentially empty, bounding sphere.
  batch.frustumCulled=false;
  batch.count=0;
  return batch;
}

export function createKeybed(){
  const keyboard=new T.Group(), keys=new Map<number,RenderKey>();
  const ivory=new T.MeshStandardMaterial({color:0xe6eff0,roughness:.29});
  const ebony=new T.MeshStandardMaterial({color:0x131a24,roughness:.24});
  const active=new T.MeshStandardMaterial({color:0xb6ffee,emissive:0x50ffe0,emissiveIntensity:.32});
  const shape=new RoundedBoxGeometry(1,1,1,1,.026);
  const white=instances('piano-white',shape,ivory,52);
  const black=instances('piano-black',shape,ebony,36);
  const pressed=instances('piano-pressed',shape,active,88);
  keyboard.add(white,black,pressed);

  const left=new T.Color(0x67f0db),right=new T.Color(0xffd196);
  const color=new T.Color(), transform=new T.Object3D();
  const roll=instances('piano-roll',new T.BoxGeometry(.8,.06,1),new T.MeshBasicMaterial(),192);
  roll.setColorAt(0,left);
  roll.instanceColor!.setUsage(T.DynamicDrawUsage);

  let low=0,high=0,width=0;
  function update(p:PianoFrame|undefined,held:ReadonlySet<number>,dt:number){
    let dirty=low!==(p?.low??48)||high!==(p?.high??83);
    if(dirty){
      low=p?.low??48;
      high=p?.high??83;
      keys.clear();
      const layout=pianoKeys(low,high);
      width=8/Math.max(1,layout.white);
      for(const k of layout.keys){
        keys.set(k.midi,{x:(k.x-(layout.white-1)/2)*width,z:k.black?1.84:2.13,black:k.black,travel:0,down:false});
      }
    }

    for(const [midi,key] of keys){
      const down=held.has(midi),target=down?1:0;
      if(key.down===down && key.travel===target)continue;
      key.down=down;
      dirty=true;
      key.travel+=(target-key.travel)*(1-Math.exp(-dt*(down?75:38)));
      if(Math.abs(key.travel-target)<.002)key.travel=target;
    }
    if(dirty){
      white.count=black.count=pressed.count=0;
      for(const key of keys.values()){
        const mesh=key.down?pressed:key.black?black:white;
        const depth=key.black?.95:1.6,height=key.black?.32:.22;
        const a=angle(key),s=Math.sin(a),c=Math.cos(a);
        transform.rotation.x=a;
        transform.position.set(key.x,(key.black?.32:.11)-(c*height+s*depth)/2,hinge(key)+(c*depth-s*height)/2);
        transform.scale.set(width*(key.black?.6:.96),height,depth);
        transform.updateMatrix();
        mesh.setMatrixAt(mesh.count++,transform.matrix);
      }
      for(const mesh of [white,black,pressed])if(mesh.count)mesh.instanceMatrix.needsUpdate=true;
    }

    transform.rotation.x=0;
    roll.count=0;
    if(!p)return;
    for(const n of p.notes){
      if(roll.count>=192)break;
      const key=keys.get(n.midi);
      if(!key)continue;
      const start=Math.max(0,n.at-p.position),end=Math.min(4,n.at+n.duration-p.position);
      if(end<=0||start>3.8)continue;
      transform.scale.set(width*(key.black?.65:.92),1,Math.max(.05,(end-start)*1.6));
      transform.position.set(key.x,.24,1.37-(start+end)*.8);
      transform.updateMatrix();
      roll.setMatrixAt(roll.count,transform.matrix);
      roll.setColorAt(roll.count++,color.copy(n.hand==='left'?left:right).multiplyScalar(.55+.6*n.velocity));
    }
    if(roll.count){
      roll.instanceMatrix.needsUpdate=true;
      roll.instanceColor!.needsUpdate=true;
    }
  }
  return {keyboard,roll,keys,update,get width(){return width;},dispose(){
    for(const batch of [white,black,pressed,roll])batch.dispose();
    // Shared geometries and materials are released by disposeScene traversal.
  }};
}
