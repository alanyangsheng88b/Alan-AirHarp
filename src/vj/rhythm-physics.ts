// Analytic damped oscillators with sub-frame event timing.
export type PhysicsFrame={impact:number;elastic:number;shock:number;shimmer:number;flow:number};
export type TimedImpulse={channel:number;strength:number;age:number};
type Mode={x:number;v:number;w:number;decay:number};
const mode=(hz:number,decay:number):Mode=>({x:0,v:0,w:hz*2*Math.PI,decay});
const bounded=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,Number.isFinite(n)?n:0));
export class RhythmPhysics{
 private modes=[mode(3.2,9),mode(1.8,5),mode(5.5,13),mode(9,20),mode(.8,3)];
 reset(){for(const m of this.modes){m.x=0;m.v=0;}}
 private advance(t:number){for(const m of this.modes){const a=m.x,b=(m.v+m.decay*a)/m.w,c=Math.cos(m.w*t),s=Math.sin(m.w*t),e=Math.exp(-m.decay*t);m.x=e*(a*c+b*s);m.v=e*((-m.decay*a+b*m.w)*c+(-m.decay*b-a*m.w)*s);}}
 private hit(channel:number,strength:number){const m=this.modes[channel];if(m)m.v=bounded(m.v+bounded(strength,0,2)*m.w,-m.w*3,m.w*3);}
 private frame():PhysicsFrame{const [impact,elastic,shock,shimmer,flow]=this.modes.map(m=>bounded(m.x,-2,2));return{impact,elastic,shock,shimmer,flow};}
 update(dt:number,impulses:readonly number[],freeze=false):PhysicsFrame{
  return this.updateTimed(dt,impulses.map((strength,channel)=>({channel,strength,age:dt})),freeze);
 }
 // Age is measured relative to the frame end on the same compensated audio clock.
 // Late events are clamped to the frame start; no retroactive state rewrites.
 updateTimed(dt:number,events:readonly TimedImpulse[],freeze=false):PhysicsFrame{
  if(freeze)return this.frame();
  const t=bounded(dt,0,.25);
  const sorted=events.filter(e=>Number.isInteger(e.channel)&&e.channel>=0&&e.channel<5&&Number.isFinite(e.age)&&Number.isFinite(e.strength)&&e.strength>0)
   .map(e=>({...e,age:bounded(e.age,0,t)})).sort((a,b)=>b.age-a.age);
  let elapsed=0;
  for(const e of sorted){const at=t-e.age;this.advance(at-elapsed);this.hit(e.channel,e.strength);elapsed=at;}
  this.advance(t-elapsed);
  return this.frame();
 }
}
