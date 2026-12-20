/** Fractional-delay Karplus–Strong: bounded feedback and smooth retuning. */
const SIZE=8192, DECAY=.9945, BRIGHTNESS=.55;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
class KarplusStrongProcessor extends AudioWorkletProcessor {
 constructor(options){
  super(options);this.buffer=new Float32Array(SIZE);this.write=0;this.delay=0;
  this.target=0;this.last=0;this.decay=DECAY;this.pending=options?.processorOptions?.pluck??null;
  this.port.onmessage=({data})=>{
   if(!Number.isFinite(data.frequency)||data.frequency<=0)return;
   const d=clamp(sampleRate/data.frequency-.5,2,SIZE-3);
   if(data.type==='pluck')this.pluck(d,data.brightness,data.decay,data.position);
   else if(data.type==='setFrequency'&&this.delay)this.target=d;
  };
 }
 pluck(d,brightness=BRIGHTNESS,decay=DECAY,position=.5){
  this.delay=this.target=d;this.write=0;this.last=0;this.buffer.fill(0);
  this.decay=Number.isFinite(decay)?clamp(decay,.96,.999):DECAY;
  const b=Number.isFinite(brightness)?clamp(brightness,.15,1):BRIGHTNESS;
  const p=Number.isFinite(position)?clamp(position,.04,.96):.5;
  const count=Math.ceil(d)+2;let noise=0;
  for(let i=0;i<count;i++){
   noise+=b*((Math.random()*2-1)-noise);
   const x=i/Math.max(1,count-1),shape=x<p?x/p:(1-x)/(1-p);
   this.buffer[(SIZE-count+i)%SIZE]=noise*(.45+.55*shape);
  }
 }
 process(_inputs,outputs){
  const out=outputs[0]?.[0];if(!out)return true;
  const glide=1-Math.exp(-1/(sampleRate*.045));
  for(let i=0;i<out.length;i++){
   if(this.pending&&currentFrame+i>=Math.round(this.pending.at*sampleRate)){const d=this.pending;this.pending=null;this.pluck(clamp(sampleRate/d.frequency-.5,2,SIZE-3),d.brightness,d.decay,d.position);}
   if(!this.delay){out[i]=0;continue;}
   this.delay+=(this.target-this.delay)*glide;
   const r=(this.write-this.delay+SIZE)%SIZE,k=Math.floor(r),frac=r-k;
   const value=this.buffer[k]*(1-frac)+this.buffer[(k+1)%SIZE]*frac;
   this.buffer[this.write]=.5*(value+this.last)*this.decay;
   this.last=value;out[i]=value;this.write=(this.write+1)%SIZE;
  }return true;
 }
}
registerProcessor('ks-processor',KarplusStrongProcessor);
