import {scenes} from './scenes';
import './look-sheet.css';
import './visual-desk.css';

const paths={
  scene:'M3 4h18v16H3zM4 17l6-6 4 4 3-3 4 4M16 8h.1',
  light:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
  lens:'M3 6h13v12H3zM16 10l5-3v10l-5-3',
  direct:'M3 7l17-4 1 4-17 4zM4 11h17v9H4zM8 6l4 3m2-5 4 3',
  sound:'M3 10v4m4-8v12m5-15v18m5-15v12m4-8v4',
  play:'M7 4l13 8-13 8z',stop:'M6 6h12v12H6z',
  expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  shot:'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  orbit:'M20 6l-1 5-5-1M4 12a8 8 0 0 1 15-3M4 18l1-5 5 1m10-2a8 8 0 0 1-15 3',
};
const icon=(name:keyof typeof paths)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
const tabs=[['scene','场景库'],['light','光效'],['lens','镜头'],['direct','导演']] as const;
const cards=['crystal','galaxy','tunnel','ocean','laser','kaleido'] as const;
type Host={camera:(angle:number,elevation:number)=>void;audition:()=>void};

// The same native inputs, timeline, renderer and media controls are moved,
// never cloned. Restore their original parents for piano, the DAW and the
// legacy route. This preserves handler identity, focus behavior and presets.
export class VisualDesk{
  private root=document.createElement('div');
  private restore:Array<()=>void>=[];
  private ranges:Array<{input:HTMLInputElement;output:HTMLOutputElement}>=[];
  private cards:HTMLButtonElement[]=[];
  private preview:HTMLButtonElement;
  private wave:HTMLElement;
  private frameSize:HTMLElement;
  private state='';
  private scene=-1;
  orbitSpeed=1;
  distance=8.5;

