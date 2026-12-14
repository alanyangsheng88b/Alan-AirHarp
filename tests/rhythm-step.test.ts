import {test} from 'node:test';
import assert from 'node:assert/strict';
import {columns,pattern,StepEditor,type Stroke} from '../src/rhythm-step-model.ts';
import {nightSignal} from '../src/rhythm-workstation-model.ts';
import type {RhythmProject} from '../src/rhythm-lab.ts';

const start:Stroke={voice:'kick',first:1,last:1,bar:0,enable:true};
const create=(project:RhythmProject)=>{
 let checkpoint=0,id=2000;
 const editor=new StepEditor();
 return {edit:(stroke:Partial<Stroke>={})=>editor.edit(project,{...start,...stroke},()=>checkpoint++,
  (phase,track,midi)=>({phase,track,midi,id:id++,color:'#987aff',length:1/24,velocity:.55,muted:false})),
  history:()=>checkpoint};
};

test('simple cells use true eighth notes in regular and asymmetric meters',()=>{
 assert.deepEqual(['4/4','3/4','6/8','5/4','7/8','12/8'].map(columns),[8,6,6,10,7,12]);
 const p=nightSignal(),grid=pattern(p,0);
 assert.deepEqual(grid.kick.map(n=>n.on),[true,false,false,false,true,false,false,false]);
 assert.deepEqual(grid.snare.map(n=>n.on),[false,false,true,false,false,false,true,false]);
 assert.deepEqual(grid.hat.map(n=>n.on),[false,true,false,true,false,true,false,true]);
});

test('one stroke makes one checkpoint; reverse erase is lossless, repeated paint is a no-op',()=>{
 const p=nightSignal(),before=structuredClone(p),editor=create(p);
 assert.equal(editor.edit({last:3}).count,3);assert.equal(editor.history(),1);
 assert.deepEqual(p.nodes.slice(-3).map(n=>[n.track,n.sound,n.bar,n.phase,n.midi]),[1,2,3].map(k=>[0,'kick',0,k/8,36]));
 assert.equal(editor.edit({last:3}).count,0);assert.equal(editor.history(),1);
 assert.equal(editor.edit({first:3,last:1,enable:false}).count,3);
 assert.equal(editor.history(),2);assert.deepEqual(p,before);
});

test('toggle existing or linked hits without deleting or resetting performance data',()=>{
 const p=nightSignal(),hit=p.nodes[0],editor=create(p);
 hit.gain=.65;hit.micro=8;hit.probability=.5;hit.ratchet=3;p.notes[0].link=hit.id;
 const before=structuredClone(p);
 assert.equal(editor.edit({first:0,last:0,enable:false}).count,1);
 assert.equal(hit.muted,true);assert.deepEqual(p.notes,before.notes);
 assert.equal(editor.edit({first:0,last:0}).count,1);assert.deepEqual(p,before);
 assert.equal(editor.edit().count,1);
 p.notes[0].link=p.nodes.at(-1)!.id;
 assert.equal(editor.edit({enable:false}).count,1);assert.equal(p.nodes.at(-1)!.muted,true);
});

test('one bar never overwrites looping, polymetric, off-grid or layered notes',()=>{
 const p=nightSignal(),editor=create(p);
 p.nodes=p.nodes.slice(0,1);delete p.nodes[0].bar;
 p.mix![0].steps=8;
 const before=structuredClone(p);
 assert.equal(pattern(p,1).kick[4].locked,true);
 assert.equal(editor.edit({bar:1,first:4,last:4,enable:false}).count,0);
 assert.deepEqual(p,before);
 p.nodes=[{...p.nodes[0],bar:1,phase:.126}];
 assert.equal(editor.edit({bar:1}).count,1);assert.equal(p.nodes[0].phase,.126);
 p.nodes.push({...p.nodes.at(-1)!,id:1000});
 assert.equal(editor.edit({bar:1,enable:false}).count,0);
});

test('crossing project limits or invalid coordinates is atomic and leaves undo intact',()=>{
 const p=nightSignal(),editor=create(p);
 p.nodes=Array.from({length:639},(_,i)=>({...p.nodes[0],id:i+500,bar:3}));
 const before=structuredClone(p);
 for(const stroke of [{bar:8},{first:-1},{last:8},{last:2}])assert.equal(editor.edit(stroke).count,0);
 assert.equal(editor.history(),0);assert.deepEqual(p,before);
});
