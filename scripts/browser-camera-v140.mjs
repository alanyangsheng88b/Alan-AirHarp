// Run with Playwright installed: node scripts/browser-camera-v140.mjs
// Chromium UI integration. The permission dialog and landmark detector are
// fixtures; Web Audio, app controls, video element and canvas stream are real.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {softwareCompositor} from './qa-software-compositor.mjs';

const service=await createServer({server:{host:'127.0.0.1',port:0}});
let browser;
try {
  await service.listen();
  browser=await chromium.launch(softwareCompositor());
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const pending=[], requests=[];
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:opts=>new Promise((resolve,reject)=>{
      requests.push(opts);pending.push({resolve,reject});
    })});
    window.probe={
      requests, n:0, denied(){pending.shift().reject(new DOMException('Expected test denial','NotAllowedError'));},
      grant(){
        const canvas=document.createElement('canvas');
        canvas.width=320;canvas.height=180;
        const g=canvas.getContext('2d');
        const stream=canvas.captureStream(15);
        this.track=stream.getVideoTracks()[0];
        const id=setInterval(()=>{
          if(this.track.readyState==='ended'){clearInterval(id);return;}
          g.fillStyle='#324961';g.fillRect(0,0,320,180);
        },65);
        pending.shift().resolve(stream);
      },
    };
  });
  const evidence=process.env.AIRHARP_EVIDENCE;
  if(evidence)await mkdir(evidence,{recursive:true});
  const snap=async name=>{if(evidence)await page.screenshot({path:evidence+'/gesture-'+name+'.png'});};
  const open=async()=>{
    await page.goto(service.resolvedUrls.local[0]+'?studio=gesture',{waitUntil:'domcontentloaded'});
    await page.locator('.studio-camera').waitFor({state:'visible'});
  };
  const click=id=>page.locator(id).click();
  const state=phase=>page.locator('.shell[data-camera-phase="'+phase+'"]').waitFor({state:'attached'});
  const requests=()=>page.evaluate(()=>window.probe.requests);
  const waitForStrings=()=>page.waitForFunction(()=>document.getElementById('strings').textContent==='8');
  await open();
  await state('off');
  assert.deepEqual(await requests(),[]);
  await snap('off');
  await click('.studio-camera');
  await state('permission');
  await page.waitForFunction(()=>document.getElementById('start-button').textContent.includes('声音已启动'));
  assert.equal((await requests()).length,1);
  await click('.studio-empty-starter');
  await waitForStrings();
  await state('permission');
  await click('.studio-camera');
  await state('off');
  await page.evaluate(()=>window.probe.grant());
  await page.waitForFunction(()=>window.probe.track.readyState==='ended');
  assert.equal(await page.evaluate(()=>!!document.getElementById('camera').srcObject),false);
  console.log('Pending permission did not block the eight-string preset. Cancellation stopped late capture.');

  await click('.studio-camera');
  await state('permission');
  await page.evaluate(()=>window.probe.denied());
  await state('error');
  assert.match(await page.locator('.camera-stage-notice').innerText(),/允许摄像头/);
  await snap('denied');
  await click('#clear-strings');
  await click('.studio-empty-starter');
  await waitForStrings();
  const calls=await requests();
  assert.equal(calls.length,2);
  assert.ok(calls.every(c=>c.video && c.audio===false));
  console.log('Denied permission is actionable. Manual playback never requested the camera or microphone.');

  // Test-only model injection in the Vite dev server. No production hooks.
  await page.evaluate(async()=>{
    const {HandTracker}=await import('/src/hand-tracking.ts');
    HandTracker.prototype.init=function(){
      return new Promise(resolve=>{window.probe.ready=resolve;});
    };
    HandTracker.prototype.detect=function(_,timestampMs){
      const hands=Array.from({length:window.probe.n},(_,k)=>({
        hand:k?'right':'left',score:.96,
        landmarks:Array.from({length:21},(_,i)=>({x:.22+.4*k+(i%5)*.03,y:.68-Math.floor(i/5)*.065,z:0,visibility:1})),
      }));
      return {hands,timestampMs};
    };
  });
  await click('#camera-button');
  await page.evaluate(()=>window.probe.grant());
  await state('model');
  await page.evaluate(()=>window.probe.ready());
  await state('live');
  await page.locator('.gesture-preview').waitFor({state:'visible'});
  for (const n of [0,1,2]) {
    await page.evaluate(n=>window.probe.n=n,n);
    await page.waitForFunction(n=>document.querySelector('.shell').dataset.cameraPoints===String(21*n),n);
  }
  assert.match(await page.locator('.gesture-camera-card strong').innerText(),/42/);
  assert.equal(await page.locator('.gesture-preview').evaluate(c=>c.getContext('2d').getImageData(10,10,1,1).data[3]),255);
  await snap('live');
  await click('#camera-toggle');
  await page.locator('.gesture-preview').waitFor({state:'hidden'});
  assert.equal(await page.locator('.gesture-preview').evaluate(c=>c.getContext('2d').getImageData(10,10,1,1).data[3]),0);
  await click('.studio-camera');
  await state('off');
  assert.equal(await page.evaluate(()=>window.probe.track.readyState),'ended');
  assert.equal(await page.locator('.shell').getAttribute('data-camera-points'),'0');
  console.log('Simulated video and landmark detector: 0 → 21 → 42 points. Hide clears preview, stop releases capture.');

  const source=page.locator('#global-vj-background'), vj=page.locator('#global-vj-enabled');
  await source.selectOption('camera');
  await state('permission');
  await page.evaluate(()=>window.probe.denied());
  await state('error');
  assert.equal(await source.inputValue(),'camera');
  const beforeVj=await requests();
  await vj.check();
  assert.equal(await source.inputValue(),'vj');
  await vj.uncheck();
  assert.equal(await source.inputValue(),'camera');
  assert.equal(await page.locator('#stage-wrap').getAttribute('data-background-source'),'camera');
  assert.deepEqual(await requests(),beforeVj,'restoring the preference is not a camera opt-in');
  assert.equal(await page.evaluate(()=>!!document.querySelector('#camera').srcObject),false);
  console.log('After denial, VJ restores the selected camera preference without reconnecting or prompting.');

  await page.setViewportSize({width:390,height:844});
  await open();
  await click('#start-button');
  await page.waitForFunction(()=>document.getElementById('start-button').textContent.includes('声音已启动'));
  assert.deepEqual(await requests(),[]);
  await click('.studio-camera');
  await page.evaluate(()=>window.probe.denied());
  await state('error');
  await snap('mobile-error');
  for(const [width,height] of [[390,844],[844,390]]){
    await page.setViewportSize({width,height});
    assert.ok(await page.locator('.camera-stage-notice').isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }
  assert.deepEqual(errors,[]);
  console.log(browser.version(),'Desktop and emulated phone width checks, not hardware recognition / latency.');
} finally {
  await browser?.close();
  await service.close();
}
