const clone=<T>(v:T):T=>structuredClone(v);
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export class ProjectTimeline<T>{
 private present:T|null=null;private past:T[]=[];private future:T[]=[];
 rebase(v:T){this.present=clone(v);}
 get canUndo(){return this.past.length>0;}get canRedo(){return this.future.length>0;}
 commit(v:T){if(this.present===null){this.present=clone(v);return;}if(equal(v,this.present))return;this.past.push(this.present);if(this.past.length>60)this.past.shift();this.present=clone(v);this.future=[];}
 undo(v:T){this.commit(v);const last=this.past.pop();if(last===undefined)return undefined;this.future.push(clone(this.present!));this.present=last;return clone(last);}
 redo(v:T){if(!equal(v,this.present))this.commit(v);const next=this.future.pop();if(next===undefined)return undefined;this.past.push(clone(this.present!));this.present=next;return clone(next);}
}
export type SavedString={id:number;a:{x:number;y:number};b:{x:number;y:number};midi:number;color:number;volume:number;sustain:number;locked:boolean;manualMidi:boolean;width?:number};
export function validateStrings(raw:unknown):SavedString[]{
 if(!Array.isArray(raw)||raw.length>24)throw Error('无效琴弦列表');const seen=new Set<number>();
 const num=(x:unknown,lo:number,hi:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=lo&&x<=hi;
 const point=(p:unknown):p is {x:number;y:number}=>!!p&&typeof p==='object'&&num((p as {x:unknown}).x,0,1)&&num((p as {y:unknown}).y,0,1);
 return raw.map(s=>{if(!s||(s.width!==undefined&&!num(s.width,.7,4))||!Number.isInteger(s.id)||!num(s.id,1,1e9)||seen.has(s.id)||!point(s.a)||!point(s.b)||Math.hypot(s.a.x-s.b.x,s.a.y-s.b.y)<.06||!num(s.midi,24,108)||!num(s.color,0,1)||!num(s.volume,0,1)||!num(s.sustain,.1,3)||typeof s.locked!=='boolean')throw Error('无效琴弦参数');seen.add(s.id);return {id:s.id,a:{x:s.a.x,y:s.a.y},b:{x:s.b.x,y:s.b.y},midi:s.midi,color:s.color,volume:s.volume,sustain:s.sustain,locked:s.locked,manualMidi:Boolean(s.manualMidi),...(s.width===undefined?{}:{width:s.width})};});
}
