import {test} from 'node:test';import assert from 'node:assert/strict';import {wavPCM} from '../src/wav-pcm.ts';
test('WAV 16/24 bit stereo interleaving, clipping and sample rate',async()=>{
 const samples=[Float32Array.of(-1,1,NaN),Float32Array.of(.5,-.5,0)],b={numberOfChannels:2,length:3,sampleRate:48000,getChannelData:(c:number)=>samples[c]};
 for(const depth of [16,24] as const){const data=Buffer.from(await wavPCM(b,depth).arrayBuffer()),step=depth/8;assert.equal(data.toString('ascii',0,4),'RIFF');assert.equal(data.readUInt32LE(4),data.length-8);assert.equal(data.readUInt32LE(24),48000);assert.equal(data.readUInt32LE(28),48000*2*step);assert.equal(data.readUInt16LE(34),depth);assert.equal(data.readUInt32LE(40),6*step);const read=(i:number)=>data.readIntLE(44+i*step,step);assert.deepEqual([0,1,2,3,4,5].map(read),[-(2**(depth-1)),2**(depth-2),2**(depth-1)-1,-(2**(depth-2)),0,0]);}
});
