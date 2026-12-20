import type {VJKind} from './audio-reactive.ts';
// Original 16-step diagnostic loop. Uses the same host audio scheduler as the instrument.
export class RhythmTest{
 running=false;bpm=160;private anchor=0;private next=0;
 start(now:number,bpm:number){this.bpm=Math.max(30,Math.min(240,bpm));this.anchor=now+.075;this.next=0;this.running=true;}
 stop(){this.running=false;}
 position(now:number){return Math.max(0,(now-this.anchor)*this.bpm/240);}
 tick(now:number,mode:string,emit:(kind:VJKind,velocity:number,at:number,midi:number)=>void){
  if(!this.running)return;const step=15/this.bpm;
  this.next=Math.max(this.next,Math.ceil((now-this.anchor)/step-1e-8),0);
  while(this.anchor+this.next*step<=now+.085){const n=this.next++,i=n%16,at=this.anchor+n*step;const play=(k:VJKind,v:number,midi:number)=>{if(mode==='all'||mode==='syncopated'||mode===k)emit(k,v,at,midi);};
   if(mode!=='silent'){if((mode==='syncopated'?[0,3,10]:[0,4,8,12]).includes(i))play('kick',.85,36);if([2,6,10,14].includes(i))play('bass',.72,48);if([4,12].includes(i))play('snare',.65,38);if(i%2===0)play('hat',.40,42);if([0,3,7,10,14].includes(i))play('melody',.55,[60,64,67,69,72][[0,3,7,10,14].indexOf(i)]);}
  }
 }
}
