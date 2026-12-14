import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preparePianoTransfer,validRollDuration,rollInterval} from '../src/piano-daw.ts';
import type {PianoNote} from '../src/piano-model.ts';
import {projectTempoMap} from '../src/transport-pro.ts';

const project={bpm:100,meter:'4/4',nodes:[{track:0}],notes:[{track:1}],clips:[{track:2}],keys:[{track:3}]};
const low:PianoNote={midi:21,at:.6,duration:6,velocity:.7,hand:'left'};
const high:PianoNote={midi:108,at:.6,duration:.3,velocity:.95,hand:'right'};
const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-9,a+' != '+b);

test('piano and DAW: preserve a held chord in a single attack, reserve Clip and automation tracks',()=>{
 const source=[low,high],snapshot=structuredClone({source,project});
 const plan=preparePianoTransfer(source,project);
 assert.equal(plan.track,4);
 assert.equal(plan.bars,4);
 assert.equal(plan.notes.length,2);
 assert.deepEqual(plan.notes.map(n=>[n.midi,n.velocity,n.bar,n.phase]),[[21,.7,0,.25],[108,.95,0,.25]]);
 close(plan.notes[0].length,2.5);
 close(plan.notes[1].length,.125);
 assert.deepEqual({source,project},snapshot);
});

test('7/8 tempo ramps map both endpoints separately; existing arrangement never shrinks',()=>{
 const p={...project,bars:32,meter:'7/8',tempoMap:[{beat:0,bpm:80,curve:'linear' as const},{beat:6,bpm:160},{beat:10,bpm:60}]};
 const tempo=projectTempoMap(p.tempoMap,p.bpm),plan=preparePianoTransfer([low],p);
 assert.equal(plan.bars,32);
 const n=plan.notes[0],at=n.bar+n.phase;
 close(tempo.secondsAtBeat(at*3.5),low.at);
 close(tempo.secondsAtBeat((at+n.length)*3.5),low.at+low.duration);
});

test('exact bar ends avoid spurious expansion, overflow and corrupt requests never mutate the project',()=>{
 const last={...low,at:0,duration:128*4*60/100};
 const snapshot=structuredClone(project);
 assert.equal(preparePianoTransfer([last],project).bars,128);
 assert.equal(preparePianoTransfer([{...low,at:0,duration:2.4}],project).bars,1);
 for(const patch of [{at:-1},{duration:0},{duration:NaN},{at:Infinity},{midi:21.5},{midi:109},{velocity:1.1},{duration:last.duration+.01}])
  assert.throws(()=>preparePianoTransfer([high,{...low,...patch}],project));
 assert.throws(()=>preparePianoTransfer([],project));
 assert.throws(()=>preparePianoTransfer(Array(640).fill(low),project),/超限/);
 assert.throws(()=>preparePianoTransfer([low],{...project,nodes:Array.from({length:10},(_,track)=>({track}))}),/空轨/);
 assert.deepEqual(project,snapshot);
});

test('old one-bar events remain valid; multi-bar spans require a bounded timeline note',()=>{
 assert.equal(validRollDuration({phase:.95,length:1},1,false),true);
 assert.equal(validRollDuration({phase:0,length:2},4,true),false);
 assert.equal(validRollDuration({bar:0,phase:0,length:2},4,false),false);
 assert.equal(validRollDuration({bar:0,phase:0,length:2},4,true),true);
 assert.equal(validRollDuration({bar:1,phase:.5,length:3},4,true),false);
 for(const length of [0,NaN,Infinity,-1])assert.equal(validRollDuration({bar:0,phase:0,length},4,true),false);
});

test('visible roll interval clips sustained notes at both edges without new attacks or handles',()=>{
 const n={bar:0,phase:.25,length:2.5};
 assert.deepEqual(rollInterval(n,0,1),{start:.25,end:1,attack:true,release:false});
 assert.deepEqual(rollInterval(n,1,1),{start:0,end:1,attack:false,release:false});
 assert.deepEqual(rollInterval(n,2,1),{start:0,end:.75,attack:false,release:true});
 assert.equal(rollInterval(n,3,1),null);
 assert.equal(rollInterval({bar:1,phase:0,length:1},0,1),null);
 assert.equal(rollInterval({bar:0,phase:0,length:1},1,1),null);
});
