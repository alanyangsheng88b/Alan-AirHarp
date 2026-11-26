import { DEFAULT_STAGE, type StageConfig, type StageQuality, type StageTheme, type LightStage } from './visual';

type StageDisplay='standard'|'immersive'|'record';
const STORAGE='alan-airharp-v13-stage';
const clamp=(x:number,a:number,b:number)=>Math.min(b,Math.max(a,x));
const themes:Record<StageTheme,string>={neon:'Neon Void · 霓虹虚空',cyber:'Cyber Stage · 赛博舞台',cosmic:'Cosmic Harp · 星云竖琴',minimal:'Minimal Studio · 极简摄影棚',paper:'Paper Strings · 纸面手绘'};
const levels:Record<StageQuality,string>={auto:'自动适配',high:'高画质',balanced:'均衡',power:'省电'};
const slider=(id:string,label:string,v:number,max=2)=>
 '<label class="stage-range">'+label+' <output id="visual-out-'+id+'">'+Math.round(v*100)+'%</output>'+
 '<input id="visual-'+id+'" type="range" min="0" max="'+Math.round(max*100)+'" step="1" value="'+Math.round(v*100)+'"></label>';
const switcher=(id:string,label:string,checked:boolean)=>
 '<label class="stage-toggle"><input type="checkbox" id="visual-'+id+'" '+(checked?'checked':'')+'>'+label+'</label>';

