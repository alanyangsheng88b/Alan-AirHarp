export const stringWidths={thin:.85,normal:1.45,thick:2.5,xl:3.3} as const;
export const clampWidth=(n:number)=>Number.isFinite(n)?Math.max(.7,Math.min(4,n)):stringWidths.thick;
export type ContextItem={label:string;run:()=>void;disabled?:boolean};
export function showPlayerMenu(owner:HTMLElement,x:number,y:number,items:ContextItem[]){
 document.querySelector('.harp-player-menu')?.remove();
 const menu=document.createElement('div');menu.className='harp-player-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','光弦快捷编辑');
 const ctl=new AbortController(),signal=ctl.signal;
 const close=(focus=false)=>{ctl.abort();menu.remove();if(focus)owner.focus({preventScroll:true});};
 const buttons=items.map(item=>{
  const b=document.createElement('button');b.type='button';b.textContent=item.label;b.disabled=!!item.disabled;b.setAttribute('role','menuitem');
  b.addEventListener('click',()=>{close();item.run();}, {signal});menu.append(b);return b;
 }).filter(b=>!b.disabled);
 document.body.append(menu);menu.style.left=Math.max(4,Math.min(x,innerWidth-menu.offsetWidth-6))+'px';menu.style.top=Math.max(4,Math.min(y,innerHeight-menu.offsetHeight-6))+'px';
 menu.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return;}
  if(e.key==='Tab'){close();return;}
  const current=buttons.indexOf(document.activeElement as HTMLButtonElement);
  if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)&&buttons.length){e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(current+buttons.length+(e.key==='ArrowDown'?1:-1))%buttons.length].focus();}
 },{signal});
 document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target as Node))close();},{signal});
 window.addEventListener('resize',()=>close(),{signal});
 buttons[0]?.focus({preventScroll:true});
}
