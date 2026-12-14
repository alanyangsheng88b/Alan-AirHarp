import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pianoTyping,pianoVelocity,releasePianoTime,practiceWaitPosition} from '../src/piano-input.ts';

test('physical keyboard uses visible keys and a stable Middle C on the full range',()=>{
 for(const [low,high,start,count] of [[21,108,60,17],[48,83,60,17],[60,71,60,12],[48,59,48,12],[72,83,72,12],[61,65,61,5]]){
  const keys=pianoTyping(low,high);
  assert.equal(keys.length,count);
  assert.deepEqual(keys[0],{code:'KeyA',label:'A',midi:start});
  assert.equal(keys[1].label,'W');
  assert.equal(keys[1].midi,start+1);
  assert.equal(keys.every(n=>n.midi>=low&&n.midi<=high),true);
 }
});
test('a quick tap releases after its attack; cancel stays immediate',()=>{
 assert.equal(releasePianoTime(1,1.004),1.029);
 assert.equal(releasePianoTime(1,1.004,false),1);
 assert.equal(releasePianoTime(1.15,1.004),1.15);
});
test('real pen pressure is used; a browser touch placeholder is not measured force',()=>{
 assert.equal(pianoVelocity('pen',.37),.37);
 assert.equal(pianoVelocity('pen',.01),.06);
 assert.equal(pianoVelocity('touch',.5),.75);
 assert.equal(pianoVelocity('mouse',.5),.75);
});

test('wait-note timing pins judging to the displayed unmatched chord even after a long frame',()=>{
 const score=[{at:1},{at:1},{at:2}];
 assert.equal(practiceWaitPosition(score,new Set(),.8),.8);
 assert.equal(practiceWaitPosition(score,new Set(),5),1);
 assert.equal(practiceWaitPosition(score,new Set([0]),5),1);
 assert.equal(practiceWaitPosition(score,new Set([0,1]),5),2);
 assert.equal(practiceWaitPosition(score,new Set([0,1,2]),5),5);
});
