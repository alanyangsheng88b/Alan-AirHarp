// Salamander Grand Piano V3, Alexander Holm, CC BY 3.0.
// MP3 distribution by darosh. Pinned files; no dependency or new audio context.
export function pianoSampleSpec(midi:number,velocity:number){
 const anchor=Math.max(21,Math.min(108,21+Math.round((midi-21)/3)*3)),layer=velocity<.42?6:velocity<.78?11:16;
 const name=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][anchor%12]+(Math.floor(anchor/12)-1);
 return {anchor,layer,url:'https://unpkg.com/@audio-samples/piano-mp3-velocity'+layer+'@1.0.5/audio/'+encodeURIComponent(name)+'v'+layer+'.mp3',rate:2**((midi-anchor)/12)};
}
type Decode=(bytes:ArrayBuffer)=>Promise<AudioBuffer>;
export class PianoSampleBank {
 private buffers=new Map<string,AudioBuffer>();private inflight=new Map<string,Promise<AudioBuffer>>();private bytes=0;
 enabled=false;
 get count(){return this.buffers.size;}
 lookup(midi:number,velocity:number){const spec=pianoSampleSpec(midi,velocity),buffer=this.buffers.get(spec.url);if(!buffer)return null;this.buffers.delete(spec.url);this.buffers.set(spec.url,buffer);return {buffer,rate:spec.rate};}
 private async download(url:string){
  let cache:Cache|undefined;try{if(typeof caches!=='undefined')cache=await caches.open('alan-piano-salamander-v1');}catch{}
  let response:Response|undefined;try{response=await cache?.match(url);}catch{}
  if(!response){response=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error('钢琴采样下载失败 '+response.status);try{await cache?.put(url,response.clone());}catch{}}
  return response.arrayBuffer();
 }
 load(midi:number,velocity:number,decode:Decode):Promise<AudioBuffer>{
  const {url}=pianoSampleSpec(midi,velocity),cached=this.buffers.get(url),pending=this.inflight.get(url);if(cached)return Promise.resolve(cached);if(pending)return pending;
  const job=this.download(url).then(decode).then(buffer=>{const bytes=buffer.length*buffer.numberOfChannels*4;while(this.bytes+bytes>96*1024*1024&&this.buffers.size){const key=this.buffers.keys().next().value!,old=this.buffers.get(key)!;this.bytes-=old.length*old.numberOfChannels*4;this.buffers.delete(key);}this.buffers.set(url,buffer);this.bytes+=bytes;return buffer;}).finally(()=>this.inflight.delete(url));this.inflight.set(url,job);return job;
 }
 async prepare(notes:readonly {midi:number;velocity:number}[],decode:Decode,progress:(done:number,total:number)=>void){
  const unique=[...new Map(notes.map(n=>[pianoSampleSpec(n.midi,n.velocity).url,n])).values()];let done=0,fail=0;const queue=[...unique];await Promise.all(Array.from({length:3},async()=>{for(let n=queue.shift();n;n=queue.shift()){try{await this.load(n.midi,n.velocity,decode);}catch{fail++;}progress(++done,unique.length);}}));this.enabled=fail<unique.length;return {done,fail,cached:this.count};
 }
}
export const pianoSamples=new PianoSampleBank();
/** Original procedural fallback, reused by live and offline contexts. */
export function fillPianoFallback(data:Float32Array,rate:number,midi:number){
 const frequency=440*2**((midi-69)/12),duration=data.length/rate,partials=Array.from({length:8},(_,i)=>({hz:frequency*(i+1)*Math.sqrt(1+.00015*(i+1)**2),amp:Math.pow(i+1,-1.45),decay:.65+i*.55+(midi-21)*.012})).filter(p=>p.hz<rate*.47);
 for(let i=0;i<data.length;i++){const t=i/rate;let v=0;for(const p of partials)v+=p.amp*Math.sin(2*Math.PI*p.hz*t)*Math.exp(-p.decay*t);data[i]=v*.42*Math.min(1,t/.006)*Math.min(1,(duration-t)/.12);}
}
