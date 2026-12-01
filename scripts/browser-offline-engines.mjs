import {chromium,webkit} from 'playwright';import assert from 'node:assert/strict';import fs from 'node:fs';
const report={};
for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
 const browser=await engine.launch({headless:true,...(name==='chromium'?{args:['--autoplay-policy=no-user-gesture-required','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{})});
 try{const page=await browser.newPage({viewport:{width:1280,height:900}});await page.goto('http://127.0.0.1:4173/?smoke=1');await page.waitForFunction(()=>Boolean(window.__airHarpTest?.offlineProbe));report[name]={};try{const mix=await page.evaluate(()=>window.__airHarpTest.offlineMixProbe());assert.ok(mix.peak>100&&mix.tail>0,'master or sends silent');assert.equal(mix.frames,308700);assert.equal(mix.rate,44100);assert.equal(mix.channels,2);console.log(name+' offline master '+JSON.stringify(mix));}catch(e){report[name].master={error:String(e)};}
 for(const type of ['superwave','pad','analog','karplus','wavetable','physical','drum']){
  try{const result=await page.evaluate(t=>window.__airHarpTest.offlineProbe(t),type);report[name][type]=result;assert.ok(result.peak>200,type+' silent');assert.ok(result.before<8,type+' starts before schedule');assert.equal(result.rate,48000);assert.equal(result.bits,24);assert.equal(result.channels,2);assert.equal(result.frames,336000);}
  catch(e){report[name][type]={error:String(e)};}
 }
 }finally{await browser.close();fs.mkdirSync('screenshots',{recursive:true});fs.writeFileSync('screenshots/offline-engine-report.json',JSON.stringify(report,null,2));}
}
console.log(JSON.stringify(report,null,2));assert.ok(Object.values(report).every(r=>Object.keys(r).length===7&&Object.values(r).every(v=>!v.error)),'Offline engine compatibility failed; inspect report');
