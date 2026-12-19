import * as T from 'three';
import type {Signal} from './scenes.ts';

const tau=Math.PI*2;
type Point=[number,number,number];

// Build static, hard-edged surfaces once. Vertices split at each machined
// edge or facet so specular highlights don't bleed over bevels.
class Facets{
  xyz:number[]=[];
  face(a:Point,b:Point,c:Point,d?:Point){
    this.xyz.push(...a,...b,...c);
    if(d)this.xyz.push(...a,...c,...d);
  }
  finish(){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3));
    geometry.computeVertexNormals();
    return geometry;
  }
}

// Alternating break facets catch different lights on either side of the
// girdle. Both tips close at one point; no collapsed "pole" triangles.
export function cutCrystal(shard=false){
  const facets=new Facets(),n=shard?5:8;
  const levels=shard?[[.112,-.037,0],[.095,.053,.21]]:
    [[.66,-.68,.5],[1.104,-.12,0],[1.12,.021,0],[.815,.56,.5],[.41,1.02,0]];
  const bottom:Point=[0,shard?-.147:-1.46,0],top:Point=[0,shard?.191:1.47,0];
  const rings=levels.map(([r,y,phase])=>Array.from({length:n},(_,i):Point=>{
    const a=(i+phase)*tau/n;
    return [Math.cos(a)*r,y,Math.sin(a)*r];
  }));
  for(let i=0;i<n;i++){
    const j=(i+1)%n;
    facets.face(bottom,rings[0][i],rings[0][j]);
    for(let k=1;k<rings.length;k++){
      facets.face(rings[k-1][i],rings[k][i],rings[k][j],rings[k-1][j]);
    }
    const end=rings[rings.length-1];
    facets.face(end[i],top,end[j]);
  }
  return facets.finish();
}

const toothCount=28;
// A closed annular solid, not 28 boxes intersecting a torus. Radius follows
// a trapezoidal flank with a relieved root and chamfered leading edges.
function rotor(radius:number){
  const body=new Facets(),light=new Facets();
  const profile=[
    [-.107,.052,0],[-.083,.077,0],[.033,.077,0],[.065,.067,1],[.082,.043,1],
    [.082,-.043,1],[.065,-.067,1],[.033,-.077,0],[-.083,-.077,0],[-.107,-.052,0],
  ];
  const rim=(a:number,r:number,z:number):Point=>[Math.cos(a)*r,Math.sin(a)*r,z];
  const stations=[[0,0],[.224,0],[.30,.016],[.385,.086],[.615,.086],[.70,.016],[.776,0]];
  const rings=Array.from({length:toothCount},(_,tooth)=>stations.map(([phase,h])=>{
    const a=(tooth+phase)*tau/toothCount;
    return profile.map(([r,z,s])=>rim(a,radius+r+h*s,z));
  })).flat();
  for(let i=0;i<rings.length;i++){
    const a=rings[i],b=rings[(i+1)%rings.length];
    for(let j=0;j<profile.length;j++){
      const k=(j+1)%profile.length;
      body.face(a[j],a[k],b[k],b[j]);
    }
  }
  // The inset timing track is broken at each tooth so rotation remains
  // readable even when the camera looks straight down the spindle.
  for(const sign of [-1,1])for(let i=0;i<toothCount;i++){
    const track=(t:number,r:number)=>rim((i+t)*tau/toothCount,radius+r,.079*sign);
    for(let j=0;j<3;j++){
      const a=.048+j*.3,b=a+.3;
      const inner=i%7===0?-.072:-.052;
      if(sign>0)light.face(track(a,inner),track(a,.005),track(b,.005),track(b,inner));
      else light.face(track(a,inner),track(b,inner),track(b,.005),track(a,.005));
    }
  }
  return {shell:body.finish(),rail:light.finish()};
}

export function buildClockwork(root:T.Group,palette:number[]){
  root.scale.setScalar(1.15);
  const core=new T.Group();
  const hub=new T.Mesh(new T.IcosahedronGeometry(.68,2),new T.MeshStandardMaterial({
    color:0xed9551,emissive:0xe66c27,emissiveIntensity:.22,metalness:.56,roughness:.27,flatShading:true,
  }));
  const cage=new T.LineSegments(new T.EdgesGeometry(new T.IcosahedronGeometry(.75,1)),
    new T.LineBasicMaterial({color:0xffdba8}));
  core.add(hub,cage);root.add(core);
  const steel=new T.MeshStandardMaterial({color:0x849cbf,metalness:.53,roughness:.29,
    emissive:0x202c54,emissiveIntensity:.28});
  const pin=new T.CylinderGeometry(.024,.024,.16,6).rotateX(Math.PI/2);
  const gears=palette.map((color,i)=>{
    const group=new T.Group(),radius=1.2+i*.42;
    const {shell,rail}=rotor(radius);
    const marker=new T.MeshBasicMaterial({color});
    const pins=new T.InstancedMesh(pin,marker,toothCount);
    const transform=new T.Matrix4();
    for(let j=0;j<toothCount;j++){
      const a=tau*(j+.5)/toothCount;
      pins.setMatrixAt(j,transform.makeTranslation(Math.cos(a)*(radius+.077),Math.sin(a)*(radius+.077),0));
    }
    const roller=new T.Mesh(shell,steel);
    roller.name='vj-gear-'+i;
    group.add(roller,new T.Mesh(rail,marker),pins);
    group.rotation.x=i*.62;
    root.add(group);
    return {group,pins};
  });
  root.userData.disposeGpu=()=>{for(const {pins} of gears)pins.dispose();};
  return (f:Signal,impulse:number,bass:number)=>{
    core.scale.setScalar(1+Math.min(.42,impulse*.55));
    core.rotation.y+=f.dt*(.18+.54*bass);
    hub.material.emissiveIntensity=.22+.55*impulse;
    for(let i=0;i<gears.length;i++){
      const {group,pins}=gears[i];
      pins.visible=!f.reduced&&(f.gpuQuality??1)>.8;
      group.rotation.z+=(i%2?-1:1)*(f.dt*(.4+bass*2)+(f.beat ? .11 : 0));
      if(f.downbeat)group.rotation.x=i*.62+f.bass*.2;
    }
  };
}