  constructor(panel:HTMLElement,host:Host){
    const root=this.root;
    root.className='vd-grid';
    root.innerHTML=`
     <div class="vd-program">
       <div class="vd-stage">
        <div class="vd-bar"><span class="vd-mark">${icon('sound')}实时舞台</span><div class="vd-scene"></div><span class="vd-live"></span></div>
        <div class="vd-monitor"></div>
        <div class="vd-transport"><button type="button" id="vd-audition"></button><div class="vd-wave"></div></div>
       </div>
       <div class="vd-source"></div>
       <div class="vd-track"></div>
     </div>
     <aside class="vd-inspector" aria-label="视觉工作室属性">
      <div class="vd-catalog">
       <div class="vd-tabs">${tabs.map(([key,name])=>'<button type="button" aria-controls="vd-'+key+'" data-vd-tab="'+key+'">'+icon(key)+name+'</button>').join('')}</div>
       <div id="vd-scene">
         <div class="vd-looks"></div>
         <div class="vd-row vd-style"></div>
       </div>
       <div id="vd-light" class="vd-group" hidden></div>
       <div id="vd-lens" class="vd-group" hidden>
         <div class="vd-views"><button type="button" data-view="0">正面</button><button type="button" data-view="1">俯视</button><button type="button" data-view="2">${icon('orbit')}复位</button></div>
         <label>镜头距离<input type="range" min="55" max="140" value="85" id="vd-distance"></label>
         <label>环绕速度<input type="range" min="10" max="250" value="100" id="vd-speed"></label>
         <p>拖动画面可自由旋转。隧道使用固定机位，自动化关键帧优先。</p>
       </div>
       <div id="vd-direct" class="vd-group" hidden>
        <p>自动切景会在节拍锁定、乐段变化时触发。没有音乐时，点「试听节拍」。</p>
       </div>
      </div>
      <section class="vd-box vd-tone"><h3>${icon('light')}画面与律动</h3></section>
      <section class="vd-box vd-motion"></section>
      <section class="vd-box vd-render"><h3>${icon('light')}渲染质量</h3><div class="vd-res"></div><p class="vd-frame-size" id="vd-frame-size">等待画面</p><div class="vd-stats"></div></section>
     </aside>
    `;
    panel.prepend(root);
    panel.classList.add('vd-active');
    const get=<E extends HTMLElement=HTMLElement>(selector:string)=>root.querySelector<E>(selector)!;
    const move=(slot:string,...selectors:string[])=>{
      const group=get(slot);
      for(const selector of selectors){
        const element=panel.querySelector<HTMLElement>(selector)!;
        const node=element.closest('label')??element;
        const bookmark=document.createComment('vj');
        node.before(bookmark);group.append(node);
        this.restore.push(()=>bookmark.replaceWith(node));
      }
    };
    move('.vd-scene','#vj-scene');
    move('.vd-live','#vj-fps','#vj-full');
    move('.vd-monitor','.vj-screen');
    move('.vd-wave','#vj-spectrum');
    this.wave=get('.vd-wave');
    move('.vd-transport','#vj-shot','#vj-record');
    move('.vd-source','#vj-source','#vj-file','#vj-start');
    move('.vd-track','#vj-timeline');
    move('.vd-style','#vj-style');
    move('#vd-light','#vj-vignette','#vj-grain','#vj-feedback');
    move('#vd-lens','#vj-aspect');
    move('#vd-direct','#vj-strict','#vj-gesture','#vj-reduce');
    move('.vd-tone','#vj-exposure','#vj-bloom','#vj-power','#vj-drive');
    move('.vd-motion','#vj-orbit','#vj-auto');
    move('.vd-res','#vj-quality','#vj-adaptive');
    this.frameSize=get('.vd-frame-size');
    const quality=get<HTMLSelectElement>('#vj-quality'),description=quality.getAttribute('aria-describedby');
    const originalLabels=[...quality.options].map(option=>option.text);
    const tierLabels=['流畅','标准','高精度'];
    [...quality.options].forEach((option,index)=>{option.text=tierLabels[index]??option.text;});
    quality.setAttribute('aria-describedby',[description,'vd-frame-size'].filter(Boolean).join(' '));
    this.restore.push(()=>{
      [...quality.options].forEach((option,index)=>{option.text=originalLabels[index]??option.text;});
      if(description===null)quality.removeAttribute('aria-describedby');else quality.setAttribute('aria-describedby',description);
    });
    move('.vd-stats','#vj-physical-mode');
    for(const [id,symbol] of [['vj-full','expand'],['vj-shot','shot']] as const){
      const button=get('#'+id),old=button.innerHTML,aria=button.getAttribute('aria-label');
      button.setAttribute('aria-label',aria??button.textContent??id);
      button.innerHTML=icon(symbol)+'<span>'+button.textContent+'</span>';
      this.restore.push(()=>{button.innerHTML=old;if(aria===null)button.removeAttribute('aria-label');});
    }
    const activate=(key:string)=>{
      for(const b of root.querySelectorAll<HTMLButtonElement>('[data-vd-tab]')){
        const selected=b.dataset.vdTab===key;
        b.setAttribute('aria-pressed',String(selected));
        get('#'+b.getAttribute('aria-controls')).hidden=!selected;
      }
    };
    for(const b of root.querySelectorAll<HTMLButtonElement>('[data-vd-tab]'))b.onclick=()=>activate(b.dataset.vdTab!);
    activate('scene');
    const scene=get<HTMLSelectElement>('#vj-scene');
    this.cards=cards.map((id,i)=>{
      const index=scenes.findIndex(item=>item.id===id);
      const button=document.createElement('button');
      button.type='button';button.className='vj-look-card';
      button.dataset.sceneId=id;button.value=String(index);
      button.innerHTML='<i aria-hidden="true" style="background-position:'+i%3*50+'% '+Math.floor(i/3)*100+'%"></i><span>'+scenes[index].label+'</span>';
      button.onclick=()=>{scene.value=button.value;scene.dispatchEvent(new Event('change',{bubbles:true}));};
      get('.vd-looks').append(button);
      return button;
    });
    this.preview=get<HTMLButtonElement>('#vd-audition');
    this.preview.onclick=host.audition;
    const distance=get<HTMLInputElement>('#vd-distance'),speed=get<HTMLInputElement>('#vd-speed');
    distance.oninput=()=>{this.distance=Number(distance.value)/10;};
    speed.oninput=()=>{this.orbitSpeed=Number(speed.value)/100;};
    for(const b of root.querySelectorAll<HTMLButtonElement>('[data-view]'))b.onclick=()=>{
      const pose=Number(b.dataset.view),orbit=get<HTMLInputElement>('#vj-orbit');
      orbit.checked=pose===2;
      if(pose===2){this.distance=8.5;this.orbitSpeed=1;distance.value='85';speed.value='100';this.syncRanges();}
      host.camera(pose===2?.65:0,pose===1?1.14:pose===2?.35:.04);
    };
    for(const input of root.querySelectorAll<HTMLInputElement>('.vd-inspector input[type=range]')){
      const output=document.createElement('output');output.htmlFor.add(input.id);
      input.after(output);this.ranges.push({input,output});
      this.restore.push(()=>output.remove());
    }
    root.addEventListener('input',()=>this.syncRanges());
    this.update(Number(scene.value),false);
  }
  private syncRanges(){
    for(const {input,output} of this.ranges){
      const value=input.id==='vd-distance'?(Number(input.value)/10).toFixed(1):input.id==='vd-speed'?(Number(input.value)/100).toFixed(2)+'×':input.value+'%';
      if(output.value!==value)output.value=value;
    }
  }
  update(index:number,playing:boolean,signal?:boolean){
    if(signal!==undefined)this.wave.toggleAttribute('data-signal',signal);
    if(this.scene!==index){
      this.scene=index;
      for(const button of this.cards)button.setAttribute('aria-pressed',String(Number(button.value)===index));
    }
    const state=playing?'停止节拍':'试听节拍';
    if(this.state!==state){
      this.state=state;
      this.preview.innerHTML=icon(playing?'stop':'play')+state;
      this.preview.setAttribute('aria-pressed',String(playing));
    }
    this.syncRanges();
  }
  renderSize(width:number,height:number,scale:number,adaptive:boolean,recording:boolean){
    const next='实际画面 '+width+' × '+height+' px · '+Math.round(scale*100)+'%'+(recording?' · 录制锁定':adaptive?' · 自动调整':'');
    if(this.frameSize.textContent!==next)this.frameSize.textContent=next;
  }
  destroy(){
    this.restore.reverse().forEach(fn=>fn());
    this.root.parentElement?.classList.remove('vd-active');
    this.root.remove();
  }
}
