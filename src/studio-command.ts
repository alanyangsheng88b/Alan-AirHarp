import {studioIds, studios, studioFor, toolLabels, type StudioTool} from './studio-routing.ts';

const aliases: Record<StudioTool,string> = {
 harp:'手势 AI 摄像头 拨弦 拉弦 校准 弦乐 harp strings camera',
 synth:'手势 控制 合成 连续音 手掌 gesture synth',
 ball:'弹球 发球 物理 重力 反弹 ball physics',
 draw:'画画 绘画 手绘 扫描 画线 draw painting',
 piano:'钢琴 琴键 88键 乐谱 五线谱 简谱 跟弹 教学 录音 MIDI keyboard piano score',
 rhythm:'节拍 鼓机 鼓垫 编曲 时间轴 混音 自动化 钢琴卷帘 工程 DAW drums beat arrangement piano roll MIDI',
 sound:'声音 合成 振荡器 信号 包络 滤波器 效果器 示波器 频谱 声谱 DSP FFT scope synth',
 anatomy:'音乐解剖 声音解剖 乐器 声学 科普 频谱 anatomy',
 library:'我的音色库 音色 预设 保存 导入 导出 presets library',
 vj:'视觉 场景 导演 镜头 灯光 粒子 背景 截图 录制 VJ 3D visual',
};
const normalization=(raw:string)=>raw.normalize('NFKC').toLocaleLowerCase().trim();
const catalog=studioIds.flatMap(id=>studios[id].tools.map(tool=>({
 tool, group:studios[id].name, name:toolLabels[tool], id, keys:normalization(aliases[tool]),
})));
export const studioCommands = (query:string) => {
 const q=normalization(query);
 if(!q)return catalog.filter(c=>studios[c.id].tools[0]===c.tool);
 return catalog.map((c,index)=>{
  const name=normalization(c.name),group=normalization(c.group);
  const tokens=q.split(/\s+/);
  if(tokens.some(k=>!name.includes(k)&&!group.includes(k)&&!c.keys.includes(k)))return {c,score:-1,index};
  const score=name===q?80:group===q&&studios[c.id].tools[0]===c.tool?76:name.includes(q)?60:group.includes(q)?40:tokens.reduce((a,k)=>a+(name.includes(k)?8:group.includes(k)?5:2),0);
  return {c,score,index};
 }).filter(r=>r.score>=0).sort((a,b)=>b.score-a.score||a.index-b.index).map(r=>r.c);
};
const icon='<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75"><circle cx="10.7" cy="10.7" r="5.7"/><path d="m15 15 4.7 4.7" stroke-linecap="round"/></svg>';

export function mountStudioCommand(shell:HTMLElement, select:(tool:StudioTool)=>void):void {
 const actions=shell.querySelector('.top-actions');
 if(!actions||typeof HTMLDialogElement==='undefined'||typeof HTMLDialogElement.prototype.showModal!=='function')return;
 const button=document.createElement('button');button.type='button';button.className='button studio-command-launcher';
 button.innerHTML=icon+'<span>查找功能</span><kbd>⌘/Ctrl K</kbd>';
 button.setAttribute('aria-label','查找工作室功能');
 button.setAttribute('aria-keyshortcuts','Control+K Meta+K');button.setAttribute('aria-haspopup','dialog');
 actions.prepend(button);
 const dialog=document.createElement('dialog');
 dialog.className='studio-command';dialog.setAttribute('aria-labelledby','studio-command-title');
 dialog.innerHTML='<div class="studio-command-head"><div><p>ALAN AIRHARP · WORKSPACES</p><h2 id="studio-command-title">查找工作室功能</h2></div><button type="button" aria-label="关闭功能搜索">×</button></div><label class="studio-command-query">'+icon+'<input type="search" aria-label="搜索功能" placeholder="例如：跟弹、鼓机、频谱、场景…" autocomplete="off" spellcheck="false"></label><p class="studio-command-count" role="status"></p><ul class="studio-command-items"></ul><div class="studio-command-footer">↑↓ 选择　 ·　 Enter 打开　 ·　 Esc 返回</div>';
 document.body.append(dialog);
 const input=dialog.querySelector('input')!, results=dialog.querySelector('ul')!, count=dialog.querySelector<HTMLElement>('.studio-command-count')!;
 let index=0, matches=studioCommands(''), origin:HTMLElement|null=null, selection:StudioTool|null=null;
 let rows: HTMLButtonElement[]=[];
 const paint=()=>{
  rows.forEach((row,i)=>row.classList.toggle('is-current',index===i));
 };
 const active=(i:number,focus=false)=>{
  if(!matches.length)return;
  index=(i+matches.length)%matches.length;
  paint();
  if(focus)rows[index]?.focus({preventScroll:true});
  rows[index]?.scrollIntoView({block:'nearest',behavior:'instant'});
 };
 const openTool=(tool:StudioTool)=>{
  selection=tool;
  dialog.close();
  select(tool);
 };
 const render=()=>{
  matches=studioCommands(input.value);
  count.textContent=matches.length?(input.value.trim()?matches.length+' 项功能':'五个工作室'): '没有找到功能，换个关键词试试。';
  index=0; rows=[]; const list=document.createDocumentFragment();
  for(const match of matches){
   const line=document.createElement('li'), row=document.createElement('button'), name=document.createElement('strong'), group=document.createElement('small');
   row.type='button';row.dataset.tool=match.tool;name.textContent=match.name;group.textContent=match.group;
   row.append(name,group);row.onclick=()=>openTool(match.tool);
   row.addEventListener('focus',()=>{index=rows.indexOf(row);paint();});
   rows.push(row);line.append(row);list.append(line);
  }
  results.replaceChildren(list);paint();
 };
 const open=(fromLauncher=false)=>{
  if(dialog.open)return;
  origin=!fromLauncher&&document.activeElement instanceof HTMLElement&&document.activeElement!==document.body?document.activeElement:button;selection=null;
  input.value='';render();dialog.showModal();input.focus();
 };
 button.onclick=()=>open(true);
 dialog.querySelector<HTMLButtonElement>('.studio-command-head button')!.onclick=()=>dialog.close();
 dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
 dialog.addEventListener('close',()=>{
  const target=selection?shell.querySelector<HTMLElement>('.studio-nav a[data-studio="'+studioFor(selection)+'"]'):origin;
  target?.focus({preventScroll:true});
 });
 input.addEventListener('input',render);
 dialog.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dialog.close();return;}
  const onRow=rows.some(row=>row===e.target);
  if((e.key==='ArrowDown'||e.key==='ArrowUp')&&(e.target===input||onRow)){
   if(matches.length){e.preventDefault();active(onRow?index+(e.key==='ArrowDown'?1:-1):e.key==='ArrowDown'?0:matches.length-1,true);}
  }else if(e.key==='Enter'&&e.target===input&&matches[index]){
   e.preventDefault();openTool(matches[index].tool);
  }
 });
 window.addEventListener('keydown',e=>{
  if(!e.isComposing&&!e.repeat&&(e.metaKey||e.ctrlKey)&&!e.altKey&&e.key.toLowerCase()==='k'){
   e.preventDefault();
   if(dialog.open)input.focus();else open();
  }
 });
}
