export const modSources=['lfo','envelope','xyX','xyY','left','right','rhythm'] as const;
export const modTargets=['cutoff','q','mix','feedback','wet','detune'] as const;
export type ModSource=typeof modSources[number];export type ModTarget=typeof modTargets[number];
export type ModRoute={source:ModSource;target:ModTarget;depth:number;bypass?:boolean};
export const modRanges:Record<ModTarget,[number,number]>={cutoff:[20,18000],q:[.1,12],mix:[0,1],feedback:[0,.78],wet:[0,1],detune:[-100,100]};
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
export function sanitizeRoutes(raw:unknown):ModRoute[]{const out:ModRoute[]=[];if(!Array.isArray(raw))return out;for(const r of raw.slice(0,64)){if(!r||!modSources.includes(r.source)||!modTargets.includes(r.target)||typeof r.depth!=='number'||!Number.isFinite(r.depth)||out.some(x=>x.source===r.source&&x.target===r.target))continue;out.push({source:r.source,target:r.target,depth:clamp(r.depth,-1,1),...(r.bypass===true?{bypass:true}:{})});if(out.length===16)break;}return out;}
export function modulation<T extends Record<ModTarget,number>>(base:T,routes:ModRoute[],sources:Partial<Record<ModSource,number>>):T{
 const next={...base},sums:Partial<Record<ModTarget,number>>={};for(const r of routes){if(r.bypass)continue;const v=sources[r.source];if(typeof v==='number'&&Number.isFinite(v))sums[r.target]=(sums[r.target]??0)+clamp(v,-1,1)*r.depth;}
 for(const k of modTargets){const d=sums[k];if(d===undefined)continue;const [lo,hi]=modRanges[k];Object.assign(next,{[k]:k==='cutoff'?clamp(base[k]*Math.pow(2,d*4),lo,hi):clamp(base[k]+d*(hi-lo),lo,hi)});}return next;
}
