import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HISTORY_SIZE,MONITOR_SIZE,SoundMonitorAnalysis} from '../src/sound-monitor-model.ts';

const rate=48000;
function tone(n:number,amplitude=.1){return Float32Array.from({length:n},(_,i)=>amplitude*Math.sin(i*2*Math.PI*6000/rate));}
test('compact monitor reads real sample amplitudes; projection retains the 6 kHz bin',()=>{
 const model=new SoundMonitorAnalysis(),pcm=tone(MONITOR_SIZE);
 const read=model.read(pcm,rate,1);
 assert.ok(Math.abs(read.peakDb+20)<.001);
 assert.ok(Math.abs(read.rms-.1/Math.sqrt(2))<1e-7);
 assert.ok(read.strongest&&read.strongest.hz===6000);
 assert.ok(Math.abs(Math.max(...read.spectrum)+20)<.001);
 pcm.fill(0);const silent=model.read(pcm,rate,2);
 assert.equal(silent.peak,0);assert.equal(silent.strongest,null);
 assert.ok(read.waveform[1]>0&&Math.max(...read.spectrum)>-21);
});
test('offline signal history tracks real frame times, leading silence and the loudest segment',()=>{
 const pcm=new Float32Array(rate);pcm.set(tone(MONITOR_SIZE*3),MONITOR_SIZE*3);
 const {frames,loudest}=new SoundMonitorAnalysis().preview(pcm,rate);
 assert.equal(frames.length,HISTORY_SIZE);assert.equal(frames[0].peak,0);
 assert.equal(frames.at(-1)?.time,1);assert.equal(frames.at(-1)?.peak,0);
 assert.ok(frames[loudest].time>.28&&frames[loudest].time<.6);
 assert.ok(frames.every((f,i)=>!i||f.time>frames[i-1].time));
 assert.throws(()=>new SoundMonitorAnalysis().preview(new Float32Array(300),rate));
});
