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

  const incoming=new T.Vector3(),outgoing=new T.Vector3();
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
  const sizes=[1.13,.98,1,.92,.82];
  const taper=[.79,.985,.82,.72];
  function update(p:PianoFrame|undefined,held:ReadonlySet<number>,keys:ReadonlyMap<number,RenderKey>,width:number,dt:number){
    if(!pose.update(p,held,keys,width,dt)){group.visible=false;return;}
    group.visible=true;
    const {center,span,palmY,centerZ,roll,r,digits}=pose;
    palm.position.set(center,palmY,centerZ);
    palm.rotation.z=roll;
    palm.scale.set(span,.102+r*.42,1);
    // Follow the thumb in the palm's local coordinates. Fold the web in
    // when opposing the index finger; never displace the thumb pad itself.
    const sign=side==='right'?1:-1;
    const thumb=digits[side==='right'?0:4];
    const reach=(center-thumb.knuckle.x)*sign/span;
    skin.uniforms.webOffset.value.set(
      -sign*T.MathUtils.clamp((reach-1.15)*.32,-.078,.085),
      T.MathUtils.clamp((thumb.knuckle.z-centerZ+.17)*.35,-.06,.026)
    );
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
      anchor.x+=(center-anchor.x)*(finger===0?.20:.105);
      anchor.y+=(palmY-anchor.y)*.53;
      anchor.z=centerZ+(finger===0?.112:-.044);
      corners[1]=knuckle;corners[2]=joint;corners[3]=tip;
      for(let j=0;j<4;j++){
        // Bisect the incoming and outgoing directions, independently of
        // segment length. Transport the transverse frame along the curve;
        // projecting the X axis afresh at each joint can flip a wide chord.
        incoming.subVectors(corners[j],corners[Math.max(0,j-1)]).normalize();
        outgoing.subVectors(corners[Math.min(3,j+1)],corners[j]).normalize();
        tangent.addVectors(incoming,outgoing);
        if(tangent.lengthSq()<1e-6)tangent.copy(incoming);
        tangent.normalize();
        if(j===0)across.set(1,0,0);
        across.addScaledVector(tangent,-across.dot(tangent));
        if(across.lengthSq()<.002)across.crossVectors(tangent,up);
        if(across.lengthSq()<.002)across.set(1,0,0);
        across.normalize();
        if(j===0&&finger===0)across.applyAxisAngle(tangent,sign*.46);
        const radius=r*taper[j]*(j===3?1:sizes[finger]);
        cross[j].copy(across).multiplyScalar(radius);
        back[j].crossVectors(across,tangent).multiplyScalar(radius*(j===3?1:j===0?.86:.94));
      }
      for(let k=0;k<3;k++)segment(3*i+k,k);
    }
    for(const attr of attrs)attr.needsUpdate=true;
    fingers.instanceMatrix.needsUpdate=true;
  }
  return {group,update,dispose(){fingers.dispose();}};
}
