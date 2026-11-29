import test from 'node:test';import assert from 'node:assert/strict';import {analyzeBeatMap,beatMapPosition} from '../src/vj/beat-map.ts';
test('offline periodic pulses recover tempo',async()=>{const sr=8000,a=new Float32Array(sr*12);for(let i=0;i<a.length;i+=sr/2)for(let j=0;j<80;j++)a[i+j]=.7;const m=await analyzeBeatMap(a,sr);assert.ok(Math.abs(m.bpm-120)<3);assert.ok(m.confidence>.65);assert.ok(Math.abs(beatMapPosition(m,2)-1)<.03);});
test('silence never claims a confident beat grid',async()=>{const m=await analyzeBeatMap(new Float32Array(8000),8000);assert.equal(m.confidence,0);});
