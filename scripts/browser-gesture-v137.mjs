// npm run build; npm run preview; node --experimental-strip-types scripts/browser-gesture-v137.mjs
// Controlled permission outcomes + real local camera-like CanvasCaptureMediaStreamTrack.
// No device access, fake audio, injected notes or production test hooks.
import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {readPianoMidi, writePianoMidi} from '../src/piano-model.ts';
import {softwareCompositor} from './qa-software-compositor.mjs';

const address = new URL(process.env.AIRHARP_BASE_URL ?? 'http://127.0.0.1:4173/');
address.searchParams.set('studio','piano');
const dir = process.env.AIRHARP_EVIDENCE ?? 'screenshots';
await mkdir(dir,{recursive:true});
const browser = await chromium.launch(softwareCompositor());
const report = {
  browser:browser.version(), steps:[], errors:[],
  limitation:'Synthetic media permission and WebGL failure. DOM latency is not hardware or audio latency.'
};
const mark = step => {report.steps.push(step);console.log('[v137]',step);};

async function openPiano(fallback=false) {
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  page.on('pageerror',e=>report.errors.push(e.message));
  await page.addInitScript(fallback=>{
    if (fallback) {
      const getContext=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args) {
        if(this.id==='vj-canvas' && type==='webgl2') return null;
        return getContext.call(this,type,...args);
      };
    }
    // Resolve the exact same outstanding request *after* cancellation. A
    // leaked stream cannot pass simply because the UI changed back to "off".
    const probe=window.__permissionProbe={requests:[], pending:[], stopped:[], lightMs:[]};
    const getUserMedia=constraints=>new Promise((resolve,reject)=>{
      probe.requests.push(constraints);probe.pending.push({resolve,reject});
    });
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:getUserMedia});
    probe.settle=async deny=>{
      const pending=probe.pending.shift();
      if(!pending)throw Error('No permission request');
      if(deny) {
        pending.reject(new DOMException('Denied by test fixture','NotAllowedError'));
        return;
      }
      const canvas=document.createElement('canvas');
      const stream=canvas.captureStream(10);
      stream.addTrack(stream.getVideoTracks()[0].clone());
      const tracks=stream.getTracks();
      pending.resolve(stream);
      await new Promise(resolve=>setTimeout(resolve,0));
      const states=tracks.map(track=>track.readyState);
      probe.stopped.push(states);
      return {states,attached:!!document.querySelector('#camera').srcObject};
    };
    // Timestamp an actual trusted key event and its keycap's DOM mutation on
    // the same performance clock, independent of the Playwright round-trip.
    document.addEventListener('keydown',event=>{
      if(!event.isTrusted||event.code!=='KeyA')return;
      const start=performance.now(), key=document.querySelector('.piano-keys [data-midi="60"]');
      const observer=new MutationObserver(()=>{
        if(key.classList.contains('on')) {
          probe.lightMs.push(performance.now()-start);observer.disconnect();
        }
      });
      observer.observe(key,{attributes:true,attributeFilter:['class']});
    },true);
  },fallback);
  await page.goto(address.href,{waitUntil:'domcontentloaded'});
  await page.locator('.piano-studio').waitFor({state:'visible'});
  return page;
}
const control=(page,k)=>page.locator('.piano-studio [data-p="'+k+'"]');
const state=(page,name)=>page.locator('.piano-studio[data-camera-state="'+name+'"]').waitFor({state:'visible'});
const calls=page=>page.evaluate(()=>window.__permissionProbe.requests);
async function playA(page) {
  await page.keyboard.down('a');
  const pressed=page.locator('.piano-keys [data-midi="60"].on');
  try {
    await pressed.waitFor({state:'attached'});
    assert.equal(await page.locator('.piano-keys .on').count(),1);
  } finally {await page.keyboard.up('a');}
  await page.waitForFunction(()=>!document.querySelector('.piano-keys .on'));
}
async function lateStream(page) {
  const late=await page.evaluate(()=>window.__permissionProbe.settle(false));
  assert.deepEqual(late,{states:['ended','ended'],attached:false},'Every late track must stop before attachment');
}
async function checkCamera(page) {
  const pick=name=>control(page,name);
  assert.equal(await pick('input-status').getAttribute('aria-live'),'polite');
  await pick('input-touch').click();
  await pick('input-keyboard').click();
  await state(page,'off');
  await playA(page);
  assert.deepEqual(await calls(page),[]);
  mark('Manual input works without requesting camera access');
  await pick('camera-quick').click();
  await state(page,'starting');
  await pick('input-touch').click();
  await state(page,'off');
  await lateStream(page);
  assert.equal(await pick('input-touch').getAttribute('aria-pressed'),'true');
  assert.equal(await pick('gesture').isChecked(),false);
  mark('Switching to touch cancels capture and disposes both late tracks');
  await pick('camera-quick').click();
  await state(page,'starting');
  await page.locator('#vj-close').click();
  await page.locator('.piano-studio').waitFor({state:'hidden'});
  await lateStream(page);
  await page.locator('a[data-studio="piano"]').click();
  await state(page,'off');
  mark('Leaving before permission is granted prevents capture on return');
  await pick('camera-quick').click();
  await state(page,'starting');
  await page.evaluate(()=>window.__permissionProbe.settle(true));
  await state(page,'error');
  assert.equal(await pick('gesture').isChecked(),false);
  assert.match(await pick('input-status').textContent(),/摄像头/);
  await pick('input-keyboard').click();
  await playA(page);
  const requests=await calls(page);
  assert.equal(requests.length,3);
  assert.ok(requests.every(r=>r.video && r.audio===false),'Video requests must never ask for a microphone');
  report.keydownToLitDomMs=await page.evaluate(()=>window.__permissionProbe.lightMs);
  assert.equal(report.keydownToLitDomMs.length,2);
  mark('Permission denial is visible and notes still respond without a retry');
}
async function checkMidi(page) {
  const pick=name=>control(page,name);
  const score=[
    {midi:48,at:.19,duration:.4,velocity:.8,hand:'left'},
    {midi:64,at:.32,duration:.6,velocity:.7,hand:'right'}
  ];
  const midi=writePianoMidi(score);
  if(!await pick('hand').isVisible())await pick('drawer').click();
  await pick('hand').selectOption('right');
  if(!await page.locator('.piano-drawer-close').isVisible())await pick('drawer').click();
  const fileTools=page.locator('.piano-extra').filter({has:page.locator('[data-p=midi]')});
  if(!await pick('midi').isVisible())await fileTools.locator(':scope > summary').click();
  await pick('file').setInputFiles({name:'both-hands.mid',mimeType:'audio/midi',buffer:Buffer.from(midi)});
  await page.waitForFunction(()=>document.querySelector('[data-p=status]').textContent.includes('已导入 2'));
  await page.locator('.piano-score-edit > summary').click();
  await pick('transpose').fill('1');
  await pick('quantize').selectOption('125');
  const download=async()=>{
    const [file]=await Promise.all([page.waitForEvent('download'),pick('midi').click()]);
    const bytes=await readFile(await file.path());
    assert.equal(bytes.toString('ascii',0,4),'MThd');
    return readPianoMidi(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  };
  await pick('score-apply').click();
  assert.match(await pick('score-edit-status').textContent(),/已更新/);
  const changed=await download();
  assert.deepEqual(changed.map(n=>n.midi),[48,65]);
  assert.ok(Math.abs(changed[0].at-score[0].at)<.002 && Math.abs(changed[1].at-.375)<.002);
  await pick('score-undo').click();
  assert.match(await pick('score-edit-status').textContent(),/已撤销/);
  const restored=await download();
  assert.deepEqual(restored,readPianoMidi(midi.buffer.slice(midi.byteOffset,midi.byteOffset+midi.byteLength)));
  report.score={changed,restored};
  mark('Right-hand-only transpose and quantization, MIDI download, undo and re-export');
}

try{
  const page=await openPiano();
  await checkCamera(page);
  await checkMidi(page);
  await page.close();
  const fallback=await openPiano(true);
  await fallback.locator('.vj-studio[data-piano-render="2d"]').waitFor({state:'visible'});
  await playA(fallback);
  assert.deepEqual(await calls(fallback),[]);
  mark('A note still lights and releases with VJ WebGL2 unavailable');
  await fallback.screenshot({path:dir+'/v137-2d.png',scale:'css'});
  assert.deepEqual(report.errors,[]);
  report.passed=true;
}finally{
  await browser.close();
  await writeFile(dir+'/gesture-v137.json',JSON.stringify(report,null,2)+'\n');
}
