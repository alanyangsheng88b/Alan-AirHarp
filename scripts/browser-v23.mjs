import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {softwareCompositor} from './qa-software-compositor.mjs';
const config=softwareCompositor();
const browser=await chromium.launch({...config,args:[...config.args,'--autoplay-policy=no-user-gesture-required']});
const url=new URL('/?smoke=1',process.env.AIRHARP_BASE_URL||'http://127.0.0.1:4173/').href;
// Do not use UI status or note requests as evidence of audible drawing.
// Keep the original polling budget and threshold; now require post-FX output too.
async function beforeRelease(page){
 let livePeak=0,outputPeak=0;
 for(let i=0;i<20;i++){
  await page.waitForTimeout(120);
  const s=await page.evaluate(()=>window.__airHarpTest.soundSamples());
  livePeak=Math.max(livePeak,s?.layer?.peak??0);
  outputPeak=Math.max(outputPeak,s?.left?.peak??0,s?.right?.peak??0);
  if(livePeak>0.00001&&outputPeak>0.00001)break;
 }
 const state=await page.evaluate(()=>{
  const s=window.__airHarpTest.soundState();
  return {audio:s.audio,ready:s.ready,switching:s.switching,draw:document.querySelector('.dm-status').textContent};
 });
 console.log('[draw] before release', {livePeak,outputPeak,...state});
 assert.ok(livePeak>0.00001,'sound must be audible before pointer release');
 assert.ok(outputPeak>0.00001,'the master output must contain the live stroke');
 return state;
}
try{
 const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(url);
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
 await beforeRelease(page);
 assert.equal((await state()).curves.length,0,'draft not yet finalized');
 for(const q of [[.75,.7],[.15,.7],[.15,.3]]){const p=point(...q);await page.mouse.move(p.x,p.y,{steps:6});}await page.mouse.up();
 assert.equal((await state()).curves.length,1);
 const repaired=(await state()).curves[0];assert.ok(repaired.rawPoints?.length>2,'raw geometry retained');
 await page.locator('[data-dm=original]').click();assert.deepEqual((await state()).curves[0].points,repaired.rawPoints);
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
 await page.close();
 const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 mobile.on('pageerror',e=>errors.push(String(e)));
 await mobile.goto(url);
 await mobile.locator('#mode-draw').click();
 const touchCanvas=mobile.locator('.dm-canvas');
 await touchCanvas.scrollIntoViewIfNeeded();
 const box=await touchCanvas.boundingBox();assert.ok(box);
 const client=await mobile.context().newCDPSession(mobile);
 const touch=(type,x)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:x==null?[]:[{id:1,x:box.x+x*box.width,y:box.y+.55*box.height}]});
 // Deliberately delay the real, unrelated harp worklet. Draw via native touch
 // while that request is pending and verify actual audio, not synthetic levels.
 const path='**/worklets/physical-string-processor.js*';
 let release;
 const networkGate=new Promise(resolve=>{release=resolve;});
 await mobile.route(path,async route=>{await networkGate;await route.continue();});
 try{
  await Promise.all([mobile.waitForRequest(path,{timeout:6000}),touch('touchStart',.25)]);
  await touch('touchMove',.65);
  const during=await beforeRelease(mobile);
  assert.ok(during.switching,'the pending harp worklet must not gate touch sound');
  assert.equal(await mobile.evaluate(()=>window.__airHarpTest.drawState().curves.length),0);
 }finally{
  release();
  await touch('touchEnd');
 }
 await mobile.waitForFunction(()=>!window.__airHarpTest.soundState().switching);
 assert.equal(await mobile.evaluate(()=>window.__airHarpTest.drawState().curves.length),1);
 await mobile.locator('.dm-tone-trigger').click();
 assert.ok(await mobile.locator('.dm-wheel').isVisible());
 await mobile.locator('[data-dm-tone="2"]').click();
 assert.ok(await mobile.locator('.dm-wheel').isHidden());
 await mobile.screenshot({path:'screenshots/v123-draw-mobile.png'});await mobile.close();
 assert.deepEqual(errors,[]);console.log('V1.23 drawing, radial menu, history, landmark input, mode isolation and nonzero audio passed',peak);
}finally{await browser.close();}
