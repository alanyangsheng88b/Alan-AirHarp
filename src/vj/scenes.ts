import {createCrystalStage} from './crystal-stage';
import {buildClockwork,buildCity} from './visual-geometry.ts';
import {createPianoScene} from './piano-scene';
import type {PianoFrame} from '../piano-model';
import {createGpuGalaxy} from './gpu-galaxy';
import {createFerrofluid,createOcean} from './gpu-surfaces';
import {createFaultline} from './faultline';
import * as T from 'three';
import type {PhysicsFrame} from './rhythm-physics';
import type {PhysicalHit} from './gpu-step-plan';
export type Signal={piano?:PianoFrame;gpuQuality?:number;trail?:number;magnetStrength?:number;magnetAngle?:number;magnetSpacing?:number;physicalHits?:readonly PhysicalHit[];physicalDt?:number;physicalFrozen?:boolean;physicalEpoch?:number;physics?:PhysicsFrame;time:number;dt:number;kick:number;bass:number;snare:number;hat:number;melody:number;low:number;mid:number;high:number;rms:number;pitch:number;onset:number;power:number;reduced:boolean;beat:number;beatPhase:number;barPhase:number;downbeat:number;offbeat:number;locked:boolean};
export type VJScene={root:T.Group;update:(f:Signal)=>void};
type Factory=(renderer?:T.WebGLRenderer)=>VJScene;
const sin=Math.sin,cos=Math.cos,pi=Math.PI;
const mat=(color:number,metal=.65)=>new T.MeshStandardMaterial({color,metalness:metal,roughness:.28,emissive:color,emissiveIntensity:.12});
const glow=(color:number)=>new T.MeshBasicMaterial({color});
const mesh=(g:T.BufferGeometry,m:T.Material)=>new T.Mesh(g,m);
const make=(fn:(r:T.Group)=>VJScene['update']):Factory=>()=>{const root=new T.Group();return{root,update:fn(root)};};
const random=(i:number)=>{const v=sin(i*78.233+19.1)*43758.5453;return v-Math.floor(v);};
const palette=[0x49d9ff,0xa27aff,0xff7a48,0x99f6dd];
const ring=(radius:number,tube=.025,color=0x42cbff)=>mesh(new T.TorusGeometry(radius,tube,8,96),glow(color));
const beat=(f:Signal)=>f.power*Math.max(0,f.kick,f.onset*.65,(f.physics?.impact??0)*.8);
const bass=(f:Signal)=>f.power*Math.max(f.bass,f.low*.8);
const high=(f:Signal)=>f.power*Math.max(f.hat,f.high);
const pointCloud=(n:number,color:number,size=.035)=>{
 const g=new T.BufferGeometry(),p=new Float32Array(n*3);g.setAttribute('position',new T.BufferAttribute(p,3));
 return new T.Points(g,new T.PointsMaterial({color,size,transparent:true,opacity:.85,depthWrite:false,blending:T.AdditiveBlending}));
};
const positions=(p:T.Points)=>p.geometry.getAttribute('position') as T.BufferAttribute;
function surface(w:number,h:number,segments:number,color:number,fn:(x:number,y:number,t:number,f:Signal)=>number):Factory{
 return make(r=>{const g=new T.PlaneGeometry(w,h,segments,segments),m=mat(color);m.side=T.DoubleSide;
 const ob=mesh(g,m);ob.rotation.x=-pi/2;r.add(ob);const grid=new T.Mesh(g,new T.MeshBasicMaterial({color:0x61caff,wireframe:true,transparent:true,opacity:.18}));ob.add(grid);
 const p=g.getAttribute('position');return f=>{for(let i=0;i<p.count;i++)p.setZ(i,fn(p.getX(i),p.getY(i),f.time,f));p.needsUpdate=true;g.computeVertexNormals();m.emissiveIntensity=.08+high(f)*.5;};});
}
const fault=createFaultline;
const crystal:Factory=()=>createCrystalStage();
const mechanical=make(root=>{const update=buildClockwork(root,palette);return f=>update(f,beat(f),bass(f));});
const city=make(root=>{const update=buildCity(root,random);return f=>update(f,bass(f),high(f));});
const morph=make(r=>{const g=new T.SphereGeometry(1.65,48,32),p=g.getAttribute('position'),base=Float32Array.from(p.array),m=mat(0x9ba9ff);r.add(mesh(g,m));return f=>{const a=Math.min(1,.15+bass(f)*.65+f.melody*.35);for(let i=0;i<p.count;i++){let x=base[i*3],y=base[i*3+1],z=base[i*3+2],s=1.65/Math.max(Math.abs(x),Math.abs(y),Math.abs(z)),v=1+beat(f)*.14+f.mid*.18*sin(x*6+f.time*3);p.setXYZ(i,x*(1+a*(s-1))*v,y*(1+a*(s-1))*v,z*(1+a*(s-1))*v);}p.needsUpdate=true;g.computeVertexNormals();r.rotation.y+=f.dt*.23;};});
const ferro=createFerrofluid;
const ocean=createOcean;
const liquid=make(r=>{const g=new T.SphereGeometry(.45,24,16),m=mat(0xb1b8d1,1),blobs:T.Mesh[]=[];for(let i=0;i<18;i++){const p=mesh(g,m);r.add(p);blobs.push(p);}return f=>{blobs.forEach((p,i)=>{const a=i*2.4+f.time*.4,d=.8+bass(f)*.9+sin(f.time*.8+i)*.55+f.snare*.5;p.position.set(cos(a)*d,sin(a*1.7)*1.1,sin(a)*d);p.scale.setScalar(.7+f.mid+random(i)*.6);});};});
const terrain=surface(11,11,48,0x683b92,(x,y,t,f)=>Math.abs(sin(x*.75+y*.3+t*.3)*cos(y*.68))* (.5+2*bass(f))+Math.sin(x*2-y*.5+t)*f.mid*.5-beat(f)*Math.exp(-(x*x+y*y)*.25));
const cymatics=make(r=>{const p=pointCloud(3600,0xffcf92,.04),a=positions(p);r.add(p);return f=>{const n=3+Math.floor((f.pitch%12)/2),m=5;for(let i=0;i<a.count;i++){const x=(random(i)*2-1)*3.1,z=(random(i+5000)*2-1)*3.1,v=sin(n*x)*sin(m*z)-sin(m*x)*sin(n*z);const y=Math.abs(v)*(.15+bass(f)*.75)+f.snare*.2*sin(x*8+z*8);a.setXYZ(i,x,y-.7,z);}a.needsUpdate=true;const material=p.material as T.PointsMaterial;material.opacity=.48+Math.min(.5,f.rms*2);};});
const planet=make(r=>{const g=new T.IcosahedronGeometry(1.5,4),p=g.getAttribute('position'),base=Float32Array.from(p.array);r.add(mesh(g,mat(0x327ebb)));const halo=ring(2.2,.045,0xf1a35d);halo.rotation.x=.9;r.add(halo);return f=>{for(let i=0;i<p.count;i++){const x=base[i*3],y=base[i*3+1],z=base[i*3+2],s=1+bass(f)*.22*sin(y*7+f.time*4)+beat(f)*.1;p.setXYZ(i,x*s,y*s,z*s);}p.needsUpdate=true;g.computeVertexNormals();halo.rotation.z+=f.dt*(.25+f.hat*2);halo.scale.setScalar(1+f.snare*.22);r.rotation.y+=f.dt*.2;};});
const cpuGalaxy=make(r=>{const p=pointCloud(5000,0x93bdff,.035),a=positions(p);r.add(p);return f=>{for(let i=0;i<a.count;i++){const radius=.12+Math.pow(random(i),.65)*3.8,angle=i%4*pi/2+radius*1.4+random(i+900)*.45+f.time*.12+f.melody*(f.pitch-60)*.015;const scale=1+beat(f)*.35-bass(f)*.12+(f.physics?.elastic??0)*.12;a.setXYZ(i,cos(angle)*radius*scale,(random(i+4)-.5)*.25*(1+f.snare*4),sin(angle)*radius*scale);}a.needsUpdate=true;r.rotation.x=.4;};});
const galaxy:Factory=renderer=>createGpuGalaxy(renderer)??cpuGalaxy();
const tunnel=make(r=>{const rings:T.Mesh[]=[];for(let i=0;i<24;i++){const o=ring(1.7,.035,palette[i%4]);r.add(o);rings.push(o);}return f=>{rings.forEach((o,i)=>{o.position.z=4-((i*.6+(f.locked?f.barPhase*14.4:f.time))%14.4);o.scale.setScalar(1+beat(f)*.15+sin(i*.65+f.time)*.14);o.rotation.z=f.time*.1+i*.09;});};});
const blackhole=make(r=>{r.add(mesh(new T.SphereGeometry(.8,32,24),glow(0x010105)));const p=pointCloud(4500,0xff9d50,.035),a=positions(p);r.add(p);return f=>{for(let i=0;i<a.count;i++){const d=(.9+random(i)*3.1)*(1-.22*bass(f)+.12*beat(f)),theta=random(i+9)*2*pi+f.time*(.6+1/d),h=(random(i+29)-.5)*.2;a.setXYZ(i,cos(theta)*d,h+sin(theta*3)*f.low*.13,sin(theta)*d);}a.needsUpdate=true;r.rotation.x=.32+beat(f)*.05;};});
const nebula=make(r=>{const p=pointCloud(7000,0xa26aff,.07),a=positions(p);r.add(p);return f=>{for(let i=0;i<a.count;i++){const x=(random(i)-.5)*6,y=(random(i+7)-.5)*3,z=(random(i+17)-.5)*4;const wave=sin(x+y+f.time*.3);a.setXYZ(i,x+wave*bass(f),y+sin(z*2+f.time*.4)*(.5+f.snare*.8),z+cos(y+x)*.7);}a.needsUpdate=true;r.rotation.y+=f.dt*.08;};});
const ribbon=make(r=>{const lines:T.Line[]=[];for(let j=0;j<5;j++){const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(240*3),3));const l=new T.Line(g,new T.LineBasicMaterial({color:palette[j%4]}));r.add(l);lines.push(l);}return f=>{lines.forEach((l,j)=>{const p=l.geometry.getAttribute('position');for(let i=0;i<p.count;i++){const x=i/239*8-4,a=x*(1+f.pitch%12/10)+f.time*1.5+j*.65;p.setXYZ(i,x,sin(a)*(.5+f.melody*f.power)+j*.14,cos(a)*(.6+bass(f))+f.hat*.12*sin(i*2));}p.needsUpdate=true;});};});
const sculpture=make(r=>{const beads:T.Mesh[]=[];const g=new T.IcosahedronGeometry(.13,1);for(let i=0;i<80;i++){const p=mesh(g,mat(palette[i%4]));r.add(p);beads.push(p);}return f=>{beads.forEach((p,i)=>{const a=i*.24+f.time*.35,d=1.3+sin(i*.3+f.pitch*.15)*.5;p.position.set(cos(a)*d,(i/79-.5)*3+sin(a*2)*f.melody+(f.pitch-60)*.025*f.melody,sin(a)*d);p.scale.setScalar(1+f.melody*f.power*2*random(i));});};});
const laser=make(r=>{const lights:T.Mesh[]=[];const g=new T.ConeGeometry(.18,5,8,1,true),m=new T.MeshBasicMaterial({color:0x54f9b5,transparent:true,opacity:.19,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending});for(let i=0;i<12;i++){const p=mesh(g,m);p.position.set((i-5.5)*.45,.2,-1.8);r.add(p);lights.push(p);}return f=>{lights.forEach((p,i)=>{p.rotation.z=sin((f.locked?f.barPhase*2*pi:f.time*.9)+i*.55)*(.5+beat(f)*.45)+f.snare*.3*(i%2?-1:1);p.rotation.x=.3+cos(f.time*.7+i)*.35;});m.opacity=.12+high(f)*.3;};});
const kaleido=make(r=>{const parts:T.Group[]=[];for(let i=0;i<12;i++){const g=new T.Group();g.rotation.z=i*pi/6;for(let j=0;j<5;j++){const p=mesh(new T.OctahedronGeometry(.22+j*.035),mat(palette[j%4]));p.position.set(.65+j*.42,0,sin(j)*.32);g.add(p);}r.add(g);parts.push(g);}return f=>{parts.forEach((g,i)=>{g.rotation.x=sin(f.time*.55+i*.2)*.3+f.mid*.4+f.snare*.65*(i%2?-1:1);g.scale.setScalar(1+beat(f)*.35);});r.rotation.z+=f.dt*.15;};});
const dna=make(r=>{const beads:T.Mesh[]=[];const bars:T.Mesh[]=[];const g=new T.SphereGeometry(.105,10,8),m=mat(0x55ddff),m2=mat(0xff9478),stick=new T.CylinderGeometry(.025,.025,1,6);for(let i=0;i<38;i++){for(let j=0;j<2;j++){const p=mesh(g,j?m2:m);r.add(p);beads.push(p);}const b=mesh(stick,mat(0x596f91));r.add(b);bars.push(b);}return f=>{for(let i=0;i<38;i++){const a=i*.46+f.time*.6,d=.65+bass(f)*.45,y=(i-18.5)*(.15+beat(f)*.035);const x=cos(a)*d,z=sin(a)*d;beads[i*2].position.set(x,y,z);beads[i*2+1].position.set(-x,y,-z);const b=bars[i];b.position.set(0,y,0);b.scale.y=2*d;b.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(x,0,z).normalize());}r.rotation.y+=f.dt*.12;};});
export const scenes:readonly {id:string;label:string;create:Factory}[]=[
{id:'fault',label:'断层地形',create:fault},{id:'crystal',label:'晶体爆裂',create:crystal},{id:'mechanical',label:'机械核心',create:mechanical},{id:'city',label:'频谱城市',create:city},{id:'morph',label:'几何变形',create:morph},
{id:'ferro',label:'磁性流体',create:ferro},{id:'ocean',label:'音乐海洋',create:ocean},{id:'liquid',label:'液态金属',create:liquid},{id:'terrain',label:'声音地形',create:terrain},{id:'cymatics',label:'声音振型',create:cymatics},
{id:'planet',label:'能量星球',create:planet},{id:'galaxy',label:'粒子星系',create:galaxy},{id:'tunnel',label:'无限隧道',create:tunnel},{id:'blackhole',label:'黑洞',create:blackhole},{id:'nebula',label:'宇宙星云',create:nebula},
{id:'ribbon',label:'霓虹光带',create:ribbon},{id:'sculpture',label:'音乐雕塑',create:sculpture},{id:'laser',label:'激光舞台',create:laser},{id:'kaleido',label:'三维万花筒',create:kaleido},{id:'dna',label:'声音双螺旋',create:dna},{id:'piano',label:'Piano Studio · 钢琴光条',create:createPianoScene}];
export function disposeScene(root:T.Group){root.userData.disposeGpu?.();const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();root.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Points||o instanceof T.Line){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());root.removeFromParent();}