export class StageControls {
 private state:StageConfig={...DEFAULT_STAGE};
 private display:StageDisplay='standard';
 private toolbar:HTMLDivElement;
 private panel:HTMLElement;
 private wrap:HTMLElement;
 private stage:LightStage;
 constructor(panel:HTMLElement,wrap:HTMLElement,stage:LightStage){
   this.panel=panel;this.wrap=wrap;this.stage=stage;
   this.state=this.restore();
   const section=document.createElement('section');section.className='control-section visual-panel';section.id='visual-panel';
   section.innerHTML=
    '<div class="section-tag">07 / CINEMATIC STAGE · 舞台视觉</div>'+
    '<label class="input-label">舞台主题<select id="visual-theme">'+Object.entries(themes).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label>'+
    '<label class="input-label">画质等级<select id="visual-quality">'+Object.entries(levels).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label>'+
    '<div class="stage-switches">'+switcher('bloom','Bloom 光晕',true)+switcher('ripple','能量波纹',true)+switcher('musicReactive','音乐频谱联动',true)+'</div>'+
    slider('intensity','Bloom Intensity · 光晕强度',DEFAULT_STAGE.intensity)+
    slider('radius','Bloom Radius · 光晕半径',DEFAULT_STAGE.radius,1)+
    slider('threshold','Bloom Threshold · 高亮阈值',DEFAULT_STAGE.threshold,1)+
    slider('exposure','Exposure · 曝光',DEFAULT_STAGE.exposure)+
    slider('particles','Particle Intensity · 粒子密度',DEFAULT_STAGE.particles,1)+
    slider('brightness','光弦亮度',DEFAULT_STAGE.brightness)+
    slider('vibration','振动强度',DEFAULT_STAGE.vibration,2)+
    '<button class="button outline" id="visual-reset" type="button">↺ 恢复默认视觉设置</button>';
   this.panel.append(section);
   this.toolbar=document.createElement('div');this.toolbar.className='cinematic-toolbar';
   this.toolbar.innerHTML='<label>舞台显示<select id="stage-display"><option value="standard">标准演奏</option>'+
    '<option value="immersive">沉浸舞台</option><option value="record">录制演出</option></select></label>'+
    '<button id="stage-fullscreen" type="button">⛶ 全屏舞台</button>'+
    '<span id="stage-theme-caption" aria-live="polite">Neon Void</span>';
   this.wrap.append(this.toolbar);
   this.toolbar.addEventListener('pointerdown',e=>e.stopPropagation());
   const exit=document.createElement('button');exit.id='stage-exit';exit.textContent='退出沉浸 / 全屏';
   exit.type='button';exit.hidden=true;this.wrap.append(exit);
   exit.addEventListener('pointerdown',e=>e.stopPropagation());
   exit.addEventListener('click',()=>{this.setDisplay('standard');this.exitFullscreen();});
   (section.querySelector('#visual-theme') as HTMLSelectElement).addEventListener('change',e=>this.patch({theme:(e.target as HTMLSelectElement).value as StageTheme}));
   (section.querySelector('#visual-quality') as HTMLSelectElement).addEventListener('change',e=>this.patch({quality:(e.target as HTMLSelectElement).value as StageQuality}));
   for(const key of ['bloom','ripple','musicReactive'] as const)
     section.querySelector('#visual-'+key)!.addEventListener('change',e=>this.patch({[key]:(e.target as HTMLInputElement).checked}));
   for(const key of ['intensity','radius','threshold','exposure','particles','brightness','vibration'] as const)
     section.querySelector('#visual-'+key)!.addEventListener('input',e=>{
       const value=clamp(Number((e.target as HTMLInputElement).value)/100,0,key==='particles'||key==='radius'||key==='threshold'?1:2);
       this.patch({[key]:value});
     });
   section.querySelector('#visual-reset')!.addEventListener('click',()=>{
     this.state={...DEFAULT_STAGE};this.stage.setConfig(this.state);this.paint();this.persist();
   });
   (this.toolbar.querySelector('#stage-display') as HTMLSelectElement).addEventListener('change',e=>
     this.setDisplay((e.target as HTMLSelectElement).value as StageDisplay));
   this.toolbar.querySelector('#stage-fullscreen')!.addEventListener('click',()=>void this.enterFullscreen());
   document.addEventListener('fullscreenchange',()=>{this.wrap.classList.toggle('cinematic-fullscreen',document.fullscreenElement===this.wrap);this.stage.resize();});
   document.addEventListener('keydown',e=>{if(e.key==='Escape'&&this.display!=='standard')this.setDisplay('standard');});
   this.stage.setConfig(this.state);this.paint();
 }
 private restore():StageConfig{
  try{
   const raw=JSON.parse(localStorage.getItem(STORAGE)||'null') as Partial<StageConfig>|null;
   if(!raw||typeof raw!=='object')return {...DEFAULT_STAGE};
   const result={...DEFAULT_STAGE};
   if(raw.theme&&Object.hasOwn(themes,raw.theme))result.theme=raw.theme;
   if(raw.quality&&Object.hasOwn(levels,raw.quality))result.quality=raw.quality;
   for(const k of ['bloom','ripple','musicReactive'] as const)if(typeof raw[k]==='boolean')result[k]=raw[k];
   for(const k of ['intensity','radius','threshold','exposure','particles','brightness','vibration'] as const){
     if(typeof raw[k]==='number'&&Number.isFinite(raw[k]))result[k]=clamp(raw[k],0,k==='radius'||k==='threshold'||k==='particles'?1:2);
   }
   return result;
  }catch{return {...DEFAULT_STAGE};}
 }
 private persist():void{try{localStorage.setItem(STORAGE,JSON.stringify(this.state));}catch{/* private browsing or storage policy */}}
 private patch(patch:Partial<StageConfig>):void{
  this.state={...this.state,...patch};this.stage.setConfig(patch);this.paint();this.persist();
 }
 private paint():void{
  for(const key of ['theme','quality'] as const)
   (this.panel.querySelector('#visual-'+key) as HTMLSelectElement).value=this.state[key];
  for(const key of ['bloom','ripple','musicReactive'] as const)
   (this.panel.querySelector('#visual-'+key) as HTMLInputElement).checked=this.state[key];
  for(const key of ['intensity','radius','threshold','exposure','particles','brightness','vibration'] as const){
   (this.panel.querySelector('#visual-'+key) as HTMLInputElement).value=String(Math.round(this.state[key]*100));
   (this.panel.querySelector('#visual-out-'+key) as HTMLOutputElement).textContent=Math.round(this.state[key]*100)+'%';
  }
  (this.toolbar.querySelector('#stage-theme-caption') as HTMLElement).textContent=themes[this.state.theme].split(' · ')[0];
 }
 private setDisplay(mode:StageDisplay):void{
  this.display=mode;
  this.wrap.classList.toggle('stage-immersive',mode==='immersive');
  document.body.classList.toggle('airharp-immersive',mode==='immersive');
  document.body.classList.toggle('airharp-record',mode==='record');
  (this.toolbar.querySelector('#stage-display') as HTMLSelectElement).value=mode;
  (this.wrap.querySelector('#stage-exit') as HTMLButtonElement).hidden=mode==='standard'&&!document.fullscreenElement;
  requestAnimationFrame(()=>this.stage.resize());
 }
 private async enterFullscreen():Promise<void>{
  try{
   if(document.fullscreenElement===this.wrap){await document.exitFullscreen();return;}
   if(typeof this.wrap.requestFullscreen==='function'){
     await this.wrap.requestFullscreen();this.wrap.classList.add('cinematic-fullscreen');
   }else this.wrap.classList.toggle('cinematic-fullscreen');
  }catch{this.wrap.classList.toggle('cinematic-fullscreen');}
  (this.wrap.querySelector('#stage-exit') as HTMLButtonElement).hidden=false;
  this.stage.resize();
 }
 private exitFullscreen():void{
  if(document.fullscreenElement)void document.exitFullscreen();
  this.wrap.classList.remove('cinematic-fullscreen');
  (this.wrap.querySelector('#stage-exit') as HTMLButtonElement).hidden=true;
  this.stage.resize();
 }
}
