import type {LightString,Vec2} from './geometry.ts';
import {DEFAULT_TENSION,normalizedTension} from './music.ts';
export type ElasticRelease={position:number;point:Vec2;velocity:number;energy:number;pitchBend:number;brightness:number;durationMs:number};
const N=24,H=1/240;
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
const lerp=(a:Vec2,b:Vec2,t:number)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const dist=(a:Vec2,b:Vec2)=>Math.hypot(a.x-b.x,a.y-b.y);
const tension=(s:LightString)=>normalizedTension(s.tension??DEFAULT_TENSION);
const pullLimit=(s:LightString)=>Math.min(.36,dist(s.a,s.b)*(.56-.30*tension(s))*(.7+.6*(s.elasticity??.58)));
type Grip={index:number;target:Vec2;speed:number;at:number;offset:Vec2};
type State={p:Vec2[];prev:Vec2[];next:Vec2[];rest:Vec2[];a:Vec2;b:Vec2;grips:Map<string,Grip>;acc:number;strain:number;awake:boolean;revision:number;modal:{time:number;amp:number;position:number;direction:number}|null};
const states=new WeakMap<LightString,State>();let revision=0;
function state(s:LightString):State{
 let q=states.get(s);
 if(!q||q.a.x!==s.a.x||q.a.y!==s.a.y||q.b.x!==s.b.x||q.b.y!==s.b.y){
  const rest=Array.from({length:N+1},(_,i)=>lerp(s.a,s.b,i/N));
  q={p:rest.map(v=>({...v})),prev:rest.map(v=>({...v})),next:rest.map(v=>({...v})),rest,a:{...s.a},b:{...s.b},grips:new Map(),acc:0,strain:0,awake:false,revision:++revision,modal:null};states.set(s,q);
 }
 return q;
}
function measure(q:State):void{
 let length=0;for(let i=1;i<=N;i++)length+=dist(q.p[i-1],q.p[i]);
 q.strain=clamp(length/Math.max(.06,dist(q.a,q.b))-1,0,1.5);
}
export const elasticIsHeld=(s:LightString)=>state(s).grips.size>0;
export const elasticRevision=(s:LightString)=>state(s).revision;
export function curvePoints(s:LightString):readonly Vec2[]{return state(s).p;}
export function curvePoint(s:LightString,t:number):Vec2{
 const p=curvePoints(s),u=clamp(t,0,1)*N,i=Math.min(N-1,Math.floor(u));return lerp(p[i],p[i+1],u-i);
}
export function closestCurve(s:LightString,p:Vec2){
 const points=curvePoints(s);let best={point:points[0],t:0,distance:Infinity};
 for(let i=0;i<N;i++){
  const a=points[i],b=points[i+1],dx=b.x-a.x,dy=b.y-a.y;
  const t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/Math.max(1e-12,dx*dx+dy*dy),0,1);
  const x=a.x+dx*t,y=a.y+dy*t,d=Math.hypot(x-p.x,y-p.y);if(d<best.distance)best={point:{x,y},t:(i+t)/N,distance:d};
 }return best;
}
export function elasticStretch(s:LightString):number{return state(s).strain;}
/** T/T0 = 1 + k*strain; f/f0 = sqrt(T/T0)/(1+strain).
 * Coefficients are dimensionless visual/acoustic calibration, not measured material constants. */
export function strainPitchBend(s:LightString):number{
 const strain=elasticStretch(s),k=5+5*tension(s);
 return clamp(12*Math.log2(Math.sqrt(1+k*strain)/(1+strain)),0,3.5);
}
/** Quasistatic fixed-end solution: straight segments between grip constraints.
 * A single grip creates an exact V; multiple grips produce a taut polyline. */
