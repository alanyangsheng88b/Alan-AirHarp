import type { Vec2 } from './geometry';
export type HandId='left'|'right';
export type GestureInput={id:HandId;point:Vec2;raw:Vec2;pinched:boolean};
export type StringDraft={a:Vec2;b:Vec2};
const distance=(a:Vec2,b:Vec2)=>Math.hypot(a.x-b.x,a.y-b.y);
const copy=(p:Vec2)=>({...p});
// Image-plane pinch distance in aspect-correct pixels; depth is noisy at contact.
export function pinchRatio(lm:readonly {x:number;y:number;z?:number}[],w:number,h:number):number{
 const d=(a:number,b:number)=>Math.hypot((lm[a].x-lm[b].x)*w,(lm[a].y-lm[b].y)*h);
 return d(4,8)/Math.max(d(0,9),d(5,17),1);
}
export class SeamlessGestures {
 private phase:'idle'|'anchorPending'|'anchored'|'rightPending'|'drawing'|'release'|'rearm'='idle';
 private since=0;private last=-Infinity;private missing:number|null=null;
 private anchor:Vec2={x:0,y:0};private origin:Vec2={x:0,y:0};private end:Vec2={x:0,y:0};
 reset():void{this.phase='idle';this.last=-Infinity;this.missing=null;}
 update(hands:GestureInput[],now:number,stableMs=65){
  const commits:StringDraft[]=[],drafts:StringDraft[]=[],blocked:HandId[]=[];
  const get=(id:HandId)=>{const a=hands.filter(h=>h.id===id);return a.length===1&&Number.isFinite(a[0].point.x)&&Number.isFinite(a[0].point.y)?a[0]:undefined;};
  const l=get('left'),r=get('right');
  let cancelled=false,tracking=false;
  const active=this.phase!=='idle'&&this.phase!=='rearm';
  const needsRight=['rightPending','drawing','release'].includes(this.phase);
  if(active&&(!l||(needsRight&&!r)||now-this.last>300)){
   if(this.missing===null)this.missing=now;
   if(now-this.missing>=220||now-this.last>500){this.phase='rearm';cancelled=true;this.missing=null;}
   else tracking=true;
  }else this.missing=null;
  this.last=now;
  if(!tracking&&!cancelled){
   if(this.phase==='rearm'){
    if(l&&!l.pinched&&(!r||!r.pinched))this.phase='idle';
   }else if(this.phase==='idle'){
    if(l?.pinched&&!r?.pinched){this.anchor=copy(l.point);this.phase='anchorPending';this.since=now;}
   }else if(this.phase==='anchorPending'){
    if(!l?.pinched)this.phase='rearm';
    else if(now-this.since>=stableMs||r?.pinched){
     this.phase='anchored';
     if(r?.pinched){this.phase='rightPending';this.since=now;this.origin=copy(r.point);this.end=copy(r.point);}
    }
   }else if(this.phase==='anchored'){
    if(!l?.pinched)this.phase='rearm';
    else if(r?.pinched){this.phase='rightPending';this.since=now;this.origin=copy(r.point);this.end=copy(r.point);}
   }else if(this.phase==='rightPending'){
    if(!l?.pinched)this.phase='rearm';
    else if(!r?.pinched)this.phase='anchored';
    else {this.end=copy(r.point);if(now-this.since>=stableMs)this.phase='drawing';}
   }else if(this.phase==='drawing'){
    if(!r?.pinched||!l?.pinched){this.phase='release';this.since=now;}
    else this.end=copy(r.point);
   }else if(this.phase==='release'){
    if(l?.pinched&&r?.pinched){this.phase='drawing';this.end=copy(r.point);}
    else if(now-this.since>=65){
     if(distance(this.anchor,this.end)>=.06&&distance(this.origin,this.end)>=.025)commits.push({a:copy(this.anchor),b:copy(this.end)});
     this.phase='rearm';
    }
   }
  }
  const anchors:Vec2[]=[];
  if(['anchorPending','anchored','rightPending','drawing','release'].includes(this.phase))anchors.push(copy(this.anchor));
  if(['rightPending','drawing','release'].includes(this.phase)){anchors.push(copy(this.end));drafts.push({a:copy(this.anchor),b:copy(this.end)});}
  if(l?.pinched)blocked.push('left');if(r?.pinched)blocked.push('right');
  if(this.phase==='release'||tracking||cancelled){if(!blocked.includes('left'))blocked.push('left');if(!blocked.includes('right'))blocked.push('right');}
  return {commits,drafts,anchors,blocked,cancelled,phase:cancelled?'TRACKING_LOST':tracking?'TRACKING_GRACE':commits.length?'COMMITTED':this.phase.toUpperCase()};
 }
}
