import {Vector3} from 'three';
import type {PianoFrame} from '../piano-model.ts';
import {keySurface,type RenderKey} from './piano-keybed.ts';

// The thumb lands on its side, closer to the player. Do not stretch the
// little finger as far up a white key as the middle finger.
const whiteDepth=[2.68,2.49,2.46,2.5,2.62];
const blackDepth=[2.2,2.11,2.12,2.13,2.19];
const hoverDepth=[2.83,2.56,2.5,2.55,2.67];
// All order-preserving choices of n fingers out of 5. Even for a triad
// there are only ten possibilities. Prepare once, outside the render loop.
const slots=Array.from({length:6},()=>[] as number[][]);
for(let mask=1;mask<32;mask++){
  const fingers=[0,1,2,3,4].filter(i=>mask&(1<<i));
  slots[fingers.length].push(fingers);
}

function digit(){
  return {base:new Vector3(),knuckle:new Vector3(),joint:new Vector3(),tip:new Vector3(),
    clearSharp:0,key:undefined as RenderKey|undefined};
}

// This is an illustrative pose, not an inferred fingering or a source of
// notes. A tracked hand always supersedes it. Coordinates are in keybed space.
export function createPianoPose(side:'left'|'right'){
  const inward=side==='left'?1:-1;
  const digits=Array.from({length:5},digit);
  const pose={center:0,centerZ:3.38,palmY:.51,span:0,lift:0,roll:0,r:0,digits,update};
  const notes:RenderKey[]=[];
  const targets:(RenderKey|undefined)[]=Array(5);
  const hover=new Vector3();
  let rest=0,visible=false,previousWidth=0,previousTime=0;

  // No pose should try to cover both ends of a score with one hand. Find
  // the densest visible octave, preferring a held cluster on ties. The
  // keybed, audio, MIDI and score keep the complete voicing.
  function chooseRegister(width:number,reset:boolean){
    if(notes.length<2||notes[notes.length-1].x-notes[0].x<=7*width+1e-6)return;
    let start=0,length=0,kept=-1;
    for(let lo=0,hi=0;lo<notes.length;lo++){
      while(hi<notes.length&&notes[hi].x-notes[lo].x<=7*width+1e-6)hi++;
      if(hi-lo<length)continue;
      let overlap=0;
      if(!reset)for(const d of digits)if(d.key&&d.key.x>=notes[lo].x&&d.key.x<=notes[hi-1].x)overlap++;
      if(hi-lo>length||overlap>kept){start=lo;length=hi-lo;kept=overlap;}
    }
    notes.copyWithin(0,start,start+length);
    notes.length=length;
  }

  function assign(reset:boolean,width:number,room:number,r:number){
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
    // Start from the staff order. One physical constraint outweighs all
    // five held fingers (5 x 100); a held finger beats the spacing bias.
    const wide=n>1&&notes[n-1].x-notes[0].x>4.5*width;
    let best=slots[n][0],score=-Infinity;
    for(const choice of slots[n]){
      // Retain held voices unless it would split adjacent fingers across a
      // sixth/seventh, or leave hovering fingers inside the other hand.
      const vacant=side==='left'?4-choice[n-1]:choice[0];
      let value=wide&&(choice[0]!==0||choice[n-1]!==4)?-600:0;
      if(vacant&&room<(1.85*vacant+1.25)*r)value-=600;
      if(n===2&&!overlap){
        // A semitone needs adjacent fingers, not three curled fingertips
        // squeezed into the gap between thumb and little finger.
        const distance=(notes[1].x-notes[0].x)/width;
        if(distance<2.5)value-=5*Math.abs(choice[1]-choice[0]-Math.max(1,Math.round(distance)))
          +Math.abs(choice[0]+choice[1]-4);
      }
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
    let other=Infinity,handoff=false;
    for(const midi of held){
      const key=keys.get(midi);
      if(!key)continue;
      // Mirror the keybed's single owner for score unisons. A handoff
      // must release the old drawing even if the pitch never goes up.
      const owner=p.activeHands?p.activeHands.find(n=>n.midi===midi)?.hand:midi<60?'left':'right';
      if(owner===side)notes.push(key);
      else if(owner){
        other=Math.min(other,key.x*inward);
        for(const d of digits)if(d.key===key)handoff=true;
      }
    }
    notes.sort((a,b)=>a.x-b.x);
    const reset=!visible||previousWidth!==width;
    chooseRegister(width,reset);
    let ready:RenderKey|undefined;
    if(notes.length)rest=0;
    else{
      rest+=dt;
      if(advancing&&rest<=.32&&visible){
        const next=p.notes.find(n=>n.hand===side&&n.at>p.position&&n.at-p.position<=.22&&keys.has(n.midi));
        if(next)ready=keys.get(next.midi);
      }
      if(handoff||!visible||(rest>.16&&!ready)||width!==previousWidth)return visible=false;
    }

    const spread=notes.length>1?notes[notes.length-1].x-notes[0].x:0;
    const radius=Math.min(.84,Math.max(.29,Math.min(width,.46)*1.1)+spread*.12);
    // Mirror x for the right hand so each side can compute the same
    // midline without requiring either renderer to run first. Crossed
    // score parts have no separating plane: never displace held pads.
    const edge=notes.length?inward*notes[side==='left'?notes.length-1:0].x:Infinity;
    const room=other>edge?(other-edge)*.5:Infinity;
    const divide=edge+room;
    assign(reset,width,room,Math.min(.098,radius*.19));
    let desired=ready?.x??pose.center;
    if(notes.length){
      let first=0,last=4;
      while(!targets[first])first++;
      while(!targets[last])last--;
      // On release, do not swing the palm back over a sustained outer finger.
      desired=notes[0].x+spread*.5-((first+last)*.5-2)*radius*.50;
    }
    // The wrist may ease only within the reach of the current contacts.
    // Otherwise a new high note can pull the ring finger across six keys
    // while its neighbours are still over the preceding chord.
    const oldCenter=pose.center;
    const jump=reset||(!ready&&Math.abs(desired-oldCenter)>1.35);
    const ease=jump?1:1-Math.exp(-dt*25);
    pose.span=Math.max(radius*.93,pose.span+(radius-pose.span)*ease);
    let minCenter=-Infinity,maxCenter=Infinity;
    for(let i=0;i<5;i++){
      const key=targets[i];
      if(!key)continue;
      const finger=side==='right'?i:4-i;
      const reach=finger===0?.72:finger===4?.57:.56;
      const middle=key.x-(i-2)*pose.span*.38;
      minCenter=Math.max(minCenter,middle-reach);
      maxCenter=Math.min(maxCenter,middle+reach);
    }
    const follow=oldCenter+(desired-oldCenter)*ease;
    const bounded=minCenter>maxCenter?(minCenter+maxCenter)*.5:Math.max(minCenter,Math.min(maxCenter,follow));
    pose.center=inward*Math.min(inward*bounded,divide-pose.span*1.24);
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
        const z=(key.black?blackDepth:whiteDepth)[finger];
        tip.set(key.x,keySurface(key,z)+r*.72,z);
        d.clearSharp=key.black ? .08 : 0;
      }else{
        hover.set(center+offset*(thumb?1.61:1.23),.322+lift*1.2,hoverDepth[finger]);
        // Carry the free fingers with the wrist before relaxing the curl.
        // Do not leave them trailing at their old absolute key positions.
        tip.x+=center-oldCenter;
        tip.lerp(hover,jump?1:1-Math.exp(-dt*27));
        const extension=thumb?.39:.23;
        tip.x=Math.max(base.x-extension,Math.min(base.x+extension,tip.x));
        // Keep hovering digits in order even while the wrist catches up.
        // Compress free space between close anchors, never move a contact.
        let next=i+1;
        while(next<5&&!targets[next])next++;
        const left=i?digits[i-1].tip.x:side==='right'?-divide+r*1.15:-Infinity;
        const right=targets[next]?.x??(side==='left'?divide-r*1.15:Infinity);
        const remaining=Math.min(next,4)-i;
        const gap=Math.min(r*1.8,(right-left)/(remaining+1));
        tip.x=Math.max(i?left+gap:left,Math.min(tip.x,right-gap*remaining));
        // Clear the returning key on first release, and pass above the
        // black-key front edge while retracting toward the player.
        if(d.key&&!jump)tip.y=Math.max(tip.y,keySurface(d.key,tip.z)+r*.72+.014);
        d.clearSharp=jump?0:Math.max(0,d.clearSharp-dt);
        const clear=Math.max(0,tip.z-r-2.315);
        const retreat=1-Math.min(1,d.clearSharp/.016);
        tip.y=Math.max(tip.y,.32+r*.72+.014-clear*.55*retreat);
      }
      d.key=key;
      // Bend at both joints, not at the fingertip. Black keys need more
      // reach, and thumbs meet the key on their side rather than end-on.
      const press=key?.travel??0;
      const curl=thumb?.38:key?.black?.82:1;
      knuckle.copy(base).lerp(tip,.42);
      joint.copy(base).lerp(tip,.76);
      // The distal pad points down rather than continuing the lateral
      // stretch. Most sideways motion comes from the proximal joint.
      if(!thumb){
        knuckle.x+=(tip.x-base.x)*.065;
        joint.x+=(tip.x-base.x)*.105;
      }
      knuckle.y+=curl*(key?.086+.042*press:.122);
      joint.y+=curl*(key?.054+.044*press:.09);
      knuckle.z-=curl*(key?.035+.025*press:.075);
      joint.z-=curl*(key?.066+.046*press:.147);
      if(thumb){
        // Oppose the thumb from the thenar pad, mirrored between hands.
        const sweep=Math.min(.085,span*.19);
        knuckle.x=inward*Math.min(inward*knuckle.x+sweep,divide-r*1.27);
        joint.x=inward*Math.min(inward*joint.x+sweep*1.26,divide-r*1.12);
      }
    }
    return true;
  }
  return pose;
}
