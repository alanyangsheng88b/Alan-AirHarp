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
 private pair:{since:number;last:number;origin:StringDraft;draft:StringDraft;drawing:boolean;release:number|null}|null=null;
 reset():void{this.tracks.clear();this.pair=null;}
 update(hands:GestureInput[],now:number,stableMs=130){
  const commits:StringDraft[]=[],drafts:StringDraft[]=[],blocked:HandId[]=[];
  let cancelled=false;
  const left=hands.filter(h=>h.id==='left'),right=hands.filter(h=>h.id==='right');
  const l=left.length===1?left[0]:undefined,r=right.length===1?right[0]:undefined;
  const valid=(h:GestureInput|undefined)=>!!h&&Number.isFinite(h.point.x)&&Number.isFinite(h.point.y);
  if(this.pair){
   const p=this.pair;
   const finish=(cancel:boolean)=>{
    this.pair=null;
    this.tracks.clear();
    for(const h of [l,r])if(h&&valid(h))this.tracks.set(h.id,{phase:h.pinched?'blocked':'open',since:now,last:now,origin:copy(h.point),end:copy(h.point)});
    return {commits,drafts,blocked:ids.filter(id=>this.tracks.get(id)?.phase==='blocked'),cancelled:cancel,phase:cancel?'TRACKING_LOST':commits.length?'COMMITTED':'PLAYING'};
   };
   if(!l||!r||!valid(l)||!valid(r)||now-p.last>250)return finish(true);
   p.last=now;
   if(!p.drawing){
    if(!l.pinched||!r.pinched)return finish(false);
    if(now-p.since>=stableMs)p.drawing=true;
   }
   if(p.drawing){
    if(l.pinched&&r.pinched){p.release=null;p.draft={a:copy(l.point),b:copy(r.point)};}
    else{
     p.release??=now;
     if(now-p.release>=65){
      if(distance(p.draft.a,p.draft.b)>=.06&&Math.abs(distance(p.draft.a,p.draft.b)-distance(p.origin.a,p.origin.b))>=.04)commits.push(p.draft);
      return finish(false);
     }
    }
    drafts.push(p.draft);
   }
   return {commits,drafts,blocked:[...ids],cancelled:false,phase:p.drawing?'DRAWING':'PINCH_PENDING'};
  }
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
  const lt=this.tracks.get('left'),rt=this.tracks.get('right');
  if(l&&r&&lt?.phase==='pending'&&rt?.phase==='pending'&&Math.abs(lt.since-rt.since)<=90){
   const origin={a:copy(l.point),b:copy(r.point)};
   this.pair={since:Math.max(lt.since,rt.since),last:now,origin,draft:origin,drawing:false,release:null};
  }
  return {commits,drafts,blocked,cancelled,phase:cancelled?'TRACKING_LOST':drafts.length?'DRAWING':blocked.length?'PINCH_PENDING':commits.length?'COMMITTED':'PLAYING'};
 }
}
