// Original multiband spectral-flux/interval tracker for mixed audio. All meter labels are estimates.
export type TempoSegment={start:number;end:number;bpm:number;confidence:number};
export type BeatMap={bpm:number;confidence:number;origin:number;duration:number;onsets:number[];beats?:number[];tempoSegments?:TempoSegment[]};
function estimateTempo(onsets:number[]){
 if(onsets.length<5)return {bpm:120,confidence:0,period:.5};
 const gaps=onsets.slice(1).map((t,i)=>t-onsets[i]).filter(d=>d>=.12&&d<=2.5);
 if(gaps.length<4)return {bpm:120,confidence:0,period:.5};
 let best=-1,period=.5;
 for(let bpm=50;bpm<=210;bpm+=.5){
  const p=60/bpm;let score=0;
  for(const d of gaps){const n=Math.max(1,Math.round(d/p)),err=Math.abs(d-n*p);score+=Math.exp(-.5*(err/.024)**2)/Math.sqrt(n);}
  score/=gaps.length;if(score>best){best=score;period=p;}
 }
 const near=gaps.map(d=>{const n=Math.max(1,Math.round(d/period));return {p:d/n,n};}).filter(x=>Math.abs(x.p-period)<.035);
 if(near.length){period=near.reduce((sum,x)=>sum+x.p*x.n,0)/near.reduce((sum,x)=>sum+x.n,0);}
 return {bpm:60/period,confidence:Math.max(0,Math.min(1,best)),period};
}
function extractOnsets(samples:Float32Array,sampleRate:number):number[]{
 const dec=Math.max(1,Math.floor(sampleRate/12000)),sr=sampleRate/dec,n=512,hop=Math.max(1,Math.round(sr*.01)),step=hop/sr;
 const pcm=new Float32Array(Math.ceil(samples.length/dec));
 for(let i=0;i<pcm.length;i++){let sum=0,count=0;for(let j=i*dec;j<Math.min(samples.length,(i+1)*dec);j++){sum+=samples[j];count++;}pcm[i]=sum/Math.max(1,count);}
 const re=new Float32Array(n),im=new Float32Array(n),prev=new Float32Array(n/2),window=new Float32Array(n),rev=new Uint16Array(n),cos=new Float32Array(n/2),sin=new Float32Array(n/2);
 for(let i=0;i<n;i++){window[i]=.5-.5*Math.cos(2*Math.PI*i/(n-1));let v=i,r=0;for(let b=0;b<9;b++){r=r*2+(v&1);v>>=1;}rev[i]=r;}
 for(let i=0;i<n/2;i++){cos[i]=Math.cos(-2*Math.PI*i/n);sin[i]=Math.sin(-2*Math.PI*i/n);}
 const novelty:number[]=[],rmsFlux:number[]=[];let oldRms=0;
 for(let pos=0;pos<pcm.length;pos+=hop){
  let energy=0,count=0;for(let j=pos;j<Math.min(pcm.length,pos+hop);j++){energy+=pcm[j]*pcm[j];count++;}
  const rms=Math.sqrt(energy/Math.max(1,count)),rise=Math.max(0,rms-oldRms);oldRms=rms;
  for(let i=0;i<n;i++){re[rev[i]]=(pcm[pos+hop-n+i]??0)*window[i];im[rev[i]]=0;}
  for(let size=2;size<=n;size*=2){const half=size/2,stride=n/size;for(let i=0;i<n;i+=size){for(let j=0;j<half;j++){const a=i+j,b=a+half,k=j*stride,rr=re[b]*cos[k]-im[b]*sin[k],ii=re[b]*sin[k]+im[b]*cos[k];re[b]=re[a]-rr;im[b]=im[a]-ii;re[a]+=rr;im[a]+=ii;}}}
  const bands=[0,0,0,0],counts=[0,0,0,0];
  for(let k=1;k<n/2;k++){const hz=k*sr/n,band=hz<160?0:hz<800?1:hz<2500?2:3;const m=Math.log1p(10*Math.hypot(re[k],im[k])/n);bands[band]+=Math.max(0,m-prev[k]);counts[band]++;prev[k]=m;}
  const spectral=bands.reduce((a,v,i)=>a+v/Math.max(1,counts[i]),0);
  novelty.push(rise*3+spectral);rmsFlux.push(rise);
 }
 const onsets:number[]=[];let mean=0,last=-1;
 for(let i=0;i<novelty.length;i++){
  const v=novelty[i];mean+=.025*(v-mean);
  if(v<Math.max(.014,mean*2.7)||v<(novelty[i-1]??0)||v<(novelty[i+1]??0))continue;
  let peak=i;for(let j=Math.max(0,i-4);j<=i;j++)if(rmsFlux[j]>rmsFlux[peak])peak=j;
  const t=peak*step;if(t-last<.12)continue;onsets.push(t);last=t;
 }
 return onsets;
}
function buildBeatMap(samples:Float32Array,sampleRate:number):BeatMap{
 const duration=samples.length/sampleRate,onsets=extractOnsets(samples,sampleRate),global=estimateTempo(onsets),segments:TempoSegment[]=[];
 for(let start=0;start<duration;start+=8){
  const end=Math.min(duration,start+8),local=estimateTempo(onsets.filter(t=>t>=start&&t<end));
  const fit=local.confidence>=.55?local:global;
  segments.push({start,end,bpm:fit.bpm,confidence:local.confidence});
 }
 const reliable=segments.filter(s=>s.confidence>=.55);
 const confidence=onsets.length>=6?(reliable.length?reliable.reduce((a,s)=>a+s.confidence,0)/reliable.length*Math.min(1,reliable.length/Math.max(1,segments.length)*1.5):global.confidence):0;
 const bpm=global.bpm,origin=onsets[0]??0,beats:number[]=[];
 if(confidence>=.55&&onsets.length){
  let t=origin,oi=0;
  while(t<duration&&beats.length<Math.ceil(duration*5)+10){
   beats.push(t);
   const seg=segments[Math.min(segments.length-1,Math.floor((t+.08)/8))],period=60/(seg?.bpm??bpm),expected=t+period;
   while(oi+1<onsets.length&&onsets[oi+1]<=expected)oi++;
   let candidate=onsets[oi];
   if(oi+1<onsets.length&&Math.abs(onsets[oi+1]-expected)<Math.abs(candidate-expected))candidate=onsets[oi+1];
   t=candidate>t+.12&&Math.abs(candidate-expected)<=period*.22?candidate:expected;
  }
 }
 return {bpm,confidence,origin,duration,onsets,beats,tempoSegments:segments};
}
export async function analyzeBeatMap(samples:Float32Array,sampleRate:number):Promise<BeatMap>{if(!Number.isFinite(sampleRate)||sampleRate<=0)throw Error('Invalid sample rate');return buildBeatMap(samples,sampleRate);}
export function beatMapPosition(map:BeatMap,seconds:number){
 const beats=map.beats;
 if(!beats||beats.length<2)return Math.max(0,(seconds-map.origin)*map.bpm/240);
 if(seconds<=beats[0])return 0;
 if(seconds>=beats[beats.length-1])return (beats.length-1+(seconds-beats[beats.length-1])*beatMapTempo(map,Math.min(seconds,Math.max(0,map.duration-1e-6)))/60)/4;
 let lo=0,hi=beats.length-1;while(lo+1<hi){const m=(lo+hi)>>1;if(beats[m]<=seconds)lo=m;else hi=m;}
 return (lo+(seconds-beats[lo])/Math.max(.001,beats[hi]-beats[lo]))/4;
}
export function beatMapTempo(map:BeatMap,seconds:number){return map.tempoSegments?.find(s=>seconds>=s.start&&seconds<s.end)?.bpm??map.bpm;}
