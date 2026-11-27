export type HandSide='left'|'right';
export type GestureTarget='off'|'cutoff'|'q'|'mix'|'feedback'|'wet'|'detune';
export type GesturePoint={id:HandSide;x:number;y:number;ratio:number};
export const controlZone=(side:HandSide)=>({x:side==='left'?.03:.77,y:.35,w:.20,h:.35});
export class GestureCapture{
 private down=false;private state:'idle'|'pending'|'active'|'release'='idle';private since=0;private startY=0;private lastY=0;private lastTime=0;private startValue=0;private target:GestureTarget='off';
 reset(){this.down=false;this.state='idle';this.target='off';}
 update(p:GesturePoint,now:number,key:GestureTarget,value:number,min:number,max:number,enabled:boolean){
  const z=controlZone(p.id),inside=p.x>=z.x&&p.x<=z.x+z.w&&p.y>=z.y&&p.y<=z.y+z.h;
  const down=p.ratio<(this.down?.43:.30),fresh=down&&!this.down;this.down=down;
  if(!down){this.state='idle';this.target='off';return {reserved:false,active:false,inside};}
  if(this.state==='release')return {reserved:true,active:false,inside};
  if(this.state==='idle'){
   if(!fresh||!inside||!enabled||key==='off')return {reserved:false,active:false,inside};
   this.state='pending';this.since=now;this.startY=this.lastY=p.y;this.lastTime=now;this.startValue=value;this.target=key;
   return {reserved:true,active:false,inside,started:true};
  }
  if(!inside||!enabled||key!==this.target){this.state='release';return {reserved:true,active:false,inside};}
  if(this.state==='pending'&&now-this.since<100)return {reserved:true,active:false,inside};
  this.state='active';
  const dt=Math.max(.001,(now-this.lastTime)/1000),speed=Math.abs(p.y-this.lastY)/dt,alpha=1/(1+1/(2*Math.PI*(2+4*speed)*dt));
  this.lastY+=alpha*(p.y-this.lastY);this.lastTime=now;
  return {reserved:true,active:true,inside,target:this.target,value:Math.min(max,Math.max(min,this.startValue+(this.startY-this.lastY)/z.h*(max-min)))};
 }
}
