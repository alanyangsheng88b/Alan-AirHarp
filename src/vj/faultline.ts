import * as T from 'three';
import type {Signal,VJScene} from './scenes';
// Original procedural stage: a fractured slab mesh, independent kick/bass deformation,
// GPU sparks and an expanding impact ring. No external artwork or shader code.
const hash=(i:number)=>{const v=Math.sin(i*78.233+17.1)*43758.5453;return v-Math.floor(v);};
export function createFaultline():VJScene{
 const root=new T.Group();
 const geometry=new T.BufferGeometry(),positions:number[]=[],normals:number[]=[],colors:number[]=[],seam:number[]=[],seed:number[]=[];
 const nx=28,nz=20,step=.43;
 function vertex(i:number,j:number){const x=(i-nx/2)*step,z=(j-nz/2)*step,n=i+j*(nx+1),dx=(hash(n*2)-.5)*step*.55,dz=(hash(n*2+1)-.5)*step*.55;return new T.Vector3(x+dx,0,z+dz);}
 function tri(a:T.Vector3,b:T.Vector3,c:T.Vector3,col:T.Color,d:number,phase:number){const normal=b.clone().sub(a).cross(c.clone().sub(a)).normalize();for(const p of [a,b,c]){positions.push(p.x,p.y,p.z);normals.push(normal.x,normal.y,normal.z);colors.push(col.r,col.g,col.b);seam.push(d);seed.push(phase);}}
 for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){
  const corners=[vertex(x,z),vertex(x+1,z),vertex(x+1,z+1),vertex(x,z+1)];
  const center=new T.Vector3();corners.forEach(p=>center.add(p));center.multiplyScalar(.25);
  const d=Math.abs(center.x-.58*Math.sin(center.z*.8)-.25*Math.sin(center.z*2.1));
  const phase=hash(x+z*nx),height=-.85+(phase-.5)*.16+Math.exp(-d*.65)*.36;
  for(const p of corners){p.lerp(center,.12+Math.exp(-d*2)*.12);p.y=height+(hash(Math.round((p.x+10)*71+(p.z+10)*113))-.5)*.16;}
  const col=new T.Color().setHSL(.58+phase*.06,.13+phase*.12,.22+phase*.23);
  tri(corners[0],corners[2],corners[1],col,d,phase);tri(corners[0],corners[3],corners[2],col,d,phase);
  const side=col.clone().multiplyScalar(.47);
  for(let k=0;k<4;k++){const a=corners[k],b=corners[(k+1)%4],c=b.clone(),e=a.clone();c.y-=.32;e.y-=.32;tri(a,b,c,side,d,phase);tri(a,c,e,side,d,phase);}
 }
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));geometry.setAttribute('aSeam',new T.Float32BufferAttribute(seam,1));geometry.setAttribute('aSeed',new T.Float32BufferAttribute(seed,1));
 const uniforms={uTime:{value:0},uKick:{value:0},uBass:{value:0},uTreble:{value:0},uSnare:{value:0}};
 const material=new T.MeshStandardMaterial({vertexColors:true,metalness:.82,roughness:.31,emissive:0x25384f,emissiveIntensity:.12,side:T.DoubleSide});
 material.onBeforeCompile=shader=>{Object.assign(shader.uniforms,uniforms);shader.vertexShader='attribute float aSeam; attribute float aSeed; uniform float uTime,uKick,uBass,uTreble,uSnare;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
 float ridge=exp(-aSeam*.95);
 float ripple=sin(aSeam*6.0-uTime*8.0)*exp(-aSeam*.55);
 transformed.y+=ridge*(uBass*1.02-uKick*.52)+ripple*uKick*.19+uSnare*aSeed*.24+sin(uTime*.7+aSeed*6.283)*.035;
 `);};material.customProgramCacheKey=()=> 'alan-faultline-v2';
 const slabs=new T.Mesh(geometry,material);slabs.frustumCulled=false;root.add(slabs);
 const floor=new T.Mesh(new T.PlaneGeometry(14,12),new T.MeshStandardMaterial({color:0x101725,metalness:.7,roughness:.45}));floor.rotation.x=-Math.PI/2;floor.position.y=-1.27;root.add(floor);
 const crackPoints:T.Vector3[]=[];for(let i=0;i<=80;i++){const z=-4.3+i*8.6/80;crackPoints.push(new T.Vector3(.58*Math.sin(z*.8)+.25*Math.sin(z*2.1),-.99,z));}
 const crack=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(crackPoints),100,.055,8,false),new T.MeshBasicMaterial({color:0xff693c}));root.add(crack);
 const waveMaterial=new T.MeshBasicMaterial({color:0xff9561,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide});
 const wave=new T.Mesh(new T.RingGeometry(.96,1.02,96),waveMaterial);wave.rotation.x=-Math.PI/2;wave.position.y=-.38;root.add(wave);
 const n=3200,pg=new T.BufferGeometry(),p=new Float32Array(n*3),a=new Float32Array(n);for(let i=0;i<n;i++){p[i*3]=(hash(i*3)-.5)*11;p[i*3+1]=hash(i*3+1);p[i*3+2]=(hash(i*3+2)-.5)*8;a[i]=hash(i+431);}pg.setAttribute('position',new T.BufferAttribute(p,3));pg.setAttribute('aSeed',new T.BufferAttribute(a,1));
 const pm=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,vertexShader:`attribute float aSeed; uniform float uTime,uKick,uBass,uTreble; varying float vAlpha; void main(){vec3 p=position;float ridge=exp(-abs(p.x-.58*sin(p.z*.8))*1.6);float life=fract(aSeed+uTime*(.15+aSeed*.12));p.y=-.65+life*(.6+uBass*2.0+uKick*.6)*ridge;p.x+=sin(uTime*.8+aSeed*20.0)*.12;vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp((1.4+uTreble*2.0)*8.0/max(1.,-mv.z),1.,5.);vAlpha=(1.-life)*ridge*(.14+uKick*.48+uTreble*.38);}`,fragmentShader:`varying float vAlpha;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(1.,.42,.16,(1.-smoothstep(.05,.5,d))*vAlpha);}`});
 const sparks=new T.Points(pg,pm);sparks.frustumCulled=false;root.add(sparks);
 let age=2,lastKick=0;
 return {root,update(f:Signal){const kick=Math.min(1.5,f.power*Math.max(f.kick,f.onset*.6)),bass=Math.min(1.5,f.power*Math.max(f.bass,f.low*.65));uniforms.uTime.value=f.time;uniforms.uSnare.value=f.snare*f.power;uniforms.uKick.value=kick;uniforms.uBass.value=bass;uniforms.uTreble.value=Math.min(1,f.power*Math.max(f.hat,f.high));material.emissiveIntensity=.12+bass*.22;crack.material.color.setRGB(1,.18+bass*.17,.055);if(kick>lastKick+.17&&age>.12)age=0;lastKick=kick;age+=f.dt;wave.scale.setScalar(.25+age*6);waveMaterial.opacity=f.reduced?0:Math.max(0,1-age*2.7)*Math.min(.5,kick+.1);sparks.visible=!f.reduced;}};
}
