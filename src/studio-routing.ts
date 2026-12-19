export const studios = {
  gesture: {name:'手势演奏',english:'GESTURE STUDIO',hint:'双手追踪 · 光弦、合成、弹球与绘画',tools:['harp','synth','ball','draw']},
  piano: {name:'钢琴演奏',english:'PIANO STUDIO',hint:'88 键、三种输入、跟弹、录音与 MIDI',tools:['piano']},
  rhythm: {name:'音乐节拍',english:'RHYTHM & BEAT',hint:'鼓机、音符、编曲、混音与自动化',tools:['rhythm']},
  sound: {name:'声音实验室',english:'SOUND LAB',hint:'合成、DSP、声音解剖与音色库',tools:['sound','anatomy','library']},
  visual: {name:'视觉工作室',english:'VISUAL STUDIO',hint:'实时 3D、VJ 场景、智能导演与画面录制',tools:['vj']},
} as const;
export type StudioId=keyof typeof studios;
export type StudioTool=(typeof studios)[StudioId]['tools'][number];
export const studioIds=Object.keys(studios) as StudioId[];
export const toolLabels:Record<StudioTool,string>={harp:'空中光弦',synth:'手势合成',ball:'弹球音乐',draw:'音乐绘画',piano:'钢琴工作台',rhythm:'节拍与编曲',sound:'合成器与 DSP',anatomy:'声音解剖',library:'我的音色库',vj:'实时 3D 舞台'};
export const studioFor=(tool:string):StudioId|undefined=>studioIds.find(id=>(studios[id].tools as readonly string[]).includes(tool));
const aliases:Record<string,StudioTool>={strings:'harp',keyboard:'piano',beat:'rhythm',beats:'rhythm',effects:'sound',visuals:'vj','sound-lab':'sound'};
const alias=(value:string)=>Object.hasOwn(aliases,value)?aliases[value]:value;
export function readStudio(url:URL):StudioTool{
  const hash=url.hash.slice(1).replace(/^mode-/,'');
  const raw=alias(url.searchParams.get('studio')??url.searchParams.get('mode')??hash);
  const choice=alias(url.searchParams.get('tool')??'');
  if(studioIds.includes(raw as StudioId)){
    const id=raw as StudioId;
    return studioFor(choice)===id?choice as StudioTool:studios[id].tools[0];
  }
  return studioFor(raw)?raw as StudioTool:'harp';
}
export function studioHref(url:URL,tool:StudioTool):string{
 const next=new URL(url),group=studioFor(tool)!;
 next.searchParams.set('studio',group);next.searchParams.delete('mode');
 if(tool===studios[group].tools[0])next.searchParams.delete('tool');else next.searchParams.set('tool',tool);
 if(studioFor(next.hash.slice(1).replace(/^mode-/,'')))next.hash='';
 return next.pathname+next.search+next.hash;
}
export const isClassicStudio=(url:URL)=>url.searchParams.get('layout')==='classic'||url.searchParams.has('smoke')&&!url.searchParams.has('studio')&&!url.searchParams.has('mode')&&!url.hash;
