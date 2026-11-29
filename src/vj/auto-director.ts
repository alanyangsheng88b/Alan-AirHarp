export type Section='quiet'|'intro'|'groove'|'build'|'drop'|'breakdown'|'outro';
export type MusicFrame={rms:number;low:number;high:number;onset:number};
export type Direction={section:Section;energy:number;power:number;orbit:number;switchScene:boolean};
export class AutoDirector{
 private fast=0;private slow=0;private density=0;private last=0;private section:Section='quiet';private candidate:Section='quiet';private since=0;private lastBar=-1;private lastCut=-8;private pending=false;private silence=0;private fade=0;private hasGroove=false;private visualPower=.45;private visualOrbit=.25;
 reset(){this.fast=0;this.slow=0;this.density=0;this.last=0;this.section='quiet';this.candidate='quiet';this.since=0;this.lastBar=-1;this.lastCut=-8;this.pending=false;this.silence=0;this.fade=0;this.hasGroove=false;this.visualPower=.45;this.visualOrbit=.25;}
 update(f:MusicFrame,dt:number,now:number,bar:number,enabled:boolean,confidence=1):Direction{
  const e=Math.min(1,Math.max(0,f.rms*3+f.low*.35+f.high*.15));this.fast+=(e-this.fast)*(1-Math.exp(-dt/0.45));this.slow+=(e-this.slow)*(1-Math.exp(-dt/5));this.density+=(Math.min(1,f.onset)-this.density)*(1-Math.exp(-dt/1.8));this.silence=f.rms<.004?this.silence+dt:0;
  this.fade=this.hasGroove&&this.fast<Math.max(.10,this.slow*.6)&&this.fast>.055&&this.silence<.9?this.fade+dt:0;
  if(bar<this.lastBar){this.lastCut=bar-8;this.pending=false;}const boundary=bar!==this.lastBar;
  let next:Section=this.silence>.9||this.fast<.055?'quiet':this.fast>Math.max(.29,this.slow*1.38)&&f.low>.23&&this.density>.15?'drop':this.fast>this.slow+.07?'build':'groove';
  if((next==='groove'||next==='build')&&!this.hasGroove&&this.fast<.25)next='intro';else if(next==='groove'&&this.hasGroove&&this.fast<this.slow*.58)next='breakdown';
  if(this.fade>3.2&&next!=='quiet'&&next!=='drop')next='outro';
  if(this.section==='drop'&&this.fast>this.slow*.95&&this.fast>.23&&now-this.last<2.5)next='drop';
  if(next!==this.candidate){this.candidate=next;this.since=now;}
  if(next!==this.section&&now-this.since>(next==='drop'?.28:next==='quiet'?.8:1.0)){this.section=next;this.last=now;if(next==='groove'||next==='build'||next==='drop')this.hasGroove=true;if(next==='drop'||next==='breakdown'||next==='groove')this.pending=true;else if(next==='intro'||next==='build')this.pending=false;if(next==='quiet'||next==='outro')this.pending=false;}
  const switchScene=enabled&&confidence>=.7&&boundary&&bar>=0&&bar-this.lastCut>=(confidence<.85?8:4)&&f.rms>=.004&&this.fast>.055&&this.silence<.9&&this.pending;if(switchScene){this.lastCut=bar;this.pending=false;}this.lastBar=bar;
  const target={quiet:[.45,.25],intro:[.65,.4],groove:[.85,.75],build:[1.05,.95],drop:[1.32,1.3],breakdown:[.58,.35],outro:[.48,.16]}[this.section];const alpha=1-Math.exp(-dt*5);this.visualPower+=(target[0]-this.visualPower)*alpha;this.visualOrbit+=(target[1]-this.visualOrbit)*alpha;
  return{section:this.section,energy:this.fast,power:this.visualPower,orbit:this.visualOrbit,switchScene};
 }
}
