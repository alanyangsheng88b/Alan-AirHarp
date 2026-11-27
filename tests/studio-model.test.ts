import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaults} from '../src/sound-design-model.ts';
import {StudioHistory,cutoffFromPosition,cutoffPosition,estimatePitch} from '../src/studio-model.ts';
test('logarithmic cutoff roundtrip and bounds',()=>{for(const x of [0,20,50,80,100])assert.ok(Math.abs(cutoffPosition(cutoffFromPosition(x))-x)<1e-8);assert.equal(cutoffFromPosition(-5),20);assert.equal(cutoffFromPosition(105),18000);});
test('history preserves patch and volume, redo invalidates after edit',()=>{const h=new StudioHistory(),a={patch:{...defaults},volume:68,preset:''},b={patch:{...defaults,cutoff:5000},volume:50,preset:'Bell'};h.push(a);a.patch.cutoff=200;assert.equal(h.undo(b)?.patch.cutoff,800);assert.equal(h.redo(a)?.volume,50);h.undo(b);h.push(b);assert.equal(h.canRedo,false);});

test('pitch estimation uses actual samples and rejects silence',()=>{const sr=48000,x=Float32Array.from({length:1024},(_,i)=>.25*Math.sin(2*Math.PI*440*i/sr));assert.ok(Math.abs((estimatePitch(x,sr)??0)-440)<3);assert.equal(estimatePitch(new Float32Array(1024),sr),null);});
