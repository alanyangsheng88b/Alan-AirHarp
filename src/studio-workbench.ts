import {studioIds,studios,studioFor,studioHref,readStudio,toolLabels,type StudioTool} from './studio-routing.ts';
const svgPaths={
 gesture:'M7.5 13V6a1.6 1.6 0 0 1 3.2 0v4V3.5a1.6 1.6 0 1 1 3.2 0V10 5.2a1.6 1.6 0 1 1 3.2 0V11 8a1.6 1.6 0 1 1 3.2 0v7a7 7 0 0 1-7 7h-.8a7 7 0 0 1-5-2L3 14a1.6 1.6 0 1 1 2.2-2.3l2.3 1.5Z',
 piano:'M2 5h20v14H2zM7 5v7m5-7v7m5-7v7M6 12h2m3 0h2m3 0h2M7 14v5m5-5v5m5-5v5',
 rhythm:'M3 10a9 3 0 0 1 18 0 9 3 0 0 1-18 0v7a9 3 0 0 0 18 0v-7M6 13v5m12-5v5M4 3l8 6m8-6-6 5',
 sound:'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
 visual:'M12 3l8 5v8l-8 5-8-5V8zM4 8l8 5 8-5m-8 5v8'
};
const sliders='M5 4v16m7-16v16m7-16v16M3 9h4m3 6h4m3-8h4';
const toolPaths:Partial<Record<StudioTool,string>>={
 sound:sliders,
 harp:'M5 19c5-3 9-9 11-15l3 4-3 10c-1 2-3 3-6 3H5zm4-3 6-9m-3 11 4-8m-1 9 2-6',
 synth:'M3 12h3l2-7 4 14 4-14 2 7h3',
 ball:'M5 18l4-4 5 3 5-9M17 5a3 3 0 1 0 6 0 3 3 0 0 0-6 0M3 21h17',
 draw:'M3 21l4-1 13-13-4-4L3 16zm11-16 5 5M4 20l2-2',
 anatomy:'M3 18h18M5 16v-5m4 5V7m4 9V4m4 12V9m4 7v-4',
 library:'M3 5v14h18V8h-9L9 5zM10 13h5m-2-2v5',
};
const icon=(path:string)=>'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
// Original, non-interactive ornament. Kept out of the canvases and recording.
// Curves are generated just once: no animation loop or second renderer.
function lightField(){
 const ribbons=Array.from({length:23},(_,i)=>{
  const t=i-11;
  return `<path d="M-10 ${295+t*4} C165 ${157-t*4},232 ${424+t*9},460 ${318+t*2} S693 ${236+t*10},828 ${295-t*4} S945 ${260+t*6},1010 ${200+t*7}"/>`;
 }).join('');
 const sparks=Array.from({length:108},(_,i)=>{
  const x=i*283%1031,y=63+i*37%337,r=i%9===0?2:.9;
  return `<circle cx="${x}" cy="${y}" r="${r}"/>`;
 }).join('');
 const rays=['#2873ff','#198bff','#00eaff','#7ee8ff','#c397ff','#e074ff','#fa70ff','#8638ff'].map((color,i)=>{
  const x=62+i*125,top=500+(x-500)*.55,end=364+78*(x/1000)*(1-x/1000),y=[258,180,243,309,317,170,225,150][i];
  return `<g transform="matrix(1 0 ${(x-top)/end} 1 ${top} 0)" fill="${color}">
    <path d="M0 0V${end}" stroke="${color}" stroke-width="2"/>
    <path d="M0 0V${end}" stroke="${color}" stroke-width="13" opacity=".12"/>
    <circle cy="${y}" r="15" opacity=".22"/><circle cy="${y}" r="7" stroke="white" stroke-width="2"/>
    <ellipse cy="${end}" rx="7" ry="3" fill="white"/>
   </g>`;
 }).join('');
 return `<svg class="studio-overture" aria-hidden="true" focusable="false" viewBox="0 0 1000 480" preserveAspectRatio="none">
  <defs>
   <linearGradient id="airharp-ribbon"><stop stop-color="#355fff"/><stop offset=".31" stop-color="#20efff"/><stop offset=".53" stop-color="#487aff"/><stop offset=".76" stop-color="#db61ff"/><stop offset="1" stop-color="#7154ff"/></linearGradient>
   <linearGradient id="airharp-fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="black"/><stop offset=".35" stop-color="white"/></linearGradient>
   <mask id="airharp-light"><rect width="1000" height="480" fill="url(#airharp-fade)"/></mask>
  </defs>
  <g stroke="url(#airharp-ribbon)" fill="none">
   <g opacity=".33">${ribbons}</g>
   <path d="M0 269 C210 114,218 435,460 318 S684 181,828 288 S927 251,1000 223" stroke-width="3"/>
   <path d="M0 364 Q500 403 1000 364" stroke-width="2"/>
  </g>
  <g mask="url(#airharp-light)">${rays}</g>
  <g fill="#d9eaff" opacity=".8">${sparks}</g>
 </svg>`;
}

