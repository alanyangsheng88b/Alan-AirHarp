// Drive the production Visual Studio. The optional static origin makes the
// same assertions runnable from a verified production dist on isolated CI.
import assert from 'node:assert/strict';
import {mkdir,stat,writeFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';

const url=new URL(process.env.AIRHARP_BASE_URL??'http://127.0.0.1:4173/');
url.searchParams.set('studio','visual');
const baseline=process.env.AIRHARP_V144_BASELINE==='1';
const dir=process.env.AIRHARP_EVIDENCE??'screenshots';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch(softwareCompositor());
const metrics=[];
try{
 for(const mobile of [false,true]){
  const context=await browser.newContext({
   viewport:mobile?{width:390,height:844}:{width:1100,height:800},
   isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,reducedMotion:'reduce'
  });
  if(process.env.AIRHARP_TEST_DIST){
   const root=resolve(process.env.AIRHARP_TEST_DIST);
   await context.route(u=>u.origin===url.origin,async route=>{
    const pathname=decodeURIComponent(new URL(route.request().url()).pathname);
    const path=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(!path.startsWith(root+sep)||!(await stat(path).catch(()=>null))?.isFile())return route.fulfill({status:404});
    await route.fulfill({path});
   });
  }
  const errors=[],page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>{if(msg.type()==='error'&&/GL_INVALID|Shader Error|VALIDATE_STATUS/i.test(msg.text()))errors.push(msg.text());});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  const surface=page.locator('.vd-grid #vj-canvas');
  await surface.waitFor();
  const ready=await surface.evaluate(e=>!!e.getContext('webgl2'));
  assert.ok(ready,'visual studio is using real WebGL2');
  const canSize=()=>surface.evaluate(e=>({pxw:e.width,pxh:e.height,cssw:e.clientWidth,cssh:e.clientHeight}));
  const quality=page.locator('#vj-quality');
  await page.locator('#vj-adaptive').uncheck();
  await quality.selectOption('1');
  const results=[];
  const stableFrames=()=>page.evaluate(()=>new Promise(resolve=>{
   let frame=0;function tick(){if(++frame>=4)resolve();else requestAnimationFrame(tick);}requestAnimationFrame(tick);
  }));
  for(const [id,name,label] of mobile?[[2,'mechanical','机械核心']]:[[1,'crystal','晶体爆裂'],[2,'mechanical','机械核心'],[3,'city','频谱城市']]){
   await page.locator('#vj-scene').selectOption(String(id));
   await page.waitForFunction(v=>document.querySelector('#vj-name')?.textContent===v,label);
   await stableFrames();
   const data=await surface.evaluate(e=>e.toDataURL());
   assert.match(data,/^data:image\/png;base64,/);
   const bytes=Buffer.from(data.split(',')[1],'base64');
   assert.ok(bytes.length>8000,'real scene frame must not be blank');
   await writeFile(dir+'/v144-'+(mobile?'portrait-':'desktop-')+name+'.png',bytes);
   results.push({name,bytes:bytes.length,...await canSize()});
  }
  const normal=await canSize();
  await quality.selectOption('1.5');
  await page.waitForFunction(({mobile,baseline,normal})=>{
   const c=document.querySelector('#vj-canvas');
   return (mobile||baseline)?Math.abs(c.width-normal.pxw)<=1:c.width>=normal.pxw*1.4;
  },{mobile,baseline,normal},{timeout:12000});
  const high=await canSize();
  if(mobile)assert.ok(high.pxw<=Math.ceil(high.cssw*.8)+1);
  if(!baseline){
   const status=page.locator('#vd-frame-size');
   await page.waitForFunction(({w,h})=>document.querySelector('#vd-frame-size')?.textContent.includes(w+' × '+h),{w:high.pxw,h:high.pxh});
   assert.ok(await status.isVisible());
   assert.equal(await quality.locator('option:checked').textContent(),'高精度');
  }
  await quality.selectOption('.65');
  await page.waitForFunction(()=>{const c=document.querySelector('#vj-canvas');return c.width<=Math.ceil(c.clientWidth*.65)+1;});
  const low=await canSize();
  if(!mobile){
   const beat=page.locator('#vd-audition');
   await beat.click();
   await page.waitForFunction(()=>document.querySelector('#vd-audition')?.getAttribute('aria-pressed')==='true');
   await beat.click();
   await page.waitForFunction(()=>document.querySelector('#vd-audition')?.getAttribute('aria-pressed')==='false');
  }else assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
  assert.deepEqual(errors,[]);
  metrics.push({mobile,normal,high,low,scenes:results});
  await context.close();
 }
 await writeFile(dir+'/visual-fidelity-v144.json',JSON.stringify({browser:browser.version(),metrics},null,2));
 console.log('Verified WebGL scene switching, live stage, render-size tiers, audio demo and non-overflowing touch viewport.');
}finally{await browser.close();}
