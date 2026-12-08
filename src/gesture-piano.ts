// Camera-relative input only: normalized image coordinates, not metric depth.
export type GesturePoint={x:number;y:number;z:number};
export type GestureHand={id:string;landmarks:readonly GesturePoint[];score:number};
export type GestureMode='desk'|'air';
export type GestureEvent={id:string;midi:number;velocity:number;down:boolean};
export const fingerTips=[4,8,12,16,20] as const;
export const handEdges=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]] as const;
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
type Finger={base:number;filtered:number;at:number;midi:number|null;armed:boolean};
export type GestureSettings={mode:GestureMode;left:number;right:number;top:number;bottom:number;threshold:number;low:number;high:number};
const black=(m:number)=>[1,3,6,8,10].includes(m%12);
export function cameraPianoKey(x:number,y:number,s:GestureSettings):number|null{
 if(x<s.left||x>=s.right||y<s.top||y>s.bottom||s.right<=s.left||s.bottom<=s.top)return null;
 const white:number[]=[];for(let m=s.low;m<=s.high;m++)if(!black(m))white.push(m);
 if(!white.length)return null;
 const u=(x-s.left)/(s.right-s.left)*white.length, i=Math.floor(u), edge=Math.round(u);
 if((y-s.top)/(s.bottom-s.top)<.56&&Math.abs(u-edge)<.30&&edge>0&&edge<white.length&&white[edge]-white[edge-1]===2)return white[edge]-1;
 return white[i]??null;
}
export class GesturePiano{
 private fingers=new Map<string,Finger>();
 reset():GestureEvent[]{const out:GestureEvent[]=[];for(const [id,f] of this.fingers)if(f.midi!==null)out.push({id,midi:f.midi,velocity:0,down:false});this.fingers.clear();return out;}
 update(hands:readonly GestureHand[],now:number,s:GestureSettings):GestureEvent[]{
  const out:GestureEvent[]=[],seen=new Set<string>();
  for(const h of hands){if(h.landmarks.length!==21||h.score<.5||!h.landmarks.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z)))continue;
   const palm=h.landmarks[9],wrist=h.landmarks[0],size=Math.max(.04,Math.hypot(palm.x-wrist.x,palm.y-wrist.y));
   for(const [i,tip] of fingerTips.entries()){
    const id='hand'+h.id+':'+i;if(seen.has(id))continue;seen.add(id);
    const p=h.landmarks[tip],joint=h.landmarks[tip-1];
    const relative=s.mode==='desk'?(p.z-palm.z)/size:(p.y-palm.y)/size;
    let f=this.fingers.get(id);
    if(!f||now-f.at>180||now<=f.at){if(f?.midi!=null)out.push({id,midi:f.midi,velocity:0,down:false});this.fingers.set(id,{base:relative,filtered:relative,at:now,midi:null,armed:true});continue;}
    const dt=Math.max(.008,(now-f.at)/1000),last=f.filtered;
    f.filtered+=(relative-f.filtered)*(1-Math.exp(-dt/.035));f.at=now;
    const depth=f.filtered-f.base, speed=(f.filtered-last)/dt, key=cameraPianoKey(p.x,p.y,s);
    if(f.midi!==null&&(depth<s.threshold*.45||key===null)){out.push({id,midi:f.midi,velocity:0,down:false});f.midi=null;f.armed=depth<s.threshold*.45;}
    if(depth<s.threshold*.45)f.armed=true;
    if(f.midi===null&&f.armed&&key!==null&&depth>=s.threshold&&speed>.15){
     const bend=clamp(Math.abs(p.z-joint.z)/size,0,1);
     f.midi=key;f.armed=false;out.push({id,midi:key,velocity:clamp(.20+speed*.065+depth*.18+bend*.12,.12,1),down:true});
    }
   }
  }
  for(const [id,f] of this.fingers)if(!seen.has(id)&&now-f.at>140){if(f.midi!==null)out.push({id,midi:f.midi,velocity:0,down:false});this.fingers.delete(id);}
  return out;
 }
}
