import * as T from 'three';
import type {PianoFrame} from '../piano-model.ts';
import {keySurface,type RenderKey} from './piano-keybed.ts';

// Fuller knuckles, a tapered wrist and a thumb mound. Keep the gradient on
// the palm itself instead of adding wrist meshes or shadow passes.
function palmShape(side:'left'|'right'){
  const geo=new T.SphereGeometry(1,24,14);
  const points=geo.getAttribute('position');
  const color=new T.BufferAttribute(new Float32Array(points.count*3),3);
  const sign=side==='right'?-1:1;
  for(let i=0;i<points.count;i++){
    const x=points.getX(i),y=points.getY(i),z=points.getZ(i);
    const thumb=Math.max(0,x*sign)*Math.max(0,1-Math.abs(z+.12)*1.8);
    points.setXYZ(i,x*(1-z*.22)+sign*.12*thumb,y*(1+thumb*.14),Math.sign(z)*Math.abs(z)**.74);
    const shade=.88+.08*y-.13*z;
    color.setXYZ(i,shade,shade*(.94-.09*thumb),shade*(.9-.12*thumb));
  }
  geo.setAttribute('color',color);
  geo.computeVertexNormals();
  return geo;
}

// An illustrative hand, not a motion capture or a prediction of real fingering.
// Keep each finger connected to the palm, even during a note/range change.
export function createPlayingHand(side:'left'|'right'){
  const group=new T.Group();
  const rim=side==='left'?0x3a9aff:0xad4cff;
  const skin=new T.MeshStandardMaterial({color:0xedb9a9,roughness:.54,emissive:rim,emissiveIntensity:.085});
  const palmSkin=skin.clone();
  palmSkin.vertexColors=true;
  const palm=new T.Mesh(palmShape(side),palmSkin);
  const phalanx=new T.CapsuleGeometry(1,4,3,10);
  const vertices=phalanx.getAttribute('position');
  for(let i=0;i<vertices.count;i++){
    const taper=1-.04*vertices.getY(i);
    vertices.setXYZ(i,vertices.getX(i)*taper,vertices.getY(i),vertices.getZ(i)*taper);
  }
  phalanx.computeVertexNormals();
  const fingers=new T.InstancedMesh(phalanx,skin,15);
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

  const targets:(RenderKey|undefined)[]=Array(5);
  const tips=Array.from({length:5},()=>new T.Vector3());
  const base=new T.Vector3(),knuckle=new T.Vector3(),joint=new T.Vector3(),target=new T.Vector3();
  const axis=new T.Vector3(0,1,0),dir=new T.Vector3(),transform=new T.Object3D();
  let rest=0,center=0,span=0,previousWidth=0,previousTime=0;
  const notes:RenderKey[]=[];
  const lengths=[.25,.48,.53,.46,.33];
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
    const advancing=p.position>previousTime&&p.position-previousTime<.25;
    previousTime=p.position;
    let ready:RenderKey|undefined;
    notes.length=0;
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
      // Move an already active hand towards an imminent note during a short
      // scored rest. Never press a key early or invent an idle camera hand.
      if(advancing&&rest<=.32&&group.visible){
        const next=p.notes.find(n=>n.hand===side&&n.at>p.position&&n.at-p.position<=.22&&keys.has(n.midi));
        if(next)ready=keys.get(next.midi);
      }
      if(!group.visible||(rest>.16&&!ready)||width!==previousWidth){
        group.visible=false;
        return;
      }
    }

    const desired=notes.length?(notes[0].x+notes[notes.length-1].x)*.5:(ready?.x??center);
    const spread=notes.length>1?notes[notes.length-1].x-notes[0].x:0;
    // Give wide voicings a wider palm, rather than stretching thin fingers
    // all the way across the active span when zoomed into a short keyboard.
    const radius=Math.min(.84,Math.max(.29,Math.min(width, .46)*1.1)+spread*.12);
    const reset=!group.visible||previousWidth!==width||(!ready&&Math.abs(desired-center)>1.35);
    const ease=reset?1:1-Math.exp(-dt*25);
    center+=(desired-center)*ease;
    span+=(radius-span)*ease;
    previousWidth=width;
    group.visible=true;
    const lift=ready?.065*Math.sin(Math.min(rest/.32,1)*Math.PI):rest*.4;
    palm.position.set(center,.55+lift,3.08);
    palm.rotation.z=T.MathUtils.clamp((center-desired)*.12,-.1,.1);
    palm.scale.set(span,.125,.27);
    const r=Math.min(.098,span*.19);
    for(let i=0;i<5;i++){
      const finger=side==='right'?i:4-i, key=targets[i];
      const thumb=finger===0, extension=lengths[finger];
      if(lit[i]!==!!key){
        lit[i]=!!key;
        fingers.setColorAt(3*i+2,key?reflection:neutral);
        fingers.instanceColor!.needsUpdate=true;
      }
      const offset=(i-2)*span*.38;
      base.set(center+offset,palm.position.y-(thumb?.055:0),3.02-Math.sqrt(1-(offset/span)**2)*.13);
      if(key){
        const z=key.black?2.08:2.56;
        target.set(key.x,keySurface(key,z)+r*.72,z);
      }else{
        target.set(center+offset*1.32,.37+lift*1.2,3.02-extension);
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
