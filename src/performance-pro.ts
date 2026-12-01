export function frameSummary(samples:readonly number[]){const a=samples.filter(x=>Number.isFinite(x)&&x>0).sort((a,b)=>a-b);if(!a.length)return null;const mean=a.reduce((s,x)=>s+x,0)/a.length;return {count:a.length,mean,p95:a[Math.ceil(a.length*.95)-1],max:a[a.length-1],fps:1000/mean};}
export class FrameMonitor{
 private raf:number[]=[];private paint:number[]=[];private cpu:number[]=[];private lastRaf=0;private lastPaint=0;
 private add(a:number[],x:number){if(x>0&&Number.isFinite(x)){a.push(x);if(a.length>180)a.shift();}}
 frame(now:number,paint=false){if(paint){if(this.lastPaint)this.add(this.paint,now-this.lastPaint);this.lastPaint=now;}else{if(this.lastRaf)this.add(this.raf,now-this.lastRaf);this.lastRaf=now;}}
 work(ms:number){this.add(this.cpu,ms);}
 reset(){this.raf=[];this.paint=[];this.cpu=[];this.lastRaf=this.lastPaint=0;}
 snapshot(){return {raf:frameSummary(this.raf),paint:frameSummary(this.paint),cpu:frameSummary(this.cpu)};}
}
type TimerExt={TIME_ELAPSED_EXT:number;GPU_DISJOINT_EXT:number};
/** Non-blocking WebGL2 timer; never substitute CPU duration for GPU duration. */
export class GpuTimer{
 private ext:TimerExt|null;private pending:WebGLQuery|null=null;private active=false;private value:number|null=null;private measuredAt=0;private next=0;private lost=false;
 private gl:WebGL2RenderingContext;
 constructor(gl:WebGL2RenderingContext){this.gl=gl;this.ext=gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt|null;}
 private discard(){const q=this.pending;this.pending=null;this.active=false;if(q&&!this.gl.isContextLost()){try{this.gl.deleteQuery(q);}catch{/* context may have been lost */}}}
 begin(now:number){
  const g=this.gl;if(g.isContextLost()){this.lost=true;this.pending=null;this.active=false;this.value=null;return;}
  if(this.lost){this.lost=false;this.ext=g.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt|null;this.next=0;}
  const e=this.ext;if(!e||this.active)return;
  let q:WebGLQuery|null=null;
  try{
   if(g.getParameter(e.GPU_DISJOINT_EXT)){this.value=null;this.discard();return;}
   if(this.pending&&g.getQueryParameter(this.pending,g.QUERY_RESULT_AVAILABLE)){const ms=Number(g.getQueryParameter(this.pending,g.QUERY_RESULT))/1e6;this.value=Number.isFinite(ms)&&ms>=0?ms:null;this.measuredAt=now;this.discard();}
   if(this.pending||now<this.next||g.getQuery(e.TIME_ELAPSED_EXT,g.CURRENT_QUERY))return;
   q=g.createQuery();if(!q)return;
   g.beginQuery(e.TIME_ELAPSED_EXT,q);this.pending=q;this.active=true;this.next=now+250;
  }catch{this.value=null;if(q&&!this.pending){try{g.deleteQuery(q);}catch{/* context loss */}}else this.discard();}
 }
 end(){if(!this.active||!this.ext)return;try{this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);}catch{this.value=null;this.discard();}finally{this.active=false;}}
 snapshot(now:number){return {supported:!!this.ext,ms:!this.gl.isContextLost()&&this.value!==null&&now-this.measuredAt<2000?this.value:null};}
 dispose(){if(this.active)this.end();this.discard();this.value=null;this.next=0;}
}

export type PerformancePoint={time:number;mode:string;rafFps:number|null;paintFps:number|null;paintP95:number|null;cpuP95:number|null;gpuMs:number|null;vjFps:number|null;resolution:number|null;heapBytes:number|null;signals:{track:number;rate:number;endFrame:number;samples:number;gaps:number;error:string|null}[]};
export class PerformanceHistory{private rows:PerformancePoint[]=[];private limit:number;constructor(limit=600){this.limit=limit;}append(p:PerformancePoint){this.rows.push(structuredClone(p));if(this.rows.length>this.limit)this.rows.shift();}snapshot(){return structuredClone(this.rows);}clear(){this.rows=[];}}
/** Slow hysteresis avoids oscillating quality after one missed frame. */
export function adaptiveResolution(current:number,ceiling:number,dt:number,fps:number,gpuMs:number|null,mobile:boolean){const budget=mobile?1000/30:1000/60,target=Math.max(.4,ceiling);if(!Number.isFinite(fps)||fps<=1)return Math.min(target,current);const load=gpuMs!==null&&Number.isFinite(gpuMs)?gpuMs/budget:0;const lower=fps<(mobile?27:45)||load>.95,raise=fps>(mobile?29:55)&&(gpuMs===null||load<.65);return Math.max(.4,Math.min(target,current+(lower?-.16:raise?.035:0)*Math.max(0,Math.min(.1,dt))));}
