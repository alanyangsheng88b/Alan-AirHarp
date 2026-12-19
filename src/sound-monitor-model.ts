import {HannFFT,db,levels} from './audio-analysis.ts';
import {projectSpectrum,visiblePeak} from './analysis-projection.ts';

export const MONITOR_SIZE=4096;
export const HISTORY_SIZE=36;
export const spectrumFloor=-96;
export const lowHz=40;
export const highHz=(rate:number)=>Math.min(rate/2,16000);
export type MonitorFrame=ReturnType<SoundMonitorAnalysis['read']>;

/** Digital mono spectrum, including a peak-preserving display reduction. */
export class SoundMonitorAnalysis {
 private fft=new HannFFT(MONITOR_SIZE);
 read(samples:Float32Array,rate:number,time:number) {
  const bins=this.fft.run(samples),hi=highHz(rate);
  const {peak,rms}=levels(samples);
  return {
   time,rate,peak,rms,peakDb:db(peak),
   waveform:samples.slice(),
   spectrum:projectSpectrum(bins,rate,lowHz,hi,true,108),
   strongest:visiblePeak(bins,rate,lowHz,hi,'A'),
  };
 }
 preview(signal:Float32Array,rate:number){
  if(signal.length<MONITOR_SIZE)throw Error('Short offline preview');
  const frames:ReturnType<SoundMonitorAnalysis['read']>[]=[];
  let loudest=0;
  for(let i=0;i<HISTORY_SIZE;i++){
   const offset=Math.round((signal.length-MONITOR_SIZE)*i/(HISTORY_SIZE-1));
   const frame=this.read(signal.subarray(offset,offset+MONITOR_SIZE),rate,(offset+MONITOR_SIZE)/rate);
   frames.push(frame);
   if(frame.rms>frames[loudest].rms)loudest=i;
  }
  return {frames,loudest};
 }
}
