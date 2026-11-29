// Bounded analytic damped oscillators; no frame-rate dependent Euler integration.
export type PhysicsFrame={impact:number;elastic:number;shock:number;shimmer:number;flow:number};
type Mode={x:number;v:number;w:number;decay:number};
const mode=(hz:number,decay:number):Mode=>({x:0,v:0,w:hz*2*Math.PI,decay});
export class RhythmPhysics{
 private modes=[mode(3.2,9),mode(1.8,5),mode(5.5,13),mode(9,20),mode(.8,3)];
 reset(){for(const m of this.modes){m.x=0;m.v=0;}}
 update(dt:number,impulses:readonly number[],freeze=false):PhysicsFrame{
  if(!freeze){const t=Math.max(0,Math.min(.25,dt));this.modes.forEach((m,i)=>{const hit=Math.max(0,Math.min(2,impulses[i]||0));m.v=Math.max(-m.w*3,Math.min(m.w*3,m.v+hit*m.w));const a=m.x,b=(m.v+m.decay*a)/m.w,c=Math.cos(m.w*t),s=Math.sin(m.w*t),e=Math.exp(-m.decay*t);m.x=e*(a*c+b*s);m.v=e*((-m.decay*a+b*m.w)*c+(-m.decay*b-a*m.w)*s);});}
  const [impact,elastic,shock,shimmer,flow]=this.modes.map(m=>Math.max(-2,Math.min(2,m.x)));return{impact,elastic,shock,shimmer,flow};
 }
}
