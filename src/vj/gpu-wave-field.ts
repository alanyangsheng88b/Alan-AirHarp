import * as T from 'three';
import {GPUComputationRenderer} from 'three/addons/misc/GPUComputationRenderer.js';
import {physicalSteps} from './gpu-step-plan';
import type {Signal} from './scenes';

// Persistent height/velocity field; no CPU vertex readback.
// Original damped finite-difference wave equation, not a Navier-Stokes fluid.
const waveShader=`
uniform float uDt,uHit,uPressure,uChannel;
uniform vec2 uCenter;
void main(){
 vec2 uv=gl_FragCoord.xy/resolution.xy, px=1./resolution.xy;
 vec2 q=texture2D(field,uv).rg;
 float lap=texture2D(field,uv+vec2(px.x,0.)).r+texture2D(field,uv-vec2(px.x,0.)).r+texture2D(field,uv+vec2(0.,px.y)).r+texture2D(field,uv-vec2(0.,px.y)).r-4.*q.x;
 vec2 d=uv-uCenter;
 float width=uChannel>2.5?1800.:uChannel>1.5?380.:140.;
 float impulse=exp(-dot(d,d)*width)*uHit;
 float pressure=exp(-dot(uv-.5,uv-.5)*32.)*uPressure;
 float v=(q.y+(800.*lap-9.*q.x+pressure*8.)*uDt+impulse)*exp(-2.6*uDt);
 float h=clamp(q.x+v*uDt,-1.2,1.2);
 float edge=smoothstep(0.,.08,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
 gl_FragColor=vec4(h*mix(1.,edge,uDt*8.),clamp(v,-12.,12.)*mix(1.,edge,uDt*8.),0.,1.);
}`;
export function createWaveField(renderer:T.WebGLRenderer|undefined,size=64){
 if(!renderer||!renderer.capabilities.isWebGL2||!renderer.extensions.has('EXT_color_buffer_float'))return null;
 const gpu=new GPUComputationRenderer(size,size,renderer);
 gpu.setDataType(T.HalfFloatType);
 const initial=gpu.createTexture();
 const variable=gpu.addVariable('field',waveShader,initial);
 gpu.setVariableDependencies(variable,[variable]);
 const u=variable.material.uniforms;
 u.uDt={value:0};u.uHit={value:0};u.uPressure={value:0};u.uChannel={value:0};u.uCenter={value:new T.Vector2(.5,.5)};
 const failure=gpu.init();
 if(failure){gpu.dispose();return null;}
 let epoch=-1;
 return {
  get texture(){return gpu.getCurrentRenderTarget(variable).texture;},
  update(f:Signal){
   if(epoch!==(f.physicalEpoch??0)){
    gpu.renderTexture(initial,gpu.getCurrentRenderTarget(variable));
    gpu.renderTexture(initial,gpu.getAlternateRenderTarget(variable));epoch=f.physicalEpoch??0;
   }
   for(const step of physicalSteps(f.physicalDt??f.dt,f.physicalHits??[],f.physicalFrozen??false)){
    const h=step.hit;u.uDt.value=step.dt;u.uPressure.value=Math.min(2,Math.max(0,f.bass,f.low*.8)*f.power);
    u.uChannel.value=h?.channel??0;u.uHit.value=h?Math.min(8,h.strength*f.power*[4,2,3,1,1.5][h.channel]):0;
    const note=Number.isFinite(h?.midi)?h!.midi!:60;
    const angle=(note%12)/12*Math.PI*2,r=h&&h.channel!==0?.15+Math.max(0,Math.min(1,(note-36)/60))*.2:0;
    u.uCenter.value.set(.5+Math.cos(angle)*r,.5+Math.sin(angle)*r);
    gpu.compute();
   }
  },
  dispose(){gpu.dispose();}
 };
}
