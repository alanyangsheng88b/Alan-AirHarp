import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HannFFT,levels,db,triggerIndex,frequencyAt,frequencyPosition,binDb,pitchEstimate,noteFor,Ring,harmonicPeaks,signalCorrelation,estimateDelay,alignedWaveforms,toneComparison} from '../src/audio-analysis.ts';
const rate=48000,n=4096;
const sine=(hz:number,amp:number)=>Float32Array.from({length:n},(_,i)=>amp*Math.sin(2*Math.PI*hz*i/rate));
test('Hann coherent amplitude, RMS, peak, harmonic bins',()=>{const a=sine(750,.5),fft=new HannFFT(n),spec=fft.run(a);assert.ok(Math.abs(spec[64]-db(.5))<.001);assert.ok(Math.abs(levels(a).rms-.5/Math.sqrt(2))<1e-6);assert.ok(Math.abs(levels(a).pp-1)<1e-6);assert.ok(Math.abs(binDb(spec,750,rate)-db(.5))<.001);const combined=Float32Array.from(a,(x,i)=>x+.1*Math.sin(2*Math.PI*1500*i/rate));const s=fft.run(combined);assert.ok(Math.abs(s[128]+20)<.01);});
test('FFT sizes, DC and Nyquist calibration',()=>{for(const size of [1024,2048,4096,8192,16384]){const fft=new HannFFT(size),a=new Float32Array(size).fill(.25);assert.ok(Math.abs(fft.run(a)[0]-db(.25))<.001);for(let i=0;i<size;i++)a[i]=i%2?.25:-.25;assert.ok(Math.abs(fft.run(a)[size/2]-db(.25))<.001);}});
test('single tone and silence, note mapping',()=>{const p=pitchEstimate(sine(440,.3),rate);assert.ok(p&&Math.abs(p.hz-440)<2);assert.equal(noteFor(440).name,'A4');assert.equal(pitchEstimate(new Float32Array(n),rate),null);});
test('frequency axes invert and ring wrap',()=>{for(const log of [false,true]){const f=frequencyAt(.35,20,20000,log);assert.ok(Math.abs(frequencyPosition(f,20,20000,log)-.35)<1e-9);}const r=new Ring<number>(2);r.push(1);r.push(2);r.push(3);assert.equal(r.at(0),2);assert.equal(r.at(1),3);assert.equal(r.at(2),undefined);r.clear();assert.equal(r.length,0);});
test('scope trigger has complete window',()=>{const a=sine(750,.5);for(const mode of ['rise','fall','free']){const s=triggerIndex(a,960,mode);assert.ok(s>=0&&s+960<=a.length);if(mode==='rise')assert.ok(a[s]>=0&&a[s-1]<0);if(mode==='fall')assert.ok(a[s]<=0&&a[s-1]>0);}});

test('measured harmonic labels exclude absent harmonics',()=>{const fft=new HannFFT(n),a=sine(750,.5);const pure=harmonicPeaks(fft.run(a),rate,750);assert.deepEqual(pure.map(x=>x.harmonic),[1]);const mixed=Float32Array.from(a,(x,i)=>x+.1*Math.sin(2*Math.PI*1500*i/rate));const peaks=harmonicPeaks(fft.run(mixed),rate,750);assert.deepEqual(peaks.map(x=>x.harmonic),[1,2]);assert.ok(Math.abs(peaks[1].hz-1500)<1);assert.ok(Math.abs(peaks[1].db+20)<.01);});

test('delay estimator identifies both directions and polarity on broadband data',()=>{
 let seed=123;const a=Float32Array.from({length:n},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed/4294967296-.5)*.4;});
 for(const d of [137,-93]){const b=Float32Array.from(a,(_,i)=>i-d>=0&&i-d<a.length?-a[i-d]:0);
 const e=estimateDelay(a,b,rate);assert.ok(e&&!e.ambiguous);assert.equal(e.samples,d);assert.ok(e.correlation<-.99);const w=alignedWaveforms(a,b,d);assert.ok((signalCorrelation(w.a,w.b)??0)<-.99);}
});
test('delay estimator rejects silence and flags periodic ambiguity',()=>{
 assert.equal(estimateDelay(new Float32Array(n),new Float32Array(n),rate),null);
 const a=sine(1000,.2);assert.ok(estimateDelay(a,a,rate)?.ambiguous);
});

test('observed phase and gain on synthetic reference tones',()=>{
 const a=sine(750,.4),b=Float32Array.from(a,(_,i)=>.2*Math.sin(2*Math.PI*750*i/rate+Math.PI/3));
 const x=toneComparison(a,b,rate,750);assert.ok(x);assert.ok(Math.abs(x.gainDb+6.0206)<.01);assert.ok(Math.abs(x.phaseDeg-60)<.1);
 assert.equal(toneComparison(a,new Float32Array(n),rate,750),null);
});
