// Run from a checkout using Node 22.12+: node --experimental-strip-types scripts/bench-stage-v138.mjs
// This is a deterministic software workload, not a camera, GPU or audio latency test.
import {createPianoScene} from '../src/vj/piano-scene.ts';
import {HarpModel} from '../src/harp/geometry.ts';
import {BallStage} from '../src/harp/ball-stage.ts';

const scene=createPianoScene(),sides=['left','right'];
const frame={time:0,dt:1/60,rms:0,melody:0,reduced:false,piano:{
  low:21,high:108,gestureEnabled:true,gestureDisplay:'ghost',position:0,
  held:[],notes:[],hands:true,theme:'aurora',
  trackedHands:sides.map((id,h)=>({id,score:.95,landmarks:Array.from({length:21},(_,i)=>({
    x:.21+.41*h+.006*i,y:.5-(i%4)*.06,z:-i*.002,
  }))})),
}};
const handBuffers=sides.flatMap(side=>{
  const joints=scene.root.getObjectByName('piano-joints-'+side);
  const bones=scene.root.getObjectByName('piano-bones-'+side);
  return [joints.instanceMatrix,bones.instanceMatrix,
    joints.parent.children.find(o=>o.isLineSegments).geometry.attributes.position];
});
const sparks=scene.root.children.find(o=>o.isPoints&&o.geometry.attributes.position.count===256);
const versions=()=>[handBuffers.reduce((sum,attr)=>sum+attr.version,0),sparks.geometry.attributes.position.version];
function measureFrames(step){
  const v=versions();
  for(let i=0;i<60;i++){
    frame.time+=frame.dt;
    if(step&&i%step===0)for(const hand of frame.piano.trackedHands)hand.landmarks[8].y+=.0001;
    scene.update(frame);
  }
  const now=versions();
  return {projectedPoseBuffers:now[0]-v[0],idleSparkBuffer:now[1]-v[1]};
}
scene.update(frame);
const stable=measureFrames(0),camera20Hz=measureFrames(3);
scene.root.userData.disposeGpu();

// 24 balls, 12 strings, 240 Hz simulation sampled in 60 Hz chunks.
// Report actual contact counts as well as the median across warm runs.
function ballWorkload(){
  const model=new HarpModel(),balls=new BallStage();
  for(let i=0;i<12;i++)model.add({x:(i+.5)/12,y:.08},{x:(i+.5)/12,y:.9},48+i);
  balls.gravity=0;
  for(let i=0;i<24;i++){
    balls.moveEmitter({x:.1+.8*(i%6)/5,y:.1+.12*(i%7)});
    balls.current.speed=1.1;
    balls.current.angle=i%2?0:180;
    balls.spawn();
  }
  let contacts=0;
  const hit=()=>contacts++;
  const t=performance.now();
  for(let i=0;i<120;i++)balls.step(1/60,1.65,model.strings,hit);
  return {elapsedMs:performance.now()-t,contacts,strings:model.strings.length};
}
ballWorkload();
const passes=Array.from({length:7},ballWorkload).sort((a,b)=>a.elapsedMs-b.elapsedMs);
console.log(JSON.stringify({
  runtime:process.version,platform:process.platform,frames:60,
  attributeVersionAdvances:{stable,camera20Hz},
  physics120Frames:{medianMs:+passes[3].elapsedMs.toFixed(3),contacts:passes[3].contacts,
    balls:24,strings:passes[3].strings,passes:passes.length}
},null,2));