// A small illustrated instrument on the desktop rail, never an input or a
// meter. Changing workspace swaps the sculpture through CSS, not the audio.
function railArt(){
 const keys=Array.from({length:19},(_,i)=>`<path d="M${24+i*4} 99v7" stroke="#3c4c8f"/>`).join('');
 return `<svg class="studio-rail-art" viewBox="0 0 180 184" aria-hidden="true" focusable="false">
  <defs>
   <linearGradient id="airharp-ivory" x1="0" y1="0" x2=".9" y2="1"><stop stop-color="#e7ffff"/><stop offset=".45" stop-color="#74acff"/><stop offset="1" stop-color="#7850fe"/></linearGradient>
   <linearGradient id="airharp-ebony" x1=".9" y1="0" x2=".1" y2="1"><stop stop-color="#080d2a"/><stop offset=".32" stop-color="#392f8e"/><stop offset=".8" stop-color="#040921"/><stop offset="1" stop-color="#132d82"/></linearGradient>
   <radialGradient id="airharp-floor"><stop stop-color="#17cfff" stop-opacity=".8"/><stop offset="1" stop-color="#3b24db" stop-opacity="0"/></radialGradient>
  </defs>
  <ellipse cx="90" cy="150" rx="88" ry="19" fill="url(#airharp-floor)"/>
  <g fill="url(#airharp-ebony)" stroke="url(#airharp-ivory)" stroke-linejoin="round">
   <g class="studio-grand">
    <path d="M26 105h8l-2 45h-4ZM95 108h9l-2 43h-5ZM145 88h7l-3 47h-3Z"/>
    <path d="M30 79 125 20Q137 16 144 22L92 78Z" />
    <path d="M106 76 124 46" stroke-width="2"/>
    <path d="M22 100 31 77L114 74Q166 62 157 93L102 113H22Z"/>
    <path d="M22 99H102V106H22Z" fill="#c2e9ff"/>${keys}
    <path d="M22 108H102L156 92M31 95H101L145 74" fill="none"/>
    <path d="M61 114h6v18l7 3H55l6-3Z"/>
   </g>
   <g class="studio-drums">
    <path d="M29 65v72l-14 13m14-13 14 13m106-85v72l-14 13m14-13 14 13" fill="none" />
    <ellipse cx="31" cy="64" rx="28" ry="6" transform="rotate(19 31 64)"/>
    <ellipse cx="148" cy="64" rx="28" ry="6" transform="rotate(-19 148 64)"/>
    <path d="M46 73h38v26H46ZM92 73h38v26H92ZM26 101h33v22H26ZM118 101h33v22H118Z"/>
    <circle cx="88" cy="122" r="32" stroke-width="3"/><circle cx="88" cy="122" r="26"/>
   </g>
   <g class="studio-cans">
    <path d="M28 111Q13 26 90 26T151 111H143Q149 41 90 41T37 111Z"/>
    <rect x="21" y="88" width="44" height="65" rx="19" transform="rotate(-15 44 122)"/>
    <rect x="114" y="88" width="44" height="65" rx="19" transform="rotate(15 136 122)"/>
    <ellipse cx="38" cy="121" rx="11" ry="24" transform="rotate(-15 38 121)"/>
    <ellipse cx="141" cy="121" rx="11" ry="24" transform="rotate(15 141 121)"/>
   </g>
  </g>
 </svg>`;
}

