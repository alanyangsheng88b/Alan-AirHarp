import {distance,type Vec2} from './geometry.ts';
import {closestCurve,curvePoint,elasticGrab,elasticMove,elasticRelease,elasticCancel,type ElasticRelease} from './elastic-string.ts';
import {StringEditor} from './string-editor.ts';
import type {GestureInput,HandId} from './seamless-gesture.ts';
type Grab={id:number;endpoint:'a'|'b'|'elastic';position:number;last:Vec2;seen:number;release:number|null};
export class CameraStringEditor {
 private grabs=new Map<HandId,Grab>();
 private down=new Set<HandId>();
 private consumed=new Set<HandId>();
 private suppress=false;
 private transaction=false;
 constructor(private editor:StringEditor){}
 private cancelGrabs(){
  for(const g of this.grabs.values()){const s=this.editor.find(g.id);if(s&&g.endpoint==='elastic')elasticCancel(s);}
  if(this.transaction)this.editor.cancel();this.transaction=false;this.grabs.clear();
 }
 reset(){this.cancelGrabs();this.down.clear();this.consumed.clear();this.suppress=false;}
 update(hands:GestureInput[],now:number){
  const seen=new Map(hands.map(h=>[h.id,h]));
  const releases:(ElasticRelease&{id:number})[]=[];
  let phase='',committed=false;
  for(const [id,g] of this.grabs){
   if(!seen.has(id)&&now-g.seen>220){this.cancelGrabs();this.suppress=true;phase='EDIT_TRACKING_LOST';break;}
  }
  for(const h of hands){
   if(!h.pinched){this.down.delete(h.id);if(!this.grabs.has(h.id))this.consumed.delete(h.id);continue;}
   if(this.down.has(h.id))continue;this.down.add(h.id);
   if(phase==='EDIT_TRACKING_LOST')continue;
   const s=this.editor.model.nearest(h.point,.055);if(!s)continue;
   this.consumed.add(h.id);this.suppress=true;
   const a=distance(h.point,s.a),b=distance(h.point,s.b),position=closestCurve(s,h.point).t;
   const radius=Math.min(.055,distance(s.a,s.b)*.18);
   const endpoint=Math.min(a,b)<radius?(a<b?'a':'b'):'elastic';
   if(s.locked&&endpoint!=='elastic'){phase='EDIT_LOCKED';continue;}
   // Do not change a string's rest geometry while any elastic grip holds it.
   const others=[...this.grabs.values()];
   if(endpoint==='elastic'){
    if(this.transaction||!elasticGrab(s,h.id,position,h.point,now))continue;
   }else{
    if(others.some(g=>g.endpoint==='elastic'||g.id!==s.id||g.endpoint===endpoint))continue;
    if(!this.transaction){this.editor.begin();this.transaction=true;}
   }
   this.grabs.set(h.id,{id:s.id,endpoint,position,last:{...h.point},seen:now,release:null});
  }
  for(const [id,g] of this.grabs){
   const h=seen.get(id);
   if(!h){phase='EDIT_TRACKING_GRACE';continue;}
   g.seen=now;const s=this.editor.find(g.id);
   if(!s||(s.locked&&g.endpoint!=='elastic')){this.cancelGrabs();phase='EDIT_CANCELLED';break;}
   if(!h.pinched){
    if(g.release===null)g.release=now;
    if(now-g.release>=65){
     if(g.endpoint==='elastic'){const release=elasticRelease(s,id);if(release)releases.push({...release,id:s.id});}
     this.grabs.delete(id);this.consumed.delete(id);
    }
    continue;
   }
   g.release=null;
   if(g.endpoint==='elastic')elasticMove(s,id,h.point,now);
   else this.editor.move(g.id,{x:h.point.x-g.last.x,y:h.point.y-g.last.y},g.endpoint);
   g.last={...h.point};
  }
  if(this.transaction&&!this.grabs.size&&phase!=='EDIT_CANCELLED'){this.editor.end();this.transaction=false;committed=true;}
  if(this.grabs.size&&!phase)phase=[...this.grabs.values()].some(g=>g.endpoint==='elastic')?'ELASTIC_PULL':'EDITING';
  if(releases.length&&!phase)phase='ELASTIC_RELEASE';
  if(committed&&!phase)phase='EDIT_COMMITTED';
  const active=this.suppress||this.grabs.size>0;
  const blocked=[...new Set([...this.consumed,...this.grabs.keys()])];
  // Keep released hands blocked this frame, preventing a duplicate swept strike.
  for(const h of hands)if(releases.length&&!h.pinched&&!blocked.includes(h.id)&&this.down.has(h.id))blocked.push(h.id);
  const movingIds=[...this.grabs.values()].filter(g=>g.endpoint!=='elastic').map(g=>g.id);
  const highlights=[...this.grabs.values()].flatMap(g=>{
   const s=this.editor.find(g.id);if(!s)return [];
   return [{id:g.id,a:{...s.a},b:{...s.b},point:g.endpoint==='a'?{...s.a}:g.endpoint==='b'?{...s.b}:curvePoint(s,g.position)}];
  });
  if(!this.grabs.size&&hands.length&&hands.every(h=>!h.pinched)){this.suppress=false;this.consumed.clear();}
  return {active,blocked,highlights,phase,committed,releases,movingIds};
 }
}
