import {performance} from 'node:perf_hooks';
import {ContinuousStringCollider,HarpModel} from '../src/harp/geometry.ts';
const sample=(ys,points)=>{
 const harp=new HarpModel();
 for(const y of ys)harp.add({x:.12,y},{x:.88,y},60);
 const collider=new ContinuousStringCollider(.09,75,250,.007,()=>{});
 return points.flatMap(([t,y])=>collider.sample('right',{x:.5,y},t,harp.strings).map(h=>h.id));
};
const fixtures={
 contactJump:sample([.3,.5,.6,.7],[[0,.42],[35,.48],[70,.73]]),
 fastSamples:sample([.5],[[100,.32],[103,.41],[106,.51],[109,.62]]),
 packed24:sample(Array.from({length:24},(_,i)=>.10+i*.034),[[100,.02],[135,.96]]),
 noise:sample([.5],[[100,.498],[133,.502]]),
 gap:sample([.5],[[100,.3],[430,.7]])
};
const h=new HarpModel();
for(let i=0;i<24;i++){const y=.10+i*.034;h.add({x:.12,y},{x:.88,y},60);}
const c=new ContinuousStringCollider(.09,75,250,.007,()=>{});
const dt=[];
for(let i=0;i<1200;i++){
 c.reset();c.sample('r',{x:.5,y:.02},100,h.strings);
 const t=performance.now();c.sample('r',{x:.5,y:.96},135,h.strings);const v=performance.now()-t;
 if(i>=200)dt.push(v);
}
dt.sort((a,b)=>a-b);
const pct=p=>dt[Math.ceil(p*dt.length)-1];
console.log(JSON.stringify({environment:'Node CPU, synthetic endpoints; not camera nor audio',
 fixtures,collisionMs:{n:dt.length,mean:dt.reduce((a,b)=>a+b,0)/dt.length,p50:pct(.5),p95:pct(.95),p99:pct(.99),max:dt.at(-1)}},null,2));
