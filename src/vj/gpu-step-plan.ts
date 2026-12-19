// Audio-clock substeps: each event is applied exactly once, in timestamp order.
// A late event is clamped to the beginning of this frame.
export type PhysicalHit={channel:number;strength:number;age:number;midi?:number};
export type ComputeStep={dt:number;hit?:PhysicalHit};
export function physicalSteps(dt:number,hits:readonly PhysicalHit[],frozen=false,hz=120):ComputeStep[]{
 if(frozen||!Number.isFinite(dt))return [];
 const rate=Number.isFinite(hz)?Math.max(30,Math.min(120,hz)):120;
 const span=Math.max(0,Math.min(.1,dt)),out:ComputeStep[]=[];
 const events=hits.filter(e=>Number.isInteger(e.channel)&&e.channel>=0&&e.channel<5&&Number.isFinite(e.age)&&Number.isFinite(e.strength)&&e.strength>0)
  .map(e=>({...e,age:Math.max(0,Math.min(span,e.age)),strength:Math.min(2,e.strength)})).sort((a,b)=>b.age-a.age);
 let t=0;
 const advance=(end:number)=>{const count=Math.ceil((end-t)*rate);if(count>0){const step=(end-t)/count;for(let j=0;j<count;j++)out.push({dt:step});}t=end;};
 for(const hit of events){advance(span-hit.age);out.push({dt:0,hit});}
 advance(span);return out;
}
