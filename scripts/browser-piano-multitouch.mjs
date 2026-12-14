import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const address=new URL(process.env.AIRHARP_BASE_URL??'http://127.0.0.1:4173/');
address.searchParams.set('studio','piano');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
 args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const context=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 const page=await context.newPage();
 page.setDefaultTimeout(30_000);await page.goto(address.toString(),{waitUntil:'domcontentloaded'});
 await page.locator('.vj-studio.piano-focus .piano-keys button[data-midi="60"]').waitFor();
 const cdp=await context.newCDPSession(page);
 const note=async(midi,id)=>{const r=await page.locator('.piano-keys button[data-midi="'+midi+'"]').boundingBox();assert.ok(r);return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height*.82),id};};
 const lights=async want=>{await page.waitForFunction(want=>JSON.stringify(
  [...document.querySelectorAll('.piano-keys button.on')].map(b=>Number(b.dataset.midi)))===JSON.stringify(want),want);};
 const send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
 const c=await note(60,1),e=await note(64,2),f=await note(65,2);
 // Start both during the cold audio unlock, then slide only the second finger.
 await send('touchStart',[c,e]);await lights([60,64]);
 await send('touchMove',[c,f]);await lights([60,65]);
 await send('touchCancel',[]);await lights([]);
 // Reuse the same touch after cancellation; it may not leave a stuck note.
 await send('touchStart',[c]);await lights([60]);await send('touchEnd',[]);await lights([]);
 console.log('Chromium trusted touch emulation: cold-start two-finger chord, independent glissando, cancel and reuse passed.');
}finally{await browser.close();}
