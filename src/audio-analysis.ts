// Original implementation; amplitude is one-sided peak dBFS, not power density.
export const db=(x:number)=>20*Math.log10(Math.max(1e-8,Math.abs(x)));
export function levels(a:Float32Array){let peak=0,sum=0,min=Infinity,max=-Infinity;for(const v of a){peak=Math.max(peak,Math.abs(v));sum+=v*v;min=Math.min(min,v);max=Math.max(max,v);}return {peak,rms:Math.sqrt(sum/Math.max(1,a.length)),pp:a.length?max-min:0};}
export class HannFFT {
 readonly window:Float64Array;readonly re:Float64Array;readonly im:Float64Array;readonly spectrum:Float32Array;private sum=0;private reverse:Uint32Array;private cos:Float64Array;private sin:Float64Array;
 readonly size:number;constructor(size:number){this.size=size;if(size<2||(size&(size-1)))throw Error('FFT size');this.window=new Float64Array(size);this.re=new Float64Array(size);this.im=new Float64Array(size);this.spectrum=new Float32Array(size/2+1);this.reverse=new Uint32Array(size);this.cos=new Float64Array(size/2);this.sin=new Float64Array(size/2);for(let i=0,j=0;i<size;i++){this.reverse[i]=j;let bit=size>>1;while(j&bit){j^=bit;bit>>=1;}j^=bit;}for(let i=0;i<size/2;i++){this.cos[i]=Math.cos(-2*Math.PI*i/size);this.sin[i]=Math.sin(-2*Math.PI*i/size);}for(let i=0;i<size;i++){const w=.5-.5*Math.cos(2*Math.PI*i/size);this.window[i]=w;this.sum+=w;}}
 run(input:Float32Array){const n=this.size,r=this.re,m=this.im;if(input.length!==n)throw Error('FFT input length');for(let i=0;i<n;i++){const j=this.reverse[i];r[j]=input[i]*this.window[i];m[j]=0;}for(let len=2;len<=n;len*=2){const step=n/len;for(let j=0;j<len/2;j++){const c=this.cos[step*j],s=this.sin[step*j];for(let i=j;i<n;i+=len){const k=i+len/2,x=r[k]*c-m[k]*s,y=r[k]*s+m[k]*c;r[k]=r[i]-x;m[k]=m[i]-y;r[i]+=x;m[i]+=y;}}}for(let i=0;i<=n/2;i++)this.spectrum[i]=db(Math.hypot(r[i],m[i])*(i===0||i===n/2?1:2)/this.sum);return this.spectrum;}
}
export function triggerIndex(a:Float32Array,span:number,mode:string){const start=Math.max(0,a.length-span);if(mode==='free')return start;const rising=mode!=='fall';const threshold=Math.max(.002,levels(a).peak*.04);for(let i=start;i>=1;i--){if(rising?a[i-1]<0&&a[i]>=0:a[i-1]>0&&a[i]<=0){const end=Math.min(a.length,i+Math.max(2,Math.floor(span/12)));for(let j=i;j<end;j++)if(rising?a[j]>=threshold:a[j]<=-threshold)return i;}}return start;}
export function frequencyAt(x:number,min:number,max:number,log:boolean){return log?min*Math.pow(max/min,x):min+(max-min)*x;}
export function frequencyPosition(f:number,min:number,max:number,log:boolean){return log?Math.log(f/min)/Math.log(max/min):(f-min)/(max-min);}
export function binDb(a:Float32Array,f:number,rate:number){const bin=Math.max(0,Math.min(a.length-1,f*(a.length-1)*2/rate));const lo=Math.floor(bin),hi=Math.min(a.length-1,lo+1);return a[lo]+(a[hi]-a[lo])*(bin-lo);}
export function pitchEstimate(a:Float32Array,rate:number){if(levels(a).rms<.002)return null;const stride=Math.max(1,Math.floor(rate/12000)),n=Math.min(1200,Math.floor(a.length/stride)),sr=rate/stride;if(n<120)return null;const low=Math.max(2,Math.floor(sr/1500)),high=Math.min(Math.floor(sr/55),Math.floor(n/3));const vals=new Float64Array(high+2);let mean=0;const start=a.length-n*stride;for(let i=0;i<n;i++)mean+=a[start+i*stride];mean/=n;for(let lag=low;lag<=high;lag++){let cross=0,x2=0,y2=0;for(let i=0;i<n-high;i++){const x=a[start+i*stride]-mean,y=a[start+(i+lag)*stride]-mean;cross+=x*y;x2+=x*x;y2+=y*y;}vals[lag]=cross/Math.sqrt(Math.max(1e-12,x2*y2));}for(let i=low+1;i<high;i++){const v=vals[i];if(v>.92&&v>=vals[i-1]&&v>=vals[i+1]){const den=vals[i-1]-2*v+vals[i+1],delta=den?Math.max(-.5,Math.min(.5,.5*(vals[i-1]-vals[i+1])/den)):0;return {hz:sr/(i+delta),confidence:v};}}return null;}
export function noteFor(hz:number){const m=69+12*Math.log2(hz/440),i=Math.round(m);return {name:['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][((i%12)+12)%12]+(Math.floor(i/12)-1),cents:Math.round((m-i)*100)};}
export class Ring<T>{private values:(T|undefined)[];private head=0;length=0;readonly capacity:number;constructor(capacity:number){this.capacity=capacity;this.values=new Array(capacity);}push(x:T){this.values[this.head]=x;this.head=(this.head+1)%this.capacity;this.length=Math.min(this.capacity,this.length+1);}at(i:number){if(i<0||i>=this.length)return undefined;return this.values[(this.head-this.length+i+this.capacity)%this.capacity];}clear(){this.values.fill(undefined);this.head=0;this.length=0;}}

// Suppress harmonic labels if the local spectral peak is not actually present.
export function harmonicPeaks(s:Float32Array,rate:number,f0:number){const step=rate/((s.length-1)*2),out:{hz:number;db:number;harmonic:number}[]=[];for(let h=1;h<=12;h++){const target=f0*h;if(target>rate/2)break;const center=Math.round(target/step),radius=Math.max(1,Math.ceil(target*.015/step));let best=-1;for(let i=Math.max(1,center-radius);i<=Math.min(s.length-2,center+radius);i++)if(s[i]>=s[i-1]&&s[i]>=s[i+1]&&(best<0||s[i]>s[best]))best=i;if(best<0||s[best]<-90)continue;const peak=s[best],den=s[best-1]-2*peak+s[best+1],delta=den?Math.max(-.5,Math.min(.5,.5*(s[best-1]-s[best+1])/den)):0;const hz=(best+delta)*step;if(Math.abs(hz-target)>Math.max(step,target*.015))continue;out.push({hz,db:peak-.25*(s[best-1]-s[best+1])*delta,harmonic:h});}return out;}

/** Pearson correlation on overlapping, DC-removed real samples. Positive lag means B follows A. */
export function signalCorrelation(a:Float32Array,b:Float32Array,lag=0,stride=1):number|null {
 const start=Math.max(0,-lag),end=Math.min(a.length,b.length-lag);
 let sx=0,sy=0,xx=0,yy=0,xy=0,n=0;
 for(let i=start;i<end;i+=stride){const x=a[i],y=b[i+lag];sx+=x;sy+=y;xx+=x*x;yy+=y*y;xy+=x*y;n++;}
 if(n<32)return null;
 const vx=xx-sx*sx/n,vy=yy-sy*sy/n;
 if(vx/n<1e-8||vy/n<1e-8)return null;
 return Math.max(-1,Math.min(1,(xy-sx*sy/n)/Math.sqrt(vx*vy)));
}
/** Bounded integer-sample estimate, using normalized absolute correlation and ambiguity rejection.
 * Confidence is a heuristic score, not a probability. Periodic signals may be indeterminate. */
export function estimateDelay(a:Float32Array,b:Float32Array,rate:number,maxMs=20){
 const limit=Math.min(Math.floor(Math.min(a.length,b.length)/4),Math.floor(rate*Math.max(0,maxMs)/1000),2048);
 const stride=Math.max(1,Math.floor(Math.min(a.length,b.length)/1024));
 const scores=new Float32Array(2*limit+1);let best=-1,lag=0,correlation=0;
 for(let i=-limit;i<=limit;i++){const c=signalCorrelation(a,b,i,stride);if(c===null)continue;const v=Math.abs(c);scores[i+limit]=v;if(v>best){best=v;lag=i;correlation=c;}}
 if(best<.45)return null;
 let second=0;for(let i=-limit;i<=limit;i++)if(Math.abs(i-lag)>Math.max(2,Math.floor(rate*.0005)))second=Math.max(second,scores[i+limit]);
 const confidence=Math.max(0,Math.min(1,(best-second)*3))*best;
 return {samples:lag,ms:lag/rate*1000,correlation,confidence,ambiguous:confidence<.25||Math.abs(lag)===limit&&limit>0};
}
export function alignedWaveforms(a:Float32Array,b:Float32Array,lag:number){
 const shift=Math.max(-Math.floor(Math.min(a.length,b.length)/2),Math.min(Math.floor(Math.min(a.length,b.length)/2),Math.round(lag)));
 const start=Math.max(0,-shift),end=Math.min(a.length,b.length-shift);
 return {a:a.subarray(start,end),b:b.subarray(start+shift,end+shift)};
}

/** Windowed complex projection of a real signal at a requested frequency. */
export function measuredTone(a:Float32Array,rate:number,hz:number){
 if(!Number.isFinite(hz)||hz<=0||hz>=rate/2||a.length*hz/rate<3)return null;
 let re=0,im=0,sum=0,mean=0;for(const x of a)mean+=x;mean/=a.length;
 for(let i=0;i<a.length;i++){const w=.5-.5*Math.cos(2*Math.PI*i/a.length),p=2*Math.PI*hz*i/rate,x=(a[i]-mean)*w;re+=x*Math.cos(p);im-=x*Math.sin(p);sum+=w;}
 const amp=2*Math.hypot(re,im)/sum;return amp<.001?null:{amp,phase:Math.atan2(im,re)};
}
/** Phase and gain of the observed component, not a transfer-function measurement. */
export function toneComparison(a:Float32Array,b:Float32Array,rate:number,hz:number){
 const x=measuredTone(a,rate,hz),y=measuredTone(b,rate,hz);if(!x||!y)return null;
 const p=(y.phase-x.phase)*180/Math.PI;
 return {gainDb:db(y.amp/x.amp),phaseDeg:((p+540)%360)-180};
}
