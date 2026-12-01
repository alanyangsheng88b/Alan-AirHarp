export const fxKinds=['eq','distortion','compressor','delay','reverb','chorus','phaser'] as const;
export type FxKind=typeof fxKinds[number];
export type Port='input'|'output'|FxKind;
export type Cable={from:Port;to:Port};
export type InsertPort='input'|'output'|`insert:${number}`;
export type InsertCable={from:InsertPort;to:InsertPort};
export type FxInsert={id:number;name:string;bypass?:boolean;patch:TrackFx};
export type UnifiedPort=Port|`insert:${number}`;
export type UnifiedCable={from:UnifiedPort;to:UnifiedPort};
export type MacroBinding={path:number[];param:FxNumber;min:number;max:number;curve:'linear'|'ease-in'|'ease-out'};
export type MacroCurve='step'|'linear'|'ease-in'|'ease-out'|'bezier';
export type MacroKey={beat:number;value:number;curve:MacroCurve;handles?:[number,number]};
export const macroCurves:readonly MacroCurve[]=['step','linear','ease-in','ease-out','bezier'];
export type FxMacro={name:string;value:number;bindings:MacroBinding[];automation?:MacroKey[]};
export type UnifiedLayout={nodes:{port:UnifiedPort;x:number;y:number}[];view:{x:number;y:number;w:number;h:number}};
export type TrackFx={unifiedLayout?:UnifiedLayout;unifiedGraph?:UnifiedCable[];macros?:FxMacro[];insertGraph?:InsertCable[];inserts?:FxInsert[];graph?:Cable[];order:FxKind[];enabled:FxKind[];gain:number;eq:number;drive:number;threshold:number;ratio:number;delayTime:number;feedback:number;delayWet:number;sync:'free'|'4n'|'8n'|'8d'|'8t'|'16n';reverbWet:number;chorusWet:number;phaserWet:number};
export const trackFxDefaults:TrackFx={order:[...fxKinds],enabled:[],gain:1,eq:0,drive:.3,threshold:-18,ratio:3,delayTime:.3,feedback:.3,delayWet:.3,sync:'free',reverbWet:.25,chorusWet:.3,phaserWet:.3};
export const fxBounds={gain:[0,1,.01],eq:[-12,12,.5],drive:[0,1,.01],threshold:[-48,0,1],ratio:[1,12,.1],delayTime:[.01,1.5,.005],feedback:[0,.65,.01],delayWet:[0,.8,.01],reverbWet:[0,.7,.01],chorusWet:[0,.6,.01],phaserWet:[0,.6,.01]} as const;
export type FxNumber=keyof typeof fxBounds;
export function sanitizeTrackFx(v:unknown,allowInserts=true,depth=0):TrackFx{
 const raw=v&&typeof v==='object'?v as Record<string,unknown>:{},p:TrackFx={...trackFxDefaults,order:[...fxKinds],enabled:[]};
 const valid=(x:unknown):x is FxKind=>typeof x==='string'&&(fxKinds as readonly string[]).includes(x);
 if(Array.isArray(raw.order))p.order=[...new Set([...raw.order.filter(valid),...fxKinds])];
 if(Array.isArray(raw.enabled))p.enabled=[...new Set(raw.enabled.filter(valid))];
 for(const k of Object.keys(fxBounds) as FxNumber[]){const x=raw[k],b=fxBounds[k];if(typeof x==='number'&&Number.isFinite(x))p[k]=Math.max(b[0],Math.min(b[1],x));}
 if(['free','4n','8n','8d','8t','16n'].includes(String(raw.sync)))p.sync=raw.sync as TrackFx['sync'];
 if(raw.graph!==undefined)try{p.graph=validateGraph(raw.graph);}catch{/* Fall back to the previous serial topology for invalid imports. */}
 if(allowInserts&&depth<2&&Array.isArray(raw.inserts)){const ids=new Set<number>();p.inserts=[];for(const item of raw.inserts.slice(0,depth===0?4:2)){if(!item||!Number.isSafeInteger(item.id)||item.id<1||ids.has(item.id)||typeof item.name!=='string'||!item.patch||typeof item.patch!=='object')continue;ids.add(item.id);p.inserts.push({id:item.id,name:item.name.slice(0,40)||'DSP 子图',...(item.bypass===true?{bypass:true}:{}),patch:sanitizeTrackFx(item.patch,true,depth+1)});}}
 if(raw.insertGraph!==undefined)try{p.insertGraph=validateInsertGraph(raw.insertGraph,p.inserts??[]);}catch{/* Invalid or stale instance routing restores legacy serial routing. */}
 if(raw.unifiedGraph!==undefined)try{p.unifiedGraph=validateUnifiedGraph(raw.unifiedGraph,p.inserts??[]);}catch{/* Keep the legacy routing if imported unified routing is invalid. */}
 if(raw.unifiedLayout!==undefined)p.unifiedLayout=sanitizeUnifiedLayout(raw.unifiedLayout,p.inserts??[]);
 if(Array.isArray(raw.macros))p.macros=sanitizeMacros(raw.macros,p);
 return p;
}
export const TRACK_COUNT=10;
export function sanitizeTrackFxList(v:unknown):TrackFx[]{return Array.from({length:TRACK_COUNT},(_,i)=>sanitizeTrackFx(Array.isArray(v)?v[i]:undefined));}
export function fxDelay(p:TrackFx,bpm:number){const division={'4n':1,'8n':.5,'8d':.75,'8t':1/3,'16n':.25};return Math.max(.01,Math.min(1.5,p.sync==='free'?p.delayTime:60/Math.max(30,Math.min(240,Number.isFinite(bpm)?bpm:120))*division[p.sync]));}
export const rackKey=(p:TrackFx):string=>p.order.filter(k=>p.enabled.includes(k)).join(',')+(p.graph?':'+JSON.stringify(p.graph):'')+(p.inserts?.length?':inserts:'+JSON.stringify(p.inserts.map(i=>[i.id,rackKey(i.patch)])):'')+(p.insertGraph?':insertGraph:'+JSON.stringify(p.insertGraph):'')+(p.unifiedGraph?':unified:'+JSON.stringify(p.unifiedGraph):'');
export function moveFx(p:TrackFx,key:FxKind,delta:number){const order=[...p.order],i=order.indexOf(key),j=Math.max(0,Math.min(order.length-1,i+delta));if(i<0||i===j)return p;order.splice(i,1);order.splice(j,0,key);return {...p,order};}

