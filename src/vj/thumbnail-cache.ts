import * as T from 'three';
import {scenes,disposeScene,type Signal} from './scenes';
/** Versioned persistent JPEG thumbnails from actual VJ renderer. */
const cachePrefix='alan-vj-thumb-v128-1:';let loading:Promise<void>|undefined;let generation=0;
export function restoreSceneFrames(){const epoch=generation;return loading??(loading=Promise.all(scenes.map(async(s,i)=>{try{const url=localStorage.getItem(cachePrefix+s.id);if(!url||!url.startsWith('data:image/jpeg;base64,')||url.length>100000||frames.has(i))return;const img=new Image();img.src=url;await img.decode();if(epoch!==generation||img.width!==160||img.height!==90||frames.has(i))return;const c=document.createElement('canvas');c.width=160;c.height=90;c.getContext('2d')?.drawImage(img,0,0);frames.set(i,c);revision++;}catch{}})).then(()=>{}));}
export function clearSceneFrames(){generation++;frames.clear();revision++;loading=undefined;for(const s of scenes)try{localStorage.removeItem(cachePrefix+s.id);}catch{}}
const frames=new Map<number,HTMLCanvasElement>();let revision=0;
export function cacheSceneFrame(scene:number,canvas:HTMLCanvasElement){if(frames.has(scene)||canvas.width<2||canvas.height<2)return;const c=document.createElement('canvas');c.width=160;c.height=90;const g=c.getContext('2d');if(!g)return;g.drawImage(canvas,0,0,160,90);const pixels=g.getImageData(0,0,160,90).data;let lo=255,hi=0;for(let i=0;i<pixels.length;i+=4){const l=Math.max(pixels[i],pixels[i+1],pixels[i+2]);lo=Math.min(lo,l);hi=Math.max(hi,l);}if(hi-lo<3)return;frames.set(scene,c);revision++;try{localStorage.setItem(cachePrefix+scenes[scene].id,c.toDataURL('image/jpeg',.78));}catch{/* quota/private browsing: session cache remains usable */}}
export const sceneFrame=(scene:number)=>frames.get(scene);
export const frameRevision=()=>revision;

export const thumbnailCount=()=>frames.size;
let busy=false;
export async function generateSceneFrames(progress:(done:number,total:number)=>void,signal?:AbortSignal){
 if(busy)throw Error('缩略图生成正在执行');busy=true;await restoreSceneFrames();
 let renderer:T.WebGLRenderer|undefined;
 try{renderer=new T.WebGLRenderer({antialias:false,alpha:false,preserveDrawingBuffer:true});renderer.setPixelRatio(1);renderer.setSize(160,90,false);renderer.setClearColor(0x050915);renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.25;
 const stage=new T.Scene(),camera=new T.PerspectiveCamera(48,160/90,.1,100);stage.add(new T.HemisphereLight(0xc1ddff,0x25203b,2));const a=new T.DirectionalLight(0x90d6ff,3);a.position.set(3,6,4);stage.add(a);const b=new T.DirectionalLight(0xff854d,2);b.position.set(-4,2,-3);stage.add(b);
 const failures:string[]=[];
 for(const [i,s] of scenes.entries()){if(signal?.aborted)break;if(frames.has(i)){progress(frames.size,scenes.length);continue;}let v:ReturnType<typeof s.create>|undefined;
 try{v=s.create(renderer);stage.add(v.root);camera.position.set(1.6,2.5,8);camera.lookAt(0,0,0);if(s.id==='tunnel'){camera.position.set(0,0,5.5);camera.lookAt(0,0,-4);}const sample:Signal={gpuQuality:.4,trail:.15,magnetStrength:.6,magnetAngle:0,magnetSpacing:.5,physicalHits:[],physicalDt:1/30,physicalFrozen:false,physicalEpoch:1,time:1.5,dt:1/30,kick:.65,bass:.55,snare:.3,hat:.35,melody:.5,low:.5,mid:.4,high:.35,rms:.45,pitch:440,onset:.5,power:1,reduced:false,beat:3,beatPhase:.25,barPhase:.75,downbeat:.2,offbeat:.4,locked:true};for(let j=0;j<4;j++)v.update({...sample,time:1.5+j/30});renderer.setRenderTarget(null);renderer.render(stage,camera);cacheSceneFrame(i,renderer.domElement);if(!frames.has(i))throw Error('渲染帧无有效像素差异');}catch(e){failures.push(s.label+': '+String(e));}finally{if(v)disposeScene(v.root);}progress(frames.size,scenes.length);await new Promise<void>(resolve=>setTimeout(resolve,0));}
 return failures;
 }finally{renderer?.dispose();renderer?.forceContextLoss();busy=false;}
}