function hold(q:State):void{
 const pins=[...q.grips.values()].sort((a,b)=>a.index-b.index);
 let i0=0,a=q.a;
 for(let k=0;k<=pins.length;k++){
  const i1=k<pins.length?pins[k].index:N,b=k<pins.length?pins[k].target:q.b;
  for(let i=i0;i<=i1;i++){const u=(i-i0)/(i1-i0);const x=a.x+(b.x-a.x)*u,y=a.y+(b.y-a.y)*u;q.p[i].x=q.prev[i].x=x;q.p[i].y=q.prev[i].y=y;}
  i0=i1;a=b;
 }
 q.acc=0;q.awake=true;q.modal=null;measure(q);q.revision=++revision;
}
export function elasticGrab(s:LightString,id:string,t:number,p:Vec2,now:number):boolean{
 const q=state(s),index=clamp(Math.round(t*N),1,N-1);
 if([...q.grips.values()].some(g=>g.index===index))return false;
 const v=q.p[index];q.grips.set(id,{index,target:{...v},offset:{x:v.x-p.x,y:v.y-p.y},speed:0,at:now});hold(q);return true;
}
export function elasticMove(s:LightString,id:string,p:Vec2,now:number):void{
 const q=state(s),g=q.grips.get(id);if(!g||!Number.isFinite(p.x+p.y))return;
 const base=q.rest[g.index],dx=p.x+g.offset.x-base.x,dy=p.y+g.offset.y-base.y;
 const len=Math.max(.06,dist(s.a,s.b)),d=Math.hypot(dx,dy),relative=d/len;
 // Inverse nonlinear force approximation; resistance increases with strain.
 // Monotonic saturation avoids inversion on very large hand motions.
 const resistance=Math.sqrt(1+(1.7+2.4*tension(s))*relative*relative);
 const scale=Math.min(1/resistance,pullLimit(s)/Math.max(1e-8,d));
 const x=clamp(base.x+dx*scale,0,1),y=clamp(base.y+dy*scale,0,1);
 const dt=(now-g.at)/1000;if(dt>0)g.speed=clamp(Math.hypot(x-g.target.x,y-g.target.y)/dt,0,4);
 g.at=now;if(Math.hypot(x-g.target.x,y-g.target.y)<1e-7)return;
 g.target.x=x;g.target.y=y;hold(q);
}
export function elasticCancel(s:LightString):void{states.delete(s);}
export function elasticRelease(s:LightString,id:string):ElasticRelease|null{
 const q=state(s),g=q.grips.get(id);if(!g)return null;
 const d=dist(q.p[g.index],q.rest[g.index]),len=Math.max(.06,dist(s.a,s.b));
 const strain=q.strain,relative=d/len,t=tension(s);
 const energy=clamp((relative*relative*3+strain*.65+strain*strain*3)*(.65+.65*t),0,1);
 const pitchBend=strainPitchBend(s),point={...q.p[g.index]};
 q.grips.delete(id);q.awake=true;q.acc=0;
 if(q.grips.size)hold(q);
 if(d<.008||energy<.002)return null;
 if(s.physics==='classic'&&!q.grips.size)q.modal={time:0,amp:Math.min(1,Math.sqrt(energy)),position:g.index/N,direction:Math.sign((point.y-q.rest[g.index].y)*(s.b.x-s.a.x)-(point.x-q.rest[g.index].x)*(s.b.y-s.a.y))||1};
 return {position:g.index/N,point,energy,velocity:clamp(Math.sqrt(energy)*.85+g.speed*.045,.06,1),pitchBend,brightness:clamp(.32+Math.sqrt(energy)*.48+g.speed*.055+.12*t,.25,.98),durationMs:180+s.sustain*460*Math.sqrt(energy)};
}
/** Contact damping preserves the geometry but absorbs motion. */
export function elasticDamp(s:LightString):void{
 const q=state(s);if(q.grips.size)return;
 if(q.modal){q.modal=null;}
 for(let i=1;i<N;i++){const p=q.p[i],r=q.rest[i];p.x=r.x+(p.x-r.x)*.22;p.y=r.y+(p.y-r.y)*.22;q.prev[i].x=p.x;q.prev[i].y=p.y;}
 measure(q);q.revision=++revision;q.awake=true;
}
export function elasticDrop(s:LightString,id:string):void{
 const q=state(s);if(!q.grips.delete(id))return;
 if(q.grips.size)hold(q);else elasticDamp(s);
}
export function elasticImpulse(s:LightString,t:number,amount:number,direction=1):void{
 const q=state(s),idx=clamp(Math.round(t*N),1,N-1),len=Math.max(.06,dist(s.a,s.b));
 if(q.grips.size)return;
 if(s.physics==='classic'||s.physics==='hybrid'){q.modal={time:0,amp:Math.min(1,amount+(q.modal?.amp??0)*.35),position:t,direction};q.awake=true;return;}
 q.modal=null;
 const nx=-(s.b.y-s.a.y)/len,ny=(s.b.x-s.a.x)/len;
 // A fast sweep can cross between camera frames. Deposit the equivalent
 // triangular displacement instantly, preserving existing node velocities.
 const peak=clamp(amount,0,1)*len*(.065-.035*tension(s))*(.5+(s.sensitivity??.55)*.7)*(direction<0?-1:1);
 for(let i=1;i<N;i++){
  const f=peak*(i<=idx?i/idx:(N-i)/(N-idx)),dx=nx*f,dy=ny*f;
  q.p[i].x+=dx;q.p[i].y+=dy;q.prev[i].x+=dx;q.prev[i].y+=dy;
 }
 measure(q);q.revision=++revision;q.awake=true;
}
/** Fixed-step damped wave, preallocated buffers, sleeping at rest.
 * Courant coefficient < 1; strain-dependent wave speed and fixed endpoints.
 * Visual frequencies are intentionally below acoustic frequencies. */
