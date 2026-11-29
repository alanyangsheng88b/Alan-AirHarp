import test from 'node:test';import assert from 'node:assert/strict';import {analyzeBeatMap,beatMapPosition,beatMapTempo} from '../src/vj/beat-map.ts';
test('offline periodic pulses recover tempo',async()=>{const sr=8000,a=new Float32Array(sr*12);for(let i=0;i<a.length;i+=sr/2)for(let j=0;j<80;j++)a[i+j]=.7;const m=await analyzeBeatMap(a,sr);assert.ok(Math.abs(m.bpm-120)<3);assert.ok(m.confidence>.65);assert.ok(Math.abs(beatMapPosition(m,2)-1)<.03);});
test('silence never claims a confident beat grid',async()=>{const m=await analyzeBeatMap(new Float32Array(8000),8000);assert.equal(m.confidence,0);});


function pulses(bpms:number[]){
 const sr=8000,a=new Float32Array(sr*8*bpms.length);
 for(let k=0;k<bpms.length;k++)for(let t=k*8;t<(k+1)*8-.02;t+=60/bpms[k]){
  const i=Math.round(t*sr);for(let j=0;j<80&&i+j<a.length;j++)a[i+j]=.7;
 }
 return a;
}
test('offline multiband beat estimates cover supported test tempi',async()=>{
 for(const bpm of [60,90,120,128,140,160,174]){
  const m=await analyzeBeatMap(pulses([bpm,bpm]),8000);
  assert.ok(Math.abs(m.bpm-bpm)<3,'tempo '+bpm+' got '+m.bpm);
  assert.ok(m.confidence>.65);
  assert.ok((m.beats?.length??0)>5);
  assert.ok(m.beats!.every((b,i,a)=>i===0||b>a[i-1]));
 }
});
test('local tempo changes retain continuous beat position',async()=>{
 const m=await analyzeBeatMap(pulses([120,150]),8000);
 assert.ok(Math.abs(beatMapTempo(m,3)-120)<3);
 assert.ok(Math.abs(beatMapTempo(m,12)-150)<3);
 assert.ok(beatMapPosition(m,8.01)>beatMapPosition(m,7.99));
 assert.ok(beatMapPosition(m,12)>beatMapPosition(m,8));
});

test('after the last grid beat extrapolate using local tempo, not a short onset interval',()=>{
 const map={bpm:120,confidence:.9,origin:0,duration:4,onsets:[0,.5,1,1.4],beats:[0,.5,1,1.4],tempoSegments:[{start:0,end:4,bpm:120,confidence:.9}]};
 assert.equal(beatMapPosition(map,1.4),.75);
 assert.ok(Math.abs(beatMapPosition(map,1.9)-1)<1e-9);
});
