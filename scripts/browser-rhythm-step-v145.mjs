import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';
import {useProductionFixture} from './qa-production-fixture.mjs';
const url=new URL(process.env.AIRHARP_BASE_URL??'http://127.0.0.1:4173/');
url.searchParams.set('studio','rhythm');
url.searchParams.set('smoke','1');
const browser=await chromium.launch(softwareCompositor());
try{
 for(const [width,height] of [[1440,960],[390,844],[320,640],[844,390],[568,320]]){
  const mobile=width!==1440;
  const context=await browser.newContext({viewport:{width,height},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1});
  await useProductionFixture(context,url);
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  const state=()=>page.evaluate(()=>window.__airHarpTest.rhythmState());
  const el=s=>page.locator(s);
  const tap=async s=>mobile?el(s).tap():el(s).click();
  const kick='[data-rw-step="kick:0"]',listen='[data-rw=listen]',undo='[data-rw=beatUndo]';
  await el(kick).waitFor();const before=await state();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  assert.equal(overflow,0);
  if(process.env.RHYTHM_SCREEN)await page.screenshot({path:process.env.RHYTHM_SCREEN+width+'.png'});
  if(height<500){
   const timeline=await el('.rl-stage-canvas').boundingBox(),bar=await el('.rl-transport').boundingBox();
   assert.ok(timeline.y<=150&&bar.y-timeline.y>=(height===320?116:168));
   await tap('[data-rw=beatJump]');
   await page.waitForFunction(()=>{const r=document.querySelector('.rw-beats').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;});
  }
  await tap(kick);
  await page.waitForFunction(()=>document.querySelector('#start-button').textContent.includes('声音已启动'));
  const after=await state();assert.equal(after.nodes.length,before.nodes.length+1);
  assert.equal(after.nodes.at(-1).sound,'kick');assert.deepEqual(after.notes,before.notes);
  await tap(kick);assert.deepEqual(await state(),before);
  await tap(undo);assert.deepEqual(await state(),after);
  await tap(undo);assert.deepEqual(await state(),before);
  await tap('[data-rw-audition="snare"]');assert.deepEqual(await state(),before);
  await tap(listen);
  await page.waitForFunction(()=>document.querySelectorAll('[data-rw-step][data-playing]').length===3);
  await tap(listen);
  await page.waitForFunction(()=>!document.querySelector('[data-rw-step][data-playing]'));
  console.log(width,height,'toggle, audition, transport, undo PASS');
  if(!mobile){
   const start=await el(kick).boundingBox(),end=await el('[data-rw-step="kick:3"]').boundingBox();
   await page.mouse.move(start.x+start.width/2,start.y+start.height/2);await page.mouse.down();
   await page.mouse.move(end.x+end.width/2,end.y+end.height/2,{steps:6});await page.mouse.up();
   assert.equal((await state()).nodes.length,before.nodes.length+4);
   await tap(undo);assert.deepEqual(await state(),before);
   await tap('[data-rw=demo]');const demo=await state();assert.equal(demo.bpm,112);
   const load=async data=>el('#rl-load').setInputFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
   await load({...demo,bpm:137});
   await page.waitForFunction(()=>window.__airHarpTest.rhythmState().bpm===137);
   await load({...demo,bpm:300});
   await page.waitForFunction(()=>document.querySelector('[data-rw=hint]').textContent.includes('无效'));
   assert.equal((await state()).bpm,137);
   await tap(undo);assert.deepEqual(await state(),demo);
   await tap(undo);assert.deepEqual(await state(),before);
   console.log('single-stroke undo, load boundary and invalid import PASS');
  }
  if(width===320){
   await page.locator('[data-rw=meter]').selectOption('7/4');
   await page.locator('[data-rw-step="kick:13"]').waitFor();
   await page.locator('.rw-steps').scrollIntoViewIfNeeded();
   const before=await state();
   const r=await page.locator('.rw-steps').boundingBox(),cdp=await page.context().newCDPSession(page);
   const touch=(type,offset)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:r.x+offset,y:r.y+20}]});
   await touch('touchStart',r.width-20);
   for(let i=1;i<=10;i++)await touch('touchMove',r.width-20-(r.width-40)*i/10);
   await touch('touchEnd');
   await page.waitForFunction(()=>document.querySelector('.rw-steps').scrollLeft>40);
   assert.deepEqual(await state(),before);
   await page.locator('[data-rw-step="kick:13"]').tap();
   assert.equal((await state()).nodes.at(-1).phase,13/14);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
   console.log('touch 7/4: scroll without writing and tap final step PASS');
  }
  assert.deepEqual(errors,[]);await page.close();
 }
}finally{await browser.close();}
