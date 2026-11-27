import type {Patch} from './sound-design-model';
export type StudioSnapshot={patch:Patch;volume:number;preset:string};
const copy=(s:StudioSnapshot):StudioSnapshot=>({...s,patch:{...s.patch}});
export class StudioHistory{
 private past:StudioSnapshot[]=[];private future:StudioSnapshot[]=[];
 get canUndo(){return this.past.length>0;}get canRedo(){return this.future.length>0;}
 push(s:StudioSnapshot){if(JSON.stringify(this.past.at(-1))!==JSON.stringify(s)){this.past.push(copy(s));if(this.past.length>80)this.past.shift();}this.future=[];}
 undo(current:StudioSnapshot){const v=this.past.pop();if(v)this.future.push(copy(current));return v&&copy(v);}
 redo(current:StudioSnapshot){const v=this.future.pop();if(v)this.past.push(copy(current));return v&&copy(v);}
}
export const cutoffFromPosition=(x:number)=>20*Math.pow(900,Math.max(0,Math.min(100,x))/100);
export const cutoffPosition=(hz:number)=>100*Math.log(Math.max(20,Math.min(18000,hz))/20)/Math.log(900);
