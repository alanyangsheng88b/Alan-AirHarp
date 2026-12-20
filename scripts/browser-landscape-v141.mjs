import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';
import {useProductionFixture} from './qa-production-fixture.mjs';
const base=new URL(process.env.AIRHARP_BASE_URL??'http://127.0.0.1:4173/');
const inspect=process.env.AIRHARP_MEASURE_ONLY==='1';
for(const flavor of (process.env.AIRHARP_ENGINES??'chromium,webkit').split(',')){
 const browser=flavor==='webkit'?await webkit.launch():await chromium.launch(softwareCompositor());
 try{
  for(const [width,height] of [[844,390],[568,320],[390,844]]){
   const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1});
   await useProductionFixture(context,base);
   for(const [route,stage] of [['rhythm','.rhythm-lab[data-workspace=studio] .rl-stage-canvas'],['visual','.vd-monitor .vj-screen']]){
    const page=await context.newPage(),errors=[],capture=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await page.exposeFunction('observeCapture',x=>capture.push(x));
    await page.addInitScript(()=>Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async x=>{await window.observeCapture(x);throw new DOMException('Not requested','NotAllowedError');}}));
    const url=new URL(base);url.searchParams.set('studio',route);
    await page.goto(url.href,{waitUntil:'domcontentloaded'});
    await page.locator(stage).waitFor({timeout:15000});
    const g=await page.evaluate(({stage,route})=>{
     const box=s=>document.querySelector(s)?.getBoundingClientRect().toJSON();
     const b=box(stage), nav=box('.studio-nav');
     const fold=route==='rhythm'?(box('.rl-transport')?.top??innerHeight):innerHeight;
     const ub=Math.max(0,Math.min(innerHeight,fold,b.bottom)-Math.max(0,b.top));
     const work=document.elementFromPoint(b.left+b.width*.59,b.top+Math.min(ub/2,50));
     return {top:Math.round(b.top),bottom:Math.round(b.bottom),width:Math.round(b.width),effective:Math.round(ub),navWidth:Math.round(nav.width),navRight:Math.round(nav.right),stageLeft:Math.round(b.left),transport:Math.round(fold),hit:!!work?.closest(stage),overflow:document.documentElement.scrollWidth-innerWidth,scroll:scrollY};
    },{stage,route});
    console.log(JSON.stringify({flavor,viewportWidth:width,viewportHeight:height,route,...g}));
    if(!inspect&&width>height){
     assert.equal(g.scroll,0,'no forced scrolling');
     assert.ok(g.navRight<=g.stageLeft,'side navigation must not stack above');
     assert.ok(g.top<=150,'first work surface starts early');
     assert.ok(g.effective>=(height===320?116:168),'usable stage above viewport/transport');
     assert.equal(g.hit,true,'first-screen work surface accepts direct touch');
     if(route==='visual')assert.ok(g.bottom<=height+2,'all the rendered canvas fits above the fold');
     const selector=route==='rhythm'?'#rl-play':'#vd-audition';
     const play=page.locator(selector);
     const tapVisible=async()=>{
      const b=await play.evaluate(node=>{
       const r=node.getBoundingClientRect(),x=Math.round(r.left+r.width/2),y=Math.round(r.top+r.height/2);
       return {x,y,hittable:!!node.contains(document.elementFromPoint(x,y))&&(y>=0&&y<innerHeight)};
      });
      assert.equal(b.hittable,true,route+' transport must be a real first-screen touch target '+JSON.stringify(b));
      await page.touchscreen.tap(b.x,b.y);
     };
     const playing=want=>page.waitForFunction(({selector,route,want})=>{
      const el=document.querySelector(selector);
      return el&&(route==='visual'?el.getAttribute('aria-pressed')==='true':!el.textContent.includes('播放'))===want;
     },{selector,route,want},{timeout:12000});
     await tapVisible();await playing(true);
     await tapVisible();await playing(false);
    }
    if(!inspect){
     assert.ok(g.overflow<=1,'no document-level overflow');
     assert.deepEqual(capture,[]);
     assert.deepEqual(errors,[]);
    }
    await page.close();
   }
   await context.close();
  }
 }finally{await browser.close();}
}
