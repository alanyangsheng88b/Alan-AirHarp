// Engage real pointer events; measure native analyser PCM poll, not acoustic latency.
import { chromium } from 'playwright';
import { useProductionFixture } from './qa-production-fixture.mjs';
import { readFileSync } from 'node:fs';
const fold=process.env.AIRHARP_TEST_DIST;
if(!fold)throw new Error('AIRHARP_TEST_DIST is required');
const build=JSON.parse(readFileSync(fold+'/build-info.json','utf8'));
const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const c=await b.newContext({viewport:{width:1440,height:950}});const url='http://127.0.0.1:4173/?studio=gesture&smoke=1';await useProductionFixture(c,url);const p=await c.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(url,{waitUntil:'domcontentloaded'});await p.locator('#start-button').click();await p.waitForFunction(()=>document.querySelector('#start-button').textContent.includes('已启动'));
 await p.locator('#reset-strings').click();
 const {z}=await p.evaluate(()=>{const s=window.__airHarpTest.fullProject().external.strings[0];const r=document.querySelector('#stage-wrap').getBoundingClientRect();return {a:s.a,z:{x:r.x+(s.a.x+s.b.x)/2*r.width,y:r.y+(s.a.y+s.b.y)/2*r.height}}});
 const coordElement=await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id,z);
 if(coordElement!=='stage-wrap')throw Error('The actual click will be occluded by '+coordElement);
 await p.evaluate(()=>{const stage=document.querySelector('#stage-wrap');stage.addEventListener('pointerup',()=>{const t=performance.now(),arr=[];window.__latency={t,arr};const timer=setInterval(()=>{const x=window.__airHarpTest.playbackPcm();arr.push([performance.now()-t,x.masterPeak]);if(performance.now()-t>320)clearInterval(timer);},5);},true);});
 const result={};
 for(const [engine,name] of [['physical','Physical String'],['superwave','Superwave']]){
   if(engine!=='physical')await p.locator('#engine').evaluate((el,e)=>{el.value=e;el.dispatchEvent(new Event('change',{bubbles:true}));},engine);
   await p.waitForFunction(n=>document.querySelector('#engine-note').textContent.includes(n)&&!window.__airHarpTest.soundState().switching,name);
   const samples=[];
   for(let i=0;i<5;i++){
     await p.waitForTimeout(1900);
     const before=await p.evaluate(()=>window.__airHarpTest.playbackPcm().masterPeak);
     await p.mouse.click(z.x,z.y);await p.waitForTimeout(390);
     const hit=await p.evaluate(()=>window.__latency?.arr.find(v=>v[1]>.003));
     samples.push({before,observed:hit??null});
   }
   result[engine]=samples;
 }
 console.log(JSON.stringify({scope:'Chromium exact master PCM polling, native pointerup; not speaker or render-frame sample timing',engine:b.version(),build,coord:z,coordElement,result,errors}));
}finally{await b.close();}
