import {traceScope} from './analysis-projection';
import {measureScope,scopePhase,findScopeTrigger} from './scope-pro-model';
type Frame={a:Float32Array;b:Float32Array;rate:number};
export class ScopeProPanel {
 private root=document.createElement('details');private canvas=document.createElement('canvas');private output=document.createElement('output');private raw:Frame|null=null;private held:Frame|null=null;private start=0;private span=0;private armed=true;private triggered=false;
 constructor(parent:HTMLElement){
 this.root.className='av-advanced';this.root.innerHTML='<summary>Oscilloscope Pro 2.0 · 双通道实验示波器</summary><div class="av-tools"><label>显示 <select data-sp="view"><option value="both">CH1 + CH2</option><option value="a">CH1</option><option value="b">CH2</option><option value="xy">XY / 李萨如</option></select></label><label>触发 <select data-sp="mode"><option value="auto">自动</option><option value="normal">正常</option><option value="single">单次</option></select></label><label>源 <select data-sp="source"><option value="a">CH1</option><option value="b">CH2</option></select></label><label>边沿 <select data-sp="edge"><option value="rise">上升</option><option value="fall">下降</option></select></label><label>电平（归一化） <input data-sp="level" type="number" min="-1" max="1" step=".05" value="0"></label><button type="button" data-sp-arm>重新触发</button><label>时基 <select data-sp="ms"><option>0.2</option><option>0.5</option><option selected>1</option><option>2</option><option>5</option><option>10</option><option>20</option></select> ms/div</label></div><div class="av-tools"><label>CH1 增益 <input data-sp="ga" type="number" min=".1" max="20" step=".1" value="1"></label><label>CH1 偏移 <input data-sp="oa" type="number" min="-1" max="1" step=".1" value="0"></label><label>CH2 增益 <input data-sp="gb" type="number" min=".1" max="20" step=".1" value="1"></label><label>CH2 偏移 <input data-sp="ob" type="number" min="-1" max="1" step=".1" value="0"></label></div><div class="av-tools"><label>时间游标 1 <input data-sp="t1" type="range" min="0" max="100" value="25"></label><label>时间游标 2 <input data-sp="t2" type="range" min="0" max="100" value="75"></label><label>幅值游标 1 <input data-sp="v1" type="range" min="-1" max="1" step=".01" value="-.5"></label><label>幅值游标 2 <input data-sp="v2" type="range" min="-1" max="1" step=".01" value=".5"></label></div>';
 this.canvas.setAttribute('aria-label','双通道数字示波器，支持 XY 模式');this.canvas.style.cssText='display:block;width:100%;height:220px;background:#101827;border-radius:6px;max-width:100%';this.output.style.cssText='display:block;font-size:12px;white-space:normal;overflow-wrap:anywhere';this.output.textContent='等待采样';const note=document.createElement('p');note.className='av-note';note.textContent='CH1 / CH2 对应上方 A / B 监测点。幅值为数字归一化单位，不是真实硬件电压。周期与占空比为重复阈值交叉估算；相位为共同基频估算。';this.root.append(this.canvas,this.output,note);parent.append(this.root);
 this.root.querySelector('[data-sp-arm]')!.addEventListener('click',()=>{this.armed=true;this.held=null;this.capture();});this.root.addEventListener('input',e=>{const k=(e.target as HTMLElement).dataset.sp;if(k&&['mode','source','edge','level','ms'].includes(k)){this.armed=true;this.held=null;this.capture();}else this.paint();});// Summary pointer and keyboard activation must present the existing sample on
  // the same turn. A native details toggle is queued and can arrive later.
  this.root.querySelector('summary')!.addEventListener('click',e=>{
   if(e.defaultPrevented)return;
   e.preventDefault();
   this.root.open=!this.root.open;
   this.syncOpen();
  });
  // Still honour programmatic toggles and avoid capturing twice after a click.
  this.root.addEventListener('toggle',()=>this.syncOpen());
 }
 private val(k:string){return this.root.querySelector<HTMLInputElement|HTMLSelectElement>('[data-sp='+k+']')!.value;}
 private num(k:string,min:number,max:number,fallback:number){const x=Number(this.val(k));return Number.isFinite(x)?Math.max(min,Math.min(max,x)):fallback;}
 reset(){
  this.raw=null;this.held=null;this.armed=true;this.triggered=false;this.output.textContent='等待采样';
  this.canvas.getContext('2d')?.clearRect(0,0,this.canvas.width,this.canvas.height);
 }
 // Reuse the parent analyser's immutable history snapshot. Moving through
 // frozen history must not be throttled as if it were a live audio stream.
 update(a:Float32Array,b:Float32Array,rate:number){
  if(this.raw?.a===a&&this.raw?.b===b&&this.raw?.rate===rate)return;
  this.raw={a,b,rate};if(this.root.open)this.capture();
 }
 private syncedOpen=false;
 private syncOpen(){
  if(this.syncedOpen===this.root.open)return;
  this.syncedOpen=this.root.open;
  if(this.root.open)this.capture();
  else {this.held=null;this.armed=true;this.output.textContent='等待采样';}
 }
 private capture(){if(!this.root.open||!this.raw)return;const f=this.raw,mode=this.val('mode');if(mode==='single'&&!this.armed)return;const span=Math.min(f.a.length,f.b.length,Math.max(2,Math.round(f.rate*this.num('ms',.2,20,1)/100))),t=findScopeTrigger(this.val('source')==='b'?f.b:f.a,span,this.num('level',-1,1,0),this.val('edge')==='fall'?'fall':'rise');if(!t.triggered&&mode!=='auto'){if(!this.held){this.output.textContent='等待触发 · 无符合条件的边沿';this.canvas.getContext('2d')?.clearRect(0,0,this.canvas.width,this.canvas.height);}return;}this.held=f;this.span=span;this.start=t.start;this.triggered=t.triggered;if(mode==='single')this.armed=false;this.paint();}
 private paint(){const f=this.held;if(!f||!this.root.open)return;const a=f.a,b=f.b,ma=measureScope(a,f.rate),mb=measureScope(b,f.rate),phase=scopePhase(a,b,f.rate,ma,mb),fmt=(v:number|null,d=2)=>v===null?'—':v.toFixed(d),metric=(m:typeof ma)=>fmt(m.frequency,1)+' Hz · '+fmt(m.period===null?null:m.period*1000,3)+' ms · Vpp(norm) '+fmt(m.pp,3)+' · RMS '+fmt(m.rms,3)+' · Duty '+fmt(m.duty===null?null:m.duty*100,1)+'%';
 const mode=this.val('view'),t1=this.num('t1',0,100,25)/100,t2=this.num('t2',0,100,75)/100,v1=this.num('v1',-1,1,-.5),v2=this.num('v2',-1,1,.5),ga=this.num('ga',.1,20,1),gb=this.num('gb',.1,20,1),oa=this.num('oa',-1,1,0),ob=this.num('ob',-1,1,0);this.output.textContent='CH1 '+metric(ma)+' | CH2 '+metric(mb)+' | B 相对 A '+fmt(phase,1)+'° | '+(mode==='xy'?'XY 模式':'Δt '+fmt(Math.abs(t2-t1)*this.span/f.rate*1000,3)+' ms · Δ幅值（显示轴） '+fmt(Math.abs(v2-v1),3)+' · 实际时窗 '+fmt(this.span/f.rate*1000,3)+' ms')+' | '+(this.val('mode')==='single'&&!this.armed?'单次捕获完成':this.triggered?'已触发':'自动扫描');
 const rect=this.canvas.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1),w=Math.max(1,rect.width),h=Math.max(1,rect.height),pw=Math.round(w*dpr),ph=Math.round(h*dpr);if(this.canvas.width!==pw||this.canvas.height!==ph){this.canvas.width=pw;this.canvas.height=ph;}const g=this.canvas.getContext('2d');if(!g)return;g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);g.strokeStyle='#2d4059';g.lineWidth=1;g.beginPath();for(let i=0;i<=10;i++){g.moveTo(w*i/10,0);g.lineTo(w*i/10,h);}for(let i=0;i<=8;i++){g.moveTo(0,h*i/8);g.lineTo(w,h*i/8);}g.stroke();const clamp=(v:number)=>Math.max(-1,Math.min(1,v));const y=(v:number)=>h/2-clamp(v)*h*.47;
 const line=(samples:Float32Array,gain:number,offset:number,color:string)=>{g.strokeStyle=color;g.beginPath();let first=true;
  traceScope(samples,this.start,this.span,w,(t,sample)=>{
   const yy=y(sample*gain+offset);if(first)g.moveTo(t*w,yy);else g.lineTo(t*w,yy);first=false;
  });g.stroke();};
 if(mode==='xy'){g.strokeStyle='#77dfc4';g.beginPath();const n=Math.min(this.span,2048);for(let j=0;j<n;j++){const i=this.start+Math.floor(j*this.span/n),x=w/2+clamp(a[i]*ga+oa)*w*.47,yy=y(b[i]*gb+ob);if(!j)g.moveTo(x,yy);else g.lineTo(x,yy);}g.stroke();return;}
 if(mode!=='b')line(a,ga,oa,'#67b7ff');if(mode!=='a')line(b,gb,ob,'#ffbc75');g.strokeStyle='#c084fc';g.setLineDash([4,3]);g.beginPath();for(const t of [t1,t2]){g.moveTo(w*t,0);g.lineTo(w*t,h);}for(const v of [v1,v2]){g.moveTo(0,y(v));g.lineTo(w,y(v));}g.stroke();g.setLineDash([]);
 }
}
