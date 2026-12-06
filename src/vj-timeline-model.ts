export type VjClip={id:number;start:number;duration:number;scene:number;label:string;transition:number;curve:'cut'|'linear'|'smooth'|'bezier'};
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
export function validateVjClips(raw:unknown,bars:number):VjClip[]{if(raw===undefined)return [];if(!Array.isArray(raw)||raw.length>256)throw Error('VJ 片段数量无效');const ids=new Set<number>();const list:VjClip[]=[];for(const c of raw){if(!c||!Number.isSafeInteger(c.id)||c.id<1||ids.has(c.id)||!finite(c.start)||c.start<0||!finite(c.duration)||c.duration<.125||c.start+c.duration>bars+1e-7||!Number.isInteger(c.scene)||c.scene<0||c.scene>=21||typeof c.label!=='string'||c.label.length>32||!finite(c.transition)||c.transition<0||c.transition>2||!['cut','linear','smooth','bezier'].includes(c.curve))throw Error('无效 VJ 片段');ids.add(c.id);list.push({...c});}list.sort((a,b)=>a.start-b.start);for(let i=1;i<list.length;i++)if(list[i].start<list[i-1].start+list[i-1].duration-1e-7)throw Error('场景片段不得重叠');return list;}
export function activeVjClip(clips:readonly VjClip[],at:number){return clips.find(c=>at>=c.start&&at<c.start+c.duration)??null;}
export function fadeValue(elapsed:number,duration:number,curve:VjClip['curve']){if(curve==='cut'||duration<=0||elapsed<0||elapsed>=duration)return 1;let t=Math.abs(2*elapsed/duration-1);if(curve==='smooth')t=t*t*(3-2*t);return t;}

/** True A→B composite weight; independent from legacy fade-through-black. */
export function crossfadeValue(elapsed:number,duration:number,curve:VjClip['curve']){
 if(curve==='cut'||duration<=0)return 1;const t=Math.max(0,Math.min(1,elapsed/duration));
 if(curve==='smooth')return t*t*(3-2*t);
 if(curve==='bezier'){const u=1-t;return 3*u*u*t*.15+3*u*t*t*.85+t*t*t;}
 return t;
}
export function splitVjClip(c:VjClip,at:number,id:number):[VjClip,VjClip]{
 if(!Number.isFinite(at)||at-c.start<.125-1e-8||c.start+c.duration-at<.125-1e-8)throw Error('分割点两侧至少保留 1/8 小节');
 return [{...c,duration:at-c.start},{...c,id,start:at,duration:c.start+c.duration-at,transition:0,curve:'cut'}];
}
