import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readPianoMidi,writePianoMidi,type PianoNote} from '../src/piano-model.ts';

const decode=(track:number[])=>readPianoMidi(new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,0,0,0,track.length,...track]).buffer);
const roundtrip=(notes:PianoNote[])=>readPianoMidi(writePianoMidi(notes).buffer as ArrayBuffer);

test('touch and gesture unisons with independent note-offs retain their actual duration and hand',()=>{
 const notes:PianoNote[]=[
  {midi:64,hand:'left',at:0,duration:2,velocity:.4},
  {midi:64,hand:'right',at:.125,duration:.625,velocity:.55},
  {midi:64,hand:'left',at:.25,duration:.5,velocity:.6},
  {midi:64,hand:'left',at:.25,duration:.25,velocity:.7},
  {midi:64,hand:'left',at:.5,duration:.25,velocity:.7},
  {midi:45,hand:'right',at:.75,duration:.25,velocity:.8},
 ];
 const reread=roundtrip(notes);
 assert.equal(notes.length,reread.length);
 for(let i=0;i<notes.length;i++){
  const {velocity,...props}=notes[i],{velocity:v,...actual}=reread[i];
  assert.deepEqual(actual,props);
  assert.ok(Math.abs(v-velocity)<=1/127);
 }
});
test('untagged MIDI still infers hand from pitch, with running status, changing tempo and drums ignored',()=>{
 const notes=decode([0,0x90,45,70,0,60,90,0,0x99,55,99,0x83,0x60,0xff,0x51,3,15,66,64,0,0x89,55,0,0x83,0x60,0x80,45,0,0,60,0,0,255,47,0]);
 assert.deepEqual(notes.map(n=>[n.midi,n.hand,n.at,n.duration]),[[45,'left',0,1.5],[60,'right',0,1.5]]);
});
test('MIDI controller sustains only the selected channel and release pairs survive a pedal flush',()=>{
 const notes=decode([0,0x90,64,64,0,0x91,64,120,0,0xb0,64,127,0x83,0x60,0x90,64,0,0,0x91,64,0,0x83,0x60,0xb0,64,0,0,255,47,0]);
 assert.deepEqual(notes.map(n=>[Math.round(n.velocity*127),n.duration]).sort((a,b)=>a[0]-b[0]),[[64,1],[120,.5]]);
});
test('out-of-range MIDI delta times fail without creating a corrupt file',()=>{
 assert.throws(()=>writePianoMidi([{midi:60,hand:'left',at:400000,duration:2,velocity:1}]),/MIDI/);
});
