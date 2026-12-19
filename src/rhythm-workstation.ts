import {RhythmPulse,paintPulse} from './rhythm-pulse.ts';
import type {VisualEventBus} from './vj/audio-reactive.ts';
import './rhythm-pulse.css';
import type {RhythmProject} from './rhythm-lab';
import {laneBounds,laneValue} from './daw-model.ts';
import {channelColors,deskPoint,drumPads,laneOverview,tapTempo,type DrumPad} from './rhythm-workstation-model.ts';
import './rhythm-workstation.css';
import {StepGrid,type StepHost} from './rhythm-step-grid';
import './rhythm-step-grid.css';
import {beatTemplates,captureTemplate,customTemplateKey,maxCustomTemplates,readCustomTemplates,type BeatTemplate} from './rhythm-template.ts';

type Param='volume'|'pan'|'cutoff';
type Data={project:RhythmProject;track:number;clip:number;editBar:number;steps:number;bpm:number;at:number;playing:boolean};
type Host={
 data:()=>Data;
 events:VisualEventBus;
 audioTime:()=>number;
 label:(i:number)=>string;
 action:(name:string)=>void;
 select:(i:number,at?:number)=>void;
 value:(key:string,value:string)=>void;
 mix:(track:number,key:'mute'|'solo'|'volume',value?:number)=>void;
 pad:(sound:DrumPad,velocity:number,write:boolean)=>void;
 key:(param:Param,at:number,value:number)=>void;
 canUndo:StepHost["canUndo"];canRedo:()=>boolean;
 context:StepHost["context"];
 preview:(template?:BeatTemplate)=>void;
 applyTemplate:(template:BeatTemplate)=>string;
 stroke:StepHost["stroke"];
};
const paths:Record<string,string>={
 beatUndo:'M8 5 3 10l5 5M4 10h10a6 6 0 0 1 0 12',listen:'M6 3 21 12 6 21Z',
 studio:'M3 4h7v6H3zM14 4h7v6h-7zM3 14h7v6H3zM14 14h7v6h-7z',
 performance:'M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 12l4-4M12 2v3M2 12h3M19 12h3',
 arrange:'M3 4h9v4H3zM14 4h7v4h-7zM3 11h5v3H3zM10 11h11v3H10zM3 17h12v3H3z',
 notes:'M3 5h18v14H3zM8 5v8m4-8v8m4-8v8M7 13v6m6-6v6m4-6v6',
 automation:'M4 17l5-8 5 4 6-8M2 17h4v4H2zM7 5h4v4H7zM12 13h4v4h-4zM18 2h4v4h-4z',
 mixer:'M5 3v5m0 4v9M12 3v9m0 4v5M19 3v3m0 4v11M3 8h4v4H3zM10 12h4v4h-4zM17 6h4v4h-4z',
 sound:'M2 13h4l3-8 4 15 3-11 2 4h4',anatomy:'M4 12h2M9 6v12M13 3v18M17 7v10M20 10v4',
 vj:'M3 4h18v13H3zM8 21h8M12 17v4M10 8l5 3-5 3z',
 save:'M4 3h14l3 3v15H3V3zM7 3v6h9V3M7 21v-8h10v8',
 load:'M2 18V5h8l3 3h8v4M2 19l4-7h16l-4 7z',
 export:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 kick:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M7 12a5 5 0 1 0 10 0a5 5 0 1 0-10 0M4 18l-2 4m18-4 2 4',
 snare:'M3 8a9 3 0 1 0 18 0a9 3 0 1 0-18 0M3 8v8a9 3 0 0 0 18 0V8M7 10v8m10-8v8M12 11v8',
 hat:'M12 3v5m0 4v6m-4 3 4-3 4 3M2 11q10-7 20 0Q12 15 2 11Z',
 open:'M12 2v5m0 6v5m-4 3 4-3 4 3M3 8q8-6 18 0Q12 11 3 8ZM3 13q8-5 18 0Q12 17 3 13Z',
 clap:'M5 13V8a1.5 1.5 0 0 1 3 0v3-6a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7l2-2q4-1 2 3l-4 7q-8 5-12-7Z',
 tom:'M3 7a9 3 0 1 0 18 0a9 3 0 1 0-18 0M3 7l2 11q7 4 14 0l2-11M8 10l1 9m7-9-1 9',
 rim:'M3 21L20 3M21 21L4 3M10 20h4M2 16h20',bell:'M4 17q2-2 2-7a6 6 0 1 1 12 0q0 5 2 7zM10 20q2 3 4 0M12 2v2',
 bass:'M6 14a4 4 0 1 0 4 4V8l10-5-1 4-9 6M3 14l6 6M14 7l2 2',
 synth:'M2 13h3V7h4v10h5V7h5v6h3',pluck:'M3 19L8 4M9 19l5-15m1 15 5-15M2 15h18M5 8h17'
};
const icon=(name:string)=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+(paths[name]??paths.notes)+'"/></svg>';
const padNames=['底鼓','军鼓','闭镲','开镲','拍手','通鼓','边击','牛铃'];
const padColors=['#ff87b2','#a599ff','#54eaff','#6fbcff','#9b9aff','#74c4ff','#cf8aff','#98a9ff'];
const button=(key:string,title:string,symbol:string,short=false)=>'<button type="button" data-rw="'+key+'" aria-label="'+title+'" title="'+title+'">'+icon(symbol)+(short?'':'<span>'+title+'</span>')+'</button>';
const clamp=(n:number,a=0,b=1)=>Math.min(b,Math.max(a,n));
const six=[0,1,2,3,4,5];

