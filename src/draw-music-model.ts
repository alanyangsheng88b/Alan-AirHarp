export type DrawPoint={x:number;y:number};
export type DrawCurve={id:number;points:DrawPoint[];tone:number;color:string};
export type DrawEvent={step:number;midi:number;curveId:number;length:number;y:number;endY?:number;glide?:{step:number;midi:number}[]};
export const unit=(n:number)=>Math.max(0,Math.min(1,n));
export const pentatonic=[0,3,5,7,10];
export const drawScales:Record<string,readonly number[]>={minorPentatonic:pentatonic,majorPentatonic:[0,2,4,7,9],major:[0,2,4,5,7,9,11],minor:[0,2,3,5,7,8,10],chromatic:[0,1,2,3,4,5,6,7,8,9,10,11]};
export type DrawPlayback='notes'|'glide'|'hybrid';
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
/** Fill fast input gaps without inventing extra corners or exceeding the project limit. */
export function appendStrokePoint(points:DrawPoint[],p:DrawPoint,spacing=.012){
 if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||points.length>=4096)return false;
 const q={x:unit(p.x),y:unit(p.y)},last=points.at(-1);
 if(!last)return appendPoint(points,q);
 const distance=Math.hypot(q.x-last.x,q.y-last.y);
 if(distance<.002)return false;
 const count=Math.min(4096-points.length,Math.max(1,Math.ceil(distance/spacing)));
 for(let i=1;i<=count;i++)points.push({x:last.x+(q.x-last.x)*i/count,y:last.y+(q.y-last.y)*i/count});
 return true;
}
/** Scale-independent index/middle proximity; require extended fingers, not a fist. */
export function toneGestureRatio(lm:readonly {x:number;y:number}[],w:number,h:number){
 if(lm.length<21||!lm.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))return Infinity;
 const d=(a:number,b:number)=>Math.hypot((lm[a].x-lm[b].x)*w,(lm[a].y-lm[b].y)*h);
 const palm=Math.max(d(0,9),d(5,17),1);
 if(d(8,5)<palm*.48||d(12,9)<palm*.48)return Infinity;
 return d(8,12)/palm;
}
export function smoothPoints(points:DrawPoint[]):DrawPoint[]{
 return points.map((p,i)=>i===0||i===points.length-1?{...p}:{x:(points[i-1].x+2*p.x+points[i+1].x)/4,y:(points[i-1].y+2*p.y+points[i+1].y)/4});
}
/** Snap only sufficiently large, deliberately near-closed strokes. */
export function finishPoints(points:DrawPoint[],threshold=.025):DrawPoint[]{
 const result=smoothPoints(points);
 if(result.length<5)return result;
 const first=result[0],last=result[result.length-1];
 let minX=1,maxX=0,minY=1,maxY=0;
 for(const p of result){minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y);}
 if(Math.hypot(first.x-last.x,first.y-last.y)<=threshold&&Math.min(maxX-minX,maxY-minY)>=.06)result[result.length-1]={...first};
 return result;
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
  for(const run of monotonicRuns(curve.points)){
   let hit=false;
   for(let j=1;j<run.length;j++){
    const a=run[j-1],b=run[j],dx=b.x-a.x;if(Math.abs(dx)<1e-7)continue;
    const lo=Math.min(a.x,b.x),hi=Math.max(a.x,b.x);
    for(let i=Math.max(0,Math.ceil(lo*steps-.5));i<steps;i++){
     const x=(i+.5)/steps;if(x>=hi)break;
     put(i,a.y+(b.y-a.y)*(x-a.x)/dx);hit=true;
    }
   }
   if(!hit){const a=run[0],b=run[run.length-1];put(Math.floor((a.x+b.x)*.5*steps),(a.y+b.y)/2);}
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


/** Split when X changes direction, keeping vertical runs independent. */
export function monotonicRuns(points:readonly DrawPoint[]):DrawPoint[][]{
 if(points.length<2)return [];
 const runs:DrawPoint[][]=[];let run=[points[0]];let dir=0;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],d=Math.abs(b.x-a.x)<1e-7?0:Math.sign(b.x-a.x);
  if(run.length>1&&d!==dir){runs.push(run);run=[a];}run.push(b);dir=d;
 }
 if(run.length>1)runs.push(run);return runs;
}
/** A monotonic path is a single voice with pitch ramps scheduled in audio time.
 * Folded/closed shapes contain multiple independent voices and may form chords. */
