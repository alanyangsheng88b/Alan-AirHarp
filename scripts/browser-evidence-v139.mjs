import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';

const base=new URL(process.env.AIRHARP_BASE_URL??'http://127.0.0.1:4173/');
const dir=process.env.AIRHARP_EVIDENCE??'screenshots';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch(softwareCompositor());
const report={browser:browser.version(),viewport:'1440×960',limits:'Chromium SwiftShader, browser RAF and JS-heap proxies only; not device FPS, GPU memory or speaker/camera latency.',studios:[]};
try{
 const context=await browser.newContext({viewport:{width:1440,height:960},deviceScaleFactor:1});
 const page=await context.newPage();
 const cdp=await context.newCDPSession(page);
 await cdp.send('Performance.enable');
 const errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 const media=[];
 await page.exposeFunction('qaNoCapture',x=>media.push(x));
 await page.addInitScript(()=>Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async x=>{await window.qaNoCapture(x);throw new DOMException('Camera not selected','NotAllowedError');}}));
 const studio=(id)=>page.locator('.studio-nav a[data-studio="'+id+'"]');
 const el=(s)=>page.locator(s);
 const click=(s)=>el(s).click();
 const shots=async(id,behavior)=>{
  assert.equal(await studio(id).getAttribute('aria-current'),'page');
  assert.deepEqual(errors,[]);
  assert.deepEqual(media,[]);
  await page.screenshot({path:dir+'/airharp-'+id+'.png',scale:'css'});
  const timing=await page.evaluate(()=>new Promise(resolve=>{
   const samples=[];let previous=0;const step=now=>{
    if(previous)samples.push(now-previous);previous=now;
    if(samples.length<30){requestAnimationFrame(step);return;}
    samples.sort((a,b)=>a-b);resolve({rafMedianMs:samples[15],rafP95Ms:samples[28]});
   };requestAnimationFrame(step);
  }));
  const heap=(await cdp.send('Performance.getMetrics')).metrics.find(i=>i.name==='JSHeapUsedSize')?.value;
  report.studios.push({id,behavior,...timing,heapUsedBytes:heap});
  console.log(id,behavior,timing);
 };
 await page.goto(new URL('?studio=gesture',base).href);
 if(await el('#first-play-skip').isVisible())await click('#first-play-skip');
 if(await page.getByRole('button',{name:/试弹八条光弦/}).count()){
  await page.getByRole('button',{name:/试弹八条光弦/}).click();
 }else{
  await click('#start-button');await click('#reset-strings');
 }
 await page.waitForFunction(()=>document.querySelector('#stage-wrap').querySelector('canvas')?.width>0&&document.querySelector('#start-button').textContent.includes('声音已启动'));
 await shots('gesture','真实光弦预设，摄像头关闭');
 await studio('piano').click();
 await click('[data-p=play]');
 await page.waitForFunction(()=>Boolean(document.querySelector('.piano-keys .on')));
 await shots('piano','内置曲目实际播放，活动琴键');
 await click('[data-p=stop]');
 await studio('rhythm').click();
 await click('#rl-play');
 await page.waitForFunction(()=>!document.querySelector('#rl-play').textContent.includes('播放'));
 await shots('rhythm','内置节拍播放');
 await click('#rl-play');
 await studio('sound').click();
 await el('.studio-sound-host .sd-body').waitFor();
 await shots('sound','可编辑音色与声音实验室');
 await studio('visual').click();
 await el('.vj-screen #vj-canvas').waitFor();
 await el('#vj-scene').selectOption('11');
 await page.waitForFunction(()=>document.querySelector('#vj-name')?.textContent==='粒子星系');
 // Turn on the real internally generated beat source if its controls are available.
 if(await el('#vj-rhythm-test summary').isVisible()){
  if(!await el('#vj-rhythm-test').evaluate(e=>e.open))await click('#vj-rhythm-test summary');
  if(await el('#vj-start').isVisible())await click('#vj-start');
  await click('#vj-test-play');await page.evaluate(()=>window.scrollTo(0,0));
 }
 await shots('visual','真实 WebGL 粒子星系');
 await writeFile(dir+'/evidence-v139.json',JSON.stringify(report,null,2)+'\n');
}finally{await browser.close();}
