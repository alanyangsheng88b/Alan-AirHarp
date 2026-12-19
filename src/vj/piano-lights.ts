import * as T from 'three';
import type {Signal} from './scenes';
import type {RenderKey} from './piano-keybed.ts';

// The old vertical backdrop sat above the top-down camera's field of view.
// Place the light ribbons on the actual stage instead. Linear color, one
// opaque pass; no per-pixel noise texture or fullscreen post-processing.
const themes:Record<string,[number,number]>={
  aurora:[0x186aff,0x9148ff], stars:[0x7195ff,0x7c64ea],
  forest:[0x21ac86,0x8db944], tech:[0x224df5,0x327aff], water:[0x2270ff,0x16dce3],
};
export function createPianoFloor(){
  const uniforms={left:{value:new T.Color()},right:{value:new T.Color()},clock:{value:0},pulse:{value:0}};
  const material=new T.ShaderMaterial({
    uniforms,
    vertexShader:`
      varying vec2 vStage;
      void main(){
        vStage=vec2(position.x,-position.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 vStage;
      uniform vec3 left, right;
      uniform float clock,pulse;
      void main(){
        float x=vStage.x,z=vStage.y;
        vec3 tint=mix(left,right,smoothstep(-3.8,3.8,x));
        float rim=abs(abs(x)-3.);
        float band=z-.38-.22*sin(x*2.2-clock)-.34*cos(x*1.23+clock*.71);
        float wave=1./(1.+band*band*16.);
        float thread=1./(1.+band*band*880.);
        float second=band+.17*sin(x*2.+clock*1.9);
        float silk=1./(1.+second*second*2500.);
        float halo=1./(1.+rim*rim*.35+z*z*.15);
        float veil=.015+.13*wave+.3*thread+.16*silk;
        float wash=(veil*halo+.02/(1.+z*z*.38))*(.82+pulse);
        gl_FragColor=vec4(vec3(.0017,.0024,.011)+tint*wash,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const floor=new T.Mesh(new T.PlaneGeometry(60,60),material);
  floor.name='piano-light-floor';
  floor.rotation.x=-Math.PI/2;
  floor.position.y=-.32;
  let theme='';
  function update(f:Signal){
    const name=f.piano?.theme??'aurora';
    if(theme!==name){
      theme=name;
      const [l,r]=Object.hasOwn(themes,name)?themes[name]:themes.aurora;
      uniforms.left.value.setHex(l);
      uniforms.right.value.setHex(r);
    }
    uniforms.clock.value=f.reduced?0:f.time*.46;
    uniforms.pulse.value=f.reduced?0:Math.min(.65,(f.rms??0)*1.5);
  }
  return {floor,update};
}

// Dense pool: never draw dead particles, nor upload the idle 256-slot buffer.
// Closed-form projectile motion keeps the arc consistent across frame rates.
export function createPianoSparks(){
  const capacity=256,lifetime=.65;
  const xyz=new Float32Array(capacity*3),age=new Float32Array(capacity);
  const vx=new Float32Array(capacity),vy=new Float32Array(capacity),vz=new Float32Array(capacity);
  const position=new T.BufferAttribute(xyz,3).setUsage(T.DynamicDrawUsage);
  const geo=new T.BufferGeometry().setAttribute('position',position);
  const mat=new T.PointsMaterial({color:0xc9eaff,size:.065,transparent:true,opacity:.84,blending:T.AdditiveBlending,depthWrite:false});
  const sparks=new T.Points(geo,mat);
  sparks.name='piano-impacts';
  sparks.frustumCulled=false;
  sparks.visible=false;
  geo.setDrawRange(0,0);
  let live=0,cursor=0;
  function strike(key:RenderKey,reduced:boolean){
    for(let j=0;j<(reduced?3:12);j++){
      const i=live<capacity?live++:cursor++%capacity;
      age[i]=0;
      const a=j*2.39996;
      vx[i]=Math.cos(a)*(.25+j*.025);
      vy[i]=.7+j*.065;
      vz[i]=Math.sin(a)*.55;
      xyz[i*3]=key.x;
      xyz[i*3+1]=key.black?.36:.27;
      xyz[i*3+2]=1.3;
    }
  }
  function update(dt:number){
    if(!live)return;
    for(let i=0;i<live;){
      if(age[i]+dt>=lifetime){
        --live;
        if(i<live){
          age[i]=age[live];
          vx[i]=vx[live];vy[i]=vy[live];vz[i]=vz[live];
          xyz.copyWithin(3*i,3*live,3*live+3);
        }
        continue;
      }
      age[i]+=dt;
      xyz[3*i]+=vx[i]*dt;
      xyz[3*i+1]+=(vy[i]-.7*dt)*dt;
      xyz[3*i+2]+=vz[i]*dt;
      vy[i]-=1.4*dt;
      i++;
    }
    sparks.visible=live>0;
    geo.setDrawRange(0,live);
    if(live){
      position.clearUpdateRanges();
      position.addUpdateRange(0,live*3);
      position.needsUpdate=true;
    }
  }
  return {sparks,strike,update};
}
