import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaults,sanitize,delaySeconds,envelopeAt,echoGain,pulseCoefficients} from '../src/sound-design-model.ts';
test('safe imported parameters and feedback',()=>{const p=sanitize({feedback:3,attack:0,cutoff:Infinity,wave:'invalid',enabled:true});assert.equal(p.feedback,.78);assert.equal(p.attack,.002);assert.equal(p.cutoff,800);assert.equal(p.wave,'sawtooth');assert.equal(p.enabled,true);});
test('dotted eighth 120 bpm and triplet',()=>{assert.equal(delaySeconds({...defaults,sync:'8d'}),.375);assert.equal(delaySeconds({...defaults,sync:'8t'}),1/6);});
test('ADSR reaches peak, sustains and releases',()=>{const p={...defaults,attack:.1,decay:.2,sustain:.4,release:.5};assert.equal(envelopeAt(p,.1,1),1);assert.ok(Math.abs(envelopeAt(p,.5,1)-.4)<1e-8);assert.ok(Math.abs(envelopeAt(p,1.25,1)-.2)<1e-8);assert.equal(envelopeAt(p,1.5,1),0);});
test('echo attenuates and pulse is finite',()=>{assert.equal(echoGain(defaults,0),1);assert.ok(echoGain(defaults,4)<echoGain(defaults,1));const c=pulseCoefficients(.5);assert.equal(c.real.length,65);assert.ok(c.imag.every(Number.isFinite));});
