import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';

const url=new URL(process.env.AIRHARP_BASE_URL || 'http://127.0.0.1:4173/');
const dir=process.env.AIRHARP_EVIDENCE??'screenshots';
await mkdir(dir,{recursive:true});
const defaultModes={gesture:'#light-canvas',piano:'.piano-keys',rhythm:'.rl-stage-canvas',sound:'.studio-sound-host .sd-body',visual:'.vj-screen #vj-canvas'};
const takeShots=process.env.AIRHARP_SKIP_SCREENSHOTS!=='1';
const flavors=(process.env.AIRHARP_ENGINES??'chromium,webkit').split(',');
for(const name of flavors){
 const browser=name==='webkit'?await webkit.launch():await chromium.launch(softwareCompositor());
 try{
  const cases=name==='webkit'?[{width:390,height:844},{width:844,height:390}]:[{width:1440,height:960}];
  for(const viewport of cases){
   const mobile=viewport.width<900;
   const context=await browser.newContext({viewport,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1});
   for(const [studio,stage] of Object.entries(defaultModes)){
    const page=await context.newPage(), errors=[], media=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await page.exposeFunction('reportCapture',x=>media.push(x));
    await page.addInitScript(()=>Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async x=>{await window.reportCapture(x);throw new DOMException('QA disabled capture','NotAllowedError');}}));
    url.searchParams.set('studio',studio);
    await page.goto(url.href,{waitUntil:'domcontentloaded'});
    await page.locator(stage).waitFor();
    assert.equal(await page.locator('.studio-nav [data-studio="'+studio+'"]').getAttribute('aria-current'),'page');
    if(!mobile){
     if(studio==='gesture'){
      if(await page.locator('#first-play-skip').isVisible())await page.locator('#first-play-skip').click();
      await page.getByRole('button',{name:'试弹八条光弦，无需摄像头',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('#stage-wrap')?.getAttribute('data-empty-strings')==='false');
     }else if(studio==='piano'){
      await page.locator('[data-p=play]').click();
      await page.locator('.piano-keys .on').first().waitFor({state:'attached'});
     }else if(studio==='rhythm'&&await page.locator('[data-rw=demo]').first().isVisible()){
      await page.locator('[data-rw=demo]').first().click();
      await page.locator('#rl-play').click();
     }
    }
    const state=await page.evaluate(()=>{
     window.scrollTo({top:0,behavior:'instant'});
     return {width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth};
    });
    assert.ok(state.scroll-state.width<=2,studio+' horizontal overflow '+JSON.stringify(state));
    assert.deepEqual(errors,[]);assert.deepEqual(media,[]);
    if(takeShots&&(!mobile||viewport.height>viewport.width))
     await page.screenshot({path:dir+'/airharp140-'+name+'-'+studio+'.png',scale:'css'});
    console.log(name+' '+viewport.width+'×'+viewport.height+' '+studio+' real UI visible; no capture/overflow/page errors');
    await page.close();
   }
   await context.close();
  }
 }finally{await browser.close();}
}
