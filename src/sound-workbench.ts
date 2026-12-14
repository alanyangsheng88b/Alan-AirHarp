import type {AudioEngine} from './audio-engine';
import type {Patch} from './sound-design-model';
import {SoundMonitor,soundIcon} from './sound-monitor';
import {MONITOR_SIZE} from './sound-monitor-model';
import './sound-workbench.css';

const stages=[
 {id:'osc',label:'音源',code:'OSC',keys:['layer','mix','lfoDepth'],path:'M2 12q5-16 10 0t10 0'},
 {id:'filter',label:'滤波',code:'VCF',keys:['cutoff','q'],path:'M2 5h8c8 0 4 14 12 14M3 20h18'},
 {id:'adsr',label:'包络',code:'ADSR',keys:['attack','decay','sustain','release'],path:'M2 20 6 4l4 9h7l5 7'},
 {id:'send',label:'回声',code:'SEND',keys:['wet'],path:'M3 5v14M9 7v10M15 9v6M21 11v2'},
 {id:'out',label:'总线',code:'OUT',keys:['volume'],path:'M3 9h4l5-4v14l-5-4H3zm13-1q4 4 0 8m3-11q7 7 0 14'},
];
const common=['cutoff','q','attack','release','wet','volume'];

/** Only move the original bound controls while this studio owns the panel.
 * The library, inspector, legacy routes and project listeners keep their DOM. */
