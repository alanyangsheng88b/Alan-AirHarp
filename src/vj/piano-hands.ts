import * as T from 'three';
import type {PianoFrame} from '../piano-model.ts';
import {keySurface,type RenderKey} from './piano-keybed.ts';

// An illustrative hand, not a motion capture or a prediction of real fingering.
// Keep each finger connected to the palm, even during a note/range change.
export function createPlayingHand(side:'left'|'right'){
  const group=new T.Group();
  const skin=new T.MeshStandardMaterial({color:0xdab095,roughness:.63});
  const palm=new T.Mesh(new T.SphereGeometry(1,18,12),skin);
  const fingers=new T.InstancedMesh(new T.CapsuleGeometry(1,4,3,9),skin,15);
  fingers.name='piano-fingers-'+side;
  fingers.instanceMatrix.setUsage(T.DynamicDrawUsage);
  fingers.frustumCulled=false;
  group.add(palm,fingers);
  group.visible=false;

  const targets:(RenderKey|undefined)[]=Array(5);
  const tips=Array.from({length:5},()=>new T.Vector3());
  const base=new T.Vector3(),knuckle=new T.Vector3(),joint=new T.Vector3(),target=new T.Vector3();
  const axis=new T.Vector3(0,1,0),dir=new T.Vector3(),transform=new T.Object3D();
  let rest=0,center=0,span=0,previousWidth=0;
  function segment(i:number,a:T.Vector3,b:T.Vector3,r:number){
    dir.subVectors(b,a);
    const length=Math.max(.001,dir.length());
    transform.position.copy(a).lerp(b,.5);
    transform.quaternion.setFromUnitVectors(axis,dir.normalize());
    transform.scale.set(r,length*.21,r);
    transform.updateMatrix();
    fingers.setMatrixAt(i,transform.matrix);
  }
  function update(p:PianoFrame|undefined,held:ReadonlySet<number>,keys:ReadonlyMap<number,RenderKey>,width:number,dt:number){
    if(!p?.hands||p.gestureEnabled||p.trackedHands?.some(h=>h.id===side)){
      group.visible=false;
      return;
    }
    const notes:RenderKey[]=[];
    for(const midi of held){
      if(p.activeHands?!p.activeHands.some(n=>n.hand===side&&n.midi===midi):(midi<60)!==(side==='left'))continue;
      const key=keys.get(midi);
      if(key)notes.push(key);
    }
    notes.sort((a,b)=>a.x-b.x);
    targets.fill(undefined);
    if(notes.length){
      rest=0;
      const n=Math.min(5,notes.length);
      for(let i=0;i<n;i++){
        // Match the score's center finger for a single note, spread chords
        // from the outside in. Extra notes remain highlighted on the keys.
        const fraction=n===1?.5:i/(n-1);
        targets[Math.round(fraction*4)]=notes[Math.round(fraction*(notes.length-1))];
      }
    }else{
      rest+=dt;
      if(!group.visible||rest>.16||width!==previousWidth){
        group.visible=false;
        return;
      }
    }

    const desired=notes.length?(notes[0].x+notes[notes.length-1].x)*.5:center;
    const spread=notes.length>1?notes[notes.length-1].x-notes[0].x:0;
    const radius=Math.min(.51,Math.max(.29,width*1.1)+spread*.055);
    const reset=!group.visible||previousWidth!==width||Math.abs(desired-center)>1.35;
    const ease=reset?1:1-Math.exp(-dt*25);
    center+=(desired-center)*ease;
    span+=(radius-span)*ease;
    previousWidth=width;
    group.visible=true;
    palm.position.set(center,.55+rest*.4,3.08);
    palm.scale.set(span,.125,.27);
    const r=Math.min(.072,span*.175);
    for(let i=0;i<5;i++){
      const finger=side==='right'?i:4-i, key=targets[i];
      const thumb=finger===0, extension=[.25,.48,.53,.46,.33][finger];
      const offset=(i-2)*span*.38;
      base.set(center+offset,palm.position.y-(thumb?.055:0),3.02-Math.sqrt(1-(offset/span)**2)*.13);
      if(key){
        const z=key.black?2.08:2.56;
        target.set(key.x,keySurface(key,z)+r*.72,z);
      }else{
        target.set(center+offset*1.32,.37+rest*.5,3.02-extension);
      }
      const tip=tips[i];
      tip.lerp(target,reset?1:1-Math.exp(-dt*(key?95:24)));
      knuckle.copy(base).lerp(tip,.42);
      joint.copy(base).lerp(tip,.76);
      knuckle.y+=thumb?.026:.092;
      joint.y+=thumb?.022:.062;
      joint.z-=.045;
      segment(3*i,base,knuckle,r*1.08);
      segment(3*i+1,knuckle,joint,r);
      segment(3*i+2,joint,tip,r*.87);
    }
    fingers.instanceMatrix.needsUpdate=true;
  }
  return {group,update,dispose(){fingers.dispose();}};
}
