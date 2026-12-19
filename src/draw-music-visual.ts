import * as THREE from 'three';
import type {DrawCurve} from './draw-music-model';

export type DrawMaterial='glass'|'metal'|'neon'|'crystal'|'liquid';
type Item={mesh:THREE.Mesh<THREE.TubeGeometry,THREE.MeshPhysicalMaterial>;points:DrawCurve['points'];count:number;color:string;size:number;style:DrawMaterial;builtAt:number};
const materials:Record<DrawMaterial,{metalness:number;roughness:number;clearcoat:number;emissiveIntensity:number;opacity:number}>={
 glass:{metalness:.18,roughness:.085,clearcoat:1,emissiveIntensity:.65,opacity:.96},
 metal:{metalness:.78,roughness:.19,clearcoat:.85,emissiveIntensity:.38,opacity:1},
 neon:{metalness:.1,roughness:.25,clearcoat:.65,emissiveIntensity:1.4,opacity:1},
 crystal:{metalness:.3,roughness:.08,clearcoat:1,emissiveIntensity:.5,opacity:.8},
 liquid:{metalness:.48,roughness:.24,clearcoat:1,emissiveIntensity:.52,opacity:.95}
};
/** Transparent GPU stage, with reusable tube geometries. Camera stays visible below it. */
export class DrawingVisual {
 private renderer:THREE.WebGLRenderer;private scene=new THREE.Scene();private camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,2000);
 private items=new Map<number,Item>();private width=0;private height=0;private dirty=true;
 constructor(host:HTMLElement){
  this.renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
  this.renderer.domElement.className='dm-three';this.renderer.setClearColor(0x000000,0);this.renderer.setPixelRatio(Math.min(1.75,window.devicePixelRatio||1));this.renderer.outputColorSpace=THREE.SRGBColorSpace;
  host.append(this.renderer.domElement);this.camera.position.set(0,0,700);this.camera.lookAt(0,0,0);
  this.scene.add(new THREE.HemisphereLight(0xc9ecff,0x3f183f,2.0));
  for(const [x,y,z,intensity,color] of [[-300,400,500,4,0xffffff],[300,-200,250,2.5,0x9ddaff],[0,100,100,1.4,0xffd9bd]]){const light=new THREE.DirectionalLight(color,intensity);light.position.set(x,y,z);this.scene.add(light);}
 }
 private remove(id:number){const old=this.items.get(id);if(!old)return;this.scene.remove(old.mesh);old.mesh.geometry.dispose();old.mesh.material.dispose();this.items.delete(id);this.dirty=true;}
 private resize(w:number,h:number){if(w===this.width&&h===this.height)return;this.width=w;this.height=h;this.renderer.setSize(w,h,false);this.camera.left=-w/2;this.camera.right=w/2;this.camera.top=h/2;this.camera.bottom=-h/2;this.camera.updateProjectionMatrix();for(const id of this.items.keys())this.remove(id);}
 draw(curves:readonly DrawCurve[],w:number,h:number,size:number,style:DrawMaterial,now:number,activeIds:ReadonlySet<number>){
  this.resize(w,h);const alive=new Set(curves.map(c=>c.id));
  for(const id of this.items.keys())if(!alive.has(id))this.remove(id);
  for(const curve of curves){
   if(curve.points.length<2)continue;const old=this.items.get(curve.id);
   const same=old&&old.points===curve.points&&old.count===curve.points.length&&old.color===curve.color&&old.size===size&&old.style===style;
   // A live stroke is updated at most every 32 ms; completed curves never rebuild each frame.
   if(!same&&(!old||old.points!==curve.points||old.size!==size||old.color!==curve.color||old.style!==style||now-old.builtAt>=32)){
    const sampled=curve.points.filter((_,i)=>i===0||i===curve.points.length-1||i%Math.max(1,Math.ceil(curve.points.length/240))===0).map(p=>new THREE.Vector3((p.x-.5)*w,(.5-p.y)*h,0));
    const unique=sampled.filter((p,i)=>!i||p.distanceToSquared(sampled[i-1])>.000001);if(unique.length<2){this.remove(curve.id);continue;}
    const path=new THREE.CatmullRomCurve3(unique,false,'centripetal');
    const geometry=new THREE.TubeGeometry(path,Math.max(24,Math.min(480,unique.length*4)),size*.5,12,false);
    // A growing stroke only changes its path. Replacing the material too
    // would throw away the sole shader reference and recompile it mid-drag.
    let mesh:Item['mesh'];
    if(old&&old.style===style&&old.color===curve.color){
     mesh=old.mesh;
     mesh.geometry.dispose();
     mesh.geometry=geometry;
    }else{
     this.remove(curve.id);
     const config=materials[style];
     const material=new THREE.MeshPhysicalMaterial({color:curve.color,emissive:curve.color,...config,transparent:config.opacity<1,depthWrite:config.opacity===1});
     mesh=new THREE.Mesh(geometry,material);
     this.scene.add(mesh);
    }
    this.items.set(curve.id,{mesh,points:curve.points,count:curve.points.length,color:curve.color,size,style,builtAt:now});this.dirty=true;
   }
   const item=this.items.get(curve.id);if(item){const level=materials[style].emissiveIntensity+(activeIds.has(curve.id)?.75:0);if(Math.abs(item.mesh.material.emissiveIntensity-level)>.001){item.mesh.material.emissiveIntensity=level;this.dirty=true;}}
  }
  if(this.dirty){this.renderer.render(this.scene,this.camera);this.dirty=false;}
 }
 dispose(){for(const id of this.items.keys())this.remove(id);this.renderer.dispose();this.renderer.forceContextLoss();this.renderer.domElement.remove();}
}
