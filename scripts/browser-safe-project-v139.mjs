// AIRHARP_BASE_URL=http://127.0.0.1:4173 CHROMIUM_PATH=... node scripts/browser-safe-project-v139.mjs
// Project file integration using the existing smoke API, not a camera or audio test.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';

const address=new URL(process.env.AIRHARP_BASE_URL??'http://127.0.0.1:4173/');
address.searchParams.set('studio','gesture');
address.searchParams.set('tool','draw');
address.searchParams.set('smoke','1');
const browser=await chromium.launch(softwareCompositor());
try{
 const page=await browser.newPage({viewport:{width:1100,height:800}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(address.href,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>!!window.__airHarpTest?.fullProject);
 const command=selector=>page.locator(selector).evaluate(button=>button.click());
 const snapshot=()=>page.evaluate(()=>window.__airHarpTest.fullProject());
 const importer=page.locator('[data-project-load]');
 const load=async(raw,ok=false)=>{
  await page.locator('.sd-lab [data-status]').evaluate(el=>{el.textContent='';});
  await importer.setInputFiles({name:'song.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(raw))});
  await page.waitForFunction(()=>document.querySelector('.sd-lab [data-status]').textContent.includes('工程'));
  const status=await page.locator('.sd-lab [data-status]').textContent();
  assert.match(status,ok?/已恢复/:/工程读取失败/);
 };
 await page.locator('[data-dm-live]').evaluate(e=>{e.value='scan';e.dispatchEvent(new Event('change',{bubbles:true}));});
 await command('#reset-strings');
 await command('#rl-addnote');
 const pending=page.waitForEvent('download');
 await command('[data-project-save]');
 const saved=JSON.parse(await readFile(await (await pending).path(),'utf8'));
 assert.equal(saved.version,16);
 assert.equal(saved.external.strings.length,8);
 assert.equal(saved.external.drawing.live,false);
 const project=structuredClone(saved);
 project.external.strings=[];
 project.external.rhythm.bpm=133;
 project.volume=39;
 const curve={id:3,tone:2,points:[{x:.2,y:.25},{x:.7,y:.4}]};
 project.external.drawing.curves=[curve];
 const original=await snapshot();
 for(const broken of [
  {...project,fx:null},
  {...project,external:{...project.external,drawing:{curves:[curve,curve]}}},
  {...project,sound:{...project.sound,patch:{wave:{toString:null}}}},
 ]){
  await load(broken);
  const current=await snapshot();
  assert.equal(current.external.strings.length,8,'failed import replaced the harp');
  assert.equal(current.external.rhythm.bpm,original.external.rhythm.bpm,'failed import replaced the arrangement');
  assert.deepEqual(current.external,original.external);
  assert.deepEqual(current.sound,original.sound);
  assert.equal(current.volume,original.volume);
 }
 // An in-flight stroke must not leak into the newly loaded drawing on release.
 const canvas=page.locator('.dm-canvas');
 await canvas.scrollIntoViewIfNeeded();
 const box=await canvas.boundingBox();
 assert.ok(box?.width&&box.height);
 await canvas.evaluate(el=>el.addEventListener('pointerdown',e=>{el.dataset.testPointer=String(e.pointerId);},{once:true}));
 await page.mouse.move(box.x+box.width*.3,box.y+box.height*.45);
 await page.mouse.down();
 await page.mouse.move(box.x+box.width*.58,box.y+box.height*.5,{steps:2});
 const captured=()=>canvas.evaluate(el=>el.hasPointerCapture(Number(el.dataset.testPointer)));
 assert.equal(await captured(),true);
 await load(project,true);
 assert.equal(await captured(),false);
 await page.mouse.up();
 const imported=await snapshot();
 assert.equal(imported.external.rhythm.bpm,133);
 assert.equal(imported.external.strings.length,0);
 assert.deepEqual(imported.external.drawing.curves.map(c=>c.id),[3]);
 await command('[data-studio="undo"]');
 assert.equal((await snapshot()).external.strings.length,8);
 await load({...project,external:{...project.external,handPatches:{right:{wave:{toString:null}}}}});
 assert.equal((await snapshot()).external.strings.length,8);
 assert.equal(await page.locator('[data-studio="redo"]').isEnabled(),true,'failed import preserves redo');
 await command('[data-studio="redo"]');
 assert.equal((await snapshot()).external.strings.length,0);
 const legacy=structuredClone(saved);
 delete legacy.external.drawing;
 await load(legacy,true);
 const after=await snapshot();
 assert.equal(after.external.strings.length,8);
 assert.deepEqual(after.external.drawing,imported.external.drawing,'older files with no drawing must leave it intact');
 assert.equal(await importer.inputValue(),'','the same file can be selected again');
 assert.deepEqual(errors,[]);
 console.log('V16 file save, 4 rejected imports with no partial changes, pending stroke release, successful import, undo/redo and missing drawing compatibility passed.');
}finally{await browser.close();}
