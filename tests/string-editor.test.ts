import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { HarpModel } from '../src/harp/geometry.ts';
import { StringEditor } from '../src/harp/string-editor.ts';
const initial=()=>{const m=new HarpModel();m.defaultStrings(48,[0,2,4,5,7,9,11]);return m;};
test('twenty-four independent strings are supported with editable pitches and volumes',()=>{
  const m=initial(),editor=new StringEditor(m);
  for(let i=0;i<16;i++)assert.ok(m.add({x:.16,y:.12+i*.045},{x:.84,y:.12+i*.045},72+i,100));
  assert.equal(m.strings.length,24);
  assert.equal(m.add({x:.16,y:.2},{x:.84,y:.2},60),null);
  const first=m.strings[0],second=m.strings[1];
  editor.perform(()=>editor.set(first.id,{midi:67,volume:.25,sustain:2,color:.83}));
  assert.equal(first.midi,67);assert.equal(first.volume,.25);assert.equal(first.sustain,2);
  assert.notEqual(first.midi,second.midi);assert.notEqual(first.volume,second.volume);
});
test('move an endpoint, lock against motion, undo and redo geometry',()=>{
  const m=initial(),editor=new StringEditor(m),id=m.strings[0].id;
  const old={...m.strings[0].a};
  editor.begin();assert.ok(editor.move(id,{x:.08,y:.02},'a'));editor.end();
  assert.notDeepEqual(m.strings[0].a,old);
  assert.ok(editor.undo());assert.deepEqual(m.strings[0].a,old);
  assert.ok(editor.redo());assert.notDeepEqual(m.strings[0].a,old);
  editor.perform(()=>editor.set(id,{locked:true}));
  const current={...m.strings[0].b};
  assert.equal(editor.move(id,{x:.2,y:.2}),false);
  assert.deepEqual(m.strings[0].b,current);
});
test('undo reversible deletion, duplication and clear',()=>{
  const m=initial(),editor=new StringEditor(m),id=m.strings[0].id;
  editor.perform(()=>editor.duplicate(id));
  assert.equal(m.strings.length,9);
  editor.perform(()=>m.remove(id));assert.equal(m.strings.length,8);
  assert.ok(editor.undo());assert.equal(m.strings.length,9);
  editor.perform(()=>{m.strings.length=0;});assert.equal(m.strings.length,0);
  assert.ok(editor.undo());assert.equal(m.strings.length,9);
});
