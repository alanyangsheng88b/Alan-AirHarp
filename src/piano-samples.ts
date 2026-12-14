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
/** Same damped partials as the analytic voice, using a two-pole recurrence.
 * Only the initial conditions require trig and exp, not every audio sample. */
export function fillPianoFallback(data:Float32Array, rate:number, midi:number) {
 const frequency=440*2**((midi-69)/12);
 data.fill(0);
 for(let h=1;h<=8;h++) {
  const hz=frequency*h*Math.sqrt(1+.00015*h*h);
  if(hz>=rate*.47)break;
  const omega=2*Math.PI*hz/rate;
  const r=Math.exp(-(.65+(h-1)*.55+(midi-21)*.012)/rate);
  const a=2*r*Math.cos(omega),b=r*r;
  let previous=0,current=Math.pow(h,-1.45)*r*Math.sin(omega);
  for(let i=1;i<data.length;i++){
   data[i]+=current;
   const next=a*current-b*previous;
   previous=current;current=next;
  }
 }
 const attack=rate*.006,release=rate*.12;
 for(let i=0;i<data.length;i++)data[i]*=.42*Math.min(1,i/attack)*Math.min(1,(data.length-i)/release);
}

type PianoContext=Pick<BaseAudioContext,'createBuffer'|'sampleRate'>;
const pianoCache=new WeakMap<PianoContext,Map<number,AudioBuffer>>();

/** Live and offline use the same velocity mapping and sample policy.
 * A separate source is still created for every independent key attack. */
export function pianoSource(context:PianoContext,midi:number,velocity:number,offline=false) {
 const sample=pianoSamples.enabled?pianoSamples.lookup(midi,velocity):null;
 let buffer=sample?.buffer;
 if(!buffer){
  let bank=pianoCache.get(context);
  if(!bank){bank=new Map();pianoCache.set(context,bank);}
  buffer=bank.get(midi);
  if(buffer)bank.delete(midi); // refresh LRU position
  else {
   const rate=context.sampleRate;
   buffer=context.createBuffer(1,Math.ceil(rate*3.2),rate);
   fillPianoFallback(buffer.getChannelData(0),rate,midi);
   // Offline sources retain their buffers until the render ends anyway.
   // Reuse each pitch rather than allocating again for every repeated note.
   if(bank.size>=(offline?88:32))bank.delete(bank.keys().next().value!);
  }
  bank.set(midi,buffer);
 }
 const gain=Math.max(.02,Math.min(1,velocity))*(buffer.numberOfChannels===2?.32:.23);
 return {buffer,gain,rate:sample?.rate??1,sampled:!!sample};
}

export type PianoVoice={start:number;releaseAt:number;retire:()=>void};
/** First take a release tail, then the shortest remaining scheduled note.
 * Retain pending attacks and held notes where another choice is available. */
export function voiceToRetire<T extends Pick<PianoVoice,'start'|'releaseAt'>>(voices:Iterable<T>,now:number) {
 let best:T|undefined;
 for(const voice of voices){
  if(!best){best=voice;continue;}
  if((voice.start<=now)!==(best.start<=now)){
   if(voice.start<=now)best=voice;
  }else if(voice.releaseAt<best.releaseAt||(voice.releaseAt===best.releaseAt&&voice.start<best.start))best=voice;
 }
 return best;
}
