import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';

const url=new URL(process.env.AIRHARP_BASE_URL??'http://127.0.0.1:4173/');
url.searchParams.set('studio','piano');
const shots=process.env.AIRHARP_EVIDENCE??'screenshots';
await mkdir(shots,{recursive:true});
const browser=await chromium.launch(softwareCompositor());
try{
 const context=await browser.newContext({viewport:{width:1440,height:930},deviceScaleFactor:1,reducedMotion:'reduce'});
 const page=await context.newPage(),media=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&/GL_INVALID|Shader Error|VALIDATE_STATUS/i.test(m.text()))errors.push(m.text());});
 await page.exposeFunction('reviewCapture',mode=>media.push(mode));
 await page.addInitScript(()=>Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async mode=>{await window.reviewCapture(mode);throw new DOMException('Unexpected capture','NotAllowedError');}}));
 await page.goto(url.href,{waitUntil:'domcontentloaded'});
 const view=page.locator('.vj-studio.piano-active');
 const toggle=view.getByRole('button',{name:'手部特写',exact:true});
 await toggle.waitFor();
 const keyboard=view.locator('.piano-keys');
 const viewCanvas=view.locator('#vj-canvas');
 const capture=async file=>{
  const png=await viewCanvas.evaluate(canvas=>canvas.toDataURL('image/png'));
  assert.match(png,/^data:image\/png;base64,/);
  const data=Buffer.from(png.split(',')[1],'base64');
  assert.ok(data.length>10_000,'actual preserved WebGL frame must not be blank');
  await writeFile(shots+'/'+file,data);
 };
 const beforeGeometry=await keyboard.boundingBox();
 assert.equal(await view.getAttribute('data-piano-shot'),'full');
 await toggle.click();
 assert.equal(await view.getAttribute('data-piano-shot'),'hands');
 assert.equal(await view.getByRole('button',{name:'返回全景',exact:true}).getAttribute('aria-pressed'),'true');
 // A real held left touch/key plus two computer keys on the right. Capture
 // the actual canvas while both hands are driven, not a rendered mock.
 const low=keyboard.locator('[data-midi="55"]'),box=await low.boundingBox();
 assert.ok(box);
 await page.keyboard.down('a');
 await page.keyboard.down('d');
 await page.mouse.move(box.x+box.width*.48,box.y+box.height*.86);
 await page.mouse.down();
 try {
  await page.waitForFunction(()=>[55,60,64].every(n=>document.querySelector('.piano-keys button.on[data-midi="'+n+'"]')),{},{timeout:12000});
  const actual=await viewCanvas.evaluate(e=>({w:e.width,h:e.height,api:!!e.getContext('webgl2')}));
  assert.ok(actual.api&&actual.w>250&&actual.h>130);
  // Wait for the actual 3D camera to settle before capturing.
  await page.evaluate(()=>new Promise(resolve=>{let n=0;const f=()=>{if(++n>=3)resolve(true);else requestAnimationFrame(f);};requestAnimationFrame(f);}));
  await capture('v142-piano-hands-close.png');
 } finally {
  await page.mouse.up();await page.keyboard.up('a');await page.keyboard.up('d');
 }
 await view.getByRole('button',{name:'返回全景',exact:true}).click();
 assert.deepEqual(await keyboard.boundingBox(),beforeGeometry,'camera framing must not resize the playable keyboard');
 await page.locator('[data-p=play]').click();
 await page.locator('.piano-keys .on').first().waitFor({state:'attached'});
 await capture('v142-piano-hands-wide.png');
 await page.locator('[data-p=stop]').click();
 await page.locator('.studio-nav a[data-studio=visual]').click();
 assert.equal(await page.locator('.piano-hand-camera').isVisible(),false);
 await page.goBack();await view.waitFor();
 assert.equal(await view.getAttribute('data-piano-shot'),'full');
 assert.deepEqual(media,[]);
 assert.deepEqual(errors,[]);
 console.log('Chromium WebGL2: real left/right chord and close-up, native key layout, playback, and route reset passed.');
 await context.close();
 const fallback=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
 await fallback.addInitScript(()=>{const native=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){if(/^webgl/.test(type))return null;return native.call(this,type,...args);};});
 await fallback.goto(url.href,{waitUntil:'domcontentloaded'});
 await fallback.locator('.vj-studio[data-piano-render="2d"] .piano-keys').waitFor();
 assert.equal(await fallback.locator('.piano-hand-camera').isVisible(),false,'do not offer a 3D camera in 2D fallback');
 assert.equal(await fallback.locator('.piano-keys button[data-midi="60"]').isVisible(),true);
 console.log('Chromium: emulated low-capability phone keeps playable piano with no misleading 3D camera.');
}finally{await browser.close();}
