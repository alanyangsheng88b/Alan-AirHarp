import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {useProductionFixture} from './qa-production-fixture.mjs';
import {softwareCompositor} from './qa-software-compositor.mjs';
const kind=process.env.HARP_TEST_BROWSER==='webkit'?'webkit':'chromium';
const browser=kind==='chromium'?await chromium.launch(softwareCompositor()):await webkit.launch({headless:true,executablePath:process.env.WEBKIT_PATH});
try {
 const ctx=await browser.newContext({viewport:{width:1440,height:920}});
 const url='http://127.0.0.1:4173/?studio=gesture&smoke=1&realtime=diag';
 await useProductionFixture(ctx,url);
 const p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});await p.goto(url,{waitUntil:'domcontentloaded'});
 await p.locator('#start-button').click();await p.waitForFunction(()=>window.__airHarpTest.soundState().ready&&window.__airHarpTest.soundState().audio==='running');
 const data=[];
 for(const [count,reverse,mode] of [[6,false,'quality'],[12,true,'balanced'],[24,false,'fast']]){
  await p.locator('#harp-realtime-mode').evaluate((e,value)=>{e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}));},mode);
  const row=await p.evaluate(([n,r])=>window.__airHarpTest.probePhysicalSweep(n,r),[count,reverse]);
  const matches=row.fingers.filter(x=>x.acceptedIds.length===count).at(-1);
  assert.deepEqual(matches?.referenceIds,row.orderedExpected);assert.deepEqual(matches?.acceptedIds,row.orderedExpected);
  const events=row.notes.filter(n=>n.sweepId===matches.sweepId);
  assert.equal(events.length,count);
  assert.ok(events.every(n=>n.stage==='excited'&&Number.isFinite(n.frame)&&Number.isFinite(n.scheduled)));
  for(let i=1;i<events.length;i++)assert.ok(events[i].frame>=events[i-1].frame,'AudioWorklet preserves ordering');
  assert.ok(events.at(-1).scheduled-events[0].scheduled<=.010001);
  assert.ok(row.peak>.001&&row.peak<=1.001);assert.equal(row.fps.cameraExposureSampling,null);
  data.push({count,mode,reverse,notes:events,pcmPeak:row.peak,stats:row.distributions});
 }
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({scope:'synthetic landmarks through production collision; independent native Worklet onsets plus master PCM threshold; no camera or speaker claims',engine:kind,version:browser.version(),data}));
}finally{await browser.close()}
