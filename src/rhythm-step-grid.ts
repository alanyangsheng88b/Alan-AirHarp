import type {RhythmProject} from './rhythm-lab';
import {beatVoices,columns,level,pattern,voiceNames,type BeatVoice,type Stroke} from './rhythm-step-model.ts';

type State={project:RhythmProject;track:number;editBar:number;at:number;playing:boolean};
export type StepHost={
 data:()=>State;
 context:(bar:number,voice:BeatVoice,col:number,resolution:8|16,op:'mute'|'delete'|'velocity'|'paste'|'clear',value?:number)=>string;
 canUndo:()=>boolean;
 stroke:(stroke:Stroke)=>string;
 pad:(kind:BeatVoice,velocity:number,write:boolean)=>void;
 action:(key:string)=>void;
 select:(track:number,at:number)=>void;
};
type Brush=Stroke&{pointer:number};
const tint={kick:'#ff83aa',snare:'#ac98ff',hat:'#4de3fa'};
const prompt='点亮加鼓点，再点取消';
const activeBar=(s:State)=>Math.max(0,Math.min((s.project.bars??1)-1,s.playing?Math.floor(s.at):s.editBar));

/** Small editing surface in the existing DAW. No second clock or project.
 * Hold the bar through pointer-up so an advancing transport cannot paint
 * the next measure. Native vertical pan can cancel a stroke without writing. */
