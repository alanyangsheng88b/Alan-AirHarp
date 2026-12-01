export type PCMDepth=16|24;
type PCMBuffer=Pick<AudioBuffer,'numberOfChannels'|'length'|'sampleRate'|'getChannelData'>;
/** Interleaved signed little-endian PCM, no normalization or hidden gain. */
export function wavPCM(buffer:PCMBuffer,depth:PCMDepth=16){
 if(depth!==16&&depth!==24)throw Error('Unsupported PCM bit depth');
 const channels=buffer.numberOfChannels,frames=buffer.length,stride=depth/8,block=channels*stride,size=frames*block;
 if(!Number.isSafeInteger(size)||size>0xffffffff-36||channels<1||channels>32)throw Error('WAV size/channel limit');
 const bytes=new ArrayBuffer(44+size),v=new DataView(bytes);
 const str=(at:number,s:string)=>{for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i));};
 str(0,'RIFF');v.setUint32(4,36+size,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,buffer.sampleRate,true);v.setUint32(28,buffer.sampleRate*block,true);v.setUint16(32,block,true);v.setUint16(34,depth,true);str(36,'data');v.setUint32(40,size,true);
 const data=Array.from({length:channels},(_,c)=>buffer.getChannelData(c)),scale=2**(depth-1);let off=44;
 for(let i=0;i<frames;i++)for(let c=0;c<channels;c++){const raw=data[c][i],n=Number.isFinite(raw)?Math.max(-1,Math.min(1,raw)):0,x=Math.round(n*(n<0?scale:scale-1));if(depth===16)v.setInt16(off,x,true);else{v.setUint8(off,x&255);v.setUint8(off+1,(x>>8)&255);v.setUint8(off+2,(x>>16)&255);}off+=stride;}
 return new Blob([bytes],{type:'audio/wav'});
}
