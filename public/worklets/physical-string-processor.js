/* Alan AirHarp V1.10 — original fractional-delay plucked-string model.
 * No reference-site assets/code. Frequency-dependent loop loss, pluck-position
 * comb excitation and instrument-specific resonant body. Audio-clock scheduling.
 */
const SIZE=8192,MASK=SIZE-1;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const finite=(v,f)=>Number.isFinite(v)?v:f;
const presets={
 classical:[.32,2.1, .40, 105, 225],
 steel:[.77,3.5,.29, 115, 290],
 harp:[.50,5.0,.23, 88, 185],
 guzheng:[.84,3.8,.32, 145, 380],
 electric:[.68,5.8,.12, 220, 560],
 light:[.92,4.5,.20, 310, 720]
};
class PhysicalStringProcessor extends AudioWorkletProcessor{
 constructor(){
  super();this.buf=new Float32Array(SIZE);this.noise=new Float32Array(SIZE);
  this.w=0;this.delay=0;this.target=0;this.lp=0;this.active=false;this.pending=null;
  this.body1=0;this.body2=0;this.bodyPrev1=0;this.bodyPrev2=0;this.bendEnd=0;
  this.port.onmessage=({data:d})=>{
   if(!d||!Number.isFinite(d.frequency)||d.frequency<=0)return;
   if(d.type==='pluck'){this.pending=d;}
   if(d.type==='setFrequency'&&this.active){this.target=this.getDelay(d.frequency);this.bendEnd=0;}
  };
 }
 getDelay(f){return clamp(sampleRate/clamp(f,25,Math.min(6000,sampleRate/6))-.5,2,SIZE-3);}
 excite(d){
  const p=presets[d.instrument]||presets.classical;
  const strength=clamp(finite(d.velocity,.7),0,1), damping=clamp(finite(d.damping,.45),0,1);
  const position=clamp(finite(d.position,.5),.025,.975);
  this.delay=this.getDelay(d.frequency);this.target=this.delay;
  this.nominal=this.getDelay(finite(d.nominalFrequency,d.frequency));
  this.bendEnd=d.holdPitch?0:currentFrame+Math.round(sampleRate*.045);
  this.bright=clamp(p[0]*(.5+.5*strength)*(.75+.5*clamp(finite(d.brightness,.5),0,1)),.08,.99);
  const seconds=clamp(p[1]*(1.25-.95*damping)*clamp(finite(d.sustain,1),.2,3),.15,12);
  this.loss=Math.pow(.001,this.delay/(sampleRate*seconds));
  this.bodyMix=p[2];this.c1=1.985*Math.cos(2*Math.PI*p[3]/sampleRate);
  this.c2=1.98*Math.cos(2*Math.PI*p[4]/sampleRate);
  this.buf.fill(0);this.lp=0;this.w=0;this.body1=this.body2=this.bodyPrev1=this.bodyPrev2=0;
  const n=Math.ceil(this.delay)+2, notch=Math.max(1,Math.round(this.delay*position));
  let smooth=0;
  for(let j=0;j<n;j++){smooth+=this.bright*((Math.random()*2-1)-smooth);this.noise[j]=smooth;}
  for(let j=0;j<n;j++){this.buf[(SIZE-n+j)&MASK]=.45*(this.noise[j]-this.noise[(j+n-notch)%n]);}
  this.active=true;this.age=0;this.maxAge=Math.ceil(sampleRate*Math.min(15,seconds*1.4));
 }
 process(_inputs,outputs){
  const out=outputs[0]?.[0];if(!out)return true;
  const slew=1-Math.exp(-1/(sampleRate*.035));
  for(let i=0;i<out.length;i++){
   if(this.pending&&currentFrame+i>=Math.round(finite(this.pending.at,0)*sampleRate)){
    this.excite(this.pending);this.pending=null;
   }
   if(!this.active){out[i]=0;continue;}
   if(this.bendEnd&&currentFrame+i>=this.bendEnd){this.target=this.nominal;this.bendEnd=0;}
   this.delay+=(this.target-this.delay)*slew;
   const r=(this.w-this.delay+SIZE)%SIZE,k=Math.floor(r),f=r-k;
   const v=this.buf[k]*(1-f)+this.buf[(k+1)&MASK]*f;
   // Two-tap loop filter introduces half-sample delay, plus brightness loss.
   const avg=.5*(v+this.lp);this.lp=v;
   this.buf[this.w]=(avg*(1-this.bright*.35)+v*this.bright*.35)*this.loss;
   this.w=(this.w+1)&MASK;
   const b1=this.c1*this.body1-.985*this.bodyPrev1+.012*v;
   const b2=this.c2*this.body2-.98*this.bodyPrev2+.012*v;
   this.bodyPrev1=this.body1;this.body1=b1;this.bodyPrev2=this.body2;this.body2=b2;
   const x=v*(1-this.bodyMix)+this.bodyMix*(b1*.55+b2*.45);
   const fade=Math.min(1,Math.max(0,(this.maxAge-this.age)/(sampleRate*.025)));out[i]=Number.isFinite(x)?Math.tanh(x)*fade:0;
   if(++this.age>this.maxAge){this.active=false;}
  }
  return true;
 }
}
registerProcessor('physical-string-processor',PhysicalStringProcessor);