export function stepElastic(s:LightString,dt:number):void{
 const q=state(s);if(q.grips.size||!q.awake)return;
 if(q.modal){
  const m=q.modal;m.time+=clamp(Number.isFinite(dt)?dt:0,0,.1);const len=Math.max(.0001,dist(q.a,q.b)),nx=-(q.b.y-q.a.y)/len,ny=(q.b.x-q.a.x)/len;
  const decay=Math.exp(-3.2*m.time/Math.max(.15,s.sustain)),freq=3+Math.max(0,s.midi-45)*.08;
  for(let i=1;i<N;i++){const t=i/N,base=q.rest[i],v=(Math.sin(Math.PI*t)*Math.sin(m.time*2*Math.PI*freq+s.phase)+.3*Math.sin(3*Math.PI*t)*Math.sin(m.time*24+s.phase))*m.amp*.019*decay*m.direction;q.p[i].x=q.prev[i].x=base.x+nx*v;q.p[i].y=q.prev[i].y=base.y+ny*v;}
  if(decay*m.amp<.001){for(let i=1;i<N;i++){q.p[i].x=q.prev[i].x=q.rest[i].x;q.p[i].y=q.prev[i].y=q.rest[i].y;}q.modal=null;q.awake=false;}
  measure(q);q.revision=++revision;return;
 }
 q.acc+=clamp(Number.isFinite(dt)?dt:0,0,.1);
 const len=Math.max(.06,dist(s.a,s.b)),t=tension(s),limit=Math.min(.48,len*(.8-.36*t));
 const drag=Math.exp(-H*(3.5+2.2*t)*(.4+1.4*(s.damping??.45))/Math.max(.15,s.sustain));
 let moved=false,activity=0;
 while(q.acc+1e-9>=H){
  q.acc-=H;moved=true;activity=0;
  const wave=clamp(.18+.65*t+q.strain*.22+.08*((s.elasticity??.58)-.58),.17,.91);
  const old=q.p,prev=q.prev,next=q.next;
  for(let i=1;i<N;i++){
   const p=old[i],v=prev[i],a=old[i-1],b=old[i+1],base=q.rest[i];
   let x=p.x+(p.x-v.x)*drag+wave*(a.x+b.x-2*p.x),y=p.y+(p.y-v.y)*drag+wave*(a.y+b.y-2*p.y);
   const dx=x-base.x,dy=y-base.y,scale=Math.min(1,limit/Math.max(1e-8,Math.hypot(dx,dy)));
   x=base.x+dx*scale;y=base.y+dy*scale;
   if(!Number.isFinite(x+y)){x=base.x;y=base.y;}
   next[i].x=x;next[i].y=y;
   activity=Math.max(activity,Math.abs(x-base.x),Math.abs(y-base.y),Math.abs(x-p.x)*4,Math.abs(y-p.y)*4);
  }
  q.prev=old;q.p=next;q.next=prev;measure(q);
 }
 if(moved){
  if(activity<.00012){for(let i=0;i<=N;i++){const {x,y}=q.rest[i];q.p[i].x=q.prev[i].x=q.next[i].x=x;q.p[i].y=q.prev[i].y=q.next[i].y=y;}q.awake=false;q.strain=0;q.acc=0;}
  q.revision=++revision;
 }
}
