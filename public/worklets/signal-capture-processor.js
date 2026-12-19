// Five simultaneous mono inputs; no audio is emitted by this diagnostic processor.
class SignalCapture extends AudioWorkletProcessor {
 constructor(){super();this.size=2048;this.offset=0;this.start=0;this.channels=Array.from({length:5},()=>new Float32Array(this.size));}
 process(inputs,outputs){const n=outputs[0]?.[0]?.length||128;for(let i=0;i<n;i++){if(!this.offset)this.start=currentFrame+i;for(let c=0;c<5;c++)this.channels[c][this.offset]=inputs[c]?.[0]?.[i]??0;this.offset++;if(this.offset===this.size){const channels=this.channels;this.port.postMessage({start:this.start,channels},channels.map(c=>c.buffer));this.channels=Array.from({length:5},()=>new Float32Array(this.size));this.offset=0;}}return true;}
}
registerProcessor('alan-signal-capture',SignalCapture);
