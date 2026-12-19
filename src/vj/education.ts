import type {VJEvent,VJKind} from './audio-reactive';
const kinds:VJKind[]=['kick','bass','snare','hat','melody'];
const names=['底鼓 Kick','贝斯 Bass','军鼓 Snare','踩镲 Hi-Hat','旋律 Melody'];
const colors=['#ff9465','#bc8dff','#ffcc73','#72e2d4','#75baff'];
export class VJEducation{
 private canvas:HTMLCanvasElement;private ctx:CanvasRenderingContext2D;private history:VJEvent[]=[];private last=0;
 private waveCanvas:HTMLCanvasElement;private meters:HTMLElement;private caption:HTMLElement;
 constructor(root:HTMLElement){this.canvas=root.querySelector('canvas')!;this.waveCanvas=root.querySelector('.vj-waveforms')!;this.ctx=this.canvas.getContext('2d')!;this.meters=root.querySelector('.vj-track-meters')!;this.caption=root.querySelector('.vj-edu-caption')!;this.meters.innerHTML=Array.from({length:10},(_,i)=>'<div><span>轨道 '+(i+1)+'</span><meter min="0" max="1" value="0"></meter></div>').join('');}
 clear(){this.history=[];this.last=0;}
 collect(events:VJEvent[],clock:number){if(clock<this.last-.1)this.clear();this.last=clock;for(const e of events)this.history.push(e);this.history=this.history.filter(e=>e.at>=clock-20&&e.at<=clock+1).slice(-512);}
 update(events:VJEvent[],clock:number,bpm:number,position:number,internal:boolean,mic:boolean,tracks:readonly {post:{rms:number;peak:number}}[],waves:readonly Float32Array[]){this.collect(events,clock);
  const c=this.canvas,g=this.ctx,w=c.width,h=c.height,left=115,right=w-12,top=30,row=30,beat=60/Math.max(30,bpm),span=beat*4,base=clock-span;
  g.fillStyle='#07101e';g.fillRect(0,0,w,h);g.font='12px system-ui';g.textBaseline='middle';
  g.fillStyle='#b0c5dc';g.fillText(internal?'真实调度事件 · 最近四拍':'音符事件历史 · 非音源分离',12,12);
  for(let j=0;j<=8;j++){const x=left+(right-left)*j/8;g.strokeStyle=j%2?'#223149':'#47617c';g.beginPath();g.moveTo(x,top-5);g.lineTo(x,h-10);g.stroke();if(j<8){g.fillStyle='#9db3cc';g.fillText(j%2?'&':String(j/2+1),x+3,top-12);}}
  for(let i=0;i<kinds.length;i++){const y=top+i*row;g.fillStyle=colors[i];g.fillText(names[i],10,y+row/2);g.fillStyle='#122337';g.fillRect(left,y+4,right-left,row-8);}
  if(!mic)for(const e of this.history){const i=kinds.indexOf(e.kind),u=(e.at-base)/span;if(i<0||u<0||u>1)continue;const x=left+(right-left)*u,y=top+i*row+row/2;g.fillStyle=colors[i];const height=8+e.velocity*15;g.fillRect(x-2,y-height/2,5,height);if(e.kind==='melody'||e.kind==='bass'){g.font='9px system-ui';g.fillText(String(Math.round(e.midi)),x+5,y);g.font='12px system-ui';}}
  g.strokeStyle='#f7faff';g.beginPath();g.moveTo(right,top);g.lineTo(right,h-10);g.stroke();
  this.caption.textContent=mic?'麦克风：仅分析混音，不显示虚构的分轨。':internal?'第 '+(Math.floor(position)+1)+' 小节 · '+bpm.toFixed(0)+' BPM · 右侧为当前音频时钟':'内部演奏事件显示于时间轴；外部伴奏无真实分轨信息。';
  this.drawWaves(waves,mic,internal);this.meters.hidden=mic;this.meters.querySelectorAll('meter').forEach((m,i)=>{m.value=mic?0:Math.min(1,(tracks[i]?.post.rms??0)*3);});
 }
 private drawWaves(waves:readonly Float32Array[],mic:boolean,internal:boolean){const c=this.waveCanvas,g=c.getContext('2d');if(!g)return;const w=c.width,h=c.height,count=internal?Math.min(11,waves.length):Math.min(1,waves.length),rows=Math.max(1,count),rh=h/rows;g.fillStyle='#07101e';g.fillRect(0,0,w,h);g.font='11px system-ui';g.textBaseline='middle';for(let k=0;k<rows;k++){const y=(k+.5)*rh,signal=waves[k];g.fillStyle='#b1c6de';g.fillText(k===0?(mic?'麦克风':'混音总线'):'轨道 '+k,10,y);g.strokeStyle='#24364a';g.beginPath();g.moveTo(100,y);g.lineTo(w-8,y);g.stroke();if(!signal?.length)continue;g.strokeStyle=colors[k%colors.length];g.beginPath();for(let x=100;x<w-8;x++){const i=Math.min(signal.length-1,Math.floor((x-100)/(w-108)*signal.length)),v=Math.max(-1,Math.min(1,signal[i]*2));if(x===100)g.moveTo(x,y-v*rh*.42);else g.lineTo(x,y-v*rh*.42);}g.stroke();}}
}
