import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
  const page=await browser.newPage({viewport,hasTouch:viewport.width<500,isMobile:viewport.width<500});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4173/?smoke=1');
  await page.locator('#mode-rhythm').click();
  await page.locator('[data-workspace=anatomy]').click();
  const panel=page.locator('.music-anatomy');
  await panel.locator('[data-style]').selectOption('0');
  page.once('dialog',dialog=>dialog.accept());
  await panel.locator('[data-preset]').click();
  await page.waitForFunction(()=>document.querySelector('.music-anatomy [data-track] option')?.textContent?.includes('底鼓'));
  await panel.locator('[data-track]').selectOption('0');
  await panel.locator('[data-auto-apply]').check();
  await panel.locator('[data-tail]').evaluate(el=>{el.value='240';el.dispatchEvent(new Event('input'));el.dispatchEvent(new Event('change'));});
  await page.waitForFunction(()=>Math.abs((window.__airHarpTest.fullProject().external.rhythm.mix?.[0]?.anatomyKick?.duration??0)-.24)<.0001);
  const dimensions=await panel.locator('[data-scene]').evaluate(c=>({width:c.clientWidth,height:c.clientHeight,overflow:document.documentElement.scrollWidth>window.innerWidth+2}));
  assert.ok(dimensions.width>100&&dimensions.height>200);
  assert.equal(dimensions.overflow,false);
  await panel.locator('[data-repeat]').check();
  fs.mkdirSync('screenshots',{recursive:true});
  await panel.screenshot({path:'screenshots/v130-anatomy-'+viewport.width+'.png'});
  await panel.locator('[data-ma-mode=production]').click();
  await page.waitForFunction(()=>document.querySelector('.rhythm-lab')?.dataset.workspace==='arrange');
  assert.deepEqual(errors,[]);
  await page.close();
 }
 console.log('V1.30 anatomy workspace, real project write, responsive canvas and DAW navigation verified');
}finally{await browser.close();}