export class StepGrid {
 private host:StepHost;
 private grid:HTMLElement;
 private cells:HTMLButtonElement[][]=[];
 private brush?:Brush;
 private bar=-1;
 private size=0;
 private playhead=-1;
 private playing?:boolean;
 private listen:HTMLButtonElement;
 private undo:HTMLButtonElement;
 private feedback:HTMLElement;
 private indicator:HTMLElement;
 private previous:HTMLButtonElement;
 private next:HTMLButtonElement;
 private buttons:HTMLButtonElement[]=[];
 private resolution:8|16=8;
 private menu:HTMLDialogElement;
 private menuOrigin?:HTMLButtonElement;
 private copied?:number;
 setResolution(resolution:8|16){this.resolution=resolution;this.refresh(this.host.data());}
 closeMenu(){if(this.menu.open)this.menu.close();}
 private openMenu(trigger:HTMLButtonElement,voice:BeatVoice,col:number){
  const s=this.host.data(),bar=this.bar,resolution=this.resolution,cell=pattern(s.project,bar,resolution)[voice][col];
  if(this.menu.open)this.menu.close();
  this.menuOrigin=trigger;
  const label=document.createElement('h3');label.textContent=voiceNames[voice]+' · 第 '+(bar+1)+' 小节 / 第 '+(col+1)+' 格';
  const content=document.createElement('div');content.className='rw-step-menu-actions';
  const job=(op:'mute'|'delete'|'velocity'|'paste'|'clear',value?:number)=>{this.say(this.host.context(bar,voice,col,resolution,op,value));this.refresh(this.host.data());this.closeMenu();};
  const add=(text:string,action:()=>void,disabled=false)=>{
   const b=document.createElement('button');b.type='button';b.textContent=text;b.disabled=disabled;b.onclick=action;content.append(b);
  };
  if(cell.locked){const hint=document.createElement('p');hint.textContent='跨小节共享或叠加的拍点，请在「节奏演奏」编辑原轨。';content.append(hint);}
  const editable=!!cell.hit&&!cell.locked;
  add('添加鼓点',()=>{this.apply({voice,bar,first:col,last:col,enable:true,resolution});this.closeMenu();},!!cell.hit);
  add('删除鼓点',()=>job('delete'),!editable);
  add(cell.hit?.muted?'取消静音':'静音',()=>job('mute'),!editable);
  add('复制力度',()=>{if(cell.hit)this.copied=cell.hit.velocity;this.say('已复制该鼓点的力度');this.closeMenu();},!editable);
  add('粘贴鼓点',()=>job('paste',this.copied),cell.locked||this.copied===undefined);
  if(editable){const l=document.createElement('label');l.textContent='力度 %';const i=document.createElement('input');i.type='number';i.min='5';i.max='100';i.value=String(Math.round(cell.hit!.velocity*100));l.append(i);content.append(l);add('应用力度',()=>{if(i.value&&i.checkValidity())job('velocity',Number(i.value)/100);});}
  add('清空本小节可编辑鼓点',()=>{if(window.confirm('只清空本小节未共享、没有关联音符的底鼓、军鼓和闭镲？'))job('clear');});
  add('关闭',()=>this.closeMenu());
  this.menu.replaceChildren(label,content);this.menu.showModal();
 }
 private statusTimer=0;
 constructor(panel:HTMLElement,host:StepHost,icon:(name:string)=>string){
  this.host=host;
  this.listen=panel.querySelector<HTMLButtonElement>('[data-rw=listen]')!;
  this.listen.onclick=()=>host.action('listen');
  const area=document.createElement('section');area.className='rw-surface rw-beats';area.setAttribute('aria-label','点格子打节拍');
  area.innerHTML=`<header><b>${icon('studio')}点格子</b>
   <span data-rw="beatHint" role="status">${prompt}</span>
   <div class="rw-bar"><button type="button" data-rw="beatPrev" aria-label="上一小节">‹</button>
   <span data-rw="beatBar"></span>
   <button type="button" data-rw="beatNext" aria-label="下一小节">›</button></div>
   <button type="button" data-rw="beatUndo" aria-label="撤销上一步">${icon('beatUndo')}撤销</button></header>
   <div class="rw-steps"></div>`;
  panel.querySelector('.rw-project')!.after(area);
  this.grid=area.querySelector('.rw-steps')!;
  this.menu=document.createElement('dialog');this.menu.className='rw-step-menu';this.menu.setAttribute('aria-label','节拍快捷菜单');
  this.menu.onclose=()=>{this.menuOrigin?.focus();this.menuOrigin=undefined;};
  area.append(this.menu);
  this.feedback=area.querySelector('[data-rw=beatHint]')!;
  this.indicator=area.querySelector('[data-rw=beatBar]')!;
  this.previous=area.querySelector('[data-rw=beatPrev]')!;
  this.next=area.querySelector('[data-rw=beatNext]')!;
  this.undo=area.querySelector('[data-rw=beatUndo]')!;
  this.previous.onclick=()=>host.select(host.data().track,Math.max(0,this.bar-1));
  this.next.onclick=()=>host.select(host.data().track,Math.min((host.data().project.bars??1)-1,this.bar+1));
  this.undo.onclick=()=>{host.action('beatUndo');this.refresh(host.data());this.say('已撤销上一步');};
  panel.querySelector<HTMLButtonElement>('[data-rw=beatJump]')!.onclick=()=>{
   area.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  };
  for(const voice of beatVoices){
   const b=document.createElement('button');
   b.type='button';b.dataset.rwAudition=voice;b.style.setProperty('--tone',tint[voice]);
   b.innerHTML=icon(voice)+'<span>'+voiceNames[voice]+'</span>';
   b.setAttribute('aria-label','试听'+voiceNames[voice]);b.title='单独试听'+voiceNames[voice];
   b.onclick=()=>{host.pad(voice,level[voice],false);this.say('试听'+voiceNames[voice]+' · 未录入');};
   this.buttons.push(b);
  }
  this.refresh(host.data());this.transport(host.data());
 }
 private say(text:string){
  this.feedback.textContent=text;
  clearTimeout(this.statusTimer);
  this.statusTimer=window.setTimeout(()=>{this.feedback.textContent=prompt;},2100);
 }
 private build(size:number){
  this.brush=undefined;this.size=size;this.playhead=-1;
  this.grid.replaceChildren();this.grid.style.setProperty('--rw-steps',String(size));
  this.grid.dataset.wide=String(size>8);
  this.cells=beatVoices.map((voice,row)=>{
   this.grid.append(this.buttons[row]);
   const cells=Array.from({length:size},(_,col)=>{
    const b=document.createElement('button');
    b.type='button';b.dataset.rwStep=voice+':'+col;b.style.setProperty('--tone',tint[voice]);
    b.dataset.accent=String(col%(this.resolution===16?4:2)===0);
    b.innerHTML='<i aria-hidden="true"></i>';
    b.tabIndex=col===0?0:-1;
    b.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();this.openMenu(b,voice,col);};
    b.onkeydown=e=>{
     if((e.shiftKey&&e.key==='F10')||e.key==='ContextMenu'){e.preventDefault();e.stopPropagation();this.openMenu(b,voice,col);return;}
     if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();e.stopPropagation();this.say(this.host.context(this.bar,voice,col,this.resolution,'delete'));this.refresh(this.host.data());return;}
     const direction=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
     if(!direction)return;
     e.preventDefault();e.stopPropagation();
     const next=cells[(col+size+direction)%size];b.tabIndex=-1;next.tabIndex=0;next.focus();
    };
    const begin=():Stroke=>({voice,bar:this.bar,first:col,last:col,resolution:this.resolution,enable:b.getAttribute('aria-pressed')!=='true'});
    b.onpointerdown=e=>{
     if(e.button!==0||e.ctrlKey||this.brush)return;
     e.stopPropagation();b.setPointerCapture(e.pointerId);
     this.brush={...begin(),pointer:e.pointerId};this.preview(row);
    };
    b.onpointermove=e=>{
     const brush=this.brush;
     if(!brush||brush.pointer!==e.pointerId)return;
     const target=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLButtonElement>('[data-rw-step]');
     if(!target)return;
     const index=cells.indexOf(target);
     if(index<0||index===brush.last)return;
     brush.last=index;this.preview(row);
    };
    b.onpointerup=e=>{
     const brush=this.brush;
     if(!brush||brush.pointer!==e.pointerId)return;
     e.stopPropagation();this.brush=undefined;this.preview(row);this.apply(brush);
    };
    b.onlostpointercapture=b.onpointercancel=e=>{
     if(this.brush?.pointer===e.pointerId){this.brush=undefined;this.preview(row);}
    };
    b.onclick=e=>{if(e.detail===0&&!this.brush)this.apply(begin());};
    this.grid.append(b);return b;
   });
   return cells;
  });
 }
 private preview(row:number){
  const brush=this.brush;
  this.cells[row].forEach((b,i)=>{
   if(brush&&i>=Math.min(brush.first,brush.last)&&i<=Math.max(brush.first,brush.last))b.dataset.paint=brush.enable?'add':'erase';
   else delete b.dataset.paint;
  });
 }
 private apply(stroke:Stroke){
  this.say(this.host.stroke(stroke));this.refresh(this.host.data());
 }
 refresh(s:State){
  const size=columns(s.project.meter,this.resolution),bars=s.project.bars??1;
  if(size!==this.size)this.build(size);
  this.bar=this.brush?.bar??activeBar(s);
  const rows=pattern(s.project,this.bar,this.resolution);
  this.indicator.parentElement!.hidden=bars===1;
  this.indicator.textContent=(this.bar+1)+' / '+bars;
  this.previous.disabled=this.bar===0;this.next.disabled=this.bar===bars-1;
  for(const [row,voice] of beatVoices.entries())for(const [i,b] of this.cells[row].entries()){
   const cell=rows[voice][i];
   b.setAttribute('aria-pressed',String(cell.on));b.setAttribute('aria-disabled',String(!!cell.locked));
   b.title=voiceNames[voice]+' · 第 '+(i+1)+' 格'+(cell.locked?' · 跨小节或叠加鼓点':cell.on?' · 点按取消':' · 点按加入');
   b.setAttribute('aria-label',b.title);
  }
  this.undo.disabled=!this.host.canUndo();
 }
 transport(s:State){
  if(this.playing!==s.playing){
   this.playing=s.playing;this.listen.setAttribute('aria-pressed',String(s.playing));
   this.listen.querySelector('span')!.textContent=s.playing?'暂停':'听节奏';
  }
  if(this.undo.disabled===this.host.canUndo())this.undo.disabled=!this.host.canUndo();
  if(!this.brush&&activeBar(s)!==this.bar)this.refresh(s);
  const col=s.playing&&Math.floor(s.at)===this.bar?Math.floor((s.at%1)*this.size):-1;
  if(this.playhead===col)return;
  for(const row of this.cells){
   if(this.playhead>=0)row[this.playhead]?.removeAttribute('data-playing');
   if(col>=0)row[col].dataset.playing='true';
  }
  this.playhead=col;
 }
}
