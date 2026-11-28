import {appendPoint,compilePerformance,drawScales,midiFor,reverseEvents,smoothPoints,unit,type DrawPoint,type DrawCurve,type DrawEvent,type DrawPlayback} from './draw-music-model';
import {sanitize,presets,type Patch} from './sound-design-model';
import type {AudioEngine} from './audio-engine';
import {DrawingVisual,type DrawMaterial} from './draw-music-visual';
import './draw-music.css';

const palette=['#f79adc','#55d7ff','#ffca75','#a1e99b','#fa688d','#c5a4ff','#70e8d0','#e9eefc'];
const names=['钢琴','铃铛','弦乐','马林巴','贝斯','锯齿波','拨弦','我的音色'];
const waves=['∿','≋','≈','⌁','∿','⋀','⌇','✦'];
const patches:Partial<Patch>[]=[
 {wave:'triangle',attack:.003,decay:.45,sustain:.12,release:.28,cutoff:3300,env:.8},
 presets.Bell,{...presets.Pad,attack:.09,release:.35},{wave:'sine',attack:.002,decay:.17,sustain:.02,release:.12,cutoff:4200},presets.Bass,
 {wave:'sawtooth',attack:.015,decay:.2,sustain:.35,release:.18,cutoff:2200},presets.Pluck,{}
];
type Curve=DrawCurve&{patch:Patch};
type Hand={id:string;x:number;y:number;ratio:number};
type Tool='draw'|'edit'|'move'|'erase';
type Gesture={id:string;since:number;down:boolean;armed:boolean;action:'stroke'|'menu'|'select'|null};
export type DrawProject={curves:Curve[];bpm:number;bars:number;direction:'forward'|'reverse';grid:boolean;root:number;octaves:number;playback:DrawPlayback;scale:string;density:number;material:DrawMaterial;width:number};
const copy=<T>(v:T):T=>structuredClone(v);
export class DrawMusic {
 private curves:Curve[]=[];private history:Curve[][]=[];private redo:Curve[][]=[];private selectedId:number|null=null;private next=1;
 private canvas:HTMLCanvasElement;private ctx:CanvasRenderingContext2D;private panel:HTMLElement;private wheel:HTMLElement;private status:HTMLElement;private trigger:HTMLButtonElement;
 private draft:Curve|null=null;private editing:{curve:Curve;point:number;last:DrawPoint}|null=null;
 private active=false;private tool:Tool='draw';private tone=0;private menu=false;private hovered=-1;private gesture:Gesture|null=null;private cursor:DrawPoint|null=null;private pointer:number|null=null;
 private bpm=100;private bars=2;private direction:'forward'|'reverse'='forward';private grid=true;private root=48;private octaves=3;private width=7;private playback:DrawPlayback='notes';private scale='minorPentatonic';private density=16;private scheduled:{end:number;stop:()=>void}[]=[];
 private playing=false;private timer:number|undefined;private start=0;private cursorEvent=0;private cycle=0;private events:DrawEvent[]=[];private hits:{event:DrawEvent;at:number}[]=[];
 private visual:DrawingVisual|null=null;private material:DrawMaterial='glass';private pathCache=new Map<number,{points:DrawCurve['points'];count:number;w:number;h:number;path:Path2D}>();
 private audio:AudioEngine;private unlock:()=>Promise<void>;private currentPatch:()=>Patch;private stage:HTMLElement;private generation=0;
 constructor(stage:HTMLElement,audio:AudioEngine,unlock:()=>Promise<void>,currentPatch:()=>Patch){
  this.stage=stage;this.audio=audio;this.unlock=unlock;this.currentPatch=currentPatch;
  this.canvas=document.createElement('canvas');this.canvas.className='dm-canvas';this.canvas.setAttribute('aria-label','音乐绘画舞台');this.ctx=this.canvas.getContext('2d')!;stage.append(this.canvas);
  this.trigger=document.createElement('button');this.trigger.className='dm-tone-trigger';this.trigger.textContent='◉ 音色';this.trigger.onclick=()=>this.showMenu(!this.menu);stage.append(this.trigger);
  this.wheel=document.createElement('div');this.wheel.className='dm-wheel';this.wheel.hidden=true;this.wheel.setAttribute('role','group');this.wheel.setAttribute('aria-label','环形音色菜单');
  this.wheel.innerHTML='<div class="dm-wheel-center">选择音色</div>'+names.map((n,i)=>'<button data-dm-tone="'+i+'" style="--angle:'+i*45+'deg;--tone:'+palette[i]+'"><span>'+waves[i]+'</span>'+n+'</button>').join('');
  stage.append(this.wheel);
  for(const b of Array.from(this.wheel.querySelectorAll<HTMLButtonElement>('button')))b.onclick=()=>void this.choose(Number(b.dataset.dmTone));
  this.panel=document.createElement('section');this.panel.className='dm-controls';this.panel.hidden=true;
  this.panel.innerHTML='<div class="dm-row"><button data-dm="play">▶ 播放绘画</button><button data-dm="stop">■ 停止</button><button data-dm="draw" aria-pressed="true">画</button><button data-dm="edit">改形</button><button data-dm="move">移动</button><button data-dm="erase">删除</button><button data-dm="undo">↶</button><button data-dm="redo">↷</button><button data-dm="copy">复制</button><button data-dm="clear">清空</button></div><div class="dm-row"><label>节奏 <input data-dm-bpm type="number" min="40" max="200" value="100"></label><label>小节 <select data-dm-bars><option>1</option><option selected>2</option><option>4</option></select></label><label>方向 <select data-dm-direction><option value="forward">向右</option><option value="reverse">向左</option></select></label><label>演奏 <select data-dm-playback><option value="notes">离散音符</option><option value="glide">连续滑音</option><option value="hybrid">混合</option></select></label><label>音阶 <select data-dm-scale><option value="minorPentatonic">小调五声</option><option value="majorPentatonic">大调五声</option><option value="major">大调</option><option value="minor">小调</option><option value="chromatic">半音阶</option></select></label><label>根音 <select data-dm-root><option value="48">C</option><option value="49">C♯</option><option value="50">D</option><option value="51">E♭</option><option value="52">E</option><option value="53">F</option><option value="54">F♯</option><option value="55">G</option><option value="56">A♭</option><option value="57">A</option><option value="58">B♭</option><option value="59">B</option></select></label><label>密度 <select data-dm-density><option value="8">八分音符</option><option value="16" selected>十六分音符</option><option value="32">三十二分音符</option></select></label><label>八度 <select data-dm-octaves><option>2</option><option selected>3</option><option>4</option></select></label><label>材质 <select data-dm-material><option value="glass">玻璃光管</option><option value="metal">金属</option><option value="neon">霓虹</option><option value="crystal">水晶</option><option value="liquid">液态光线</option></select></label><label>粗细 <input data-dm-width type="range" min="3" max="14" value="7"></label><label><input data-dm-grid type="checkbox" checked> 音高网格</label></div><div class="dm-row"><button data-dm="scaleUp">放大</button><button data-dm="scaleDown">缩小</button><button data-dm="rotate">旋转</button><button data-dm="patch">将当前实验室音色赋予选中曲线</button><button data-dm="export">导出绘画 JSON</button><label>导入 <input data-dm-import type="file" accept=".json,application/json"></label></div><output class="dm-status" role="status">捏合绘画或直接拖动；右上角捏合打开音色菜单。</output>';
  stage.after(this.panel);this.status=this.panel.querySelector('output')!;
  this.panel.onclick=e=>{const b=(e.target as HTMLElement).closest<HTMLButtonElement>('button[data-dm]');if(b)void this.command(b.dataset.dm!);};
  this.panel.onchange=e=>{const el=e.target as HTMLInputElement;if(el.hasAttribute('data-dm-import')){const f=el.files?.[0];if(f)void f.text().then(v=>this.restore(JSON.parse(v))).catch(()=>this.message('无效绘画文件'));return;}this.stop();this.bpm=Math.max(40,Math.min(200,Number(this.field('bpm').value)||100));this.bars=Number(this.field('bars').value);this.octaves=Number(this.field('octaves').value);this.direction=this.field('direction').value==='reverse'?'reverse':'forward';this.grid=this.field('grid').checked;this.width=Number(this.field('width').value);this.playback=this.field('playback').value as DrawPlayback;this.scale=this.field('scale').value;this.root=Number(this.field('root').value);this.density=Number(this.field('density').value);this.material=this.field('material').value as DrawMaterial;};
  this.canvas.addEventListener('pointerdown',e=>{if(!this.active||this.menu||this.pointer!==null)return;e.preventDefault();e.stopPropagation();this.pointer=e.pointerId;this.canvas.setPointerCapture(e.pointerId);this.begin(this.point(e));});
  this.canvas.addEventListener('pointermove',e=>{if(this.pointer===e.pointerId){e.stopPropagation();this.move(this.point(e));}});
  const end=(e:PointerEvent)=>{if(this.pointer===e.pointerId){e.stopPropagation();this.pointer=null;this.finish();}};
  this.canvas.addEventListener('pointerup',end);this.canvas.addEventListener('pointercancel',end);this.canvas.addEventListener('lostpointercapture',end);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){this.stop();this.finish();this.gesture=null;}});
 }
 private field(k:string){return this.panel.querySelector<HTMLInputElement>('[data-dm-'+k+']')!;}
 private message(s:string){this.status.textContent=s;}
 private point(e:PointerEvent){const r=this.canvas.getBoundingClientRect();return{x:unit((e.clientX-r.left)/r.width),y:unit((e.clientY-r.top)/r.height)};}
 setActive(on:boolean){this.active=on;this.stage.classList.toggle('draw-music-mode',on);this.panel.hidden=!on;this.canvas.hidden=!on;this.trigger.hidden=!on;if(on&&!this.visual){try{this.visual=new DrawingVisual(this.stage);}catch{this.visual=null;this.message('当前设备使用兼容曲线渲染');}}if(!on){this.visual?.dispose();this.visual=null;this.pathCache.clear();this.stop();this.finish();this.showMenu(false);this.gesture=null;this.pointer=null;this.cursor=null;}}
 private showMenu(on:boolean){this.finish();this.menu=on;this.wheel.hidden=!on;this.hovered=-1;this.highlight(-1);if(on){this.stop();this.message('移动手指选择扇区，松开后再次捏合确认。');}}
 private highlight(i:number){this.hovered=i;for(const b of Array.from(this.wheel.querySelectorAll<HTMLButtonElement>('button')))b.classList.toggle('active',Number(b.dataset.dmTone)===i);this.wheel.querySelector('.dm-wheel-center')!.textContent=names[i]??names[this.tone];}
 private patchFor(i:number){return sanitize(i===7?{...this.currentPatch(),enabled:true}:{...patches[i],enabled:true,mix:.7});}
 private async choose(i:number){if(i<0||i>=names.length)return;this.tone=i;const c=this.selected();if(c){this.checkpoint();c.tone=i;c.color=palette[i];c.patch=this.patchFor(i);}this.showMenu(false);this.trigger.textContent='◉ '+names[i];this.message('当前音色：'+names[i]);try{await this.unlock();if(this.active)this.audio.scheduleDrawing(69,.6,.32,(this.audio.modulationClock??0)+.02,this.patchFor(i));}catch{this.message('音频未启动，请点击开始演奏');}}
 private selected(){return this.curves.find(c=>c.id===this.selectedId);}
 private checkpoint(){this.history.push(copy(this.curves));if(this.history.length>40)this.history.shift();this.redo=[];this.stop();}
 private nearest(p:DrawPoint){let best:{curve:Curve;point:number;d:number}|null=null;for(const curve of this.curves)for(let i=0;i<curve.points.length;i++){const q=curve.points[i],d=Math.hypot(q.x-p.x,q.y-p.y);if(d<.045&&(!best||d<best.d))best={curve,point:i,d};}return best;}
 private begin(p:DrawPoint){if(this.menu||!this.active)return;this.stop();if(this.tool==='draw'){if(this.curves.length>=64){this.message('最多 64 条曲线');return;}this.selectedId=null;this.draft={id:this.next++,tone:this.tone,color:palette[this.tone],patch:this.patchFor(this.tone),points:[p]};return;}
  const hit=this.nearest(p);if(!hit){this.selectedId=null;return;}this.selectedId=hit.curve.id;this.checkpoint();if(this.tool==='erase'){this.curves=this.curves.filter(c=>c.id!==hit.curve.id);this.selectedId=null;}else this.editing={curve:hit.curve,point:hit.point,last:p};}
 private move(p:DrawPoint){if(this.draft){appendPoint(this.draft.points,p);return;}const e=this.editing;if(!e)return;const dx=p.x-e.last.x,dy=p.y-e.last.y;e.curve.points=e.curve.points.map((q,i)=>{const w=this.tool==='move'?1:Math.max(0,1-Math.abs(i-e.point)/12);return{x:unit(q.x+dx*w),y:unit(q.y+dy*w)};});e.last=p;}
 private finish(){if(this.draft){if(this.draft.points.length>1){this.checkpoint();this.draft.points=smoothPoints(this.draft.points);this.curves.push(this.draft);this.selectedId=this.draft.id;this.message('已绘制 '+this.curves.length+' 条曲线');}this.draft=null;}this.editing=null;}
 hands(points:Hand[],now:number){if(!this.active||this.pointer!==null)return;
  const h=points.find(p=>p.id===this.gesture?.id)??points.find(p=>p.id==='right')??points[0];
  if(!h){this.finish();this.gesture=null;this.cursor=null;return;}
  if(this.gesture?.id!==h.id){this.finish();this.gesture={id:h.id,since:now,down:false,armed:false,action:null};}
  const g=this.gesture!,p={x:unit(h.x),y:unit(h.y)};this.cursor=p;
  if(this.menu){const dx=(p.x-.5)*this.stage.clientWidth,dy=(p.y-.5)*this.stage.clientHeight;const i=Math.hypot(dx,dy)<24?-1:(Math.round((Math.atan2(dx,-dy)*180/Math.PI+360)/45)%8);this.highlight(i);}
  const down=h.ratio<(g.down?.43:.30);
  if(!down){if(g.action==='stroke')this.finish();g.down=false;g.armed=true;g.action=null;g.since=now;return;}
  if(!g.down){g.down=true;g.since=now;}
  if(!g.armed)return;
  if(g.action==='stroke'){this.move(p);return;}
  if(g.action||now-g.since<100)return;
  if(this.menu){g.action='select';g.armed=false;if(this.hovered>=0)void this.choose(this.hovered);return;}
  if(p.x>.80&&p.y<.15){g.action='menu';g.armed=false;this.showMenu(true);return;}
  g.action='stroke';this.begin(p);
 }
 private async command(k:string){
  if(k==='play'){await this.play();return;}if(k==='stop'){this.stop();return;}
  if(['draw','edit','move','erase'].includes(k)){this.finish();this.tool=k as Tool;for(const b of Array.from(this.panel.querySelectorAll<HTMLButtonElement>('[data-dm]')))if(['draw','edit','move','erase'].includes(b.dataset.dm!))b.setAttribute('aria-pressed',String(b.dataset.dm===k));return;}
  if(k==='undo'||k==='redo'){this.stop();const from=k==='undo'?this.history:this.redo,to=k==='undo'?this.redo:this.history;const a=from.pop();if(a){to.push(copy(this.curves));this.curves=a;this.selectedId=null;}return;}
  if(k==='export'){const url=URL.createObjectURL(new Blob([JSON.stringify(this.exportProject(),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='alan-draw-music.json';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);return;}
  if(k==='clear'){this.checkpoint();this.curves=[];this.selectedId=null;return;}const c=this.selected();if(!c){this.message('先选择一条曲线');return;}
  this.checkpoint();
  if(k==='patch'){c.patch=this.patchFor(7);c.tone=7;c.color=palette[7];return;}
  if(k==='copy'){if(this.curves.length>=64)return;const z=copy(c);z.id=this.next++;z.points=z.points.map(p=>({x:unit(p.x+.025),y:unit(p.y+.025)}));this.curves.push(z);this.selectedId=z.id;return;}
  const center=c.points.reduce((s,p)=>({x:s.x+p.x/c.points.length,y:s.y+p.y/c.points.length}),{x:0,y:0});
  c.points=c.points.map(p=>{const x=p.x-center.x,y=p.y-center.y,f=k==='scaleUp'?1.15:k==='scaleDown'?.87:1;return{x:unit(center.x+(k==='rotate'?-y:x*f)),y:unit(center.y+(k==='rotate'?x:y*f))};});
 }
 private get steps(){return this.bars*this.density;}
 private get stepSeconds(){return 60/this.bpm*4/this.density;}
 private async play(){this.stop();this.finish();const gen=++this.generation;const events=compilePerformance(this.curves,this.steps,this.root,this.octaves,drawScales[this.scale],this.playback);if(!events.length){this.message('请先画出音乐曲线');return;}try{await this.unlock();}catch{this.message('音频启动失败');return;}if(gen!==this.generation||!this.active)return;const now=this.audio.modulationClock;if(now===null){this.message('请先开启声音');return;}this.events=this.direction==='reverse'?reverseEvents(events,this.steps):events;this.start=now+.08;this.cursorEvent=0;this.cycle=0;this.playing=true;this.message('正在扫描 · '+events.length+' 个音符事件');this.schedule();this.timer=window.setInterval(()=>this.schedule(),25);}
 stop(){this.generation++;this.playing=false;if(this.timer!==undefined)window.clearInterval(this.timer);this.timer=undefined;this.hits=[];const now=this.audio.modulationClock??Infinity;for(const v of this.scheduled)if(v.end>now)v.stop();this.scheduled=[];}
 private schedule(){const now=this.audio.modulationClock;if(!this.playing||now===null){this.stop();return;}const period=this.steps*this.stepSeconds;if(now-this.start>(this.cycle+1)*period){this.cycle=Math.floor((now-this.start)/period);this.cursorEvent=0;}
  for(let n=0;n<256;n++){const ev=this.events[this.cursorEvent];if(!ev)return;const at=this.start+this.cycle*period+ev.step*this.stepSeconds;if(at>now+.085)break;if(at>=now-.015){const curve=this.curves.find(c=>c.id===ev.curveId);if(curve){const duration=Math.max(.025,ev.length*this.stepSeconds*(ev.glide?1:.92));const v=this.audio.scheduleDrawing(ev.midi,.56,duration,Math.max(now+.006,at),curve.patch,ev.glide?.map(p=>({seconds:p.step*this.stepSeconds,midi:p.midi})));if(v)this.scheduled.push(v);this.hits.push({event:ev,at});}}this.cursorEvent++;if(this.cursorEvent===this.events.length){this.cursorEvent=0;this.cycle++;}}
  this.hits=this.hits.filter(h=>now-h.at<.35);this.scheduled=this.scheduled.filter(v=>v.end>now);
 }
 exportProject():DrawProject{return {curves:copy(this.curves),bpm:this.bpm,bars:this.bars,direction:this.direction,grid:this.grid,root:this.root,octaves:this.octaves,playback:this.playback,scale:this.scale,density:this.density,material:this.material,width:this.width};}
 restore(raw:unknown){if(raw===undefined)return;const p=raw as DrawProject;if(!p||!Array.isArray(p.curves)||p.curves.length>64)throw Error('无效绘画工程');const seen=new Set<number>();const cs:Curve[]=p.curves.map(c=>{if(!Number.isSafeInteger(c.id)||c.id<1||seen.has(c.id)||!Array.isArray(c.points)||c.points.length<2||c.points.length>4096||!c.points.every(q=>Number.isFinite(q.x)&&Number.isFinite(q.y)))throw Error('无效曲线');seen.add(c.id);const tone=Math.max(0,Math.min(7,Math.round(Number(c.tone)||0)));return{id:c.id,tone,color:palette[tone],points:c.points.map(q=>({x:unit(q.x),y:unit(q.y)})),patch:sanitize(c.patch)};});
  this.stop();this.curves=cs;this.history=[];this.redo=[];this.selectedId=null;this.next=Math.max(0,...cs.map(c=>c.id))+1;this.bpm=Math.max(40,Math.min(200,Number(p.bpm)||100));this.bars=[1,2,4].includes(p.bars)?p.bars:2;this.direction=p.direction==='reverse'?'reverse':'forward';this.grid=p.grid!==false;this.root=Math.max(24,Math.min(60,Math.round(Number(p.root)||48)));this.octaves=[2,3,4].includes(p.octaves)?p.octaves:3;this.field('bpm').value=String(this.bpm);this.field('bars').value=String(this.bars);this.field('direction').value=this.direction;this.field('grid').checked=this.grid;this.field('octaves').value=String(this.octaves);this.playback=['notes','glide','hybrid'].includes(p.playback)?p.playback:'notes';this.scale=Object.hasOwn(drawScales,p.scale)?p.scale:'minorPentatonic';this.root=Math.max(48,Math.min(59,this.root));this.density=[8,16,32].includes(p.density)?p.density:16;this.field('playback').value=this.playback;this.field('scale').value=this.scale;this.field('root').value=String(this.root);this.field('density').value=String(this.density);this.material=['glass','metal','neon','crystal','liquid'].includes(p.material)?p.material:'glass';this.width=Math.max(3,Math.min(14,Number(p.width)||7));this.field('material').value=this.material;this.field('width').value=String(this.width);}
 draw(){if(!this.active)return;const w=this.canvas.clientWidth,h=this.canvas.clientHeight;if(!w||!h)return;const d=Math.min(2,window.devicePixelRatio||1);if(this.canvas.width!==Math.round(w*d)||this.canvas.height!==Math.round(h*d)){this.canvas.width=Math.round(w*d);this.canvas.height=Math.round(h*d);}
  const c=this.ctx;c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);if(this.grid){c.lineWidth=1;c.font='10px system-ui';c.fillStyle='#dce8efbb';const scale=drawScales[this.scale],rows=this.octaves*(this.playback==='notes'?scale.length:12);for(let i=0;i<=rows;i++){const y=i/rows*h;const m=this.playback==='notes'?midiFor(y/h,this.root,this.octaves,scale):this.root+12*this.octaves-i;c.strokeStyle='#cce4ff22';c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke();c.fillText(['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][m%12]+(Math.floor(m/12)-1),5,Math.max(11,y-3));}for(let i=0;i<=this.steps;i++){c.strokeStyle=i%this.density===0?'#ffffff48':i%(this.density/4)===0?'#ffffff22':'#ffffff0d';c.beginPath();c.moveTo(i/this.steps*w,0);c.lineTo(i/this.steps*w,h);c.stroke();}}
  const now=this.audio.modulationClock,curves=this.draft?[...this.curves,this.draft]:this.curves;
  const activeIds=new Set(this.hits.filter(h=>now!==null&&now>=h.at&&now-h.at<.2).map(h=>h.event.curveId));
  try{this.visual?.draw(curves,w,h,this.width,this.material,performance.now(),activeIds);}catch{this.visual?.dispose();this.visual=null;}
  const alive=new Set(curves.map(p=>p.id));for(const id of this.pathCache.keys())if(!alive.has(id))this.pathCache.delete(id);
  for(const curve of curves){if(curve.points.length<2)continue;let cache=this.pathCache.get(curve.id);if(!cache||cache.points!==curve.points||cache.count!==curve.points.length||cache.w!==w||cache.h!==h){const path=new Path2D();curve.points.forEach((p,i)=>i?path.lineTo(p.x*w,p.y*h):path.moveTo(p.x*w,p.y*h));cache={points:curve.points,count:curve.points.length,w,h,path};this.pathCache.set(curve.id,cache);}const path=cache.path;c.lineCap='round';c.lineJoin='round';c.shadowColor=curve.color;c.shadowBlur=12;c.strokeStyle=curve.color;c.lineWidth=this.width+3;c.globalAlpha=this.visual?.12:.35;c.stroke(path);c.globalAlpha=1;c.shadowBlur=3;if(!this.visual){c.strokeStyle=curve.color;c.lineWidth=this.width;c.stroke(path);c.shadowBlur=0;c.strokeStyle='#ffffffb0';c.lineWidth=Math.max(1,this.width*.26);c.stroke(path);}c.shadowBlur=0;if(this.selectedId===curve.id){c.strokeStyle='#ffffff55';c.lineWidth=this.width+7;c.setLineDash([3,9]);c.stroke(path);c.setLineDash([]);}}
  if(this.playing&&now!==null){const phase=unit(((Math.max(0,now-this.start))%(this.steps*this.stepSeconds))/(this.steps*this.stepSeconds));const x=(this.direction==='reverse'?1-phase:phase)*w;c.strokeStyle='#fff';c.lineWidth=2;c.shadowColor='#eef8ff';c.shadowBlur=15;c.beginPath();c.moveTo(x,0);c.lineTo(x,h);c.stroke();for(const hit of this.hits){const age=now-hit.at;if(age<0||age>.3)continue;const hx=(this.direction==='reverse'?1-hit.event.step/this.steps:hit.event.step/this.steps)*w;c.fillStyle='#fff';c.globalAlpha=1-age/.3;c.beginPath();c.arc(hx,hit.event.y*h,4+age*30,0,Math.PI*2);c.fill();}c.globalAlpha=1;c.shadowBlur=0;}
  if(this.cursor){c.strokeStyle='#fff';c.lineWidth=1.5;c.beginPath();c.arc(this.cursor.x*w,this.cursor.y*h,7,0,Math.PI*2);c.stroke();}
 }
}