export class StudioWorkbench{
 private tool:StudioTool|null=null;
 private pushing=true;
 private nav=document.createElement('nav');
 private context=document.createElement('div');
 private sounds=document.createElement('div');
 private soundAnchor=document.createComment('original Sound Lab anchor');
 private cameraButton=document.createElement('button');
 private cameraStatus=document.createElement('output');
 private cameraHands=0;
 private body=document.getElementById('control-body')!;
 private toolbox=document.querySelector<HTMLElement>('.mode-tabs')!;
 private visualTools:HTMLButtonElement[]=[];
 private soundLab=document.querySelector<HTMLElement>('.sd-lab')!;
 private layout:HTMLElement;
 private focusControls:HTMLButtonElement;
 private lastNonStage:StudioTool='harp';
 private inspectorOpen=new Map<StudioTool,boolean>();
 private expandedTools=new Map<StudioTool,boolean>();
 private settings:{id:string;group:HTMLDetailsElement;frequent:readonly StudioTool[]}[]=[];
 private more=document.createElement('button');
 private shell:HTMLElement;
 private leaveStage:()=>void;
 private enter:(next:StudioTool,previous:StudioTool|null)=>void;
 constructor(shell:HTMLElement,leaveStage:()=>void,enter:(next:StudioTool,previous:StudioTool|null)=>void){
  this.shell=shell;this.leaveStage=leaveStage;this.enter=enter;
  shell.classList.add('studio-workbench');
  this.layout=shell.querySelector('.layout')!;
  this.nav.className='studio-nav';this.nav.setAttribute('aria-label','五大音乐工作室');this.nav.innerHTML=studioIds.map(id=>'<a data-studio="'+id+'" href="'+studioHref(new URL(location.href),studios[id].tools[0])+'">'+icon(svgPaths[id])+'<span>'+studios[id].name+'</span></a>').join('');
  this.nav.insertAdjacentHTML('beforeend',railArt());
  this.layout.prepend(this.nav);
  const label=shell.querySelector('.brand .eyebrow')!;
  label.textContent=label.textContent?.replace('ALAN SOUND LAB /','ALAN AIRHARP')??'ALAN AIRHARP';
  shell.querySelector('#help-button')!.insertAdjacentHTML('afterbegin',icon('M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4.5 2.6Q12 12 12 14m0 3v.1'));
  const starter=shell.querySelector('.studio-empty-starter');
  starter?.insertAdjacentHTML('afterbegin',icon('M4 9v6m4-10v14m4-16v18m4-15v12m4-9v6'));
  const guidance=starter?.querySelector('small');
  if(guidance)guidance.textContent='点此载入 · 划过光弦发声';
  shell.querySelector('#stage-wrap .stage-heading')!.insertAdjacentHTML('beforebegin',lightField());
  this.context.className='studio-context';
  this.context.innerHTML='<div><b class="studio-kicker"></b><h2></h2><p></p></div><div class="studio-actions"><button type="button" class="studio-inspector-toggle" aria-controls="control-body" aria-expanded="false">'+icon(sliders)+'<span>属性与设置</span></button></div>';
  this.toolbox.before(this.context);
  this.toolbox.classList.add('studio-modes');this.toolbox.setAttribute('aria-label','当前工作室工具');
  this.visualTools=( [['时间轴','#vj-timeline'],['电影渲染','#vj-film'],['物理场景','#vj-physics']] as const).map(([label,selector])=>{
   const button=document.createElement('button');button.type='button';button.className='studio-visual-shortcut';button.hidden=true;
   const path=selector==='#vj-timeline'?'M3 6h18M3 12h10m-8 6h14M9 3v18':selector==='#vj-film'?'M3 4h18v16H3zM7 4v16M17 4v16M3 9h4m10 6h4':svgPaths.visual;
   button.innerHTML=icon(path)+'<span>'+label+'</span>';button.setAttribute('aria-controls',selector.slice(1));
   button.onclick=()=>{const detail=this.shell.querySelector<HTMLDetailsElement>(selector);if(!detail?.getClientRects().length)return;detail.open=true;detail.querySelector('summary')?.focus({preventScroll:true});detail.scrollIntoView({block:'start',behavior:'instant'});};
   this.toolbox.append(button);return button;
  });
  this.sounds.className='studio-sound-host';this.sounds.hidden=true;
  shell.querySelector('#stage-wrap')!.before(this.sounds);
  this.soundLab.before(this.soundAnchor);if(this.soundLab instanceof HTMLDetailsElement)this.soundLab.open=false;
  this.prepareInspector();
  this.organizeStage();
  this.cameraButton.type='button';this.cameraButton.className='studio-camera';
  this.cameraStatus.className='studio-camera-status';
  this.cameraStatus.id='studio-camera-state';
  this.cameraStatus.setAttribute('aria-label','手势摄像头状态');
  this.cameraButton.setAttribute('aria-describedby',this.cameraStatus.id);
  this.context.querySelector('.studio-actions')!.prepend(this.cameraStatus,this.cameraButton);
  this.cameraButton.onclick=()=>document.getElementById('camera-button')!.click();
  const src=document.getElementById('camera-button')!;
  const caption=document.createElement('span');
  this.cameraButton.innerHTML=icon('M3 6h12v12H3zM15 10l6-3v10l-6-3');
  this.cameraButton.append(caption);
  const camera=()=>{
   const value=src.textContent??'';
   caption.textContent=value.includes('关闭')?'关闭摄像头':value.includes('取消')?'取消启动':'启用手势摄像头';
   this.cameraButton.setAttribute('aria-pressed',String(value.includes('关闭')));
   this.refreshCamera();
  };
  new MutationObserver(camera).observe(src,{childList:true,subtree:true,characterData:true});camera();
  this.focusControls=this.context.querySelector('.studio-inspector-toggle')!;
  const toggle=document.getElementById('collapse-panel')!;
  const syncInspector=()=>{this.focusControls.setAttribute('aria-expanded',String(!this.body.classList.contains('collapsed')));};
  new MutationObserver(syncInspector).observe(this.body,{attributes:true,attributeFilter:['class']});syncInspector();
  toggle.setAttribute('aria-label','收起属性面板');
  toggle.setAttribute('aria-controls','control-body');
  toggle.addEventListener('click',event=>{
   if(event.isTrusted&&this.body.classList.contains('collapsed'))this.focusControls.focus();
  });
  this.body.addEventListener('keydown',event=>{
   if(event.key!=='Escape'||event.defaultPrevented||this.body.querySelector('.sd-desk-open'))return;
   event.preventDefault();this.focusControls.click();this.focusControls.focus();
  });
  this.focusControls.onclick=()=>{
   toggle.click();
   if(!this.body.classList.contains('collapsed')){
    const panel=this.body.closest('.control-panel');
    if(panel&&panel.getBoundingClientRect().top>innerHeight-120){
     panel.scrollIntoView({block:'start',behavior:'instant'});
     toggle.focus({preventScroll:true});
    }
   }
  };
  this.nav.addEventListener('click',event=>{
   const a=(event.target as Element).closest<HTMLAnchorElement>('a[data-studio]');
   if(!a||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   event.preventDefault();const tool=readStudio(new URL(a.href));this.select(tool,true);
  });
  this.toolbox.querySelectorAll<HTMLButtonElement>('button[id^="mode-"]').forEach(button=>{
   const tool=button.id.slice(5) as StudioTool;
   if(studioFor(tool)){
    button.innerHTML=icon(toolPaths[tool]??svgPaths[studioFor(tool)!])+'<span>'+toolLabels[tool]+'</span>';
    button.addEventListener('click',()=>this.present(tool,this.pushing),{capture:true});
   }
  });
  shell.querySelector('#vj-close')?.addEventListener('click',()=>this.select(this.lastNonStage,true));
  window.addEventListener('popstate',()=>this.select(readStudio(new URL(location.href)),false));
  window.addEventListener('hashchange',()=>this.select(readStudio(new URL(location.href)),false));
 }
 // Keep the actual instrument controls and listeners. The advanced switch
 // only changes visibility; reopening an instrument restores its values.
 private prepareInspector(){
  const sections:[string,string,string,readonly StudioTool[]][]=[
   ['camera-button','摄像头与录制','M3 6h12v12H3zM15 10l6-3v10l-6-3',[]],
   ['pinch-sensitivity','双手识别与校准',svgPaths.gesture,['harp','synth','ball','draw']],
   ['engine','音色与试听',svgPaths.sound,['harp','synth','ball','draw','sound','library']],
   ['scale','音阶与音域',svgPaths.piano,['harp','synth','ball']],
   ['string-physics','音色、琴弦与混音',toolPaths.harp!,['harp','synth','ball','sound']],
   ['arp-toggle','和弦与琶音',svgPaths.rhythm,[]],
   ['visual-theme','舞台与画质',svgPaths.visual,['vj','draw']],
   ['camera-fx','镜头滤镜','M4 7h16M4 17h16M7 4v6M16 14v6',['vj']],
   ['string-fx','光弦效果','M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2Z',[]]
  ];
  const button=this.more;
  button.type='button';
  button.className='studio-more';
  button.onclick=()=>{
   if(!this.tool)return;
   this.expandedTools.set(this.tool,!this.expandedTools.get(this.tool));
   this.organizeInspector(this.tool);
  };
  const anchor=document.createComment('instrument settings');
  this.body.prepend(anchor);
  for(const [id,title,path,frequent] of sections){
   const group=this.body.querySelector<HTMLElement>(`#${id}`)?.closest<HTMLDetailsElement>('.alan-legacy-group');
   const summary=group?.querySelector('summary');
   if(!group||!summary)continue;
   group.id ||= 'settings-'+id;
   summary.innerHTML=icon(path)+'<span>'+title+'</span>';
   this.settings.push({id,group,frequent});
   anchor.before(group);
  }
  // The per-string inspector appears when a string is selected.
  const stringEditor=this.body.querySelector('#string-editor');
  if(stringEditor)this.body.prepend(stringEditor);
  anchor.before(button);
 }
 private organizeInspector(tool:StudioTool){
  const expanded=this.expandedTools.get(tool)??false;
  const lessUsed:string[]=[];
  const secondary=document.createDocumentFragment();
  for(const {id,group,frequent} of this.settings){
   const common=id==='camera-button'||frequent.includes(tool);
   group.hidden=!common&&!expanded;
   if(!common){lessUsed.push(group.id);secondary.append(group);}
   else if(id!=='camera-button')this.more.before(group);
  }
  this.more.after(secondary);
  this.more.hidden=!lessUsed.length;
  this.more.setAttribute('aria-controls',lessUsed.join(' '));
  this.more.setAttribute('aria-expanded',String(expanded));
  this.more.innerHTML=icon(expanded?'M6 15l6-6 6 6':'M6 9l6 6 6-6')+
   '<span>'+(expanded?'收起更多设置':'更多设置 · '+lessUsed.length)+'</span>';
 }
 private organizeStage(){
  const bar=document.createElement('div');
  bar.className='studio-toolbar';
  this.context.before(bar);
  bar.append(this.toolbox,this.context);
  const launcher=document.getElementById('ball-tools')!;
  const options=document.createElement('details');
  options.className='studio-ball-options';
  options.innerHTML='<summary>发球点与物理参数</summary>';
  const body=document.createElement('div');
  for(const child of Array.from(launcher.children)){
   if(!['ball-launch','ball-auto','ball-pause','ball-clear'].includes(child.id))body.append(child);
  }
  options.append(body);
  launcher.append(options);
  const commands=[
   ['tool-play','拨弦','M6 4v16l13-8Z'],['tool-create','手动拉弦',toolPaths.harp!],
   ['tool-move','移动','M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3'],
   ['tool-erase','删除','M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7'],
   ['undo-strings','撤销','M4 12l5-5m-5 5 5 5M5 12h10a5 5 0 0 1 5 5'],
   ['redo-strings','重做','M20 12l-5-5m5 5-5 5M19 12H9a5 5 0 0 0-5 5']
  ];
  for(const [id,label,path] of commands){
   const button=document.getElementById(id);
   if(button)button.innerHTML=icon(path)+'<span>'+label+'</span>';
  }
 }
 setTrackedHands(n:number){if(n!==this.cameraHands){this.cameraHands=n;this.refreshCamera();}}
 refreshCamera(){
  const state=this.shell.dataset.cameraState;
  const text=state==='live'?(this.cameraHands===0?'已开 · 等待手入镜':this.cameraHands+' 只手 · 本机追踪'):state==='starting'?'等待权限或模型':state==='error'?'摄像头未连接 · 可直接演奏':'无需摄像头即可演奏';
  const hint=this.shell.dataset.cameraHint||text;
  if(this.cameraStatus.textContent!==hint)this.cameraStatus.textContent=hint;
 }
 select(tool:StudioTool,push=false,refresh=false){
  if(this.tool===tool&&!refresh)return;
  this.pushing=push;
  try{document.getElementById('mode-'+tool)?.click();}
  finally{this.pushing=true;}
 }
 private present(tool:StudioTool,push:boolean){
  if(tool===this.tool)return;
  const previous=this.tool,group=studioFor(tool)!;
  if(previous)this.inspectorOpen.set(previous,!this.body.classList.contains('collapsed'));
  if((previous==='piano'||previous==='vj')&&previous!==tool)this.leaveStage();
  if(tool!=='piano'&&tool!=='vj')this.lastNonStage=tool;
  this.tool=tool;
  this.organizeInspector(tool);
  // Give the actual live strings, ball launch and drawing surface first
  // position. The DAW keeps its transport above the long arrangement.
  const rail=this.shell.querySelector('.first-play-rail')!,guide=document.getElementById('first-play')!;
  if(group==='gesture')this.shell.querySelector('.stage-footer')!.after(rail,guide);
  else this.context.closest('.studio-toolbar')!.after(rail,guide);
  const expanded=this.inspectorOpen.get(tool)??(!matchMedia('(max-width: 1050px)').matches&&group==='gesture');
  const toggle=document.getElementById('collapse-panel')!;
  if(expanded===this.body.classList.contains('collapsed'))toggle.click();
  this.shell.dataset.studio=group;this.shell.dataset.studioTool=tool;
  if(push){const href=studioHref(new URL(location.href),tool);if(href!==location.pathname+location.search+location.hash)history.pushState({airharpStudio:tool},'',href);}
  this.nav.querySelectorAll<HTMLAnchorElement>('a[data-studio]').forEach(a=>{
   if(a.dataset.studio===group)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  });
  for(const button of this.toolbox.querySelectorAll<HTMLButtonElement>('button[id^="mode-"]')){
   button.hidden=studioFor(button.id.slice(5))!==group;
   const active=button.id==='mode-'+tool;button.dataset.studioActive=String(active);
   if(active)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');
  }
  this.context.querySelector('.studio-kicker')!.textContent=studios[group].english;
  this.context.querySelector('h2')!.textContent=studios[group].name;
  this.context.querySelector('p')!.textContent=studios[group].hint;
  for(const button of this.visualTools)button.hidden=tool!=='vj';
  this.cameraButton.hidden=group!=='gesture';this.cameraStatus.hidden=group!=='gesture';this.refreshCamera();
  const inspector=this.shell.querySelector('.panel-heading h2');if(inspector)inspector.textContent=studios[group].name+' · 属性';
  const sound=tool==='sound'||tool==='library';
  this.sounds.hidden=!sound;
  if(sound){this.sounds.append(this.soundLab);if(this.soundLab instanceof HTMLDetailsElement)this.soundLab.open=true;}
  else if(this.soundLab.parentElement===this.sounds){this.soundAnchor.after(this.soundLab);if(this.soundLab instanceof HTMLDetailsElement)this.soundLab.open=false;}
  this.enter(tool,previous);
 }
}
