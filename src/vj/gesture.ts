// VJ-only gesture recognizer. All coordinates are normalized and no camera is started here.
export type HandPoint={x:number;y:number};
export type VJHand={id:string;index:HandPoint;thumb:HandPoint;middle:HandPoint;palm:HandPoint;pinch:number;menuRatio:number;landmarks?:readonly import('../gesture-piano').GesturePoint[];score?:number};
export type VJAction={type:'menu';open:boolean}|{type:'scene';index:number}|{type:'orbit';dx:number;dy:number}|{type:'energy';value:number};
export class VJGestureController{
 private menu=false;private menuSince=-1;private menuLatch=false;private pinchSince=-1;private pinchLatch=false;private lastSeen=-Infinity;private last:HandPoint|null=null;private lastScene=-Infinity;
 reset(){this.menu=false;this.menuSince=-1;this.menuLatch=false;this.pinchSince=-1;this.pinchLatch=false;this.lastSeen=-Infinity;this.last=null;}
 update(hands:VJHand[],now:number,sceneCount:number):VJAction[]{
  const out:VJAction[]=[];const h=hands.find(x=>x.id==='right')??hands[0];
  if(!h){if(now-this.lastSeen>220){if(this.menu)out.push({type:'menu',open:false});this.reset();}return out;}
  if(now-this.lastSeen>350){if(this.menu)out.push({type:'menu',open:false});this.reset();}
  this.lastSeen=now;const menuDown=h.menuRatio<(this.menuLatch?.44:.28)&&h.pinch>.42;
  if(menuDown){if(this.menuSince<0)this.menuSince=now;if(!this.menuLatch&&now-this.menuSince>=180&&now-this.lastScene>=450){this.menuLatch=true;this.menu=!this.menu;this.pinchSince=-1;this.pinchLatch=false;this.last=null;out.push({type:'menu',open:this.menu});}}else{this.menuSince=-1;this.menuLatch=false;}
  const pinch=h.pinch<(this.pinchLatch?.43:.29);
  if(!pinch){this.pinchSince=-1;this.pinchLatch=false;this.last=null;}
  if(this.menu){
   if(pinch&&!menuDown){if(this.pinchSince<0)this.pinchSince=now;if(!this.pinchLatch&&now-this.pinchSince>=130&&now-this.lastScene>=450){const dx=h.index.x-.5,dy=h.index.y-.5;if(Math.hypot(dx,dy)>.13){const sector=Math.floor((Math.atan2(dx,-dy)+Math.PI*2+Math.PI/sceneCount)%(Math.PI*2)/(Math.PI*2)*sceneCount);this.pinchLatch=true;this.lastScene=now;this.menu=false;out.push({type:'scene',index:sector},{type:'menu',open:false});}}}return out;
  }
  if(menuDown)return out;
  if(hands.length>=2&&!pinch){const d=Math.hypot(hands[0].palm.x-hands[1].palm.x,hands[0].palm.y-hands[1].palm.y);out.push({type:'energy',value:Math.max(0,Math.min(2,(d-.10)*3.2))});return out;}
  if(pinch){if(this.pinchSince<0)this.pinchSince=now;if(now-this.pinchSince>=120){this.pinchLatch=true;if(this.last)out.push({type:'orbit',dx:h.index.x-this.last.x,dy:h.index.y-this.last.y});this.last={...h.index};}}return out;
 }
}
