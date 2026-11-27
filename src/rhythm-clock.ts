export const meterBeats=(meter:string)=>(()=>{const [n,d]=meter.split('/').map(Number);return Number.isFinite(n)&&n>0&&[4,8,16].includes(d)?n*4/d:4;})();
export const evenly=(n:number)=>Array.from({length:n},(_,i)=>i/n);
export const swingPhase=(p:number,steps:number,swing:number)=>{const k=Math.round(p*steps);return Math.abs(k/steps-p)<.00001&&k%2===1?Math.min(.99999,p+swing/steps):p;};
export const occurrences=(phase:number,from:number,to:number)=>{const out:number[]=[];for(let n=Math.max(0,Math.ceil(from-phase-1e-9));n+phase<to-1e-9;n++)out.push(n+phase);return out;};

/** Balanced cyclic rhythm, with exactly k onsets in n subdivisions. */
export function euclidean(n:number,k:number,rotation=0):boolean[]{
 n=Math.max(1,Math.min(64,Math.trunc(n)));k=Math.max(0,Math.min(n,Math.trunc(k)));
 const r=((Math.trunc(rotation)%n)+n)%n;
 return Array.from({length:n},(_,i)=>{const j=(i-r+n)%n;return Math.floor((j+1)*k/n)!==Math.floor(j*k/n);});
}
export const METERS=['2/4','3/4','4/4','5/4','7/4','6/8','7/8','9/8','12/8'];
export const rhythmGroups=(meter:string):number[]=>({'5/4':[3,2],'7/4':[4,3],'7/8':[2,2,3],'6/8':[3,3],'9/8':[3,3,3],'12/8':[3,3,3,3]} as Record<string,number[]>)[meter]??Array.from({length:Number(meter.split('/')[0])},()=>1);

/** Track cycle in master bars: 12 steps against 16 gives a 3/4-bar loop. */
export function trackOccurrences(phase:number,from:number,to:number,trackSteps:number,masterSteps:number){const cycle=Math.max(1,Math.min(64,trackSteps))/Math.max(1,masterSteps);return occurrences(phase,from/cycle,to/cycle).map(x=>x*cycle);}
export function trackPhase(masterPosition:number,trackSteps:number,masterSteps:number){const cycle=Math.max(1,Math.min(64,trackSteps))/Math.max(1,masterSteps);return ((masterPosition/cycle)%1+1)%1;}
