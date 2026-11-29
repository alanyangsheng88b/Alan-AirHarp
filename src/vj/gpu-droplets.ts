import * as T from 'three';
import {GPUComputationRenderer} from 'three/addons/misc/GPUComputationRenderer.js';
import {physicalSteps} from './gpu-step-plan';
import type {Signal,VJScene} from './scenes';

// Nine persistent droplets, softened pair forces and a smooth-union SDF.
// This is an artistic liquid approximation, not a pressure/SPH/MHD solver.
const shared=`
uniform float uDt;
float hash(vec2 uv){return fract(sin(dot(uv,vec2(127.1,311.7)))*43758.5453);}
float life(vec2 uv){return 18.+hash(uv+2.1)*12.;}
vec3 spawn(vec2 uv){float a=hash(uv)*6.2831853;return vec3(cos(a)*.8,(hash(uv+1.)-.5)*.8,sin(a)*.8);}
`;
const posShader=shared+`
void main(){
 vec2 uv=gl_FragCoord.xy/resolution.xy;
 vec4 p=texture2D(dropPosition,uv),v=texture2D(dropVelocity,uv);
 if(uDt>0.&&p.w+uDt>=life(uv)){gl_FragColor=vec4(spawn(uv),0.);return;}
 gl_FragColor=vec4(clamp(p.xyz+v.xyz*uDt,vec3(-1.9),vec3(1.9)),p.w+uDt);
}`;
const velShader=shared+`
uniform float uMagnet,uAngle,uSpacing,uBass,uMelody,uHigh,uHit,uChannel,uPitch;
vec3 pole(vec3 d){return d/pow(dot(d,d)+.22,1.5);}
void main(){
 vec2 uv=gl_FragCoord.xy/resolution.xy;
 vec4 p=texture2D(dropPosition,uv),v=texture2D(dropVelocity,uv);
 if(uDt>0.&&p.w+uDt>=life(uv)){gl_FragColor=vec4(0.);return;}
 vec3 q=p.xyz,vel=v.xyz,a=-q*(.25+uBass*.5);
 for(int i=0;i<9;i++){
  vec2 st=(vec2(mod(float(i),3.),floor(float(i)/3.))+.5)/3.;
  vec4 other=texture2D(dropPosition,st);
  vec3 d=other.xyz-q;float r=length(d);
  if(r>.001){
   // Attractive shell and short-range repulsion, with local viscous drag.
   float force=.55*exp(-r*r*.5)-1.65*exp(-r*r*9.);
   a+=d/r*force+ (texture2D(dropVelocity,st).xyz-vel)*.16*exp(-r*r*2.);
  }
 }
 vec3 axis=vec3(cos(uAngle),.16,sin(uAngle))*(.55+uSpacing*1.8);
 vec3 axis2=vec3(-axis.z,.35,axis.x);
 a+=uMagnet*(pole(axis-q)+pole(-axis-q)+.45*pole(axis2-q)+.45*pole(-axis2-q))*.5;
 vec3 n=normalize(q+vec3(.001,.002,.003)),swirl=vec3(-q.z,.2*sin(uPitch),q.x);
 a+=swirl*uMelody*.5+sin(q.yzx*9.+uPitch)*uHigh*.2;
 vel=(vel+a*uDt)*exp(-uDt*1.6);
 if(uChannel<.5)vel+=n*uHit*2.1;
 else if(uChannel<1.5)vel-=n*uHit*.9;
 else if(uChannel<2.5)vel+=normalize(n+swirl+vec3(.001))*uHit*1.35;
 else if(uChannel<3.5)vel+=sin(q.yzx*17.+uPitch)*uHit*.38;
 else vel+=swirl*uHit*.8;
 vec3 next=q+vel*uDt;
 if(abs(next.x)>1.9&&next.x*vel.x>0.)vel.x*=-.65;
 if(abs(next.y)>1.9&&next.y*vel.y>0.)vel.y*=-.65;
 if(abs(next.z)>1.9&&next.z*vel.z>0.)vel.z*=-.65;
 vel*=min(1.,4./max(.001,length(vel)));
 gl_FragColor=vec4(vel,clamp(v.w*exp(-uDt*3.)+uHit*.6,0.,2.));
}`;
const surfaceShader=`
uniform sampler2D uPosition,uVelocity;
uniform mat4 uProjection;
uniform float uHigh,uBass,uQuality;
varying vec3 vWorld;
vec4 drops[9];
float smoothMin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float sdf(vec3 p){
 float d=10.;
 for(int i=0;i<9;i++){
  vec3 x=p-drops[i].xyz;float r=length(x);
  vec3 n=x/max(.001,r);
  float spike=pow(max(0.,sin(n.x*12.)*sin(n.y*11.)*sin(n.z*13.)),5.)*(.025+uHigh*.06);
  d=smoothMin(d,r-drops[i].w-spike,.26+uBass*.08);
 }
 return d;
}
vec3 sky(vec3 d){
 vec3 c=mix(vec3(.018,.025,.05),vec3(.38,.55,.76),clamp(d.y*.5+.5,0.,1.));
 c+=vec3(1.,.66,.34)*pow(max(0.,dot(d,normalize(vec3(-.7,.7,-.4)))),36.)*2.;
 c+=vec3(.22,.65,1.)*pow(max(0.,dot(d,normalize(vec3(.7,.3,.6)))),14.);
 return c;
}
void main(){
 for(int i=0;i<9;i++){
  vec2 uv=(vec2(mod(float(i),3.),floor(float(i)/3.))+.5)/3.;
  vec4 p=texture2D(uPosition,uv),v=texture2D(uVelocity,uv);
  drops[i]=vec4(p.xyz,.35+.035*float(i%3)+.07*v.w);
 }
 vec3 ray=normalize(vWorld-cameraPosition);
 float travel=.001;vec3 p=vWorld;bool hit=false;
 for(int i=0;i<48;i++){
  if(uQuality<.7&&i>=32)break;
  p=vWorld+ray*travel;
  if(any(greaterThan(abs(p),vec3(2.77))))break;
  float d=sdf(p);
  if(d<.012){hit=true;break;}
  travel+=max(.009,d*.75);
 }
 if(!hit)discard;
 vec2 e=vec2(.008,0.);
 vec3 n=normalize(vec3(sdf(p+e.xyy)-sdf(p-e.xyy),sdf(p+e.yxy)-sdf(p-e.yxy),sdf(p+e.yyx)-sdf(p-e.yyx)));
 float fres=pow(1.-max(0.,dot(n,-ray)),4.);
 vec3 col=sky(reflect(ray,n))*(.85+fres*.45)+vec3(.015,.022,.035);
 vec4 clip=uProjection*viewMatrix*vec4(p,1.);
 gl_FragDepth=clamp(clip.z/clip.w*.5+.5,0.,1.);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export function createGpuDroplets(renderer?:T.WebGLRenderer):VJScene|null{
 if(!renderer||!renderer.capabilities.isWebGL2||!renderer.extensions.has('EXT_color_buffer_float'))return null;
 const gpu=new GPUComputationRenderer(3,3,renderer);gpu.setDataType(T.FloatType);
 const p0=gpu.createTexture(),v0=gpu.createTexture(),data=p0.image.data as Float32Array;
 for(let i=0;i<9;i++){const a=i*2.399963;data.set([Math.cos(a)*.72,Math.sin(i*1.7)*.38,Math.sin(a)*.72,i*.3],i*4);}
 const p=gpu.addVariable('dropPosition',posShader,p0),v=gpu.addVariable('dropVelocity',velShader,v0);
 gpu.setVariableDependencies(p,[p,v]);gpu.setVariableDependencies(v,[p,v]);
 const pu=p.material.uniforms,vu=v.material.uniforms;pu.uDt={value:0};
 for(const k of ['uDt','uMagnet','uAngle','uSpacing','uBass','uMelody','uHigh','uHit','uChannel','uPitch'])vu[k]={value:0};
 if(gpu.init()){gpu.dispose();return null;}
 const u={uPosition:{value:gpu.getCurrentRenderTarget(p).texture},uVelocity:{value:gpu.getCurrentRenderTarget(v).texture},uHigh:{value:0},uBass:{value:0},uQuality:{value:1},uProjection:{value:new T.Matrix4()}};
 const material=new T.ShaderMaterial({uniforms:u,vertexShader:`varying vec3 vWorld;void main(){vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}`,fragmentShader:surfaceShader});
 const body=new T.Mesh(new T.BoxGeometry(5.5,5.5,5.5),material);body.frustumCulled=false;body.onBeforeRender=(_r,_s,camera)=>{u.uProjection.value.copy(camera.projectionMatrix);};
 const root=new T.Group();root.add(body);
 root.userData.physicalMode='GPU 多磁极 · 9 液滴 / SDF 连续表面（近似）';
 root.userData.disposeGpu=()=>gpu.dispose();
 let epoch=-1;
 const clamp=(x:number,max=2)=>Math.max(0,Math.min(max,Number.isFinite(x)?x:0));
 return {root,update(f){
  if(epoch!==(f.physicalEpoch??0)){
   for(const [variable,initial] of [[p,p0],[v,v0]] as const){gpu.renderTexture(initial,gpu.getCurrentRenderTarget(variable));gpu.renderTexture(initial,gpu.getAlternateRenderTarget(variable));}
   epoch=f.physicalEpoch??0;
  }
  const quality=clamp(f.gpuQuality??1,1);
  u.uQuality.value=quality;
  vu.uMagnet.value=clamp(f.magnetStrength??1);
  vu.uAngle.value=Number.isFinite(f.magnetAngle)?f.magnetAngle:0;
  vu.uSpacing.value=clamp(f.magnetSpacing??.22,.38);
  u.uBass.value=vu.uBass.value=clamp(Math.max(f.bass,f.low*.8)*f.power);
  u.uHigh.value=vu.uHigh.value=clamp(Math.max(f.hat,f.high)*f.power);
  vu.uMelody.value=clamp(f.melody*f.power);
  for(const step of physicalSteps(f.physicalDt??f.dt,f.physicalHits??[],f.physicalFrozen??false,quality<.75?60:120)){
   const h=step.hit;pu.uDt.value=vu.uDt.value=step.dt;vu.uHit.value=h?clamp(h.strength*f.power):0;vu.uChannel.value=h?.channel??0;
   if(h)vu.uPitch.value=(Number.isFinite(h.midi)?h.midi!:60)*.5235987756;
   gpu.compute();
  }
  u.uPosition.value=gpu.getCurrentRenderTarget(p).texture;u.uVelocity.value=gpu.getCurrentRenderTarget(v).texture;
 }};
}
