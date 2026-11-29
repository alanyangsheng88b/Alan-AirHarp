// Offline energy-onset analysis. Grid and meter are estimates, not annotated stems.
export type BeatMap={bpm:number;confidence:number;origin:number;duration:number;onsets:number[]};
export async function analyzeBeatMap(samples:Float32Array,sampleRate:number):Promise<BeatMap>{
 const hop=Math.max(1,Math.round(sampleRate*.01)),step=hop/sampleRate,energy:number[]=[],onsets:number[]=[];let prev=0,mean=0,last=-1;
 for(let i=0;i<samples.length;i+=hop){let sum=0;for(let j=i;j<Math.min(i+hop,samples.length);j+=4)sum+=samples[j]*samples[j];const e=Math.sqrt(sum/Math.max(1,Math.ceil(Math.min(hop,samples.length-i)/4))),flux=Math.max(0,e-prev);prev=e;mean+=.035*(flux-mean);energy.push(flux);const t=i/sampleRate;if(e>.008&&flux>Math.max(.008,mean*3)&&t-last>.12){onsets.push(t);last=t;}if(i%(hop*500)===0)await new Promise<void>(resolve=>setTimeout(resolve,0));}
 let best=0,lag=50;for(let k=Math.round(.25/step);k<=Math.round(1/step);k++){let dot=0,aa=0,bb=0;for(let i=k;i<energy.length;i++){const a=energy[i],b=energy[i-k];dot+=a*b;aa+=a*a;bb+=b*b;}const score=dot/Math.sqrt(Math.max(1e-12,aa*bb));if(score>best+.015){best=score;lag=k;}}
 const period=lag*step;let x=0,y=0;for(const t of onsets){x+=Math.cos(t/period*2*Math.PI);y+=Math.sin(t/period*2*Math.PI);}const coherence=Math.hypot(x,y)/Math.max(1,onsets.length),origin=((Math.atan2(y,x)/(2*Math.PI)+1)%1)*period;
 return{bpm:60/period,confidence:onsets.length>=6?Math.min(best,coherence):0,origin,duration:samples.length/sampleRate,onsets};
}
export function beatMapPosition(map:BeatMap,seconds:number){return Math.max(0,(seconds-map.origin)*map.bpm/240);}
