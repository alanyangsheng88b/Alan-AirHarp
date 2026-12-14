import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {useProductionFixture} from './qa-production-fixture.mjs';
import {chromium} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';

const url=new URL(process.env.AIRHARP_BASE_URL??'http://127.0.0.1:4173/');
url.searchParams.set('studio','rhythm');
url.searchParams.set('smoke','1');
const out=process.env.AIRHARP_EVIDENCE??'screenshots';
const baseline=process.env.AIRHARP_RHYTHM_BASELINE==='1';
await mkdir(out,{recursive:true});
const browser=await chromium.launch(softwareCompositor());
const metrics=[];
try{
 for(const mobile of [false,true]){
  const context=await browser.newContext({
   viewport:mobile?{width:390,height:844}:{width:1200,height:850},
   isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,reducedMotion:mobile?'reduce':'no-preference'
  });
  await useProductionFixture(context,url);
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const capture=[];
  await page.exposeFunction('markMedia',value=>capture.push(value));
  await page.addInitScript(()=>Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async mode=>{await window.markMedia(mode);throw new DOMException('Not requested','NotAllowedError');}}));
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__airHarpTest?.rhythmState);
  const size=mobile?'portrait':'desktop';
  const tap=sel=>mobile?page.locator(sel).tap():page.locator(sel).click();
  const project=()=>page.evaluate(()=>window.__airHarpTest.rhythmState());
  const stage=page.locator('.rhythm-lab[data-workspace=studio] .rl-stage-canvas');
  await stage.waitFor();
  if(baseline){
   await page.screenshot({path:out+'/rhythm-v144-'+size+'.png'});
   assert.equal(await page.locator('[data-rw-step]').count(),0);
   await context.close();
   continue;
  }
  const step='[data-rw-step="kick:0"]', listen='[data-rw="listen"]';
  const cell=page.locator(step);
  await cell.waitFor();
  assert.equal(await cell.getAttribute('aria-pressed'),'false');
  const hit=await cell.evaluate(e=>{
   const b=e.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;
   return {width:b.width,height:b.height,y,hittable:!!document.elementFromPoint(x,y)?.closest('[data-rw-step]'),viewport:innerHeight,overflow:document.documentElement.scrollWidth-innerWidth};
  });
  assert.ok(hit.hittable&&hit.y>=0&&hit.y<hit.viewport&&hit.overflow<=1,JSON.stringify(hit));
  const starting=await project();
  await page.evaluate(()=>{
   const data={peak:0,pulses:0,pad:0,last:false,lastPad:false};
   const sample=()=>{
    const peak=window.__airHarpTest?.playbackPcm?.().masterPeak;
    if(Number.isFinite(peak))data.peak=Math.max(data.peak,peak);
    const on=!!document.querySelector('.rw-lane.is-sounding'),pad=!!document.querySelector('[data-rw-pad].is-sounding');
    if(on&&!data.last)data.pulses++;
    if(pad&&!data.lastPad)data.pad++;
    data.last=on;data.lastPad=pad;
    requestAnimationFrame(sample);
   };
   window.__rhythm145Data=data;requestAnimationFrame(sample);
  });
  await tap(step);
  await page.waitForFunction(sel=>document.querySelector(sel)?.getAttribute('aria-pressed')==='true',step);
  await page.waitForFunction(()=>window.__rhythm145Data.peak>.001,undefined,{timeout:10000});
  const edited=await project();
  assert.equal(edited.nodes.length,starting.nodes.length+1,'arming a step writes exactly one node to the live project');
  assert.deepEqual(edited.notes,starting.notes);
  assert.deepEqual(edited.clips,starting.clips);
  assert.deepEqual(edited.mix,starting.mix);
  await tap(step);
  await page.waitForFunction(sel=>document.querySelector(sel)?.getAttribute('aria-pressed')==='false',step);
  assert.deepEqual((await project()).nodes,starting.nodes);
  if(!mobile){
   await tap('#rl-undo');
   await page.waitForFunction(sel=>document.querySelector(sel)?.getAttribute('aria-pressed')==='true',step);
   assert.deepEqual((await project()).nodes,edited.nodes);
  }else await tap(step);
  const loop=await project();
  await tap('[data-rw-audition="kick"]');
  assert.deepEqual(await project(),loop,'instrument audition must not write to the project');
  const beforePlayPulses=await page.evaluate(()=>window.__rhythm145Data.pulses);
  await tap(listen);
  await page.waitForFunction(()=>document.querySelector('#rl-play')?.textContent.includes('暂停'));
  await page.waitForFunction(before=>window.__rhythm145Data.pulses>before,beforePlayPulses,{timeout:10000});
  await page.waitForFunction(()=>document.querySelector('[data-rw=clock]')?.textContent!=='01 : 01');
  const live=await page.waitForFunction(()=>{
   const active=document.querySelector('.rw-lane.is-sounding');
   return active&&document.querySelector('.rl-stage-canvas')?.toDataURL();
  },undefined,{timeout:12000});
  const image=await live.jsonValue();
  assert.match(image,/^data:image\/png;base64,/);
  const pixels=Buffer.from(image.split(',')[1],'base64');
  assert.ok(pixels.length>3000,'live stage has real non-empty pixels at the attack');
  await writeFile(out+'/rhythm-v145-live-'+size+'.png',pixels);
  await page.screenshot({path:out+'/rhythm-v145-'+size+'.png'});
  await tap(listen);
  await page.waitForFunction(()=>document.querySelector('#rl-play')?.textContent.includes('播放')&&!document.querySelector('.rw-lane.is-sounding'));
  assert.deepEqual(await project(),loop,'play and pause must not replace or bake the beat');
  if(!mobile){
   await tap('.rl-workspace-nav [data-workspace=performance]');
   await stage.waitFor({state:'hidden'});
   await tap('.rl-workspace-nav [data-workspace=studio]');
   await cell.waitFor();
   assert.deepEqual(await project(),loop);
  }
  if(mobile){
   // Pause on the second bar, then edit exactly the bar the user just heard.
   await tap('[data-rw=demo]');
   await page.waitForFunction(()=>document.querySelector('[data-rw=beatBar]')?.textContent==='1 / 8');
   const demo=await project();
   await tap(listen);
   await page.waitForFunction(()=>document.querySelector('[data-rw=beatBar]')?.textContent==='2 / 8');
   await tap(listen);
   await page.waitForFunction(listenSelector=>document.querySelector(listenSelector)?.getAttribute('aria-pressed')==='false'&&
    document.querySelector('[data-rw=beatBar]')?.textContent==='2 / 8',listen);
   await tap(step);
   const changed=await project();
   assert.equal(changed.nodes.length,demo.nodes.length);
   const changes=changed.nodes.filter((node,i)=>JSON.stringify(node)!==JSON.stringify(demo.nodes[i]));
   assert.equal(changes.length,1);
   assert.equal(changes[0].bar,1,'an edit after pausing on bar 2 must stay on bar 2');
   await tap('#rl-stop');
   await page.waitForFunction(()=>document.querySelector('[data-rw=beatBar]')?.textContent==='1 / 8');
  }
  assert.deepEqual(capture,[]);assert.deepEqual(errors,[]);
  const observed=await page.evaluate(()=>window.__rhythm145Data);
  metrics.push({size,hit,peak:observed.peak,pulseTransitions:observed.pulses,padTransitions:observed.pad});
  await context.close();
 }
 if(!baseline){
  await writeFile(out+'/rhythm-playground-v145.json',JSON.stringify({browser:browser.version(),metrics},null,2));
  console.log('Verified browser master PCM, live-edit hit toggling, undo, non-destructive audition, transport and real lane feedback.');
 }
}finally{await browser.close();}
