import type {LightString,Vec2} from './geometry.ts';
import {curvePoints,elasticRevision} from './elastic-string.ts';
type Ball={p:Vec2;v:Vec2;age:number;hue:number;size:number;cool:Map<number,number>};
export type BallEmitter={id:number;p:Vec2;angle:number;speed:number;frequency:number;size:number;hue:number;mode:'manual'|'auto'|'beat';next:number};
type Hit=(s:LightString,v:number,p:Vec2,t:number,dir:number)=>void;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const H=1/240;
// A pluck can deform a string *inside* the hit callback. Cache the bounds of
// the actual polyline, not the undeformed chord, and invalidate per revision
// rather than per video frame. This also handles grips and editor revisions.
type Bounds={revision:number;minX:number;maxX:number;minY:number;maxY:number};
const bounds=new WeakMap<LightString,Bounds>();
function candidate(s:LightString,p:Vec2,rx:number,ry:number){
 const revision=elasticRevision(s);
 let box=bounds.get(s);
 if(!box||box.revision!==revision){
  if(!box){
   box={revision,minX:0,maxX:0,minY:0,maxY:0};
   bounds.set(s,box);
  }
  box.minX=box.minY=Infinity;
  box.maxX=box.maxY=-Infinity;
  for(const point of curvePoints(s)){
   box.minX=Math.min(box.minX,point.x);
   box.maxX=Math.max(box.maxX,point.x);
   box.minY=Math.min(box.minY,point.y);
   box.maxY=Math.max(box.maxY,point.y);
  }
  box.revision=revision;
 }
 return p.x>=box.minX-rx&&p.x<=box.maxX+rx&&p.y>=box.minY-ry&&p.y<=box.maxY+ry;
}
export class BallStage{
 readonly emitters:BallEmitter[]=[{id:1,p:{x:.5,y:.24},angle:90,speed:.15,frequency:1/.65,size:.015,hue:185,mode:'manual',next:0}];selected=1;private nextId=2;gravity=.85;bounce=.88;friction=.01;paused=false;
 get current(){return this.emitters.find(e=>e.id===this.selected)??this.emitters[0];}
 get emitter(){return this.current.p;}set emitter(p:Vec2){this.moveEmitter(p);}
 get auto(){return this.current.mode==='auto';}set auto(v:boolean){this.current.mode=v?'auto':'manual';this.current.next=0;}
 addEmitter(){if(this.emitters.length>=8)return;const id=this.nextId++;this.emitters.push({id,p:{x:clamp(.3+.08*this.emitters.length,.05,.95),y:.24},angle:90,speed:.15,frequency:1.5,size:.015,hue:(id*75)%360,mode:'manual',next:0});this.selected=id;}
 exportEmitters(){return {selected:this.selected,emitters:this.emitters.map(e=>({...e,p:{...e.p},next:0}))};}
 validateEmitters(data:unknown){const v=data as ReturnType<BallStage['exportEmitters']>;if(!v||!Array.isArray(v.emitters)||v.emitters.length<1||v.emitters.length>8||!v.emitters.every(e=>e&&Number.isInteger(e.id)&&e.id>0&&e.p&&Number.isFinite(e.p.x+e.p.y)&&e.p.x>=.04&&e.p.x<=.96&&e.p.y>=.08&&e.p.y<=.85&&Number.isFinite(e.angle+e.speed+e.frequency+e.size+e.hue)&&e.angle>=0&&e.angle<360&&e.speed>=.05&&e.speed<=1.8&&e.frequency>=.25&&e.frequency<=4&&e.size>=.008&&e.size<=.035&&e.hue>=0&&e.hue<360&&['manual','auto','beat'].includes(e.mode))||new Set(v.emitters.map(e=>e.id)).size!==v.emitters.length||!v.emitters.some(e=>e.id===v.selected))throw Error('无效发球点工程');return {selected:v.selected,emitters:v.emitters.map(e=>({...e,p:{...e.p},next:0}))};}
 restoreEmitters(v:ReturnType<BallStage['exportEmitters']>){this.clear();this.emitters.splice(0,this.emitters.length,...v.emitters);this.selected=v.selected;this.nextId=Math.max(...v.emitters.map(e=>e.id))+1;}
 removeEmitter(){if(this.emitters.length<=1)return;const i=this.emitters.findIndex(e=>e.id===this.selected);if(i>=0){this.beatPeriods.delete(this.emitters[i].id);this.emitters.splice(i,1);}this.selected=this.emitters[0].id;}
 findEmitter(p:Vec2){return [...this.emitters].sort((a,b)=>Math.hypot(a.p.x-p.x,a.p.y-p.y)-Math.hypot(b.p.x-p.x,b.p.y-p.y)).find(e=>Math.hypot(e.p.x-p.x,e.p.y-p.y)<.065);}
 readonly balls:Ball[]=[];private clock=0;private acc=0;private beatPeriods=new Map<number,number>();private lastAudioTime=0;
 moveEmitter(p:Vec2){this.current.p={x:clamp(p.x,.04,.96),y:clamp(p.y,.08,.85)};}
 spawn(id=this.selected){const e=this.emitters.find(e=>e.id===id);if(!e)return;if(this.balls.length>=24)this.balls.shift();const a=e.angle*Math.PI/180;this.balls.push({p:{...e.p},v:{x:Math.cos(a)*e.speed,y:Math.sin(a)*e.speed},age:0,hue:e.hue,size:e.size,cool:new Map()});}
 clear(){this.balls.length=0;this.acc=0;this.beatPeriods.clear();this.lastAudioTime=0;for(const e of this.emitters)e.next=0;}
 step(dt:number,aspect:number,strings:readonly LightString[],hit:Hit,bpm=120,audioTime=0){
  if(this.paused||!Number.isFinite(dt+aspect)||aspect<=0)return;
  this.acc+=clamp(dt,0,.1);
  const validClock=Number.isFinite(audioTime)&&audioTime>0;
  const clockReset=validClock&&audioTime<this.lastAudioTime;
  for(const e of this.emitters){
   if(e.mode!=='beat'){this.beatPeriods.delete(e.id);continue;}
   if(!validClock){this.beatPeriods.delete(e.id);e.next=0;continue;}
   const period=60/clamp(Number.isFinite(bpm)?bpm:120,30,240)/clamp(Number.isFinite(e.frequency)?e.frequency:1,.25,4);
   const nextBoundary=(Math.floor(audioTime/period+1e-9)+1)*period;
   // Re-quantize on tempo/subdivision changes and audio-clock resets; never replay missed beats.
   if(clockReset||e.next<=0||this.beatPeriods.get(e.id)!==period){this.beatPeriods.set(e.id,period);e.next=nextBoundary;continue;}
   if(audioTime+1e-9>=e.next){this.spawn(e.id);e.next=nextBoundary;}
  }
  this.lastAudioTime=validClock?audioTime:0;
  while(this.acc+1e-9>=H){this.acc-=H;this.clock+=H;
   for(const e of this.emitters)if(e.mode==='auto'&&this.clock>=e.next){this.spawn(e.id);e.next=this.clock+1/Math.max(.25,e.frequency);}
   for(const b of this.balls){const radius=b.size;b.age+=H;b.v.y+=this.gravity*H;b.v.x*=Math.max(0,1-this.friction*H);b.v.y*=Math.max(0,1-this.friction*H);
    const speed=Math.hypot(b.v.x,b.v.y),limit=Math.min(1,1.8/Math.max(.001,speed));b.v.x*=limit;b.v.y*=limit;
    b.p.x+=b.v.x*H/aspect;b.p.y+=b.v.y*H;
    const rx=radius/aspect;
    if(b.p.x<rx||b.p.x>1-rx){b.p.x=clamp(b.p.x,rx,1-rx);b.v.x*=-this.bounce;}
    if(b.p.y<radius){b.p.y=radius;b.v.y=Math.abs(b.v.y)*this.bounce;}
    // Finite-radius collision against the current deformed string polyline.
    for(const s of strings){
     if(!candidate(s,b.p,rx,radius))continue;
     const pts=curvePoints(s);let best=radius*radius,contact:Vec2|null=null,normal:Vec2|null=null,pos=0;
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
 draw(canvas:HTMLCanvasElement,strings:readonly LightString[],paper:boolean,active:boolean,camera:boolean,look?:{stringWidth:number;stringOpacity:number;stringGlow:number}){
  if(!paper&&!active){if(!canvas.hidden){canvas.getContext('2d')?.clearRect(0,0,canvas.width,canvas.height);canvas.hidden=true;}return;}
  canvas.hidden=false;
  const dpr=Math.min(2,window.devicePixelRatio||1),w=Math.max(1,Math.round(canvas.clientWidth*dpr)),h=Math.max(1,Math.round(canvas.clientHeight*dpr));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  const ctx=canvas.getContext('2d');if(!ctx)return;ctx.clearRect(0,0,w,h);
  if(paper){
   ctx.fillStyle=camera?'rgba(243,240,231,.84)':'#f3f0e7';ctx.fillRect(0,0,w,h);ctx.lineCap='round';ctx.lineJoin='round';
   for(const s of strings){const pts=curvePoints(s),color='hsl('+Math.round(s.color*360)+' 55% 49%)';
    ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p.x*w,p.y*h):ctx.moveTo(p.x*w,p.y*h));
    const width=Math.max(.7,Math.min(4,s.width??look?.stringWidth??2.5));ctx.globalAlpha=look?.stringOpacity??1;
    ctx.strokeStyle='#252932';ctx.lineWidth=width*2.6*dpr;if(!look||look.stringGlow>0)ctx.stroke();ctx.strokeStyle=color;ctx.lineWidth=width*1.2*dpr;ctx.stroke();
    if(s.energy>.03){ctx.globalAlpha=s.energy*.22;ctx.lineWidth=17*dpr;ctx.stroke();ctx.globalAlpha=1;}
    ctx.globalAlpha=look?.stringOpacity??1;for(const p of [s.a,s.b]){ctx.beginPath();ctx.arc(p.x*w,p.y*h,5*dpr,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#252932';ctx.lineWidth=2*dpr;ctx.stroke();}
   }ctx.globalAlpha=1;
  }
  if(!active)return;
  for(const e of this.emitters){const x=e.p.x*w,y=e.p.y*h,a=e.angle*Math.PI/180,dx=Math.cos(a)*35*dpr,dy=Math.sin(a)*35*dpr;ctx.strokeStyle=e.id===this.selected?'#ffcf75':'hsl('+e.hue+' 70% 65%)';ctx.lineWidth=2.5*dpr;ctx.beginPath();ctx.arc(x,y,13*dpr,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+dx,y+dy);ctx.lineTo(x+dx-Math.cos(a-.45)*9*dpr,y+dy-Math.sin(a-.45)*9*dpr);ctx.moveTo(x+dx,y+dy);ctx.lineTo(x+dx-Math.cos(a+.45)*9*dpr,y+dy-Math.sin(a+.45)*9*dpr);ctx.stroke();ctx.fillStyle=ctx.strokeStyle;ctx.font=11*dpr+'px system-ui';ctx.fillText(String(e.id),x+15*dpr,y-9*dpr);}
  for(const b of this.balls){
   const x=b.p.x*w,y=b.p.y*h,r=b.size*h;
   ctx.beginPath();
   ctx.arc(x,y,r,0,Math.PI*2);
   if(paper)ctx.fillStyle='hsl('+b.hue+' 66% 58%)';
   else{
    // Surface, highlight and edge shading all fit inside the collision disc.
    const glass=ctx.createRadialGradient(x-r*.32,y-r*.38,0,x,y,r);
    glass.addColorStop(0,'#ffffff');
    glass.addColorStop(.29,'hsl('+b.hue+' 95% 76%)');
    glass.addColorStop(.82,'hsl('+b.hue+' 85% 38%)');
    glass.addColorStop(1,'hsl('+b.hue+' 96% 78%)');
    ctx.fillStyle=glass;
   }
   ctx.fill();ctx.strokeStyle=paper?'#252932':'#e9faff';ctx.lineWidth=paper?2*dpr:Math.min(r*.28,1.3*dpr);ctx.stroke();
  }
 }
}
