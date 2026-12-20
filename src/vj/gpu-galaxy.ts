import * as T from 'three';
import {GPUComputationRenderer} from 'three/addons/misc/GPUComputationRenderer.js';
import {physicalSteps} from './gpu-step-plan';
import type {Signal,VJScene} from './scenes';

// Original bounded particle integrator. Position/age and velocity/energy
// live in ping-pong textures. No particle readback during animation.
const shared=`
uniform float uDt,uTime;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float lifetime(vec2 uv){return 7.+hash(uv+3.1)*13.;}
vec3 spawn(vec2 uv,float t){
 float a=hash(uv+floor(t*.5))*6.2831853;
 float b=hash(uv+8.3)*2.-1.;
 float r=.25+2.1*sqrt(hash(uv+1.2));
 return r*vec3(cos(a)*sqrt(max(0.,1.-b*b)),b*.28,sin(a)*sqrt(max(0.,1.-b*b)));
}
`;
const positionShader=shared+`
void main(){
 vec2 uv=gl_FragCoord.xy/resolution.xy;
 vec4 p=texture2D(particlePosition,uv),v=texture2D(particleVelocity,uv);
 if(uDt>0.&&p.w+uDt>=lifetime(uv)){gl_FragColor=vec4(spawn(uv,uTime),0.);return;}
 vec3 q=clamp(p.xyz+v.xyz*uDt,vec3(-4.),vec3(4.));
 gl_FragColor=vec4(q,p.w+uDt);
}
`;
const velocityShader=shared+`
uniform float uBass,uMelody,uHigh,uHit,uChannel,uPitch;
void main(){
 vec2 uv=gl_FragCoord.xy/resolution.xy;
 vec4 p=texture2D(particlePosition,uv),v=texture2D(particleVelocity,uv);
 if(uDt>0.&&p.w+uDt>=lifetime(uv)){
  vec3 s=spawn(uv,uTime);
  gl_FragColor=vec4(vec3(-s.z,0.,s.x)*.35,0.);return;
 }
 vec3 q=p.xyz,vel=v.xyz;
 float r=max(.12,length(q));
 vec3 radial=q/r,swirl=vec3(-q.z,.25*sin(q.x*2.+uPitch),q.x)/max(1.,r);
 vec3 turbulence=sin(q.yzx*3.+uTime*.7+uPitch);
 // Softened attraction, near-center repulsion, vortex and turbulence.
 vec3 a=-q*(.18+uBass*1.6)/(1.+r*r*.3)+radial*.36*exp(-r*r*4.)
       +swirl*(.12+uMelody*.95)+turbulence*(uHigh*.6+uMelody*.2);
 vel=(vel+a*uDt)*exp(-uDt*.85);
 vec3 center=vec3(cos(uPitch),.35*sin(uPitch*2.),sin(uPitch))*.8;
 vec3 d=q-center;
 vec3 n=d/max(.15,length(d));
 float falloff=exp(-dot(d,d)*.26);
 if(uChannel<.5)vel+=radial*uHit*1.9/(1.+r*.22);
 else if(uChannel<1.5)vel-=n*uHit*falloff*.8;
 else if(uChannel<2.5)vel+=vec3(n.z,n.y*.4,-n.x)*uHit*falloff*1.4;
 else if(uChannel<3.5)vel+=turbulence*uHit*.45;
 else vel+=swirl*uHit*.8;
 vec3 next=q+vel*uDt;
 if(abs(next.x)>4.&&next.x*vel.x>0.)vel.x*=-.72;
 if(abs(next.y)>4.&&next.y*vel.y>0.)vel.y*=-.72;
 if(abs(next.z)>4.&&next.z*vel.z>0.)vel.z*=-.72;
 float speed=length(vel);
 vel*=min(1.,6./max(.001,speed));
 gl_FragColor=vec4(vel,clamp(v.w*exp(-uDt*3.)+uHit*falloff,0.,3.));
}
`;
export function createGpuGalaxy(renderer?:T.WebGLRenderer):VJScene|null{
 if(!renderer||!renderer.capabilities.isWebGL2||!renderer.extensions.has('EXT_color_buffer_float'))return null;
 const size=typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches?64:96;
 const gpu=new GPUComputationRenderer(size,size,renderer);
 // 32-bit state avoids half-float age/position accumulation stalling on small steps.
 gpu.setDataType(T.FloatType);
 const p0=gpu.createTexture(),v0=gpu.createTexture();
 const data=p0.image.data as Float32Array,vel=v0.image.data as Float32Array;
 const coords=new Float32Array(size*size*3);const trailCoords=new Float32Array(size*size*6);
 for(let i=0;i<size*size;i++){
  const a=i*2.399963,r=.25+2.1*Math.sqrt((i+.5)/(size*size));
  data[i*4]=Math.cos(a)*r;data[i*4+1]=Math.sin(i*.91)*.35;data[i*4+2]=Math.sin(a)*r;data[i*4+3]=(i%70)/10;
  vel[i*4]=-data[i*4+2]*.35;vel[i*4+2]=data[i*4]*.35;
  // Permute drawing order so reducing draw range retains the full galaxy radius.
  const j=(i* (size===64?2053:4621))%(size*size);
  coords[i*3]=(j%size+.5)/size;coords[i*3+1]=(Math.floor(j/size)+.5)/size;
  trailCoords.set([coords[i*3],coords[i*3+1],0,coords[i*3],coords[i*3+1],1],i*6);
 }
 const p=gpu.addVariable('particlePosition',positionShader,p0),v=gpu.addVariable('particleVelocity',velocityShader,v0);
 gpu.setVariableDependencies(p,[p,v]);gpu.setVariableDependencies(v,[p,v]);
 const pu=p.material.uniforms,vu=v.material.uniforms;
 pu.uDt={value:0};pu.uTime={value:0};
 for(const k of ['uDt','uTime','uBass','uMelody','uHigh','uHit','uChannel','uPitch'])vu[k]={value:0};
 if(gpu.init()){gpu.dispose();return null;}
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(coords,3));
 const uniforms={uPosition:{value:gpu.getCurrentRenderTarget(p).texture},uVelocity:{value:gpu.getCurrentRenderTarget(v).texture},uHigh:{value:0}};
 const material=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,vertexShader:`
 uniform sampler2D uPosition,uVelocity;uniform float uHigh;varying float vEnergy,vAge;
 void main(){
  vec4 p=texture2D(uPosition,position.xy);vec4 v=texture2D(uVelocity,position.xy);
  vEnergy=clamp(v.w*.4+length(v.xyz)*.12,0.,1.);vAge=clamp(p.w*2.,0.,1.);
  vec4 mv=modelViewMatrix*vec4(p.xyz,1.);
  gl_Position=projectionMatrix*mv;gl_PointSize=clamp((12.+vEnergy*16.+uHigh*5.)/max(1.,-mv.z),1.5,8.);
 }`,fragmentShader:`
 varying float vEnergy,vAge;
 void main(){
  float d=length(gl_PointCoord-.5);
  float a=exp(-d*d*18.)*(1.-smoothstep(.34,.5,d))*vAge;
  vec3 c=mix(vec3(.22,.5,1.),vec3(1.,.48,.16),vEnergy);
  gl_FragColor=vec4(c*(.7+vEnergy*1.6),a*.85);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`});
 const points=new T.Points(geometry,material);points.frustumCulled=false;
 const trailGeometry=new T.BufferGeometry();trailGeometry.setAttribute('position',new T.BufferAttribute(trailCoords,3));
 const trailUniforms={uPosition:uniforms.uPosition,uVelocity:uniforms.uVelocity,uTrail:{value:.25}};
 const trailMaterial=new T.ShaderMaterial({uniforms:trailUniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,vertexShader:`
 uniform sampler2D uPosition,uVelocity;uniform float uTrail;varying float vAlpha;
 void main(){vec4 p=texture2D(uPosition,position.xy),v=texture2D(uVelocity,position.xy);
 float t=position.z;vec3 q=p.xyz-v.xyz*t*uTrail*.18;
 vAlpha=(1.-t)*clamp(length(v.xyz)*.17+v.w*.15,0.,.65)*clamp(p.w*2.,0.,1.);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);}
 `,fragmentShader:`varying float vAlpha;void main(){gl_FragColor=vec4(.28,.58,1.,vAlpha);}`});
 const streaks=new T.LineSegments(trailGeometry,trailMaterial);streaks.frustumCulled=false;
 const root=new T.Group();root.add(points,streaks);root.rotation.x=.4;
 root.userData.physicalMode='GPU 粒子动力学 · '+size*size+' 粒子';
 root.userData.disposeGpu=()=>gpu.dispose();
 let epoch=-1,time=0,lastCount=size*size,lastHz=120;
 return{root,update(f:Signal){
  if(epoch!==(f.physicalEpoch??0)){
   for(const [variable,initial] of [[p,p0],[v,v0]] as const){
    gpu.renderTexture(initial,gpu.getCurrentRenderTarget(variable));
    gpu.renderTexture(initial,gpu.getAlternateRenderTarget(variable));
   }
   epoch=f.physicalEpoch??0;time=0;
  }
  const clamp=(x:number)=>Math.max(0,Math.min(2,Number.isFinite(x)?x:0));
  vu.uBass.value=clamp(Math.max(f.bass,f.low*.8)*f.power);
  vu.uMelody.value=clamp(f.melody*f.power);vu.uHigh.value=clamp(Math.max(f.hat,f.high)*f.power);
  const quality=Math.max(.4,Math.min(1,f.gpuQuality??1)),hz=quality<.75?60:120;
  const count=Math.max(512,Math.floor(size*size*quality));
  if(count!==lastCount||hz!==lastHz){geometry.setDrawRange(0,count);trailGeometry.setDrawRange(0,count*2);root.userData.physicalMode='GPU 粒子动力学 · 绘制 '+count+'/'+size*size+' · '+hz+'Hz 子步上限';lastCount=count;lastHz=hz;}
  for(const step of physicalSteps(f.physicalDt??f.dt,f.physicalHits??[],f.physicalFrozen??false,hz)){
   const hit=step.hit;time+=step.dt;pu.uDt.value=vu.uDt.value=step.dt;pu.uTime.value=vu.uTime.value=time%3600;
   vu.uChannel.value=hit?.channel??0;vu.uHit.value=hit?clamp(hit.strength*f.power):0;
   const note=Number.isFinite(hit?.midi)?hit!.midi:60;
   vu.uPitch.value=(note??60)*.5235987756;
   gpu.compute();
  }
  trailUniforms.uTrail.value=Math.max(0,Math.min(1,f.trail??.25));streaks.visible=!f.reduced&&trailUniforms.uTrail.value>.01;
  uniforms.uPosition.value=gpu.getCurrentRenderTarget(p).texture;
  uniforms.uVelocity.value=gpu.getCurrentRenderTarget(v).texture;uniforms.uHigh.value=vu.uHigh.value;
 }};
}
