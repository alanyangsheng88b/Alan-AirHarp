/** Measurements in normalized digital sample units, not calibrated hardware volts. */
export type ScopeMetrics={pp:number;rms:number;frequency:number|null;period:number|null;duty:number|null;crossings:number[];midpoint:number};
export function measureScope(samples:Float32Array,rate:number):ScopeMetrics{
 let lo=Infinity,hi=-Infinity,square=0;
 const empty={pp:0,rms:0,frequency:null,period:null,duty:null,crossings:[],midpoint:0};
 if(samples.length<2||!Number.isFinite(rate)||rate<=0)return empty;
 for(const v of samples){if(!Number.isFinite(v))return empty;lo=Math.min(lo,v);hi=Math.max(hi,v);square+=v*v;}
 const pp=hi-lo,rms=Math.sqrt(square/samples.length),midpoint=(hi+lo)/2;
 const base={pp,rms,frequency:null,period:null,duty:null,crossings:[] as number[],midpoint};
 if(pp<1e-5)return base;
 const rising:number[]=[],falling:number[]=[];let state=samples[0]>=midpoint?1:-1;
 const band=pp*.08;let pending:number|null=null;
 for(let i=1;i<samples.length;i++){const a=samples[i-1],b=samples[i];
 if(state<0&&a<midpoint&&b>=midpoint)pending=i-1+(midpoint-a)/(b-a);
 if(state>0&&a>midpoint&&b<=midpoint)pending=i-1+(midpoint-a)/(b-a);
 if(state<0&&b<=midpoint-band)pending=null;
 if(state>0&&b>=midpoint+band)pending=null;
 if(state<0&&b>=midpoint+band){if(pending!==null)rising.push(pending);state=1;pending=null;}
 else if(state>0&&b<=midpoint-band){if(pending!==null)falling.push(pending);state=-1;pending=null;}}
 const intervals=rising.slice(1).map((x,i)=>x-rising[i]);if(intervals.length<2)return {...base,crossings:rising};
 const ordered=[...intervals].sort((a,b)=>a-b),median=ordered[Math.floor(ordered.length/2)];
 if(median<4||intervals.some(x=>Math.abs(x-median)>median*.10))return {...base,crossings:rising};
 const mean=intervals.reduce((a,b)=>a+b,0)/intervals.length;
 const duties:number[]=[];let j=0;for(let i=0;i+1<rising.length;i++){while(j<falling.length&&falling[j]<=rising[i])j++;if(j<falling.length&&falling[j]<rising[i+1])duties.push((falling[j]-rising[i])/(rising[i+1]-rising[i]));}
 return {...base,crossings:rising,frequency:rate/mean,period:mean/rate,duty:duties.length?duties.reduce((a,b)=>a+b,0)/duties.length:null};
}
export function scopePhase(a:Float32Array,b:Float32Array,rate:number,ma:ScopeMetrics,mb:ScopeMetrics):number|null{
 if(!ma.frequency||!mb.frequency||Math.abs(ma.frequency-mb.frequency)>ma.frequency*.02)return null;
 const n=Math.min(a.length,b.length),hz=(ma.frequency+mb.frequency)/2,cycles=Math.floor(n*hz/rate),count=Math.floor(cycles*rate/hz);if(cycles<2||count<8)return null;
 const phase=(w:Float32Array)=>{let re=0,im=0,energy=0;const avg=w.subarray(0,count).reduce((s,v)=>s+v,0)/count;for(let i=0;i<count;i++){const v=w[i]-avg,t=2*Math.PI*hz*i/rate;re+=v*Math.cos(t);im-=v*Math.sin(t);energy+=v*v;}return {angle:Math.atan2(im,re),coherence:energy?2*(re*re+im*im)/(count*energy):0};};
 const x=phase(a),y=phase(b);if(x.coherence<.5||y.coherence<.5)return null;return ((y.angle-x.angle)*180/Math.PI+540)%360-180;
}
export function findScopeTrigger(w:Float32Array,span:number,level:number,edge:'rise'|'fall'):{start:number;triggered:boolean}{
 const latest=Math.max(0,w.length-Math.max(2,Math.min(w.length,Math.round(span))));
 for(let i=latest;i>=1;i--){const a=w[i-1],b=w[i];if(edge==='rise'?a<level&&b>=level:a>level&&b<=level)return {start:i,triggered:true};}
 return {start:latest,triggered:false};
}
