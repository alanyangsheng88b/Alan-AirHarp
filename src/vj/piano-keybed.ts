import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {pianoKeys,type PianoFrame} from '../piano-model.ts';

export type RenderKey = {
  x:number; z:number; black:boolean; travel:number; down:boolean; left?:boolean;
};
const hinge=(key:RenderKey)=>key.black ? 1.365 : 1.33;
const angle=(key:RenderKey)=>key.travel*(key.black ? .062 : .048);

// The key pivots around its rear top edge. Project both modelled and tracked
// fingertips onto that same tilted surface, not the key's unpressed center.
export function keySurface(key:RenderKey,z:number) {
  return (key.black ? .32 : .11) - Math.tan(angle(key))*(z-hinge(key));
}

function instances(name:string,geometry:T.BufferGeometry,material:T.Material,count:number) {
  const batch=new T.InstancedMesh(geometry,material,count);
  batch.name=name;
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  // Keys may be added and moved after the first frame; do not cull using
  // the initial, potentially empty, bounding sphere.
  batch.frustumCulled=false;
  batch.count=0;
  return batch;
}

// A beveled ribbon with a bright leading edge. The gradient is geometry-local
// so hand color and velocity remain independent instance attributes.
function noteRibbon(){
  const geo=new T.PlaneGeometry(1,1,3,3).rotateX(-Math.PI/2);
  const position=geo.getAttribute('position');
  const colors=new T.BufferAttribute(new Float32Array(position.count*3),3);
  const outline=[-.81,-.31,.31,.81],length=[-.5,-.4,.43,.5];
  for(let i=0;i<position.count;i++){
    const row=i>>2,column=i%4,edge=column===0||column===3;
    const corner=edge&&(row===0||row===3);
    position.setXYZ(i,outline[column]*(corner?.78:1),edge?.017:.03,length[row]);
    const light=[.34,.7,1.23,1.52][row]*(edge?.62:1);
    colors.setXYZ(i,light,light,light);
  }
  geo.setAttribute('color',colors);
  return geo;
}

// A soft optical falloff on either side of the note. Keep the full
// duration and strike edge unblurred, and retain a single instanced draw.
function noteInk(){
  return new T.ShaderMaterial({
    vertexColors:true,transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`varying vec2 p;
      varying vec3 tint;
      void main(){
        p=uv;
        tint=instanceColor*color;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec2 p;
      varying vec3 tint;
      void main(){
        float outer=clamp(abs(p.x-.5)*3.-.5,0.,1.);
        float glow=(1.-outer)*(1.-outer);
        float rim=1.-smoothstep(.0,.09,outer);
        float head=1.-smoothstep(.0,.11,p.y);
        gl_FragColor=vec4(tint*(.59+rim*.41)+vec3(.38,.48,.68)*(rim*head),
          max(rim,.5*glow));
        #include <colorspace_fragment>
      }`
  });
}

// Three otherwise uploads the full 192-slot allocation on every frame.
function uploadVisible(attribute:T.InstancedBufferAttribute,count:number){
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0,count*attribute.itemSize);
  attribute.needsUpdate=true;
}

