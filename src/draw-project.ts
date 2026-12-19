import {drawScales,unit,type DrawCurve,type DrawPlayback,type DrawPoint,type ShapeRepair} from './draw-music-model.ts';
import type {DrawMaterial} from './draw-music-visual.ts';
import {sanitize,type Patch} from './sound-design-model.ts';

export const palette=['#f79adc','#55d7ff','#ffca75','#a1e99b','#fa688d','#c5a4ff','#70e8d0','#e9eefc'];
type Curve=DrawCurve&{patch:Patch};
export type DrawProject={curves:Curve[];bpm:number;bars:number;direction:'forward'|'reverse';grid:boolean;root:number;octaves:number;playback:DrawPlayback;scale:string;density:number;material:DrawMaterial;width:number;repair?:ShapeRepair;smartMelody?:boolean;smartRhythm?:boolean;live?:boolean};

const validPoints=(points:unknown):points is DrawPoint[]=>Array.isArray(points)&&points.length>=2&&points.length<=4096&&
 points.every(q=>q&&Number.isFinite(q.x)&&Number.isFinite(q.y));
const point=(q:DrawPoint)=>({x:unit(q.x),y:unit(q.y)});

/** Legacy full projects may omit the drawing. An explicit empty project,
 * unlike an omitted one, must clear the old curves on commit. */
export function prepareDrawing(raw:unknown):Required<DrawProject>|undefined{
 if(raw===undefined)return;
 const p=raw as DrawProject;
 if(!p||!Array.isArray(p.curves)||p.curves.length>64)throw Error('无效绘画工程');
 const seen=new Set<number>();
 const curves=p.curves.map(c=>{
  if(!c||!Number.isSafeInteger(c.id)||c.id<1||seen.has(c.id)||!validPoints(c.points))throw Error('无效曲线');
  seen.add(c.id);
  const tone=Math.max(0,Math.min(7,Math.round(Number(c.tone)||0)));
  return {id:c.id,tone,color:palette[tone],points:c.points.map(point),patch:sanitize(c.patch),
   rawPoints:validPoints(c.rawPoints)?c.rawPoints.map(point):undefined};
 });
 return {curves,bpm:Math.max(40,Math.min(200,Number(p.bpm)||100)),bars:[1,2,4].includes(p.bars)?p.bars:2,
  direction:p.direction==='reverse'?'reverse':'forward',grid:p.grid!==false,
  root:Math.max(48,Math.min(59,Math.round(Number(p.root)||48))),octaves:[2,3,4].includes(p.octaves)?p.octaves:3,
  playback:['notes','glide','hybrid'].includes(p.playback)?p.playback:'notes',
  scale:typeof p.scale==='string'&&Object.hasOwn(drawScales,p.scale)?p.scale:'minorPentatonic',
  density:[8,16,32].includes(p.density)?p.density:16,
  material:['glass','metal','neon','crystal','liquid'].includes(p.material)?p.material:'glass',
  width:Math.max(3,Math.min(14,Number(p.width)||7)),
  repair:p.repair&&['off','light','standard','strong'].includes(p.repair)?p.repair:'standard',
  smartMelody:p.smartMelody!==false,smartRhythm:p.smartRhythm!==false,live:p.live!==false};
}
