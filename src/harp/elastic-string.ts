import type {LightString,Vec2} from './geometry.ts';
export type ElasticRelease={position:number;point:Vec2;velocity:number;energy:number;pitchBend:number;brightness:number;durationMs:number};
const N=24, H=1/240;
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
const lerp=(a:Vec2,b:Vec2,t:number)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const dist=(a:Vec2,b:Vec2)=>Math.hypot(a.x-b.x,a.y-b.y);
type Grip={index:number;target:Vec2;speed:number;at:number;offset:Vec2};
type State={p:Vec2[];prev:Vec2[];a:Vec2;b:Vec2;grips:Map<string,Grip>;acc:number};
const states=new WeakMap<LightString,State>();
function state(s:LightString):State{
 let q=states.get(s);
 if(!q||dist(q.a,s.a)>1e-8||dist(q.b,s.b)>1e-8){
  const p=Array.from({length:N+1},(_,i)=>lerp(s.a,s.b,i/N));
  q={p,prev:p.map(v=>({...v})),a:{...s.a},b:{...s.b},grips:new Map(),acc:0};states.set(s,q);
 }
 return q;
}
export function curvePoints(s:LightString):readonly Vec2[]{return state(s).p;}
export function curvePoint(s:LightString,t:number):Vec2{
 const p=curvePoints(s),u=clamp(t,0,1)*N,i=Math.min(N-1,Math.floor(u));return lerp(p[i],p[i+1],u-i);
}
export function closestCurve(s:LightString,p:Vec2){
 const points=curvePoints(s);let best={point:points[0],t:0,distance:Infinity};
 for(let i=0;i<N;i++){
  const a=points[i],b=points[i+1],dx=b.x-a.x,dy=b.y-a.y;
  const t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/Math.max(1e-12,dx*dx+dy*dy),0,1);
  const v=lerp(a,b,t),d=dist(v,p);if(d<best.distance)best={point:v,t:(i+t)/N,distance:d};
 }return best;
}
export function elasticStretch(s:LightString):number{
 const q=state(s);let length=0;for(let i=1;i<=N;i++)length+=dist(q.p[i-1],q.p[i]);
 return clamp(length/Math.max(.06,dist(s.a,s.b))-1,0,1.5);
}
export function elasticGrab(s:LightString,id:string,t:number,p:Vec2,now:number):boolean{
 const q=state(s),index=clamp(Math.round(t*N),1,N-1);
 if([...q.grips.values()].some(g=>g.index===index))return false;
 const v=q.p[index];q.grips.set(id,{index,target:{...v},offset:{x:v.x-p.x,y:v.y-p.y},speed:0,at:now});return true;
}
export function elasticMove(s:LightString,id:string,p:Vec2,now:number):void{
 const q=state(s),g=q.grips.get(id);if(!g||!Number.isFinite(p.x+p.y))return;
 const base=lerp(s.a,s.b,g.index/N),target={x:p.x+g.offset.x,y:p.y+g.offset.y};
 const dx=target.x-base.x,dy=target.y-base.y,max=Math.min(.36,dist(s.a,s.b)*.6),scale=Math.min(1,max/Math.max(1e-8,Math.hypot(dx,dy)));
 const next={x:clamp(base.x+dx*scale,0,1),y:clamp(base.y+dy*scale,0,1)};
 const dt=(now-g.at)/1000;if(dt>0)g.speed=clamp(dist(g.target,next)/dt,0,4);
 g.target=next;g.at=now;
}
export function elasticCancel(s:LightString):void{states.delete(s);}
export function elasticRelease(s:LightString,id:string):ElasticRelease|null{
 const q=state(s),g=q.grips.get(id);if(!g)return null;
 const base=lerp(s.a,s.b,g.index/N),d=dist(g.target,base),len=Math.max(.06,dist(s.a,s.b));
 const strain=elasticStretch(s),relative=d/len,energy=clamp(relative*relative*3+strain*.65,0,1);
 q.grips.delete(id);q.prev[g.index]={...q.p[g.index]};
 if(d<.008||energy<.002)return null;
 return {position:g.index/N,point:{...q.p[g.index]},energy,velocity:clamp(Math.sqrt(energy)*.85+g.speed*.045,.06,1),
 pitchBend:clamp(strain*3+relative*.6,0,2),brightness:clamp(.36+Math.sqrt(energy)*.48+g.speed*.055,.25,.98),durationMs:180+s.sustain*460*Math.sqrt(energy)};
}
export function elasticImpulse(s:LightString,t:number,amount:number):void{
 const q=state(s),idx=clamp(Math.round(t*N),1,N-1),len=Math.max(.06,dist(s.a,s.b));
 if([...q.grips.values()].some(g=>g.index===idx))return;
 const nx=-(s.b.y-s.a.y)/len,ny=(s.b.x-s.a.x)/len;
 for(let i=Math.max(1,idx-2);i<=Math.min(N-1,idx+2);i++){
  if([...q.grips.values()].some(g=>g.index===i))continue;
  const f=(1-Math.abs(i-idx)/3)*clamp(amount,0,1)*len*.023;
  q.prev[i]={x:q.prev[i].x-nx*f,y:q.prev[i].y-ny*f};
 }
}
/** Fixed-step damped Verlet spring chain. Neighbor forces transmit waves;
 * position constraints pin both endpoints and independently grabbed nodes.
 * Visual time is deliberately slower than audio sample-rate string dynamics. */
export function stepElastic(s:LightString,dt:number):void{
 const q=state(s);q.acc+=clamp(Number.isFinite(dt)?dt:0,0,.1);
 const len=Math.max(.06,dist(s.a,s.b)),limit=Math.min(.48,len*.8);
 while(q.acc+1e-9>=H){
  q.acc-=H;const drag=Math.exp(-H*4/Math.max(.15,s.sustain));
  const wave=clamp(.22+elasticStretch(s)*.15,.22,.42);
  const pins=new Map([...q.grips.values()].map(g=>[g.index,g.target]));
  const old=q.p,next=old.map(v=>({...v}));
  for(let i=1;i<N;i++){
   const pin=pins.get(i);if(pin){next[i]={...pin};continue;}
   const p=old[i],v=q.prev[i],a=old[i-1],b=old[i+1];
   let x=p.x+(p.x-v.x)*drag+wave*(a.x+b.x-2*p.x),y=p.y+(p.y-v.y)*drag+wave*(a.y+b.y-2*p.y);
   const base=lerp(s.a,s.b,i/N),dx=x-base.x,dy=y-base.y,scale=Math.min(1,limit/Math.max(1e-8,Math.hypot(dx,dy)));
   x=base.x+dx*scale;y=base.y+dy*scale;
   next[i]=Number.isFinite(x+y)?{x,y}:base;
  }
  q.prev=old;q.p=next;
  for(const [i,p] of pins)q.prev[i]={...p};
 }
}
