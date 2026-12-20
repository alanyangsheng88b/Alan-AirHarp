export const SIGNAL_CHANNELS=['CV','Gate','Trigger','ADSR','Audio'] as const;
export type SignalFrame={channels:Float32Array[];rate:number;startFrame:number;endFrame:number;gaps:number};
export class SignalRing{
 private data:Float32Array[];private end=0;private size=0;private gaps=0;
 readonly rate:number;readonly capacity:number;
 constructor(rate:number,capacity=65536){this.rate=rate;this.capacity=capacity;this.data=Array.from({length:5},()=>new Float32Array(capacity));}
 append(start:number,channels:Float32Array[]){const n=channels[0]?.length??0;if(!Number.isSafeInteger(start)||start<0||!n||channels.length!==5||channels.some(c=>c.length!==n))return;
 if(this.size&&start!==this.end){this.gaps++;this.size=0;}
 const skip=Math.max(0,n-this.capacity);for(let j=skip;j<n;j++){const k=(start+j)%this.capacity;for(let c=0;c<5;c++)this.data[c][k]=channels[c][j];}
 this.end=start+n;this.size=Math.min(this.capacity,this.size+n);
 }
 status(){return {rate:this.rate,endFrame:this.end,samples:this.size,gaps:this.gaps};}
 snapshot(length=this.capacity):SignalFrame|null{const n=Math.min(this.size,Math.max(1,Math.floor(length)));if(!n)return null;const start=this.end-n;return {rate:this.rate,startFrame:start,endFrame:this.end,gaps:this.gaps,channels:this.data.map(c=>Float32Array.from({length:n},(_,i)=>c[(start+i)%this.capacity]))};}
}
export function signalEdges(samples:Float32Array,level=.5,edge:'rise'|'fall'='rise'){const out:number[]=[];for(let i=1;i<samples.length;i++){const a=samples[i-1],b=samples[i];if(edge==='rise'?a<level&&b>=level:a>level&&b<=level)out.push(i-1+(level-a)/(b-a));}return out;}
export function signalWindow(frame:SignalFrame,count:number,source:number,level:number,edge:'rise'|'fall',mode:'auto'|'normal'|'single',preRatio=.2){const n=frame.channels[0].length;count=Math.min(n,Math.max(2,Math.round(count)));const pre=Math.min(count-1,Math.floor(count*Math.max(0,Math.min(.95,Number.isFinite(preRatio)?preRatio:.2))));const candidates=signalEdges(frame.channels[source],level,edge).filter(x=>x>=pre&&x-pre+count<=n);const hit=candidates.at(-1);if(hit===undefined&&mode!=='auto')return null;const start=hit===undefined?n-count:Math.floor(hit)-pre;return {start,count,trigger:hit===undefined?null:hit-start,absolute:hit===undefined?null:frame.startFrame+Math.floor(hit)};}
export function signalDelay(frame:SignalFrame,start:number,count:number,a:number,b:number,levelA=.5,levelB=.5){const x=signalEdges(frame.channels[a].subarray(start,start+count),levelA)[0],y=signalEdges(frame.channels[b].subarray(start,start+count),levelB)[0];return x===undefined||y===undefined?null:(y-x)/frame.rate;}
