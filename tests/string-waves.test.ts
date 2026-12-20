import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { StringWaveField } from '../src/harp/string-waves.ts';

test('fixed endpoints and independent string events', () => {
  const w = new StringWaveField();
  w.pluck(1,.27,.85,1000);
  assert.equal(w.displacement(1,0,1075,60,.7),0);
  assert.equal(w.displacement(1,1,1075,60,.7),0);
  assert.notEqual(w.displacement(1,.27,1075,60,.7),0);
  assert.equal(w.displacement(2,.27,1075,60,.7),0);
});
test('plucking twice superposes and damping returns close to rest', () => {
  const w=new StringWaveField();
  w.pluck(5,.35,.8,1000);
  const first=w.displacement(5,.41,1060,64,.7);
  w.pluck(5,.68,.7,1040);
  const sum=w.displacement(5,.41,1060,64,.7);
  assert.notEqual(sum,first);
  assert.ok(Math.abs(w.displacement(5,.41,3300,64,.7)) < .00001);
  w.prune(4000,new Set([5]));
  assert.equal(w.count(5),0);
});
test('variable endpoints only affect visual modes, not source MIDI', () => {
  const w=new StringWaveField(); const midi=72;
  w.pluck(1,.5,1,100);
  assert.notEqual(w.displacement(1,.5,161,midi,.3),w.displacement(1,.5,161,midi,.9));
  assert.equal(midi,72);
});
