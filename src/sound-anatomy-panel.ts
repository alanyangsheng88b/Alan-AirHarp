import {beatMs,kickSample,midiHz} from './sound-anatomy-model';
import type {AudioEngine} from './audio-engine';
import * as Tone from 'tone';
type EventView={track:number;phase:number;bar?:number;muted:boolean;velocity:number};
type Snapshot={bpm:number;meter:string;phase:number;bar:number;playing:boolean;sounds:readonly string[];events:readonly EventView[];solo:readonly boolean[];muted:readonly boolean[]};
const names:Record<string,string>={kick:'底鼓',clap:'拍手',snare:'军鼓',hat:'闭镲',open:'开镲',synth:'合成器',bass:'贝斯',pluck:'拨弦',tom:'通鼓',rim:'边击',bell:'牛铃'};
const hues:Record<string,string>={kick:'#c67555',clap:'#54b5bc',snare:'#54b5bc',hat:'#d7b773',open:'#d7b773',synth:'#a68bd4',bass:'#aa88cf',pluck:'#a68bd4'};
export class SoundAnatomyPanel{
 readonly root=document.createElement('details');
 private scene:HTMLCanvasElement;private scope:HTMLCanvasElement;private status:HTMLOutputElement;private track:HTMLSelectElement;private pitch:HTMLSelectElement;private tail:HTMLInputElement;private drive:HTMLInputElement;private live:HTMLInputElement;private last=0;private subscribed=false;private pulses=new Map<number,number>();private wave=new Float32Array(2048);private scratch=new Float32Array(2048);
 private auditionContext?:AudioContext;private auditionVoice?:AudioBufferSourceNode;
 private audio:AudioEngine;private snapshot:()=>Snapshot;
 constructor(audio:AudioEngine,snapshot:()=>Snapshot,preset:()=>void){
  this.audio=audio;this.snapshot=snapshot;
  this.root.className='rl-anatomy';this.root.style.cssText='position:relative;min-width:0;box-sizing:border-box;padding:12px;margin:8px 0;background:#121923;color:#f4efe4;border:1px solid #39414a;border-radius:10px';
  this.root.innerHTML='<summary style="cursor:pointer;font-weight:700">声音解剖 · SOUND ANATOMY</summary><div style="display:grid;gap:10px;margin-top:12px"><div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px"><strong style="font-size:20px">节奏分层 / SOUND LAYERS</strong><output data-status></output></div><button type="button" data-preset>载入原创 Hardcore 180 教学节奏（替换节奏工程，可撤销）</button><canvas data-scene aria-label="轨道分层与节拍格" style="width:100%;height:300px;display:block"></canvas><strong>底鼓解剖 / KICK ANATOMY</strong><div style="display:flex;flex-wrap:wrap;gap:10px"><label>模型鼓尾 <select data-pitch><option value="29">F1</option><option value="27">E♭1</option><option value="36">C2</option></select></label><label>尾长 ms <input data-tail type="range" min="60" max="500" value="300"></label><label>失真 <input data-drive type="range" min="1" max="8" value="3"></label></div><button type="button" data-audition>试听当前底鼓模型</button><label><input type="checkbox" data-live> 实测轨道后级波形 <select data-track aria-label="实测轨道"></select></label><canvas data-scope aria-label="底鼓模型或实测波形" style="width:100%;height:150px;display:block"></canvas><small data-description></small><small>分层闪动来自 Transport 调度事件，不等同于实际输出电平。16 格为编排概览，不显示全部微时序、复节奏与概率变化。模型参数同时控制独立试听音源，不改动工程音源。</small></div>';
  this.scene=this.root.querySelector('[data-scene]')!;this.scope=this.root.querySelector('[data-scope]')!;this.status=this.root.querySelector('[data-status]')!;this.track=this.root.querySelector('[data-track]')!;this.pitch=this.root.querySelector('[data-pitch]')!;this.tail=this.root.querySelector('[data-tail]')!;this.drive=this.root.querySelector('[data-drive]')!;this.live=this.root.querySelector('[data-live]')!;
  this.root.querySelector<HTMLButtonElement>('[data-preset]')!.onclick=preset;
  this.root.querySelector<HTMLButtonElement>('[data-audition]')!.onclick=()=>{void this.audition().catch(e=>{this.status.textContent=String(e);});};
  this.root.addEventListener('toggle',()=>{if(this.root.open)this.subscribe();else this.suspend();});
 }
 private async audition(){
  const ctx=this.auditionContext??=new AudioContext();await ctx.resume();
  const hz=midiHz(Number(this.pitch.value)),duration=Number(this.tail.value)/1000,drive=Number(this.drive.value);
  const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*duration),ctx.sampleRate),samples=buffer.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=kickSample(i/ctx.sampleRate,hz,duration,drive)*.45;
  try{this.auditionVoice?.stop();}catch{}
  const source=ctx.createBufferSource();source.buffer=buffer;source.connect(ctx.destination);source.onended=()=>{source.disconnect();if(this.auditionVoice===source)this.auditionVoice=undefined;};this.auditionVoice=source;source.start();
 }
 private subscribe(){if(!this.subscribed){this.audio.visualEvents.subscribe('sound-anatomy');this.subscribed=true;}}
 suspend(){try{this.auditionVoice?.stop();}catch{}if(this.subscribed){this.audio.visualEvents.unsubscribe('sound-anatomy');this.subscribed=false;}this.pulses.clear();}
 private setup(c:HTMLCanvasElement){const w=c.clientWidth,h=c.clientHeight;if(!w||!h)return null;const d=Math.min(2,devicePixelRatio||1);if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d);}const g=c.getContext('2d');if(!g)return null;g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);g.fillStyle='#0e141d';g.fillRect(0,0,w,h);return {g,w,h};}
 draw(){
  if(!this.root.open||!this.root.isConnected)return;
  this.subscribe();const now=Tone.immediate();
  for(const e of this.audio.visualEvents.drain(now,0,.35,'sound-anatomy'))if(e.scope==='transport'&&e.track!==undefined)this.pulses.set(e.track,e.at);
  if(performance.now()-this.last<32)return;this.last=performance.now();
  const s=this.snapshot();if(!s.playing)this.pulses.clear();
  this.status.textContent=s.bpm.toFixed(0)+' BPM · '+s.meter+' · 小节 '+(s.bar+1);
  const signature=s.sounds.join(',');
  if(this.track.dataset.signature!==signature){const old=this.track.value;this.track.replaceChildren(...s.sounds.map((k,i)=>new Option('T'+(i+1)+' '+(names[k]??k),String(i))));this.track.value=old||'0';if(this.track.selectedIndex<0)this.track.selectedIndex=0;this.track.dataset.signature=signature;}
  const active=s.sounds.map((sound,i)=>({sound,i})).filter(({i})=>s.events.some(e=>e.track===i)||i===Number(this.track.value));
  const rows=active.slice(0,10),a=this.setup(this.scene);
  if(a){const {g,w,h}=a,top=12,visualH=h*.55,gridY=visualH+22,rowH=(h-gridY-8)/Math.max(1,rows.length),labelW=Math.min(93,w*.28),cell=(w-labelW-10)/16;
   g.font='11px system-ui';g.textBaseline='middle';
   for(const [idx,{sound,i}] of rows.entries()){const col=hues[sound]??'#88a3ba',pulse=Math.exp(-Math.max(0,now-(this.pulses.get(i)??-1e6))/.12),y=top+(idx+.5)*(visualH-top)/Math.max(1,rows.length),x=w*.63,rx=Math.min(w*.28,120),ry=Math.min(15,visualH/Math.max(1,rows.length)*.28);g.fillStyle=col;g.fillText('T'+(i+1)+' '+(names[sound]??sound),8,y);g.save();g.translate(x,y);g.scale(1+pulse*.07,1+pulse*.35);g.fillStyle=col;g.globalAlpha=.16+pulse*.42;g.beginPath();g.ellipse(0,0,rx,ry,0,0,Math.PI*2);g.fill();g.globalAlpha=.75;g.strokeStyle=col;for(let j=1;j<=6;j++){g.beginPath();g.ellipse(0,0,rx*j/6,ry*j/6,0,0,Math.PI*2);g.stroke();}g.restore();
    const yy=gridY+idx*rowH;g.fillStyle=col;g.fillText('T'+(i+1)+' '+(names[sound]??sound),8,yy+rowH/2);const muted=s.muted[i]||(s.solo.some(Boolean)&&!s.solo[i]);for(let k=0;k<16;k++){const hit=s.events.some(e=>e.track===i&&!e.muted&&(e.bar===undefined||e.bar===s.bar)&&Math.min(15,Math.floor(e.phase*16+1e-8))===k);g.fillStyle=hit?col:'#26303c';g.globalAlpha=hit&&muted?.25:1;g.fillRect(labelW+k*cell,yy+2,Math.max(1,cell-2),Math.max(2,rowH-4));g.globalAlpha=1;}
   }
   if(s.playing){g.strokeStyle='#fff4dd';g.beginPath();g.moveTo(labelW+s.phase*16*cell,gridY-6);g.lineTo(labelW+s.phase*16*cell,h-5);g.stroke();}
  }
  const b=this.setup(this.scope),description=this.root.querySelector<HTMLElement>('[data-description]')!;
  if(!b)return;const {g,w,h}=b,live=this.live.checked,hz=midiHz(Number(this.pitch.value)),decay=Number(this.tail.value)/1000,drive=Number(this.drive.value),span=beatMs(s.bpm)/1000,track=Number(this.track.value||0);let sampleRate=0,available=false;
  if(live){const data=this.audio.readAnalysis('track'+track+'post','track'+track+'post',this.wave,this.scratch,'mono','mono','sound-anatomy');if(data){sampleRate=data.rate;available=true;}}
  g.strokeStyle='#42505e';g.beginPath();g.moveTo(0,h/2);g.lineTo(w,h/2);g.stroke();g.font='11px system-ui';g.fillStyle='#aeb9c4';
  if(!live){for(const [time,label] of [[0,'鼓头'],[.035,'过渡'],[.08,'鼓尾']] as const){if(time<span){const x=time/span*w;g.fillText(label,Math.min(w-36,x+4),15);g.strokeStyle='#3b414a';g.beginPath();g.moveTo(x,22);g.lineTo(x,h-14);g.stroke();}}}
  if(!live||available){g.strokeStyle='#dfb487';g.beginPath();for(let i=0;i<Math.max(2,w);i++){const f=i/Math.max(1,w-1),v=live?this.wave[Math.min(this.wave.length-1,Math.round(f*(this.wave.length-1)))]:kickSample(f*span,hz,decay,drive);const y=h/2-v*h*.39;if(i)g.lineTo(i,y);else g.moveTo(i,y);}g.stroke();}
  description.textContent=live?(available?'实际轨道后级信号 · '+(1000*this.wave.length/sampleRate).toFixed(1)+' ms 窗口（含轨道效果，不是触发对齐）':'暂无实测数据，请先启动音频并播放轨道。'):('教学模型 · '+hz.toFixed(1)+' Hz · 尾长 '+Math.round(decay*1000)+' ms · 一拍 '+Math.round(span*1000)+' ms；不是实际鼓机波形');
 }
}
