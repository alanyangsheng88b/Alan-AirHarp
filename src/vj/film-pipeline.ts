import * as T from 'three';

export type FilmSettings={
  mix:number;mode:'crossfade'|'add'|'screen';bloom:number;vignette:number;
  grain:number;exposure:number;fade:number;time:number;feedback?:number;
  // Only the visual workbench opts into the new post-processing budget.
  // Piano cinema, anatomy and older callers retain their original pass.
  quality?:number;
};

const vertexShader=`
  varying vec2 vUv;
  void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}
`;

// Composition and feedback run in scene-linear light, before thresholding,
// exposure and display conversion. Screen mixes the SDR portions and retains
// *both* HDR tails, rather than clipping bright instruments on deck B.
const composite=`
  varying vec2 vUv;
  uniform sampler2D a,b;
  uniform float uMix,uMode;
  vec3 combine(vec2 uv){
    vec3 x=texture2D(a,uv).rgb;
    if(uMix<=.001)return x;
    vec3 y=texture2D(b,uv).rgb;
    if(uMode<.5)return mix(x,y,uMix);
    y*=uMix;
    if(uMode<1.5)return x+y;
    return x+y-clamp(x,0.,1.)*clamp(y,0.,1.);
  }
`;

// Keep very faint halos representable in the two temporary bloom buffers
// on RGBA8 devices. The original image, history and final output stay linear.
const glowCodec=`
  vec3 packGlow(vec3 c){
    #ifdef PACK_BLOOM
      return sqrt(max(vec3(0.),c));
    #else
      return c;
    #endif
  }
  vec3 unpackGlow(vec3 c){
    #ifdef PACK_BLOOM
      return c*c;
    #else
      return c;
    #endif
  }
`;

const threshold=`
  // One soft knee for the whole color. Subtracting the threshold separately
  // from R/G/B strips the weaker channels from cyan and violet highlights.
  vec3 bright(vec3 c){
    float peak=max(c.r,max(c.g,c.b));
    float knee=clamp(peak-.28,0.,.40);
    float glow=min(16.,max(peak-.48,knee*knee/.80));
    return c*(glow/max(.00001,peak));
  }
`;

function pass(fragmentShader:string,uniforms:Record<string,T.IUniform>,toneMapped=false){
  return new T.ShaderMaterial({depthTest:false,depthWrite:false,toneMapped,uniforms,vertexShader,fragmentShader});
}
function inputs(){
  return {a:{value:null},b:{value:null},uMix:{value:0},uMode:{value:0}};
}
function setInputs(material:T.ShaderMaterial,a:T.Texture,b:T.Texture,mix:number,mode:number){
  const u=material.uniforms;
  u.a.value=a;u.b.value=mix>.001?b:a;u.uMix.value=mix;u.uMode.value=mode;
}

const historyShader=composite+`
  uniform sampler2D previous;
  uniform float uRetention;
  void main(){
    vec3 c=combine(vUv);
    if(uRetention>.001)c=mix(c,max(c,texture2D(previous,vUv).rgb),uRetention);
    gl_FragColor=vec4(c,1.);
  }
`;

// Extract BEFORE averaging: a narrow hot line must not disappear when the
// four-pixel footprint around it is mostly dark. The broad band downsamples
// the already extracted near band and must not reapply the threshold.
const downsample=composite+threshold+glowCodec+`
  uniform vec2 uStep;
  uniform float uExtract;
  vec3 sampleAt(vec2 p){
    vec3 c=combine(vUv+p*uStep);
    return uExtract>.5?bright(c):unpackGlow(c);
  }
  void main(){
    vec3 c=sampleAt(vec2(-1.,-1.))+sampleAt(vec2(1.,-1.))
          +sampleAt(vec2(-1.,1.))+sampleAt(vec2(1.,1.));
    gl_FragColor=vec4(packGlow(.25*c),1.);
  }
`;

