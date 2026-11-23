import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { snapToScale, midiName, chordNotes, arpIndex } from '../src/harp/music.ts';
test('snap pitch to selected scale without changing string geometry',()=>{
  assert.equal(snapToScale(61,60,[0,2,4,5,7,9,11]),60);
  assert.equal(snapToScale(63,60,[0,2,4,5,7,9,11]),62);
  assert.equal(midiName(60),'C4');
});
test('major, minor and sevenths form correct polyphonic chords',()=>{
  assert.deepEqual(chordNotes(60,'major'),[60,64,67]);
  assert.deepEqual(chordNotes(60,'minor'),[60,63,67]);
  assert.deepEqual(chordNotes(60,'dom7'),[60,64,67,70]);
});
test('arpeggio direction and repeat index',()=>{
  assert.deepEqual(Array.from({length:4},(_,i)=>arpIndex(i,3,'up')),[0,1,2,0]);
  assert.deepEqual(Array.from({length:4},(_,i)=>arpIndex(i,3,'down')),[2,1,0,2]);
  assert.deepEqual(Array.from({length:6},(_,i)=>arpIndex(i,3,'updown')),[0,1,2,1,0,1]);
  assert.equal(arpIndex(1,3,'random',()=>.75),2);
});