export class SoundWorkbench {
 private monitor=new SoundMonitor();
 private wave=new Float32Array(MONITOR_SIZE);
 private scratch=new Float32Array(MONITOR_SIZE);
 private mounted=false;
 private body:HTMLElement;
 private lab:HTMLElement;
 private top:HTMLElement;
 private audio:AudioEngine;
 private shell:HTMLElement;
 private release:(()=>void)[]=[];
 private group='common';
 private refresh:()=>void=()=>{};
 constructor(root:HTMLElement,audio:AudioEngine){
  this.audio=audio;this.lab=root;
  this.body=root.querySelector('.sd-body')!;
  this.top=root.querySelector('.sd-v16-top')!;
  this.shell=root.closest('.shell')!;
  if(!this.shell)return;
  const sync=()=>{
   const on=this.shell.dataset.studioTool==='sound'&&!!root.closest('.studio-sound-host');
   if(this.mounted===on)return;
   if(on)this.mount();else this.unmount();
  };
  new MutationObserver(sync).observe(this.shell,{attributes:true,attributeFilter:['data-studio-tool']});sync();
 }
 update(patch:Patch){
  if(!this.mounted)return;
  const capture=this.audio.readAnalysis('postlimit','postlimit',this.wave,this.scratch,'mono','mono','sound-console');
  this.monitor.update(patch,this.wave,capture);this.refresh();
 }
 private move(node:HTMLElement,target:HTMLElement){
  const slot=document.createComment('sound control');
  node.before(slot);target.append(node);this.release.push(()=>slot.replaceWith(node));
 }
 private mount(){
  this.mounted=true;this.lab.classList.add('sc-active');
  const lab=this.lab,top=this.top;
  const stage=document.createElement('div');stage.className='sc-stage';
  const meters=this.monitor.root;
  const console=document.createElement('div');console.className='sc-synth';
  const presets=document.createElement('div');presets.className='sc-source';
  const signal=document.createElement('div');signal.className='sc-signal';
  signal.setAttribute('role','group');signal.setAttribute('aria-label','选择要调整的声音处理环节');
  signal.innerHTML='<header><b>信号流</b><span>点选调音 · 回声为并联发送</span><button type="button" data-sc-node="common">常用</button></header><div class="sc-pipeline">'+stages.map(({id,label,code,path})=>
   '<button type="button" data-sc-node="'+id+'">'+soundIcon(path)+'<span>'+label+'<small>'+code+'</small></span></button>').join('')+'</div>';
  const heading=document.createElement('div');heading.className='sc-knobs-title';
  heading.innerHTML='<b>常用调音</b><span>上下拖动旋钮 · 双击复位</span>';
  const controls=top.querySelector<HTMLElement>('.sd-quick-grid')!;
  const rows=Array.from(controls.querySelectorAll<HTMLElement>('.sd-quick-row'));
  const select=(id:string,fromUser=false)=>{
   const stage=stages.find(s=>s.id===id);
   this.group=stage?id:'common';
   const keys=stage?.keys??common;
   for(const row of rows){
    const index=keys.indexOf(row.querySelector<HTMLInputElement>('[data-quick]')!.dataset.quick!);
    row.classList.toggle('sc-off',index<0);row.style.order=String(index);
   }
   heading.querySelector('b')!.textContent=stage?stage.label+' · '+stage.code:'常用调音';
   for(const button of signal.querySelectorAll<HTMLElement>('[data-sc-node]'))button.setAttribute('aria-pressed',String(button.dataset.scNode===this.group));
   if(fromUser&&controls.getBoundingClientRect().top>innerHeight-110)heading.scrollIntoView({block:'center'});
  };
  signal.onclick=e=>{const id=(e.target as Element).closest<HTMLElement>('[data-sc-node]')?.dataset.scNode;if(id)select(id,true);};
  select(this.group);
  const project=document.createElement('details');project.className='sc-project';
  project.innerHTML='<summary>工程保存与读取</summary>';
  const pro=document.createElement('details');pro.className='sc-extra';
  pro.innerHTML='<summary>图形调音 · 包络、滤波、XY 与音色对比</summary>';
  const space=document.createElement('details');space.className='sc-extra';
  space.innerHTML='<summary>琴弦、全局效果与输出监看</summary>';
  const toolbar=lab.querySelector<HTMLElement>('.sd-head')!;
  toolbar.after(stage);stage.after(pro,space);
  stage.append(presets,meters,signal,console);
  const actions=top.querySelector<HTMLElement>('.sd-actions')!;
  const presetsGrid=top.querySelector<HTMLElement>('.sd-presets')!;
  const meta=top.querySelector<HTMLElement>('[data-studio-desc]')!;
  const reset=top.querySelector<HTMLElement>('[data-studio=reset]')!.closest<HTMLElement>('.sd-row')!;
  const projectRow=top.querySelector<HTMLElement>('[data-project-save]')!.closest<HTMLElement>('.sd-row')!;
  this.move(presetsGrid,presets);this.move(actions,presets);this.move(meta,presets);
  console.append(heading);this.move(controls,console);this.move(reset,console);
  this.move(projectRow,project);console.append(project);
  // Keep the mode controls inside .sd-v16-top: the existing toggle handlers
  // use it as their event scope. CSS positions this native bar, not a copy.
  this.move(top.querySelector<HTMLElement>('.sd-beginner')!,pro);
  this.move(top.querySelector<HTMLElement>('.sd-library:has([data-legacy-quick])')!,space);
  this.move(this.body.querySelector<HTMLElement>('.sd-desk-wave')!,space);
  this.move(this.body.querySelector<HTMLElement>('.sd-modular')!,this.body);
  const more=top.querySelector<HTMLElement>('[data-studio=pro]')!;
  const show=()=>lab.querySelector<HTMLElement>('.sd-advanced')!.scrollIntoView({block:'start'});
  more.addEventListener('click',show);
  const listen=actions.querySelector<HTMLButtonElement>('[data-studio=listen]')!;
  const original=listen.innerHTML;
  listen.innerHTML=soundIcon('M7 4v16l13-8z')+'<span>按住试听</span>';
  const state=lab.querySelector<HTMLElement>('[data-status]')!;
  const hint=document.createElement('output');hint.className='sc-feedback';hint.setAttribute('aria-live','polite');presets.append(hint);
  this.refresh=()=>{
   const text=state.textContent||'';
   if(hint.textContent!==text)hint.textContent=text;
  };
  this.release.push(()=>{
   more.removeEventListener('click',show);listen.innerHTML=original;
   for(const row of rows){row.classList.remove('sc-off');row.style.removeProperty('order');}
  });
  this.release.unshift(()=>{stage.remove();pro.remove();space.remove();});
  this.monitor.setActive(true);
 }
 private unmount(){
  this.monitor.setActive(false);this.refresh=()=>{};
  this.mounted=false;
  for(const release of this.release.reverse())release();
  this.release=[];this.lab.classList.remove('sc-active');
 }
}
