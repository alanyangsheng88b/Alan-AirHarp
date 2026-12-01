import {test} from 'node:test';import assert from 'node:assert/strict';import {modularDefaults,sanitizeModular,envelopeLevel} from '../src/modular-model.ts';
test('modulation routes and ranges sanitize without duplicates',()=>{const p=sanitizeModular({enabled:true,routes:['pitch','amp','pitch','bad'],cutoff:99999})!;assert.deepEqual(p.routes,['pitch','amp']);assert.equal(p.cutoff,16000);assert.equal(p.enabled,true);});
test('ADSR level matches attack and decay',()=>{const p={...modularDefaults,attack:1,decay:1,sustain:.5};assert.equal(envelopeLevel(p,.5),.5);assert.equal(envelopeLevel(p,1.5),.75);assert.equal(envelopeLevel(p,3),.5);});

import {sanitizeGraphLayout} from '../src/sound-design-model.ts';
test('graph layout persists valid ports and clamps bounds',()=>{const x=sanitizeGraphLayout([[{port:'input',x:80,y:900},{port:'input',x:1,y:1},{port:'not-a-port',x:1,y:1}]]);assert.deepEqual(x[0],[{port:'input',x:80,y:290}]);assert.equal(x.length,10);});

test('additional oscillators and LFOs are bounded and persist with distinct routing',()=>{
 const p=sanitizeModular({enabled:true,oscillators:[{wave:'square',octave:7,detune:-500,level:.4}],lfos:[{rate:999,pitch:20,filter:900,amp:.4,routes:['pitch','amp','pitch','bad']}]})!;
 assert.deepEqual(p.oscillators,[{wave:'square',octave:2,detune:-100,level:.4}]);assert.deepEqual(p.lfos,[{rate:20,pitch:20,filter:900,amp:.4,routes:['pitch','amp']}]);assert.deepEqual(sanitizeModular(JSON.parse(JSON.stringify(p))),p);
});

test('gate, keyboard CV and rack layout survive project roundtrip',()=>{const p=sanitizeModular({enabled:true,gateConnected:false,pitchConnected:false,rackPositions:{osc0:{x:900,y:-2},bad:{x:12,y:12}}})!;assert.equal(p.gateConnected,false);assert.equal(p.pitchConnected,false);assert.deepEqual(p.rackPositions,{osc0:{x:600,y:4}});assert.deepEqual(sanitizeModular(JSON.parse(JSON.stringify(p))),p);});

import {sanitizeGraphWorkspace} from '../src/sound-design-model.ts';
test('DSP view and groups are bounded, valid and non-overlapping',()=>{const x=sanitizeGraphWorkspace([{view:{x:20,y:30,w:400},groups:[{id:1,ports:['input','output','bad']},{id:2,ports:['input','output']}]}]);assert.equal(x[0].view.w,400);assert.deepEqual(x[0].groups,[{id:1,ports:['input','output']}]);assert.deepEqual(sanitizeGraphWorkspace(x),x);});
