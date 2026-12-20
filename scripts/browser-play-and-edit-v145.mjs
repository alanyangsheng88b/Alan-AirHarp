import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';
import {useProductionFixture} from './qa-production-fixture.mjs';
import {softwareCompositor} from './qa-software-compositor.mjs';
const kind=process.env.HARP_TEST_BROWSER==='webkit'?'webkit':'chromium';
const browser=kind==='chromium'?await chromium.launch(softwareCompositor()):await webkit.launch({headless:true,executablePath:process.env.WEBKIT_PATH});
const out=process.env.AIRHARP_EVIDENCE??'/tmp/harp145-candidate-shots';await mkdir(out,{recursive:true});
try{
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:width===390?844:900}});
  const url='http://127.0.0.1:4173/?studio=rhythm&smoke=1';
  await useProductionFixture(context,url);
  const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url,{waitUntil:'domcontentloaded'});
  const tempo=p.locator('[data-rw=bpm]');
  await tempo.waitFor();
  assert.ok(await tempo.evaluate(e=>e.getBoundingClientRect().top<innerHeight));
  await tempo.fill('108');await tempo.press('Tab');
  assert.equal(await tempo.inputValue(),'108');
  const state=()=>p.evaluate(()=>window.__airHarpTest.rhythmState());
  const before=JSON.stringify(await state());
  await p.locator('[data-rw=audition-template]').click();
  await p.waitForFunction(()=>document.querySelector('[data-rw=audition-template]').getAttribute('aria-pressed')==='true');
  assert.equal(JSON.stringify(await state()),before);
  await p.locator('[data-rw=audition-template]').click();
  await p.locator('[data-rw=apply-template]').click();
  assert.notEqual(JSON.stringify(await state()),before);
  await p.locator('[data-rw=listen]').click();
  await p.waitForFunction(()=>document.querySelector('[data-rw=listen]').textContent.includes('暂停'));
  await p.screenshot({path:out+'/'+kind+'-'+width+'-rhythm.png'});
  await p.locator('[data-rw=performHarp]').click();
  const rhythm=p.locator('#harp-rhythm-quick');
  await p.locator('#harp-mix-panel').waitFor({state:'attached'});
  await p.waitForFunction(()=>document.querySelector('#harp-rhythm-quick').textContent?.includes('暂停'));
  // Real navigation changes route; retained backing still has the shared audio transport.
  assert.match(p.url(),/studio=gesture/);
  await rhythm.click();
  await p.waitForFunction(()=>document.querySelector('#harp-rhythm-quick').textContent?.includes('播放'));
  if(width===1440){
   await p.locator('#reset-strings').click();
   const stage=p.locator('#stage-wrap'),box=await stage.boundingBox();
   assert.ok(box?.width>0);
   await p.mouse.click(box.x+box.width*.50,box.y+box.height*.285,{button:'right'});
   await p.getByRole('menu',{name:'光弦快捷编辑'}).waitFor();
   await p.getByRole('menuitem',{name:'调整单弦粗细'}).click();
   assert.equal(await p.evaluate(()=>document.activeElement.id),'string-width-override');
   const field=p.locator('#string-width-override');
   await field.fill('3.3');await field.press('Tab');assert.equal(await field.inputValue(),'3.3');
   await p.locator('#harp-display-panel summary').click();
   await p.locator('#harp-width-preset').selectOption('xl');assert.equal(await p.locator('#harp-width').inputValue(),'330');
   await p.reload();assert.equal(await p.locator('#harp-width').inputValue(),'330');
   await p.screenshot({path:out+'/'+kind+'-'+width+'-harp.png'});
  }
  assert.deepEqual(errors,[]);
  await context.close();
 }
 console.log(kind+': PASS tempo, audition isolation, template change, actual shared transport across harp navigation, desktop context editor and saved width');
}finally{await browser.close();}
