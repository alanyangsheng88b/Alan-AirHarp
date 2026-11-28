import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
try{
 const page=await browser.newPage({viewport:{width:1280,height:900}}), errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:4173/?smoke=1');
 await page.locator('[data-v16-preset=Pluck]').click();
 const patch=()=>page.evaluate(()=>window.__airHarpTest.soundState().patch);
 const filter=page.locator('[data-graph=filter]');
 await filter.scrollIntoViewIfNeeded(); await filter.focus();
 const before=await patch();await filter.press('ArrowRight');assert.ok((await patch()).cutoff>before.cutoff);
 await page.locator('[data-v22-filter]').selectOption('highpass');assert.equal((await patch()).filter,'highpass');
 const box=await filter.boundingBox();assert.ok(box);await filter.click({position:{x:Math.floor(box.width*.7),y:Math.floor(box.height*.2)}});
 const dragged=await patch();assert.ok(dragged.cutoff>1000&&dragged.q>6&&dragged.enabled);
 const knob=page.locator('[data-v22-knob=q]');await knob.focus();await knob.press('ArrowDown');assert.ok((await patch()).q<dragged.q);
 await page.locator('[data-tone-save="0"]').click();const a=await patch();
 await page.locator('[data-v22-filter]').selectOption('notch');await page.locator('[data-tone-save="1"]').click();
 await page.locator('[data-tone-listen="0"]').click();assert.equal((await patch()).filter,a.filter);
 await page.locator('[data-tone-listen="1"]').click();assert.equal((await patch()).filter,'notch');
 await page.locator('[data-v22-envelope-scale]').selectOption('time');await page.locator('[data-v22-envelope-scale]').selectOption('segment');
 await page.locator('[data-v22-xy]').selectOption('1');const xy=page.locator('[data-graph=xy]');await xy.scrollIntoViewIfNeeded();const xyBox=await xy.boundingBox();assert.ok(xyBox);await xy.click({position:{x:Math.floor(xyBox.width*.8),y:Math.floor(xyBox.height*.2)}});assert.ok((await patch()).q>8&&(await patch()).feedback>.5);
 await page.locator('[data-studio=pro]').click();await page.locator('.sd-advanced .sd-module > summary').filter({hasText:'调制矩阵'}).click();await page.locator('[data-mod-example=filter]').click();await page.locator('[data-mod-bypass="0"]').click();assert.ok((await page.evaluate(()=>window.__airHarpTest.fullProject())).sound.modulation[0].bypass);
 await page.locator('[data-tone-copy="0"]').click();await page.locator('[data-tone-listen="1"]').click();assert.equal((await patch()).filter,a.filter);await page.locator('[data-tone-stop]').click();
 assert.ok(await page.locator('[data-route-path="0"]').count());await page.locator('[data-v22-xy-gesture]').check();assert.ok(await page.locator('.sd-xy-zone').isVisible());await page.locator('[data-v22-xy-gesture]').uncheck();
 assert.deepEqual(errors,[]);
 console.log('V1.22 filter drag, keyboard, knob sync and independent tone slots passed');
}finally{await browser.close();}