export function compileGlides(curves:readonly DrawCurve[],steps=32,root=48,octaves=3):DrawEvent[]{
 const events:DrawEvent[]=[];const pitch=(y:number)=>root+12*octaves*(1-unit(y));
 for(const c of curves)for(const run of monotonicRuns(c.points)){
  const a=run[0],b=run[run.length-1],p=a.x<=b.x?run:[...run].reverse();
  const from=p[0],to=p[p.length-1],width=(to.x-from.x)*steps;
  if(width<.25){events.push({step:Math.min(steps-.25,from.x*steps),midi:pitch((from.y+to.y)/2),curveId:c.id,length:.25,y:(from.y+to.y)/2});continue;}
  const sample:DrawPoint[]=[from];
  for(let i=1;i<p.length-1;i++)if(p[i].x-sample[sample.length-1].x>=.002)sample.push(p[i]);
  sample.push(to);
  events.push({step:from.x*steps,midi:pitch(from.y),curveId:c.id,length:width,y:from.y,endY:to.y,glide:sample.map(q=>({step:(q.x-from.x)*steps,midi:pitch(q.y)}))});
 }
 return events.sort((a,b)=>a.step-b.step||a.midi-b.midi||a.curveId-b.curveId);
}
export function compilePerformance(curves:readonly DrawCurve[],steps:number,root:number,octaves:number,scale:readonly number[],mode:DrawPlayback):DrawEvent[]{
 if(mode==='notes')return compileDrawing(curves,steps,root,octaves,scale);
 if(mode==='glide')return compileGlides(curves,steps,root,octaves);
 const curved:DrawCurve[]=[],level:DrawCurve[]=[];
 for(const c of curves){const ys=c.points.map(p=>p.y);(Math.max(...ys)-Math.min(...ys)>.12?curved:level).push(c);}
 return [...compileDrawing(level,steps,root,octaves,scale),...compileGlides(curved,steps,root,octaves)].sort((a,b)=>a.step-b.step||a.midi-b.midi);
}
export function reverseEvents(events:readonly DrawEvent[],steps:number):DrawEvent[]{
 return events.map(e=>{const g=e.glide;if(!g?.length)return {...e,step:steps-e.step-e.length};
 const glide=g.map(p=>({step:e.length-p.step,midi:p.midi})).reverse();
 return {...e,step:steps-e.step-e.length,midi:glide[0].midi,y:e.endY??e.y,endY:e.y,glide};}).sort((a,b)=>a.step-b.step||a.midi-b.midi||a.curveId-b.curveId);
}

/** Standard MIDI file, format 0; glides are exported as quantized note events by caller. */
export function drawingMidi(events:readonly DrawEvent[],curves:readonly DrawCurve[],bpm:number,density:number):Uint8Array{
 const ppq=480,programs=[0,9,48,12,33,81,46,80],tick=ppq*4/density;
 const entries:{at:number;order:number;bytes:number[]}[]=[];
 const tempo=Math.round(60000000/Math.max(40,Math.min(200,bpm)));
 entries.push({at:0,order:0,bytes:[0xff,0x51,3,(tempo>>16)&255,(tempo>>8)&255,tempo&255]});
 for(let ch=0;ch<8;ch++)entries.push({at:0,order:0,bytes:[0xc0|ch,programs[ch]]});
 const notes=new Map<string,{ch:number;midi:number;start:number;end:number}[]>();
 for(const e of events){const ch=curves.find(c=>c.id===e.curveId)?.tone??0,midi=Math.round(e.midi),start=Math.max(0,Math.round(e.step*tick)),end=Math.max(start+1,Math.round((e.step+e.length*.92)*tick));const k=ch+':'+midi;const list=notes.get(k)??[];list.push({ch,midi,start,end});notes.set(k,list);}
 for(const group of notes.values()){
  group.sort((a,b)=>a.start-b.start);const merged:typeof group=[];
  for(const n of group){const p=merged[merged.length-1];if(p&&p.end>=n.start)p.end=Math.max(p.end,n.end);else merged.push({...n});}
  for(const n of merged){entries.push({at:n.start,order:2,bytes:[0x90|n.ch,n.midi,90]},{at:n.end,order:1,bytes:[0x80|n.ch,n.midi,0]});}
 }
 entries.sort((a,b)=>a.at-b.at||a.order-b.order);
 const vlq=(n:number)=>{const b=[n&127];while((n>>=7)>0)b.unshift((n&127)|128);return b;};
 const track:number[]=[];let previous=0;for(const e of entries){track.push(...vlq(e.at-previous),...e.bytes);previous=e.at;}track.push(0,0xff,0x2f,0);
 const l=track.length;return Uint8Array.from([0x4d,0x54,0x68,0x64,0,0,0,6,0,0,0,1,ppq>>8,ppq&255,0x4d,0x54,0x72,0x6b,(l>>>24)&255,(l>>>16)&255,(l>>>8)&255,l&255,...track]);
}