export function validateGraph(raw:unknown):Cable[]{if(!Array.isArray(raw)||raw.length>40)throw Error('无效连接数量');const ports:Port[]=['input',...fxKinds,'output'],seen=new Set<string>();const edges:Cable[]=raw.map((e:Cable)=>{if(!e||!ports.includes(e.from)||!ports.includes(e.to)||e.from==='output'||e.to==='input'||e.from===e.to||seen.has(e.from+'>'+e.to))throw Error('无效连接');seen.add(e.from+'>'+e.to);return {from:e.from,to:e.to};});const visiting=new Set<Port>(),done=new Set<Port>();const walk=(p:Port)=>{if(visiting.has(p))throw Error('禁止反馈环');if(done.has(p))return;visiting.add(p);for(const e of edges)if(e.from===p)walk(e.to);visiting.delete(p);done.add(p);};for(const p of ports)walk(p);const reachable=new Set<Port>();const reach=(p:Port)=>{if(reachable.has(p))return;reachable.add(p);for(const e of edges)if(e.from===p)reach(e.to);};reach('input');if(!reachable.has('output'))throw Error('需要至少一条输入到输出的路径');return edges;}
export function serialGraph(p:TrackFx):Cable[]{const ports:Port[]=['input',...p.order.filter(k=>p.enabled.includes(k)),'output'];return ports.slice(1).map((to,i)=>({from:ports[i],to}));}

export function instantiateFx(p:TrackFx,name:string,raw:unknown):TrackFx{const items=p.inserts??[];if(items.length>=4)throw Error('每轨最多 4 个独立 DSP 子图');return sanitizeTrackFx({...p,inserts:[...items,{id:Math.max(0,...items.map(i=>i.id))+1,name,patch:sanitizeTrackFx(raw,true,1)}]});}

export function editFxInsert(p:TrackFx,path:readonly number[],fn:(patch:TrackFx)=>TrackFx|null):TrackFx{if(!path.length)throw Error('缺少实例路径');const [id,...rest]=path;if(!p.inserts?.some(i=>i.id===id))throw Error('子图不存在');return {...p,inserts:p.inserts.flatMap(i=>{if(i.id!==id)return [i];const next=rest.length?editFxInsert(i.patch,rest,fn):fn(i.patch);return next?[{...i,patch:next}]:[];})};}