// Separable nine-tap Gaussian, paired into five bilinear reads per axis.
const gaussian=glowCodec+`
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 uStep;
  vec3 texel(vec2 p){return unpackGlow(texture2D(source,p).rgb);}
  void main(){
    vec2 x=uStep*1.38461538,y=uStep*3.23076923;
    vec3 c=texel(vUv)*.22702703
      +(texel(vUv-x)+texel(vUv+x))*.31621622
      +(texel(vUv-y)+texel(vUv+y))*.07027027;
    gl_FragColor=vec4(packGlow(c),1.);
  }
`;

const finish=composite+threshold+glowCodec+`
  uniform float uBloom,uVignette,uGrain,uExposure,uFade,uTime,uTier;
  uniform vec2 uTexel;
  uniform sampler2D nearGlow,wideGlow;
  vec3 glow(vec3 center){
    if(uTier<-.5){
      vec3 g=vec3(0.);
      for(int i=0;i<8;i++){
        float angle=float(i)*.785398;
        vec2 d=vec2(cos(angle),sin(angle))*uTexel*4.;
        g+=max(combine(vUv+d)-vec3(.45),0.)+max(combine(vUv+d*2.5)-vec3(.45),0.)*.5;
      }
      return g/12.;
    }
    if(uTier<.5){
      vec2 x=vec2(uTexel.x,0.),y=vec2(0.,uTexel.y);
      return bright(center)*.36+.16*(bright(combine(vUv-x))+bright(combine(vUv+x))
                               +bright(combine(vUv-y))+bright(combine(vUv+y)));
    }
    vec3 g=unpackGlow(texture2D(nearGlow,vUv).rgb);
    if(uTier>1.5)g+=.42*max(vec3(0.),unpackGlow(texture2D(wideGlow,vUv).rgb)-g);
    return g;
  }
  void main(){
    vec3 c=combine(vUv);
    if(uBloom>.001)c+=glow(c)*uBloom;
    float edge=dot(vUv-.5,vUv-.5)*2.;
    c*=1.-uVignette*smoothstep(.15,.9,edge);
    if(uGrain>.0){
      float n=fract(sin(dot(gl_FragCoord.xy+uTime*12.,vec2(12.9898,78.233)))*43758.5453)-.5;
      c=max(vec3(0.),c*uExposure+n*uGrain);
    }else c=max(vec3(0.),c*uExposure);
    gl_FragColor=vec4(c*uFade,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

type Pair=[T.WebGLRenderTarget,T.WebGLRenderTarget];

export class FilmPipeline{
  private r:T.WebGLRenderer;
  private scene=new T.Scene();
  private camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  private quad:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
  private a:T.WebGLRenderTarget;
  private b:T.WebGLRenderTarget;
  private history:Pair;
  private historyIndex=0;
  private historyValid=false;
  private bands:Pair[]=[];
  private type:T.TextureDataType;
  private retain=pass(historyShader,{...inputs(),previous:{value:null},uRetention:{value:0}});
  private reduce=pass(downsample,{...inputs(),uStep:{value:new T.Vector2()},uExtract:{value:1}});
  private blur=pass(gaussian,{source:{value:null},uStep:{value:new T.Vector2()}});
  private output=pass(finish,{
    ...inputs(),uBloom:{value:0},uVignette:{value:0},uGrain:{value:0},uExposure:{value:1},
    uFade:{value:1},uTime:{value:0},uTexel:{value:new T.Vector2(1,1)},uTier:{value:-1},
    nearGlow:{value:null},wideGlow:{value:null},
  },true);

  constructor(r:T.WebGLRenderer){
    this.r=r;
    this.type=r.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType;
    if(this.type===T.UnsignedByteType){
      for(const material of [this.reduce,this.blur,this.output])material.defines.PACK_BLOOM=1;
    }
    this.a=this.target(true);this.b=this.target(true);
    this.history=[this.target(),this.target()];
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.output);
    this.quad.frustumCulled=false;
    this.scene.add(this.quad);
  }

  private target(depthBuffer=false){
    const target=new T.WebGLRenderTarget(1,1,{type:this.type,depthBuffer});
    target.texture.colorSpace=T.LinearSRGBColorSpace;
    return target;
  }

  private draw(material:T.ShaderMaterial,target:T.WebGLRenderTarget|null){
    this.quad.material=material;
    this.r.setRenderTarget(target);
    this.r.render(this.scene,this.camera);
  }

  private trimBands(count:number){
    while(this.bands.length>count){
      for(const target of this.bands.pop()!)target.dispose();
    }
  }

  private band(index:number,source:T.WebGLRenderTarget,mix:number,mode:number){
    const [image,scratch]=this.bands[index]??(this.bands[index]=[this.target(),this.target()]);
    const w=Math.ceil(source.width/2),h=Math.ceil(source.height/2);
    image.setSize(w,h);scratch.setSize(w,h);
    setInputs(this.reduce,source.texture,this.b.texture,mix,mode);
    this.reduce.uniforms.uExtract.value=index===0?1:0;
    this.reduce.uniforms.uStep.value.set(.5/source.width,.5/source.height);
    this.draw(this.reduce,image);
    const u=this.blur.uniforms;
    u.source.value=image.texture;u.uStep.value.set(1/w,0);
    this.draw(this.blur,scratch);
    u.source.value=scratch.texture;u.uStep.value.set(0,1/h);
    this.draw(this.blur,image);
    return image;
  }

  resize(w:number,h:number){
    if(this.a.width===w&&this.a.height===h)return;
    this.a.setSize(w,h);this.b.setSize(w,h);
    for(const target of this.history)target.setSize(w,h);
    this.resetHistory();
    this.output.uniforms.uTexel.value.set(1/w,1/h);
  }

  resetHistory(){this.historyValid=false;this.historyIndex=0;}

  render(stage:T.Scene,camera:T.Camera,second:T.Scene|null,secondCamera:T.Camera,s:FilmSettings){
    const r=this.r;
    const mode=s.mode==='add'?1:s.mode==='screen'?2:0;
    let mix=second&&s.mix>.001?s.mix:0;
    let source=this.a;
    const feedback=Math.max(0,Math.min(.92,s.feedback??0));
    const tier=s.quality===undefined?-1:s.quality<=.65?0:s.quality>1?2:1;
    const count=s.bloom>.001?Math.max(0,tier):0;
    const prior=r.getRenderTarget();
    try{
      this.trimBands(count);
      r.setRenderTarget(this.a);r.render(stage,camera);
      if(second&&mix>0){r.setRenderTarget(this.b);r.render(second,secondCamera);}
      if(feedback>.001){
        const nextIndex=1-this.historyIndex;
        setInputs(this.retain,source.texture,this.b.texture,mix,mode);
        const u=this.retain.uniforms;
        u.previous.value=this.historyValid?this.history[this.historyIndex].texture:source.texture;
        u.uRetention.value=this.historyValid?feedback:0;
        source=this.history[nextIndex];
        this.draw(this.retain,source);
        this.historyIndex=nextIndex;this.historyValid=true;
        mix=0;
      }else this.resetHistory();

      const u=this.output.uniforms;
      setInputs(this.output,source.texture,this.b.texture,mix,mode);
      u.uTier.value=tier;u.uBloom.value=s.bloom;u.uVignette.value=s.vignette;
      u.uGrain.value=s.grain;u.uExposure.value=s.exposure;u.uFade.value=s.fade;u.uTime.value=s.time;
      const near=count>0?this.band(0,source,mix,mode):null;
      const wide=count>1&&near?this.band(1,near,0,0):null;
      u.nearGlow.value=near?.texture??null;u.wideGlow.value=wide?.texture??null;
      this.draw(this.output,null);
    }finally{
      if(r.getRenderTarget()!==prior)r.setRenderTarget(prior);
    }
  }

  dispose(){
    this.a.dispose();this.b.dispose();
    for(const target of this.history)target.dispose();
    this.trimBands(0);
    this.quad.geometry.dispose();
    for(const material of [this.retain,this.reduce,this.blur,this.output])material.dispose();
  }
}
