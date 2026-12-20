import * as T from 'three';
import type {Signal,VJScene} from './scenes';
import {createWaveField} from './gpu-wave-field';
import {createGpuDroplets} from './gpu-droplets';
// Original GPU procedural surfaces. Analytic environment, not a captured reflection.
const common=`
vec3 sky(vec3 d){
 float h=clamp(d.y*.5+.5,0.,1.);
 vec3 c=mix(vec3(.025,.04,.08),vec3(.26,.42,.65),h);
 c+=vec3(1.,.66,.32)*pow(max(0.,dot(d,normalize(vec3(-.7,.7,-.4)))),48.)*2.;
 c+=vec3(.25,.75,1.)*pow(max(0.,dot(d,normalize(vec3(.7,.3,.6)))),18.)*1.3;
 return c;
}
`;
const uniformSet=()=>({uTime:{value:0},uBass:{value:0},uKick:{value:0},uHigh:{value:0},uMid:{value:0},uSnare:{value:0},uMelody:{value:0},uBeatPhase:{value:0},uImpact:{value:0},uElastic:{value:0},uShock:{value:0},uState:{value:null as T.Texture|null},uPhysical:{value:0}});
type U=ReturnType<typeof uniformSet>;
function feed(u:U,f:Signal){u.uTime.value=f.time;u.uBass.value=Math.min(1.4,f.power*Math.max(f.bass,f.low*.8));u.uKick.value=Math.min(1.4,f.power*Math.max(f.kick,f.onset*.6));u.uHigh.value=Math.min(1.4,f.power*Math.max(f.hat,f.high));u.uMid.value=Math.min(1.4,f.power*f.mid);u.uSnare.value=f.snare*f.power;u.uMelody.value=f.melody*f.power;u.uBeatPhase.value=f.beatPhase;u.uImpact.value=(f.physics?.impact??0)*f.power;u.uElastic.value=(f.physics?.elastic??0)*f.power;u.uShock.value=(f.physics?.shock??0)*f.power;}
const head=`uniform float uTime,uBass,uKick,uHigh,uMid,uSnare,uMelody,uBeatPhase,uImpact,uElastic,uShock; uniform sampler2D uState; uniform float uPhysical; varying vec3 vWorld,vNormal; varying float vHeight;`;
export function createFerrofluid(renderer?:T.WebGLRenderer):VJScene{
 const droplets=createGpuDroplets(renderer);if(droplets)return droplets;
 const root=new T.Group(),u=uniformSet(),field=createWaveField(renderer,64,true);
 root.userData.physicalMode=field?'GPU 多磁极压力 / 弹性近似（非完整磁流体）':'程序化磁性表面';
 if(field){u.uPhysical.value=1;u.uState.value=field.texture;root.userData.disposeGpu=()=>field.dispose();}
 const g=new T.SphereGeometry(1.38,112,72);
 const magnet={uMagnet:{value:1},uAngle:{value:0},uSpacing:{value:.22}};
 const material=new T.ShaderMaterial({uniforms:{...u,...magnet},vertexShader:head+`
 uniform float uMagnet,uAngle,uSpacing;
 vec3 pole(vec3 q,vec3 p,float signValue){vec3 d=q-p;return signValue*d/pow(dot(d,d)+.09,1.5);}
 float fieldPressure(vec3 n){vec3 a=vec3(cos(uAngle),.12,sin(uAngle))*(.8+uSpacing*2.);vec3 b=vec3(-a.z,.35,a.x);vec3 B=pole(n*1.35,a,1.)+pole(n*1.35,-a,-1.)+.6*pole(n*1.35,b,1.)+.6*pole(n*1.35,-b,-1.);return clamp(dot(B,B)*.07,0.,1.);}
 float shape(vec3 n){
  float a=sin(n.x*11.+n.y*4.+uTime*.75)*sin(n.z*10.-n.y*5.-uTime*.55);
  float b=sin(n.y*12.+n.z*3.+uTime*.45+uMelody*2.)*cos(n.x*9.-n.z*2.);
  float spike=pow(clamp(.52+.28*a+.22*b,0.,1.),7.);
  float pressure=fieldPressure(n)*uMagnet;return 1.35+spike*(.43+uBass*1.35)+pressure*(.08+spike*.9)+.045*sin(n.y*17.+uTime*2.)*uMid-.24*uKick+.14*uImpact+spike*.45*uElastic+uPhysical*texture2D(uState,n.xz*.48+.5).r*.6;
 }
 vec3 surf(vec3 n){return n*shape(n);}
 void main(){
  vec3 n=normalize(position),t=normalize(cross(abs(n.y)>.96?vec3(1,0,0):vec3(0,1,0),n)),b=cross(n,t);
  vec3 p=surf(n),pt=surf(normalize(n+t*.007)),pb=surf(normalize(n+b*.007));
  vec3 nn=normalize(cross(pt-p,pb-p));vNormal=normalize(mat3(modelMatrix)*nn);
  vWorld=(modelMatrix*vec4(p,1.)).xyz;vHeight=length(p);
  gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
 }`,fragmentShader:head+common+`
 void main(){
 vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld),r=reflect(-v,n);
 float fres=pow(1.-max(dot(v,n),0.),3.);
 vec3 col=sky(r)*(.82+fres*.45)+vec3(.018,.023,.035);
 col+=vec3(.08,.18,.30)*max(0.,vHeight-1.36)*(1.+uHigh);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
 const body=new T.Mesh(g,material);body.frustumCulled=false;root.add(body);
 const dish=new T.Mesh(new T.TorusGeometry(1.9,.045,12,100),new T.MeshStandardMaterial({color:0x617287,metalness:.8,roughness:.3,emissive:0x163f5e,emissiveIntensity:.3}));dish.rotation.x=Math.PI/2;dish.position.y=-1.48;root.add(dish);
 return{root,update(f){feed(u,f);magnet.uMagnet.value=Math.max(0,Math.min(2,f.magnetStrength??1))*(.25+Math.min(1,u.uBass.value));magnet.uAngle.value=(f.magnetAngle??0)+f.time*.18;magnet.uSpacing.value=Math.max(.12,Math.min(.38,f.magnetSpacing??.22));if(field){field.update(f);u.uState.value=field.texture;}if(!f.reduced)body.rotation.y+=f.dt*.13;dish.scale.setScalar(1+u.uKick.value*.07);}};
}
export function createOcean(renderer?:T.WebGLRenderer):VJScene{
 const root=new T.Group(),u=uniformSet(),field=createWaveField(renderer);
 root.userData.physicalMode=field?'GPU 波动高度场':'程序化海浪';
 if(field){u.uPhysical.value=1;u.uState.value=field.texture;root.userData.disposeGpu=()=>field.dispose();}
 const geometry=new T.PlaneGeometry(14,14,144,144);geometry.rotateX(-Math.PI/2);
 const material=new T.ShaderMaterial({uniforms:u,side:T.DoubleSide,vertexShader:head+`
 vec3 wave(vec2 p,vec2 d,float k,float a,float speed){float q=dot(p,d)*k-uTime*speed;return vec3(d.x*a*.45*cos(q),a*sin(q),d.y*a*.45*cos(q));}
 vec3 water(vec2 p){float amp=.15+uBass*.32;vec3 q=vec3(p.x,0.,p.y);
 q+=wave(p,normalize(vec2(1.,.4)),1.4,amp,1.55);
 q+=wave(p,normalize(vec2(-.3,1.)),2.1,amp*.6,2.1);
 q+=wave(p,normalize(vec2(.7,-.8)),4.3,.06+uMid*.07,3.1);
 q.y+=sin(length(p)*4.-uBeatPhase*6.283)*uKick*.32*exp(-length(p)*.18);q.y+=sin(p.x*19.+p.y*13.-uTime*8.)*uHigh*.025+sin(length(p)*9.-uTime*4.)*uSnare*.08+sin(length(p)*5.-uTime*7.)*uImpact*.18*exp(-length(p)*.22)+sin(p.x*6.+p.y*4.)*uShock*.08;vec2 uv=clamp(p/14.+.5,0.,1.);q.y+=uPhysical*texture2D(uState,uv).r*1.3;return q;}
 void main(){vec2 p=position.xz;vec3 q=water(p),dx=water(p+vec2(.025,0.))-q,dz=water(p+vec2(0.,.025))-q;
 vNormal=normalize(mat3(modelMatrix)*normalize(cross(dz,dx)));vWorld=(modelMatrix*vec4(q,1.)).xyz;vHeight=q.y;
 gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);}
 `,fragmentShader:head+common+`
 void main(){
 vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld);
 float fres=.025+.975*pow(1.-max(dot(n,v),0.),5.);
 vec3 deep=mix(vec3(.008,.045,.10),vec3(.03,.25,.28),clamp(vHeight*.7+.4,0.,1.));
 vec3 col=mix(deep,sky(reflect(-v,n)),fres);
 float sun=pow(max(dot(reflect(-normalize(vec3(-.7,.7,-.4)),n),v),0.),80.);
 col+=vec3(1.,.7,.38)*sun*1.8;
 float foam=smoothstep(.35,.65,vHeight+uKick*.10)*smoothstep(.4,.85,abs(sin(vWorld.x*8.+vWorld.z*6.+uTime)));
 col=mix(col,vec3(.65,.90,.93),foam*.62);
 float edge=1.-smoothstep(5.,7.,max(abs(vWorld.x),abs(vWorld.z)));
 col=mix(vec3(.018,.035,.065),col,edge);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
 const water=new T.Mesh(geometry,material);water.position.y=-.65;water.frustumCulled=false;root.add(water);
 return{root,update(f){feed(u,f);if(field){field.update(f);u.uState.value=field.texture;}if(f.reduced){u.uKick.value*=.2;u.uBass.value*=.5;}}};
}
