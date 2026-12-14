import {Vector3} from 'three';
import type {PianoFrame} from '../piano-model.ts';
import {keySurface,type RenderKey} from './piano-keybed.ts';

const reach=[.25,.48,.53,.46,.33];
// All order-preserving choices of n fingers out of 5. Even for a triad
// there are only ten possibilities. Prepare once, outside the render loop.
const slots=Array.from({length:6},()=>[] as number[][]);
for(let mask=1;mask<32;mask++){
  const fingers=[0,1,2,3,4].filter(i=>mask&(1<<i));
  slots[fingers.length].push(fingers);
}

function digit(){
  return {base:new Vector3(),knuckle:new Vector3(),joint:new Vector3(),tip:new Vector3(),
    key:undefined as RenderKey|undefined};
}

// This is an illustrative pose, not an inferred fingering or a source of
// notes. A tracked hand always supersedes it. Coordinates are in keybed space.
export function createPianoPose(side:'left'|'right'){
  const digits=Array.from({length:5},digit);
  const pose={center:0,centerZ:3.38,palmY:.51,span:0,lift:0,roll:0,r:0,digits,update};
  const notes:RenderKey[]=[];
  const targets:(RenderKey|undefined)[]=Array(5);
  const hover=new Vector3();
  let rest=0,visible=false,previousWidth=0,previousTime=0;

  function assign(reset:boolean){
    targets.fill(undefined);
    const n=Math.min(5,notes.length);
    if(!n)return;
    // More than five simultaneous notes: keep the same evenly distributed
    // subset as the old renderer. The keybed still lights every held note.
    if(notes.length>5){
      for(let i=0;i<5;i++)targets[i]=notes[Math.round(i*(notes.length-1)/4)];
      return;
    }
    let overlap=false;
    if(!reset)for(const d of digits)if(d.key&&notes.includes(d.key))overlap=true;
    // A fresh chord matches the staff's outside-in finger order. While
    // building/releasing one, keep held fingertips pinned wherever possible
    // and prefer adjacent free digits to leave room for the next voice.
    let best=slots[n][0],score=-Infinity;
    for(const choice of slots[n]){
      let value=0;
      for(let j=0;j<n;j++){
        const i=choice[j];
        if(overlap&&digits[i].key===notes[j])value+=100;
        const ideal=n===1?2:Math.round(j*4/(n-1));
        value-=Math.abs(i-ideal);
        if(overlap&&j)value-=(i-choice[j-1]-1)*4;
      }
      if(value>score){best=choice;score=value;}
    }
    for(let i=0;i<n;i++)targets[best[i]]=notes[i];
  }

  function update(p:PianoFrame|undefined,held:ReadonlySet<number>,keys:ReadonlyMap<number,RenderKey>,width:number,dt:number){
    if(!p?.hands||p.gestureEnabled||p.trackedHands?.some(h=>h.id===side))return visible=false;
    const advancing=p.position>previousTime&&p.position-previousTime<.25;
    previousTime=p.position;
    notes.length=0;
    for(const midi of held){
      if(p.activeHands?!p.activeHands.some(n=>n.hand===side&&n.midi===midi):(midi<60)!==(side==='left'))continue;
      const key=keys.get(midi);
      if(key)notes.push(key);
    }
    notes.sort((a,b)=>a.x-b.x);
    let ready:RenderKey|undefined;
    if(notes.length)rest=0;
    else{
      rest+=dt;
      if(advancing&&rest<=.32&&visible){
        const next=p.notes.find(n=>n.hand===side&&n.at>p.position&&n.at-p.position<=.22&&keys.has(n.midi));
        if(next)ready=keys.get(next.midi);
      }
      if(!visible||(rest>.16&&!ready)||width!==previousWidth)return visible=false;
    }

    const spread=notes.length>1?notes[notes.length-1].x-notes[0].x:0;
    const radius=Math.min(.84,Math.max(.29,Math.min(width,.46)*1.1)+spread*.12);
    const reset=!visible||previousWidth!==width;
    assign(reset);
    let desired=ready?.x??pose.center;
    if(notes.length){
      let first=0,last=4;
      while(!targets[first])first++;
      while(!targets[last])last--;
      // On release, do not swing the palm back over a sustained outer finger.
      desired=notes[0].x+spread*.5-((first+last)*.5-2)*radius*.50;
    }
    const jump=reset||(!ready&&Math.abs(desired-pose.center)>1.35);
    const ease=jump?1:1-Math.exp(-dt*25);
    pose.center+=(desired-pose.center)*ease;
    pose.span+=(radius-pose.span)*ease;
    previousWidth=width;
    visible=true;
    const {center,span}=pose;
    const r=pose.r=Math.min(.098,span*.19);
    let weight=0,tilt=0;
    for(let i=0;i<5;i++){
      const press=targets[i]?.travel??0;
      weight+=press;
      tilt+=press*(i-2);
    }
    const count=Math.max(1,Math.min(notes.length,5));
    const recovery=ready?.065*Math.sin(Math.min(rest/.32,1)*Math.PI):rest*.4;
    pose.lift+=(recovery-.018*weight/count-pose.lift)*ease;
    const lift=pose.lift;
    pose.palmY=.51+lift;
    const roll=Math.max(-.1,Math.min(.1,(center-desired)*.12-.021*tilt/count));
    pose.roll+=(roll-pose.roll)*ease;
    for(let i=0;i<5;i++){
      const finger=side==='right'?i:4-i,thumb=finger===0;
      const d=digits[i],{base,knuckle,joint,tip}=d;
      const offset=(i-2)*span*.38;
      const depth=thumb?.04:.06+Math.sqrt(1-(offset/span)**2)*.13;
      base.set(center+offset,pose.palmY+offset*pose.roll-(thumb?.067:0),pose.centerZ-depth);
      const key=targets[i];
      if(key){
        // The pad, unlike the wrist, must not lag behind a moving key.
        const z=key.black?2.12:2.46;
        tip.set(key.x,keySurface(key,z)+r*.72,z);
      }else{
        hover.set(center+offset*(thumb?1.9:1.32),.322+lift*1.2,thumb?2.87:3-reach[finger]);
        tip.lerp(hover,jump?1:1-Math.exp(-dt*27));
        // Keep hovering digits in order even while the wrist catches up.
        // Compress free space between close anchors, never move a contact.
        let next=i+1;
        while(next<5&&!targets[next])next++;
        const right=targets[next];
        const left=i?digits[i-1].tip.x:-Infinity;
        const gap=right?Math.min(r*1.8,(right.x-left)/(next-i+1)):r*1.8;
        tip.x=Math.max(left+gap,Math.min(tip.x,right?right.x-gap*(next-i):Infinity));
        // Clear the returning key on first release, and pass above the
        // black-key front edge while retracting toward the player.
        if(d.key&&!jump)tip.y=Math.max(tip.y,keySurface(d.key,tip.z)+r*.72+.014);
        const clear=Math.max(0,tip.z-r-2.315);
        tip.y=Math.max(tip.y,.32+r*.72+.014-clear*.55);
      }
      d.key=key;
      // Bend at both joints, not at the fingertip. Black keys need more
      // reach, and thumbs meet the key on their side rather than end-on.
      const press=key?.travel??0;
      const curl=thumb?.38:key?.black?.82:1;
      knuckle.copy(base).lerp(tip,.42);
      joint.copy(base).lerp(tip,.76);
      knuckle.y+=curl*(key?.086+.042*press:.122);
      joint.y+=curl*(key?.054+.044*press:.09);
      knuckle.z-=curl*(key?.035+.025*press:.075);
      joint.z-=curl*(key?.066+.046*press:.147);
      if(thumb){
        // Oppose the thumb from the thenar pad, mirrored between hands.
        const sweep=(side==='right'?-1:1)*Math.min(.1,span*.24);
        knuckle.x+=sweep;
        joint.x+=sweep*1.5;
      }
    }
    return true;
  }
  return pose;
}
