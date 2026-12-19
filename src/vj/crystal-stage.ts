import * as T from 'three';
import {cutCrystal} from './visual-geometry.ts';
import type {Signal,VJScene} from './scenes';

// Keep the original 100 fragments and snare-driven burst, but draw them as a
// single orbit around a faceted core. No bitmap or video in the live scene.
export function createCrystalStage():VJScene{
 const root=new T.Group();
 const random=(n:number)=>T.MathUtils.euclideanModulo(Math.sin(78.233*n+19.1)*43758.5453,1);
 const blue=new T.Color(0x268aff),pink=new T.Color(0xf44bff),tint=new T.Color();
 const uniforms={time:{value:0},energy:{value:0},bass:{value:0},air:{value:0}};
 const crystal=new T.Group();
 const body=new T.Mesh(cutCrystal(),new T.ShaderMaterial({
  uniforms,
  vertexShader:`
   varying vec3 local;
   varying vec3 normalView;
   varying vec3 eye;
   void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    normalView=normalMatrix*normal;
    eye=-p.xyz;
    local=position;
    gl_Position=projectionMatrix*p;
   }`,
  fragmentShader:`
   uniform float time,energy,bass;
   varying vec3 local,normalView,eye;
   void main(){
    vec3 n=normalize(normalView);
    vec3 r=reflect(-normalize(eye),n);
    float shine=pow(1.-abs(dot(n,normalize(eye))),2.);
    float line=abs(dot(r,normalize(vec3(.6,1.,.2)))+.15*sin(time));
    float silk=.5+.5*sin(3.8*local.y-2.8*local.z+r.x*6.+time*.45);
    vec3 base=mix(vec3(.02,.29,.95),vec3(.77,.025,1.),.5+.5*sin(r.y*3.+local.x));
    vec3 c=base*(.21+.53*silk+.23*energy+.2*bass)+vec3(.38,.75,1.)*(shine+.18/(.1+line*line*12.));
    gl_FragColor=vec4(c,1.);
   }`
 }));
 const edges=new T.LineSegments(new T.EdgesGeometry(body.geometry,29),new T.LineBasicMaterial({color:0x93d7ff,transparent:true,opacity:.63,depthWrite:false}));
 crystal.add(body,edges);root.add(crystal);
 const count=100;
 const shards=new T.InstancedMesh(cutCrystal(true),new T.MeshStandardMaterial({
   metalness:.37,roughness:.24,emissive:0x453889,emissiveIntensity:.42,
 }),count);
 shards.frustumCulled=false;shards.instanceMatrix.setUsage(T.DynamicDrawUsage);
 const transform=new T.Object3D();
 for(let i=0;i<count;i++)shards.setColorAt(i,tint.copy(blue).lerp(pink,random(i)));
 root.add(shards);
 // A fixed seed on the GPU keeps the ring legible at rest. Animation uses
 // the existing rhythm clock, respecting strict silence and reduced motion.
 const dots=6400,seed=new Float32Array(dots*3);
 for(let i=0;i<seed.length;i++)seed[i]=random(i);
 const field=new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(seed,3));
 const dust=new T.Points(field,new T.ShaderMaterial({
   uniforms,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
   vertexShader:`
    uniform float time,energy,bass,air;
    varying vec3 color;
    void main(){
     vec3 s=position;
     float a=6.283185*s.x+time*.33;
     float lane=step(.5,s.z)*2.-1.;
     float spread=pow(s.y,4.);
     float r=2.72+.53*cos(a*2.+lane)+spread*(.92+.38*bass);
     vec3 p=vec3(cos(a)*r, .75*sin(a*2.+.7*lane)+.18*lane+spread*sin(s.z*73.), sin(a)*r);
     p.x*=1.38;
     p.y+=.32*p.x;
     if(s.y>.95)p=(s-.47)*vec3(24.,18.,24.)-vec3(0.,8.,2.);
     vec4 v=modelViewMatrix*vec4(p,1.);
     float mixValue=.5+.5*sin(a*2.+lane+time*.45);
     color=mix(vec3(.01,.44,1.),vec3(.86,.06,1.),mixValue)*(.43+.49*s.z+.45*energy+.36*air);
     gl_PointSize=clamp((1.5+3.4*s.z*s.z+energy)*6./max(.1,-v.z),1.,7.);
     gl_Position=projectionMatrix*v;
    }`,
   fragmentShader:`
    varying vec3 color;
    void main(){vec2 uv=gl_PointCoord-.5;gl_FragColor=vec4(color,exp(-dot(uv,uv)*14.));}`
 }));
 dust.frustumCulled=false;root.add(dust);
 const floor=new T.Mesh(new T.PlaneGeometry(38,38),new T.ShaderMaterial({
  uniforms,side:T.DoubleSide,
  vertexShader:`varying vec2 plane;void main(){plane=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
   uniform float time,bass,energy;
   varying vec2 plane;
   void main(){
    vec2 p=plane;
    float r=length(p);
    float ripples=.5+.5*sin(r*15.-time*2.+sin(p.x*7.+time*.41)*.63);
    float fade=1./(1.+.19*r*r);
    vec3 tint=mix(vec3(.01,.19,.95),vec3(.55,.026,.95),.5+.5*sin(p.y+p.x*.72));
    vec3 c=vec3(.002,.006,.025)+tint*fade*(.11+.24*ripples+.3*energy+.17*bass);
    c+=vec3(.38,.42,.85)*fade/(1.+100.*pow(abs(r-2.5-energy*.3),2.));
    gl_FragColor=vec4(c,1.);
   }`
 }));
 floor.rotation.x=-Math.PI/2;floor.position.y=-1.83;root.add(floor);
 root.userData.physicalMode='实时晶体 · 律动粒子';
 root.userData.disposeGpu=()=>shards.dispose();
 return {root,update(f:Signal){
  const energy=f.power*Math.max(f.kick,f.onset*.65,(f.physics?.impact??0)*.8);
  const snare=f.snare*f.power;
  uniforms.time.value=f.time;uniforms.energy.value=energy;
  uniforms.bass.value=f.power*Math.max(f.bass,f.low*.8);
  uniforms.air.value=f.power*Math.max(f.hat,f.high);
  crystal.rotation.set(.12+f.melody*.12,f.time*.34+.12,.09);
  crystal.scale.setScalar(1+energy*.14+snare*.1);
  const visible=f.reduced?3000:(f.gpuQuality??1)<.7?4300:dots;
  field.setDrawRange(0,visible);
  for(let i=0;i<count;i++){
    const a=i*2.39996,r=2.45+random(i)*.92+snare*2.4+energy*.55;
    const x=Math.cos(a)*r*1.36;
    transform.position.set(x,.32*x+.74*Math.sin(2*a+.7)+(random(i+44)-.5)*(.45+snare),Math.sin(a)*r);
    transform.rotation.set(i+f.time*.25,i*.3,i*.8);
    const size=.21+.21*random(i+20)+snare*.7;
    transform.scale.set(size,size*1.35,size);
    transform.updateMatrix();
    shards.setMatrixAt(i,transform.matrix);
  }
  shards.rotation.y+=f.dt*.16;
  shards.instanceMatrix.needsUpdate=true;
 }};
}
