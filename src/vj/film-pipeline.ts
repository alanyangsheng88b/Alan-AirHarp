import * as T from 'three';
export type FilmSettings={mix:number;mode:'crossfade'|'add'|'screen';bloom:number;vignette:number;grain:number;exposure:number;fade:number;time:number;feedback?:number};
export class FilmPipeline{
 private a:T.WebGLRenderTarget;private b:T.WebGLRenderTarget;private quad:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;private scene=new T.Scene();private camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
 private r:T.WebGLRenderer;private history:readonly [T.WebGLRenderTarget,T.WebGLRenderTarget];private historyIndex=0;private historyValid=false;private historyScene=new T.Scene();private historyQuad:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
 constructor(r:T.WebGLRenderer){this.r=r;const type=r.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType;this.a=new T.WebGLRenderTarget(1,1,{type,depthBuffer:true});this.b=new T.WebGLRenderTarget(1,1,{type,depthBuffer:true});this.a.texture.colorSpace=T.LinearSRGBColorSpace;this.b.texture.colorSpace=T.LinearSRGBColorSpace;
 this.history=[new T.WebGLRenderTarget(1,1,{type,depthBuffer:false}),new T.WebGLRenderTarget(1,1,{type,depthBuffer:false})];
 for(const h of this.history)h.texture.colorSpace=T.LinearSRGBColorSpace;
 const hm=new T.ShaderMaterial({depthTest:false,depthWrite:false,toneMapped:false,uniforms:{a:{value:this.a.texture},b:{value:this.b.texture},previous:{value:this.history[0].texture},uMix:{value:0},uMode:{value:0},uRetention:{value:0}},vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,fragmentShader:`uniform sampler2D a,b,previous;uniform float uMix,uMode,uRetention;varying vec2 vUv;void main(){vec3 x=texture2D(a,vUv).rgb,c=x;if(uMix>.001){vec3 y=texture2D(b,vUv).rgb;if(uMode<.5)c=mix(x,y,uMix);else if(uMode<1.5)c=x+y*uMix;else c=1.-(1.-clamp(x,0.,1.))*(1.-clamp(y*uMix,0.,1.))+max(x-1.,0.);}if(uRetention>.001)c=mix(c,max(c,texture2D(previous,vUv).rgb),uRetention);gl_FragColor=vec4(c,1.);}`});
 this.historyQuad=new T.Mesh(new T.PlaneGeometry(2,2),hm);this.historyQuad.frustumCulled=false;this.historyScene.add(this.historyQuad);
 const material=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{a:{value:this.a.texture},b:{value:this.b.texture},uMix:{value:0},uMode:{value:0},uBloom:{value:.4},uVignette:{value:.2},uGrain:{value:.02},uExposure:{value:1},uFade:{value:1},uTime:{value:0},uTexel:{value:new T.Vector2(1,1)}},vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,fragmentShader:`
 uniform sampler2D a,b;uniform float uMix,uMode,uBloom,uVignette,uGrain,uExposure,uFade,uTime;uniform vec2 uTexel;varying vec2 vUv;
 vec3 combine(vec2 uv){vec3 x=texture2D(a,uv).rgb;if(uMix<.001)return x;vec3 y=texture2D(b,uv).rgb;if(uMode<.5)return mix(x,y,uMix);if(uMode<1.5)return x+y*uMix;return 1.-(1.-clamp(x,0.,1.))*(1.-clamp(y*uMix,0.,1.))+max(x-1.,0.);}
 vec3 bright(vec3 c){return max(c-vec3(.45),0.);}
 void main(){vec3 c=combine(vUv),g=vec3(0.);if(uBloom>.001){for(int i=0;i<8;i++){float angle=float(i)*.785398;vec2 d=vec2(cos(angle),sin(angle))*uTexel*4.;g+=bright(combine(vUv+d))+bright(combine(vUv+d*2.5))*.5;}c+=g*uBloom/12.;}
 float edge=dot(vUv-.5,vUv-.5)*2.;c*=1.-uVignette*smoothstep(.15,.9,edge);
 float n=fract(sin(dot(gl_FragCoord.xy+uTime*12.,vec2(12.9898,78.233)))*43758.5453)-.5;
 c=max(vec3(0.),c*uExposure+n*uGrain)*uFade;
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
 this.quad=new T.Mesh(new T.PlaneGeometry(2,2),material);this.quad.frustumCulled=false;this.scene.add(this.quad);}
 resize(w:number,h:number){if(this.a.width!==w||this.a.height!==h){this.a.setSize(w,h);this.b.setSize(w,h);for(const target of this.history)target.setSize(w,h);this.resetHistory();this.quad.material.uniforms.uTexel.value.set(1/w,1/h);}}
 resetHistory(){this.historyValid=false;this.historyIndex=0;}
 render(stage:T.Scene,camera:T.Camera,second:T.Scene|null,secondCamera:T.Camera,s:FilmSettings){
  const r=this.r,u=this.quad.material.uniforms;u.uMix.value=second?s.mix:0;u.uMode.value=s.mode==='add'?1:s.mode==='screen'?2:0;u.uBloom.value=s.bloom;u.uVignette.value=s.vignette;u.uGrain.value=s.grain;u.uExposure.value=s.exposure;u.uFade.value=s.fade;u.uTime.value=s.time;
  r.setRenderTarget(this.a);r.render(stage,camera);if(second&&s.mix>.001){r.setRenderTarget(this.b);r.render(second,secondCamera);}const feedback=Math.max(0,Math.min(.92,s.feedback??0));
  if(feedback>.001){const prev=this.history[this.historyIndex],nextIndex=1-this.historyIndex,next=this.history[nextIndex],hu=this.historyQuad.material.uniforms;hu.a.value=this.a.texture;hu.b.value=this.b.texture;hu.previous.value=prev.texture;hu.uMix.value=u.uMix.value;hu.uMode.value=u.uMode.value;hu.uRetention.value=this.historyValid?feedback:0;r.setRenderTarget(next);r.render(this.historyScene,this.camera);this.historyIndex=nextIndex;this.historyValid=true;u.a.value=next.texture;u.uMix.value=0;}else{this.resetHistory();u.a.value=this.a.texture;}
  r.setRenderTarget(null);r.render(this.scene,this.camera);
 }
 dispose(){this.a.dispose();this.b.dispose();for(const target of this.history)target.dispose();this.historyQuad.geometry.dispose();this.historyQuad.material.dispose();this.quad.geometry.dispose();this.quad.material.dispose();}
}
