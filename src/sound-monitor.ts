import {traceScope} from './analysis-projection';
import {frequencyPosition} from './audio-analysis';
import {lowHz,highHz,HISTORY_SIZE,SoundMonitorAnalysis,spectrumFloor,type MonitorFrame} from './sound-monitor-model';
import type {Patch} from './sound-design-model';
import {scheduleSoundLayer} from './offline-sound-layer';

type Context=CanvasRenderingContext2D;
const level=(db:number)=>Math.max(0,Math.min(1,(db-spectrumFloor)/-spectrumFloor));
const spectrumX=(hz:number,rate:number)=>frequencyPosition(hz,lowHz,highHz(rate),true);
const colors=['#061129','#132364','#353eae','#9241e6','#da4abc','#ff8862','#ffe49b'];
const palette=Array.from({length:128},(_,i)=>{
 const k=i*(colors.length-1)/127,j=Math.min(colors.length-2,Math.floor(k));
 const value=(n:number,c:number)=>parseInt(colors[n].slice(c,c+2),16);
 return 'rgb('+[1,3,5].map(c=>Math.round(value(j,c)*(1-(k-j))+value(j+1,c)*(k-j))).join(',')+')';
});
function grid(c:Context,w:number,h:number){
 c.strokeStyle='rgba(104,147,218,.16)';c.lineWidth=.75;c.beginPath();
 for(let x=0;x<=w;x+=w/10){c.moveTo(x,0);c.lineTo(x,h);}
 for(let y=0;y<=h;y+=h/4){c.moveTo(0,y);c.lineTo(w,y);}
 c.stroke();
}
function lineGradient(c:Context,w:number){
 const g=c.createLinearGradient(0,0,w,0);
 g.addColorStop(0,'#2fe4ff');g.addColorStop(.45,'#638fff');g.addColorStop(.79,'#b276ff');g.addColorStop(1,'#fd8bdc');return g;
}
function waveform(c:Context,w:number,h:number,frame:MonitorFrame){
 grid(c,w,h);
 const gain=.45/Math.max(.001,frame.peak);
 c.beginPath();let first=true;
 traceScope(frame.waveform,0,frame.waveform.length,w,(t,s)=>{
  if(first)c.moveTo(t*w,h*(.5-s*gain));else c.lineTo(t*w,h*(.5-s*gain));
  first=false;
 });
 c.lineWidth=1.15;c.strokeStyle=lineGradient(c,w);c.shadowColor='#3e8dff';c.shadowBlur=4;c.stroke();c.shadowBlur=0;
}
function spectrum(c:Context,w:number,h:number,frame:MonitorFrame){
 const margin=24,W=w-margin-4,H=h-18;c.save();c.translate(margin,0);
 grid(c,W,H);c.fillStyle='#aabedf';c.font='10px system-ui';c.textAlign='right';
 for(let i=0;i<4;i++)c.fillText(String(i*-24),-4,10+i*H/4);
 c.textAlign='center';
 for(const hz of (w<240?[100,1000,10000]:[100,250,500,1000,2000,5000,10000])){
  const x=spectrumX(hz,frame.rate)*W;
  if(x>=0&&x<=W)c.fillText(hz>=1000?hz/1000+'k':String(hz),x,h-4);
 }
 const n=Math.max(1,Math.min(108,Math.floor(W/4)));
 const gradient=c.createLinearGradient(0,H,0,0);
 gradient.addColorStop(0,'#1ce0f4');gradient.addColorStop(.45,'#4273fa');gradient.addColorStop(.73,'#9f68ef');gradient.addColorStop(1,'#ff9ddc');
 c.fillStyle=gradient;
 for(let i=0;i<n;i++){
  let peak=0;
  for(let j=Math.floor(i*108/n);j<Math.floor((i+1)*108/n);j++)peak=Math.max(peak,level(frame.spectrum[j]));
  c.fillRect(i*W/n,H*(1-peak),Math.max(1,W/n-1),H*peak);
 }
 c.restore();
}
function waterfall(c:Context,w:number,h:number,history:MonitorFrame[]){
 const rows=history.slice(-16);grid(c,w,h);
 for(let i=0;i<rows.length;i++){
  const row=rows[i].spectrum,t=(i+16-rows.length)/15,base=h*(.51+.46*t),shift=(1-t)*w*.15;
  c.beginPath();c.moveTo(shift,base);
  for(let j=0;j<row.length;j++)c.lineTo(shift+j/(row.length-1)*w*.85,base-level(row[j])*h*.54);
  c.strokeStyle='hsl('+(273-t*88)+' 95% '+(65+t*8)+'%)';c.lineWidth=1.15;c.stroke();
  c.lineTo(shift+w*.85,base);c.closePath();c.fillStyle='hsla('+(268-75*t)+' 95% 45% / .22)';c.fill();
 }
}
function spectrogram(c:Context,w:number,h:number,frames:MonitorFrame[]){
 const rows=frames[0].spectrum.length,span=w/HISTORY_SIZE;
 frames.forEach(({spectrum},i)=>{
  const x=(i+HISTORY_SIZE-frames.length)*span;
  for(let j=0;j<rows;j++){
   c.fillStyle=palette[Math.round(level(spectrum[j])*127)];
   c.fillRect(Math.floor(x),Math.floor((rows-1-j)*h/rows),Math.ceil(span)+1,Math.ceil(h/rows)+1);
  }
 });
 grid(c,w,h);
}
const plots=['波形','频谱 FFT','频谱轨迹','声谱图'];
const icons=[
 'M2 12h3l2-8 4 16 3-13 3 10 2-5h3',
 'M3 18V9m4 9V5m5 13V3m4 15V7m5 11v-6',
 'M2 12l4-3 5 4 6-8 5 4M2 16l4-3 5 4 6-8 5 4M2 20l4-3 5 4 6-8 5 4',
 'M3 5h7m4 0h7M3 10h3m3 0h11M3 15h11m3 0h4M3 20h4m4 0h10',
];
export const soundIcon=(d:string)=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';

