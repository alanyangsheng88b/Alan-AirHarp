import {pianoKeys,type PianoFrame} from '../piano-model.ts';

type Point=[number,number,number];
export type PianoCameraShot={position:Point;focus:Point};
const stable=(x:number,fallback:number)=>Number.isFinite(x)?x:fallback;
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));

/** Stage-only camera. It never mutates the notes, their time or the playing rig. */
export class PianoCamera {
 private mix=0;
 private center=0;
 private span=0;
 private low=-1;
 private high=-1;
 private keys=new Map<number,number>();
 reset(){this.mix=0;this.center=0;this.span=0;this.low=-1;this.high=-1;this.keys.clear();}
 frame(p:PianoFrame|undefined,ratio:number,dt:number,closeUp:boolean,reduced=false):PianoCameraShot {
  const aspect=clamp(stable(ratio,1),.25,5);
  const elapsed=clamp(stable(dt,0),0,.12);
  const ease=reduced?1:-Math.expm1(-9*elapsed);
  const low=p?.low??48,high=p?.high??83;
  if(low!==this.low||high!==this.high){
   const layout=pianoKeys(low,high),width=8/Math.max(1,layout.white);
   this.keys=new Map(layout.keys.map(k=>[k.midi,(k.x-(layout.white-1)/2)*width]));
   this.low=low;this.high=high;this.center=0;this.span=0;
  }
  let lo=Infinity,hi=-Infinity;
  for(const note of p?.held??[]){
   const x=this.keys.get(note);
   if(x!==undefined){lo=Math.min(lo,x);hi=Math.max(hi,x);}
  }
  const valid=lo<=hi;
  if(valid){
   this.center+=((lo+hi)/2-this.center)*ease;
   // Open quickly for wider voicings; close smoothly so each hit does not zoom.
   const goal=hi-lo;
   this.span+=(goal-this.span)*(goal>=this.span?1:ease*.44);
  }
  this.mix+=((closeUp?1:0)-this.mix)*ease;
  if(!closeUp&&this.mix<.001)this.mix=0;
  const wide=Math.max(7.9,9.4/(.89*aspect));
  const tight=Math.max(3.15,(this.span+2.18)/(.83*aspect));
  const lerp=(a:number,b:number)=>a+(b-a)*this.mix;
  const x=this.mix===0?0:this.center*this.mix;
  return {
   position:[x,lerp(wide*.70,tight*.77+.18),lerp(wide*.72,2.26+tight*.64)],
   focus:[x,lerp(0,.20),lerp(.15,2.5)],
  };
 }
}
