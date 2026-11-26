export const meterBeats=(meter:string)=>meter==='3/4'?3:meter==='6/8'?3:4;
export const evenly=(n:number)=>Array.from({length:n},(_,i)=>i/n);
export const swingPhase=(p:number,steps:number,swing:number)=>{const k=Math.round(p*steps);return Math.abs(k/steps-p)<.00001&&k%2===1?Math.min(.99999,p+swing/steps):p;};
export const occurrences=(phase:number,from:number,to:number)=>{const out:number[]=[];for(let n=Math.max(0,Math.ceil(from-phase-1e-9));n+phase<to-1e-9;n++)out.push(n+phase);return out;};
