import * as T from 'three';
import {createPianoFloor,createPianoSparks} from './piano-lights.ts';
import {createKeybed} from './piano-keybed.ts';
import {createPlayingHand} from './piano-hands.ts';
import type {PianoFrame} from '../piano-model.ts';
import {createTrackedHand} from './piano-tracked.ts';
import type {VJScene,Signal} from './scenes';
export function createPianoScene():VJScene{
 const root=new T.Group();root.userData.physicalMode='Piano · 音符驱动 / 生成指法示意';
 const keybed=createKeybed(),{keyboard,roll,keys}=keybed;root.add(keyboard,roll);
 const casing=new T.Mesh(new T.BoxGeometry(8.5,.25,1.95),new T.MeshStandardMaterial({color:0x101a2b,roughness:.26,metalness:.28}));casing.position.set(0,-.18,2.1);root.add(casing);
 const generated=[createPlayingHand('left'),createPlayingHand('right')];
 const hands=generated.map(h=>h.group);
 root.add(...hands);
 const tracked=[createTrackedHand('left'),createTrackedHand('right')];
 const projections=tracked.map(hand=>hand.group);
 root.add(...projections);
 const impacts=createPianoSparks(),stage=createPianoFloor();
 root.add(impacts.sparks,stage.floor);
 const foreground=[keyboard,roll,casing,...hands,...projections,impacts.sparks];
 root.userData.pianoForeground=foreground;for(const object of foreground)object.traverse(o=>o.layers.set(1));
 const starsGeo=new T.BufferGeometry(),positions=new Float32Array(360*3);for(let i=0;i<360;i++){positions[3*i]=Math.sin(i*91.73)*8;positions[3*i+1]=.5+(Math.sin(i*17.13)+1)*2.3;positions[3*i+2]=-8+(Math.cos(i*31.73)+1)*4;}starsGeo.setAttribute('position',new T.BufferAttribute(positions,3));const starMat=new T.PointsMaterial({color:0x75f0dd,size:.045,transparent:true,opacity:.6});root.add(new T.Points(starsGeo,starMat));
 let lastHeld=new Set<number>();
 keybed.update(undefined,new Set(),0);
 root.userData.disposeGpu=()=>{keybed.dispose();generated.forEach(h=>h.dispose());tracked.forEach(h=>h.dispose());};
 return{root,update(f:Signal){const p:PianoFrame|undefined=f.piano;root.userData.physicalMode=p?.gestureEnabled?(p.gestureSource==='test'?'Piano · 测试骨骼回放':p.gestureSource==='camera'?'Piano · 摄像头关键点投影':'Piano · 等待真实手部'): 'Piano · 生成指法示意';
 const held=new Set(p?.held??[]);
 keybed.update(p,held,f.dt);
 for(const hand of generated)hand.update(p,held,keys,keybed.width,f.dt);
 for(const midi of held){
   const key=keys.get(midi);
   if(key&&!lastHeld.has(midi))impacts.strike(key,f.reduced);
 }
 lastHeld=held;
 impacts.update(f.physicalDt??f.dt);
 stage.update(f);
 for(const hand of tracked)hand.update(p,keys);
 starMat.opacity=.35+Math.min(.6,f.rms*2+f.melody*.3);
 }};
}