/** Independent audio ports for the insert stage; legacy projects use the serial chain. */
export function insertPort(id:number):InsertPort{return `insert:${id}`;}
export function serialInsertGraph(items:readonly FxInsert[]):InsertCable[]{
 const ports:InsertPort[]=['input',...items.map(i=>insertPort(i.id)),'output'];
 return ports.slice(1).map((to,i)=>({from:ports[i],to}));
}
export function parallelInsertGraph(items:readonly FxInsert[]):InsertCable[]{
 return items.length?items.flatMap(i=>[{from:'input' as const,to:insertPort(i.id)},{from:insertPort(i.id),to:'output' as const}]):[{from:'input',to:'output'}];
}
export function validateInsertGraph(raw:unknown,items:readonly FxInsert[]):InsertCable[]{
 if(!Array.isArray(raw)||raw.length>40)throw Error('子图接线数量无效');
 const ports=new Set<InsertPort>(['input','output',...items.map(i=>insertPort(i.id))]),seen=new Set<string>();
 const edges:InsertCable[]=raw.map(e=>{if(!e||!ports.has(e.from)||!ports.has(e.to)||e.from==='output'||e.to==='input'||e.from===e.to||seen.has(e.from+'>'+e.to))throw Error('子图端口无效或重复接线');seen.add(e.from+'>'+e.to);return {from:e.from,to:e.to};});
 const visiting=new Set<InsertPort>(),done=new Set<InsertPort>();
 const walk=(p:InsertPort)=>{if(visiting.has(p))throw Error('禁止子图反馈环');if(done.has(p))return;visiting.add(p);for(const e of edges)if(e.from===p)walk(e.to);visiting.delete(p);done.add(p);};
 for(const p of ports)walk(p);
 const reachable=new Set<InsertPort>();const reach=(p:InsertPort)=>{if(reachable.has(p))return;reachable.add(p);for(const e of edges)if(e.from===p)reach(e.to);};reach('input');
 if(!reachable.has('output'))throw Error('需要保留至少一条子图输入到输出的路径');
 return edges;
}
export function insertRoutes(p:TrackFx):InsertCable[]{return p.insertGraph??serialInsertGraph(p.inserts??[]);}

/** Unified effect and instance ports, with a bounded acyclic audio graph. */
export function validateUnifiedGraph(raw:unknown,items:readonly FxInsert[]):UnifiedCable[]{
 if(!Array.isArray(raw)||raw.length>64)throw Error('统一路由最多 64 条连接');
 const ports=new Set<UnifiedPort>(['input','output',...fxKinds,...items.map(i=>insertPort(i.id))]),seen=new Set<string>();
 const edges:UnifiedCable[]=raw.map(e=>{if(!e||!ports.has(e.from)||!ports.has(e.to)||e.from==='output'||e.to==='input'||e.from===e.to||seen.has(e.from+'>'+e.to))throw Error('无效或重复统一接线');seen.add(e.from+'>'+e.to);return {from:e.from,to:e.to};});
 const active=new Set<UnifiedPort>(),done=new Set<UnifiedPort>();const visit=(p:UnifiedPort)=>{if(active.has(p))throw Error('禁止统一拓扑反馈环');if(done.has(p))return;active.add(p);for(const e of edges)if(e.from===p)visit(e.to);active.delete(p);done.add(p);};for(const p of ports)visit(p);
 const reachable=new Set<UnifiedPort>();const reach=(p:UnifiedPort)=>{if(reachable.has(p))return;reachable.add(p);for(const e of edges)if(e.from===p)reach(e.to);};reach('input');if(!reachable.has('output'))throw Error('必须保留输入至输出的路径');return edges;
}
/** Explicit opt-in draft: flatten the existing two stages; parallel fan-in may change. */
export function unifiedDraft(p:TrackFx):UnifiedCable[]{
 if(p.unifiedGraph)return p.unifiedGraph.map(e=>({...e}));
 const main=p.graph??serialGraph(p),sub=insertRoutes(p);
 return validateUnifiedGraph([...main.filter(e=>e.to!=='output'),...sub.filter(e=>e.from!=='input'),...main.filter(e=>e.to==='output').flatMap(a=>sub.filter(e=>e.from==='input').map(z=>({from:a.from,to:z.to})))],p.inserts??[]);
}
function getPatch(p:TrackFx,path:readonly number[]):TrackFx|undefined{let at:TrackFx|undefined=p;for(const id of path)at=at?.inserts?.find(i=>i.id===id)?.patch;return at;}
function sanitizeMacros(raw:unknown[],p:TrackFx):FxMacro[]{
 return raw.slice(0,8).flatMap(item=>{if(!item||typeof item!=='object')return [];const v=item as Record<string,unknown>;if(typeof v.name!=='string'||typeof v.value!=='number'||!Number.isFinite(v.value)||!Array.isArray(v.bindings))return [];
 const seen=new Set<string>();const bindings:MacroBinding[]=v.bindings.slice(0,16).flatMap((x:unknown)=>{if(!x||typeof x!=='object')return [];const a=x as Partial<MacroBinding>;if(!Array.isArray(a.path)||a.path.length>2||!a.path.every(i=>Number.isSafeInteger(i)&&i>0)||!getPatch(p,a.path)||typeof a.param!=='string'||!Object.prototype.hasOwnProperty.call(fxBounds,a.param)||typeof a.min!=='number'||!Number.isFinite(a.min)||typeof a.max!=='number'||!Number.isFinite(a.max))return [];const key=a.path.join('.')+':'+a.param;if(seen.has(key))return [];seen.add(key);const [lo,hi]=fxBounds[a.param];const clamp=(n:number)=>Math.max(lo,Math.min(hi,n));return [{path:[...a.path],param:a.param,min:clamp(a.min),max:clamp(a.max),curve:a.curve==='ease-in'||a.curve==='ease-out'?a.curve:'linear'}];});
 const automation=sanitizeMacroKeys(v.automation);return [{name:v.name.slice(0,40)||'Macro',value:Math.max(0,Math.min(1,v.value)),bindings,...(automation.length?{automation}:{})}];});
}
export function setFxMacro(p:TrackFx,index:number,value:number):TrackFx{
 if(!p.macros?.[index]||!Number.isFinite(value))throw Error('无效宏参数');const v=Math.max(0,Math.min(1,value)),macros=p.macros.map((m,i)=>i===index?{...m,value:v}:m);let next:TrackFx={...p,macros};
 for(const a of macros[index].bindings){const t=a.curve==='ease-in'?v*v:a.curve==='ease-out'?1-(1-v)*(1-v):v,param=a.min+(a.max-a.min)*t;if(!getPatch(next,a.path))continue;next=a.path.length?editFxInsert(next,a.path,s=>({...s,[a.param]:param})):{...next,[a.param]:param};}
 return sanitizeTrackFx(next);
}

