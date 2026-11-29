// Original rhythm clock; phase is not an instrument event. External meter is estimated.
export type LockInput={dt:number;now:number;internal:boolean;position:number;bpm:number;confidence:number;beatsPerBar?:number;onset:boolean;audible:boolean;strict:boolean;drive:number};
export type RhythmFrame={beat:number;beatPhase:number;barPhase:number;downbeat:number;offbeat:number;eighth:number;sixteenth:number;bar:number;locked:boolean;time:number;motionDt:number};
const wrap=(x:number)=>x-Math.floor(x);
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
export class RhythmLock{
 private external=0;private externalLast:number|null=null;private correction=0;private rate=2;private phaseAnchor:number|null=null;private prev=-1;private prevBar=-1;private time=0;private wasInternal=false;private speed=0;private visualPos=0;private visualLocked=false;
 reset(){this.external=0;this.externalLast=null;this.correction=0;this.rate=2;this.phaseAnchor=null;this.prev=-1;this.prevBar=-1;this.time=0;this.wasInternal=false;this.speed=0;this.visualPos=0;this.visualLocked=false;}
 update(i:LockInput):RhythmFrame{
  const dt=Math.max(0,Math.min(.1,i.dt)),period=60/Math.max(30,Math.min(240,i.bpm)),drive=clamp(i.drive);
  if(i.internal!==this.wasInternal){this.external=0;this.phaseAnchor=null;this.prev=-1;this.prevBar=-1;}
  if(!i.audible&&!i.internal){this.phaseAnchor=null;this.prev=-1;this.prevBar=-1;}
  const locked=i.internal||(i.audible&&i.confidence>=.7);if(!locked&&!i.internal){this.phaseAnchor=null;this.prev=-1;this.prevBar=-1;}
  if(!i.internal&&locked){if(this.phaseAnchor===null){if(i.onset){this.phaseAnchor=i.now;this.external=0;this.externalLast=i.now;this.rate=1/period;this.correction=0;}}else{const elapsed=Math.max(0,Math.min(.25,i.now-(this.externalLast??i.now)));this.externalLast=i.now;this.rate+=(1/period-this.rate)*(1-Math.exp(-elapsed*3));const adjust=this.correction*(1-Math.exp(-elapsed*8));this.correction-=adjust;this.external+=Math.max(0,elapsed*this.rate+adjust);if(i.onset){const err=Math.round(this.external)-this.external;if(Math.abs(err)<.25)this.correction=Math.max(-.15,Math.min(.15,this.correction+err*.45));}}}
  const beatsPerBar=i.internal?Math.max(.25,i.beatsPerBar??4):4;
  const pos=i.internal?Math.max(0,i.position)*beatsPerBar:this.external,bar=Math.floor(pos/beatsPerBar+1e-9),index=Math.floor(pos+1e-9);
  const phaseValid=locked&&(i.internal||this.phaseAnchor!==null);
  if(i.audible||!i.strict){this.visualPos=pos;this.visualLocked=phaseValid;}
  const phase=wrap(this.visualPos+1e-9);
  const contiguous=this.prev>=0&&index>=this.prev&&index-this.prev<=1;
  const beat=phaseValid&&i.audible&&contiguous&&index!==this.prev?1:0;
  const downbeat=beat&&bar!==this.prevBar?1:0;
  this.prev=phaseValid?index:-1;this.prevBar=phaseValid?bar:-1;
  const goal=i.audible?(phaseValid?Math.min(3,1/period):1):0;
  this.speed+=(goal-this.speed)*(1-Math.exp(-dt*20));
  if(!i.audible&&i.strict)this.speed=0;
  const motionDt=dt*(i.strict&&!i.audible?0:(1-drive)+drive*this.speed);
  this.time+=motionDt;
  this.wasInternal=i.internal;
  return{beat,beatPhase:this.visualLocked?phase:0,barPhase:this.visualLocked?wrap(this.visualPos/beatsPerBar+1e-9):0,downbeat,offbeat:phaseValid&&i.audible?Math.exp(-Math.abs(phase-.5)*22):0,eighth:this.visualLocked?wrap(this.visualPos*2):0,sixteenth:this.visualLocked?wrap(this.visualPos*4):0,bar:phaseValid?bar:-1,locked:this.visualLocked,time:this.time,motionDt};
 }
}
