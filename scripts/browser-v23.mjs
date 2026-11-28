import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
try{
 const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:4173/?smoke=1');
 const state=()=>page.evaluate(()=>window.__airHarpTest.drawState());
 await page.locator('#mode-draw').click();
 const canvas=page.locator('.dm-canvas');await canvas.scrollIntoViewIfNeeded();assert.equal((await state()).curves.length,0);
 const b=await canvas.boundingBox();assert.ok(b);
 const point=(x,y)=>({x:b.x+x*b.width,y:b.y+y*b.height});
 const draw=async points=>{let p=point(...points[0]);await page.mouse.move(p.x,p.y);await page.mouse.down();for(const q of points.slice(1)){p=point(...q);await page.mouse.move(p.x,p.y,{steps:6});}await page.mouse.up();};
 assert.equal(await page.locator('[data-dm-live]').inputValue(),'live');
 assert.equal(await page.locator('[data-dm-repair]').inputValue(),'standard');
 const p0=point(.15,.3),p1=point(.75,.3);
 await page.mouse.move(p0.x,p0.y);await page.mouse.down();await page.mouse.move(p1.x,p1.y,{steps:12});
 let livePeak=0;
 for(let i=0;i<20;i++){await page.waitForTimeout(120);const s=await page.evaluate(()=>window.__airHarpTest.soundSamples());livePeak=Math.max(livePeak,s?.layer?.peak??0);if(livePeak>0.00001)break;}
 assert.ok(livePeak>0.00001,'sound must be audible before pointer release');
 assert.equal((await state()).curves.length,0,'draft not yet finalized');
 for(const q of [[.75,.7],[.15,.7],[.15,.3]]){const p=point(...q);await page.mouse.move(p.x,p.y,{steps:6});}await page.mouse.up();
 assert.equal((await state()).curves.length,1);
 const repaired=(await state()).curves[0];assert.ok(repaired.rawPoints?.length>2,'raw geometry retained');
 await page.locator('[data-dm=original]').click();assert.deepEqual((await state()).curves[0].points,repaired.rawPoints);
 await page.locator('[data-dm=undo]').click();assert.deepEqual((await state()).curves[0].points,repaired.points);
 await page.locator('.dm-tone-trigger').click();assert.ok(await page.locator('.dm-wheel').isVisible());
 await page.locator('[data-dm-tone="1"]').click();assert.equal((await state()).curves[0].tone,1);
 await draw([[.25,.45],[.85,.2]]);assert.equal((await state()).curves.length,2);
 await page.locator('[data-dm=undo]').click();assert.equal((await state()).curves.length,1);
 await page.locator('[data-dm=redo]').click();assert.equal((await state()).curves.length,2);
 const hand=(x,y,ratio)=>[{id:'right',x,y,ratio}];
 await page.evaluate(frames=>window.__airHarpTest.drawReplay(frames),[
 {at:0,hands:hand(.3,.45,.6)},{at:20,hands:hand(.3,.45,.2)},{at:140,hands:hand(.3,.45,.2)},
 {at:200,hands:hand(.45,.35,.2)},{at:260,hands:hand(.55,.45,.2)},{at:320,hands:hand(.55,.45,.6)}]);
 assert.equal((await state()).curves.length,3);
 const fingers=(x,y,ratio,toneRatio)=>[{id:'right',x,y,ratio,toneRatio,indexX:x,indexY:y}];
 const replay=frames=>page.evaluate(frames=>window.__airHarpTest.drawReplay(frames),frames);
 await replay([{at:400,hands:fingers(.5,.5,.6,.6)},{at:440,hands:fingers(.5,.5,.6,.15)},{at:620,hands:fingers(.5,.5,.6,.15)}]);
 assert.ok(await page.locator('.dm-wheel').isVisible(),'index/middle gesture opens menu');
 await replay([{at:640,hands:fingers(.8,.5,.6,.15)},{at:660,hands:fingers(.8,.5,.2,.15)},{at:780,hands:fingers(.8,.5,.2,.15)}]);
 assert.ok(await page.locator('.dm-wheel').isHidden(),'thumb/index confirms menu');
 assert.equal((await state()).curves.length,3,'menu does not draw');
 await replay([{at:810,hands:fingers(.8,.5,.6,.6)}]);
 assert.equal(await page.locator('[data-dm-playback]').inputValue(),'glide');
 await page.locator('[data-dm-live]').selectOption('scan');
 await page.locator('[data-dm=play]').click();
 await page.waitForFunction(()=>document.querySelector('.dm-status').textContent.includes('正在扫描'),{},{timeout:20000});
 let peak=0;for(let i=0;i<20;i++){await page.waitForTimeout(120);const s=await page.evaluate(()=>window.__airHarpTest.soundSamples());peak=Math.max(peak,s?.layer?.peak??0);}
 assert.ok(peak>0.00001,'Expected real nonzero synth-layer samples');
 await mkdir('screenshots',{recursive:true});await page.screenshot({path:'screenshots/v123-draw-music.png'});
 await page.locator('#mode-harp').click();assert.ok(await canvas.isHidden());assert.equal((await state()).curves.length,3);
 await page.locator('#mode-draw').click();await page.locator('[data-dm=clear]').click();assert.equal((await state()).curves.length,0);
 const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});mobile.on('pageerror',e=>errors.push(String(e)));await mobile.goto('http://127.0.0.1:4173/?smoke=1');await mobile.locator('#mode-draw').click();await mobile.locator('.dm-tone-trigger').click();assert.ok(await mobile.locator('.dm-wheel').isVisible());await mobile.locator('[data-dm-tone="2"]').click();assert.ok(await mobile.locator('.dm-wheel').isHidden());await mobile.screenshot({path:'screenshots/v123-draw-mobile.png'});await mobile.close();
 assert.deepEqual(errors,[]);console.log('V1.23 drawing, radial menu, history, landmark input, mode isolation and nonzero audio passed',peak);
}finally{await browser.close();}
