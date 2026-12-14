import test from 'node:test';
import assert from 'node:assert/strict';
import {HannFFT,frequencyAt,frequencyPosition,binDb} from '../src/audio-analysis.ts';
import {projectSpectrum,visiblePeak,traceScope,spectrogramPosition} from '../src/analysis-projection.ts';

const rate=48000;
const spectrum=(n:number,hz:number)=>new HannFFT(n).run(Float32Array.from({length:n},(_,i)=>.1*Math.sin(2*Math.PI*hz*i/rate)));

test('narrow 6 kHz tone lost by point sampling stays at −20 dBFS on phone FFT and spectrogram',()=>{
 const s=spectrum(4096,6000);
 const old=Array.from({length:320},(_,x)=>binDb(s,frequencyAt(x/320,20,20000,true),rate));
 assert.ok(Math.max(...old)<-120);
 for(const width of [128,320]){
  const projected=projectSpectrum(s,rate,20,20000,true,width);
  const peak=projected.indexOf(Math.max(...projected));
  assert.ok(Math.abs(projected[peak]+20)<.001);
  assert.ok(Math.abs(peak-frequencyPosition(6000,20,20000,true)*(width-1))<=.5);
 }
 assert.deepEqual(visiblePeak(s,rate,20,20000,'A'),{hz:6000,db:-20,channel:'A'});
 assert.equal(visiblePeak(s,rate,20,5000,'A'),null);
});

test('log and linear rendering preserve in-band peaks across FFT sizes and do not mutate original bins',()=>{
 for(const n of [1024,4096,16384])for(const hz of [750,9000,12000,15000]){
  const s=spectrum(n,hz),copy=s.slice();
  for(const log of [true,false])for(const width of [1,128,319,1024]){
   const projected=projectSpectrum(s,rate,20,20000,log,width);
   assert.ok(Math.abs(Math.max(...projected)+20)<.001);
  }
  assert.deepEqual(s,copy);
 }
});

test('signed difference is reduced after subtracting same-frequency bins, never independent maxima',()=>{
 const a=new Float32Array(1025).fill(-80),b=a.slice();
 a[600]=-15;b[600]=-65;a[601]=-55;b[601]=-15;
 const d=projectSpectrum(b,rate,20,20000,true,128,a);
 assert.equal(Math.min(...d),-50);
 assert.equal(Math.max(...projectSpectrum(a,rate,20,20000,true,128,b)),50);
 assert.equal(Math.max(...projectSpectrum(a,rate,20,20000,true,128,a)),0);
});

test('zoomed bins interpolate and spectrogram cursor accounts for its footer',()=>{
 const bins=new Float32Array([-100,-60,-20]);
 const p=projectSpectrum(bins,rate,3000,9000,false,3);
 assert.deepEqual(Array.from(p),[-90,-80,-70]);
 assert.equal(spectrogramPosition(40,96),.5);
 assert.equal(spectrogramPosition(80,96),0);
 assert.equal(spectrogramPosition(95,96),0);
 assert.equal(spectrogramPosition(-1,96),1);
});

test('a single-sample impulse and undershoot survive long scope windows in time order',()=>{
 const data=new Float32Array(16400);data[4]=1;data[9]=.75;data[11]=-.5;data[16399]=-1;
 const values:number[]=[],positions:number[]=[];
 traceScope(data,8,16384,320,(x,y)=>{positions.push(x);values.push(y);});
 assert.deepEqual(values.filter(Boolean),[.75,-.5]);
 assert.equal(positions[0],1/16384);assert.equal(positions[1],3/16384);
 assert.ok(values.length<=640&&positions.every((t,i)=>!i||t>positions[i-1]));
 const zoom:number[]=[];traceScope(data,8,4,100,(_,v)=>zoom.push(v));
 assert.deepEqual(zoom,[0,.75,0,-.5]);
});
