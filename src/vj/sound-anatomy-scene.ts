import * as T from 'three';
import type {AnatomyKick} from '../sound-anatomy-model';
export type AnatomyVisualTrack={index:number;sound:string;active:boolean;muted:boolean;solo:boolean;volume:number;kick?:AnatomyKick};
export type AnatomyVisualState={tracks:AnatomyVisualTrack[];selected:number};
const names:Record<string,string>={kick:'底鼓',snare:'军鼓',clap:'拍手',hat:'闭镲',open:'开镲',bass:'贝斯',synth:'合成器',pluck:'拨弦',rim:'边击',tom:'通鼓',bell:'牛铃'};
const explanations:Record<string,string>={kick:'鼓头瞬态 → 音高衰减 → 低频鼓尾',snare:'瞬态 + 噪声频带 + 短包络',clap:'多重短噪声瞬态',hat:'高频金属噪声与短衰减',open:'高频金属噪声与长衰减',bass:'低频振荡与滤波包络',synth:'振荡器 → 滤波器 → 放大包络',pluck:'激励 → 共振 → 衰减'};
const colors:Record<string,number>={kick:0xe4935d,snare:0x5cd1d7,clap:0x5cd1d7,hat:0xdcc879,open:0xdcc879,bass:0xb18bf4,synth:0x899cff,pluck:0x80dca5};
function labelSprite(w=512,h=96){const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d')!,texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;const material=new T.SpriteMaterial({map:texture,transparent:true,depthTest:false});const sprite=new T.Sprite(material);let previous='';return {sprite,set(text:string){if(text===previous)return;previous=text;ctx.clearRect(0,0,w,h);ctx.fillStyle='#132134e8';ctx.fillRect(0,0,w,h);ctx.fillStyle='#f5eee4';ctx.font='bold '+(h*.40)+'px system-ui, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,w/2,h/2,w-14);texture.needsUpdate=true;},dispose(){sprite.removeFromParent();texture.dispose();material.dispose();}};}
function makeLayer(t:AnatomyVisualTrack){const group=new T.Group(),parts:T.Mesh[]=[],color=colors[t.sound]??0xa4bacf;group.userData.anatomyTrack=t.index;
 const material=new T.MeshStandardMaterial({color,metalness:.4,roughness:.38,emissive:color,emissiveIntensity:.08}),wire=new T.MeshBasicMaterial({color,wireframe:true,transparent:true,opacity:.35});
 function add(g:T.BufferGeometry,m:T.Material=material){const ob=new T.Mesh(g,m);group.add(ob);parts.push(ob);return ob;}
 let membrane:T.Mesh|undefined;let membraneBase:Float32Array|undefined;
 if(t.sound==='kick'||t.sound==='snare'||t.sound==='clap'||t.sound==='tom'){
  add(new T.CylinderGeometry(.86,.86,.15,48),wire);add(new T.CylinderGeometry(.91,.91,.065,48));add(new T.CylinderGeometry(.89,.89,.065,48));
  for(const r of [.3,.55,.78]){const ob=add(new T.TorusGeometry(r,.018,8,48),wire);ob.rotation.x=Math.PI/2;}
  const profile=t.sound==='kick'?[new T.Vector2(.0,-.12),new T.Vector2(.28,-.12),new T.Vector2(.58,.04),new T.Vector2(.84,.13)]:[new T.Vector2(0,0),new T.Vector2(.35,0),new T.Vector2(.72,.015),new T.Vector2(.84,.035)];membrane=add(new T.LatheGeometry(profile,48));membraneBase=new Float32Array(membrane.geometry.attributes.position.array);
  if(t.sound==='snare'||t.sound==='clap')for(let j=0;j<7;j++){const ob=add(new T.CylinderGeometry(.012,.012,1.35,6),wire);ob.rotation.z=Math.PI/2;ob.position.z=(j-3)*.15;}
 }else if(t.sound==='hat'||t.sound==='open'){
  for(let j=0;j<2;j++){const ob=add(new T.LatheGeometry([new T.Vector2(.03,.10),new T.Vector2(.16,.13),new T.Vector2(.35,.035),new T.Vector2(.83,0),new T.Vector2(.83,-.018)],48),j===1?wire:material);ob.rotation.y=j*.5;}add(new T.CylinderGeometry(.045,.045,.42,12));
 }else{
  for(let j=0;j<3;j++){const ob=add(new T.TorusGeometry(.68+j*.09,.055,10,48),j===1?wire:material);ob.rotation.x=Math.PI/2;}
  for(let j=0;j<12;j++){const ob=add(new T.BoxGeometry(.08,.10,.08));ob.position.set(Math.cos(j*Math.PI/6)*.68,0,Math.sin(j*Math.PI/6)*.68);}
 }
 const label=labelSprite();label.sprite.position.set(1.43,.05,0);label.sprite.scale.set(1.65,.31,1);group.add(label.sprite);
 return {group,parts,material,wire,label,update(index:number,count:number,selected:boolean,explode:number,peak:number,t:AnatomyVisualTrack){
  const spacing=.53+explode*.16;group.position.y=(count/2-index-.5)*spacing;group.position.x=selected?-.36:0;group.scale.setScalar(selected?1.1:.86);material.emissiveIntensity=.08+Math.min(1,peak)*1.2;wire.opacity=t.muted?.15:.48;group.visible=true;
  for(let j=0;j<parts.length;j++){const ob=parts[j];ob.position.y=(j<3?j-1:0)*(.07+explode*.1+(t.kick?.pitchRatio??8)*.002);ob.scale.set(1+peak*.17,1+peak*.12,1+peak*.17);}
  if(membrane&&membraneBase){const attr=membrane.geometry.attributes.position;for(let k=0;k<attr.count;k++){const x=membraneBase[k*3],y=membraneBase[k*3+1],z=membraneBase[k*3+2],r=Math.hypot(x,z);attr.setY(k,y+peak*.13*Math.max(0,1-r/.84));}attr.needsUpdate=true;membrane.geometry.computeVertexNormals();}
  label.set('T'+(t.index+1)+' '+(names[t.sound]??t.sound)+(t.muted?' · M':t.solo?' · S':''));
 },dispose(){label.dispose();for(const p of parts)p.geometry.dispose();material.dispose();wire.dispose();group.removeFromParent();}};
}
export function createAnatomyStage(){
 const root=new T.Group(),layers=new Map<number,{sound:string;layer:ReturnType<typeof makeLayer>}>(),caption=labelSprite(1024,128);
 caption.sprite.position.set(0,-2.65,0);caption.sprite.scale.set(5.2,.65,1);root.add(caption.sprite);
 const points=new Float32Array(256*3),geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(points,3));const lineMaterial=new T.LineBasicMaterial({color:0x9ce8ee}),line=new T.Line(geometry,lineMaterial);line.frustumCulled=false;root.add(line);
 return {root,pick(ray:T.Raycaster){root.updateMatrixWorld(true);for(const hit of ray.intersectObject(root,true)){let ob:T.Object3D|null=hit.object;while(ob){if(typeof ob.userData.anatomyTrack==='number')return ob.userData.anatomyTrack as number;ob=ob.parent;}}return undefined;},update(state:AnatomyVisualState,peaks:readonly number[],wave:Float32Array,explode:number,bpm:number,focus=false){
  const list=state.tracks.filter(t=>focus?t.index===state.selected:t.active||t.index===state.selected),visible=new Set(list.map(t=>t.index));for(const [id,entry] of layers){if(!visible.has(id)){entry.layer.dispose();layers.delete(id);}}
  list.forEach((t,i)=>{let entry=layers.get(t.index);if(!entry||entry.sound!==t.sound){entry?.layer.dispose();entry={sound:t.sound,layer:makeLayer(t)};layers.set(t.index,entry);root.add(entry.layer.group);}entry.layer.update(i,list.length,t.index===state.selected,explode,t.muted?0:peaks[t.index]??0,t);});
  const selected=state.tracks.find(t=>t.index===state.selected),index=list.findIndex(t=>t.index===state.selected);line.visible=index>=0;const y=(list.length/2-index-.5)*(.53+explode*.16);for(let i=0;i<256;i++){points[i*3]=-2+i/255*1.8;points[i*3+1]=y+(wave[Math.floor(i/255*Math.max(0,wave.length-1))]??0)*.55;points[i*3+2]=.98;}geometry.attributes.position.needsUpdate=true;
  caption.sprite.position.y=-Math.max(2.65,list.length*(.53+explode*.16)/2+.35);
  caption.set(Math.round(bpm)+' BPM · '+(selected?'T'+(selected.index+1)+' '+(names[selected.sound]??selected.sound)+' · '+(explanations[selected.sound]??'瞬态与频谱'):'选择轨道'));
 },dispose(){for(const entry of layers.values())entry.layer.dispose();layers.clear();caption.dispose();geometry.dispose();lineMaterial.dispose();root.removeFromParent();}};
}
