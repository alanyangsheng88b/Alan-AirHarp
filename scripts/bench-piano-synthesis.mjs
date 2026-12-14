// node --experimental-strip-types scripts/bench-piano-synthesis.mjs
// CPU work to populate ten distinct 3.2 s PCM buffers. This benchmark does
// not measure MIDI, camera inference, browser audio scheduling or speaker latency.
import { fillPianoFallback } from '../src/piano-samples.ts';
import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';

// Analytic formula from 2bfdcaf:src/piano-samples.ts for a same-process baseline.
function analytic(data,rate,midi) {
 const frequency=440*2**((midi-69)/12),duration=data.length/rate;
 const partials=Array.from({length:8},(_,i)=>({
  hz:frequency*(i+1)*Math.sqrt(1+.00015*(i+1)**2),
  amp:Math.pow(i+1,-1.45),decay:.65+i*.55+(midi-21)*.012
 })).filter(p=>p.hz<rate*.47);
 for(let i=0;i<data.length;i++) {
  const t=i/rate;let v=0;
  for(const p of partials)v+=p.amp*Math.sin(2*Math.PI*p.hz*t)*Math.exp(-p.decay*t);
  data[i]=v*.42*Math.min(1,t/.006)*Math.min(1,(duration-t)/.12);
 }
}
const rate=48000, count=5, pitches=[36,43,48,52,55,60,64,67,71,72];
const create=()=>pitches.map(()=>new Float32Array(Math.ceil(rate*3.2)));
const before=create(),after=create();
const measure=process.threadCpuUsage?.bind(process)??process.cpuUsage.bind(process);
function run(fn,channels){
 const clock=performance.now(),start=measure();
 for(const [i,midi] of pitches.entries())fn(channels[i],rate,midi);
 const {user,system}=measure(start);
 return {cpu:(user+system)/1000,wall:performance.now()-clock};
}
run(analytic,before);run(fillPianoFallback,after);
const measurements={before:[],after:[]};
for(let trial=0;trial<count;trial++){
 if(trial%2===0)measurements.before.push(run(analytic,before));
 measurements.after.push(run(fillPianoFallback,after));
 if(trial%2)measurements.before.push(run(analytic,before));
}
let maxDelta=0;
for(let n=0;n<pitches.length;n++)for(let i=0;i<before[n].length;i++)
 maxDelta=Math.max(maxDelta,Math.abs(before[n][i]-after[n][i]));
assert.ok(maxDelta<1e-6);
const median=values=>+values.sort((a,b)=>a-b)[Math.floor(count/2)].toFixed(2);
const summarize=values=>({cpuMs:median(values.map(v=>v.cpu)),wallMs:median(values.map(v=>v.wall))});
console.log(JSON.stringify({node:process.version,rate,pitches,trials:count,statistic:'median',
 cpu:process.threadCpuUsage?'thread':'process',maxDelta,
 original:summarize(measurements.before),recurrence:summarize(measurements.after)},null,2));
