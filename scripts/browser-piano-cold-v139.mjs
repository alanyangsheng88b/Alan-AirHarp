import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';

const url=new URL(process.env.AIRHARP_BASE_URL??'http://127.0.0.1:4173/');
url.searchParams.set('studio','piano');
url.searchParams.set('smoke','1');
const path='**/worklets/physical-string-processor.js*';
const browser=await chromium.launch(softwareCompositor());
try {
 for(const [source,viewport] of [['keyboard',{width:1280,height:850}],['touch',{width:844,height:390}]]){
  const touch=source==='touch';
  const page=await browser.newPage({viewport,hasTouch:touch,isMobile:touch});
  const cdp=touch?await page.context().newCDPSession(page):null;
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  let allow;
  const gate=new Promise(resolve=>{allow=resolve;});
  await page.route(path,async route=>{await gate;await route.continue();});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  const k=page.locator('.piano-keys button[data-midi="60"]');
  await k.waitFor();
  const box=await k.boundingBox();assert.ok(box);
  const send=async type=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{id:1,x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height*.85)}]});
  const key=await k.getAttribute('data-key-hint');assert.ok(key);
  const start=performance.now();
  let note;
  try{
   await Promise.all([page.waitForRequest(path,{timeout:10_000}),touch?send('touchStart'):page.keyboard.down(key.toLowerCase())]);
   note=await page.waitForFunction(()=>{
    const app=window.__airHarpTest;
    const s=app?.playbackPcm?.();
    if(!s||!document.querySelector('.piano-keys button.on'))return false;
    if(s.trackPeak<=.00001||s.masterPeak<=.00001)return false;
    return {...s,switching:app.soundState().switching};
   },null,{timeout:6_000});
   const metrics=await note.jsonValue();
   assert.equal(metrics.switching,true,'the unrelated light-string engine must still be waiting');
   console.log(JSON.stringify({source,elapsedMs:Math.round(performance.now()-start),...metrics}));
  } finally {
   allow();
   if(touch)await send('touchEnd');else await page.keyboard.up(key.toLowerCase());
  }
  await page.waitForFunction(()=>!document.querySelector('.piano-keys button.on')&&!window.__airHarpTest.soundState().switching);
  assert.deepEqual(errors,[]);
  await page.close();
 }
} finally {await browser.close();}