export class RhythmWorkstation{
 private host:Host;
 private root:HTMLElement;
 private first=0;
 private pulse:RhythmPulse;
 private pulseMask=0;
 private reduced=matchMedia('(prefers-reduced-motion: reduce)');
 private pads:HTMLElement[];
 private taps:number[]=[];
 private lastSync=-Infinity;
 private signature='';
 private backdrop=document.createElement('canvas');
 private rows:ReturnType<typeof laneOverview>=[];
 private param:Param='volume';
 private writing=false;
 private beats:StepGrid;
 private strips:HTMLElement[];
 private lanes:HTMLElement[];
 private tool=(name:string)=>this.root.querySelector<HTMLElement>('[data-rw="'+name+'"]')!;
 constructor(root:HTMLElement,nav:HTMLElement,host:Host){
  this.root=root;this.host=host;
  this.pulse=new RhythmPulse(host.events);
  const top=document.createElement('button');
  top.type='button';top.dataset.workspace='studio';top.onclick=()=>host.action('studio');nav.prepend(top);
  const sections=[['studio','编曲工作台'],['performance','节奏演奏'],['arrange','片段编排'],['notes','片段音符'],['automation','自动化'],['mixer','混音台'],['vj','视觉同步'],['anatomy','声音解剖'],['sound','合成器']];
  for(const [id,title] of sections){
   const b=nav.querySelector<HTMLButtonElement>('[data-workspace="'+id+'"]')!;
   b.innerHTML=icon(id)+'<span>'+title+'</span>';nav.append(b);
  }
  const panel=document.createElement('div');panel.className='rw-desk';
  panel.innerHTML=`
   <div class="rw-project rw-surface">
    <button type="button" data-rw="listen">${icon('listen')}<span>听节奏</span></button>
    <button type="button" data-rw="beatJump">点格子 ↓</button>
    <label class="rw-top-speed" for="airharp-rw-bpm">速度 <input id="airharp-rw-bpm" type="number" min="30" max="240" inputmode="numeric" data-rw="bpm" aria-label="音乐速度 BPM"> <abbr title="每分钟拍数，越大越快">BPM</abbr></label>
    <button type="button" data-rw="slower" aria-label="慢 5 BPM">−5</button><button type="button" data-rw="faster" aria-label="快 5 BPM">+5</button>
    <button type="button" data-rw="stop">停止</button><button type="button" data-rw="template-jump">选择节奏</button><button type="button" data-rw="performHarp">去光弦弹奏</button>
    <button type="button" data-rw="demo" title="替换节拍工程，支持撤销">${icon('load')}载入示例 · 8 小节</button>
    <span data-rw="summary"></span>
    ${button('save','保存节拍工程','save',true)}${button('load','读取节拍工程','load',true)}${button('export','导出 MIDI','export')}
   </div>
   <div class="rw-lanes rw-surface">
    <div class="rw-pages"><button type="button" data-rw="tracks" aria-label="切换轨道分组"></button><output data-rw="clock"></output></div>
    ${six.map(i=>`<div class="rw-lane"><button type="button" class="rw-part" data-rw-row="${i}"></button><button type="button" data-rw-mute>M</button><button type="button" data-rw-solo>S</button></div>`).join('')}
   </div>
   <section class="rw-pads rw-surface">
    <header><b>${icon('studio')}<span data-rw="padMode">鼓垫 · 试听</span></b><button type="button" data-rw="write" aria-pressed="false" title="开启后，点鼓垫将节拍写入当前轨道">录入当前轨</button></header>
    <div class="rw-pad-grid">${drumPads.map((pad,i)=>`<button type="button" data-rw-pad="${pad}" style="--tone:${padColors[i]}" aria-label="${padNames[i]}">${icon(pad)}<span>${padNames[i]}</span></button>`).join('')}</div>
   </section>
   <aside class="rw-side">
    <div class="rw-tempo rw-surface"><header><b>${icon('performance')}节拍与速度</b><button type="button" data-rw="metro" aria-pressed="false">节拍器</button></header>
     <div class="rw-settings"><label>工作深度<select data-rw="depth"><option value="simple">简单 · 8 格</option><option value="pro">专业 · 16 格</option></select></label>
      <label>拍号<select data-rw="meter"></select></label><label>摇摆 <output data-rw="swingText"></output><input type="range" min="0" max="45" data-rw="swing"></label></div>
     <button type="button" data-rw="tap">${icon('clap')}点击测速 · TAP</button>
     <button type="button" data-rw="loop" aria-pressed="false">重复播放</button>
     <button type="button" data-rw="redo">重做</button>
     <label data-rw="pro-subdivision" hidden>工程细分（每个拍号单位）<select data-rw="subdivision">${[1,2,3,4,6,8].map(v=>'<option value="'+v+'">'+v+' 格</option>').join('')}</select></label>
     <div class="rw-template"><label>节奏模板<select data-rw="template">${beatTemplates.map(t=>'<option value="'+t.id+'">'+t.name+' · '+t.bpm+' BPM</option>').join('')}</select></label><button type="button" data-rw="audition-template" aria-pressed="false">试听模板</button><button type="button" data-rw="apply-template">添加到本小节</button><label>模板名称<input data-rw="template-name" maxlength="32" autocomplete="off" placeholder="给自己的节奏命名"></label><button type="button" data-rw="save-template">保存本小节为模板</button><output class="rw-template-note" data-rw="template-note" aria-live="polite">试听不写入工程</output></div>
    </div>
    <section class="rw-mini-mix rw-surface">
     <header><b>${icon('mixer')}轨道混音器</b><button type="button" data-rw="mixer">全部 10 轨 ↗</button></header>
     <div class="rw-strips">${six.map(()=>'<div class="rw-strip"><button type="button"></button><input type="range" min="0" max="100" step="1"><output></output><div><button type="button" data-rw-mute>M</button><button type="button" data-rw-solo>S</button></div></div>').join('')}</div>
    </section>
    <section class="rw-envelope rw-surface">
     <header><b>${icon('automation')}参数自动化</b><select data-rw="parameter" aria-label="自动化参数"><option value="volume">音量</option><option value="pan">声像</option><option value="cutoff">低通</option></select></header>
     <button class="rw-graph" data-rw="graph" type="button" aria-label="点按写入关键帧，或按回车打开自动化编辑器"><svg viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden="true"></svg></button>
     <output data-rw="hint" aria-live="polite">点曲线写入关键帧</output>
    </section>
   </aside>`;
  root.append(panel);
  const templateSelect=this.tool('template') as HTMLSelectElement,templateName=this.tool('template-name') as HTMLInputElement;
  const templateNote=this.tool('template-note');
  let custom:BeatTemplate[]=[];
  try{custom=readCustomTemplates(localStorage.getItem(customTemplateKey));}
  catch{templateNote.textContent='本机存储不可用；仍可使用预设。';}
  const refreshTemplates=(selected?:string)=>{
   templateSelect.querySelector('optgroup')?.remove();
   if(custom.length){const group=document.createElement('optgroup');group.label='我的模板';
    for(const t of custom){const option=document.createElement('option');option.value=t.id;option.textContent=t.name+' · '+t.bpm+' BPM · '+t.meter;group.append(option);}
    templateSelect.append(group);}
   if(selected)templateSelect.value=selected;
  };
  refreshTemplates();
  const chosen=()=>[...beatTemplates,...custom].find(t=>t.id===templateSelect.value)??beatTemplates[0];
  this.tool('save-template').onclick=()=>{
   const name=templateName.value.trim(),existing=custom.find(t=>t.name===name);
   if(!existing&&custom.length>=maxCustomTemplates){templateNote.textContent='本机最多保存 '+maxCustomTemplates+' 个模板；可选取旧模板更新。';return;}
   const state=host.data(),bar=state.playing?Math.floor(state.at):state.editBar;
   const {template,reason}=captureTemplate(state.project,bar,name,existing?.id??('custom:'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10)));
   if(!template){templateNote.textContent=reason;return;}
   const next=existing?custom.map(t=>t.id===existing.id?template:t):[...custom,template];
   try{localStorage.setItem(customTemplateKey,JSON.stringify(next));}
   catch{templateNote.textContent='未保存：本机存储不可用或空间不足。';return;}
   host.preview();custom=next;refreshTemplates(template.id);
   templateNote.textContent=(existing?'已更新':'已保存')+'「'+template.name+'」。刷新后仍在「我的模板」。';
  };
  this.tool('depth').onchange=e=>{const pro=(e.target as HTMLSelectElement).value==='pro';this.beats.setResolution(pro?16:8);this.tool('pro-subdivision').hidden=!pro;};
  this.tool('subdivision').onchange=e=>{host.value('subdivision',(e.target as HTMLSelectElement).value);this.refresh();};
  this.tool('template').onchange=()=>{host.preview();const t=chosen();templateName.value=t.id.startsWith('custom:')?t.name:'';templateNote.textContent=t.id.startsWith('custom:')?'本机模板，可试听或添加后编辑；同名保存会更新。':'试听不写入工程';};
  this.tool('template-jump').onclick=()=>{const el=this.tool('template');el.scrollIntoView({block:'center',behavior:'instant'});el.focus({preventScroll:true});};
  this.tool('audition-template').onclick=()=>{const button=this.tool('audition-template');host.preview(button.getAttribute('aria-pressed')==='true'?undefined:chosen());};
  this.tool('apply-template').onclick=()=>{this.tool('template-note').textContent=host.applyTemplate(chosen());this.refresh();};
  for(const [key,d] of [['slower',-5],['faster',5]] as const)this.tool(key).onclick=()=>{host.value('bpm',String(Math.max(30,Math.min(240,Math.round(host.data().bpm)+d))));this.refresh();};
  for(const [button,action] of [['stop','stop'],['redo','beatRedo'],['loop','loop']] as const)this.tool(button).onclick=()=>{host.action(action);this.refresh();};
  panel.addEventListener('keydown',e=>{
   if(e.defaultPrevented||!(e.metaKey||e.ctrlKey)||e.altKey||e.key.toLowerCase()!=='z'||(e.target as Element).closest('input,select,textarea,[contenteditable]'))return;
   e.preventDefault();e.stopPropagation();host.action(e.shiftKey?'beatRedo':'beatUndo');this.refresh();
  });
  this.tool('performHarp').onclick=()=>this.root.dispatchEvent(new CustomEvent('airharp-perform-with-beat',{bubbles:true}));
  this.beats=new StepGrid(panel,host,icon);
  const header=root.querySelector('.rl-piano-panel header')!;
  const tools=document.createElement('div');tools.className='rw-note-tools';
  tools.innerHTML='<button type="button" data-rw="note">＋ 音符</button><button type="button" data-rw="clip">转片段</button>';
  header.append(tools);
  this.lanes=Array.from(panel.querySelectorAll<HTMLElement>('.rw-lane'));
  this.strips=Array.from(panel.querySelectorAll<HTMLElement>('.rw-strip'));
  this.pads=drumPads.map(pad=>panel.querySelector<HTMLElement>('[data-rw-pad="'+pad+'"]')!);
  const meter=this.tool('meter') as HTMLSelectElement;
  for(const opt of root.querySelectorAll('#rl-meter option'))meter.append(opt.cloneNode(true));
  for(const key of ['meter','bpm','swing']){
   const e=this.tool(key) as HTMLInputElement;
   e.onchange=()=>{host.value(key,e.value);this.refresh();};
   if(key==='swing')e.oninput=()=>{this.tool('swingText').textContent=e.value+'%';};
  }
  this.tool('tap').onclick=()=>{
   const {taps,bpm}=tapTempo(this.taps,performance.now());this.taps=taps;
   if(bpm!==null)host.value('bpm',String(bpm));
   this.tool('hint').textContent=bpm===null?'再按一次确定速度':'测速 '+bpm+' BPM';
   this.refresh();
  };
  this.tool('write').onclick=()=>{
   this.writing=!this.writing;this.tool('write').setAttribute('aria-pressed',String(this.writing));
   this.tool('padMode').textContent=this.writing?'鼓垫 · 录入中':'鼓垫 · 试听';
   this.tool('write').textContent=this.writing?'停止录入':'录入当前轨';
   this.tool('hint').textContent=this.writing?'鼓垫已开启录入，按播放位置写入':'鼓垫只试听，不写入工程';
  };
  this.tool('tracks').onclick=()=>{this.first=this.first===0?4:0;this.refresh();};
  for(const key of ['demo','save','load','export','mixer','note','clip','metro'])this.tool(key).onclick=()=>{
   host.action(key);if(key==='demo')this.first=0;this.refresh();
  };
  for(const [i,strip] of this.strips.entries()){
   for(const row of [strip,this.lanes[i]]){
    row.querySelector('button')!.onclick=()=>{host.select(this.first+i);this.refresh();};
    for(const key of ['mute','solo'] as const)row.querySelector<HTMLButtonElement>('[data-rw-'+key+']')!.onclick=()=>{
     host.mix(this.first+i,key);this.refresh();
    };
   }
   const fader=strip.querySelector('input')!;
   fader.onpointerdown=()=>host.action('checkpoint');
   fader.onkeydown=e=>{if(!e.repeat&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageDown','PageUp'].includes(e.key))host.action('checkpoint');};
   fader.oninput=()=>{fader.style.setProperty('--gain',fader.value+'%');host.mix(this.first+i,'volume',Number(fader.value)/100);this.refresh();};
  }
  for(const b of panel.querySelectorAll<HTMLButtonElement>('[data-rw-pad]')){
   const strike=(v:number)=>{host.pad(b.dataset.rwPad as DrumPad,v,this.writing);this.refresh();};
   b.onpointerdown=e=>{if(e.button!==0)return;e.stopPropagation();strike(e.pressure>0&&e.pressure!==.5?clamp(e.pressure,.18):.8);};
   b.onclick=e=>{if(e.detail===0)strike(.8);};
  }
  this.tool('parameter').onchange=e=>{this.param=(e.target as HTMLSelectElement).value as Param;this.refresh();};
  this.tool('graph').onclick=e=>{
   if(e.detail===0){host.action('automation');return;}
   const r=this.tool('graph').getBoundingClientRect(),{project,steps}=host.data(),bars=project.bars??1;
   const [min,max]=laneBounds[this.param];
   const at=clamp(Math.round((e.clientX-r.left)*bars*steps/r.width)/steps,0,bars-1/steps);
   host.key(this.param,at,min+clamp((r.bottom-e.clientY)/r.height)*(max-min));
   this.refresh();
  };
 }
 setPulseActive(active:boolean){
  this.pulse.setActive(active);
  if(!active)this.showAttacks();
 }
 clearPulse(){this.pulse.clear();this.showAttacks();}
 pianoPulse(track:number,velocity:number,at:number){this.pulse.schedule(track,velocity,at);}
 padPulse(kind:DrumPad,velocity:number,at:number){this.pulse.pad(kind,velocity,at);}
 private showAttacks(){
  // Only mutate the DOM when a cue switches on or off. The canvas carries
  // continuous velocity/decay, including when track pages are switched.
  let mask=0;
  const levels=this.pulse.levels;
  for(let i=0;i<6;i++)if(levels[this.first+i]>.015)mask|=1<<i;
  for(let i=0;i<this.pads.length;i++)if(levels[10+i]>.015)mask|=1<<(6+i);
  const changes=mask^this.pulseMask;
  if(!changes)return;
  this.pulseMask=mask;
  for(let i=0;i<6+this.pads.length;i++){
   if(!(changes&(1<<i)))continue;
   const on=!!(mask&(1<<i));
   if(i<6){
    this.lanes[i].classList.toggle('is-sounding',on);
    this.strips[i].classList.toggle('is-sounding',on);
   }else this.pads[i-6].classList.toggle('is-sounding',on);
  }
 }
 setAudition(active:boolean){const b=this.tool('audition-template');b.setAttribute('aria-pressed',String(active));b.textContent=active?'停止试听':'试听模板';}
 closeStepMenu(){this.beats.closeMenu();}
 message(text:string){this.tool('hint').textContent=text;}
 refresh(){this.lastSync=-Infinity;this.signature='';}
 pick(x:number,y:number,height:number){
  const {project,steps,track}=this.host.data();
  const point=deskPoint(x,y,height,project.bars??1,steps,this.first,project.snap);
  this.host.select(point.track??track,point.at);this.refresh();
 }
 private sync(s:Data){
  this.beats.refresh(s);
  const p=s.project;
  this.tool('tracks').textContent=(this.first?'5–10':'1–6')+' 轨 ⇄';
  this.tool('summary').textContent=(p.bars??1)+' 小节 · '+((p.clips??[]).length)+' 片段';
  this.tool('clip').textContent=s.clip?'编辑片段':'转片段';
  this.tool('metro').setAttribute('aria-pressed',String(p.metro));
  this.tool('loop').setAttribute('aria-pressed',String(p.loop));
  (this.tool('redo') as HTMLButtonElement).disabled=!this.host.canRedo();
  (this.tool('subdivision') as HTMLSelectElement).value=String(p.density);
  for(const [key,value] of [['bpm',Math.round(s.bpm)],['meter',p.meter],['swing',Math.round(p.swing*100)]] as const){
   const e=this.tool(key) as HTMLInputElement;if(document.activeElement!==e)e.value=String(value);
  }
  this.tool('swingText').textContent=Math.round(p.swing*100)+'%';
  for(const i of six){
   const track=this.first+i,name=this.host.label(track),tone=channelColors[track],mix=p.mix?.[track];
   const symbol=icon(p.sounds[track]??drumPads[track]??'notes');
   const lane=this.lanes[i],strip=this.strips[i];
   for(const item of [lane,strip]){
    item.style.setProperty('--tone',tone);item.dataset.selected=String(track===s.track);
    const b=item.querySelector('button')!;
    b.setAttribute('aria-pressed',String(track===s.track));b.title=(track+1)+' · '+name;
    b.innerHTML=(item===lane?'<small>'+(track+1)+'</small>':'')+symbol+'<span>'+name+'</span>';
    for(const key of ['mute','solo'] as const){
     const a=item.querySelector<HTMLButtonElement>('[data-rw-'+key+']')!;
     a.setAttribute('aria-pressed',String(!!mix?.[key]));
     a.title=(track+1)+' · '+name+(key==='mute'?'静音':'独奏');a.setAttribute('aria-label',a.title);
    }
   }
   const volume=mix?.volume??1,input=strip.querySelector('input')!;
   input.setAttribute('aria-label','轨道 '+(track+1)+' '+name+' 音量');input.value=String(Math.round(volume*100));input.style.setProperty('--gain',input.value+'%');
   strip.querySelector('output')!.textContent=volume>0?(20*Math.log10(volume)).toFixed(1)+' dB':'−∞ dB';
  }
  const keys=(p.keys??[]).filter(k=>k.param===this.param&&k.track===s.track).sort((a,b)=>a.at-b.at);
  const [min,max]=laneBounds[this.param],bars=p.bars??1;
  const fallback=this.param==='cutoff'?20000:this.param==='pan'?p.mix?.[s.track]?.pan??0:p.mix?.[s.track]?.volume??1;
  const y=(v:number)=>76-72*clamp((v-min)/(max-min));
  const line=Array.from({length:81},(_,i)=>i*3.75+','+y(laneValue(keys,s.track,this.param,i/80*bars,fallback)).toFixed(2)).join(' ');
  this.tool('graph').querySelector('svg')!.innerHTML='<polygon points="0,80 '+line+' 300,80" fill="#844bfa30"/><polyline points="'+line+'" fill="none" stroke="#bd95ff" stroke-width="2" vector-effect="non-scaling-stroke"/>'+keys.map(k=>'<circle cx="'+(300*k.at/bars)+'" cy="'+y(k.value)+'" r="3.6" fill="#e3ddff" stroke="#8056dc"/>').join('');
 }
 draw(g:CanvasRenderingContext2D,width:number,height:number,dpr:number){
  const s=this.host.data(),p=s.project,now=performance.now(),bars=p.bars??1;
  this.beats.transport(s);
  const w=Math.round(width*dpr),h=Math.round(height*dpr);
  if(now-this.lastSync>140||this.backdrop.width!==w||this.backdrop.height!==h){
   this.lastSync=now;
   const events=(items:RhythmProject['notes'])=>items.map(n=>[n.track,n.bar,n.phase,n.midi,n.length,n.velocity,n.muted,n.sound]);
   const key=JSON.stringify([w,h,this.first,s.track,s.editBar,s.clip,Math.round(s.bpm),p.meter,p.sounds,p.swing,p.metro,p.cues,
    p.mix?.map(m=>[m.mute,m.solo,m.volume,m.pan,m.steps]),p.keys,p.clips,bars,s.steps,events(p.nodes),events(p.notes),this.param]);
   if(key!==this.signature){
    this.signature=key;this.rows=laneOverview(p);this.sync(s);
    this.backdrop.width=w;this.backdrop.height=h;
    const ctx=this.backdrop.getContext('2d')!;ctx.setTransform(dpr,0,0,dpr,0,0);
    this.paint(ctx,width,height,s);
   }
   const beat=(s.at%1)*Number(p.meter.split('/')[0]);
   this.tool('clock').textContent=String(Math.min(bars,Math.floor(s.at)+1)).padStart(2,'0')+' : '+String(Math.floor(beat)+1).padStart(2,'0');
  }
  g.drawImage(this.backdrop,0,0,width,height);
  this.pulse.update(this.host.audioTime(),s);
  this.showAttacks();
  paintPulse(g,width,height,s,this.first,this.pulse.levels,this.reduced.matches);
 }
 private paint(g:CanvasRenderingContext2D,w:number,h:number,s:Data){
  const p=s.project,bars=p.bars??1,rowH=(h-32)/6,barW=w/bars;
  const measures=bars===1?Math.max(1,Number(p.meter.split('/')[0])):bars;
  g.fillStyle='#0b132e';g.fillRect(0,0,w,h);
  g.fillStyle='#182855';g.fillRect(0,32+rowH*(s.track-this.first),w,s.track>=this.first&&s.track<this.first+6?rowH:0);
  g.font='11px system-ui';g.textBaseline='middle';
  const stride=Math.max(1,Math.ceil(measures*24/w));
  for(let i=0;i<measures;i++){
   const x=i*w/measures;
   g.fillStyle='#33436a';g.fillRect(Math.round(x),0,1,h);
   if(w/measures>42)for(let j=1;j<4;j++){
    g.fillStyle='#1b2b4a';g.fillRect(Math.round(x+w/measures*j/4),15,1,h-15);
   }
   if(i%stride===0){g.fillStyle='#c7d8ff';g.fillText(String(i+1),x+5,8);}
  }
  const cues=[...(p.cues??[])].sort((a,b)=>a.bar-b.bar);
  if(cues.length)cues.forEach((c,i)=>{
   const x=barW*c.bar,bw=((cues[i+1]?.bar??bars)-c.bar)*barW-2;
   if(bw<=0)return;
   g.fillStyle=['#244b9f','#623aae','#833397','#15527a'][i%4];g.beginPath();g.roundRect(x+1,16,bw,15,4);g.fill();
   if(bw>26){g.fillStyle='#fff';g.fillText(c.label,x+7,23,bw-12);}
  });
  else{
   g.fillStyle='#304272';g.fillRect(1,17,w-2,13);g.fillStyle='#d6e5ff';g.fillText(bars===1?'1 小节 · 点按定位':'点轨道和小节定位',6,23);
  }
  const solo=p.mix?.some(m=>m.solo);
  for(const i of six){
   const track=i+this.first,y=32+rowH*i,marks=this.rows[track],tone=channelColors[track],mix=p.mix?.[track];
   g.fillStyle='#293959';g.fillRect(0,y,w,1);
   if(!marks.length){
    g.fillStyle=tone+'0c';g.fillRect(0,y+2,w,rowH-3);
    g.fillStyle='#8293b5';g.fillText('空轨',8,y+rowH/2);continue;
   }
   g.globalAlpha=mix?.mute||solo&&!mix?.solo?0.4:1;
   const occupied=new Set<number>(),min=Math.min(...marks.map(n=>n.midi)),max=Math.max(...marks.map(n=>n.midi));
   const fill=g.createLinearGradient(0,y,0,y+rowH);
   fill.addColorStop(0,tone+'85');fill.addColorStop(1,tone+'20');
   const box=(x:number,bw:number,stroke:string)=>{
    g.fillStyle=fill;g.strokeStyle=stroke;g.beginPath();g.roundRect(x+1,y+2,Math.max(.5,bw-2),rowH-4,4);g.fill();g.stroke();
   };
   for(const n of marks)if(!n.clip)occupied.add(Math.floor(n.at));
   for(const bar of occupied)box(bar*barW,barW,tone+'91');
   for(const c of p.clips??[])if(c.track===track)box(c.start*barW,c.duration*barW,s.clip===c.id?'#fff':tone);
   for(const n of marks){
    const x=n.at*barW,py=y+rowH-7-(n.midi-min)/Math.max(1,max-min)*(rowH-14);
    const bw=Math.max(1.5,n.length*barW-1);
    g.fillStyle=n.velocity>0?tone:'#7385a2';g.fillRect(x+1,py-1,bw,Math.min(4,1.5+n.velocity*3));
   }
   g.globalAlpha=1;
  }
 }
}
