import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { HarpModel, interpolate, type Vec2, type LightString } from './geometry';
type StringGraphics = { line: THREE.Line; geometry: THREE.BufferGeometry; data: Float32Array; mat: THREE.ShaderMaterial };
const VERTS = 80;
const VERTEX = 'attribute float aAlong; varying float vAlong; void main(){vAlong=aAlong;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}';
const FRAGMENT = 'uniform vec3 uColor;uniform float uEnergy;varying float vAlong;void main(){float edge=sin(vAlong*3.14159265);vec3 c=uColor*(1.4+uEnergy*2.2)*(.7+.3*edge);gl_FragColor=vec4(c,1.0);}';
export class LightStage {
  readonly renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(0,1,0,1,-10,10);
  private graphics = new Map<number,StringGraphics>();
  private sparkPositions = new Float32Array(192*3);
  private sparkLife = new Float32Array(192);
  private sparkVelocity = new Float32Array(192*2);
  private sparkGeometry = new THREE.BufferGeometry();
  private sparks: THREE.Points;
  private sparkCursor = 0;
  private backdrop: THREE.Mesh;
  private mobile = matchMedia('(max-width: 700px)').matches;
  readonly canvas: HTMLCanvasElement;
  private selectedId: number | null = null;
  private readonly onResize = () => this.resize();
  private readonly model: HarpModel;
  constructor(canvas: HTMLCanvasElement, model: HarpModel) {
    this.canvas = canvas;
    this.model = model;
    this.renderer = new THREE.WebGLRenderer({canvas,alpha:true,antialias:!this.mobile,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(new URLSearchParams(location.search).has('smoke') ? 1 : Math.min(devicePixelRatio,this.mobile?1.5:2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera.position.set(.5,.5,5);
    this.camera.lookAt(.5,.5,0);
    const backdropMaterial = new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:{uTime:{value:0}},
      vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader:'uniform float uTime; varying vec2 vUv; void main(){vec2 uv=vUv; float r=length(uv-vec2(.5,.48));float grid=(pow(1.-abs(fract(uv.x*20.)-.5)*2.,24.)+pow(1.-abs(fract(uv.y*12.)-.5)*2.,24.))*.07; vec3 c=mix(vec3(.008,.014,.054),vec3(.035,.014,.085),uv.x)+.045*exp(-r*4.)*vec3(.3,.5,1.)+grid*vec3(.15,.18,.4);gl_FragColor=vec4(c,.90);}'
    });
    this.backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1,1),backdropMaterial);
    this.backdrop.position.set(.5,.5,-2);this.scene.add(this.backdrop);
    this.sparkGeometry.setAttribute('position',new THREE.BufferAttribute(this.sparkPositions,3).setUsage(THREE.DynamicDrawUsage));
    for(let i=0;i<this.sparkPositions.length;i++)this.sparkPositions[i]=100;
    this.sparkGeometry.computeBoundingSphere();
    this.sparks=new THREE.Points(this.sparkGeometry,new THREE.PointsMaterial({color:0x84efff,size:this.mobile?3:5,sizeAttenuation:false,transparent:true,opacity:.9,blending:THREE.AdditiveBlending,depthWrite:false}));
    this.sparks.frustumCulled=false;this.scene.add(this.sparks);
    this.composer=new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene,this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(800,600),this.mobile?.65:1.25,.6,.12));
    this.resize();
    window.addEventListener('resize',this.onResize);
  }
  setSelected(id: number | null): void { this.selectedId = id; }
  resize():void {
    const rect=this.canvas.getBoundingClientRect();
    const w=Math.max(1,Math.round(rect.width)),h=Math.max(1,Math.round(rect.height));
    this.renderer.setSize(w,h,false);this.composer.setSize(w,h);
  }
  private createVisual(s:LightString):StringGraphics {
    const data=new Float32Array(VERTS*3),along=new Float32Array(VERTS);
    for(let i=0;i<VERTS;i++)along[i]=i/(VERTS-1);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(data,3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aAlong',new THREE.BufferAttribute(along,1));
    const color=new THREE.Color().setHSL(s.color,.98,.68);
    const mat=new THREE.ShaderMaterial({vertexShader:VERTEX,fragmentShader:FRAGMENT,uniforms:{uColor:{value:color},uEnergy:{value:0}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
    const line=new THREE.Line(geometry,mat);
    line.frustumCulled=false;this.scene.add(line);
    return {line,geometry,data,mat};
  }
  emitSparks(p:Vec2,velocity:number):void {
    const n=this.mobile?8:17;
    for(let i=0;i<n;i++){
      const idx=this.sparkCursor++%192;
      this.sparkLife[idx]=.35+Math.random()*.35;
      this.sparkPositions[idx*3]=p.x;this.sparkPositions[idx*3+1]=p.y;this.sparkPositions[idx*3+2]=.15;
      const a=Math.random()*Math.PI*2,s=(.13+Math.random()*.3)*velocity;
      this.sparkVelocity[idx*2]=Math.cos(a)*s;this.sparkVelocity[idx*2+1]=Math.sin(a)*s;
    }
  }
  update(dt:number,now:number):void {
    const ids=new Set(this.model.strings.map(s=>s.id));
    for(const [id,g] of this.graphics)if(!ids.has(id)){this.scene.remove(g.line);g.geometry.dispose();g.mat.dispose();this.graphics.delete(id);}
    for(const s of this.model.strings){
      let g=this.graphics.get(s.id);
      if(!g){g=this.createVisual(s);this.graphics.set(s.id,g);}
      const tangent={x:s.b.x-s.a.x,y:s.b.y-s.a.y};
      const length=Math.max(1e-3,Math.hypot(tangent.x,tangent.y));
      const nx=-tangent.y/length,ny=tangent.x/length;
      const seconds=Number.isFinite(s.lastPluck) ? (now-s.lastPluck)/1000 : 0;
      for(let i=0;i<VERTS;i++){
        const t=i/(VERTS-1);
        const p=interpolate(s.a,s.b,t);
        const fundamental=Math.sin(t*Math.PI)*Math.sin(seconds*2*Math.PI*(3+Math.max(0,s.midi-45)*.08)-Math.abs(t-s.lastPosition)*11+s.phase);
        const overtone=.3*Math.sin(3*t*Math.PI)*Math.sin(seconds*24+s.phase);
        const offset=(fundamental+overtone)*s.energy*.019;
        g.data[i*3]=p.x+nx*offset;g.data[i*3+1]=p.y+ny*offset;g.data[i*3+2]=0;
      }
      g.geometry.attributes.position.needsUpdate=true;
      g.mat.uniforms.uColor.value.setHSL(s.color,s.locked?.50:.98,s.id===this.selectedId?.85:s.locked?.47:.68);
      g.mat.uniforms.uEnergy.value=s.energy+(s.id===this.selectedId?.38:0);
    }
    for(let i=0;i<192;i++) {
      if(this.sparkLife[i]<=0)continue;
      this.sparkLife[i]-=dt;
      this.sparkPositions[i*3]+=this.sparkVelocity[i*2]*dt;
      this.sparkPositions[i*3+1]+=this.sparkVelocity[i*2+1]*dt;
      if(this.sparkLife[i]<=0)this.sparkPositions[i*3]=100;
    }
    this.sparkGeometry.attributes.position.needsUpdate=true;
    (this.backdrop.material as THREE.ShaderMaterial).uniforms.uTime.value=now/1000;
    // Direct render ensures the luminous stage remains visible on WebGL
    // implementations where UnrealBloomPass drops the alpha channel.
    // The bloom composer is retained for later GPU-specific validation.
    this.renderer.render(this.scene,this.camera);
  }
  dispose():void {
    window.removeEventListener('resize',this.onResize);
    for(const g of this.graphics.values()){g.geometry.dispose();g.mat.dispose();}
    this.sparkGeometry.dispose();(this.sparks.material as THREE.Material).dispose();
    this.backdrop.geometry.dispose();(this.backdrop.material as THREE.Material).dispose();
    this.composer.dispose();this.renderer.dispose();
  }
}
