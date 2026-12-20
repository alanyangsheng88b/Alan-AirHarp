import {clampWidth,stringWidths} from './player-controls.ts';
import * as THREE from 'three';
import {HarpSparks} from './spark-pool.ts';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { HarpModel, type Vec2, type LightString } from './geometry';
import {curvePoints,elasticStretch,elasticRevision} from './elastic-string';

export type StageTheme='neon'|'cyber'|'cosmic'|'minimal'|'paper';
export type StringFX='classic'|'electric'|'plasma'|'stardust'|'liquid'|'minimal';
export type StageQuality='auto'|'high'|'balanced'|'power';
export type StageConfig={theme:StageTheme;quality:StageQuality;bloom:boolean;intensity:number;radius:number;threshold:number;exposure:number;particles:number;brightness:number;vibration:number;ripple:boolean;musicReactive:boolean};
export type AudioVisual={rms:number;peak:number;low:number;mid:number;high:number};
export const DEFAULT_STAGE:StageConfig={theme:'neon',quality:'auto',bloom:true,intensity:.78,radius:.48,threshold:.2,exposure:1,particles:.75,brightness:.85,vibration:.85,ripple:true,musicReactive:true};
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const themeId:Record<StageTheme,number>={neon:0,cyber:1,cosmic:2,minimal:3,paper:3};
const COUNT=80;
const effects:StringFX[]=['classic','electric','plasma','stardust','liquid','minimal'];
const lineVertex=[
'uniform float uWidth;attribute float aT;attribute float aSide;attribute vec2 aNormal;attribute vec2 aLayer;',
'varying float vT;varying float vSide;varying float vLayer;',
'void main(){vT=aT;vSide=aSide;vLayer=aLayer.x;vec3 p=position+vec3(aNormal*aSide*aLayer.y*(vLayer<.5?uWidth:mix(1.,uWidth,.55)),0.);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}'
].join('\n');
const lineFrag=[
'uniform float uOpacity;uniform float uGlow;uniform vec3 uColor;uniform float uEnergy;uniform float uSound;uniform float uExposure;uniform float uPulse;uniform float uPluck;uniform float uTime;uniform float uFX;',
'varying float vT;varying float vSide;varying float vLayer;',
'void main(){float edge=pow(max(0.,1.-abs(vSide)),vLayer<.5?2.5:1.5);',
'float ends=smoothstep(0.,.025,vT)*(1.-smoothstep(.975,1.,vT));',
'float travel=abs(vT-uPluck);float bounce=min(vT+uPluck,2.-vT-uPluck);',
'float pulse=exp(-pow((travel-uPulse)*32.,2.))+.4*exp(-pow((bounce-uPulse)*32.,2.));',
'float a=edge*ends*(vLayer<.5?.99:(vLayer<1.5?.28:.065));',
'vec3 col=uColor*(.55+uEnergy*.9+uSound*.7+pulse*.65)*uExposure;',
'float pluckActivity=clamp(uEnergy,0.,1.)*step(0.,uPulse);',
'if(uFX>.5&&uFX<1.5){float bolt=pow(abs(sin(vT*137.+sin(vT*46.-uTime*35.)*4.)),12.);col+=uColor*bolt*pluckActivity*2.5*exp(-travel*3.);}',
'else if(uFX>1.5&&uFX<2.5){float cloud=sin(vT*35.-uTime*10.)*.5+.5;col+=mix(uColor,vec3(.85,.3,1.),cloud)*pluckActivity*pulse*2.;}',
'else if(uFX>2.5&&uFX<3.5){float star=pow(abs(sin(vT*251.+uTime*3.)),28.);col+=vec3(.9,.95,1.)*star*pluckActivity;}',
'else if(uFX>3.5&&uFX<4.5){float wave=sin(vT*34.-uTime*9.)*.5+.5;col*=1.+wave*pluckActivity*.8; a*=.75+wave*.25;}',
'else if(uFX>4.5){a*=vLayer<.5?1.:.08;col*=.8;}',
'gl_FragColor=vec4(col*(1.+pulse*.5),a*uOpacity*(vLayer<.5?1.:uGlow));}'
].join('\n');
const planeVert='varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const backFrag=[
'uniform float uTheme;uniform float uTime;uniform float uBass;uniform float uMid;uniform float uExposure;varying vec2 vUv;',
'float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
'void main(){vec2 p=vUv-.5;float r=length(p);vec3 c=vec3(.006,.009,.029);',
'if(uTheme<.5){c=mix(vec3(.006,.011,.028),vec3(.025,.008,.051),vUv.x);c+=exp(-r*3.5)*vec3(.016,.023,.055)*(1.+uBass);',
'c+=step(.996,hash(floor(vUv*vec2(160.,100.))))*.12;}',
'else if(uTheme<1.5){vec2 q=abs(fract(vUv*vec2(25.,16.))-.5);float grid=step(.478,q.x)+step(.478,q.y);',
'c=vec3(.006,.016,.028)+grid*vec3(.012,.037,.070)*(1.+uBass)+exp(-abs(vUv.y-.34)*28.)*vec3(.01,.022,.055);}',
'else if(uTheme<2.5){float swirl=sin(8.*atan(p.y,p.x)+r*24.-uTime*.08)*.5+.5;',
'c=vec3(.009,.006,.029)+exp(-r*4.)*swirl*vec3(.045,.014,.075)*(1.+uBass);',
'c+=step(.993,hash(floor(vUv*vec2(190.,120.))))*(.11+.12*uMid);}',
'else{c=vec3(.013,.017,.026)+exp(-r*5.)*vec3(.008,.013,.022);}',
'gl_FragColor=vec4(c*uExposure,.92);}'
].join('\n');
const finalStageFrag=[
'uniform sampler2D tDiffuse;uniform float uTheme;uniform float uTime;uniform float uBass;uniform float uMid;uniform float uExposure;',
'varying vec2 vUv;',
'float dots(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
'void main(){vec2 p=vUv-.5;float r=length(p);vec3 ambient=vec3(.006,.010,.030);',
'if(uTheme<.5){ambient=mix(vec3(.007,.015,.043),vec3(.018,.008,.051),vUv.x);',
'ambient+=vec3(.009,.013,.037)*(1.+uBass)*exp(-r*4.);}',
'else if(uTheme<1.5){vec2 q=abs(fract(vUv*vec2(25.,16.))-.5);',
'float grid=step(.475,q.x)+step(.475,q.y);',
'ambient=vec3(.004,.016,.032)+grid*vec3(.009,.026,.052)*(1.+uBass);',
'ambient+=exp(-abs(vUv.y-.35)*26.)*vec3(.007,.025,.054);}',
'else if(uTheme<2.5){float arm=sin(8.*atan(p.y,p.x)+r*20.-uTime*.10)*.5+.5;',
'ambient=vec3(.010,.007,.028)+exp(-r*4.)*arm*vec3(.054,.025,.087)*(1.+uBass);',
'ambient+=step(.995,dots(floor(vUv*vec2(170.,95.))))*(.09+.14*uMid);}',
'else{ambient=vec3(.020,.022,.026)+exp(-r*5.)*vec3(.008,.011,.015);}',
'vec3 bloom=texture2D(tDiffuse,vUv).rgb;',
'gl_FragColor=vec4(bloom+ambient*uExposure,1.);}'
].join('\n');
const particleVert=[
'attribute float aAlpha;attribute float aSize;attribute vec3 aColor;',
'varying float vAlpha;varying vec3 vColor;',
'void main(){vAlpha=aAlpha;vColor=aColor;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=aSize;}'
].join('\n');
const particleFrag='varying float vAlpha;varying vec3 vColor;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(vColor*1.55,exp(-r*r*19.)*vAlpha);}';
const rippleFrag='uniform vec3 uColor;uniform float uAge;varying vec2 vUv;void main(){float d=length((vUv-.5)*2.);float ring=exp(-pow((d-uAge*.95)*21.,2.));gl_FragColor=vec4(uColor,ring*(1.-uAge)*.35);}';
type Strand={revision:number;geometry:THREE.InstancedBufferGeometry;data:Float32Array;mesh:THREE.Mesh;material:THREE.ShaderMaterial};
type Ripple={mesh:THREE.Mesh;material:THREE.ShaderMaterial;started:number;duration:number};

