import {editPianoNotes} from './piano-edit';
import {PianoCalibration} from './piano-calibration';
import type {CameraState} from './camera-session';
import {HannFFT,levels,harmonicPeaks,db} from './audio-analysis';
import {pianoKeys,pianoName,pianoBlack,handFor,originalPiano,readPianoMidi,writePianoMidi,validPianoNotes,pianoSection,matchPianoNote,pianoStaffStep,pianoFingering,type PianoNote,type PianoFrame} from './piano-model';
import {readPianoXml} from './piano-xml';
import type {VJHand} from './vj/gesture';
import './piano.css';
import {arrangePianoWorkspace} from './piano-workspace';
import {GesturePiano,handEdges,fingerTips,pianoToCamera,cameraToPiano,validCalibrationQuad,type CalibrationQuad,type GestureHand,type GestureSettings} from './gesture-piano';
type Host={camera?:(on:boolean|'leave')=>void;analyze?:(samples:Float32Array<ArrayBuffer>,scratch:Float32Array<ArrayBuffer>)=>{rate:number}|null;prepareSamples?:(notes:readonly {midi:number;velocity:number}[],progress:(done:number,total:number)=>void)=>Promise<{done:number;fail:number;cached:number}>;clock:()=>number|null;unlock:()=>Promise<void>;attack:(midi:number,v:number,at:number)=>((at:number)=>void)|null;send?:(notes:readonly PianoNote[])=>void};
type Held={source:string;hand:PianoNote['hand'];midi:number;at:number;velocity:number;release:(at:number)=>void};
import {pianoTyping,pianoVelocity,releasePianoTime,practiceWaitPosition,type PendingPianoInput} from './piano-input';
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
export class PianoPanel{
 readonly root=document.createElement('section');private host:Host;private gesturePiano=new GesturePiano();private trackedHands:GestureHand[]=[];private calibrationQuad:CalibrationQuad|undefined;private calibrating=false;private calibration=new PianoCalibration();private calibrationPhase:'idle'|'align'|'collecting'|'ready'='idle';private calibrationBeforeAlign:'idle'|'ready'='idle';private calibrationUntil=0;private camera:CameraState='off';private gestureSource:'camera'|'test'|'none'='none';private lastMirror:boolean|null=null;private lastGesture=0;private gestureFps=0;private gestureEvents=0;private gestureLastDraw=0;private gestureLatency:number|null=null;private commandLatch=new Set<string>();private fingerHits=0;private fingerAttempts=0;private velocityError=0;private practiceFingers:number[]=[];private audioOpening:Promise<void>|null=null;private score=originalPiano();private scoreUndo:PianoNote[][]=[];private exportTake=false;private practiceReportAt=-Infinity;private playbackEnd=0;private take:PianoNote[]=[];private held=new Map<string,Held>();private pending=new Map<string,PendingPianoInput>();private typing=pianoTyping(48,83);private heldLights=new Set<number>();private keyButtons=new Map<number,HTMLButtonElement>();private deferred:Held[]=[];private scheduled:{release:(at:number)=>void;end:number}[]=[];private origin:number|null=null;private offset=0;private index=0;private speed=1;private recording:number|null=null;private pedal=false;private hits=0;private expected=0;private matched=new Set<number>();private low=48;private high=83;private lastDraw=0;private active=false;private generation=0;private playback:PianoNote[]=[];private from=0;private to=0;private timing=0;private focus=false;private focusChoice:boolean|null=null;private paused=false;private pointerNotes=new Map<number,number|null>();private mode:'performance'|'teaching'|'anatomy'|'visual'='performance';private scoreEnd=8;private analysisFFT:HannFFT|null=null;private analysisPCM=new Float32Array(8192);private analysisScratch=new Float32Array(8192);private analysisLast=0;private envelope:number[]=[];
 constructor(parent:HTMLElement,host:Host){this.host=host;this.root.className='piano-studio';this.root.hidden=true;this.root.innerHTML='<header><div><small>ALANHARP / PIANO STUDIO</small><h2>钢琴演奏工作台</h2></div><output data-p="status">选择演奏模式</output></header><div class="piano-tools"><button data-p="play">▶ 自动演奏</button><button data-p="practice">跟弹练习</button><button data-p="stop">停止 / 自由演奏</button><button data-p="record" aria-pressed="false">录制演奏</button><button data-p="focus" aria-pressed="false">沉浸模式</button><button data-p="take">载入录音</button><button data-p="midi">导出 MIDI</button><button data-p="daw">发送音符至 DAW</button><button data-p="original">原创练习曲</button><button data-p="samples">载入真实钢琴采样</button><output data-p="sample-status">合成钢琴 · 可选三力度采样</output><button data-p="save">保存乐谱</button><button data-p="load">读取乐谱</button><label class="piano-file">导入乐谱<input data-p="file" type="file" accept=".mid,.midi,.musicxml,.xml"></label></div><div class="piano-tools"><label>速度<select data-p="speed"><option value=".5">50%</option><option value=".75">75%</option><option value="1" selected>100%</option><option value="1.25">125%</option></select></label><label>分手<select data-p="hand"><option value="both">双手</option><option value="left">左手</option><option value="right">右手</option></select></label><label><input data-p="loop" type="checkbox">循环</label><label><input data-p="pedal" type="checkbox">延音</label><label>音域<select data-p="range"><option value="48,83">36 键</option><option value="60,83">24 键</option><option value="48,59">低音八度</option><option value="60,71">中央八度</option><option value="72,83">高音八度</option><option value="21,108">88 键</option></select></label><label>背景<select data-p="theme"><option value="aurora">极光</option><option value="stars">星空</option><option value="forest">森林</option><option value="tech">科技</option><option value="water">水面</option></select></label><label><input data-p="hands" type="checkbox" checked>生成手部示意</label><label><input data-p="gesture" type="checkbox">AI 摄像头演奏</label><button data-p="device">连接 MIDI 键盘</button></div><div class="piano-tools piano-performance"><label>起点(s)<input data-p="from" type="number" min="0" step="0.1" value="0"></label><label>终点(s，0=曲终)<input data-p="to" type="number" min="0" step="0.1" value="0"></label><label><input data-p="score-record" type="checkbox" checked>录制包含乐谱</label><output data-p="metrics" aria-live="polite">练习统计：等待演奏</output></div><div class="piano-position"><input data-p="position" type="range" min="0" max="8" step=".01" value="0" aria-label="乐谱播放位置"><output data-p="time">0:00 / 0:08</output></div><canvas data-p="score" width="900" height="188" aria-label="动态双谱表与简谱音高示意"></canvas><div data-p="keys" class="piano-keys" aria-label="钢琴键盘"></div><p>键盘 A W S E D F T G Y H U J K O L P ; · 多点触控 · MIDI · 双谱表为音高/时值示意，指法为推断。真实采样：Salamander Grand Piano V3 · Alexander Holm · CC BY 3.0。</p>';
 parent.append(this.root);
 const header=this.root.querySelector('header')!,tools=this.root.querySelectorAll<HTMLElement>('.piano-tools'),primary=tools[0],settings=tools[1],section=tools[2],score=this.el('score'),keys=this.el('keys'),position=this.root.querySelector('.piano-position')!;
 primary.classList.add('piano-primary');const extra=document.createElement('details');extra.className='piano-extra';extra.innerHTML='<summary>乐谱、采样与设备设置</summary>';
 const commands=document.createElement('div');commands.className='piano-tools';for(const key of ['take','midi','daw','original','samples','sample-status','save','load','file']){const control=this.el(key);commands.append(key==='file'?control.closest('label')!:control);}extra.append(commands);
 const scoreEdit=document.createElement('details');scoreEdit.className='piano-score-edit';scoreEdit.innerHTML='<summary>编辑当前乐谱</summary><p>仅修改当前乐谱；原始文件与录音保留。区间与左右手沿用分段练习设置。</p><div class="piano-tools"><label>移调（半音）<input data-p="transpose" type="number" min="-87" max="87" step="1" value="0"></label><label>节奏对齐<select data-p="quantize"><option value="0">关闭</option><option value="62.5">每 62.5 ms</option><option value="125">每 125 ms</option><option value="250">每 250 ms</option><option value="500">每 500 ms</option></select></label><button data-p="score-apply" type="button">应用到乐谱</button><button data-p="score-undo" type="button" disabled>撤销编辑</button></div><output data-p="score-edit-status" role="status"></output>';extra.append(scoreEdit);
 scoreEdit.querySelector<HTMLButtonElement>('[data-p=score-apply]')!.onclick=()=>this.editScore(false);
 scoreEdit.querySelector<HTMLButtonElement>('[data-p=score-undo]')!.onclick=()=>this.editScore(true);

 const advanced=document.createElement('details');advanced.className='piano-extra';advanced.innerHTML='<summary>分段练习与录制设置</summary>';advanced.append(section);const wait=document.createElement("label");wait.innerHTML='<input data-p="wait-note" type="checkbox">等待正确音符';section.append(wait);
 const bar=document.createElement('div');bar.className='piano-tools piano-mode';bar.innerHTML='<button data-p="performance" aria-pressed="true">演奏</button><button data-p="teaching" aria-pressed="false">教学</button><button data-p="anatomy" aria-pressed="false">声音解剖</button><button data-p="visual" aria-pressed="false">VJ 创作</button>';
 const quick=document.createElement('div');quick.className='piano-tools piano-quick';for(const key of ['range','pedal','speed','loop'])quick.append(this.el(key).closest('label')!);quick.append(this.el('gesture').closest('label')!);extra.append(settings);
 const anatomy=document.createElement('section');anatomy.className='piano-anatomy';anatomy.hidden=true;anatomy.innerHTML='<h3>钢琴声音解剖 · 轨道 10 POST</h3><output data-p="analysis-label">等待真实音频</output><canvas data-p="analysis-wave" width="640" height="110" aria-label="真实 PCM 波形"></canvas><canvas data-p="analysis-fft" width="640" height="165" aria-label="实测频谱与泛音"></canvas><canvas data-p="analysis-envelope" width="640" height="80" aria-label="实测 RMS 包络"></canvas><small>基频参考取自演奏音符；频谱、泛音峰和 RMS 包络取自真实轨道信号。复音时不进行音源分离。</small>';this.root.replaceChildren(header,bar,primary,position,score,keys,anatomy,quick,extra,advanced,this.root.querySelector('p')!);this.root.dataset.pianoMode='performance';
 const gesture=document.createElement('section');gesture.className='piano-gesture';gesture.innerHTML='<div class="piano-tools"><button data-p="camera-start" type="button">启用摄像头 / 音频</button><label>AI 手势<select data-p="gesture-mode"><option value="desk">桌面十指</option><option value="air">空中十指</option><option value="pinch">双手捏合</option></select></label><button data-p="calibrate" type="button">校准静止指尖</button><label><input data-p="gesture-commands" type="checkbox">上方捏合控制区</label><label>阈值<input data-p="threshold" type="range" min="0.04" max="0.5" step="0.01" value="0.16"></label></div><div class="piano-tools"><label>左边界<input data-p="gleft" type="number" min="0" max="0.9" step="0.05" value="0.1"></label><label>右边界<input data-p="gright" type="number" min="0.1" max="1" step="0.05" value="0.9"></label><label>上边界<input data-p="gtop" type="number" min="0" max="0.9" step="0.05" value="0.25"></label><label>下边界<input data-p="gbottom" type="number" min="0.1" max="1" step="0.05" value="0.9"></label></div><div class="piano-tools"><label>骨骼视图<select data-p="gesture-display"><option value="overlay">摄像头 + 琴键</option><option value="camera">摄像头 + 骨骼</option><option value="skeleton">三维骨骼</option><option value="ghost">半透明三维手</option><option value="solid">实体三维手</option></select></label><label>画质<select data-p="quality"><option value="hd">高清演奏</option><option value="cinema">电影视觉</option><option value="mobile">移动性能</option></select></label><label><input data-p="calibration-drag" type="checkbox">拖动校准区域</label><label><input data-p="perspective" type="checkbox">四角透视</label></div><canvas data-p="gesture-view" width="480" height="270" aria-label="摄像头与虚拟琴键手部骨骼"></canvas><output data-p="render-status">等待渲染</output><output data-p="gesture-status">等待摄像头 · 深度与力度均为估计</output><small>先启用摄像头，双手进入矩形范围，保持静止后校准。桌面模式向远离摄像头的方向按压；空中模式向画面下方按压。建议先选 12 键。可选控制区：琴键上方从左至右捏合切换低八度、延音、播放/停止、高八度。非真实距离或压力测量。</small></section>';keys.after(gesture);gesture.hidden=true;
 const mobileBar=document.createElement('div');mobileBar.className='piano-tools piano-mobile-bar';mobileBar.innerHTML='<button data-p="pause" type="button">暂停</button><button data-p="camera-quick" type="button" aria-pressed="false">摄像头</button><button data-p="guide" type="button" aria-pressed="false">校准</button><button data-p="pip" type="button" aria-pressed="true">小窗</button><button data-p="drawer" type="button" aria-expanded="false">设置</button>';
 primary.after(mobileBar);
 const drawer=document.createElement('div');drawer.className='piano-drawer';const closeDrawer=document.createElement('button');closeDrawer.type='button';closeDrawer.className='piano-drawer-close';closeDrawer.textContent='完成 / 关闭设置';drawer.append(closeDrawer,quick,extra,advanced);this.root.append(drawer);
 const setDrawer=(on:boolean)=>{this.root.classList.toggle('drawer-open',on);this.el('drawer').setAttribute('aria-expanded',String(on));if(on)closeDrawer.focus();};
 closeDrawer.onclick=()=>{setDrawer(false);this.el('drawer').focus();};this.el('drawer').onclick=()=>setDrawer(!this.root.classList.contains('drawer-open'));
 const pipHead=document.createElement('div');pipHead.className='piano-pip-head';pipHead.innerHTML='<span tabindex="0" role="group" aria-label="拖动摄像头小窗" class="piano-pip-handle">⋮⋮ 手部追踪</span><button type="button" data-p="pip-size" aria-label="调整小窗大小">放大</button>';gesture.prepend(pipHead);
 const pip=this.el<HTMLButtonElement>('pip');
 const syncPip=()=>{
  pip.disabled=!this.el<HTMLInputElement>('gesture').checked;
  pip.title=pip.disabled?'请先开启摄像头或手势输入':this.focus?'显示或隐藏手部小窗':'进入沉浸模式并显示手部小窗';
  pip.setAttribute('aria-pressed',String(!pip.disabled&&this.focus&&!this.root.classList.contains('pip-hidden')));
 };
 const setPip=(on:boolean)=>{this.root.classList.toggle('pip-hidden',!on);syncPip();};
 pip.onclick=()=>{
  if(!this.focus){this.focusChoice=true;this.setFocus(true);setPip(true);return;}
  setPip(this.root.classList.contains('pip-hidden'));
 };
 // Both camera buttons and the optional hand-input switch feed this same state.
 const pipObserver=new MutationObserver(syncPip);
 for(const key of ['focus','camera-quick'])pipObserver.observe(this.el(key),{attributes:true,attributeFilter:['aria-pressed']});
 syncPip();
 this.el('pip-size').onclick=()=>{const big=gesture.classList.toggle('pip-large');gesture.style.removeProperty('--pip-x');gesture.style.removeProperty('--pip-y');this.el('pip-size').textContent=big?'缩小':'放大';};
 const handle=pipHead.querySelector<HTMLElement>('.piano-pip-handle')!;let pipDrag:{x:number;y:number;left:number;top:number}|null=null;
 handle.onpointerdown=e=>{if(!this.focus||this.root.classList.contains('calibration-open'))return;const r=gesture.getBoundingClientRect();pipDrag={x:e.clientX,y:e.clientY,left:r.left,top:r.top};handle.setPointerCapture(e.pointerId);};
 handle.onpointermove=e=>{if(!pipDrag)return;const box=parent.getBoundingClientRect(),r=gesture.getBoundingClientRect();gesture.style.setProperty('--pip-x',clamp(pipDrag.left+e.clientX-pipDrag.x-box.left,8,Math.max(8,box.width-r.width-8))+'px');gesture.style.setProperty('--pip-y',clamp(pipDrag.top+e.clientY-pipDrag.y-box.top,8,Math.max(8,box.height-r.height-8))+'px');};
 handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=()=>{pipDrag=null;};
 this.root.dataset.cameraState='off';this.root.dataset.gestureCalibration='idle';
 this.el('camera-quick').onclick=()=>{if(this.camera==='starting'||this.camera==='live'||this.gestureEnabled){this.el<HTMLInputElement>('gesture').checked=false;this.clearGesture();this.cancelCalibration();this.host.camera?.(false);this.updateCameraControls();}else{setPip(true);this.startGestureCamera();}};
 this.el('guide').onclick=()=>{
  if(this.calibrationPhase==='collecting'){this.cancelCalibration();return;}
  if(this.calibrationPhase==='align'){if(this.camera!=='starting')this.beginCalibration();return;}
  setPip(true);if(!this.gestureEnabled)this.startGestureCamera();
  if(this.root.dataset.cameraState==='error'&&!this.gestureEnabled)return;
  this.calibrationBeforeAlign=this.calibrationPhase==='ready'?'ready':'idle';
  const perspective=this.el<HTMLInputElement>('perspective');if(!perspective.checked){perspective.checked=true;perspective.dispatchEvent(new Event('change'));}
  this.el<HTMLInputElement>('calibration-drag').checked=true;
  this.clearGesture();
  this.setCalibrationPhase('align','把四角拖到演奏区域，再点「采集静止姿势」。可先用一只手。');
 };
 const orientation=matchMedia('(orientation: landscape) and (max-height: 550px) and (pointer: coarse)');const orient=()=>{gesture.style.removeProperty('--pip-x');gesture.style.removeProperty('--pip-y');if(this.active&&this.focusChoice===null)this.setFocus(orientation.matches);};orientation.addEventListener('change',orient);
 this.root.addEventListener('keydown',e=>{if(e.key==='Escape'){if(this.root.classList.contains('calibration-open'))this.cancelCalibration();else if(this.root.classList.contains('drawer-open'))setDrawer(false);else if(this.focus){this.focusChoice=false;this.setFocus(false);}}});
 this.el('pause').onclick=()=>{const now=this.host.clock();if(now===null)return;if(this.origin!==null){this.offset=Math.max(this.from,this.position(now));this.origin=null;for(const n of this.scheduled)n.release(now);this.scheduled=[];this.paused=true;this.el('pause').textContent='继续';this.message('已暂停');}else if(this.paused){this.origin=now-this.offset/this.speed;this.index=this.playback.findIndex(n=>n.at>=this.offset);if(this.index<0)this.index=this.playback.length;this.paused=false;this.el('pause').textContent='暂停';this.message(this.practice?'继续跟弹':'继续演奏');}};
 const hint=document.createElement('small');hint.className='piano-onboarding';hint.textContent='横屏可自动进入沉浸演奏。选择音域，开启摄像头后拖动四角校准；小窗可拖动或放大。';drawer.prepend(hint);
 arrangePianoWorkspace(this.root,parent);
 this.installPerformanceDesk(parent);
 const view=this.el<HTMLCanvasElement>('gesture-view');let drag:{x:number;y:number;left:number;top:number;right:number;bottom:number;corner:boolean;vertex?:number}|null=null;
 const point=(e:PointerEvent)=>{const r=view.getBoundingClientRect();return{x:clamp((e.clientX-r.left)/r.width,0,1),y:clamp((e.clientY-r.top)/r.height,0,1)};};
 view.onpointerdown=e=>{if(!this.el<HTMLInputElement>('calibration-drag').checked)return;const p=point(e),s=this.gestureSettings();if(s.quad){const vertex=s.quad.findIndex(q=>Math.hypot(q.x-p.x,q.y-p.y)<.09);if(vertex<0)return;drag={x:p.x,y:p.y,left:s.left,right:s.right,top:s.top,bottom:s.bottom,corner:false,vertex};view.setPointerCapture(e.pointerId);this.calibrating=true;this.clearGesture();return;}if(p.x<s.left-.05||p.x>s.right+.05||p.y<s.top-.05||p.y>s.bottom+.05)return;drag={x:p.x,y:p.y,left:s.left,top:s.top,right:s.right,bottom:s.bottom,corner:Math.abs(p.x-s.right)<.08&&Math.abs(p.y-s.bottom)<.08};view.setPointerCapture(e.pointerId);this.calibrating=true;this.clearGesture();};
 view.onpointermove=e=>{if(!drag)return;const p=point(e);if(drag.vertex!==undefined&&this.calibrationQuad){const q=this.calibrationQuad.map((v,i)=>i===drag!.vertex?p:v) as unknown as CalibrationQuad;if(validCalibrationQuad(q))this.calibrationQuad=q;return;}const dx=p.x-drag.x,dy=p.y-drag.y;const left=drag.corner?drag.left:clamp(drag.left+dx,0,1-(drag.right-drag.left)),top=drag.corner?drag.top:clamp(drag.top+dy,0,1-(drag.bottom-drag.top));const right=drag.corner?clamp(drag.right+dx,left+.1,1):left+drag.right-drag.left,bottom=drag.corner?clamp(drag.bottom+dy,top+.1,1):top+drag.bottom-drag.top;for(const [k,v] of Object.entries({gleft:left,gright:right,gtop:top,gbottom:bottom}))this.el<HTMLInputElement>(k).value=v.toFixed(3);};
 view.onpointerup=view.onpointercancel=view.onlostpointercapture=()=>{if(drag){drag=null;this.calibrating=false;this.clearGesture();}}; 
 this.el<HTMLInputElement>('perspective').onchange=()=>{const s=this.gestureSettings();this.calibrationQuad=this.el<HTMLInputElement>('perspective').checked?[{x:s.left,y:s.top},{x:s.right,y:s.top},{x:s.right,y:s.bottom},{x:s.left,y:s.bottom}]:undefined;this.clearGesture();};
 const btn=(k:string,fn:()=>void)=>this.el<HTMLButtonElement>(k).onclick=fn;
 btn('performance',()=>this.setMode('performance'));btn('teaching',()=>this.setMode('teaching'));btn('anatomy',()=>this.setMode('anatomy'));btn('visual',()=>this.setMode('visual'));btn('focus',()=>{this.focusChoice=!this.focus;this.setFocus(this.focusChoice);});this.el<HTMLInputElement>('position').oninput=()=>{if(this.origin!==null)this.stop();this.offset=Number(this.el<HTMLInputElement>('position').value);};btn('play',()=>void this.play(false));btn('practice',()=>void this.play(true));btn('stop',()=>this.stop());btn('record',()=>{if(this.recording!==null){this.finishTake();return;}void this.unlockAudio().then(()=>{if(!this.active)return;const t=this.host.clock();if(t===null)return;this.take=[];this.recording=t;this.el('record').textContent='结束录制';this.el('record').setAttribute('aria-pressed','true');}).catch(e=>this.message(String(e)));});
 btn('take',()=>{if(!this.take.length){this.message('尚无录音');return;}this.setScore(validPianoNotes(this.take));this.message('已载入录音');});btn('original',()=>{this.setScore(originalPiano());this.message('原创练习曲');});btn('midi',()=>{try{const bytes=writePianoMidi(this.exportNotes()),a=document.createElement('a'),url=URL.createObjectURL(new Blob([bytes.slice().buffer],{type:'audio/midi'}));a.href=url;a.download='alan-piano.mid';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){this.message(String(e));}});btn('daw',()=>{try{if(!this.host.send)throw Error('DAW 未连接');this.host.send(this.exportNotes());this.message('已发送至 DAW 空轨');}catch(e){this.message(String(e));}});
 btn('samples',()=>{const button=this.el<HTMLButtonElement>('samples'),status=this.el('sample-status');if(!this.host.prepareSamples){status.textContent='采样接口未连接';return;}button.disabled=true;void this.unlockAudio().then(()=>this.host.prepareSamples!(this.score,(done,total)=>status.textContent='真实采样 '+done+'/'+total)).then(r=>{status.textContent='采样缓存 '+r.cached+' · 失败 '+r.fail+'（未缓存音符使用合成回退）';}).catch(e=>status.textContent=String(e)).finally(()=>button.disabled=false);});btn('save',()=>{try{localStorage.setItem('alan-piano-score-v132',JSON.stringify(this.score));this.message('乐谱已保存至本浏览器');}catch(e){this.message(String(e));}});btn('load',()=>{try{const raw=localStorage.getItem('alan-piano-score-v132');if(!raw)throw Error('没有已保存乐谱');const notes=validPianoNotes(JSON.parse(raw));if(!notes.length)throw Error('空乐谱');this.setScore(notes);this.message('已读取乐谱');}catch(e){this.message(String(e));}});
 this.el<HTMLInputElement>('file').onchange=async()=>{const f=this.el<HTMLInputElement>('file').files?.[0];if(!f)return;try{if(f.size>8*1024*1024)throw Error('文件超过 8 MB');const notes=/\.midi?$/i.test(f.name)?readPianoMidi(await f.arrayBuffer()):readPianoXml(await f.text());if(!notes.length)throw Error('没有可演奏音符');this.setScore(notes);this.message('已导入 '+notes.length+' 个音符');}catch(e){this.message(String(e));}};
 this.el<HTMLSelectElement>('speed').onchange=()=>{this.stop();this.speed=Number(this.el<HTMLSelectElement>('speed').value);};this.el<HTMLSelectElement>('range').onchange=()=>{this.releaseAll();[this.low,this.high]=this.el<HTMLSelectElement>('range').value.split(',').map(Number);this.buildKeys();};this.el<HTMLInputElement>('gesture').onchange=()=>{if(!this.gestureEnabled){this.cancelCalibration();if(this.camera==='starting'||this.camera==='live')this.host.camera?.(false);}this.clearGesture();this.updateCameraControls();};btn('camera-start',()=>this.startGestureCamera());btn('calibrate',()=>this.beginCalibration());for(const k of ['gesture-mode','threshold','gleft','gright','gtop','gbottom'])this.el<HTMLInputElement>(k).onchange=()=>{this.cancelCalibration(true);this.clearGesture();};this.el<HTMLInputElement>('pedal').onchange=()=>this.sustain(this.el<HTMLInputElement>('pedal').checked);btn('device',()=>void this.midi());
 window.addEventListener('keydown',e=>{
  if(!this.active||e.repeat||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||
     (e.target instanceof Element&&e.target.closest('input,select,textarea,[contenteditable],dialog')))return;
  const key=this.typing.find(k=>e.code?k.code===e.code:k.label===e.key.toUpperCase());
  if(key){e.preventDefault();void this.down('key:'+key.code,key.midi,.75);}
 });window.addEventListener('keyup',e=>{
  const key=this.typing.find(k=>e.code?k.code===e.code:k.label===e.key.toUpperCase());if(key)this.up('key:'+key.code,true);
 });window.addEventListener('blur',()=>this.releaseAll());document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stop();});this.buildKeys();}
 private setMode(mode:'performance'|'teaching'|'anatomy'|'visual'){this.mode=mode;this.root.dataset.pianoMode=mode;this.root.querySelector<HTMLElement>('.piano-anatomy')!.hidden=mode!=='anatomy';for(const k of ['performance','teaching','anatomy','visual'])this.el(k).setAttribute('aria-pressed',String(k===mode));if(mode==='teaching')this.root.querySelectorAll<HTMLDetailsElement>('.piano-extra')[1].open=true;}
 private setFocus(on:boolean){this.focus=on;this.placeTransport();this.root.closest('.vj-studio')?.classList.toggle('piano-focus',on);this.el('focus').setAttribute('aria-pressed',String(on));this.el('focus').textContent=on?'退出沉浸':'沉浸模式';if(!on){this.root.classList.remove('drawer-open');this.el('drawer').setAttribute('aria-expanded','false');}}
 private el<T extends HTMLElement=HTMLElement>(k:string){return this.root.querySelector<T>('[data-p="'+k+'"]')!;}
 private message(s:string){const node=this.el('status');if(node.textContent!==s)node.textContent=s;}
 private unlockAudio(){
  if(!this.audioOpening)this.audioOpening=this.host.unlock().finally(()=>{this.audioOpening=null;});
  return this.audioOpening;
 }
 private exportNotes(){return this.exportTake&&this.take.length?this.take:this.score;}
 private editScore(undo:boolean){
  const result=this.el('score-edit-status');
  try{
   if(this.recording!==null)throw Error('请先停止录制，再编辑乐谱');
   if(undo){
    const previous=this.scoreUndo.pop();if(!previous)return;
    this.setScore(previous,true);result.textContent='已撤销上次乐谱编辑。';
   }else{
    const semitones=this.el<HTMLInputElement>('transpose').valueAsNumber,gridMs=Number(this.el<HTMLSelectElement>('quantize').value);
    if(semitones===0&&gridMs===0)throw Error('先选择移调或节奏对齐');
    const from=this.el<HTMLInputElement>('from').valueAsNumber,to=this.el<HTMLInputElement>('to').valueAsNumber;
    const hand=this.el<HTMLSelectElement>('hand').value as 'both'|'left'|'right';
    const after=editPianoNotes(this.score,{semitones,gridMs,from,to,hand});
    if(after.every((n,i)=>n.midi===this.score[i]?.midi&&Math.abs(n.at-this.score[i]?.at)<1e-9&&n.hand===this.score[i]?.hand)){result.textContent='音符已在对齐位置，乐谱无变化。';return;}
    this.scoreUndo.push(this.score);if(this.scoreUndo.length>20)this.scoreUndo.shift();
    this.setScore(after,true);result.textContent='已更新当前乐谱。播放、跟弹和 MIDI 导出使用此版本。';
   }
   this.el<HTMLButtonElement>('score-undo').disabled=!this.scoreUndo.length;
  }catch(err){result.textContent=err instanceof Error?err.message:String(err);}
 }
 private setScore(notes:PianoNote[],keepEdits=false){
  if(!keepEdits){this.scoreUndo=[];this.el<HTMLButtonElement>('score-undo').disabled=true;this.el('score-edit-status').textContent='';}
  this.stop();this.score=notes;this.exportTake=false;
  this.scoreEnd=Math.max(.01,...notes.map(n=>n.at+n.duration));
  this.el('midi').title='导出当前乐谱';
 }
 private buildKeys(){
  const root=this.el('keys'),{keys,white}=pianoKeys(this.low,this.high);
  this.typing=pianoTyping(this.low,this.high);this.keyButtons.clear();this.heldLights.clear();
  const hints=new Map(this.typing.map(k=>[k.midi,k.label]));
  const children=keys.map(k=>{
   const b=document.createElement('button'),label=hints.get(k.midi),name=pianoName(k.midi);
   b.type='button';b.dataset.midi=String(k.midi);b.className=k.black?'black':'white';
   b.style.left=(100*(k.x+(k.black?.5:0))/white)+'%';b.style.width=(100*(k.black?.62:1)/white)+'%';
   b.textContent=k.midi%12===0?name:'';b.setAttribute('aria-label',name);
   if(label){b.dataset.keyHint=label;b.title=name+' · 电脑键 '+label;b.setAttribute('aria-keyshortcuts',label);}
   this.keyButtons.set(k.midi,b);
   b.onpointerdown=e=>{
    if(e.button!==0)return;e.preventDefault();b.setPointerCapture(e.pointerId);this.pointerNotes.set(e.pointerId,k.midi);
    void this.down('pointer'+e.pointerId,k.midi,pianoVelocity(e.pointerType,e.pressure));
   };
   b.onpointermove=e=>{
    if(!this.pointerNotes.has(e.pointerId))return;
    const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLButtonElement>('.piano-keys button');
    const midi=hit&&root.contains(hit)?Number(hit.dataset.midi):null;
    if(midi===this.pointerNotes.get(e.pointerId))return;
    this.pointerNotes.set(e.pointerId,midi);const id='pointer'+e.pointerId;this.up(id);
    if(midi!==null)void this.down(id,midi,pianoVelocity(e.pointerType,e.pressure));
   };
   b.onpointerup=e=>{if(this.pointerNotes.delete(e.pointerId))this.up('pointer'+e.pointerId,true);};
   b.onpointercancel=b.onlostpointercapture=e=>{if(this.pointerNotes.delete(e.pointerId))this.up('pointer'+e.pointerId,false,false);};
   // Buttons remain usable with Tab and a keyboard or assistive device.
   b.onclick=e=>{if(e.detail===0&&this.active)void this.down('button:'+k.midi,k.midi,.75).then(()=>this.up('button:'+k.midi,true));};
   return b;
  });
  root.replaceChildren(...children);
 }
 setActive(active:boolean){if(active===this.active)return;this.active=active;this.root.hidden=!active;this.root.closest('.vj-studio')?.classList.toggle('piano-active',active);this.root.querySelector<HTMLElement>('.piano-gesture')!.hidden=!this.gestureEnabled;if(active){this.updateCameraControls();this.focusChoice=null;this.setFocus(matchMedia('(orientation: landscape) and (max-height: 550px) and (pointer: coarse)').matches);}else{this.cancelCalibration();this.setFocus(false);this.stop();this.host.camera?.('leave');}}
 get quality(){return this.el<HTMLSelectElement>('quality').value;}
 renderDiagnostics(fps:number,w:number,h:number){if(this.active)this.el('render-status').textContent=w&&h?Math.round(fps)+' FPS 渲染 · '+w+'×'+h:'2D 兼容 · 3D 渲染不可用';}
 private updateKeyLights(extra:readonly number[]=[]){
  const next=new Set([...this.held.values()].map(n=>n.midi).concat(extra));
  for(const n of this.heldLights)if(!next.has(n))this.keyButtons.get(n)?.classList.remove('on');
  for(const n of next)if(!this.heldLights.has(n))this.keyButtons.get(n)?.classList.add('on');
  this.heldLights=next;
 }
 private startGestureCamera(){
  if(this.camera==='starting'||this.camera==='live'){this.el<HTMLInputElement>('gesture').checked=true;this.updateCameraControls();return;}
  this.el<HTMLInputElement>('gesture').checked=true;
  this.updateCameraControls();
  // Invoke audio and capture from this click, before browser activation expires.
  void this.unlockAudio().catch(e=>this.message(String(e)));
  this.host.camera?.(true);
 }
 cameraState(state:CameraState,message=''){
  this.camera=state;this.root.dataset.cameraState=state;this.root.dataset.cameraMessage=message;
  if(state==='off'||state==='error'){
   this.el<HTMLInputElement>('gesture').checked=false;
   this.cancelCalibration(true);
   this.clearGesture();
  }
  this.updateCameraControls();
  if(message)this.el('gesture-status').textContent=message;
  else if(state==='starting')this.el('gesture-status').textContent='等待摄像头授权，并载入本地手势模型…';
  else if(state==='live'&&this.calibrationPhase==='idle')this.el('gesture-status').textContent='摄像头已连接。选择「校准」对齐演奏范围。';
 }
 silenceGesture(){if(this.calibrationPhase==='align'||this.calibrationPhase==='collecting')this.cancelCalibration();this.clearGesture();}
 private updateCameraControls(){
  this.root.querySelector<HTMLElement>('.piano-gesture')!.hidden=!this.gestureEnabled;
  const quick=this.el('camera-quick');quick.setAttribute('aria-pressed',String(this.gestureEnabled||this.camera==='starting'));
  quick.textContent=this.camera==='starting'?'取消开启':this.gestureEnabled?'关闭手势':this.camera==='error'?'重试手势':'手势演奏';
  this.el<HTMLButtonElement>('calibrate').disabled=this.camera==='starting';
 }
 private setCalibrationPhase(phase:typeof this.calibrationPhase,description?:string){
  this.calibrationPhase=phase;this.root.dataset.gestureCalibration=phase;
  const running=phase==='align'||phase==='collecting';this.root.classList.toggle('calibration-open',running);
  const guide=this.el('guide');guide.setAttribute('aria-pressed',String(running));
  guide.textContent=phase==='align'?'采集静止姿势':phase==='collecting'?'取消采集':phase==='ready'?'重新校准':'校准';
  if(running)guide.focus({preventScroll:true});
  else this.el<HTMLInputElement>('calibration-drag').checked=false;
  if(description)this.el('gesture-status').textContent=description;
 }
 private cancelCalibration(force=false){
  this.calibration.reset();this.calibrationUntil=0;
  const wasOpen=this.calibrationPhase==='align'||this.calibrationPhase==='collecting';
  if(force)this.calibrationBeforeAlign='idle';
  if(wasOpen||force)this.setCalibrationPhase(!force&&this.calibrationBeforeAlign==='ready'?'ready':'idle',wasOpen&&!force?'已取消本次校准。':undefined);
 }
 private beginCalibration(){
  if(!this.gestureEnabled||this.camera==='starting')return;
  if(this.el<HTMLSelectElement>('gesture-mode').value==='pinch'){this.el('gesture-status').textContent='捏合不需要静止姿势校准；请选择桌面或空中十指。';return;}
  if(this.calibrationPhase!=='align')this.calibrationBeforeAlign=this.calibrationPhase==='ready'?'ready':'idle';
  this.clearGesture();this.calibration.reset();this.calibrationUntil=performance.now()+8000;
  this.el<HTMLInputElement>('calibration-drag').checked=false;
  this.setCalibrationPhase('collecting','手指放松并保持静止。等待 5 帧稳定姿势。');
 }
 get gestureEnabled(){return this.active&&this.el<HTMLInputElement>('gesture').checked;}
 private clearGesture(keepNeutral=this.calibrationPhase==='ready'||this.calibrationBeforeAlign==='ready'){this.gesturePiano.reset(keepNeutral);for(const k of this.pending.keys())if(k.startsWith('hand'))this.pending.delete(k);for(const [k,n] of this.held)if(k.startsWith('hand')){this.held.delete(k);this.release(n);}this.deferred=this.deferred.filter(n=>{if(!n.source.startsWith('hand'))return true;this.release(n);return false;});this.commandLatch.clear();this.trackedHands=[];this.gestureSource='none';this.root.dataset.gesturePoints='0';this.root.dataset.gestureSource='none';this.lastGesture=0;this.updateKeyLights();this.gestureFps=0;this.gestureEvents=0;this.gestureLatency=null;const c=this.el<HTMLCanvasElement>('gesture-view');c.getContext('2d')?.clearRect(0,0,c.width,c.height);}
 private gestureSettings():GestureSettings{const val=(k:string)=>Number(this.el<HTMLInputElement>(k).value);return {quad:this.calibrationQuad,mode:this.el<HTMLSelectElement>('gesture-mode').value==='air'?'air':'desk',left:val('gleft'),right:val('gright'),top:val('gtop'),bottom:val('gbottom'),threshold:val('threshold'),low:this.low,high:this.high};}
 hands(hands:VJHand[],now=performance.now(),video?:HTMLVideoElement,mirror=false,source:'camera'|'test'|'none'=video?'camera':'none'){
  if(!this.gestureEnabled||source==='none'){return;}
  if(this.lastMirror!==null&&this.lastMirror!==mirror){this.cancelCalibration(true);this.clearGesture(false);this.calibrationQuad=undefined;this.el<HTMLInputElement>('perspective').checked=false;}this.lastMirror=mirror;this.gestureSource=source;
  if(this.lastGesture&&now>this.lastGesture){const fps=1000/(now-this.lastGesture);this.gestureFps=this.gestureFps?this.gestureFps*.8+fps*.2:fps;}this.lastGesture=now;
  this.trackedHands=hands.flatMap(h=>h.landmarks?.length===21&&h.score!==undefined&&h.landmarks.every(v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z))?[{id:h.id,landmarks:h.landmarks,score:h.score}]:[]);
  this.root.dataset.gestureSource=source;
  const mode=this.el<HTMLSelectElement>('gesture-mode').value,s=this.gestureSettings();
  const calibrating=this.calibrating||this.calibrationPhase==='align'||this.calibrationPhase==='collecting';
  if(this.calibrationPhase==='collecting'){
   const inPlayingArea=this.trackedHands.every(h=>fingerTips.some(f=>{
    const p=h.landmarks[f],point=cameraToPiano(p.x,p.y,s);
    return !!point&&point.x>=0&&point.x<=1&&point.y>=0&&point.y<=1;
   }));
   const eligible=inPlayingArea&&this.gesturePiano.canCalibrate(this.trackedHands);
   const result=this.calibration.sample(eligible?this.trackedHands:[],now);
   if(result.neutral&&this.gesturePiano.calibrate(result.neutral)){
    this.calibrationUntil=0;
    this.setCalibrationPhase('ready','静止姿势已校准。放松手指，再按下琴键。');
    this.gesturePiano.update(this.trackedHands,now,s);
   }else this.el('gesture-status').textContent=eligible?'保持手不动 · '+result.count+' / 5 帧':'把至少一只手完整放进画面，让放松的指尖位于琴键区。';
  }
  if(!calibrating&&this.el<HTMLInputElement>('gesture-commands').checked){for(const h of hands){if(h.pinch>.38)this.commandLatch.delete(h.id);if(h.index.y<s.top&&h.pinch<.25&&!this.commandLatch.has(h.id)){const zone=Math.min(3,Math.max(0,Math.floor(h.index.x*4)));if(zone===1){const pedal=this.el<HTMLInputElement>('pedal');pedal.checked=!pedal.checked;this.sustain(pedal.checked);}else if(zone===2){if(this.origin!==null)this.stop();else void this.play(false);}else{const delta=zone===0?-12:12;if(this.low+delta>=21&&this.high+delta<=108){this.releaseAll();this.low+=delta;this.high+=delta;const range=this.el<HTMLSelectElement>('range'),value=this.low+','+this.high;if(!Array.from(range.options).some(o=>o.value===value))range.add(new Option(this.low+'–'+this.high,value));range.value=value;this.buildKeys();}}this.commandLatch.add(h.id);}}for(const id of this.commandLatch)if(!hands.some(h=>h.id===id))this.commandLatch.delete(id);hands=hands.filter(h=>h.index.y>=s.top);}
  const settings=this.gestureSettings();
  if(calibrating){this.updateKeyLights();}else if(mode==='pinch'){const live=new Set<string>();for(const h of hands){const k='hand'+h.id;live.add(k);if(h.pinch<.25){const midi=clamp(this.low+Math.floor(h.index.x*(this.high-this.low+1)),this.low,this.high);if(this.held.get(k)?.midi!==midi&&!this.pending.has(k)){this.up(k);void this.down(k,midi,.65);}}else if(h.pinch>.38)this.up(k);}for(const k of [...this.held.keys(),...this.pending.keys()])if(k.startsWith('hand')&&!live.has(k))this.up(k);}
  else{
   const commands=this.el<HTMLInputElement>('gesture-commands').checked;
   for(const e of this.gesturePiano.update(commands?this.trackedHands.filter(h=>hands.some(v=>v.id===h.id)):this.trackedHands,now,settings)){this.gestureEvents++;if(e.down)void this.down(e.id,e.midi,e.velocity,now);else this.up(e.id);}
   if(!commands)this.trackedHands=[...this.gesturePiano.currentHands];
  }
  this.root.dataset.gesturePoints=String(this.trackedHands.length*21);
  this.updateKeyLights();if(source!=='test'&&now-this.gestureLastDraw<33)return;this.gestureLastDraw=now;
  const c=this.el<HTMLCanvasElement>('gesture-view'),g=c.getContext('2d');if(!g)return;const display=this.el<HTMLSelectElement>('gesture-display').value,aspect=video?.videoWidth&&video.videoHeight?video.videoWidth/video.videoHeight:16/9;const w=Math.max(1,Math.round((c.clientWidth||480)*Math.min(2,devicePixelRatio||1))),h=Math.max(1,Math.round(w/aspect));if(c.width!==w||c.height!==h){c.width=w;c.height=h;}g.clearRect(0,0,w,h);g.fillStyle='#07151f';g.fillRect(0,0,w,h);
  if(video&&video.readyState>=2&&(display==='overlay'||display==='camera')){g.save();g.globalAlpha=1;if(mirror){g.translate(w,0);g.scale(-1,1);}g.drawImage(video,0,0,w,h);g.restore();}
  const layout=pianoKeys(s.low,s.high);if(display!=='camera'&&s.right>s.left&&s.bottom>s.top){const polygon=(points:readonly {x:number;y:number}[])=>{g.beginPath();points.forEach((p,i)=>i?g.lineTo(p.x*w,p.y*h):g.moveTo(p.x*w,p.y*h));g.closePath();};for(const black of [false,true])for(const k of layout.keys.filter(k=>k.black===black)){const x=(k.x+(black?.19:0))/layout.white,xx=x+(black?.62:1)/layout.white,y=black?.56:1;polygon([pianoToCamera(x,0,s),pianoToCamera(xx,0,s),pianoToCamera(xx,y,s),pianoToCamera(x,y,s)]);g.fillStyle=[...this.held.values()].some(v=>v.midi===k.midi)?'#26f5ca':black?'#19283bba':'#e0ffff44';g.fill();g.strokeStyle='#76e1e777';g.stroke();}g.strokeStyle='#fff';g.lineWidth=2;for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){const p=pianoToCamera(u,v,s);g.strokeRect(p.x*w-5,p.y*h-5,10,10);}}
  for(const hand of this.trackedHands){g.strokeStyle=hand.id==='left'?'#5af2df':'#ffca78';g.fillStyle=g.strokeStyle;g.lineWidth=Math.max(2,w/250);for(const [a,b] of handEdges){const p=hand.landmarks[a],q=hand.landmarks[b];g.beginPath();g.moveTo(p.x*w,p.y*h);g.lineTo(q.x*w,q.y*h);g.stroke();}for(const [i,p] of hand.landmarks.entries()){const finger=(fingerTips as readonly number[]).indexOf(i),hit=finger>=0&&this.held.has('hand'+hand.id+':'+finger);g.fillStyle=hit?'#fff':hand.id==='left'?'#5af2df':'#ffca78';g.beginPath();g.arc(p.x*w,p.y*h,(hit?7:finger>=0?4:2.5)*Math.max(1,w/480),0,Math.PI*2);g.fill();if(finger>=0){g.font='bold '+Math.max(14,Math.round(w/34))+'px system-ui';g.strokeStyle='#07151f';g.lineWidth=3;const label=(hand.id==='left'?'L':'R')+(finger+1);g.strokeText(label,p.x*w+6,p.y*h-6);g.fillText(label,p.x*w+6,p.y*h-6);}}}
  if(calibrating)return;
  const confidence=this.trackedHands.length?Math.round(100*Math.min(...this.trackedHands.map(h=>h.score)))+'%':'—';this.el('gesture-status').textContent=(source==='test'?'测试回放 · ':source==='camera'?'真实摄像头 · ':'无摄像头帧 · ')+this.trackedHands.length+' 手 / '+this.trackedHands.length*21+' 关键点'+(mode!=='pinch'&&this.gesturePiano.status.occluded?' · 短暂遮挡':'')+' · '+this.gestureFps.toFixed(1)+' FPS（处理帧） · 左右手分类分数 '+confidence+' · 事件 '+this.gestureEvents+' · 软件触发 '+(this.gestureLatency===null?'—':this.gestureLatency.toFixed(1)+' ms')+' · 深度/力度估计';
 }
 private async midi(){try{const api=(navigator as Navigator&{requestMIDIAccess?:()=>Promise<{inputs:Map<string,{onmidimessage:((e:{data:Uint8Array})=>void)|null}>}>}).requestMIDIAccess;if(!api)throw Error('浏览器不支持 Web MIDI（iOS Safari 请使用触控）');const access=await api.call(navigator);for(const [id,input] of access.inputs)input.onmidimessage=e=>{if(!this.active)return;const [s,n,v]=e.data,k='midi'+id+':'+(s&15)+':'+n;if((s&240)===144&&v)void this.down(k,n,v/127);else if((s&240)===128||(s&240)===144)this.up(k);else if((s&240)===176&&n===64){this.el<HTMLInputElement>('pedal').checked=v>=64;this.sustain(v>=64);}};this.message('MIDI 输入：'+access.inputs.size);}catch(e){this.message(String(e));}}
 private async down(id:string,midi:number,velocity:number,gestureAt?:number){if(!this.active||!Number.isInteger(midi)||midi<21||midi>108||this.held.has(id)||(this.pending.has(id)&&!this.pending.get(id)!.tapped))return;const input={tapped:false};this.pending.set(id,input);const generation=this.generation;try{if(this.host.clock()===null)await this.unlockAudio();if(generation!==this.generation||this.pending.get(id)!==input||!this.active)return;const at=this.host.clock();if(at===null)return;const attack=at+.004;const release=this.host.attack(midi,velocity,attack);if(!release)return;if(gestureAt!==undefined)this.gestureLatency=Math.max(0,performance.now()-gestureAt);this.held.set(id,{source:id,hand:id.startsWith('handleft')?'left':id.startsWith('handright')?'right':handFor(midi),midi,at:attack,velocity,release});this.updateKeyLights();if(input.tapped)this.up(id,true);if(this.origin!==null&&this.practice){this.expected++;const pos=this.judgePosition(at);const {index,error}=matchPianoNote(this.playback,this.matched,midi,pos,this.speed);if(index>=0){this.hits++;this.timing+=Math.abs(error)*1000;this.matched.add(index);this.velocityError+=Math.abs(velocity-this.playback[index].velocity);const finger=/^hand(left|right):([0-4])$/.exec(id);if(finger){this.fingerAttempts++;if(finger[1]===this.playback[index].hand&&Number(finger[2])+1===this.practiceFingers[index])this.fingerHits++;}}this.metrics();this.message(index>=0?'命中 · '+Math.round(error*1000)+' ms':'错音或超出节奏窗口');}}catch(e){this.message(String(e));}finally{if(this.pending.get(id)===input)this.pending.delete(id);}}
 private up(id:string,keepTap=false,natural=true){
  const pending=this.pending.get(id),n=this.held.get(id);
  if(pending&&!n&&keepTap){pending.tapped=true;return;}
  this.pending.delete(id);
  if(!n)return;this.held.delete(id);
  if(this.pedal&&natural)this.deferred.push(n);else this.release(n,natural);
  this.updateKeyLights();
 }
 private release(n:Held,natural=true){const at=releasePianoTime(this.host.clock()??n.at+.02,n.at,natural);n.release(at);if(this.recording!==null)this.take.push({midi:n.midi,at:Math.max(0,n.at-this.recording),duration:Math.max(.025,at-n.at),velocity:n.velocity,hand:n.hand});}
 private sustain(on:boolean){this.pedal=on;if(!on){for(const n of this.deferred)this.release(n);this.deferred=[];}}
 private releaseAll(){this.clearGesture();this.generation++;this.pending.clear();this.pointerNotes.clear();for(const n of this.held.values())this.release(n,false);this.held.clear();for(const n of this.deferred)this.release(n,false);this.deferred=[];this.pedal=false;this.updateKeyLights();this.el<HTMLInputElement>('pedal').checked=false;}
 private finishTake(){this.releaseAll();this.recording=null;this.el('record').textContent='录制演奏';this.el('record').setAttribute('aria-pressed','false');this.exportTake=this.take.length>0;this.el('midi').title=this.exportTake?'导出刚录制的演奏':'导出当前乐谱';this.message('录音 '+this.take.length+' 个音符');}
 private practice=false;
 get scoreForRecording(){return this.active&&this.el<HTMLInputElement>('score-record').checked?this.el<HTMLCanvasElement>('score'):null;}
 private metrics(done=false){const missed=done?this.playback.length-this.hits:this.playback.filter((n,i)=>n.at<this.position(this.host.clock()??0)-.22*this.speed&&!this.matched.has(i)).length;const out=this.el('metrics');const summary='命中 '+this.hits+'/'+this.playback.length+' · 错音 '+(this.expected-this.hits)+' · 漏音 '+missed+' · 平均偏差 '+(this.hits?Math.round(this.timing/this.hits)+'ms':'—')+' · 推断指法 '+this.fingerHits+'/'+this.fingerAttempts+' · 力度误差 '+(this.hits?Math.round(100*this.velocityError/this.hits)+'%':'—');if(out.textContent!==summary)out.textContent=summary;}
 private allowed(n:PianoNote){const h=this.el<HTMLSelectElement>('hand').value;return h==='both'||h===n.hand;}
 private position(at:number){return this.origin===null?this.offset:(at-this.origin)*this.speed;}
 private judgePosition(at:number){const p=this.position(at);return this.el<HTMLInputElement>('wait-note').checked?practiceWaitPosition(this.playback,this.matched,p):p;}
 private async play(practice:boolean){const cursor=this.offset;this.stop();const gen=this.generation;try{await this.unlockAudio();if(gen!==this.generation||!this.active)return;const now=this.host.clock();if(now===null)throw Error('音频未启动');this.practice=practice;this.fingerHits=0;this.fingerAttempts=0;this.velocityError=0;this.from=Math.max(Number(this.el<HTMLInputElement>('from').value),cursor>0&&cursor<this.scoreEnd-.05?cursor:0);const end=Math.max(0,...this.score.map(n=>n.at+n.duration));this.to=Number(this.el<HTMLInputElement>('to').value)||end;this.playback=pianoSection(this.score.filter(n=>this.allowed(n)),this.from,Math.min(end,this.to));if(!this.playback.length)throw Error('区间没有可演奏音符');this.playbackEnd=Math.max(this.from,...this.playback.map(n=>n.at+n.duration));this.practiceReportAt=-Infinity;this.practiceFingers=pianoFingering(this.playback);this.origin=now+1.2-this.from/this.speed;this.index=0;this.offset=this.from;this.hits=0;this.expected=0;this.timing=0;this.matched.clear();if(practice)this.metrics();this.message(practice?'跟弹练习：等待光条':'自动演奏');}catch(e){this.message(String(e));}}
 stop(){this.paused=false;this.el('pause').textContent='暂停';if(this.recording!==null)this.finishTake();this.releaseAll();const now=this.host.clock()??0;for(const n of this.scheduled)n.release(now);this.scheduled=[];this.origin=null;this.offset=0;this.index=0;this.message('自由演奏');}
 tick(now:number|null):PianoFrame{if(this.calibrationUntil&&performance.now()>this.calibrationUntil){this.cancelCalibration();this.el('gesture-status').textContent='未取得稳定姿势。先让手完整入镜，再点击校准重试。';}if(this.lastGesture&&performance.now()-this.lastGesture>250){this.clearGesture();if(this.calibrationPhase!=='collecting'&&this.calibrationPhase!=='align')this.el('gesture-status').textContent='手势帧中断，已释放手势音符';}const t=now??0;let pos=this.position(t);if(this.origin!==null&&this.practice&&this.el<HTMLInputElement>('wait-note').checked){const waiting=practiceWaitPosition(this.playback,this.matched,pos);if(waiting!==pos){pos=waiting;this.origin=t-pos/this.speed;}}if(this.active&&now!==null&&this.origin!==null){this.scheduled=this.scheduled.filter(n=>n.end>t);while(this.index<this.playback.length){const n=this.playback[this.index],at=this.origin+n.at/this.speed;if(at>t+.12)break;this.index++;if(!this.practice&&this.allowed(n)&&at>=t-.15){const start=Math.max(t+.005,at),end=start+n.duration/this.speed,release=this.host.attack(n.midi,n.velocity,start);if(release){release(end);this.scheduled.push({release,end:end+.15});}}}const end=this.playbackEnd;if(this.practice&&t-this.practiceReportAt>=.12){this.practiceReportAt=t;this.metrics();}if(pos>end+.23*this.speed){if(this.el<HTMLInputElement>('loop').checked){if(this.practice)this.metrics(true);this.origin=t+.25-this.from/this.speed;this.index=0;this.matched.clear();this.hits=0;this.expected=0;this.timing=0;this.fingerHits=0;this.fingerAttempts=0;this.velocityError=0;}else{if(this.practice)this.metrics(true);this.origin=null;this.offset=end;this.message(this.practice?'练习结束 · 命中 '+this.hits+' / '+this.expected+' 次按键':'演奏完成');}}}
 const held=[...this.held.values()].map(n=>n.midi);if(this.origin!==null&&!this.practice&&pos>=this.from)for(const n of this.playback){if(n.at>pos)break;if(this.allowed(n)&&n.at+n.duration>pos)held.push(n.midi);}const frame={notes:(this.origin!==null?this.playback:this.score).filter(n=>this.allowed(n)&&n.at+n.duration>=pos-.3&&n.at<pos+4),position:pos,held,low:this.low,high:this.high,theme:this.el<HTMLSelectElement>('theme').value,trackedHands:this.gestureEnabled?this.trackedHands:[],gestureEnabled:this.gestureEnabled,gestureSettings:this.gestureSettings(),gestureDisplay:this.el<HTMLSelectElement>('gesture-display').value,gestureContacts:[...this.held.values()].filter(n=>n.source.startsWith('hand')).map(n=>({id:n.source,midi:n.midi})),gestureSource:this.gestureSource,gesturePressed:[...this.held.keys()].filter(k=>k.startsWith('hand')),activeHands:[...this.held.values()].map(n=>({midi:n.midi,hand:n.hand})).concat(this.origin!==null&&!this.practice?this.playback.filter(n=>n.at<=pos&&n.at+n.duration>pos&&this.allowed(n)).map(n=>({midi:n.midi,hand:n.hand})):[]),hands:this.el<HTMLInputElement>('hands').checked};
 if(this.active&&performance.now()-this.lastDraw>50){this.lastDraw=performance.now();if(this.mode==='anatomy'&&this.lastDraw-this.analysisLast>100){this.analysisLast=this.lastDraw;this.drawAnatomy(frame);}const seek=this.el<HTMLInputElement>('position'),max=String(this.scoreEnd),value=String(Math.max(0,Math.min(this.scoreEnd,pos)));if(seek.max!==max)seek.max=max;if(document.activeElement!==seek&&seek.value!==value)seek.value=value;const fmt=(s:number)=>Math.floor(Math.max(0,s)/60)+':'+String(Math.floor(Math.max(0,s)%60)).padStart(2,'0');const time=this.el('time'),text=fmt(pos)+' / '+fmt(this.scoreEnd);if(time.textContent!==text)time.textContent=text;this.draw(frame);this.updateKeyLights(held);}return frame;}
 private drawAnatomy(f:PianoFrame){
 const measurement=this.host.analyze?.(this.analysisPCM,this.analysisScratch),label=this.el('analysis-label');
 if(!measurement){label.textContent='等待音频引擎启动';for(const k of ['analysis-wave','analysis-fft','analysis-envelope']){const c=this.el<HTMLCanvasElement>(k);c.getContext('2d')?.clearRect(0,0,c.width,c.height);}return;}
 const rate=measurement.rate,pcm=this.analysisPCM,level=levels(pcm),held=[...new Set(f.held)].sort((a,b)=>a-b);this.analysisFFT??=new HannFFT(pcm.length);const spectrum=this.analysisFFT.run(pcm);
 const fundamental=held.length===1?440*2**((held[0]-69)/12):0,peaks=fundamental&&level.rms>.0001?harmonicPeaks(spectrum,rate,fundamental):[];
 label.textContent=(held.length===1?pianoName(held[0])+' · 基频参考 '+fundamental.toFixed(1)+' Hz':held.length>1?'复音 · '+held.map(pianoName).join(' + '):'无按键 · 尾音或静音')+' · RMS '+db(level.rms).toFixed(1)+' dBFS';
 const chart=(key:string,title:string)=>{const c=this.el<HTMLCanvasElement>(key),g=c.getContext('2d')!;g.fillStyle='#07111e';g.fillRect(0,0,c.width,c.height);g.font='12px system-ui';g.fillStyle='#b3cadc';g.fillText(title,9,15);g.strokeStyle='#283c50';for(let i=1;i<=3;i++){const y=20+i*(c.height-24)/4;g.beginPath();g.moveTo(0,y);g.lineTo(c.width,y);g.stroke();}return {c,g};};
 const wave=chart('analysis-wave','真实波形 · '+rate+' Hz 采样');wave.g.strokeStyle='#76e1d2';wave.g.beginPath();const window=Math.min(pcm.length,Math.round(rate*.035));for(let i=0;i<wave.c.width;i++){const k=pcm.length-window+Math.min(window-1,Math.floor(i/wave.c.width*window)),y=wave.c.height*.57-pcm[k]*wave.c.height*.39;if(i===0)wave.g.moveTo(i,y);else wave.g.lineTo(i,y);}wave.g.stroke();
 const fft=chart('analysis-fft','FFT · 20 Hz–'+Math.min(12000,Math.floor(rate/2))+' Hz · 实测泛音 '+peaks.length);const maxHz=Math.min(12000,rate/2),X=(hz:number)=>Math.log(hz/20)/Math.log(maxHz/20)*fft.c.width,Y=(v:number)=>fft.c.height-10-Math.max(0,Math.min(1,(v+100)/100))*(fft.c.height-35);
 fft.g.strokeStyle='#7ab5f3';fft.g.beginPath();for(let i=0;i<fft.c.width;i++){const hz=20*Math.pow(maxHz/20,i/fft.c.width),k=Math.min(spectrum.length-1,Math.round(hz*pcm.length/rate)),y=Y(spectrum[k]);if(i===0)fft.g.moveTo(i,y);else fft.g.lineTo(i,y);}fft.g.stroke();fft.g.fillStyle='#ffcf8d';for(const peak of peaks){if(peak.hz<20||peak.hz>maxHz)continue;const x=X(peak.hz),y=Y(peak.db);fft.g.fillRect(x-1,y-4,3,8);fft.g.fillText('H'+peak.harmonic,x+3,Math.max(25,y-6));}
 this.envelope.push(Math.max(-90,db(level.rms)));if(this.envelope.length>100)this.envelope.shift();const e=chart('analysis-envelope','RMS 包络 · 最近约 10 秒');e.g.strokeStyle='#ffcf8d';e.g.beginPath();this.envelope.forEach((v,i)=>{const x=i/99*e.c.width,y=e.c.height-5-(v+90)/90*(e.c.height-25);if(i===0)e.g.moveTo(x,y);else e.g.lineTo(x,y);});e.g.stroke();
 }
 // One set of playback buttons. CSS changes the dock synchronously on resize;
 // only entering/leaving the dedicated immersive grid moves the buttons.
 private placeTransport=()=>{};
 private overview:HTMLCanvasElement|null=null;
 private rollCache:{score:PianoNote[];hand:string;width:number;height:number}|null=null;
 private installPerformanceDesk(parent:HTMLElement){
  if(!parent.closest('.studio-workbench'))return;
  const deck=this.root.querySelector<HTMLElement>('.piano-deck')!;
  const controls=deck.querySelector<HTMLElement>('.piano-primary')!;
  const mobile=deck.querySelector<HTMLElement>('.piano-mobile-bar')!;
  const position=this.root.querySelector<HTMLElement>('.piano-position')!;
  const transport=document.createElement('div');
  transport.className='piano-transport';
  position.before(transport);
  transport.append(controls,position);
  this.placeTransport=()=>{
   if(this.focus){
    if(controls.parentElement!==deck)mobile.before(controls);
   }else if(controls.parentElement!==transport)transport.prepend(controls);
  };
  const overview=document.createElement('div');
  overview.className='piano-overview';
  overview.innerHTML='<header><b>MIDI 时间线</b><span>点按或拖动定位</span></header><div><canvas aria-hidden="true"></canvas></div>';
  this.overview=overview.querySelector('canvas')!;
  this.el('score').after(overview);
  const seek=this.el<HTMLInputElement>('position');
  seek.title='乐谱播放位置 · 也可点按 MIDI 时间线定位';
  const roll=this.overview;
  const jump=(event:PointerEvent)=>{
   const r=roll.getBoundingClientRect();
   if(!r.width||this.recording!==null)return;
   seek.value=String(this.scoreEnd*clamp((event.clientX-r.left)/r.width,0,1));
   seek.dispatchEvent(new Event('input',{bubbles:true}));
  };
  roll.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return;
   if(this.recording!==null){this.message('请先结束录制，再定位乐谱');return;}
   roll.setPointerCapture(e.pointerId);jump(e);
  };
  roll.onpointermove=e=>{if(roll.hasPointerCapture(e.pointerId))jump(e);};
 }
 // Notes and grid are static between score/range changes. Move just the
 // playhead while playing; never scan a long MIDI file on each frame.
 private updateOverview(seconds:number){
  const canvas=this.overview;
  if(!canvas||this.focus||this.mode==='visual'||this.mode==='anatomy')return;
  const width=canvas.clientWidth,height=canvas.clientHeight;
  if(!width||!height)return;
  const dpr=Math.min(2,devicePixelRatio||1);
  const w=Math.round(width*dpr),h=Math.round(height*dpr);
  const hand=this.el<HTMLSelectElement>('hand').value;
  const cache=this.rollCache;
  if(!cache||cache.score!==this.score||cache.hand!==hand||cache.width!==w||cache.height!==h){
   const ctx=canvas.getContext('2d');
   if(!ctx)return;
   canvas.width=w;canvas.height=h;
   ctx.setTransform(dpr,0,0,dpr,0,0);
   const notes=this.score.filter(n=>hand==='both'||hand===n.hand);
   let low=60,high=71;
   for(const n of notes){low=Math.min(low,n.midi);high=Math.max(high,n.midi);}
   const rows=high-low+1,dy=(height-8)/rows,scale=width/this.scoreEnd;
   ctx.fillStyle='#7b9de71c';
   for(let i=1;i<8;i++)ctx.fillRect(i*width/8,0,1,height);
   for(let midi=low;midi<=high;midi++)if(midi%12===0)ctx.fillRect(0,4+(high-midi)*dy,width,1);
   for(const n of notes){
    ctx.fillStyle=n.hand==='left'?'#66dfff':'#bd91ff';
    ctx.fillRect(n.at*scale,4+(high-n.midi)*dy,Math.max(1,n.duration*scale-1),clamp(dy*.82,1.5,8));
   }
   this.rollCache={score:this.score,hand,width:w,height:h};
  }
  const head=canvas.parentElement!;
  const x=clamp(seconds/this.scoreEnd,0,1)*100;
  const progress=x.toFixed(3)+'%';
  if(head.style.getPropertyValue('--cursor')!==progress)head.style.setProperty('--cursor',progress);
 }
 private draw(f:PianoFrame){
 this.updateOverview(f.position);
 const c=this.el<HTMLCanvasElement>('score'),g=c.getContext('2d');if(!g)return;
 const width=Math.max(1,Math.round(c.clientWidth||900)),height=Math.max(1,Math.round(c.clientHeight||188)),dpr=Math.min(2,devicePixelRatio||1);
 if(c.width!==Math.round(width*dpr)||c.height!==Math.round(height*dpr)){c.width=Math.round(width*dpr);c.height=Math.round(height*dpr);}
 g.setTransform(dpr,0,0,dpr*height/188,0,0);g.fillStyle='#0b1731';g.fillRect(0,0,width,188);
 const cursor=width*.24,span=(width-cursor-10)/3.8;
 g.save();g.setTransform(dpr,0,0,dpr,0,0);g.font='11px system-ui';g.fillStyle='#b2c9db';g.fillText('双谱表 · 固定唱名 · 推断指法',10,13);g.restore();
 for(const [base,label] of [[42,'G'],[106,'F']] as const){g.fillStyle='#b8cde2';g.font='18px serif';g.fillText(label,8,base+20);g.strokeStyle='#4c6278';for(let i=0;i<5;i++){g.beginPath();g.moveTo(26,base+i*8);g.lineTo(width-6,base+i*8);g.stroke();}}
 g.strokeStyle='#dbbcff';g.beginPath();g.moveTo(cursor,24);g.lineTo(cursor,167);g.stroke();
 const active=new Set(f.held);const notes=f.notes;const fingers=pianoFingering(notes);
 for(let i=0;i<notes.length;i++){const n=notes[i],x=cursor+(n.at-f.position)*span,y=pianoStaffStep(n.midi,n.hand);if(x<28||x>width-7||y<20||y>164)continue;
 const top=n.hand==='left'?106:42,bottom=top+32;g.strokeStyle='#92acc0';for(let yy=top-8;yy>=y-1;yy-=8){g.beginPath();g.moveTo(x-9,yy);g.lineTo(x+9,yy);g.stroke();}for(let yy=bottom+8;yy<=y+1;yy+=8){g.beginPath();g.moveTo(x-9,yy);g.lineTo(x+9,yy);g.stroke();}
 g.fillStyle=active.has(n.midi)&&n.at<=f.position&&n.at+n.duration>f.position?'#ffffff':n.hand==='left'?'#66dfff':'#bd91ff';g.beginPath();g.ellipse(x,y,5.5,3.5,-.3,0,Math.PI*2);g.fill();const stem=y>top+16?-20:20;g.fillRect(x+(stem<0?5:-5),Math.min(y,y+stem),1.4,Math.abs(stem));
 g.save();g.setTransform(dpr,0,0,dpr,0,0);g.font='10px system-ui';if(pianoBlack(n.midi))g.fillText('♯',x-13,(y+4)*height/188);g.fillText(String(fingers[i]),x+7,(y-5)*height/188);
 g.fillText(['1','♯1','2','♭3','3','4','♯4','5','♭6','6','♭7','7'][n.midi%12],x-4,height-(n.hand==='left'?4:15));g.restore();g.fillRect(x,y+6,Math.min(85,n.duration*span),1.2);
 }
 }
}
