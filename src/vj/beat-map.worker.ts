import {analyzeBeatMap} from './beat-map';

// Keep the decoded playback buffer owned by the audio engine. Only a copy
// is transferred to this worker. Results remain estimates of a mixed signal.
const scope=self as unknown as {
 onmessage: ((event:MessageEvent<{samples:Float32Array;sampleRate:number}>)=>void)|null;
 postMessage: (data:unknown)=>void;
};
scope.onmessage=async ({data})=>{
 try {
  const {samples,sampleRate}=data;
  if(!Number.isFinite(sampleRate)||sampleRate<=0||!samples.length)throw Error('Invalid PCM');
  const map=await analyzeBeatMap(samples,sampleRate);
  const peaks:number[]=[];
  const bins=Math.min(960,samples.length);
  for(let i=0;i<bins;i++){
   let peak=0;
   for(let j=Math.floor(i*samples.length/bins);j<Math.floor((i+1)*samples.length/bins);j++)peak=Math.max(peak,Math.abs(samples[j]));
   peaks.push(peak);
  }
  scope.postMessage({map,peaks});
 }catch(error){scope.postMessage({error:String(error)});}
};