export function sanitizeUnifiedLayout(raw:unknown,items:readonly FxInsert[]):UnifiedLayout{const v=(raw&&typeof raw==='object'?raw:{}) as Partial<UnifiedLayout>,ports=new Set<UnifiedPort>(['input','output',...fxKinds,...items.map(i=>insertPort(i.id))]),seen=new Set<UnifiedPort>(),nodes:UnifiedLayout['nodes']=[];const n=(x:unknown,lo:number,hi:number,f:number)=>typeof x==='number'&&Number.isFinite(x)?Math.max(lo,Math.min(hi,x)):f;const h=Math.max(330,Math.ceil(ports.size/4)*94+25);if(Array.isArray(v.nodes))for(const p of v.nodes){if(!p||!ports.has(p.port)||seen.has(p.port)||!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;seen.add(p.port);nodes.push({port:p.port,x:n(p.x,0,590,0),y:n(p.y,0,h-65,0)});}const w=n(v.view?.w,250,1440,720);return {nodes,view:{x:n(v.view?.x,-1440,1440,0),y:n(v.view?.y,-1440,1440,0),w,h:w*h/720}};}

export function updateFxInstance(p:TrackFx,path:readonly number[],change:{name?:string;bypass?:boolean}):TrackFx{if(!path.length)throw Error('缺少实例路径');const [id,...rest]=path;if(!p.inserts?.some(i=>i.id===id))throw Error('子图不存在');return {...p,inserts:p.inserts.map(i=>i.id!==id?i:rest.length?{...i,patch:updateFxInstance(i.patch,rest,change)}:{...i,...(change.name!==undefined?{name:change.name.trim().slice(0,40)||i.name}:{}),...(change.bypass!==undefined?{bypass:change.bypass||undefined}:{})})};}
export function duplicateFxInstance(p:TrackFx,path:readonly number[],depth=0):TrackFx{if(!path.length)throw Error('缺少实例路径');const [id,...rest]=path;if(!p.inserts?.some(i=>i.id===id))throw Error('子图不存在');if(rest.length)return {...p,inserts:p.inserts.map(i=>i.id===id?{...i,patch:duplicateFxInstance(i.patch,rest,depth+1)}:i)};const items=p.inserts,source=items.find(i=>i.id===id)!;if(items.length>=(depth===0?4:2))throw Error('子图数量已达上限');const newId=Math.max(0,...items.map(i=>i.id))+1;return {...p,insertGraph:insertRoutes(p).map(e=>({...e})),inserts:[...items,{...structuredClone(source),id:newId,name:(source.name.slice(0,35)+' 副本').slice(0,40)}]};}
export function learnFxMacro(p:TrackFx,index:number,path:number[],param:FxNumber):TrackFx{const m=p.macros?.[index];if(!m||!getPatch(p,path))throw Error('无效学习目标');if(m.bindings.some(b=>b.param===param&&b.path.join('.')===path.join('.')))return p;if(m.bindings.length>=16)throw Error('最多 16 个映射');const [min,max]=fxBounds[param];return sanitizeTrackFx({...p,macros:p.macros!.map((x,i)=>i===index?{...x,bindings:[...x.bindings,{path:[...path],param,min,max,curve:'linear'}]}:x)});}

/** Continuous quarter-note coordinates; curves do not reset on a music-region loop. */
export function sanitizeMacroKeys(raw:unknown):MacroKey[]{if(!Array.isArray(raw))return [];const map=new Map<number,MacroKey>();for(const x of raw.slice(0,128)){if(!x||!Number.isFinite(x.beat)||x.beat<0||x.beat>2048||!Number.isFinite(x.value)||x.value<0||x.value>1||!macroCurves.includes(x.curve))continue;const beat=Math.round(x.beat*480)/480;const k:MacroKey={beat,value:x.value,curve:x.curve};if(x.curve==='bezier'&&Array.isArray(x.handles)&&x.handles.length===2&&x.handles.every((v:unknown)=>typeof v==='number'&&Number.isFinite(v)))k.handles=[Math.max(0,Math.min(1,x.handles[0])),Math.max(0,Math.min(1,x.handles[1]))];map.set(beat,k);}return [...map.values()].sort((a,b)=>a.beat-b.beat);}
export function parseMacroKeys(text:string):MacroKey[]{if(!text.trim())return [];const rows=text.trim().split(/\n+/);if(rows.length>128)throw Error('最多 128 个自动化点');const parsed=rows.map(row=>{const [b,v,curve='linear',...rest]=row.trim().split(/\s+/),beat=Number(b),value=Number(v);if(!b||!v||!Number.isFinite(beat)||beat<0||beat>2048||!Number.isFinite(value)||value<0||value>1||!macroCurves.includes(curve as MacroCurve)||rest.length&&!(curve==='bezier'&&rest.length===2&&rest.every(x=>Number.isFinite(Number(x))&&Number(x)>=0&&Number(x)<=1)))throw Error('格式：Beat 值(0–1) step/linear/ease-in/ease-out/bezier [控制值1 控制值2]');return {beat,value,curve,...(rest.length?{handles:rest.map(Number)}:{})};});return sanitizeMacroKeys(parsed);}
export function formatMacroKeys(keys:readonly MacroKey[]){return keys.map(k=>[k.beat,k.value,k.curve,...(k.curve==='bezier'?k.handles??[]:[])].join(' ')).join('\n');}
export function macroCurveAt(k:MacroKey,t:number){t=Math.max(0,Math.min(1,t));if(k.curve==='step')return t===1?1:0;if(k.curve==='ease-in')return t*t;if(k.curve==='ease-out')return 1-(1-t)*(1-t);if(k.curve==='bezier'){const [a,b]=k.handles??[0,1],u=1-t;return 3*u*u*t*a+3*u*t*t*b+t*t*t;}return t;}
export function macroValueAt(m:FxMacro,beat:number){const keys=m.automation;if(!keys?.length||beat<keys[0].beat)return m.value;let i=0;while(i+1<keys.length&&keys[i+1].beat<=beat)i++;const a=keys[i],b=keys[i+1];return !b?a.value:a.value+(b.value-a.value)*macroCurveAt(a,(beat-a.beat)/(b.beat-a.beat));}
export function hasFxAutomation(p:TrackFx):boolean{return !!p.macros?.some(m=>m.automation?.length)||!!p.inserts?.some(i=>hasFxAutomation(i.patch));}
export const MACRO_BEAT_STEP=1/16;
export function macroGridBeat(beat:number){return Math.max(0,Math.floor((beat+1e-9)/MACRO_BEAT_STEP)*MACRO_BEAT_STEP);}
export function fxAtBeat(p:TrackFx,beat:number):TrackFx{let next=p;if(p.inserts?.some(i=>hasFxAutomation(i.patch)))next={...next,inserts:p.inserts.map(i=>hasFxAutomation(i.patch)?{...i,patch:fxAtBeat(i.patch,beat)}:i)};for(const [i,m] of (p.macros??[]).entries())if(m.automation?.length)next=setFxMacro(next,i,macroValueAt(m,beat));return next;}
