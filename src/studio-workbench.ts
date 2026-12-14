import {studioIds,studios,studioFor,studioHref,readStudio,toolLabels,type StudioTool} from './studio-routing.ts';
const svgPaths={gesture:'M8 14V7a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.5L4 14a1.5 1.5 0 0 1 2-2Z',piano:'M3 5h18v14H3zM8 5v9m4-9v9m4-9v9M7 14h2m2 0h2m2 0h2',rhythm:'M3 8h3m1 0 3 8 3-12 3 14 2-10h3',sound:'M5 4v16m7-16v16m7-16v16M3 9h4m3 6h4m3-8h4',visual:'M12 3l8 5v8l-8 5-8-5V8zM4 8l8 5 8-5m-8 5v8'};
const toolPaths:Partial<Record<StudioTool,string>>={
 harp:'M5 19c5-3 9-9 11-15l3 4-3 10c-1 2-3 3-6 3H5zm4-3 6-9m-3 11 4-8m-1 9 2-6',
 synth:'M3 12h3l2-7 4 14 4-14 2 7h3',
 ball:'M5 18l4-4 5 3 5-9M17 5a3 3 0 1 0 6 0 3 3 0 0 0-6 0M3 21h17',
 draw:'M3 21l4-1 13-13-4-4L3 16zm11-16 5 5M4 20l2-2',
 anatomy:'M3 18h18M5 16v-5m4 5V7m4 9V4m4 12V9m4 7v-4',
 library:'M3 5v14h18V8h-9L9 5zM10 13h5m-2-2v5',
};
const icon=(path:string)=>'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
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
 private shell:HTMLElement;
 private leaveStage:()=>void;
 private enter:(next:StudioTool,previous:StudioTool|null)=>void;
 constructor(shell:HTMLElement,leaveStage:()=>void,enter:(next:StudioTool,previous:StudioTool|null)=>void){
  this.shell=shell;this.leaveStage=leaveStage;this.enter=enter;
  shell.classList.add('studio-workbench');
  this.layout=shell.querySelector('.layout')!;
  this.nav.className='studio-nav';this.nav.setAttribute('aria-label','五大音乐工作室');this.nav.innerHTML=studioIds.map(id=>'<a data-studio="'+id+'" href="'+studioHref(new URL(location.href),studios[id].tools[0])+'">'+icon(svgPaths[id])+'<span>'+studios[id].name+'</span></a>').join('');
  this.layout.prepend(this.nav);
  this.context.className='studio-context';
  this.context.innerHTML='<div><b class="studio-kicker"></b><h2></h2><p></p></div><div class="studio-actions"><button type="button" class="studio-inspector-toggle" aria-controls="control-body" aria-expanded="false">'+icon(svgPaths.sound)+'<span>属性与设置</span></button></div>';
  this.toolbox.before(this.context);
  this.toolbox.classList.add('studio-modes');this.toolbox.setAttribute('aria-label','当前工作室工具');
  this.visualTools=( [['时间轴','#vj-timeline'],['电影渲染','#vj-film'],['物理场景','#vj-physics']] as const).map(([label,selector])=>{
   const button=document.createElement('button');button.type='button';button.className='studio-visual-shortcut';button.hidden=true;
   button.textContent=label;button.setAttribute('aria-controls',selector.slice(1));
   button.onclick=()=>{const detail=this.shell.querySelector<HTMLDetailsElement>(selector);if(!detail?.getClientRects().length)return;detail.open=true;detail.querySelector('summary')?.focus({preventScroll:true});detail.scrollIntoView({block:'start',behavior:'instant'});};
   this.toolbox.append(button);return button;
  });
  this.sounds.className='studio-sound-host';this.sounds.hidden=true;
  shell.querySelector('#stage-wrap')!.before(this.sounds);
  this.soundLab.before(this.soundAnchor);if(this.soundLab instanceof HTMLDetailsElement)this.soundLab.open=false;
  this.cameraButton.type='button';this.cameraButton.className='studio-camera';
  this.cameraStatus.className='studio-camera-status';
  this.cameraStatus.setAttribute('aria-label','手势摄像头状态');
  this.context.querySelector('.studio-actions')!.prepend(this.cameraStatus,this.cameraButton);
  this.cameraButton.onclick=()=>document.getElementById('camera-button')!.click();
  const src=document.getElementById('camera-button')!;
  const camera=()=>{const value=src.textContent??'';this.cameraButton.textContent=value.includes('关闭')?'关闭摄像头':value.includes('取消')?'取消启动':'启用手势摄像头';this.cameraButton.setAttribute('aria-pressed',String(value.includes('关闭')));this.refreshCamera();};
  new MutationObserver(camera).observe(src,{childList:true,subtree:true,characterData:true});camera();
  this.focusControls=this.context.querySelector('.studio-inspector-toggle')!;
  const toggle=document.getElementById('collapse-panel')!;
  const syncInspector=()=>{this.focusControls.setAttribute('aria-expanded',String(!this.body.classList.contains('collapsed')));};
  new MutationObserver(syncInspector).observe(this.body,{attributes:true,attributeFilter:['class']});syncInspector();
  this.focusControls.onclick=()=>{
   toggle.click();
   if(!this.body.classList.contains('collapsed')){
    const panel=this.body.closest('.control-panel');
    if(panel&&panel.getBoundingClientRect().top>innerHeight-120)panel.scrollIntoView({block:'start',behavior:'instant'});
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
 setTrackedHands(n:number){if(n!==this.cameraHands){this.cameraHands=n;this.refreshCamera();}}
 refreshCamera(){
  const state=this.shell.dataset.cameraState;
  const text=state==='live'?(this.cameraHands===0?'已开 · 等待手入镜':this.cameraHands+' 只手 · 本机追踪'):state==='starting'?'等待权限或模型':state==='error'?'摄像头未连接 · 可直接演奏':'无需摄像头即可演奏';
  if(this.cameraStatus.textContent!==text)this.cameraStatus.textContent=text;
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
  const expanded=this.inspectorOpen.get(tool)??(!matchMedia('(max-width: 1050px)').matches&&!['piano','rhythm','anatomy'].includes(tool));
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
