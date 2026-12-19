import test from 'node:test';
import assert from 'node:assert/strict';
import { editPianoNotes } from '../src/piano-edit.ts';
import { readPianoMidi, writePianoMidi, type PianoNote } from '../src/piano-model.ts';

const note=(at:number,midi=60,hand:PianoNote['hand']='right'):PianoNote=>({midi,at,duration:.4,velocity:.75,hand});

test('edits are independent of the original take and scoped by hand and original interval',()=>{
 const take=[note(.18,60,'left'),note(.08),note(.18),note(.55,62),note(.59,63)];
 const original=structuredClone(take);
 const result=editPianoNotes(take,{from:.1,to:.55,hand:'right',semitones:2,gridMs:125});
 assert.deepEqual(result,[note(.08),note(.18,60,'left'),note(.225,62),note(.55,62),note(.59,63)]);
 result[0].duration=1;
 assert.deepEqual(take,original);
});
test('a partial quantize preserves dynamics and timing between the original and the grid',()=>{
 const take=[note(.184,48,'left'),note(.184,64),note(.244,67)];
 const result=editPianoNotes(take,{to:0,gridMs:125,strength:.5});
 assert.equal(result[0].at,(.184+.125)/2);
 assert.equal(result[0].at,result[1].at);
 assert.equal(result[2].at,(.244+.25)/2);
 for (let i=0;i<take.length;i++){
  assert.equal(result[i].velocity,take[i].velocity);
  assert.equal(result[i].duration,take[i].duration);
 }
 assert.deepEqual(editPianoNotes(take,{gridMs:50,strength:0}),take);
});
test('right boundary stays exclusive and no note moves into another region',()=>{
 const result=editPianoNotes([note(.49,60),note(.50,72)],{to:.5,gridMs:250,semitones:-1});
 assert.deepEqual(result,[note(.49,59),note(.50,72)]);
 assert.deepEqual(editPianoNotes([note(.09)],{to:.12,gridMs:250}),[note(0)]);
});
test('bad pitch and range edits reject the entire operation without dropping notes',()=>{
 const notes=[note(0), note(.5,108)];
 const original=structuredClone(notes);
 for(const bad of [{semitones:1},{semitones:1.3},{strength:1.1},{gridMs:-1},{from:2,to:2},{to:NaN},{from:2},{semitones:Infinity}]){
  assert.throws(()=>editPianoNotes(notes,bad));
 }
 assert.deepEqual(notes,original);
});
test('edited notes render as normal MIDI with quantized attacks, retained hand, and velocity',()=>{
 const notes=editPianoNotes([note(.01,59,'left'),note(.26,61,'right')],{semitones:1,gridMs:125});
 const decoded=readPianoMidi(writePianoMidi(notes).buffer as ArrayBuffer);
 assert.deepEqual(decoded.map(n=>[n.at,n.midi,n.hand]),[[0,60,'left'],[.25,62,'right']]);
 assert.ok(decoded.every(n=>Math.abs(n.velocity-.75)<=1/127));
});
