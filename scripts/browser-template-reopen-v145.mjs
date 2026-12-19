import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {useProductionFixture} from './qa-production-fixture.mjs';
import {softwareCompositor} from './qa-software-compositor.mjs';
const kind=process.env.HARP_TEST_BROWSER==='webkit'?'webkit':'chromium';
const browser=kind==='chromium'?await chromium.launch(softwareCompositor()):await webkit.launch({headless:true,executablePath:process.env.WEBKIT_PATH});
try{
 for(const width of [1440,390]){
  const ctx=await browser.newContext({viewport:{width,height:width===390?844:900}});
  const url=new URL('?studio=rhythm&smoke=1',process.env.AIRHARP_BASE_URL??'http://127.0.0.1:4173/').href;
  await useProductionFixture(ctx,url);
  const p=await ctx.newPage();await p.goto(url,{waitUntil:'domcontentloaded'});
  const el=key=>p.locator('[data-rw="'+key+'"]'),state=()=>p.evaluate(()=>window.__airHarpTest.rhythmState());
  await el('apply-template').click();
  const before=await state();
  const name='本机回归 '+width;
  await el('template-name').fill(name);await el('save-template').click();
  assert.match(await el('template-note').textContent(),/已保存/);
  const id=await el('template').inputValue();assert.match(id,/^custom:/);
  assert.deepEqual(await state(),before,'saving a template must not mutate the project');
  const stored=await p.evaluate(()=>JSON.parse(localStorage.getItem('alan-airharp-rhythm-templates-v1')));
  assert.ok(stored[0].rows.some(x=>x.length>0));assert.ok(stored[0].velocities.flat().every(x=>Number.isFinite(x)));
  await p.reload({waitUntil:'domcontentloaded'});await el('template').selectOption(id);
  assert.equal(await el('template-name').inputValue(),name);
  const reopened=await state();
  await el('audition-template').click();
  await p.waitForFunction(()=>document.querySelector('[data-rw=audition-template]')?.getAttribute('aria-pressed')==='true');
  assert.deepEqual(await state(),reopened,'audition must not mutate the project');
  await el('audition-template').click();await el('apply-template').click();
  assert.match(await el('template-note').textContent(),/已添加/);
  const applied=await state();
  assert.ok(applied.nodes.length>reopened.nodes.length,'template inserted actual playable hits');
  assert.deepEqual(applied.nodes.slice(0,reopened.nodes.length),reopened.nodes,'existing events were not rewritten');
  assert.deepEqual({...applied,nodes:reopened.nodes},reopened,'project tempo and other tracks were preserved');
  await ctx.close();
 }
 console.log(kind+': custom editable template saved, reopened, auditioned, and applied at 1440px and 390px');
}finally{await browser.close();}
