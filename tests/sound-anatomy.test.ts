import {test} from 'node:test';
import assert from 'node:assert/strict';
import {beatMs,kickSample,midiHz,hardcoreLayers,anatomyPresets,defaultAnatomyKick,sanitizeAnatomyKick,fillAnatomyKick,anatomyEnvelope} from '../src/sound-anatomy-model.ts';
test('180 BPM and reference kick tail tuning',()=>{
 assert.ok(Math.abs(beatMs(180)-333.333333)<.001);
 assert.ok(Math.abs(midiHz(29)-43.6535)<.001);
 assert.ok(Math.abs(midiHz(27)-38.8909)<.001);
 assert.equal(hardcoreLayers[0].midi-60+36,29);
});
test('kick waveform is finite, bounded and gated',()=>{
 for(const drive of [1,3,8])for(let n=0;n<3000;n++){
  const v=kickSample(n/10000,43.6535,.3,drive);
  assert.ok(Number.isFinite(v)&&Math.abs(v)<=1);
 }
 assert.equal(kickSample(-.001,43.65,.3,3),0);
 assert.equal(kickSample(.3,43.65,.3,3),0);
});
test('hardcore layers have legal distinct sixteenth steps',()=>{
 assert.equal(hardcoreLayers.length,4);
 for(const layer of hardcoreLayers){
  assert.equal(new Set(layer.steps).size,layer.steps.length);
  assert.ok(layer.steps.every(n=>Number.isInteger(n)&&n>=0&&n<16));
 }
});

test('all seven anatomy presets have valid tempo and 16-step layers',()=>{assert.equal(anatomyPresets.length,7);for(const p of anatomyPresets){assert.ok(p.bpm>=30&&p.bpm<=240);assert.ok(p.layers.length<=10);for(const l of p.layers){assert.equal(new Set(l.steps).size,l.steps.length);assert.ok(l.steps.every(s=>Number.isInteger(s)&&s>=0&&s<16));}}});

test('anatomy kick is deterministic, bounded, finite and fades at the end',()=>{const p=sanitizeAnatomyKick({...defaultAnatomyKick,drive:Infinity,cutoff:-1});assert.equal(p.cutoff,80);assert.equal(p.drive,defaultAnatomyKick.drive);const a=new Float32Array(14400),b=new Float32Array(14400);fillAnatomyKick(a,48000,p);fillAnatomyKick(b,48000,p);assert.deepEqual(a,b);assert.ok(a.some(v=>Math.abs(v)>.01));assert.ok(a.every(v=>Number.isFinite(v)&&Math.abs(v)<=.45));assert.equal(a[a.length-1],0);assert.equal(anatomyEnvelope(p.duration,p),0);});
