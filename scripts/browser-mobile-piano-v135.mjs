import {chromium,webkit,devices} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
await mkdir('screenshots',{recursive:true});
for(const [name,engine,options] of [['desktop',chromium,{viewport:{width:1280,height:900}}],['iphone',webkit,{...devices['iPhone 14'],viewport:{width:390,height:844}}]]){
 const browser=await engine.launch(name==='desktop'?{executablePath:process.env.CHROMIUM_PATH||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{});try{
 const page=await browser.newPage(options);const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:4173/?smoke=1');
 await page.locator('#start-button').click();await page.waitForFunction(()=>document.querySelector('#start-button').textContent.includes('声音已启动'));await page.locator('#mode-piano').click();
 await page.locator('[data-p=focus]').click();
 const panel=page.locator('.vj-studio');assert.ok(await panel.evaluate(e=>e.classList.contains('piano-focus')));
 await page.screenshot({path:'screenshots/piano-v135-'+name+'-portrait.png'});
 await page.locator('[data-p=drawer]').click();await page.locator('[data-p=range]').selectOption('60,71');
 // Rendering screenshots on software WebGL can outlast the default 8-second
 // score. Keep transport active while checking pause/resume at entry.
 const loop=page.locator('[data-p=loop]');const loopGroup=loop.locator('xpath=ancestor::details[1]');
 if(!await loop.isVisible()&&await loopGroup.count())await loopGroup.locator('summary').click();
 await loop.check();
 await page.locator('.piano-drawer-close').click();
 await page.locator('[data-p=play]').click();await page.waitForFunction(()=>document.querySelector('[data-p=status]').textContent==='自动演奏');
 if(name==='iphone')await page.setViewportSize({width:844,height:390});
 await page.waitForTimeout(250);
 assert.equal(await page.locator('[data-p=range]').inputValue(),'60,71');
 assert.ok(await panel.evaluate(e=>e.scrollHeight<=e.clientHeight+2),'immersive shell must not scroll');
 assert.ok(await page.locator('#vj-canvas').evaluate(e=>e.clientHeight>30&&e.clientWidth>100));
 await page.screenshot({path:'screenshots/piano-v135-'+name+'-playing.png'});
 await page.locator('[data-p=pause]').click();assert.equal(await page.locator('[data-p=pause]').innerText(),'继续');await page.locator('[data-p=pause]').click();
 await page.locator('[data-p=stop]').click();
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
}
console.log('Desktop Chromium and emulated iPhone WebKit viewport tests; not physical device or camera tests.');