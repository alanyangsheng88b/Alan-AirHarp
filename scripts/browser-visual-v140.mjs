// Production preview. Real pointer/touch interactions and WebGL rendering;
// software compositor and emulated viewport sizes are NOT real device QA.
import {chromium} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const address=new URL(process.env.AIRHARP_BASE_URL??'http://127.0.0.1:4173/');
address.search='?studio=visual';
const dir=process.env.AIRHARP_EVIDENCE??'screenshots';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch(softwareCompositor());
try{
  for(const touch of [false,true]){
    const page=await browser.newPage(touch
      ?{viewport:{width:390,height:844},isMobile:true,hasTouch:true}
      :{viewport:{width:1440,height:940}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error'&&/Shader Error|GL_INVALID|compilation/i.test(m.text()))errors.push(m.text());});
    const click=sel=>touch?page.locator(sel).tap():page.locator(sel).click();
    const check=async name=>{
      const layout=await page.evaluate(()=>{
        const box=sel=>document.querySelector(sel).getBoundingClientRect();
        return {window:innerWidth,root:document.documentElement.scrollWidth,width:box('#vj-canvas').width,height:box('#vj-canvas').height,
          left:box('.vd-inspector').left,right:box('#vj-canvas').right};
      });
      assert.ok(layout.root<=layout.window+2,JSON.stringify(layout));
      assert.ok(layout.width>=260&&layout.height>=138,JSON.stringify(layout));
      if(name!=='portrait')assert.ok(layout.left>=layout.right,JSON.stringify(layout));
      await page.screenshot({path:dir+'/vj-'+name+'.png'});
      console.log(name,layout);
    };
    await page.goto(address.href,{waitUntil:'domcontentloaded'});
    await page.locator('.vd-grid #vj-canvas').waitFor({state:'visible'});
    await page.waitForFunction(()=>document.querySelector('#vj-name')?.textContent==='晶体爆裂'&&document.querySelector('#vj-fps').textContent!=='— FPS');
    assert.equal(await page.locator('.vj-look-card').count(),6);
    assert.equal(await page.locator('#vj-scene option').count(),21);
    assert.equal(await page.locator('.vj-look-card[aria-pressed=true]').getAttribute('data-scene-id'),'crystal');
    if(touch){
      await check('portrait');
      await page.setViewportSize({width:844,height:390});
      await page.waitForFunction(()=>document.querySelector('.vd-inspector').getBoundingClientRect().left>200);
      await check('landscape');
    }else await check('desktop');
    await click('.vj-look-card[data-scene-id="ocean"]');
    await page.waitForFunction(()=>document.querySelector('#vj-name').textContent==='音乐海洋');
    await click('[data-vd-tab=light]');
    const old=await page.locator('#vj-vignette').inputValue();
    await page.locator('#vj-vignette').press('ArrowRight');
    assert.notEqual(await page.locator('#vj-vignette').inputValue(),old);
    await click('[data-vd-tab=lens]');
    await click('[data-view="1"]');
    assert.equal(await page.locator('#vj-orbit').isChecked(),false);
    await click('[data-view="2"]');
    assert.equal(await page.locator('#vj-orbit').isChecked(),true);
    await click('[data-vd-tab=direct]');
    await click('#vj-auto');
    assert.equal(await page.locator('#vj-auto').isChecked(),true);
    await click('#vj-auto');
    if(!touch){
      await click('#vd-audition');
      await page.waitForFunction(()=>document.querySelector('#vd-audition')?.getAttribute('aria-pressed')==='true');
      await click('#vd-audition');
      await page.waitForFunction(()=>document.querySelector('#vd-audition')?.getAttribute('aria-pressed')==='false');
      await click('.studio-nav a[data-studio=piano]');
      await page.locator('.vj-studio.piano-active').waitFor({state:'visible'});
      assert.equal(await page.locator('.vd-grid').count(),0);
      await click('.studio-nav a[data-studio=visual]');
      await page.locator('.vd-grid #vj-canvas').waitFor({state:'visible'});
      await page.waitForFunction(()=>document.querySelector('#vj-name').textContent==='音乐海洋');
      assert.equal(await page.locator('#vj-scene').count(),1);
      assert.notEqual(await page.locator('#vj-vignette').inputValue(),old);
    }
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('PASS visual desk and renderer continuity',browser.version());
}finally{await browser.close();}
