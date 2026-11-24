import type { Vec2 } from './geometry';
export type HandId='left'|'right';
export type GestureInput={id:HandId;point:Vec2;raw:Vec2;pinched:boolean};
export type StringDraft={a:Vec2;b:Vec2};
type Track={phase:'open'|'pending'|'drawing'|'release'|'blocked';since:number;last:number;origin:Vec2;end:Vec2};
const distance=(a:Vec2,b:Vec2)=>Math.hypot(a.x-b.x,a.y-b.y);
const copy=(p:Vec2)=>({...p});
const ids:HandId[]=['left','right'];
// Camera-aspect-correct 3D tip distance normalized to hand size. z uses image-width units.
export function pinchRatio(lm:readonly {x:number;y:number;z?:number}[],w:number,h:number):number{
 const d=(a:number,b:number)=>Math.hypot((lm[a].x-lm[b].x)*w,(lm[a].y-lm[b].y)*h,((lm[a].z??0)-(lm[b].z??0))*w);
 const palm=Math.max(d(0,9),d(5,17),1);
 return d(4,8)/palm;
}
export class SeamlessGestures {
 private tracks=new Map<HandId,Track>();
 reset():void{this.tracks.clear();}
 update(hands:GestureInput[],now:number,stableMs=130){
  const commits:StringDraft[]=[],drafts:StringDraft[]=[],blocked:HandId[]=[];
  let cancelled=false;
  for(const id of ids){
   const matching=hands.filter(h=>h.id===id),hand=matching.length===1?matching[0]:undefined;
   let t=this.tracks.get(id);
   if(!hand||!Number.isFinite(hand.point.x)||!Number.isFinite(hand.point.y)){
    if(t&&['pending','drawing','release'].includes(t.phase))cancelled=true;
    this.tracks.delete(id);continue;
   }
   if(t&&now-t.last>250){cancelled||=['pending','drawing','release'].includes(t.phase);this.tracks.delete(id);t=undefined;}
   if(!t){t={phase:hand.pinched?'blocked':'open',since:now,last:now,origin:copy(hand.point),end:copy(hand.point)};this.tracks.set(id,t);}
   t.last=now;
   if(t.phase==='blocked'){if(!hand.pinched)t.phase='open';}
   else if(t.phase==='open'){
    if(hand.pinched){t.phase='pending';t.since=now;t.origin=copy(hand.point);t.end=copy(hand.point);}
   }else if(t.phase==='pending'){
    if(!hand.pinched)t.phase='open';
    else if(now-t.since>=stableMs){t.phase='drawing';t.end=copy(hand.point);}
   }else if(t.phase==='drawing'){
    if(hand.pinched)t.end=copy(hand.point);
    else{t.phase='release';t.since=now;}
   }else if(t.phase==='release'){
    if(hand.pinched){t.phase='drawing';t.end=copy(hand.point);}
    else if(now-t.since>=65){
     if(distance(t.origin,t.end)>=.06)commits.push({a:t.origin,b:t.end});
     t.phase='open';
    }
   }
   if(t.phase==='drawing'||t.phase==='release')drafts.push({a:t.origin,b:t.end});
   if(t.phase!=='open')blocked.push(id);
  }
  return {commits,drafts,blocked,cancelled,phase:cancelled?'TRACKING_LOST':drafts.length?'DRAWING':blocked.length?'PINCH_PENDING':commits.length?'COMMITTED':'PLAYING'};
 }
}
