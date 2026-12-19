import assert from 'node:assert/strict';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import { softwareCompositor } from './qa-software-compositor.mjs';

const url=new URL(process.env.AIRHARP_BASE_URL??'http://127.0.0.1:4173/');
url.searchParams.set('studio','piano');
const evidence=process.env.AIRHARP_EVIDENCE??'screenshots';
await mkdir(evidence,{recursive:true});
const browser=await chromium.launch(softwareCompositor());
try {
 const context=await browser.newContext({
  viewport:{width:390,height:844}, isMobile:true, hasTouch:true,
  deviceScaleFactor:1, reducedMotion:'reduce',
 });
 // For isolated smoke runs, use the exact production assets as the app
 // origin without depending on a second server or changing the deployed app.
 if(process.env.AIRHARP_TEST_DIST){
  const root=resolve(process.env.AIRHARP_TEST_DIST);
  await context.route(u=>u.origin===url.origin,async route=>{
   const pathname=decodeURIComponent(new URL(route.request().url()).pathname);
   const path=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
   if(!path.startsWith(root+sep)||!(await stat(path).catch(()=>null))?.isFile())return route.fulfill({status:404});
   await route.fulfill({path});
  });
 }
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url.href,{waitUntil:'domcontentloaded'});
 const studio=page.locator('.vj-studio.piano-active');
 const canvas=studio.locator('#vj-canvas');
 const keys=studio.locator('.piano-keys');
 const cdp=await context.newCDPSession(page);
 const dispatch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
 const key=midi=>keys.locator('button[data-midi="'+midi+'"]');
 const touch=async(midi,id)=>{
  const b=await key(midi).boundingBox();
  assert.ok(b&&b.width>2&&b.height>2,'repro keys must be displayed');
  return { id, x:Math.round(b.x+b.width/2), y:Math.round(b.y+b.height*.85) };
 };
 const lit=async notes=>page.waitForFunction(want=>
  JSON.stringify([...document.querySelectorAll('.piano-keys button.on')].map(e=>+e.dataset.midi).sort((a,b)=>a-b))===JSON.stringify(want),
  notes,{timeout:12000});
 async function capture(file){
  await page.evaluate(()=>new Promise(resolve=>{let frames=0;function tick(){if(++frames>=4)resolve();else requestAnimationFrame(tick);}requestAnimationFrame(tick);}));
  const frame=await canvas.evaluate(el=>({data:el.toDataURL(),width:el.width,height:el.height,webgl:!!el.getContext('webgl2')}));
  assert.ok(frame.webgl&&frame.width>=320&&frame.height>=145,'normal mobile stage must be real WebGL2');
  const bytes=Buffer.from(frame.data.split(',')[1],'base64');
  assert.ok(bytes.length>10000,'captured a live non-empty frame');
  await writeFile(evidence+'/'+file,bytes);
 }
 const camera=studio.getByRole('button',{name:'手部特写',exact:true});
 await camera.waitFor();
 for(const [notes,name] of [[[67,77],'G4-F5'],[[50,55],'D3-G3'],[[55,60],'G3-C4']]){
  const initial=await keys.boundingBox();
  const touches=await Promise.all(notes.map((m,i)=>touch(m,i+1)));
  await dispatch('touchStart',[touches[0]]);await lit([notes[0]]);
  await dispatch('touchStart',touches);await lit(notes);
  await capture(name+'-wide.png');
  await dispatch('touchEnd',[]);await lit([]);
  await camera.tap();assert.equal(await studio.getAttribute('data-piano-shot'),'hands');
  const closeTouches=await Promise.all(notes.map((m,i)=>touch(m,i+1)));
  await dispatch('touchStart',[closeTouches[0]]);await lit([notes[0]]);
  await dispatch('touchStart',closeTouches);await lit(notes);
  await capture(name+'-close.png');
  await dispatch('touchCancel',[]);await lit([]);
  await studio.getByRole('button',{name:'返回全景',exact:true}).tap();
  assert.deepEqual(await keys.boundingBox(),initial);
 }
 await studio.locator('[data-p=play]').tap();
 await keys.locator('.on').first().waitFor({state:'attached'});
 await capture('demo.png');
 await studio.locator('[data-p=stop]').tap();
 await lit([]);
 assert.deepEqual(errors,[]);
 console.log('Chromium phone portrait: D3+G3, G4+F5, G3+C4 in wide/close, transport, touch cancellation and fixed playable keyboard.');
}finally{await browser.close();}