/** One cold-start offline synth preview. Live data is always post-limiter
 * PCM; offline results never enter the main analysis history or meters. */
export class SoundMonitor {
 readonly root=document.createElement('section');
 private analyzer=new SoundMonitorAnalysis();
 private frames:MonitorFrame[]=[];
 private current=0;
 private source:'offline'|'live'|'held'|'empty'='empty';
 private serial=0;
 private timer:number|undefined;
 private key='';
 private pending=false;
 private enabled=false;
 private frozen=false;
 private status:HTMLElement;
 private canvases:HTMLCanvasElement[];
 private meters:HTMLElement[];
 private hold:HTMLButtonElement;
 constructor(){
  this.root.className='sc-monitor';
  this.root.innerHTML='<div class="sc-readout"><output>准备离线样音…</output><button type="button" class="sc-hold" aria-pressed="false" disabled>定格</button><button type="button" class="sc-inspect">详细分析 ↗</button></div><div class="sc-tiles">'+
   plots.map((title,i)=>'<section><header>'+soundIcon(icons[i])+'<b>'+title+'</b><span></span></header><div class="sc-plot"><canvas aria-label="'+title+'"></canvas></div></section>').join('')+'</div>';
  this.status=this.root.querySelector('output')!;
  this.canvases=Array.from(this.root.querySelectorAll('canvas'));
  this.meters=Array.from(this.root.querySelectorAll('header span'));
  this.hold=this.root.querySelector('.sc-hold')!;
  this.hold.onclick=()=>{
   this.frozen=!this.frozen;this.hold.setAttribute('aria-pressed',String(this.frozen));
   this.hold.textContent=this.frozen?'恢复':'定格';if(this.pending)this.invalidate();this.paint();
  };
  this.root.querySelector<HTMLButtonElement>('.sc-inspect')!.onclick=()=>{
   const av=document.querySelector<HTMLDetailsElement>('.av-panel');if(av){av.open=true;av.scrollIntoView({block:'start'});}
  };
  new ResizeObserver(()=>this.paint()).observe(this.root);
 }
 private invalidate(){
  window.clearTimeout(this.timer);this.pending=false;this.serial++;this.key='';
 }
 setActive(on:boolean){
  this.enabled=on;this.invalidate();
  if(!on){
   this.frames=[];this.current=0;this.source='empty';this.root.dataset.source='empty';
   this.status.textContent='准备离线样音…';this.frozen=false;
   this.hold.disabled=true;this.hold.setAttribute('aria-pressed','false');this.hold.textContent='定格';
   for(const meter of this.meters)meter.textContent='';
   for(const canvas of this.canvases){canvas.width=1;canvas.height=1;}
  }
 }
 update(patch:Patch,wave:Float32Array,capture:{time:number;rate:number}|null){
  if(!this.enabled||this.frozen)return;
  const key=JSON.stringify(patch);
  if(capture&&wave.some(v=>Math.abs(v)>1e-5)){
   if(this.pending)this.invalidate();
   const last=this.frames.at(-1);
   if(this.source!=='live'||!last||capture.rate!==last.rate||capture.time-last.time>.5||capture.time<=last.time)this.frames=[];
   this.frames.push(this.analyzer.read(wave,capture.rate,capture.time));
   if(this.frames.length>HISTORY_SIZE)this.frames.shift();
   this.current=this.frames.length-1;this.source='live';this.key=key;this.paint();
   return;
  }
  if(this.source==='live'){
   this.source='held';
   this.current=this.frames.reduce((best,f,i)=>f.peak>this.frames[best].peak?i:best,0);
   this.paint();
  }
  if(this.key===key)return;
  this.invalidate();this.key=key;const id=this.serial;this.pending=true;
  this.timer=window.setTimeout(async()=>{
   try{
    const rate=48000,ctx=new OfflineAudioContext(1,Math.round(rate*1.2),rate);
    const free=scheduleSoundLayer(ctx,ctx.destination,{...patch,enabled:true},69,.85,.01,.8);
    let buffer:AudioBuffer;
    try{buffer=await ctx.startRendering();}finally{free();}
    if(this.serial!==id)return;
    const preview=this.analyzer.preview(buffer.getChannelData(0),rate);
    this.frames=preview.frames;this.current=preview.loudest;this.source='offline';this.paint();
   }catch{
    if(this.serial===id)this.status.textContent='请点试听，查看真实输出';
   }finally{if(this.serial===id)this.pending=false;}
  },100);
 }
 private paint(){
  if(!this.enabled)return;
  const f=this.frames[this.current];if(!f)return;
  const offline=this.source==='offline';
  this.root.dataset.source=this.source;
  this.hold.disabled=false;
  this.status.textContent=(this.frozen?'定格 · ':'')+(offline?'合成层样音 · A4 离线渲染，未播放':this.source==='live'?'实时 · 母线限幅后':'末次峰值帧 · 已停声');
  const span=this.frames.at(-1)!.time-this.frames[0].time;
  const labels=[f.peak>0?f.peakDb.toFixed(1)+' dBFS':'静音',f.strongest?f.strongest.hz.toFixed(1)+' Hz':'—','40 Hz → '+(highHz(f.rate)/1000)+'k',span.toFixed(2)+' s'];
  this.canvases.forEach((canvas,i)=>{
   this.meters[i].textContent=labels[i];
   const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);
   if(w<40||h<30)return;
   const W=Math.round(w*dpr),H=Math.round(h*dpr);
   if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
   const c=canvas.getContext('2d');if(!c)return;
   c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
   if(i===0)waveform(c,w,h,f);else if(i===1)spectrum(c,w,h,f);
   else if(i===2)waterfall(c,w,h,this.frames);else spectrogram(c,w,h,this.frames);
  });
 }
}
