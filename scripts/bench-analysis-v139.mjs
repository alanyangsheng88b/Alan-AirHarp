// node --experimental-strip-types scripts/bench-analysis-v139.mjs
// CPU projection only. No FFT time, browser paint or audio latency measurement.
import {HannFFT} from '../src/audio-analysis.ts';
import {projectSpectrum,traceScope,visiblePeak} from '../src/analysis-projection.ts';

for(const n of [4096,16384]){
 const samples=Float32Array.from({length:n},(_,i)=>.1*Math.sin(2*Math.PI*6000*i/48000));
 const spectrum=new HannFFT(n).run(samples);
 let checksum=0;
 const times=[];
 for(let i=0;i<350;i++){
  const started=performance.now();
  checksum+=projectSpectrum(spectrum,48000,20,20000,true,320)[0];
  checksum+=projectSpectrum(spectrum,48000,20,20000,true,128)[0];
  checksum+=visiblePeak(spectrum,48000,20,20000,'A').db;
  traceScope(samples,0,samples.length,320,(_x,y)=>{checksum+=y;});
  if(i>=50)times.push(performance.now()-started);
 }
 times.sort((a,b)=>a-b);
 console.log({node:process.version,size:n,runs:times.length,p50ms:times[149],p95ms:times[284],checksum});
}