export function createKeybed(){
  const keyboard=new T.Group(), keys=new Map<number,RenderKey>();
  const ivory=new T.MeshStandardMaterial({color:0xe6eff0,roughness:.29});
  const ebony=new T.MeshStandardMaterial({color:0x131a24,roughness:.24});
  const active=new T.MeshStandardMaterial({color:0xffffff,roughness:.28,emissive:0x778eff,emissiveIntensity:.22});
  const shape=new RoundedBoxGeometry(1,1,1,1,.026);
  // Bake the shadow at the fallboard and key skirt into the *shared*
  // bevel once. Instance tint still indicates which hand played the note.
  const surface=shape.getAttribute('position');
  const shade=new T.BufferAttribute(new Float32Array(surface.count*3),3);
  for(let i=0;i<surface.count;i++){
    const amount=.72+surface.getZ(i)*.3+surface.getY(i)*.24;
    shade.setXYZ(i,amount*.95,amount*.97,amount);
  }
  shape.setAttribute('color',shade);
  ivory.vertexColors=ebony.vertexColors=active.vertexColors=true;
  const white=instances('piano-white',shape,ivory,52);
  const black=instances('piano-black',shape,ebony,36);
  const pressed=instances('piano-pressed',shape,active,88);
  keyboard.add(white,black,pressed);

  const left=new T.Color(0x4cb9ff),right=new T.Color(0xcf73ff);
  pressed.setColorAt(0,left);
  pressed.instanceColor!.setUsage(T.DynamicDrawUsage);
  const color=new T.Color(), transform=new T.Object3D();
  const roll=instances('piano-roll',noteRibbon(),noteInk(),192);
  roll.setColorAt(0,left);
  roll.instanceColor!.setUsage(T.DynamicDrawUsage);

  let low=0,high=0,width=0;
  function update(p:PianoFrame|undefined,held:ReadonlySet<number>,dt:number){
    let dirty=low!==(p?.low??48)||high!==(p?.high??83);
    if(dirty){
      low=p?.low??48;
      high=p?.high??83;
      keys.clear();
      const layout=pianoKeys(low,high);
      width=8/Math.max(1,layout.white);
      for(const k of layout.keys){
        keys.set(k.midi,{x:(k.x-(layout.white-1)/2)*width,z:k.black?1.84:2.13,black:k.black,travel:0,down:false});
      }
    }

    for(const [midi,key] of keys){
      const down=held.has(midi),target=down?1:0;
      if(down){
        const isLeft=(p?.activeHands?.find(n=>n.midi===midi)?.hand??(midi<60?'left':'right'))==='left';
        if(key.left!==isLeft){key.left=isLeft;dirty=true;}
      }
      if(key.down===down && key.travel===target)continue;
      key.down=down;
      dirty=true;
      key.travel+=(target-key.travel)*(1-Math.exp(-dt*(down?75:38)));
      if(Math.abs(key.travel-target)<.002)key.travel=target;
    }
    if(dirty){
      white.count=black.count=pressed.count=0;
      for(const key of keys.values()){
        const mesh=key.down?pressed:key.black?black:white;
        const depth=key.black?.95:1.6,height=key.black?.32:.22;
        const a=angle(key),s=Math.sin(a),c=Math.cos(a);
        transform.rotation.x=a;
        transform.position.set(key.x,(key.black?.32:.11)-(c*height+s*depth)/2,hinge(key)+(c*depth-s*height)/2);
        transform.scale.set(width*(key.black?.6:.96),height,depth);
        transform.updateMatrix();
        if(key.down)pressed.setColorAt(mesh.count,key.left?left:right);
        mesh.setMatrixAt(mesh.count++,transform.matrix);
      }
      for(const mesh of [white,black,pressed])if(mesh.count)uploadVisible(mesh.instanceMatrix,mesh.count);
      if(pressed.count)uploadVisible(pressed.instanceColor!,pressed.count);
    }

    transform.rotation.x=0;
    const previousCount=roll.count;
    let moved=false,recolored=false;
    roll.count=0;
    if(!p)return;
    for(const n of p.notes){
      if(roll.count>=192)break;
      const key=keys.get(n.midi);
      if(!key)continue;
      const start=Math.max(0,n.at-p.position),end=Math.min(4,n.at+n.duration-p.position);
      if(end<=0||start>3.8)continue;
      const i=roll.count++,offset=i*16,c=i*3;
      const sx=Math.fround(width*(key.black?.65:.92)),sz=Math.fround(Math.max(.05,(end-start)*1.6));
      const x=Math.fround(key.x),z=Math.fround(1.37-(start+end)*.8);
      const m=roll.instanceMatrix.array,ink=roll.instanceColor!.array;
      // Compare effective float32 values, not array identity: the panel can
      // rebuild its visible note list even when transport is paused.
      if(i>=previousCount||m[offset]!==sx||m[offset+10]!==sz||m[offset+12]!==x||m[offset+14]!==z){
        transform.scale.set(sx,1,sz);
        transform.position.set(x,.24,z);
        transform.updateMatrix();
        roll.setMatrixAt(i,transform.matrix);
        moved=true;
      }
      color.copy(n.hand==='left'?left:right).multiplyScalar(.55+.6*n.velocity);
      if(i>=previousCount||ink[c]!==Math.fround(color.r)||ink[c+1]!==Math.fround(color.g)||ink[c+2]!==Math.fround(color.b)){
        roll.setColorAt(i,color);
        recolored=true;
      }
    }
    if(moved)uploadVisible(roll.instanceMatrix,roll.count);
    if(recolored)uploadVisible(roll.instanceColor!,roll.count);
  }
  return {keyboard,roll,keys,update,get width(){return width;},dispose(){
    for(const batch of [white,black,pressed,roll])batch.dispose();
    // Shared geometries and materials are released by disposeScene traversal.
  }};
}
