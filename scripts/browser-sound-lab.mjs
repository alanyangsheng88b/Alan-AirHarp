import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const p=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];p.on('pageerror',e=>errors.push(String(e)));
 await p.goto('http://127.0.0.1:4173/?smoke=1');
 await p.locator('#stage-wrap').waitFor({state:'visible'});await p.locator('#control-body').waitFor({state:'attached'});await p.locator('[data-lib-name]').waitFor({state:'attached'});
 assert.equal(await p.locator('html').getAttribute('data-alan-theme'),'dark');
 await p.locator('button[data-alan-theme]').click();
 assert.equal(await p.locator('html').getAttribute('data-alan-theme'),'light');assert.equal(await p.locator('#stage-wrap').isVisible(),true);
 await p.locator('[data-v16-preset=Pluck]').click();
 await p.locator('[data-quick=attack]').evaluate(e=>{e.value='0.2';e.dispatchEvent(new Event('input',{bubbles:true}));});
 assert.equal(await p.locator('[data-key=attack]').inputValue(),'0.2');
 await p.locator('[data-lib-name]').fill('Test sound');
 await p.locator('[data-lib=save]').click();
 await p.reload();await p.locator('[data-lib-name]').waitFor();
 assert.equal(await p.locator('html').getAttribute('data-alan-theme'),'light');
 assert.equal(await p.locator('[data-lib-select] option').count(),2);
 await p.locator('[data-v16-preset=Pad]').click();
 await p.locator('[data-lib=apply]').click();
 assert.equal(await p.locator('[data-key=attack]').inputValue(),'0.2');
 await p.locator('[data-lib=favorite]').click();
 assert.match(await p.locator('[data-lib-select] option:checked').textContent(),/★/);
 await p.locator('[data-lib=copy]').click();
 assert.equal(await p.locator('[data-lib-select] option').count(),3);
 await p.locator('[data-lib-scope]').selectOption('0');await p.locator('[data-lib=apply]').click();
 assert.equal((await p.evaluate(()=>window.__airHarpTest.fullProject())).sound.tracks[0].attack,0.2);
 assert.deepEqual(errors,[]);console.log('V1.17 library, theme persistence and control synchronization passed');
}finally{await browser.close();}
