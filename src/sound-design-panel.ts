import {modSources,modTargets,sanitizeRoutes,modulation,type ModRoute,type ModSource,type ModTarget} from './studio-modulation';
import {drawFx,fxDescriptions,type FxVisual} from './studio-fx-visual';
import {fxBounds,fxKinds,moveFx,sanitizeTrackFx,sanitizeTrackFxList,TRACK_COUNT,type FxKind,type FxNumber,type TrackFx} from './track-fx-model';
import type {AudioEngine} from './audio-engine';
import {bounds,defaults,presets,sanitize,delaySeconds,envelopeAt,echoGain,clamp,sanitizeProject,automationValue,type Patch,type AutomationPoint,type SoundProject} from './sound-design-model';
import './sound-design.css';
import {GestureCapture,controlZone,type GesturePoint,type HandSide,type GestureTarget} from './studio-gesture';
import {cutoffFromPosition, cutoffPosition, type StudioSnapshot} from './studio-model';
import {UnifiedAudioVisualizer} from './audio-visualizer';
import {ProjectTimeline} from './project-timeline';
type FullStudio=StudioSnapshot&{version:16;sound:SoundProject;external:unknown;fx:Record<string,number>;zones:boolean;locked:boolean;theme:boolean;autoPlay:boolean};
type NumericKey={ [K in keyof Patch]:Patch[K] extends number?K:never }[keyof Patch];
const labels:Record<NumericKey,string>={mix:'合成层混合',octave:'八度',detune:'微调 cents',width:'脉宽',layer:'第二振荡器',attack:'Attack 起音 s',decay:'Decay 衰减 s',sustain:'Sustain 延音',release:'Release 释放 s',cutoff:'Cutoff Hz',q:'Resonance Q',env:'Envelope oct',filterDecay:'Filter Decay s',velocity:'Velocity 调制',time:'Time s',feedback:'Feedback',tone:'Tone Hz',wet:'Wet',bpm:'BPM',lfoRate:'LFO Hz',lfoDepth:'LFO cents'};
const esc=(v:string)=>v.replace(/[&<>"]/g,'');
export class SoundDesignPanel{
 private root=document.createElement('details');private p:Patch={...defaults};
 private controls=new Map<string,HTMLInputElement|HTMLSelectElement>();private graphs=new Map<string,HTMLCanvasElement>();private status:HTMLElement;
 private gestureKey:GestureTarget='off';private rightGesture:GestureTarget='off';private capture={left:new GestureCapture(),right:new GestureCapture()};private zones=new Map<HandSide,HTMLElement>();private captureEnabled=false;
 private journal=new ProjectTimeline<FullStudio>();private slots:[FullStudio|null,FullStudio|null]=[null,null];private activeSlot=0;private presetName='';private visualizer!:UnifiedAudioVisualizer;
 private locked=false;private lastFrame=0;
 private applyExternalPatch:(scope:string,patch:Patch)=>boolean=()=>false;
 private tracks:(Patch|null)[]=Array.from({length:TRACK_COUNT},()=>null);private trackFx:TrackFx[]=sanitizeTrackFxList(null);private routes:ModRoute[]=[];private handMod:Partial<Record<ModSource,number>>={};private lastMod=0;private modApplied=false;private rackBpm=120;private rackTrack=0;private automation:AutomationPoint[]=[];private recording=false;private autoPlay=false;private phase=0;private playing=false;private lastRecorded=0;
 private audio:AudioEngine;private unlock:()=>Promise<void>;private captureExternal:()=>unknown;private restoreExternal:(data:unknown)=>void;private candidate='';private candidateAt=0;private historyAt=0;private restoring=false;private lastFxFrame=0;
 constructor(parent:HTMLElement,audio:AudioEngine,unlock:()=>Promise<void>,captureExternal:()=>unknown=()=>null,restoreExternal:(data:unknown)=>void=()=>{},privateApply:(scope:string,patch:Patch)=>boolean=()=>false){
  this.applyExternalPatch=privateApply;this.audio=audio;this.unlock=unlock;this.captureExternal=captureExternal;this.restoreExternal=restoreExternal;try{this.p=sanitize(JSON.parse(localStorage.getItem('alan-airharp-v15-patch')||'null'));}catch{}
  this.root.className='control-section sd-lab';this.root.innerHTML='<summary>大A声音实验室 · ALAN Sound Lab</summary><div class="sd-body"><div class="sd-head"><b>声音设计 V1.19</b><button data-act="theme">明暗</button><button data-act="reset">恢复默认</button></div><div class="sd-row"><label><input data-key="enabled" type="checkbox"> 合成层</label><select data-preset aria-label="音色预设"><option value="">选择预设</option>'+Object.keys(presets).map(k=>'<option>'+k+'</option>').join('')+'</select><button data-act="test">试听 A4</button></div>'+this.section('01 振荡器 · 理论波形','osc',this.select('wave',['sine','triangle','square','sawtooth','pulse','noise','stack'])+this.fields(['mix','octave','detune','width','layer']))+this.section('02 ADSR · 理论包络 / 实时位置','adsr',this.fields(['attack','decay','sustain','release']))+this.section('03 Filter · DSP 频响','filter',this.select('filter',['lowpass','highpass','bandpass','notch'])+this.fields(['cutoff','q','env','filterDecay','velocity']))+this.section('04 Delay · 理论多层回声','delay','<label><input data-key="delayOn" type="checkbox"> 启用实验室延迟（替代旧延迟发送）</label><label><input data-key="ping" type="checkbox"> Ping-pong</label>'+this.select('sync',['free','4n','8n','8d','8t','16n','16d','16t'])+this.fields(['bpm','time','feedback','tone','wet']))+this.section('XY 音色控制 · 横向亮度 / 纵向回声','xy','<small>向右更明亮，向上回声更明显。拖动或方向键；修改会启用合成层与实验室延迟。</small>')+this.section('05 LFO · 音高调制','lfo',this.fields(['lfoRate','lfoDepth']))+'<section><h4>06 混音效果器 · 全局总线</h4><div data-fx></div></section>'+this.section('07 实时音频 · 处理前/后','scope','<small>蓝：处理前的演奏总线；橙：母线限幅后（含伴奏）</small>')+this.section('FFT 实时频谱','fft','')+this.section('Spectrogram 实时声谱','spectrogram','')+'<output data-meter>等待音频启动</output><div class="sd-row"><label>左手控制区<select data-gesture><option value="off">关闭（保留双手演奏）</option>'+(['cutoff','q','mix','feedback','wet','detune'] as NumericKey[]).map(k=>'<option value="'+k+'">'+labels[k]+'</option>').join('')+'</select></label><label><input type="checkbox" data-lock>锁定映射</label></div><section><h4>节拍音色与参数自动化</h4><div class="sd-row"><select data-track>'+Array.from({length:TRACK_COUNT},(_,i)=>'<option value="'+i+'">轨道 '+(i+1)+'</option>').join('')+'</select><button data-act="assign">复制当前合成音色至轨道</button><button data-act="cleartrack">恢复跟随全局</button></div><output data-tracks></output><small>每轨合成层独立振荡器、ADSR 与滤波；下方轨道效果链处理本轨鼓、物理弦与合成层，再汇入全局总线。</small><div class="sd-row"><label><input type="checkbox" data-recordauto>录制参数</label><label><input type="checkbox" data-playauto>循环回放</label><button data-act="clearauto">清除自动化</button></div><canvas width="320" height="80" data-graph="automation"></canvas></section><div class="sd-row"><button data-act="save">保存音色 JSON</button><label>读取音色<input type="file" data-load accept=".json,application/json"></label></div><output data-status>合成层默认关闭，原演奏保留。</output></div>';
  parent.prepend(this.root);
  for(const el of Array.from(this.root.querySelectorAll<HTMLInputElement|HTMLSelectElement>('[data-key]'))){const key=el.dataset.key!;if(el instanceof HTMLInputElement&&el.type==='number')continue;this.controls.set(key,el);el.addEventListener('input',()=>{this.read(key,el);});}
  for(const el of Array.from(this.root.querySelectorAll<HTMLInputElement>('input[data-number]')))el.addEventListener('change',()=>this.setNumber(el.dataset.number as NumericKey,Number(el.value)));
  for(const c of Array.from(this.root.querySelectorAll<HTMLCanvasElement>('canvas'))){this.graphs.set(c.dataset.graph!,c);if(c.dataset.graph==='adsr'||c.dataset.graph==='filter')this.drag(c);if(c.dataset.graph==='xy')this.bindXY(c);}
  this.status=this.root.querySelector('[data-status]')!;
  this.root.querySelector('[data-preset]')!.addEventListener('change',e=>{const key=(e.target as HTMLSelectElement).value;if(presets[key]){this.presetName=key;this.p=sanitize({...defaults,...presets[key],enabled:true,delayOn:this.p.delayOn,time:this.p.time,feedback:this.p.feedback,tone:this.p.tone,wet:this.p.wet,ping:this.p.ping,sync:this.p.sync,bpm:this.p.bpm});this.apply();}});
  this.root.querySelector('[data-gesture]')!.addEventListener('change',e=>{this.gestureKey=(e.target as HTMLSelectElement).value as GestureTarget;this.updateZones();this.status.textContent='仅在显式控制区内开始捏合才捕获手势';});
  this.root.querySelector('[data-lock]')!.addEventListener('change',e=>{this.locked=(e.target as HTMLInputElement).checked;this.updateZones();});
  this.root.querySelector('[data-act="reset"]')!.addEventListener('click',()=>{this.checkpoint();this.presetName='';this.p={...defaults};this.apply();});
  this.root.querySelector('[data-act="theme"]')!.addEventListener('click',()=>{this.setTheme(document.documentElement.dataset.alanTheme!=='dark');});
  this.root.querySelector('[data-act="test"]')!.addEventListener('click',()=>void this.audition(false));
  this.root.querySelector('[data-act="save"]')!.addEventListener('click',()=>{const u=URL.createObjectURL(new Blob([JSON.stringify(this.getProject(),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='alan-sound-patch.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});
  this.root.querySelector('[data-load]')!.addEventListener('change',async e=>{try{const f=(e.target as HTMLInputElement).files?.[0];if(!f)return;const data=JSON.parse(await f.text());if(data.patch)this.loadProject(data);else{this.p=sanitize(data);this.apply();}this.status.textContent='已读取音色';}catch{this.status.textContent='无效音色文件';}});
  this.bindExtras();this.installRack();this.installMatrix();this.installStudio();this.installGestureZones();this.installLibrary();this.installLegacyQuick();let dark=true;try{dark=localStorage.getItem('alan-ui-theme')!=='light';}catch{}this.setTheme(dark);this.apply();this.root.addEventListener('toggle',()=>{if(this.root.open)this.draw(performance.now());});
 }

 private async audition(hold:boolean,midi=69){try{await this.unlock();this.audio.setSoundDesign(this.p);const ok=this.audio.auditionSound(hold,midi);this.status.textContent=ok?(hold?'持续试听 · 松开停止':'试听已触发'):'音频尚未就绪，请再次点击试听';return ok;}catch(e){this.status.textContent='试听失败：'+String(e);return false;}}
 private master(){return document.getElementById('volume') as HTMLInputElement|null;}
 exportStudio():FullStudio{const fx:Record<string,number>={};for(const e of Array.from(this.root.querySelectorAll<HTMLInputElement>('[data-fx-key]')))fx[e.dataset.fxKey!]=Number(e.value);return {version:16,patch:{...this.p},volume:Number(this.master()?.value??68),preset:this.presetName,sound:this.getProject(),external:this.captureExternal(),fx,zones:this.captureEnabled,locked:this.locked,theme:this.root.classList.contains('sd-dark'),autoPlay:this.autoPlay};}
 private snapshot(){return this.exportStudio();}
 private checkpoint(){if(!this.restoring)this.journal.commit(this.snapshot());}
 private restoreStudio(v:FullStudio){if(!v||v.version!==16||!v.sound||!v.external||typeof v.fx!=='object'||!Number.isFinite(v.volume))throw Error('无效 V1.16 完整工程');this.restoring=true;try{this.restoreExternal(v.external);this.loadProject(v.sound);this.presetName=typeof v.preset==='string'&&Object.hasOwn(presets,v.preset)?v.preset:'';const m=this.master();if(m){m.value=String(clamp(v.volume,0,100));m.dispatchEvent(new Event('input',{bubbles:true}));}for(const e of Array.from(this.root.querySelectorAll<HTMLInputElement>('[data-fx-key]'))){const n=v.fx[e.dataset.fxKey!];if(Number.isFinite(n)){e.value=String(clamp(n,Number(e.min),Number(e.max)));e.nextElementSibling!.textContent=e.value;}}this.refreshMixer();this.captureEnabled=v.zones===true;this.locked=v.locked===true;this.autoPlay=v.autoPlay===true;this.recording=false;this.root.querySelector<HTMLInputElement>('[data-recordauto]')!.checked=false;this.root.querySelector<HTMLInputElement>('[data-playauto]')!.checked=this.autoPlay;this.root.querySelector<HTMLInputElement>('[data-gesture-zones]')!.checked=this.captureEnabled;this.root.querySelector<HTMLInputElement>('[data-lock]')!.checked=this.locked;/* UI theme is a user preference, independent of project history. */this.lost();this.updateZones();this.apply();this.status.textContent='完整工程已恢复；节拍已停止，可重新播放';}finally{this.restoring=false;}}
 private watchProject(now:number){if(this.restoring||now-this.historyAt<180||this.playing&&this.autoPlay)return;this.historyAt=now;const s=this.snapshot(),key=JSON.stringify(s);if(key!==this.candidate){this.candidate=key;this.candidateAt=now;return;}if(now-this.candidateAt>=350){this.journal.commit(s);this.syncStudio();}}
 refreshMixer(){const get=(k:string,d:number)=>Number(this.root.querySelector<HTMLInputElement>('[data-fx-key="'+k+'"]')?.value??d);this.audio.setReverbMix(get('reverb',.28));this.audio.setChorusMix(get('chorus',.18));this.audio.setDistortion(get('distortion',.12));this.audio.setSoundPhaser(get('phaser',0));this.audio.setSoundEQ(get('low',0),get('mid',0),get('high',0));this.audio.setSoundCompressor(get('threshold',-18),get('ratio',3));}
 private syncStudio(){
  const volume=Number(this.master()?.value??68);
  for(const e of Array.from(this.root.querySelectorAll<HTMLInputElement>('[data-quick]'))){
   const k=e.dataset.quick!,v=k==='volume'?volume/100:this.p[k as NumericKey];
   e.value=String(k==='cutoff'?cutoffPosition(v):v);
   const out=e.parentElement?.querySelector('output');
   if(out)out.textContent=k==='cutoff'?Math.round(v)+' Hz':k==='decay'||k==='release'||k==='attack'?Math.round(v*1000)+' ms':k==='lfoDepth'?v.toFixed(0)+' cents':Math.round(v*100)+'%';
  }
  for(const b of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-v16-preset]')))b.setAttribute('aria-pressed',String(b.dataset.v16Preset===this.presetName));
  const description=this.root.querySelector('[data-studio-desc]');
  if(description)description.textContent=this.p.enabled?'合成层已启用；亮度、衰减、余音作用于新触发的合成音符。':'原物理音色保持不变；选择预设或调整合成参数后启用合成层。';
  const select=this.root.querySelector<HTMLSelectElement>('[data-preset]');if(select)select.value=this.presetName;
  const undo=this.root.querySelector<HTMLButtonElement>('[data-studio="undo"]'),redo=this.root.querySelector<HTMLButtonElement>('[data-studio="redo"]');
  if(undo)undo.disabled=!this.journal.canUndo;if(redo)redo.disabled=!this.journal.canRedo;
  const ab=this.root.querySelector<HTMLButtonElement>('[data-studio="ab"]');if(ab){ab.disabled=!this.slots[0]||!this.slots[1];ab.textContent='A/B · '+(this.activeSlot===0?'A':'B');}
 }
 private installStudio(){
  this.root.open=true;const body=this.root.querySelector<HTMLElement>('.sd-body')!;
  const names:Record<string,[string,string]>={Pluck:['拨弦','清脆短促'],Harp:['竖琴','柔和空灵'],Guitar:['吉他','温暖自然'],Bell:['铃铛','明亮悠长'],Pad:['氛围','绵延梦幻'],Bass:['贝斯','低沉有力']};
  const quick:[string,string,string,string,number,number,number][]=[['cutoff','音色亮度','温暖柔和','明亮清脆',0,100,.1],['decay','衰减时间','短促','悠长',.005,3,.005],['release','松手余音','干净利落','慢慢消失',.005,4,.005],['wet','回声大小','原音','回声明显',0,1,.01],['attack','起音速度','清脆','缓慢',.002,2,.001],['layer','合成层厚度','轻薄','丰厚',0,1,.01],['lfoDepth','颤音深度（音分）','稳定','波动',0,100,1],['mix','合成层音量','无合成层','合成层更响',0,1,.01],['volume','总音量','轻','响',0,1,.01]];
  const top=document.createElement('div');top.className='sd-v16-top';
  top.innerHTML='<div class="sd-seg"><button data-studio="simple" aria-pressed="true">简单模式</button><button data-studio="pro" aria-pressed="false">专业模式</button></div><h4>01 选择声音</h4><div class="sd-presets">'+Object.entries(names).map(([k,v])=>'<button data-v16-preset="'+k+'" aria-pressed="false"><b>'+v[0]+'</b><small>'+v[1]+'</small></button>').join('')+'</div><div class="sd-row sd-actions"><button data-studio="listen">♪ 试听 / 按住</button><button data-studio="a">工程 A</button><button data-studio="b">工程 B</button><button data-studio="ab" disabled>A/B</button><button data-studio="undo" aria-label="撤销工程">↶</button><button data-studio="redo" aria-label="恢复工程">↷</button></div><div class="sd-row"><button data-project-save>保存完整工程</button><label>读取完整工程<input data-project-load type="file" accept=".json,application/json"></label></div><output data-studio-desc></output><h4>02 快速调音</h4>'+quick.map(([k,l,a,b,min,max,step])=>'<div class="sd-quick-row"><label class="sd-quick"><span>'+l+'</span><input data-quick="'+k+'" aria-label="'+l+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'"><output></output><small>'+a+'</small><small>'+b+'</small></label><button class="sd-param-reset" data-quick-reset="'+k+'" aria-label="恢复 '+l+'" title="恢复单个参数">↺</button></div>').join('')+'<div class="sd-row"><button data-studio="reset">恢复预设</button><button data-studio="original">恢复原音色</button></div><p class="sd-hint">物理琴弦的自然衰减与合成层 ADSR 不同。总音量作用于母线；回声大小会启用实验室延迟。</p>';
  const head=body.querySelector('.sd-head')!;head.after(top);
  const advanced=document.createElement('details');advanced.className='sd-advanced';advanced.innerHTML='<summary>专业参数 · 展开学习</summary>';body.append(advanced);
  const existing=Array.from(body.children).filter(e=>e!==head&&e!==top&&e!==advanced);
  this.visualizer=new UnifiedAudioVisualizer(document.querySelector<HTMLElement>('.stage-panel')??body,this.audio,this.unlock);
  for(const el of existing){
   if(el.matches('section')){
    const h=el.querySelector('h4'),graph=el.querySelector<HTMLCanvasElement>('canvas')?.dataset.graph;
    const d=document.createElement('details');d.className='sd-module';const title=document.createElement('summary');title.textContent=h?.textContent??'参数';d.append(title);h?.remove();d.append(el);
    if(graph&&['scope','fft','spectrogram'].includes(graph)){this.graphs.delete(graph);}else advanced.append(d);
   }else if(el.matches('[data-meter]'))el.remove();else advanced.append(el);
  }
  const select=this.root.querySelector<HTMLSelectElement>('[data-preset]')!;
  const choose=(name:string)=>{this.checkpoint();this.presetName=name;select.value=name;select.dispatchEvent(new Event('change',{bubbles:true}));};
  const action=(k:string)=>{
   if(k==='simple'||k==='pro'){advanced.open=k==='pro';top.querySelector('[data-studio="simple"]')!.setAttribute('aria-pressed',String(k==='simple'));top.querySelector('[data-studio="pro"]')!.setAttribute('aria-pressed',String(k==='pro'));return;}
   if(k==='listen'){void this.audition(false);return;}
   if(k==='a'||k==='b'){this.activeSlot=k==='a'?0:1;this.slots[this.activeSlot]=this.snapshot();this.status.textContent='已保存完整工程 '+k.toUpperCase();this.syncStudio();return;}
   if(k==='ab'){const next=1-this.activeSlot,v=this.slots[next];if(v){this.checkpoint();this.activeSlot=next;this.restoreStudio(v);this.journal.commit(this.snapshot());this.syncStudio();}return;}
   if(k==='undo'||k==='redo'){const v=k==='undo'?this.journal.undo(this.snapshot()):this.journal.redo(this.snapshot());if(v){this.restoreStudio(v);this.syncStudio();}return;}
   if(k==='reset'){if(this.presetName)choose(this.presetName);else{this.checkpoint();this.p={...defaults};this.apply();}return;}
   if(k==='original'){this.checkpoint();this.presetName='';select.value='';this.p={...defaults};this.apply();}
  };
  for(const b of Array.from(top.querySelectorAll<HTMLButtonElement>('[data-v16-preset]')))b.addEventListener('click',()=>choose(b.dataset.v16Preset!));
  for(const b of Array.from(top.querySelectorAll<HTMLButtonElement>('[data-studio]')))if(b.dataset.studio!=='listen')b.addEventListener('click',()=>action(b.dataset.studio!));
  top.querySelector('[data-project-save]')!.addEventListener('click',()=>{const u=URL.createObjectURL(new Blob([JSON.stringify(this.exportStudio(),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='alan-airharp-v16-project.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});
  top.querySelector('[data-project-load]')!.addEventListener('change',async e=>{try{const f=(e.target as HTMLInputElement).files?.[0];if(!f)return;this.checkpoint();this.restoreStudio(JSON.parse(await f.text()));this.journal.commit(this.snapshot());this.syncStudio();}catch(err){this.status.textContent='工程读取失败：'+String(err);}});
  const listen=top.querySelector<HTMLButtonElement>('[data-studio=listen]')!;listen.title='点击试听，按住持续试听（合成层）';let pressed=false,serial=0;
  listen.addEventListener('pointerdown',e=>{if(e.button!==0)return;pressed=true;const token=++serial;listen.setPointerCapture(e.pointerId);void this.audition(true).then(()=>{if(!pressed||token!==serial)this.audio.stopSoundAudition();});});
  const release=()=>{pressed=false;this.audio.stopSoundAudition();};for(const event of ['pointerup','pointercancel','lostpointercapture'])listen.addEventListener(event,release);
  listen.addEventListener('click',e=>{if(e.detail===0)action('listen');});window.addEventListener('blur',release);document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});
  const edit=(e:HTMLInputElement)=>{const k=e.dataset.quick!,v=Number(e.value);if(k==='volume'){const m=this.master();if(m){m.value=String(Math.round(v*100));m.dispatchEvent(new Event('input',{bubbles:true}));}this.syncStudio();return;}if(k==='wet'){this.p=sanitize({...this.p,delayOn:true,wet:v});}else{this.p=sanitize({...this.p,enabled:true,[k]:k==='cutoff'?cutoffFromPosition(v):v});}this.recordKey(k);this.apply();};
  for(const e of Array.from(top.querySelectorAll<HTMLInputElement>('[data-quick]')))e.addEventListener('input',()=>edit(e));
  for(const b of Array.from(top.querySelectorAll<HTMLButtonElement>('[data-quick-reset]')))b.addEventListener('click',()=>{this.checkpoint();const k=b.dataset.quickReset!;const base=sanitize({...defaults,...presets[this.presetName]});if(k==='volume'){const m=this.master();if(m){m.value='68';m.dispatchEvent(new Event('input',{bubbles:true}));}}else{this.p=sanitize({...this.p,[k]:base[k as NumericKey]});}this.apply();});
  this.root.addEventListener('pointerdown',e=>{const t=e.target;if(t instanceof Element&&t.closest('[data-quick],[data-key],[data-number],[data-graph=adsr],[data-graph=filter],[data-graph=xy],[data-mod-depth],[data-rack-param],[data-fx-key]'))this.checkpoint();});
  this.root.addEventListener('keydown',e=>{const t=e.target;if(t instanceof HTMLInputElement&&(t.matches('[data-quick],[data-key],[data-number]'))&&!e.repeat)this.checkpoint();});
  select.addEventListener('change',()=>{this.presetName=select.value;this.syncStudio();});
  this.master()?.addEventListener('input',()=>this.syncStudio());
  advanced.addEventListener('toggle',()=>{top.querySelector('[data-studio="simple"]')!.setAttribute('aria-pressed',String(!advanced.open));top.querySelector('[data-studio="pro"]')!.setAttribute('aria-pressed',String(advanced.open));});
  const layout=document.querySelector<HTMLElement>('.layout'),panel=document.querySelector<HTMLElement>('.control-panel');
  if(layout&&panel){
   layout.classList.add('sd-layout');const grip=document.createElement('div');grip.className='sd-splitter';grip.tabIndex=0;grip.setAttribute('role','separator');grip.setAttribute('aria-label','调整舞台宽度');grip.setAttribute('aria-orientation','vertical');grip.setAttribute('aria-valuemin','40');grip.setAttribute('aria-valuemax','70');panel.before(grip);let ratio=60;
   const resize=(r:number)=>{ratio=clamp(r,40,70);layout.style.setProperty('--sd-split',ratio+'%');grip.setAttribute('aria-valuenow',String(Math.round(ratio)));};resize(60);
   grip.addEventListener('pointerdown',e=>grip.setPointerCapture(e.pointerId));grip.addEventListener('pointermove',e=>{if(grip.hasPointerCapture(e.pointerId)){const r=layout.getBoundingClientRect();resize(100*(e.clientX-r.left)/r.width);}});
   grip.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();resize(ratio+(e.key==='ArrowLeft'?-2:2));}});
  }
 }



 private installLegacyQuick(){
  const box=document.createElement('section');box.className='sd-library';box.innerHTML='<h4>原演奏引擎与全局空间</h4><small>独立于合成层 ADSR 与滤波器。</small>';
  const rows:[string,string,string,string][]=[['string-tension','琴弦张力','柔软','紧绷'],['sensitivity','琴弦拨弦灵敏度','轻微','灵敏'],['sustain','原引擎延音','短','长'],['reverb','混响强度','干净','空间感'],['chorus','合唱厚度','单薄','丰富']];
  for(const [id,label,lo,hi] of rows){const legacy=document.getElementById(id);if(!(legacy instanceof HTMLInputElement))continue;
   const row=document.createElement('div');row.className='sd-quick-row';row.innerHTML='<label class="sd-quick"><span>'+label+'</span><input data-legacy-quick="'+id+'" type="range" min="'+legacy.min+'" max="'+legacy.max+'" step="'+(legacy.step||'1')+'"><output></output><small>'+lo+'</small><small>'+hi+'</small></label><button class="sd-param-reset" title="恢复 '+label+'">↺</button>';
   const q=row.querySelector<HTMLInputElement>('input')!,o=row.querySelector('output')!,initial=legacy.defaultValue;const sync=()=>{q.value=legacy.value;o.textContent=legacy.value+'%';};
   const change=(v:string)=>{legacy.value=v;legacy.dispatchEvent(new Event('input',{bubbles:true}));sync();};q.addEventListener('pointerdown',()=>this.checkpoint());q.addEventListener('input',()=>change(q.value));legacy.addEventListener('input',sync);row.querySelector('button')!.addEventListener('click',()=>{this.checkpoint();change(initial);});
   // Material presets assign physical ranges programmatically; keep their mirrors updated.
   document.getElementById('string-material')?.addEventListener('change',sync);
   this.root.addEventListener('toggle',sync);sync();box.append(row);
  }
  this.root.querySelector('.sd-library')?.before(box);
 }

 private setTheme(dark:boolean){
  document.documentElement.dataset.alanTheme=dark?'dark':'light';
  this.root.classList.toggle('sd-dark',dark);
  for(const el of Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-alan-theme], button[data-act="theme"]'))){el.textContent=dark?'☀ 亮调':'☾ 暗调';el.setAttribute('aria-label',dark?'切换亮调':'切换暗调');}
  try{localStorage.setItem('alan-ui-theme',dark?'dark':'light');}catch{}
 }
 private installLibrary(){
  type Saved={id:string;name:string;favorite:boolean;sound:SoundProject;fx:Record<string,number>;physical:Record<string,string>};
  const key='alan-sound-library-v17',physicalIds=['instrument','string-tension','damping','elasticity','sensitivity','sustain','filter','cutoff','resonance','delay','eq','compression'];
  let items:Saved[]=[],recent='';let notice='';
  const parse=(raw:unknown):Saved[]=>{
   if(!Array.isArray(raw))throw Error('无效音色库');
   return raw.slice(0,200).map((v:unknown)=>{
    if(!v||typeof v!=='object')throw Error('无效音色');
    const s=v as Partial<Saved>;if(typeof s.id!=='string'||typeof s.name!=='string'||!s.name.trim()||!s.sound||!s.sound.patch)throw Error('无效音色');
    const fx:Record<string,number>={},physical:Record<string,string>={};
    for(const el of Array.from(this.root.querySelectorAll<HTMLInputElement>('[data-fx-key]'))){const k=el.dataset.fxKey!,n=s.fx?.[k];if(typeof n==='number'&&Number.isFinite(n))fx[k]=clamp(n,Number(el.min),Number(el.max));}
    for(const k of physicalIds){const el=document.getElementById(k),v=s.physical?.[k];if(typeof v!=='string')continue;if(el instanceof HTMLSelectElement&&Array.from(el.options).some(o=>o.value===v))physical[k]=v;else if(el instanceof HTMLInputElement&&v.trim()&&Number.isFinite(Number(v)))physical[k]=String(clamp(Number(v),Number(el.min),Number(el.max)));}
    return {id:s.id.slice(0,100),name:s.name.trim().slice(0,80),favorite:s.favorite===true,sound:sanitizeProject(s.sound),fx,physical};
   }).filter((v,i,a)=>a.findIndex(x=>x.id===v.id)===i);
  };
  try{const raw=JSON.parse(localStorage.getItem(key)||'null');if(raw){items=parse(raw.items);recent=typeof raw.recent==='string'?raw.recent:'';}}catch{notice='本地音色库读取失败，请导入备份。';}
  const section=document.createElement('section');section.className='sd-library';section.innerHTML='<h4>我的音色库</h4><small>保存合成音色、调制、效果链及全局物理参数。轨道应用仅复制合成音色。</small><div class="sd-row"><input data-lib-name maxlength="80" placeholder="输入音色名称" aria-label="音色名称"><button data-lib="save">保存当前音色</button></div><div class="sd-row"><select data-lib-select aria-label="我的音色"></select><select data-lib-scope aria-label="应用范围"><option value="global">全部演奏（全局）</option>'+Array.from({length:TRACK_COUNT},(_,i)=>'<option value="'+i+'">节拍轨道 '+(i+1)+'</option>').join('')+'<option value="track">当前节拍轨道</option><option value="node">当前节奏节点</option><option value="string">选中琴弦</option><option value="left">左手拨弦</option><option value="right">右手演奏</option></select></div><div class="sd-row"><button data-lib="apply">应用</button><button data-lib="listen">应用并试听</button><button data-lib="rename">重命名</button><button data-lib="copy">复制</button><button data-lib="favorite">收藏</button><button data-lib="delete">删除</button></div><div class="sd-row"><button data-lib="export">备份 JSON</button><label>导入 JSON<input data-lib-import type="file" accept=".json,application/json"></label></div><output data-lib-status></output>';
  this.root.querySelector('.sd-v16-top')!.append(section);
  const list=section.querySelector<HTMLSelectElement>('[data-lib-select]')!,name=section.querySelector<HTMLInputElement>('[data-lib-name]')!,scope=section.querySelector<HTMLSelectElement>('[data-lib-scope]')!,out=section.querySelector<HTMLOutputElement>('[data-lib-status]')!;
  const say=(t:string)=>{out.textContent=t;};
  const render=(id=recent)=>{list.replaceChildren();const empty=document.createElement('option');empty.value='';empty.textContent='选择个人音色';list.append(empty);for(const v of [...items].sort((a,b)=>Number(b.favorite)-Number(a.favorite))){const o=document.createElement('option');o.value=v.id;o.textContent=(v.favorite?'★ ':'')+v.name;list.append(o);}list.value=items.some(v=>v.id===id)?id:'';};
  const persist=()=>{try{localStorage.setItem(key,JSON.stringify({version:17,items,recent}));return true;}catch{say('本地保存失败，请立即导出备份。');return false;}};
  const selected=()=>items.find(v=>v.id===list.value);
  const newId=()=>crypto.randomUUID?.()??Date.now().toString(36)+Math.random().toString(36).slice(2);
  const make=(n:string):Saved=>{const physical:Record<string,string>={};for(const k of physicalIds){const el=document.getElementById(k) as HTMLInputElement|HTMLSelectElement|null;if(el)physical[k]=el.value;}return {id:newId(),name:n,favorite:false,sound:this.getProject(),fx:this.exportStudio().fx,physical};};
  const apply=(v:Saved)=>{this.checkpoint();if(scope.value==='global'){for(const [k,val] of Object.entries(v.physical)){const el=document.getElementById(k) as HTMLInputElement|HTMLSelectElement|null;if(el){el.value=val;el.dispatchEvent(new Event(el instanceof HTMLSelectElement?'change':'input',{bubbles:true}));}}this.loadProject(v.sound);for(const el of Array.from(this.root.querySelectorAll<HTMLInputElement>('[data-fx-key]'))){const n=v.fx[el.dataset.fxKey!];if(Number.isFinite(n)){el.value=String(n);el.dispatchEvent(new Event('input',{bubbles:true}));}}this.presetName='';this.apply();}else if(/^[0-9]$/.test(scope.value)){this.tracks[Number(scope.value)]=sanitize(v.sound.patch);this.syncTracks();}else if(!this.applyExternalPatch(scope.value,sanitize(v.sound.patch))){say('请先选择琴弦或节奏节点');return;}recent=v.id;const ok=persist();render(v.id);if(ok)say('已应用：'+v.name);};
  list.addEventListener('change',()=>{const v=selected();if(v)name.value=v.name;});
  section.addEventListener('click',e=>{const btn=(e.target as Element).closest<HTMLButtonElement>('[data-lib]');if(!btn)return;const act=btn.dataset.lib!,v=selected(),n=name.value.trim().slice(0,80);
   if(act==='save'){if(!n){say('请输入音色名称');return;}if(items.length>=200){say('音色库已满，请备份或删除');return;}const x=make(n);items.push(x);recent=x.id;render();if(persist())say('已保存：'+n);return;}
   if(act==='export'){const url=URL.createObjectURL(new Blob([JSON.stringify({version:17,items,recent},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='alan-sound-library-v17.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;}
   if(!v){say('请先选择一个音色');return;}
   if(act==='apply'||act==='listen'){apply(v);if(act==='listen'){if(scope.value==='global')void this.audition(false);else if(['0','1','2'].includes(scope.value))void this.unlock().then(()=>this.audio.auditionTrack(Number(scope.value))).catch(()=>say('试听失败'));}return;}
   if(act==='rename'){if(!n){say('请输入新名称');return;}v.name=n;}
   if(act==='copy'){if(items.length>=200){say('音色库已满');return;}const x={...structuredClone(v),id:newId(),name:(v.name+' 副本').slice(0,80)};items.push(x);recent=x.id;}
   if(act==='favorite')v.favorite=!v.favorite;
   if(act==='delete'){if(!window.confirm('删除音色「'+v.name+'」？'))return;items=items.filter(x=>x.id!==v.id);if(recent===v.id)recent='';}
   render(act==='copy'?recent:v.id);if(persist())say('音色库已更新');
  });
  section.querySelector<HTMLInputElement>('[data-lib-import]')!.addEventListener('change',async e=>{const input=e.target as HTMLInputElement;try{const file=input.files?.[0];if(!file)return;if(file.size>5_000_000)throw Error('文件过大');const raw=JSON.parse(await file.text());let incoming:Saved[];if(raw?.version===17&&Array.isArray(raw.items))incoming=parse(raw.items);else if(raw?.patch&&typeof raw.patch==='object')incoming=[{id:newId(),name:file.name.replace(/\.json$/i,'').slice(0,80),favorite:false,sound:sanitizeProject(raw),fx:{},physical:{}}];else if(raw&&typeof raw.wave==='string')incoming=[{id:newId(),name:file.name.slice(0,80),favorite:false,sound:sanitizeProject({patch:raw}),fx:{},physical:{}}];else throw Error('不支持的音色 JSON');if(items.length+incoming.length>200)throw Error('超过 200 个音色');items.push(...incoming.map(v=>({...v,id:newId()})));recent=items.at(-1)?.id??'';render();if(persist())say('已导入 '+incoming.length+' 个音色');}catch(err){say('导入失败：'+String(err));}finally{input.value='';}});
  render();if(notice)say(notice);
  const top=document.querySelector('.top-actions');if(top){const toggle=document.createElement('button');toggle.className='button alan-theme';toggle.dataset.alanTheme='';toggle.addEventListener('click',()=>this.setTheme(document.documentElement.dataset.alanTheme!=='dark'));top.prepend(toggle);}
 }

 private section(title:string,graph:string,body:string){return '<section><h4>'+title+'</h4><canvas width="320" height="'+(graph==='delay'||graph==='spectrogram'?150:100)+'" data-graph="'+graph+'"></canvas>'+body+'</section>';}
 private select(key:keyof Patch,options:string[]){return '<label>'+key+' <select data-key="'+key+'">'+options.map(v=>'<option value="'+v+'">'+esc(v)+'</option>').join('')+'</select></label>';}
 private fields(keys:NumericKey[]){return keys.map(k=>{const b=bounds[k]!;return '<label class="sd-field"><span>'+labels[k]+'</span><input type="range" data-key="'+k+'" aria-label="'+labels[k]+'" min="'+b[0]+'" max="'+b[1]+'" step="'+b[2]+'"><input type="number" data-number="'+k+'" aria-label="'+labels[k]+' 数值" min="'+b[0]+'" max="'+b[1]+'" step="'+b[2]+'"></label>';}).join('');}
 private read(key:string,el:HTMLInputElement|HTMLSelectElement){const value=el instanceof HTMLInputElement&&el.type==='checkbox'?el.checked:bounds[key as keyof Patch]?Number(el.value):el.value;this.p=sanitize({...this.p,[key]:value});this.recordKey(key);this.apply();}
 private setNumber(key:NumericKey,value:number){this.p=sanitize({...this.p,[key]:value});this.recordKey(key);this.apply();}
 private apply(persist=true){this.audio.setSoundDesign(this.p);this.lastMod=0;for(const [k,el] of this.controls){const v=this.p[k as keyof Patch];if(el instanceof HTMLInputElement&&el.type==='checkbox')el.checked=Boolean(v);else el.value=String(v);}for(const el of Array.from(this.root.querySelectorAll<HTMLInputElement>('[data-number]')))el.value=String(this.p[el.dataset.number as NumericKey]);this.syncStudio();if(persist)try{localStorage.setItem('alan-airharp-v15-patch',JSON.stringify(this.p));}catch{}}
 setBpm(bpm:number){if(this.rackBpm!==bpm){this.rackBpm=bpm;this.audio.setTrackEffects(this.trackFx,bpm);}if(this.p.bpm!==bpm&&this.p.sync!=='free'){this.p=sanitize({...this.p,bpm});this.apply(false);}}
 private installGestureZones(){
  const left=this.root.querySelector<HTMLSelectElement>('[data-gesture]')!,row=left.closest('.sd-row')!;
  const right=document.createElement('label');right.innerHTML='右手控制区 <select data-gesture-right>'+left.innerHTML+'</select>';row.append(right);
  const rs=right.querySelector('select')!;rs.addEventListener('change',()=>{this.rightGesture=rs.value as GestureTarget;this.updateZones();});
  const enable=document.createElement('label');enable.innerHTML='<input type="checkbox" data-gesture-zones> 显示舞台手势控制区（默认关闭）';row.before(enable);enable.querySelector('input')!.addEventListener('change',e=>{this.captureEnabled=(e.target as HTMLInputElement).checked;this.updateZones();});
  const help=document.createElement('small');help.textContent='在彩色控制区内先张开手指、再捏合并上下移动。离开控制区或松手停止调整，未捕获的手仍可拨弦。';row.after(help);
  const stage=document.getElementById('stage-wrap');if(!stage)return;
  for(const side of ['left','right'] as const){const z=controlZone(side),el=document.createElement('div');el.className='sd-hand-zone';el.hidden=true;el.dataset.side=side;el.style.left=z.x*100+'%';el.style.top=z.y*100+'%';el.style.width=z.w*100+'%';el.style.height=z.h*100+'%';el.innerHTML='<b></b><i hidden></i>';stage.append(el);this.zones.set(side,el);}
  document.addEventListener('visibilitychange',()=>{if(document.hidden)this.lost();});window.addEventListener('blur',()=>this.lost());this.updateZones();
 }
 private updateZones(){for(const side of ['left','right'] as const){const el=this.zones.get(side),k=side==='left'?this.gestureKey:this.rightGesture;if(!el)continue;el.hidden=!this.captureEnabled||this.locked||k==='off';el.querySelector('b')!.textContent=(side==='left'?'左手':'右手')+' · '+(k==='off'?'关闭':labels[k]);}}
 captureHands(points:GesturePoint[],now:number){const reserved=new Set<HandSide>();const changes:Partial<Patch>={};
  for(const side of ['left','right'] as const){const point=points.find(p=>p.id===side),el=this.zones.get(side),dot=el?.querySelector<HTMLElement>('i');if(!point){delete this.handMod[side];this.capture[side].reset();if(dot)dot.hidden=true;el?.classList.remove('captured');continue;}
   const key=side==='left'?this.gestureKey:this.rightGesture,b=key==='off'?[0,1,1]:bounds[key]!,value=key==='off'?0:this.p[key];
   const state=this.capture[side].update(point,now,key,value,b[0],b[1],this.captureEnabled&&!this.locked);
   if(state.active)this.handMod[side]=clamp(1-2*point.y,-1,1);else delete this.handMod[side];if(state.reserved)reserved.add(side);if(state.started)this.checkpoint();
   if(state.active&&state.target&&state.target!=='off'&&state.value!==undefined)Object.assign(changes,{[state.target]:state.value});
   if(dot&&el){const z=controlZone(side);dot.hidden=el.hidden||!state.inside;dot.style.left=(point.x-z.x)/z.w*100+'%';dot.style.top=(point.y-z.y)/z.h*100+'%';el.classList.toggle('captured',state.active);}
  }
  if(Object.keys(changes).length){const keys=Object.keys(changes);this.p=sanitize({...this.p,...changes,...(keys.includes('wet')||keys.includes('feedback')?{delayOn:true}:{}),...(keys.some(k=>['cutoff','q','mix','detune'].includes(k))?{enabled:true}:{})});for(const k of keys)this.recordKey(k);this.apply();}
  return reserved;
 }
 lost(){this.handMod={};for(const side of ['left','right'] as const){this.capture[side].reset();const el=this.zones.get(side);if(el){el.classList.remove('captured');el.querySelector<HTMLElement>('i')!.hidden=true;}}}
 private bindXY(c:HTMLCanvasElement){c.tabIndex=0;c.setAttribute('aria-label','XY 音色控制，左右调整亮度，上下调整回声');const set=(x:number,y:number)=>{this.p=sanitize({...this.p,enabled:true,delayOn:true,cutoff:cutoffFromPosition(x*100),wet:y});this.recordKey('cutoff');this.recordKey('wet');this.apply();};const move=(e:PointerEvent)=>{const r=c.getBoundingClientRect();set(clamp((e.clientX-r.left)/r.width,0,1),clamp(1-(e.clientY-r.top)/r.height,0,1));};c.addEventListener('pointerdown',e=>{c.setPointerCapture(e.pointerId);move(e);});c.addEventListener('pointermove',e=>{if(c.hasPointerCapture(e.pointerId))move(e);});c.addEventListener('keydown',e=>{const dx=e.key==='ArrowRight'?.03:e.key==='ArrowLeft'?-.03:0,dy=e.key==='ArrowUp'?.03:e.key==='ArrowDown'?-.03:0;if(!dx&&!dy)return;e.preventDefault();this.checkpoint();set(clamp(cutoffPosition(this.p.cutoff)/100+dx,0,1),clamp(this.p.wet+dy,0,1));});}
 private envelopeHandles(p:Patch){const hold=.25,total=p.attack+p.decay+hold+p.release;return {total,hold:p.attack+p.decay+hold,points:[{key:'attack' as const,x:p.attack/total,y:0},{key:'decay' as const,x:(p.attack+p.decay)/total,y:1-p.sustain},{key:'sustain' as const,x:(p.attack+p.decay+hold)/total,y:1-p.sustain},{key:'release' as const,x:1,y:1}]};}
 private drag(c:HTMLCanvasElement){
  let grip:{key:NumericKey;startX:number;start:Patch;total:number}|null=null;
  const coords=(e:PointerEvent)=>{const r=c.getBoundingClientRect();return {x:clamp((e.clientX-r.left)/r.width,0,1),y:clamp((e.clientY-r.top)/r.height,0,1)};};
  const move=(e:PointerEvent)=>{const {x,y}=coords(e);if(c.dataset.graph==='filter'){this.p=sanitize({...this.p,cutoff:cutoffFromPosition(100*x),q:.1+11.9*(1-y)});this.recordKey('cutoff');this.apply();return;}if(!grip)return;const dt=(x-grip.startX)*grip.total,k=grip.key,start=grip.start;if(k==='attack'||k==='release')this.setNumber(k,start[k]+dt);else if(k==='decay'){this.p=sanitize({...this.p,decay:start.decay+dt,sustain:1-y});this.apply();}else this.setNumber('sustain',1-y);};
  c.addEventListener('pointerdown',e=>{const {x,y}=coords(e);if(c.dataset.graph==='adsr'){const h=this.envelopeHandles(this.p),p=[...h.points].sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];grip={key:p.key,startX:x,start:{...this.p},total:h.total};}c.setPointerCapture(e.pointerId);if(c.dataset.graph==='filter')move(e);});
  c.addEventListener('pointermove',e=>{if(c.hasPointerCapture(e.pointerId))move(e);});for(const event of ['pointerup','pointercancel','lostpointercapture'])c.addEventListener(event,()=>{grip=null;});
 }


 private rackNames:Record<FxKind,string>={eq:'EQ · 亮度',distortion:'Distortion · 失真',compressor:'Compressor · 压缩',delay:'Delay · 回声',reverb:'Reverb · 混响',chorus:'Chorus · 合唱',phaser:'Phaser · 移相'};
 private installRack(){
  const section=document.createElement('section');section.innerHTML='<h4>独立轨道效果链 · 真正 DSP 插入</h4><div class="sd-row"><label>轨道 <select data-rack-track>'+Array.from({length:TRACK_COUNT},(_,i)=>'<option value="'+i+'">'+(i+1)+'</option>').join('')+'</select></label><button data-rack-audition>试听此轨</button><button data-rack-reset>清空效果</button></div><small>从上到下处理；拖动或 ↑ ↓ 排序，勾选启用；切换时交叉淡入淡出。所有轨最后仍经过原全局混音。</small><div data-rack-items></div><output data-rack-meter>等待声音</output>';
  this.root.querySelector('.sd-body')!.append(section);section.querySelector('[data-rack-track]')!.addEventListener('change',e=>{this.rackTrack=Number((e.target as HTMLSelectElement).value);this.renderRack();});
  section.querySelector('[data-rack-reset]')!.addEventListener('click',()=>{this.trackFx[this.rackTrack]=sanitizeTrackFx(null);this.applyRack();this.renderRack();});
  section.querySelector('[data-rack-audition]')!.addEventListener('click',()=>void this.unlock().then(()=>{if(!this.audio.auditionTrack(this.rackTrack))this.status.textContent='音频未就绪，请再次试听';}).catch(e=>this.status.textContent=String(e)));this.renderRack();
 }
 private applyRack(){this.audio.setTrackEffects(this.trackFx,this.rackBpm);}
 private renderRack(){
  const root=this.root.querySelector<HTMLElement>('[data-rack-items]');if(!root)return;const p=this.trackFx[this.rackTrack];
  const params:Record<FxKind,FxNumber[]>={eq:['eq'],distortion:['drive'],compressor:['threshold','ratio'],delay:['delayTime','feedback','delayWet'],reverb:['reverbWet'],chorus:['chorusWet'],phaser:['phaserWet']};
  const labels:Record<FxNumber,string>={gain:'轨道音量',eq:'高频 dB',drive:'失真量',threshold:'阈值 dB',ratio:'压缩比',delayTime:'秒',feedback:'反馈',delayWet:'回声',reverbWet:'混响',chorusWet:'合唱',phaserWet:'移相'};
  const field=(k:FxNumber)=>{const b=fxBounds[k];return '<label class="sd-field"><span>'+labels[k]+'</span><input aria-label="'+labels[k]+'" type="range" data-rack-param="'+k+'" min="'+b[0]+'" max="'+b[1]+'" step="'+b[2]+'" value="'+p[k]+'"><output>'+p[k]+'</output></label>';};
  root.innerHTML=field('gain')+p.order.map(k=>'<div class="sd-rack-item" data-rack-item="'+k+'" draggable="true"><div class="sd-row"><label><input type="checkbox" data-rack-enable="'+k+'" '+(p.enabled.includes(k)?'checked':'')+'> '+this.rackNames[k]+'</label><button data-rack-up="'+k+'" aria-label="上移 '+k+'">↑</button><button data-rack-down="'+k+'" aria-label="下移 '+k+'">↓</button></div>'+params[k].map(field).join('')+'<details><summary>专属可视化</summary><canvas width="320" height="135" data-track="true" data-fx-visual="'+k+'"></canvas><small></small></details>'+(k==='delay'?'<label>同步 <select data-rack-sync>'+['free','4n','8n','8d','8t','16n'].map(v=>'<option '+(p.sync===v?'selected':'')+'>'+v+'</option>').join('')+'</select></label>':'')+'</div>').join('');
  for(const e of Array.from(root.querySelectorAll<HTMLInputElement>('[data-rack-param]')))e.addEventListener('input',()=>{const k=e.dataset.rackParam as FxNumber;this.trackFx[this.rackTrack]=sanitizeTrackFx({...this.trackFx[this.rackTrack],[k]:Number(e.value)});e.nextElementSibling!.textContent=String(this.trackFx[this.rackTrack][k]);this.applyRack();});
  for(const e of Array.from(root.querySelectorAll<HTMLInputElement>('[data-rack-enable]')))e.addEventListener('change',()=>{const k=e.dataset.rackEnable as FxKind,prev=this.trackFx[this.rackTrack];this.trackFx[this.rackTrack]=sanitizeTrackFx({...prev,enabled:e.checked?[...prev.enabled,k]:prev.enabled.filter(x=>x!==k)});this.applyRack();});
  root.querySelector<HTMLSelectElement>('[data-rack-sync]')!.addEventListener('change',e=>{this.trackFx[this.rackTrack]=sanitizeTrackFx({...this.trackFx[this.rackTrack],sync:(e.target as HTMLSelectElement).value});this.applyRack();});
  const reorder=(k:FxKind,d:number)=>{this.trackFx[this.rackTrack]=moveFx(this.trackFx[this.rackTrack],k,d);this.applyRack();this.renderRack();};
  for(const e of Array.from(root.querySelectorAll<HTMLButtonElement>('[data-rack-up]')))e.addEventListener('click',()=>reorder(e.dataset.rackUp as FxKind,-1));
  for(const e of Array.from(root.querySelectorAll<HTMLButtonElement>('[data-rack-down]')))e.addEventListener('click',()=>reorder(e.dataset.rackDown as FxKind,1));
  let dragged:FxKind|null=null;for(const e of Array.from(root.querySelectorAll<HTMLElement>('[data-rack-item]'))){e.addEventListener('dragstart',ev=>{dragged=e.dataset.rackItem as FxKind;ev.dataTransfer?.setData('text/plain',dragged);});e.addEventListener('dragover',ev=>ev.preventDefault());e.addEventListener('drop',ev=>{ev.preventDefault();const dest=e.dataset.rackItem as FxKind,order=this.trackFx[this.rackTrack].order;if(dragged&&fxKinds.includes(dragged))reorder(dragged,order.indexOf(dest)-order.indexOf(dragged));dragged=null;});}
 }

 private installMatrix(){const section=document.createElement('section');section.innerHTML='<h4>调制矩阵 · Modulation Matrix</h4><small>拖动来源到目标，或选择来源与目标后添加。深度可正可负；不会改写基础参数。仅对已启用的合成层／延迟生效。</small><div class="sd-matrix" data-matrix></div>';this.root.querySelector('.sd-body')!.append(section);this.renderMatrix();}
 private renderMatrix(){const root=this.root.querySelector<HTMLElement>('[data-matrix]');if(!root)return;const names:Record<ModSource,string>={lfo:'LFO 周期',envelope:'ADSR 包络',xyX:'XY 亮度',xyY:'XY 回声',left:'左手控制区',right:'右手控制区',rhythm:'节拍相位'};
  root.innerHTML='<div class="sd-matrix-grid"><div><b>来源</b>'+modSources.map(k=>'<button draggable="true" data-mod-source="'+k+'">'+names[k]+'</button>').join('')+'</div><div><b>目标</b>'+modTargets.map(k=>'<button data-mod-target="'+k+'">'+labels[k]+'</button>').join('')+'</div></div><div class="sd-row"><select data-mod-from aria-label="调制来源">'+modSources.map(k=>'<option value="'+k+'">'+names[k]+'</option>').join('')+'</select><select data-mod-to aria-label="调制目标">'+modTargets.map(k=>'<option value="'+k+'">'+labels[k]+'</option>').join('')+'</select><button data-mod-add>＋ 添加</button></div><div data-mod-routes>'+this.routes.map((r,i)=>'<div class="sd-mod-route"><span>'+names[r.source]+' → '+labels[r.target]+'</span><input data-mod-depth="'+i+'" aria-label="调制深度" type="range" min="-1" max="1" step=".01" value="'+r.depth+'"><output>'+Math.round(r.depth*100)+'%</output><button data-mod-remove="'+i+'">×</button></div>').join('')+'</div><output data-mod-live>等待音频时钟</output>';
  const from=root.querySelector<HTMLSelectElement>('[data-mod-from]')!,to=root.querySelector<HTMLSelectElement>('[data-mod-to]')!;
  const add=(source:ModSource,target:ModTarget)=>{this.checkpoint();this.routes=sanitizeRoutes([...this.routes,{source,target,depth:.25}]);this.renderMatrix();};
  for(const e of Array.from(root.querySelectorAll<HTMLButtonElement>('[data-mod-source]'))){e.addEventListener('click',()=>{from.value=e.dataset.modSource!;});e.addEventListener('dragstart',ev=>ev.dataTransfer?.setData('text/plain',e.dataset.modSource!));}
  for(const e of Array.from(root.querySelectorAll<HTMLButtonElement>('[data-mod-target]'))){e.addEventListener('click',()=>{to.value=e.dataset.modTarget!;});e.addEventListener('dragover',ev=>ev.preventDefault());e.addEventListener('drop',ev=>{ev.preventDefault();const source=ev.dataTransfer?.getData('text/plain') as ModSource;if(modSources.includes(source))add(source,e.dataset.modTarget as ModTarget);});}
  root.querySelector('[data-mod-add]')!.addEventListener('click',()=>add(from.value as ModSource,to.value as ModTarget));
  for(const e of Array.from(root.querySelectorAll<HTMLInputElement>('[data-mod-depth]')))e.addEventListener('input',()=>{const i=Number(e.dataset.modDepth);this.routes[i].depth=Number(e.value);e.nextElementSibling!.textContent=Math.round(Number(e.value)*100)+'%';});
  for(const e of Array.from(root.querySelectorAll<HTMLButtonElement>('[data-mod-remove]')))e.addEventListener('click',()=>{this.checkpoint();this.routes.splice(Number(e.dataset.modRemove),1);this.renderMatrix();});
 }
 private updateMod(now:number){if(now-this.lastMod<33)return;this.lastMod=now;if(!this.routes.length){if(this.playing&&this.autoPlay&&!this.recording&&this.automation.length){const effective=this.automationBase();this.audio.setSoundDesign(effective);this.modApplied=true;const out=this.root.querySelector<HTMLElement>('[data-mod-live]');if(out?.getClientRects().length)out.textContent='自动化有效值（基础值不变） · '+[...new Set(this.automation.map(a=>a.key))].map(k=>labels[k]+' '+effective[k].toFixed(k==='cutoff'?0:2)).join(' / ');}else if(this.modApplied){this.audio.setSoundDesign(this.p);this.modApplied=false;}return;}const clock=this.audio.modulationClock;if(clock===null)return;const p=this.automationBase(),values:Partial<Record<ModSource,number>>={lfo:Math.sin(clock*2*Math.PI*p.lfoRate),envelope:this.audio.modulationEnvelope,xyX:cutoffPosition(p.cutoff)/50-1,xyY:p.wet*2-1,rhythm:this.playing?Math.sin(this.phase*2*Math.PI):0,...this.handMod};const effective=modulation(p,this.routes,values);this.audio.setSoundDesign(effective);this.modApplied=true;const out=this.root.querySelector<HTMLElement>('[data-mod-live]');if(out?.getClientRects().length)out.textContent='实时有效值（基础值不变） · '+[...new Set(this.routes.map(r=>r.target))].map(k=>labels[k]+' '+effective[k].toFixed(k==='cutoff'?0:2)).join(' / ');}
 private renderFxVisuals(now:number){if(document.hidden||!this.root.open||now-this.lastFxFrame<80)return;this.lastFxFrame=now;for(const c of Array.from(this.root.querySelectorAll<HTMLCanvasElement>('[data-fx-visual]'))){if(!c.getClientRects().length)continue;const k=c.dataset.fxVisual as FxKind,track=c.dataset.track==='true',p=this.trackFx[this.rackTrack];let v:FxVisual;if(track){const sample=this.audio.getTrackEffectSamples(this.rackTrack,k);v={amount:k==='distortion'?p.drive*.8:k==='reverb'?p.reverbWet:k==='chorus'?p.chorusWet:k==='phaser'?p.phaserWet:k==='delay'?p.delayWet:1,eq:p.eq,threshold:p.threshold,ratio:p.ratio,time:p.sync==='free'?p.delayTime:60/this.rackBpm*({'4n':1,'8n':.5,'8d':.75,'8t':1/3,'16n':.25}[p.sync]),feedback:p.feedback,enabled:p.enabled.includes(k),...sample};}else{const get=(key:string,fallback:number)=>Number(this.root.querySelector<HTMLInputElement>('[data-fx-key="'+key+'"]')?.value??fallback);const patch=this.p,sample=this.audio.getGlobalEffectSamples(k),legacy=Number((document.getElementById('delay') as HTMLInputElement|null)?.value??22)/100;v={amount:k==='delay'?(patch.delayOn?patch.wet:legacy):get(k,0),enabled:true,eq:get('high',0)-get('low',0),threshold:get('threshold',-18),ratio:get('ratio',3),time:patch.delayOn?delaySeconds(patch):.28,feedback:patch.delayOn?patch.feedback:.32,...sample,reduction:k==='compressor'?this.audio.compressorReduction:undefined};}drawFx(c,k,v);const out=c.nextElementSibling;if(out)out.textContent=fxDescriptions[k]+(track?(v.pre?' · 下方真实输入/输出波形':' · 未启用或未启动，无实测波形'):(v.pre?' · 下方实测节点输入/输出（发送效果仅湿声）':' · 全局模型，尚无节点采样'))+(v.reduction===undefined?'':' · 实测 GR '+v.reduction.toFixed(1)+' dB');}}
 private bindExtras(){
  const root=this.root.querySelector<HTMLElement>('[data-fx]')!;
  const rows:[string,string,number,number,number,number][]=[['reverb','Reverb 混响发送',0,1,.01,.28],['chorus','Chorus 合唱发送',0,1,.01,.18],['distortion','Distortion 干湿',0,1,.01,.12],['phaser','Phaser 发送',0,.6,.01,0],['low','EQ 低频 dB',-18,18,.5,0],['mid','EQ 中频 dB',-18,18,.5,0],['high','EQ 高频 dB',-18,18,.5,0],['threshold','Compressor 阈值 dB',-60,0,1,-18],['ratio','Compressor 比率',1,12,.1,3]];
  root.innerHTML=rows.map(([id,label,min,max,step,v])=>'<label class="sd-field"><span>'+label+'</span><input data-fx-key="'+id+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+v+'"><output>'+v+'</output></label>').join('');
  const visuals=document.createElement('div');visuals.innerHTML=fxKinds.map(k=>'<details class="sd-module"><summary>'+this.rackNames[k]+' · 可视化</summary><canvas width="320" height="105" data-fx-visual="'+k+'"></canvas><small></small></details>').join('');root.after(visuals);
  for(const k of ['reverb','chorus','distortion'] as const){const legacy=document.getElementById(k) as HTMLInputElement|null,fx=root.querySelector<HTMLInputElement>('[data-fx-key="'+k+'"]')!;if(legacy){const sync=()=>{fx.value=String(Number(legacy.value)/100);fx.nextElementSibling!.textContent=fx.value;};legacy.addEventListener('input',sync);sync();}}
  const value=(key:string)=>Number(root.querySelector<HTMLInputElement>('[data-fx-key="'+key+'"]')!.value);
  const setField=(k:string,n:number)=>{const el=root.querySelector<HTMLInputElement>('[data-fx-key="'+k+'"]')!;el.value=String(n);el.nextElementSibling!.textContent=el.value;};
  const eq=document.getElementById('eq') as HTMLInputElement|null,comp=document.getElementById('compression') as HTMLInputElement|null;
  const mirror=()=>{
   if(eq){eq.value=String(clamp((value('high')-value('low'))/12*100,0,100));const o=document.getElementById('out-eq');if(o)o.textContent=value('low').toFixed(1)+' / '+value('high').toFixed(1)+' dB';}
   if(comp){comp.value=String(clamp((value('ratio')-1)/7*100,0,100));const o=document.getElementById('out-compression');if(o)o.textContent=value('ratio').toFixed(1)+':1';}
  };
  if(eq){eq.title='EQ 宏：同时改变低频与高频；独立三段值请查看专业模式';eq.addEventListener('input',()=>{const n=Number(eq.value)/100*6;setField('low',-n);setField('high',n);this.audio.setSoundEQ(value('low'),value('mid'),value('high'));mirror();});}
  if(comp){comp.title='压缩比宏；专业模式可设置更高比率及阈值';comp.addEventListener('input',()=>{setField('ratio',1+Number(comp.value)/100*7);this.audio.setSoundCompressor(value('threshold'),value('ratio'));mirror();});}
  mirror();
  for(const el of Array.from(root.querySelectorAll<HTMLInputElement>('input'))){el.addEventListener('input',()=>{
   const key=el.dataset.fxKey!,v=Number(el.value);el.nextElementSibling!.textContent=String(v);
   if(key==='phaser')this.audio.setSoundPhaser(v);else if(['low','mid','high'].includes(key)){this.audio.setSoundEQ(value('low'),value('mid'),value('high'));mirror();}else if(key==='threshold'||key==='ratio'){this.audio.setSoundCompressor(value('threshold'),value('ratio'));mirror();}else{const legacy=document.getElementById(key) as HTMLInputElement|null;if(legacy){legacy.value=String(v*100);legacy.dispatchEvent(new Event('input',{bubbles:true}));}}
  });}
  const track=()=>Number(this.root.querySelector<HTMLSelectElement>('[data-track]')!.value);
  this.root.querySelector('[data-act="assign"]')!.addEventListener('click',()=>{this.tracks[track()]={...this.p,enabled:true};this.syncTracks();});
  this.root.querySelector('[data-act="cleartrack"]')!.addEventListener('click',()=>{this.tracks[track()]=null;this.syncTracks();});
  this.root.querySelector('[data-recordauto]')!.addEventListener('change',e=>{this.recording=(e.target as HTMLInputElement).checked;});
  this.root.querySelector('[data-playauto]')!.addEventListener('change',e=>{this.autoPlay=(e.target as HTMLInputElement).checked;});
  this.root.querySelector('[data-act="clearauto"]')!.addEventListener('click',()=>{this.automation=[];});
  this.syncTracks();
 }
 private syncTracks(){this.audio.setSoundTracks(this.tracks);this.root.querySelector('[data-tracks]')!.textContent=this.tracks.map((p,i)=>(i+1)+': '+(p?p.wave:'全局')).join(' · ');}
 private recordKey(key:string){if(!this.recording||!this.playing||!['cutoff','q','mix','feedback','wet','detune'].includes(key)||performance.now()-this.lastRecorded<45)return;this.lastRecorded=performance.now();const k=key as AutomationPoint['key'],phase=Math.floor(this.phase*128)/128;this.automation=this.automation.filter(a=>a.key!==k||a.phase!==phase);this.automation.push({phase,key:k,value:this.p[k]});if(this.automation.length>2048)this.automation.shift();}
 private automationBase():Patch{if(!this.playing||!this.autoPlay||this.recording)return this.p;const change:Partial<Patch>={};for(const key of ['cutoff','q','mix','feedback','wet','detune'] as const){const v=automationValue(this.automation,key,this.phase);if(v!==undefined)change[key]=v;}return sanitize({...this.p,...change});}
 tick(phase:number,playing:boolean,_now:number){this.phase=phase;this.playing=playing;}
 getProject():SoundProject{return sanitizeProject({patch:this.p,tracks:this.tracks,gesture:this.gestureKey,gestureRight:this.rightGesture,trackFx:this.trackFx,modulation:this.routes,automation:this.automation});}
 loadProject(data:unknown){const s=sanitizeProject(data);this.p=s.patch;this.tracks=s.tracks;this.routes=s.modulation;this.renderMatrix();this.trackFx=s.trackFx;this.audio.setTrackEffects(this.trackFx,this.rackBpm);this.renderRack();this.automation=s.automation;this.gestureKey=s.gesture;this.rightGesture=s.gestureRight;this.root.querySelector<HTMLSelectElement>('[data-gesture]')!.value=this.gestureKey;this.root.querySelector<HTMLSelectElement>('[data-gesture-right]')!.value=this.rightGesture;this.lost();this.updateZones();this.syncTracks();this.apply();}
 draw(now:number){this.updateMod(now);this.renderFxVisuals(now);this.watchProject(now);this.visualizer.draw(now);
  if((!this.root.open)||document.hidden||now-this.lastFrame<50)return;this.lastFrame=now;
  const visible=(key:string)=>Boolean(this.graphs.get(key)?.getClientRects().length);const rackMeter=this.root.querySelector<HTMLElement>('[data-rack-meter]');if(rackMeter?.getClientRects().length){const m=this.audio.getTrackSamples()[this.rackTrack];rackMeter.textContent=m?'真实采样 · 输入 '+m.pre.rms.toFixed(3)+' / 输出 '+m.post.rms.toFixed(3):'等待音频启动';}
  const sample=(visible('adsr')||visible('filter'))?this.audio.getSoundDesignSamples():null,p=this.p;
  const plot=(key:string,fn:(g:CanvasRenderingContext2D,w:number,h:number)=>void)=>{const c=this.graphs.get(key)!;if(!visible(key))return;const g=c.getContext('2d');if(!g)return;const w=c.width,h=c.height;g.clearRect(0,0,w,h);g.strokeStyle='#8884';g.lineWidth=1;for(let i=1;i<5;i++){g.beginPath();g.moveTo(0,h*i/5);g.lineTo(w,h*i/5);g.stroke();}fn(g,w,h);};
  const line=(g:CanvasRenderingContext2D,w:number,h:number,f:(x:number)=>number,color:string)=>{g.beginPath();g.strokeStyle=color;g.lineWidth=1.6;for(let i=0;i<w;i++){const v=clamp(f(i/w),0,1);if(i===0)g.moveTo(i,h*(1-v));else g.lineTo(i,h*(1-v));}g.stroke();};
  plot('osc',(g,w,h)=>line(g,w,h,x=>{const z=(x*4)%1;const a=p.wave==='sine'?Math.sin(z*2*Math.PI):p.wave==='triangle'?1-4*Math.abs(z-.5):p.wave==='square'||p.wave==='pulse'?(z<(p.wave==='pulse'?p.width:.5)?1:-1):p.wave==='noise'?0:p.wave==='stack'?.65*(2*z-1)+.35*Math.sin(z*2*Math.PI):2*z-1;return .5+.4*a;},'#468ad0'));
  plot('adsr',(g,w,h)=>{const a=this.envelopeHandles(p);line(g,w,h,x=>envelopeAt(p,x*a.total,a.hold),'#dc7583');for(const v of a.points){g.fillStyle='#dc7583';g.beginPath();g.arc(clamp(v.x*w,5,w-5),clamp(v.y*h,5,h-5),4,0,2*Math.PI);g.fill();}g.fillStyle='#888';g.font='10px sans-serif';g.fillText('按住（示意）',8,12);g.fillText('释放',Math.min(w-34,a.hold/a.total*w),h-5);if(sample){g.fillStyle='#dc7583';g.fillRect(w-8,h*(1-sample.envelope),6,h*sample.envelope);}});
  plot('filter',(g,w,h)=>{if(sample)line(g,w,h,x=>.65+20*Math.log10(Math.max(.00001,sample.response[Math.min(127,Math.floor(x*Math.log(900)/Math.log(1000)*127))]))/90,'#468ad0');else{g.fillStyle='#888';g.fillText('启动声音后计算真实 DSP 频响',10,20);}g.fillStyle='#468ad0';g.beginPath();g.arc(clamp(cutoffPosition(p.cutoff)/100*w,5,w-5),clamp((1-(p.q-.1)/11.9)*h,5,h-5),4,0,2*Math.PI);g.fill();g.fillStyle='#888';g.font='10px sans-serif';g.fillText('20 Hz',4,h-3);g.fillText('18 kHz',w-40,h-3);});
  plot('delay',(g,w,h)=>{const d=delaySeconds(p),span=Math.max(1.2,d*4+.4);for(let i=0;i<5;i++){const row=h/5,base=row*(i+.5),start=w*i*d/span;g.strokeStyle=i===0?'#d69b3b':'#468ad0';g.beginPath();g.moveTo(0,base);for(let x=0;x<w;x++){const t=(x-start)*span/w,amp=t<0?0:Math.exp(-t*(9+i*2))*(i===0||p.delayOn?echoGain(p,i):0)*row*.43;g.lineTo(x,base+amp*Math.sin(t*2*Math.PI*(45-i*5)));}g.stroke();g.fillStyle=g.strokeStyle;g.font='10px sans-serif';g.fillText(i===0?'原音':'+'+Math.round(i*d*1000)+' ms',Math.min(w-65,start+3),base-3);}});
  plot('xy',(g,w,h)=>{const x=cutoffPosition(p.cutoff)/100*w,y=(1-p.wet)*h;g.strokeStyle='#468ad0';g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.moveTo(0,y);g.lineTo(w,y);g.stroke();g.fillStyle='#dc7583';g.beginPath();g.arc(clamp(x,6,w-6),clamp(y,6,h-6),6,0,2*Math.PI);g.fill();g.font='10px sans-serif';g.fillStyle='#888';g.fillText('回声 ↑',5,12);g.fillText('亮度 →',w-50,h-4);});
  plot('lfo',(g,w,h)=>line(g,w,h,x=>.5+.45*Math.sin(x*Math.PI*2*p.lfoRate)*(p.lfoDepth/100),'#468ad0'));
  plot('automation',(g,w,h)=>{for(const [i,key] of (['cutoff','q','mix','feedback','wet','detune'] as const).entries()){const b=bounds[key]!;if(this.automation.some(a=>a.key===key))line(g,w,h,x=>((automationValue(this.automation,key,x)??b[0])-b[0])/(b[1]-b[0]),['#468ad0','#dc7583','#d69b3b','#79a76c','#8b74bb','#629f9f'][i]);}g.strokeStyle='#888';g.beginPath();g.moveTo(this.phase*w,0);g.lineTo(this.phase*w,h);g.stroke();});

 }
}