export class LightStage {
 readonly renderer:THREE.WebGLRenderer|null;readonly canvas:HTMLCanvasElement;
 private scene=new THREE.Scene();
 private camera=new THREE.OrthographicCamera(0,1,0,1,-10,10);
 private composer:EffectComposer|null=null;private bloomPass:UnrealBloomPass|null=null;private themePass:ShaderPass|null=null;
 private composerFailed=false;private contextLost=false;
 private fallback:HTMLCanvasElement;private fallbackCtx:CanvasRenderingContext2D|null;
 private stage=new Map<number,Strand>();
 private backdrop:THREE.Mesh;
 private model:HarpModel;
 private sparkPool=new HarpSparks();
 private sparks:THREE.Points;private ripples:Ripple[]=[];private rippleCursor=0;
 private stringFX:StringFX='classic';private harpVisible=true;
 private selectedId:number|null=null;private config:StageConfig={...DEFAULT_STAGE};
 private mobile=matchMedia('(max-width:820px)').matches;
 private quality:'high'|'balanced'|'power'='balanced';
 private sampleDt:number[]=[];private lastQualityChange=0;private averageFps=0;private frames=0;
 private audio:AudioVisual={rms:0,peak:0,low:0,mid:0,high:0};
 private targetAudio:AudioVisual={rms:0,peak:0,low:0,mid:0,high:0};
 private resizeFrame=0;
 private readonly onResize=()=>{if(!this.resizeFrame)this.resizeFrame=requestAnimationFrame(()=>{this.resizeFrame=0;this.resize();});};
 private observer:ResizeObserver|null=null;
 private readonly lost=(e:Event)=>{e.preventDefault();this.contextLost=true;this.fallback.hidden=false;};
 private readonly restored=()=>{this.contextLost=false;this.composerFailed=false;this.createComposer();this.fallback.hidden=true;this.resize();};
 constructor(canvas:HTMLCanvasElement,model:HarpModel){
  this.model=model;
  this.canvas=canvas;
  this.fallback=document.createElement('canvas');
  this.fallback.className='stage-fallback';
  this.fallback.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  this.fallback.hidden=true;canvas.after(this.fallback);this.fallbackCtx=this.fallback.getContext('2d');
  try{this.renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});}
  catch{this.renderer=null;this.contextLost=true;this.fallback.hidden=false;}
  if(this.renderer){
   this.renderer.setClearColor(0x030512,0);this.renderer.outputColorSpace=THREE.SRGBColorSpace;
   this.renderer.info.autoReset=false;
  }
  this.camera.position.set(0,0,5);this.camera.lookAt(0,0,0);this.camera.updateMatrixWorld(true);
  const backMaterial=new THREE.ShaderMaterial({vertexShader:planeVert,fragmentShader:backFrag,transparent:true,depthWrite:false,
   uniforms:{uTheme:{value:0},uTime:{value:0},uBass:{value:0},uMid:{value:0},uExposure:{value:1}}});
  this.backdrop=new THREE.Mesh(new THREE.PlaneGeometry(1,1),backMaterial);
  this.backdrop.position.set(.5,.5,-2);this.scene.add(this.backdrop);
  this.sparks=new THREE.Points(this.sparkPool.geometry,new THREE.ShaderMaterial({
   vertexShader:particleVert,fragmentShader:particleFrag,transparent:true,
   depthWrite:false,blending:THREE.AdditiveBlending}));
  this.sparks.frustumCulled=false;this.scene.add(this.sparks);
  const ringGeometry=new THREE.PlaneGeometry(.34,.34);
  for(let i=0;i<12;i++){
   const material=new THREE.ShaderMaterial({vertexShader:planeVert,fragmentShader:rippleFrag,
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    uniforms:{uColor:{value:new THREE.Color(0x6aeaff)},uAge:{value:1}}});
   const mesh=new THREE.Mesh(ringGeometry,material);mesh.visible=false;mesh.position.z=.08;this.scene.add(mesh);
   this.ripples.push({mesh,material,started:0,duration:.7});
  }
  this.quality=this.mobile?'balanced':'high';
  this.createComposer();this.applyQuality(true);
  canvas.addEventListener('webglcontextlost',this.lost);
  canvas.addEventListener('webglcontextrestored',this.restored);
  window.addEventListener('resize',this.onResize);this.observer=new ResizeObserver(this.onResize);this.observer.observe(canvas);this.resize();
 }
 private createComposer():void{
  if(!this.renderer)return;
  try{
   this.composer?.dispose();this.composer=new EffectComposer(this.renderer);
   this.composer.addPass(new RenderPass(this.scene,this.camera));
   this.bloomPass=new UnrealBloomPass(new THREE.Vector2(800,600),this.config.intensity,this.config.radius,this.config.threshold);
   this.composer.addPass(this.bloomPass);
   // Composite stage colors AFTER UnrealBloomPass: avoids dropped dark alpha.
   this.themePass=new ShaderPass({uniforms:{
     tDiffuse:{value:null},uTheme:{value:0},uTime:{value:0},
     uBass:{value:0},uMid:{value:0},uExposure:{value:1}},
     vertexShader:planeVert,fragmentShader:finalStageFrag});
   this.composer.addPass(this.themePass);
  }catch(e){console.warn('Bloom unavailable: using base renderer',e);this.composerFailed=true;this.composer=null;this.bloomPass=null;}
 }
 private realtimeQuality:'high'|'power'|null=null;
 setRealtimeQuality(value:'high'|'power'|null){this.realtimeQuality=value;this.quality=this.mobile?'balanced':'high';this.applyQuality(true);}
 private applyQuality(force=false):void{
  const q=this.realtimeQuality??(this.config.quality==='auto'?(force?this.quality:(this.mobile?'balanced':'high')):this.config.quality);
  if(!force&&q===this.quality)return;
  this.quality=q;this.sparkPool.setQuality(q);
  const dpr=new URLSearchParams(location.search).has('smoke')?1:
   Math.min(window.devicePixelRatio,this.mobile?1.15:2,q==='high'?2:q==='balanced'?1.2:1);
  this.renderer?.setPixelRatio(dpr);this.composer?.setPixelRatio(Math.max(.55,dpr*(q==='high'?1:this.mobile?.6:.8)));this.resize();
 }
 setConfig(patch:Partial<StageConfig>):void{
  this.config={...this.config,...patch};
  if(this.bloomPass){this.bloomPass.strength=this.config.intensity;
   this.bloomPass.radius=this.config.radius;this.bloomPass.threshold=this.config.threshold;}
  if(patch.quality!==undefined){this.quality=this.mobile?'balanced':'high';this.applyQuality(true);}
 }
 getConfig():StageConfig{return {...this.config};}
 setStringFX(value:StringFX):void{this.stringFX=value;}
 setHarpVisible(value:boolean):void{this.harpVisible=value;for(const r of this.stage.values())r.mesh.visible=value;this.sparks.visible=value&&this.sparkPool.alive>0;for(const r of this.ripples)r.mesh.visible=false;}
 setAudio(value:AudioVisual):void{this.targetAudio=value;}
 setSelected(id:number|null):void{this.selectedId=id;}
 resize():void{
  const r=this.canvas.getBoundingClientRect(),w=Math.max(1,Math.round(r.width)),h=Math.max(1,Math.round(r.height));
  this.renderer?.setSize(w,h,false);this.composer?.setSize(w,h);
  if(this.fallback.width!==w)this.fallback.width=w;if(this.fallback.height!==h)this.fallback.height=h;
 }
 private stringLook={stringWidth:Number(stringWidths.thick),stringOpacity:.92,stringGlow:1};
 setStringLook(look:typeof this.stringLook){this.stringLook=look;}
 getStringLook(){return {...this.stringLook};}
 private secondary=new Set<number>();
 setSelectedGroup(ids:ReadonlySet<number>){this.secondary=new Set(ids);}
 private hoveredId:number|null=null;
 setHovered(id:number|null){this.hoveredId=id;}
 private createVisual(s:LightString):Strand{
  const data=new Float32Array(COUNT*6),along=new Float32Array(COUNT*2),side=new Float32Array(COUNT*2);
  const triangles:number[]=[];
  for(let i=0;i<COUNT;i++){
   along[i*2]=along[i*2+1]=i/(COUNT-1);side[i*2]=-1;side[i*2+1]=1;
   if(i<COUNT-1){const j=i*2;triangles.push(j,j+1,j+2,j+1,j+3,j+2);}
  }
  // One draw per string. Its three additive passes share all 80 deformed
  // samples, normals and uniforms. Only the original layer ID and width vary.
  const geometry=new THREE.InstancedBufferGeometry();geometry.setIndex(triangles);
  geometry.setAttribute('aLayer',new THREE.InstancedBufferAttribute(new Float32Array([0,.0013,1,.006,2,.021]),2));
  geometry.instanceCount=this.quality==='power'?2:3;
  geometry.setAttribute('position',new THREE.BufferAttribute(data,3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aNormal',new THREE.BufferAttribute(new Float32Array(COUNT*4),2).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aT',new THREE.BufferAttribute(along,1));geometry.setAttribute('aSide',new THREE.BufferAttribute(side,1));
  const material=new THREE.ShaderMaterial({vertexShader:lineVertex,fragmentShader:lineFrag,
   transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
   uniforms:{uWidth:{value:this.stringLook.stringWidth},uOpacity:{value:this.stringLook.stringOpacity},uGlow:{value:this.stringLook.stringGlow},uPluck:{value:.5},
    uColor:{value:new THREE.Color().setHSL(s.color,.95,.65)},uEnergy:{value:0},
    uSound:{value:0},uExposure:{value:1},uPulse:{value:-2},uTime:{value:0},uFX:{value:0}}});
  const mesh=new THREE.Mesh(geometry,material);mesh.frustumCulled=false;this.scene.add(mesh);
  return {revision:-1,geometry,data,mesh,material};
 }
 emitPluck(s:LightString,p:Vec2,velocity:number,_position:number,now=performance.now()):void{
  if(this.stringFX!=='minimal')this.emitSparks(p,velocity,s.color);
  if(this.config.ripple&&this.stringFX!=='minimal'){
   const r=this.ripples[this.rippleCursor++%this.ripples.length];r.started=now;r.duration=.5+velocity*.32;
   r.material.uniforms.uAge.value=0;r.material.uniforms.uColor.value.setHSL(s.color,.9,.65);
   r.mesh.position.set(p.x,p.y,.06);r.mesh.visible=true;
  }
 }
 emitSparks(p:Vec2,velocity:number,hue=.53):void{
  const count=Math.round((this.mobile?10:23)*this.config.particles*clamp(velocity,.2,1)*(this.stringFX==='stardust'?1.8:this.stringFX==='liquid'?.4:1));
  this.sparkPool.emit(p,velocity,hue,count,this.mobile);
 }
 private drawFallback():void{
  const ctx=this.fallbackCtx;if(!ctx)return;
  const w=this.fallback.width,h=this.fallback.height;
  ctx.clearRect(0,0,w,h);ctx.fillStyle='#070c21';ctx.fillRect(0,0,w,h);
  for(const s of this.harpVisible?this.model.strings:[]){
   ctx.lineWidth=clampWidth(s.width??this.stringLook.stringWidth)*1.5;ctx.globalAlpha=this.stringLook.stringOpacity;ctx.strokeStyle='hsl('+360*s.color+' 88% '+(s.id===this.hoveredId?78:65)+'%)';ctx.shadowColor='#597bff';ctx.shadowBlur=15*this.stringLook.stringGlow;
   ctx.beginPath();ctx.moveTo(s.a.x*w,s.a.y*h);for(const p of curvePoints(s).slice(1))ctx.lineTo(p.x*w,p.y*h);ctx.stroke();
  }ctx.shadowBlur=0;ctx.globalAlpha=1;
 }
 update(dt:number,now:number):void{
  dt=clamp(dt,0,.1);
  this.sampleDt.push(dt);if(this.sampleDt.length>150)this.sampleDt.shift();
  if(++this.frames%30===0){
   const total=this.sampleDt.reduce((a,b)=>a+b,0);
   this.averageFps=total?this.sampleDt.length/total:0;
   if(!this.realtimeQuality&&this.config.quality==='auto'&&this.sampleDt.length>=60&&now-this.lastQualityChange>4000){
    if(this.averageFps<(this.mobile?27:42)&&this.quality!=='power'){
     this.quality='power';this.applyQuality(true);this.lastQualityChange=now;
    }else if(this.averageFps>(this.mobile?34:56)&&this.quality==='power'){
     this.quality='balanced';this.applyQuality(true);this.lastQualityChange=now;
    }
   }
  }
  if(this.contextLost||!this.renderer){this.drawFallback();return;}
  const smooth=1-Math.exp(-dt*8);
  for(const key of ['rms','peak','low','mid','high'] as const){
   const target=this.config.musicReactive?this.targetAudio[key]:0;
   this.audio[key]+=(target-this.audio[key])*smooth;
  }
  const back=this.backdrop.material as THREE.ShaderMaterial;
  back.uniforms.uTheme.value=themeId[this.config.theme];back.uniforms.uTime.value=now/1000;
  back.uniforms.uBass.value=this.audio.low;back.uniforms.uMid.value=this.audio.mid;
  back.uniforms.uExposure.value=this.config.exposure;
  if(this.themePass){
   const u=this.themePass.uniforms;
   u.uTheme.value=themeId[this.config.theme];u.uTime.value=now/1000;
   u.uBass.value=this.audio.low;u.uMid.value=this.audio.mid;u.uExposure.value=this.config.exposure;
  }
  const aliveIds=new Set(this.model.strings.map(s=>s.id));
  for(const [id,r] of this.stage)if(!aliveIds.has(id)){
   this.scene.remove(r.mesh);
   r.geometry.dispose();r.material.dispose();this.stage.delete(id);
  }
  const effect=effects.indexOf(this.stringFX);
  for(const s of this.model.strings){
   let r=this.stage.get(s.id);if(!r){r=this.createVisual(s);this.stage.set(s.id,r);}

   const rev=elasticRevision(s)*128+Math.round(this.config.vibration*48);
   if(r.revision!==rev){
    const points=curvePoints(s),n=points.length-1,normal=r.geometry.getAttribute('aNormal') as THREE.BufferAttribute;
    for(let j=0;j<COUNT;j++){
     const u=j/(COUNT-1)*n,i=Math.min(n-1,Math.floor(u)),t=u-i,a=points[i],b=points[i+1];
     const px=a.x+(b.x-a.x)*t,py=a.y+(b.y-a.y)*t,rest=j/(COUNT-1);
     const sx=s.a.x+(s.b.x-s.a.x)*rest,sy=s.a.y+(s.b.y-s.a.y)*rest;
     const ratio=this.config.vibration/.85,x=sx+(px-sx)*ratio,y=sy+(py-sy)*ratio;
     const dx=b.x-a.x,dy=b.y-a.y,len=Math.max(.00001,Math.hypot(dx,dy));
     for(let k=0;k<2;k++){const offset=j*6+k*3;r.data[offset]=x;r.data[offset+1]=y;r.data[offset+2]=0;normal.setXY(j*2+k,-dy/len,dx/len);}
    }
    r.geometry.getAttribute('position').needsUpdate=true;r.geometry.getAttribute('aNormal').needsUpdate=true;r.revision=rev;
   }
   const elapsed=now-s.lastPluck,pulse=elapsed>=0&&elapsed<1600?elapsed/1000:-2;
   r.mesh.visible=this.harpVisible;
   r.geometry.instanceCount=this.quality==='power'?2:3;
   const u=r.material.uniforms;
   u.uFX.value=effect;
   u.uWidth.value=clampWidth(s.width??this.stringLook.stringWidth);u.uOpacity.value=this.stringLook.stringOpacity;u.uGlow.value=this.stringLook.stringGlow;
   u.uColor.value.setHSL(s.color,s.locked?.50:.96,s.id===this.selectedId||this.secondary.has(s.id)?.85:.67);
   u.uEnergy.value=s.energy+Math.min(1,elasticStretch(s)*2)+(s.id===this.selectedId||this.secondary.has(s.id)?.3:s.id===this.hoveredId?.18:0);
   u.uSound.value=this.audio.rms*2+this.audio.mid*.4;
   u.uExposure.value=this.config.exposure*this.config.brightness*1.45;
   u.uPulse.value=pulse;u.uPluck.value=s.lastPosition;
   u.uTime.value=now/1000;
  }
  this.sparkPool.update(dt,this.audio.high);
  this.sparks.visible=this.harpVisible&&this.sparkPool.alive>0;
  for(const r of this.ripples)if(r.mesh.visible){
   const t=(now-r.started)/1000/r.duration;
   if(t>=1||!this.config.ripple)r.mesh.visible=false;
   else r.material.uniforms.uAge.value=clamp(t,0,1);
  }
  this.renderer.info.reset();
  try{
   if(this.config.bloom&&!this.composerFailed&&this.composer&&this.quality!=='power')this.composer.render();
   else this.renderer.render(this.scene,this.camera);
  }catch(error){this.composerFailed=true;console.warn('Bloom failed; direct-render fallback',error);this.renderer.render(this.scene,this.camera);}
 }
 get drawingCanvas(){return this.contextLost||!this.renderer?this.fallback:this.canvas;}
 projectPoint(p:Vec2):Vec2{const q=new THREE.Vector3(p.x,p.y,0).project(this.camera);return {x:(q.x+1)/2,y:(1-q.y)/2};}
 getStats():{drawCalls:number;triangles:number;particles:number;fps:number;quality:string;bloomActive:boolean;fallback:boolean}{
  return {drawCalls:this.renderer?.info.render.calls??0,triangles:this.renderer?.info.render.triangles??0,
   particles:this.sparkPool.alive,fps:this.averageFps,quality:this.quality,
   bloomActive:this.config.bloom&&!this.composerFailed&&this.quality!=='power'&&!this.contextLost,
   fallback:this.composerFailed||this.contextLost};
 }
 dispose():void{
  window.removeEventListener('resize',this.onResize);this.observer?.disconnect();if(this.resizeFrame)cancelAnimationFrame(this.resizeFrame);
  this.canvas.removeEventListener('webglcontextlost',this.lost);
  this.canvas.removeEventListener('webglcontextrestored',this.restored);
  for(const r of this.stage.values()){r.geometry.dispose();r.material.dispose();}
  this.sparkPool.geometry.dispose();(this.sparks.material as THREE.Material).dispose();
  this.backdrop.geometry.dispose();(this.backdrop.material as THREE.Material).dispose();
  for(const r of this.ripples)r.material.dispose();
  this.ripples[0]?.mesh.geometry.dispose();this.composer?.dispose();this.renderer?.dispose();this.fallback.remove();
 }
}