// A chamfered shaft, stepped shoulder and inset rooftop. Unit height is
// still driven by the original 14 x 14 spectrum, anchored at the floor.
function skyline(){
  const shell=new Facets(),strips=new Facets();
  const corners=[[-.16,-.2],[.16,-.2],[.2,-.16],[.2,.16],[.16,.2],[-.16,.2],[-.2,.16],[-.2,-.16]];
  const rings=[[-.5,1],[.421,1],[.454,.86],[.5,.86]].map(([y,s])=>
    corners.map(([x,z]):Point=>[x*s,y,z*s]));
  const roof=rings[rings.length-1];
  for(let i=0;i<8;i++){
    const j=(i+1)%8;
    for(let k=1;k<rings.length;k++)shell.face(rings[k-1][i],rings[k][i],rings[k][j],rings[k-1][j]);
    shell.face([0,.5,0],roof[j],roof[i]);
  }
  // Alternate rows first: on small displays drop every second row, not
  // every second building. Strips on a face stop before the corner.
  for(const h of [-.28,0,.28,-.42,-.14,.14])for(let side=0;side<4;side++){
    const [x0,z0]=corners[2*side],[x1,z1]=corners[2*side+1];
    const p=(u:number,y:number):Point=>[(x0+u*(x1-x0))*1.013,h+y,(z0+u*(z1-z0))*1.013];
    strips.face(p(.07,0),p(.07,.023),p(.93,.023),p(.93,0));
  }
  return {tower:shell.finish(),lights:strips.finish()};
}

export function buildCity(root:T.Group,random:(n:number)=>number){
  const {tower,lights}=skyline();
  const facade=new T.MeshStandardMaterial({color:0x355478,metalness:.38,roughness:.35,emissive:0x102045});
  const blocks=new T.InstancedMesh(tower,facade,196);
  const windows=new T.InstancedMesh(lights,new T.MeshBasicMaterial(),196);
  // One dynamic matrix buffer, also for the window rows. Avoid rendering
  // against a stale first-frame bounding sphere during fast bass peaks.
  windows.instanceMatrix=blocks.instanceMatrix;
  blocks.instanceMatrix.setUsage(T.DynamicDrawUsage);
  windows.frustumCulled=blocks.frustumCulled=false;
  const floor=new T.Mesh(new T.PlaneGeometry(11,11),new T.MeshStandardMaterial({color:0x101b31,roughness:.4}));
  floor.rotation.x=-Math.PI/2;floor.position.y=-1.6;
  blocks.name='vj-city-towers';windows.name='vj-city-lights';
  root.add(blocks,windows,floor);
  root.userData.disposeGpu=()=>{blocks.dispose();windows.dispose();};
  const matrix=new T.Matrix4(),tint=new T.Color();
  const cyan=new T.Color(0x56eaff),violet=new T.Color(0xb479ff);
  const lots=Array.from({length:196},(_,i)=>{
    const x=i%14-6.5,z=Math.floor(i/14)-6.5;
    tint.copy(cyan).lerp(violet,Math.min(1,.5+(x+z)*.034+random(i)*.07));
    if(random(i+17)>.88)tint.setHex(0xffb76e);
    windows.setColorAt(i,tint.multiplyScalar(.58+random(i)*.75));
    return {x:x*.65,z:z*.65,base:.2+random(i)*1.25,bass:2*random(i+2),mid:3*Math.abs(Math.sin(i))};
  });
  return (f:Signal,bass:number,high:number)=>{
    for(let i=0;i<lots.length;i++){
      const lot=lots[i];
      const h=lot.base+bass*lot.bass+f.mid*lot.mid+f.snare*.7*(i%2);
      matrix.makeScale(1,h,1).setPosition(lot.x,-1.6+h/2,lot.z);
      blocks.setMatrixAt(i,matrix);
    }
    blocks.instanceMatrix.needsUpdate=true;
    const lightCount=lights.getAttribute('position').count;
    lights.setDrawRange(0,f.reduced||(f.gpuQuality??1)<=.8?lightCount/2:lightCount);
    facade.emissiveIntensity=.22+high*.72;
    windows.material.color.setScalar(.75+1.45*high);
  };
}
