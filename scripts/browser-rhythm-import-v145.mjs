// Real production URL: no smoke hook. Use the visible file buttons and the
// browser's download and file chooser APIs; never mutate app internals.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';
import {useProductionFixture} from './qa-production-fixture.mjs';

const url=new URL(process.env.AIRHARP_BASE_URL??'http://127.0.0.1:4173/');
url.searchParams.set('studio','rhythm');
url.searchParams.delete('smoke');
const browser=await chromium.launch(softwareCompositor());
try{
 const ctx=await browser.newContext({viewport:{width:1440,height:960},acceptDownloads:true});
 await useProductionFixture(ctx,url);
 const page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const hit=s=>page.locator(s).click();
 const save=async()=>{
  const [download]=await Promise.all([page.waitForEvent('download'),hit('[data-rw="save"]')]);
  assert.equal(download.suggestedFilename(),'alan-rhythm.json');
  return JSON.parse(await readFile(await download.path(),'utf8'));
 };
 const openFile=async data=>{
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),hit('[data-rw="load"]')]);
  await picker.setFiles({name:'rhythm-legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
 };
 const bpm=n=>page.waitForFunction(value=>document.querySelector('[data-rw="bpm"]').value===String(value),n);
 const same=async(expected,label)=>{
  const actual=await save();
  assert.equal(actual.bpm,expected.bpm,label+' tempo');
  assert.deepEqual(actual,expected,label+' project');
 };
 await page.goto(url.href,{waitUntil:'domcontentloaded'});
 await page.locator('[data-rw="save"]').waitFor();
 const initial=await save();
 await hit('[data-rw="demo"]');
 await bpm(112);
 const demo=await save();
 assert.equal(demo.bars,8);assert.equal(demo.clips.length,4);assert.equal(demo.keys.length,8);
 const edited=structuredClone(demo);
 edited.bpm=137;
 edited.cues[0].label='细节保留';
 edited.busLevels=[.61,.46];
 Object.assign(edited.mix[0],{pan:-.22,bus:1,delaySend:.1,reverbSend:.06});
 edited.mix[8].steps=12;
 Object.assign(edited.nodes[0],{micro:11,probability:.8,ratchet:2,velocity:.45,gain:.79});
 const file=structuredClone(edited);
 delete file.soundDesign; // Original rhythm-only schema; leave the shared DSP project alone.
 await openFile(file);
 await bpm(137);
 await same(edited,'import');
 await hit('#rl-undo');
 await same(demo,'undo file import must return to the immediately previous arrangement');
 console.log('PASS: native file picker, 137 BPM import, undo to exact 112 BPM example');
 // Reading a bad rhythm file must neither occupy an undo slot nor discard redo.
 await openFile({...file,bpm:241});
 await page.waitForFunction(()=>document.querySelector('#rl-status').textContent.includes('无效音乐工程'));
 await same(demo,'invalid file must not mutate');
 await hit('#rl-redo');await same(edited,'redo survives invalid file');
 await hit('#rl-undo');await same(demo,'undo imported rhythm');
 await hit('#rl-undo');await same(initial,'invalid import must not add a history checkpoint');
 await hit('#rl-redo');await same(demo,'redo 8-bar demo');
 await hit('#rl-redo');await same(edited,'redo custom rhythm');
 console.log('PASS: malformed project rejected without mutation, extra checkpoint or loss of redo');
 const step=page.locator('[data-rw-step="kick:0"]');
 await step.waitFor();
 await step.press('Space');
 const muted=structuredClone(edited);muted.nodes[0].muted=true;
 await same(muted,'one advanced kick toggled, all other fields retained');
 await hit('[data-rw="beatUndo"]');await same(edited,'local undo');
 await hit('#rl-redo');await same(muted,'shared redo');
 await step.press('Enter');await same(edited,'reenable original hit preserving custom properties');
 assert.deepEqual(errors,[]);
 console.log('PASS: Space / local undo / global redo / Enter preserve all notes, automation, clip and groove settings.');
}finally{await browser.close();}
