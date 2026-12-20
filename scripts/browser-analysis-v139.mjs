// No test hook or mocked analyser. Audition through the production Sound Lab,
// then inspect the same frozen samples using the ordinary mobile controls.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {softwareCompositor} from './qa-software-compositor.mjs';

const browser=await chromium.launch(softwareCompositor());
const dir=process.env.AIRHARP_EVIDENCE||'screenshots';
await mkdir(dir,{recursive:true});
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const panel=page.locator('.av-panel');
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
try{
 await page.goto(new URL('?studio=sound',process.env.AIRHARP_BASE_URL||'http://127.0.0.1:4173/').href);
 await panel.locator('details.av-advanced').filter({has:page.locator('[data-av=size]')}).locator('summary').tap();
 await panel.locator('[data-av=stat]').selectOption('peak');
 await panel.locator('[data-av=compare]').selectOption('a');
 await panel.locator('[data-av=hz]').fill('6000');
 const peak=panel.locator('.av-locate-peak');
 await panel.locator('[data-action=signal]').tap();
 await page.waitForFunction(()=>{
  const v=document.querySelector('.av-locate-peak')?.textContent?.match(/([0-9.]+) Hz · ([-.0-9]+) dBFS/);
  return !!v&&Math.abs(Number(v[1])-6000)<15&&Number(v[2])>-40;
 },undefined,{timeout:15000});
 await page.waitForFunction(()=>document.querySelector('[data-av-meter]').textContent.includes('A Peak -160.0'),undefined,{timeout:10000});
 await panel.locator('[data-action=freeze]').tap();
 await peak.tap();
 const cursor=await panel.locator('[data-av-cursor]').textContent();
 const measured=cursor.match(/([.0-9]+) Hz .*峰值保持 · A ([-.0-9]+)/);
 assert.ok(measured&&Math.abs(Number(measured[1])-6000)<15&&Number(measured[2])>-40,cursor);
 const width=await page.evaluate(()=>({body:document.documentElement.scrollWidth,viewport:innerWidth}));
 assert.ok(width.body<=width.viewport+1,JSON.stringify(width));
 await panel.locator('[data-chart=fft]').screenshot({path:dir+'/analysis-v139-fft.png'});
 const pro=panel.locator('details.av-advanced').filter({has:page.locator('[data-sp=view]')});
 const summary=pro.locator('summary');
 // Record inside the actual click dispatch, before a queued native toggle can run.
 await summary.evaluate(el=>{el.addEventListener('click',()=>{
  const scope=el.parentElement;
  el.dataset.qaScopeAtActivation=scope?.open?scope.querySelector('output')?.textContent??'':'not-open';
 },{once:true});});
 await summary.tap();
 assert.match(await summary.getAttribute('data-qa-scope-at-activation'),/CH1 .*?RMS 0\.000/);
 const scope=pro.locator('output');
 const silent=await scope.textContent();
 assert.match(silent,/CH1 .*?RMS 0\.000/);
 await summary.press('Enter');
 assert.equal(await scope.textContent(),'等待采样','closing must clear the previous presentation');
 await summary.press('Enter');
 assert.equal(await scope.textContent(),silent,'keyboard reopening must render the existing frozen frame immediately');
 const history=panel.locator('[data-av=history]');
 const frames=Number(await history.getAttribute('max'))+1;
 await history.press('End');
 const steadyTone=text=>{
  const m=text.match(/^CH1 ([.0-9]+) Hz .*?RMS ([.0-9]+)/);
  return m&&Math.abs(Number(m[1])-6000)<5&&Math.abs(Number(m[2])-.071)<.01;
 };
 let active='';
 for(let i=1;i<frames;i++){
  await history.press('ArrowLeft');
  active=await scope.textContent();
  if(steadyTone(active))break;
 }
 assert.ok(steadyTone(active),'scope must recover a steady tone while scrubbing: '+active);
 await history.press('End');
 assert.equal(await scope.textContent(),silent);
 const gram=panel.locator('[data-graph=spectrogram]');
 const height=await gram.evaluate(c=>c.getBoundingClientRect().height);
 await gram.tap({position:{x:50,y:(height-16)/2}});
 const middleHz=parseFloat(await panel.locator('[data-av-cursor]').textContent());
 assert.ok(Math.abs(middleHz-Math.sqrt(20*20000))<35,'spectrogram log midpoint: '+middleHz);
 assert.deepEqual(errors,[]);
 const report={browser:browser.version(),mode:'Chromium 390×844 touch emulation, generated sine via production Web Audio; no real-device or speaker measurements',cursor,frames,active,silent,middleHz,width,errors};
 await writeFile(dir+'/analysis-v139.json',JSON.stringify(report,null,2)+'\n');
 console.log(report);
}catch(error){
 console.error({peak:await panel.locator('.av-locate-peak').textContent({timeout:2000}).catch(()=>''),meter:await panel.locator('[data-av-meter]').textContent({timeout:2000}).catch(()=>''),errors});
 await page.screenshot({path:dir+'/analysis-v139-error.png'}).catch(()=>{});
 throw error;
}finally{await browser.close();}
