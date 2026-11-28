export type DrawPoint={x:number;y:number};
export type DrawCurve={id:number;points:DrawPoint[];tone:number;color:string};
export type DrawEvent={step:number;midi:number;curveId:number;length:number;y:number};
export const unit=(n:number)=>Math.max(0,Math.min(1,n));
export const pentatonic=[0,3,5,7,10];
export function midiFor(y:number,root=48,octaves=3,scale:readonly number[]=pentatonic){
 const i=Math.round((1-unit(y))*octaves*scale.length);
 return root+12*Math.floor(i/scale.length)+scale[i%scale.length];
}
export function appendPoint(points:DrawPoint[],p:DrawPoint,spacing=.003){
 if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||points.length>=4096)return false;
 const q={x:unit(p.x),y:unit(p.y)},last=points[points.length-1];
 if(last&&Math.hypot(last.x-q.x,last.y-q.y)<spacing)return false;
 points.push(q);return true;
}
export function smoothPoints(points:DrawPoint[]):DrawPoint[]{
 return points.map((p,i)=>i===0||i===points.length-1?{...p}:{x:(points[i-1].x+2*p.x+points[i+1].x)/4,y:(points[i-1].y+2*p.y+points[i+1].y)/4});
}
/** Grid-center sampling; half-open edges prevent counting shared vertices twice.
 * Narrow and vertical segments fall back to one column. Same curve/note is deduplicated.
 * Consecutive occupied columns merge into a gate rather than retriggering. */
export function compileDrawing(curves:readonly DrawCurve[],steps=32,root=48,octaves=3,scale:readonly number[]=pentatonic):DrawEvent[]{
 steps=Math.max(4,Math.min(128,Math.round(steps)));
 const events:DrawEvent[]=[];
 for(const curve of curves){
  const cells=Array.from({length:steps},()=>new Map<number,number>());
  const put=(i:number,y:number)=>{const midi=midiFor(y,root,octaves,scale);cells[Math.max(0,Math.min(steps-1,i))].set(midi,unit(y));};
  for(let j=1;j<curve.points.length;j++){
   const a=curve.points[j-1],b=curve.points[j],dx=b.x-a.x;
   if(Math.abs(dx)<1e-7){put(Math.floor(a.x*steps),(a.y+b.y)/2);continue;}
   const lo=Math.min(a.x,b.x),hi=Math.max(a.x,b.x);let hit=false;
   for(let i=Math.max(0,Math.ceil(lo*steps-.5));i<steps;i++){
    const x=(i+.5)/steps;if(x>=hi)break;
    put(i,a.y+(b.y-a.y)*(x-a.x)/dx);hit=true;
   }
   if(!hit)put(Math.floor((lo+hi)*.5*steps),(a.y+b.y)/2);
  }
  const active=new Map<number,DrawEvent>();
  for(let i=0;i<steps;i++){
   for(const midi of active.keys())if(!cells[i].has(midi))active.delete(midi);
   for(const [midi,y] of cells[i]){
    const prior=active.get(midi);if(prior){prior.length++;continue;}
    const e={step:i,midi,curveId:curve.id,length:1,y};events.push(e);active.set(midi,e);
   }
  }
 }
 return events.sort((a,b)=>a.step-b.step||a.midi-b.midi||a.curveId-b.curveId);
}
export function reverseEvents(events:readonly DrawEvent[],steps:number):DrawEvent[]{
 return events.map(e=>({...e,step:steps-e.step-e.length})).sort((a,b)=>a.step-b.step||a.midi-b.midi);
}
