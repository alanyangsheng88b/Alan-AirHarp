import {closestPointOnString,distance,type Vec2} from './geometry.ts';
import {StringEditor,type Endpoint} from './string-editor.ts';
import type {GestureInput,HandId} from './seamless-gesture.ts';
type Grab={id:number;endpoint:Endpoint;last:Vec2;seen:number;release:number|null};
export class CameraStringEditor {
 private editor:StringEditor;
 private grabs=new Map<HandId,Grab>();
 private down=new Set<HandId>();
 private consumed=new Set<HandId>();
 private suppress=false;
 constructor(editor:StringEditor){this.editor=editor;}
 reset(){if(this.grabs.size)this.editor.cancel();this.grabs.clear();this.down.clear();this.consumed.clear();this.suppress=false;}
 update(hands:GestureInput[],now:number){
  const seen=new Map(hands.map(h=>[h.id,h]));
  let phase='',committed=false;
  for(const [id,g] of this.grabs){
   const h=seen.get(id);
   if(!h&&now-g.seen>220){
    this.editor.cancel();this.grabs.clear();this.suppress=true;phase='EDIT_TRACKING_LOST';break;
   }
  }
  const had=this.grabs.size>0;
  for(const h of hands){
   if(!h.pinched){this.down.delete(h.id);if(!this.grabs.has(h.id))this.consumed.delete(h.id);continue;}
   if(this.down.has(h.id))continue;
   this.down.add(h.id);
   if(phase==='EDIT_TRACKING_LOST')continue;
   const s=this.editor.model.nearest(h.point,.055);
   if(!s)continue;
   this.consumed.add(h.id);this.suppress=true;
   if(s.locked){phase='EDIT_LOCKED';continue;}
   const a=distance(h.point,s.a),b=distance(h.point,s.b);
   const endpoint:Endpoint=Math.min(a,b)<.065?(a<b?'a':'b'):'both';
   if([...this.grabs.values()].some(g=>g.id!==s.id||g.endpoint==='both'||endpoint==='both'||g.endpoint===endpoint))continue;
   if(!this.grabs.size)this.editor.begin();
   this.grabs.set(h.id,{id:s.id,endpoint,last:{...h.point},seen:now,release:null});
  }
  for(const [id,g] of this.grabs){
   const h=seen.get(id);
   if(!h){phase='EDIT_TRACKING_GRACE';continue;}
   g.seen=now;
   if(!h.pinched){
    if(g.release===null)g.release=now;
    if(now-g.release>=65){this.grabs.delete(id);this.consumed.delete(id);}
    continue;
   }
   g.release=null;
   const s=this.editor.find(g.id);
   if(!s||s.locked){this.editor.cancel();this.grabs.clear();phase='EDIT_CANCELLED';break;}
   let dx=h.point.x-g.last.x,dy=h.point.y-g.last.y;
   if(g.endpoint==='both'){
    dx=Math.max(-Math.min(s.a.x,s.b.x),Math.min(1-Math.max(s.a.x,s.b.x),dx));
    dy=Math.max(-Math.min(s.a.y,s.b.y),Math.min(1-Math.max(s.a.y,s.b.y),dy));
   }
   this.editor.move(g.id,{x:dx,y:dy},g.endpoint);
   g.last={...h.point};
  }
  if(had&&!this.grabs.size&&phase!=='EDIT_CANCELLED'){this.editor.end();committed=true;}
  if(this.grabs.size&&!phase)phase='EDITING';
  if(committed&&!phase)phase='EDIT_COMMITTED';
  const active=this.suppress||this.grabs.size>0;
  const blocked=[...new Set([...this.consumed,...this.grabs.keys()])];
  const highlights=[...this.grabs.values()].flatMap(g=>{
   const s=this.editor.find(g.id);if(!s)return [];
   return [{id:g.id,a:{...s.a},b:{...s.b},point:g.endpoint==='a'?{...s.a}:g.endpoint==='b'?{...s.b}:closestPointOnString(g.last,s.a,s.b).point}];
  });
  if(!this.grabs.size&&hands.length&&hands.every(h=>!h.pinched)){this.suppress=false;this.consumed.clear();}
  return {active,blocked,highlights,phase,committed};
 }
}
