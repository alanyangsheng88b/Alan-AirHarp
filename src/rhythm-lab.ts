import * as Tone from 'tone';
import type {AudioEngine} from './audio-engine';
import type {Vec2} from './harp/geometry';
import './rhythm.css';

type Sound='kick'|'snare'|'hat'|'pluck';
type Event={id:number;phase:number;velocity:number;muted:boolean;midi:number;length:number;track:number;color:string;link?:number};
type Project={bpm:number;meter:string;density:number;ratio:string;scale:string;swing:number;snap:boolean;linked:boolean;metro:boolean;loop:boolean;sounds:Sound[];nodes:Event[];notes:Event[]};
type Grip={kind:'node'|'note';id:number;before:Event;start:Vec2};
const tau=2*Math.PI,clamp=(x:number,a:number,b:number)=>Math.min(b,Math.max(a,x)),wrap=(x:number)=>(x%1+1)%1;
const colors=['#ffb657','#ff6952','#8be9d9'];
const scales:Record<string,number[]>={chromatic:[0,1,2,3,4,5,6,7,8,9,10,11],major:[0,2,4,5,7,9,11],minor:[0,2,3,5,7,8,10],pentatonic:[0,2,4,7,9]};
const name=(m:number)=>['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][m%12]+(Math.floor(m/12)-1);
import {meterBeats,evenly,swingPhase,occurrences} from './rhythm-clock.ts';
const download=(data:Blob,filename:string)=>{const u=URL.createObjectURL(data),a=document.createElement('a');a.href=u;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);};
const esc=(s:string)=>s.replace(/[&<>"']/g,'');
export class RhythmLab{
 private p:Project={bpm:100,meter:'4/4',density:2,ratio:'single',scale:'major',swing:0,snap:true,linked:true,metro:false,loop:true,sounds:['hat','snare','pluck'],nodes:[],notes:[]};
 private next=1;private playing=false;private active=false;private timer:number|null=null;private anchor=0;private offset=0;private scheduled=0;
 private selected:{kind:'node'|'note';id:number}|null=null;private grips=new Map<string,Grip>();private cursors=new Map<string,Vec2>();private pending=new Map<string,{at:number;point:Vec2}>();private blocked=new Set<string>();private recorder:MediaRecorder|null=null;private chunks:Blob[]=[];
 private root:HTMLDivElement;private canvas:HTMLCanvasElement;private ctx:CanvasRenderingContext2D;private controls:HTMLDivElement;private W=1;private H=1;private track=0;private theme='warm';
 private audio:AudioEngine;private unlock:()=>Promise<void>;private saveSound:()=>unknown;private loadSound:(data:unknown)=>void;
 constructor(stage:HTMLElement,audio:AudioEngine,unlock:()=>Promise<void>,saveSound:()=>unknown=()=>null,loadSound:(data:unknown)=>void=()=>{}){
  this.audio=audio;this.unlock=unlock;this.saveSound=saveSound;this.loadSound=loadSound;
  this.root=document.createElement('div');this.root.className='rhythm-lab rl-warm';this.root.hidden=true;
  this.root.innerHTML='<canvas aria-label="圆形节拍盘和钢琴卷帘"></canvas><div class="rhythm-controls"></div>';
  stage.append(this.root);this.canvas=this.root.querySelector('canvas')!;this.ctx=this.canvas.getContext('2d')!;this.controls=this.root.querySelector('div')!;
  this.reset();this.renderControls();this.bind();
  this.canvas.addEventListener('pointerdown',e=>{e.stopPropagation();this.canvas.setPointerCapture(e.pointerId);this.grab('p'+e.pointerId,this.pointer(e));});
  this.canvas.addEventListener('pointermove',e=>{e.stopPropagation();this.move('p'+e.pointerId,this.pointer(e));});
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])this.canvas.addEventListener(ev,e=>{e.stopPropagation();this.release('p'+(e as PointerEvent).pointerId,ev!=='pointerup');});
 }
 private el<T extends HTMLElement=HTMLElement>(id:string){return this.controls.querySelector<T>('#rl-'+id)!;}
 private get bar(){return 60/this.p.bpm*meterBeats(this.p.meter);}
 private get steps(){return (this.p.meter==='6/8'?6:meterBeats(this.p.meter))*this.p.density;}
 private event(phase:number,track:number,midi=64):Event{return {id:this.next++,phase,track,midi,velocity:.7,length:.75/this.steps,muted:false,color:colors[track%3]};}
 private reset(){
  this.grips.clear();this.selected=null;this.p.nodes=[];this.p.notes=[];
  const counts=this.p.ratio==='single'?[this.steps]:this.p.ratio.split(':').map(Number);
  for(let t=0;t<counts.length;t++)for(const ph of evenly(counts[t]))this.p.nodes.push(this.event(ph,t));
  const melody=[64,67,65,71,69,65,67,64];
  const first=this.p.nodes.filter(n=>n.track===0);
  first.forEach((n,i)=>{const e=this.event(n.phase,0,melody[i%melody.length]);e.link=n.id;this.p.notes.push(e);});
 }
 private renderControls(){
  const options=(xs:string[])=>xs.map(x=>'<option>'+x+'</option>').join('');
  this.controls.innerHTML='<div class="rl-row"><button id="rl-play">▶ 播放</button><button id="rl-stop">■ 停止</button><label>BPM <input id="rl-bpm" type="number" min="30" max="240"></label><label>拍号 <select id="rl-meter">'+options(['4/4','3/4','6/8'])+'</select></label><label>每拍 <select id="rl-density">'+options(['1','2','3','4','6','8'])+'</select></label><label>复节奏 <select id="rl-ratio">'+options(['single','3:2','4:3','5:4'])+'</select></label></div>'+
  '<div class="rl-row"><label>音阶 <select id="rl-scale">'+options(Object.keys(scales))+'</select></label><label>Swing <input type="range" id="rl-swing" min="0" max="45"></label><label><input id="rl-snap" type="checkbox">吸附</label><label><input id="rl-linked" type="checkbox">节奏联动</label><label><input id="rl-metro" type="checkbox">节拍器</label><label><input id="rl-loop" type="checkbox">循环</label></div>'+
  '<div class="rl-row"><label>轨道 <select id="rl-track">'+options(['0','1','2'])+'</select></label><label>鼓音色 <select id="rl-sound">'+options(['kick','snare','hat','pluck'])+'</select></label><label>预设 <select id="rl-preset">'+options(['基础','电子','Trap','复节奏','环境','琶音'])+'</select></label><button id="rl-addnode">＋顶点</button><button id="rl-addnote">＋音符</button><button id="rl-even">均分</button><button id="rl-mute">静音</button><button id="rl-delete">删除</button></div>'+
  '<div class="rl-row"><span id="rl-selection">未选中</span><label>力度<input id="rl-velocity" type="range" min="5" max="100"></label><label>时值<input id="rl-length" type="range" min="1" max="100"></label><input id="rl-color" type="color" aria-label="颜色"><button id="rl-json">保存 JSON</button><label class="rl-load">读取 JSON<input id="rl-load" type="file" accept=".json,application/json"></label><button id="rl-midi">MIDI</button><button id="rl-record">录音</button><button id="rl-theme">主题</button><button id="rl-full">全屏</button><output id="rl-status"></output></div>';
  this.syncControls();
 }
 private syncControls(){for(const k of ['bpm','meter','density','ratio','scale'] as const)this.el<HTMLInputElement>(k).value=String(this.p[k]);this.el<HTMLInputElement>('swing').value=String(this.p.swing*100);for(const k of ['snap','linked','metro','loop'] as const)this.el<HTMLInputElement>(k).checked=this.p[k];this.el<HTMLSelectElement>('sound').value=this.p.sounds[this.track];this.selectionUI();}
 private bind(){
  const on=(id:string,fn:()=>void,ev='click')=>this.el(id).addEventListener(ev,fn);
  on('play',()=>void this.toggle());on('stop',()=>this.stop());
  on('bpm',()=>{const pos=this.position();this.p.bpm=clamp(Number(this.el<HTMLInputElement>('bpm').value)||100,30,240);this.offset=pos;this.anchor=Tone.immediate();this.scheduled=Math.max(pos,this.scheduled);this.syncControls();},'change');
  for(const k of ['meter','ratio'] as const)on(k,()=>{const pos=this.position();this.p[k]=this.el<HTMLSelectElement>(k).value;this.offset=pos;this.anchor=Tone.immediate();this.scheduled=Math.max(pos,this.scheduled);this.reset();},'change');
  on('density',()=>{this.p.density=Number(this.el<HTMLSelectElement>('density').value);this.p.ratio='single';this.reset();this.syncControls();},'change');
  on('scale',()=>{this.p.scale=this.el<HTMLSelectElement>('scale').value;},'change');
  on('swing',()=>{this.p.swing=Number(this.el<HTMLInputElement>('swing').value)/100;},'input');
  for(const k of ['snap','linked','metro','loop'] as const)on(k,()=>{this.p[k]=this.el<HTMLInputElement>(k).checked;},'change');
  on('track',()=>{this.track=Number(this.el<HTMLSelectElement>('track').value);this.syncControls();},'change');
  on('sound',()=>{this.p.sounds[this.track]=this.el<HTMLSelectElement>('sound').value as Sound;},'change');
  on('preset',()=>{const k=this.el<HTMLSelectElement>('preset').selectedIndex;this.stop();this.p.bpm=[100,120,140,95,65,110][k];this.p.density=[2,4,8,2,1,4][k];this.p.ratio=k===3?'3:2':'single';this.p.sounds=k===4?['pluck','pluck','pluck']:k===2?['hat','snare','kick']:['hat','snare','kick'];this.reset();if(k===1){for(const ph of evenly(4))this.p.nodes.push(this.event(ph,2));for(const ph of [.25,.75])this.p.nodes.push(this.event(ph,1));}if(k===2){for(const n of this.p.nodes)n.velocity=n.phase*this.steps%4===0?.95:.35;for(const ph of [0,.375,.625])this.p.nodes.push(this.event(ph,2));for(const ph of [.25,.75])this.p.nodes.push(this.event(ph,1));}if(k===4)for(const n of this.p.notes){n.length=.8/this.steps;n.velocity=.35;}if(k===5)this.p.notes.forEach((n,i)=>{n.midi=[60,64,67,72][i%4];n.length=.65/this.steps;});this.syncControls();},'change');
  on('addnode',()=>{if(this.p.nodes.length>=96)return;const n=this.event(wrap(this.position()),this.track);this.p.nodes.push(n);if(this.p.linked){const e=this.event(n.phase,this.track);e.link=n.id;this.p.notes.push(e);}this.select('node',n.id);});
  on('addnote',()=>{if(this.p.notes.length>=128)return;const n=this.event(wrap(this.position()),this.track);this.p.notes.push(n);this.select('note',n.id);});
  on('even',()=>{const ns=this.p.nodes.filter(n=>n.track===this.track).sort((a,b)=>a.phase-b.phase);ns.forEach((n,i)=>{n.phase=i/ns.length;this.follow(n);});});
  on('delete',()=>{const s=this.selected;if(!s)return;if(s.kind==='node'){this.p.nodes=this.p.nodes.filter(n=>n.id!==s.id);if(this.p.linked)this.p.notes=this.p.notes.filter(n=>n.link!==s.id);}else this.p.notes=this.p.notes.filter(n=>n.id!==s.id);this.selected=null;this.selectionUI();});
  on('mute',()=>{const e=this.current();if(e){e.muted=!e.muted;this.selectionUI();}});
  on('velocity',()=>{const e=this.current();if(e)e.velocity=Number(this.el<HTMLInputElement>('velocity').value)/100;},'input');
  on('length',()=>{const e=this.current();if(e)e.length=Number(this.el<HTMLInputElement>('length').value)/100;},'input');
  on('color',()=>{const e=this.current();if(e)e.color=this.el<HTMLInputElement>('color').value;},'input');
  on('json',()=>download(new Blob([JSON.stringify({...this.p,soundDesign:this.saveSound()},null,2)],{type:'application/json'}),'alan-rhythm.json'));
  on('load',()=>void this.load(),'change');on('midi',()=>this.midi());on('record',()=>void this.record());
  on('theme',()=>this.setWarm(!this.root.classList.contains('rl-warm')));
  on('full',()=>{if(document.fullscreenElement)void document.exitFullscreen();else if(this.root.requestFullscreen)void this.root.requestFullscreen().catch(()=>this.message('全屏不可用'));else this.message('浏览器不支持全屏 API');});
 }
 private message(s:string){this.el('status').textContent=s;}
 private current(){return this.selected&&(this.selected.kind==='node'?this.p.nodes:this.p.notes).find(e=>e.id===this.selected!.id);}
 private selectionUI(){const e=this.current();this.el('selection').textContent=e?(this.selected!.kind==='node'?'顶点 ':'音符 '+name(e.midi))+' #'+e.id+(e.muted?' · 静音':''):'未选中';for(const k of ['velocity','length','color','mute','delete'])this.el<HTMLButtonElement>(k).disabled=!e;if(e){this.el<HTMLInputElement>('velocity').value=String(e.velocity*100);this.el<HTMLInputElement>('length').value=String(e.length*100);this.el<HTMLInputElement>('color').value=e.color;}}
 private select(kind:'node'|'note',id:number){this.selected={kind,id};this.selectionUI();}
 private follow(n:Event){if(this.p.linked)for(const e of this.p.notes)if(e.link===n.id)e.phase=n.phase;}
 private phase(p:number){return this.p.snap?wrap(Math.round(p*this.steps)/this.steps):wrap(p);}
 private pitch(m:number){const allowed=scales[this.p.scale]||scales.major;let best=60,dist=Infinity;for(let n=48;n<=84;n++)if(allowed.includes(n%12)&&Math.abs(n-m)<dist){best=n;dist=Math.abs(n-m);}return best;}
 setActive(active:boolean){this.active=active;this.root.hidden=!active;this.grips.clear();this.pending.clear();this.blocked.clear();this.cursors.clear();if(!active)this.stop();}
 setTheme(theme:string){if(this.theme!==theme){this.theme=theme;this.root.dataset.theme=theme;}}
 setWarm(warm:boolean){this.root.classList.toggle('rl-warm',warm);}
 get bpm(){return this.p.bpm;}
 get playbackPhase(){return wrap(this.position());}
 get isPlaying(){return this.playing;}
 private position(){return this.playing?this.offset+(Tone.immediate()-this.anchor)/this.bar:this.offset;}
 private async toggle(){if(this.playing){this.pause();return;}try{await this.unlock();if(!this.active||this.audio.audioState!=='running')return;this.anchor=Tone.immediate()+.04;this.scheduled=this.offset;this.playing=true;this.timer=window.setInterval(()=>this.schedule(),20);this.schedule();this.el('play').textContent='Ⅱ 暂停';}catch(e){this.message(String(e));}}
 pause(){if(this.playing)this.offset=Math.max(0,this.position());this.playing=false;if(this.timer!==null)window.clearInterval(this.timer);this.timer=null;this.el('play').textContent='▶ 播放';}
 stop(){this.pause();this.offset=0;this.scheduled=0;}
 private schedule(){
  if(!this.playing||this.audio.audioState!=='running')return;
  const pos=this.position();if(!this.p.loop&&pos>=1){this.stop();return;}
  const from=Math.max(0,this.scheduled,pos+.005/this.bar),to=Math.min(this.p.loop?Infinity:1,pos+.09/this.bar);if(to<=from)return;
  const fire=(e:Event,kind:'node'|'note')=>{if(e.muted)return;const phase=swingPhase(e.phase,this.steps,this.p.swing);for(const n of occurrences(phase,from,to)){const at=this.anchor+(n-this.offset)*this.bar;if(kind==='node')this.audio.rhythmHit(this.p.sounds[e.track]||'hat',e.velocity,at,e.track);else this.audio.pluckAt(e.midi,e.velocity,Math.max(25,e.length*this.bar*1000),at,undefined,e.track);}};
  for(const n of this.p.nodes)fire(n,'node');for(const n of this.p.notes)fire(n,'note');
  if(this.p.metro)for(const p of evenly(meterBeats(this.p.meter)))for(const n of occurrences(p,from,to))this.audio.rhythmHit('kick',p===0?.65:.28,this.anchor+(n-this.offset)*this.bar);
  this.scheduled=to;
 }
 private layout(){const w=this.W,h=this.H,top=h*.53;return {cx:w*.5,cy:top*.53,r:Math.min(w*.39,top*.41),x:42,y:top+28,pw:Math.max(1,w-55),ph:Math.max(1,h-top-42)};}
 private nodePos(e:Event){const l=this.layout(),r=l.r*(1-e.track*.23)*(.78+.22*e.velocity),a=e.phase*tau-Math.PI/2;return{x:l.cx+r*Math.cos(a),y:l.cy+r*Math.sin(a)};}
 private notePos(e:Event){const l=this.layout();return{x:l.x+e.phase*l.pw,y:l.y+(84-e.midi)/36*l.ph};}
 private pointer(e:PointerEvent):Vec2{const r=this.canvas.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};}
 private grab(id:string,p:Vec2){const x=p.x*this.W,y=p.y*this.H;let best=26,hit:Grip|null=null;for(const kind of ['node','note'] as const)for(const e of kind==='node'?this.p.nodes:this.p.notes){if([...this.grips.values()].some(g=>g.id===e.id))continue;const q=kind==='node'?this.nodePos(e):this.notePos(e);const d=kind==='note'?Math.hypot(x-clamp(x,q.x,q.x+Math.max(9,e.length*this.layout().pw)),y-q.y):Math.hypot(x-q.x,y-q.y);if(d<best){best=d;hit={kind,id:e.id,before:{...e},start:p};}}if(hit){this.grips.set(id,hit);this.select(hit.kind,hit.id);}}
 private move(id:string,p:Vec2){const g=this.grips.get(id);if(!g)return;const e=(g.kind==='node'?this.p.nodes:this.p.notes).find(e=>e.id===g.id);if(!e)return;const l=this.layout(),x=p.x*this.W,y=p.y*this.H;if(g.kind==='node'){e.phase=this.phase(wrap((Math.atan2(y-l.cy,x-l.cx)+Math.PI/2)/tau));e.velocity=clamp((Math.hypot(x-l.cx,y-l.cy)/(l.r*(1-e.track*.23))-.78)/.22,.05,1);this.follow(e);}else{e.phase=this.phase(clamp((x-l.x)/l.pw,0,1-1/this.steps));const m=clamp(Math.round(84-(y-l.y)/l.ph*36),48,84);e.midi=this.p.snap?this.pitch(m):m;}this.selectionUI();}
 private release(id:string,cancel=false){const g=this.grips.get(id);if(g&&cancel){const e=(g.kind==='node'?this.p.nodes:this.p.notes).find(e=>e.id===g.id);if(e){Object.assign(e,g.before);if(g.kind==='node')this.follow(e);}}this.grips.delete(id);}
 hands(inputs:{id:string;point:Vec2;pinched:boolean}[],now:number){const seen=new Set<string>();const canvas=this.canvas.getBoundingClientRect(),parent=this.root.parentElement!.getBoundingClientRect();for(const h of inputs){const id='h'+h.id;seen.add(id);const p={x:(parent.left+h.point.x*parent.width-canvas.left)/Math.max(1,canvas.width),y:(parent.top+h.point.y*parent.height-canvas.top)/Math.max(1,canvas.height)};this.cursors.set(id,p);if(!h.pinched){this.release(id);this.pending.delete(id);this.blocked.delete(id);continue;}if(this.grips.has(id)){this.move(id,p);continue;}if(this.blocked.has(id))continue;const a=this.pending.get(id);if(!a){this.pending.set(id,{at:now,point:p});continue;}if(now-a.at>=70){this.grab(id,p);this.blocked.add(id);this.pending.delete(id);}}for(const id of [...this.cursors.keys()])if(!seen.has(id)){this.release(id,true);this.cursors.delete(id);this.pending.delete(id);this.blocked.delete(id);}}
 draw(){
  if(!this.active)return;const c=this.canvas,rect=c.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);if(rect.width<1||rect.height<1)return;
  this.W=rect.width;this.H=rect.height;const w=this.W,h=this.H;if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}
  const g=this.ctx;g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);const l=this.layout(),ph=wrap(Math.max(0,this.position())),a=ph*tau-Math.PI/2;
  const warm=this.root.classList.contains('rl-warm'),accent=warm?'#ffad58':({paper:'#a66b37',neon:'#79dfff',cyber:'#e484ff',cosmic:'#b1a0ff',minimal:'#a9c9d3'} as Record<string,string>)[this.theme]||'#8be9d9';
  const line=(x:number,y:number,X:number,Y:number,col:string,width=1)=>{g.strokeStyle=col;g.lineWidth=width;g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke();};
  g.fillStyle='#f5d9b9';g.font='600 13px system-ui';g.fillText('RHYTHM & MELODY LAB',12,18);
  for(let t=0;t<3;t++){const nodes=this.p.nodes.filter(n=>n.track===t).sort((a,b)=>a.phase-b.phase);if(!nodes.length)continue;g.strokeStyle='#ffffff22';g.lineWidth=1;g.beginPath();g.arc(l.cx,l.cy,l.r*(1-t*.23),0,tau);g.stroke();g.strokeStyle=colors[t];g.globalAlpha=.45;g.beginPath();nodes.forEach((e,i)=>{const q=this.nodePos(e);if(i)g.lineTo(q.x,q.y);else g.moveTo(q.x,q.y);});g.closePath();g.stroke();g.globalAlpha=1;
   for(const e of nodes){const q=this.nodePos(e),hit=this.playing&&wrap(ph-swingPhase(e.phase,this.steps,this.p.swing))<.045/this.bar,sel=this.selected?.id===e.id;g.beginPath();g.arc(q.x,q.y,sel?9:hit?8:5+e.velocity*2,0,tau);g.fillStyle=e.muted?'#665d55':hit?'#fff9db':e.color;g.shadowColor=e.color;g.shadowBlur=hit?18:sel?9:0;g.fill();g.shadowBlur=0;}}
  line(l.cx,l.cy,l.cx+Math.cos(a)*l.r*1.1,l.cy+Math.sin(a)*l.r*1.1,'#fff2cf',2);g.textAlign='center';g.fillStyle=accent;g.font='700 '+Math.min(44,l.r*.44)+'px system-ui';g.fillText(this.p.ratio==='single'?String(this.p.density):this.p.ratio,l.cx,l.cy+8);g.font='12px system-ui';g.fillText(this.p.ratio==='single'?(this.steps/this.bar).toFixed(1)+' 音/秒':'每小节复节奏',l.cx,l.cy+30);g.textAlign='left';
  g.font='600 13px system-ui';g.fillStyle='#f5d9b9';g.fillText('同步旋律 · Piano Roll',12,l.y-10);
  for(let i=0;i<=36;i++){const y=l.y+i*l.ph/36;if(i%12===0){g.fillStyle='#f5d9b9';g.font='10px system-ui';g.fillText(name(84-i),7,y+4);}line(l.x,y,l.x+l.pw,y,i%12===0?'#ffffff35':'#ffffff0e');}
  for(let i=0;i<=this.steps;i++){const x=l.x+i*l.pw/this.steps;line(x,l.y,x,l.y+l.ph,i%this.p.density===0?'#ffffff33':'#ffffff15');}
  for(const e of this.p.notes){const q=this.notePos(e),hit=this.playing&&wrap(ph-swingPhase(e.phase,this.steps,this.p.swing))<e.length;g.fillStyle=e.muted?'#665d55':hit?'#fff4d3':e.color;g.fillRect(q.x,q.y-4,Math.max(9,Math.min(e.length*l.pw,l.x+l.pw-q.x)),8);if(this.selected?.id===e.id){g.strokeStyle='#fff';g.strokeRect(q.x-2,q.y-6,Math.max(9,Math.min(e.length*l.pw,l.x+l.pw-q.x))+4,12);}}
  line(l.x+ph*l.pw,l.y,l.x+ph*l.pw,l.y+l.ph,'#fff2cf',2);
  for(const [id,p] of this.cursors){g.strokeStyle=this.grips.has(id)?'#fff':'#8be9d9';g.lineWidth=2;g.beginPath();g.arc(p.x*w,p.y*h,8,0,tau);g.stroke();}
 }
 exportProject(){return structuredClone(this.p);}
 validateProject(data:unknown):Project{const p=data as Project;const valid=(e:Event)=>!!e&&Number.isInteger(e.id)&&Number.isFinite(e.phase)&&e.phase>=0&&e.phase<1&&Number.isFinite(e.midi)&&e.midi>=48&&e.midi<=84&&Number.isFinite(e.velocity)&&e.velocity>=0&&e.velocity<=1&&Number.isFinite(e.length)&&e.length>0&&e.length<=1&&Number.isInteger(e.track)&&e.track>=0&&e.track<3&&/^#[0-9a-f]{6}$/i.test(e.color);if(!p||!Number.isFinite(p.bpm)||p.bpm<30||p.bpm>240||!['4/4','3/4','6/8'].includes(p.meter)||![1,2,3,4,6,8].includes(p.density)||!['single','3:2','4:3','5:4'].includes(p.ratio)||!Object.keys(scales).includes(p.scale)||!Array.isArray(p.nodes)||!Array.isArray(p.notes)||p.nodes.length>96||p.notes.length>128||![...p.nodes,...p.notes].every(valid)||new Set([...p.nodes,...p.notes].map(e=>e.id)).size!==p.nodes.length+p.notes.length||!Array.isArray(p.sounds)||p.sounds.length!==3||!p.sounds.every(s=>['kick','snare','hat','pluck'].includes(s))||!Number.isFinite(p.swing)||p.swing<0||p.swing>.45)throw Error('无效音乐工程');for(const k of ['snap','linked','metro','loop'] as const)if(typeof p[k]!=='boolean')throw Error('无效节拍开关');return {bpm:p.bpm,meter:p.meter,density:p.density,ratio:p.ratio,scale:p.scale,swing:p.swing,snap:p.snap,linked:p.linked,metro:p.metro,loop:p.loop,sounds:[...p.sounds],nodes:p.nodes.map(e=>({...e})),notes:p.notes.map(e=>({...e}))};}
 restoreProject(data:unknown){const p=this.validateProject(data);this.stop();this.p=p;this.next=Math.max(0,...p.nodes.map(e=>e.id),...p.notes.map(e=>e.id))+1;this.selected=null;this.grips.clear();this.pending.clear();this.blocked.clear();this.syncControls();}
 private async load(){const f=this.el<HTMLInputElement>('load').files?.[0];if(!f)return;try{const data=JSON.parse(await f.text());this.restoreProject(data);if(data.soundDesign!==undefined)this.loadSound(data.soundDesign);}catch(e){this.message(esc(String(e)));}}

 private midi(){
  const tempo=Math.round(60000000/this.p.bpm),events:{t:number;b:number[]}[]=[{t:0,b:[255,81,3,tempo>>16,(tempo>>8)&255,tempo&255]},{t:0,b:[255,88,4,Number(this.p.meter.split('/')[0]),this.p.meter==='6/8'?3:2,24,8]}],end=Math.round(meterBeats(this.p.meter)*480);
  const add=(e:Event,ch:number,m:number)=>{if(e.muted)return;const t=Math.round(swingPhase(e.phase,this.steps,this.p.swing)*end);events.push({t,b:[144+ch,m,Math.max(1,Math.round(e.velocity*127))]},{t:Math.min(end,Math.max(t+1,t+Math.round(e.length*end))),b:[128+ch,m,0]});};
  for(const n of this.p.notes)add(n,n.track,n.midi);for(const n of this.p.nodes){const s=this.p.sounds[n.track];add(n,s==='pluck'?3:9,s==='kick'?36:s==='snare'?38:s==='hat'?42:60);}
  events.sort((a,b)=>a.t-b.t||a.b[0]-b.b[0]);const bytes:number[]=[];const vlq=(n:number)=>{const v=[n&127];while((n>>=7)>0)v.unshift((n&127)|128);return v;};let last=0;for(const e of events){bytes.push(...vlq(e.t-last),...e.b);last=e.t;}bytes.push(...vlq(Math.max(0,end-last)),255,47,0);const len=bytes.length;download(new Blob([new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,(len>>>24)&255,(len>>>16)&255,(len>>>8)&255,len&255,...bytes])],{type:'audio/midi'}),'alan-rhythm.mid');
 }
 private async record(){if(this.recorder?.state==='recording'){this.recorder.stop();return;}try{await this.unlock();if(typeof MediaRecorder==='undefined')throw Error('浏览器不支持录音');const stream=this.audio.getRecordingDestinationStream();this.chunks=[];const r=new MediaRecorder(stream);this.recorder=r;r.ondataavailable=e=>{if(e.data.size)this.chunks.push(e.data);};r.onstop=()=>{download(new Blob(this.chunks,{type:r.mimeType}),'alan-rhythm.'+(r.mimeType.includes('mp4')?'m4a':r.mimeType.includes('ogg')?'ogg':'webm'));this.el('record').textContent='录音';};r.start();this.el('record').textContent='停止录音';}catch(e){this.message(String(e));}}
}
