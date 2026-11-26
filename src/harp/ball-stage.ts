import type {LightString,Vec2} from './geometry.ts';
import {curvePoints} from './elastic-string.ts';
type Ball={p:Vec2;v:Vec2;age:number;hue:number;cool:Map<number,number>};
type Hit=(s:LightString,v:number,p:Vec2,t:number,dir:number)=>void;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const radius=.015,H=1/240;
export class BallStage{
 emitter:Vec2={x:.5,y:.24};gravity=.85;bounce=.88;auto=false;paused=false;
 readonly balls:Ball[]=[];private clock=0;private next=0;private acc=0;private count=0;
 moveEmitter(p:Vec2){this.emitter={x:clamp(p.x,.04,.96),y:clamp(p.y,.08,.85)};}
 spawn(){if(this.balls.length>=24)this.balls.shift();this.balls.push({p:{...this.emitter},v:{x:0,y:.15},age:0,hue:(this.count++*137.5)%360,cool:new Map()});}
 clear(){this.balls.length=0;this.next=this.clock;}
 step(dt:number,aspect:number,strings:readonly LightString[],hit:Hit){
  if(this.paused||!Number.isFinite(dt+aspect)||aspect<=0)return;
  this.acc+=clamp(dt,0,.1);
  while(this.acc+1e-9>=H){this.acc-=H;this.clock+=H;
   if(this.auto&&this.clock>=this.next){this.spawn();this.next=this.clock+.65;}
   for(const b of this.balls){b.age+=H;b.v.y+=this.gravity*H;
    const speed=Math.hypot(b.v.x,b.v.y),limit=Math.min(1,1.8/Math.max(.001,speed));b.v.x*=limit;b.v.y*=limit;
    b.p.x+=b.v.x*H/aspect;b.p.y+=b.v.y*H;
    const rx=radius/aspect;
    if(b.p.x<rx||b.p.x>1-rx){b.p.x=clamp(b.p.x,rx,1-rx);b.v.x*=-this.bounce;}
    if(b.p.y<radius){b.p.y=radius;b.v.y=Math.abs(b.v.y)*this.bounce;}
    // Finite-radius collision against the current deformed string polyline.
    for(const s of strings){const pts=curvePoints(s);let best=radius*radius,contact:Vec2|null=null,normal:Vec2|null=null,pos=0;
     for(let i=0;i<pts.length-1;i++){
      const a=pts[i],c=pts[i+1],dx=(c.x-a.x)*aspect,dy=c.y-a.y,px=(b.p.x-a.x)*aspect,py=b.p.y-a.y;
      const u=clamp((px*dx+py*dy)/Math.max(1e-12,dx*dx+dy*dy),0,1),ex=px-u*dx,ey=py-u*dy,d=ex*ex+ey*ey;
      if(d>=best)continue;best=d;pos=(i+u)/(pts.length-1);contact={x:a.x+(c.x-a.x)*u,y:a.y+dy*u};
      const len=Math.sqrt(d),l=Math.max(1e-9,Math.hypot(dx,dy));normal=len>1e-8?{x:ex/len,y:ey/len}:{x:-dy/l,y:dx/l};
     }
     if(!contact||!normal)continue;const vn=b.v.x*normal.x+b.v.y*normal.y;
     b.p.x=contact.x+normal.x*(radius+.0005)/aspect;b.p.y=contact.y+normal.y*(radius+.0005);
     if(vn>=0)continue;b.v.x-=(1+this.bounce)*vn*normal.x;b.v.y-=(1+this.bounce)*vn*normal.y;
     if(-vn>.06&&this.clock-(b.cool.get(s.id)??-Infinity)>.095){b.cool.set(s.id,this.clock);const dir=Math.sign((s.b.x-s.a.x)*(-normal.y)-(s.b.y-s.a.y)*(-normal.x/aspect))||1;hit(s,clamp(-vn*.85,.12,1),contact,pos,dir);}
    }
   }
   for(let i=this.balls.length-1;i>=0;i--)if(this.balls[i].p.y>1.05||this.balls[i].age>30)this.balls.splice(i,1);
  }
 }
 draw(canvas:HTMLCanvasElement,strings:readonly LightString[],paper:boolean,active:boolean,camera:boolean){
  if(!paper&&!active){if(!canvas.hidden){canvas.getContext('2d')?.clearRect(0,0,canvas.width,canvas.height);canvas.hidden=true;}return;}
  canvas.hidden=false;
  const dpr=Math.min(2,window.devicePixelRatio||1),w=Math.max(1,Math.round(canvas.clientWidth*dpr)),h=Math.max(1,Math.round(canvas.clientHeight*dpr));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  const ctx=canvas.getContext('2d');if(!ctx)return;ctx.clearRect(0,0,w,h);
  if(paper){
   ctx.fillStyle=camera?'rgba(243,240,231,.84)':'#f3f0e7';ctx.fillRect(0,0,w,h);ctx.lineCap='round';ctx.lineJoin='round';
   for(const s of strings){const pts=curvePoints(s),color='hsl('+Math.round(s.color*360)+' 55% 49%)';
    ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p.x*w,p.y*h):ctx.moveTo(p.x*w,p.y*h));
    ctx.strokeStyle='#252932';ctx.lineWidth=7*dpr;ctx.stroke();ctx.strokeStyle=color;ctx.lineWidth=3*dpr;ctx.stroke();
    if(s.energy>.03){ctx.globalAlpha=s.energy*.22;ctx.lineWidth=17*dpr;ctx.stroke();ctx.globalAlpha=1;}
    for(const p of [s.a,s.b]){ctx.beginPath();ctx.arc(p.x*w,p.y*h,5*dpr,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#252932';ctx.lineWidth=2*dpr;ctx.stroke();}
   }
  }
  if(!active)return;
  ctx.strokeStyle=paper?'#252932':'#a5eaff';ctx.lineWidth=2.5*dpr;ctx.beginPath();ctx.arc(this.emitter.x*w,this.emitter.y*h,13*dpr,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.arc(this.emitter.x*w,this.emitter.y*h,4*dpr,0,Math.PI*2);ctx.fillStyle=ctx.strokeStyle;ctx.fill();
  for(const b of this.balls){ctx.beginPath();ctx.arc(b.p.x*w,b.p.y*h,radius*h,0,Math.PI*2);ctx.fillStyle='hsl('+b.hue+' 66% 58%)';ctx.fill();ctx.strokeStyle=paper?'#252932':'#e9faff';ctx.lineWidth=2*dpr;ctx.stroke();}
 }
}
