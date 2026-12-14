// node --experimental-strip-types scripts/browser-piano-daw-v138.mjs
// This checks module wiring and actual MIDI/JSON files, not camera or audio latency.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';
import {readPianoMidi,writePianoMidi} from '../src/piano-model.ts';

const address=new URL(process.env.AIRHARP_BASE_URL??'http://127.0.0.1:4173/');
address.searchParams.set('studio','piano');
address.searchParams.set('smoke','1');
const browser=await chromium.launch(softwareCompositor());
try{
 const page=await browser.newPage({viewport:{width:1280,height:820}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(address.href,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__airHarpTest?.rhythmState);
 const project=()=>page.evaluate(()=>window.__airHarpTest.rhythmState());
 // Commands in a closed secondary drawer: trigger the application handlers directly.
 const command=selector=>page.locator(selector).evaluate(b=>b.click());
 const before=await project();
 const notes=[
  {at:.6,duration:6,midi:21,velocity:.7,hand:'left'},
  {at:.6,duration:.3,midi:108,velocity:.95,hand:'right'}
 ];
 await page.locator('[data-p="file"]').setInputFiles({name:'held.mid',mimeType:'audio/midi',buffer:Buffer.from(writePianoMidi(notes))});
 await page.waitForFunction(()=>document.querySelector('[data-p="status"]').textContent.includes('已导入 2'));
 await command('[data-p="daw"]');
 const after=await project();
 const imported=after.notes.slice(before.notes.length);
 assert.equal(imported.length,2);
 const barSeconds=4*60/before.bpm;
 assert.equal(after.sounds[imported[0].track],'piano');
 assert.equal(after.bars,4);
 assert.deepEqual(after.nodes,before.nodes);
 assert.deepEqual(after.notes.slice(0,before.notes.length),before.notes);
 for(const [i,n] of imported.entries()){
  assert.equal(n.midi,notes[i].midi);
  assert.ok(Math.abs((n.bar+n.phase)*barSeconds-notes[i].at)<.001);
  assert.ok(Math.abs(n.length*barSeconds-notes[i].duration)<.001,
    'MIDI '+n.midi+': '+n.length*barSeconds+'s in Piano Roll, expected '+notes[i].duration+'s');
 }
 await command('#rl-undo');
 assert.deepEqual(await project(),before);
 await command('#rl-redo');
 assert.deepEqual(await project(),after);
 const receive=async selector=>{
  const pending=page.waitForEvent('download');
  await command(selector);
  return readFile(await (await pending).path());
 };
 const saved=await receive('#rl-json');
 await command('#rl-undo');
 await page.locator('#rl-load').setInputFiles({name:'song.json',mimeType:'application/json',buffer:saved});
 await page.waitForFunction(()=>window.__airHarpTest.rhythmState().bars===4);
 assert.deepEqual((await project()).notes.slice(-2).map(n=>n.length),imported.map(n=>n.length));
 // The Clip layer and Piano Roll must share the same duration convention.
 await command('[data-clip-capture]');
 assert.equal((await project()).clips.at(-1).notes[0].length,imported[0].length);
 await command('[data-clip-unpack]');
 assert.deepEqual((await project()).notes.slice(-2).map(n=>n.length),imported.map(n=>n.length));
 await page.locator('[data-arrange-bars]').evaluate(e=>{e.value='2';e.dispatchEvent(new Event('change'));});
 assert.equal((await project()).bars,4,'do not shorten a project through a sustained note');
 const midi=await receive('#rl-midi');
 const exported=readPianoMidi(Uint8Array.from(midi).buffer);
 for(const n of notes){
  const held=exported.filter(e=>e.midi===n.midi);
  assert.equal(held.length,1,'no new attack across a bar line');
  assert.ok(Math.abs(held[0].duration-n.duration)<.002);
 }
 await page.locator('#rl-load').setInputFiles({name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(before))});
 await page.waitForFunction(count=>window.__airHarpTest.rhythmState().notes.length===count,before.notes.length);
 assert.deepEqual((await project()).notes.map(n=>[n.id,n.phase,n.length]),before.notes.map(n=>[n.id,n.phase,n.length]));
 assert.deepEqual(errors,[]);
 console.log('Piano → DAW: 6 s low A + simultaneous high C, undo/redo, Clip, project bounds, old/new JSON and MIDI reimport passed.');
}finally{await browser.close();}
