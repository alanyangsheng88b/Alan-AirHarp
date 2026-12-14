import * as T from 'three';
import type {PianoFrame} from '../piano-model.ts';
import type {RenderKey} from './piano-keybed.ts';
import {createPianoPose} from './piano-pose.ts';
import {palmSurface,fingerSurface,playingSkin} from './piano-hand-surface.ts';

// Illustrative score-driven hands, never used in place of a tracked hand.
export function createPlayingHand(side:'left'|'right'){
  const pose=createPianoPose(side);
  const group=new T.Group();
  const skin=playingSkin(side);
  const palm=new T.Mesh(palmSurface(side),skin);
  palm.name='piano-palm-'+side;
  const {geo,basis}=fingerSurface();
  const fingers=new T.InstancedMesh(geo,skin,15);
  const neutral=new T.Color(0xffffff);
  const reflection=side==='left'?new T.Color(.64,1.48,2.35):new T.Color(1.16,.78,2.6);
  const lit=Array<boolean>(5).fill(false);
  for(let i=0;i<15;i++)fingers.setColorAt(i,neutral);
  fingers.instanceColor!.setUsage(T.DynamicDrawUsage);
  fingers.name='piano-fingers-'+side;
  fingers.instanceMatrix.setUsage(T.DynamicDrawUsage);
  fingers.frustumCulled=false;
  group.add(palm,fingers);
  group.visible=false;

  const anchor=new T.Vector3(),tangent=new T.Vector3(),across=new T.Vector3(),dorsal=new T.Vector3();
  const dir=new T.Vector3(),mid=new T.Vector3(),axis=new T.Vector3();
  const matrix=new T.Matrix4(),up=new T.Vector3(0,1,0);
  const corners=[anchor,pose.digits[0].knuckle,pose.digits[0].joint,pose.digits[0].tip];
  const cross=corners.map(()=>new T.Vector3()),back=corners.map(()=>new T.Vector3());
  const attrs=Object.values(basis);
  // Per-joint boundary frames keep adjoining strips joined as the finger
  // curls. A slightly rotated thumb nail follows the inner side of the hand.
  function segment(index:number,k:number){
    const a=corners[k],b=corners[k+1];
    dir.subVectors(b,a);
    mid.copy(a).lerp(b,.5);
    axis.copy(dir).normalize();
    across.crossVectors(axis,up);
    if(across.lengthSq()<.0001)across.set(1,0,0);
    across.normalize();
    dorsal.crossVectors(across,axis);
    matrix.makeBasis(across,dir,dorsal).setPosition(mid);
    fingers.setMatrixAt(index,matrix);
    basis.right0.setXYZ(index,cross[k].x,cross[k].y,cross[k].z);
    basis.right1.setXYZ(index,cross[k+1].x,cross[k+1].y,cross[k+1].z);
    basis.back0.setXYZ(index,back[k].x,back[k].y,back[k].z);
    basis.back1.setXYZ(index,back[k+1].x,back[k+1].y,back[k+1].z);
  }
  const sizes=[1.15,1,.985,.93,.82];
  const taper=[.87,.96,.82,.72];
  function update(p:PianoFrame|undefined,held:ReadonlySet<number>,keys:ReadonlyMap<number,RenderKey>,width:number,dt:number){
    if(!pose.update(p,held,keys,width,dt)){group.visible=false;return;}
    group.visible=true;
    const {center,span,palmY,centerZ,roll,r,digits}=pose;
    palm.position.set(center,palmY,centerZ);
    palm.rotation.z=roll;
    palm.scale.set(span,.098+r*.35,1);
    for(let i=0;i<5;i++){
      const finger=side==='right'?i:4-i;
      const {base,knuckle,joint,tip,key}=digits[i];
      if(lit[i]!==!!key){
        lit[i]=!!key;
        fingers.setColorAt(3*i+2,key?reflection:neutral);
        fingers.instanceColor!.needsUpdate=true;
      }
      // Bury the open end of the proximal strip inside the metacarpal
      // volume, even when an outer finger reaches sideways for a chord.
      anchor.copy(base);
      anchor.x+=(center-anchor.x)*.21;
      anchor.y+=(palmY-anchor.y)*.46;
      anchor.z=centerZ-.018;
      corners[1]=knuckle;corners[2]=joint;corners[3]=tip;
      for(let j=0;j<4;j++){
        tangent.subVectors(corners[Math.min(3,j+1)],corners[Math.max(0,j-1)]).normalize();
        // Project the hand's transverse axis onto each joint plane. Keep a
        // stable fallback for spread chords where a finger points sideways.
        across.set(1,0,0).addScaledVector(tangent,-tangent.x);
        if(across.lengthSq()<.02)across.crossVectors(tangent,up);
        across.normalize();
        if(finger===0)across.applyAxisAngle(tangent,side==='right'?.70:-.70);
        const radius=r*taper[j]*(j===3?1:sizes[finger]);
        cross[j].copy(across).multiplyScalar(radius);
        back[j].crossVectors(across,tangent).multiplyScalar(radius);
      }
      for(let k=0;k<3;k++)segment(3*i+k,k);
    }
    for(const attr of attrs)attr.needsUpdate=true;
    fingers.instanceMatrix.needsUpdate=true;
  }
  return {group,update,dispose(){fingers.dispose();}};
}
