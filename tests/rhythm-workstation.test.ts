import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deskPoint,laneOverview,nightSignal,tapTempo} from '../src/rhythm-workstation-model.ts';
import {validateClips,validateKeys} from '../src/daw-model.ts';

test('optional eight-bar arrangement is an independent editable project, not a drawing',()=>{
 const p=nightSignal();
 assert.equal(p.bars,8);
 assert.equal(validateClips(p.clips,8).length,4);
 assert.equal(validateKeys(p.keys,8).length,8);
 const notes=[...p.nodes,...p.notes];
 assert.equal(new Set(notes.map(n=>n.id)).size,notes.length);
 assert.ok(notes.every(n=>n.midi>=21&&n.midi<=108&&n.phase>=0&&n.phase+n.length<=1));
 assert.deepEqual(laneOverview(p).map(row=>row.length>0),[true,true,true,true,true,true,false,false,false,false]);
 p.notes.length=0;
 assert.ok(nightSignal().notes.length);
});

test('overview respects groove, independent cycles, explicit notes, clipped offsets and mute',()=>{
 const p=nightSignal();p.bars=2;p.nodes=[{...p.nodes[0],phase:1/8,bar:undefined}];p.mix![0].steps=8;
 p.notes=[{...p.notes[0],muted:true,bar:1}];p.clips=[{...p.clips![0],offset:.5,duration:.5}];
 const lanes=laneOverview(p);
 assert.equal(lanes[0].length,4);
 assert.equal(lanes[0][0].at,(1+p.swing)/16);
 assert.equal(lanes[3].length,1);assert.equal(lanes[3][0].velocity,0);
 assert.equal(lanes[2].length,2);assert.equal(lanes[2][0].at,0);
});

test('ruler and track rows use snapped bar time without advancing beyond project end',()=>{
 assert.deepEqual(deskPoint(.499,0,272,8,16,0,true),{at:4,track:null});
 assert.deepEqual(deskPoint(1,271/272,272,8,16,4,true),{at:7.9375,track:9});
 assert.deepEqual(deskPoint(.2,33/272,272,8,16,0,false),{at:1.6,track:0});
});

test('tap tempo averages recent intervals and resets after inactivity',()=>{
 let state=tapTempo([],0);
 for(const t of [490,1010,1500])state=tapTempo(state.taps,t);
 assert.equal(state.bpm,120);
 assert.equal(tapTempo(state.taps,4300).bpm,null);
 assert.equal(tapTempo([200],300).bpm,240);
});
