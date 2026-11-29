import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
try{
 const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:4173/?smoke=1');
 await page.locator('#stage-wrap').waitFor({state:'visible'});
 const state=()=>page.evaluate(()=>window.__airHarpTest.ballState());
 assert.equal((await page.evaluate(()=>window.__airHarpTest.fullProject())).external.strings.length,0,'blank initial stage');
 await page.locator('#mode-ball').click();
 await page.locator('#ball-add').click();
 assert.equal((await state()).emitters.emitters.length,2);
 await page.locator('#ball-mode').selectOption('manual');
 await page.locator('#ball-angle').evaluate(e=>{e.value='0';e.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.locator('#ball-speed').evaluate(e=>{e.value='100';e.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.locator('#ball-pause').click();
 await page.locator('#ball-launch').click();
 let s=await state();assert.equal(s.balls.length,1);assert.equal(s.balls[0].v.x,1);
 assert.deepEqual(s.balls[0].p,s.emitters.emitters[1].p);
 await page.locator('#ball-clear').click();assert.equal((await state()).balls.length,0);
 await page.locator('#ball-remove').click();assert.equal((await state()).emitters.emitters.length,1);
 await page.locator('#ball-pause').click();
 await page.locator('#ball-mode').selectOption('beat');
 await page.waitForFunction(()=>window.__airHarpTest.ballState().balls.length>0,{},{timeout:15000});
 await page.locator('#ball-mode').selectOption('manual');
 await page.locator('#ball-clear').click();
 await page.locator('#mode-harp').click();
 assert.equal((await page.evaluate(()=>window.__airHarpTest.fullProject())).external.strings.length,0);
 await page.locator('#mode-rhythm').click();assert.equal(await page.locator('.rl-advanced').evaluate(e=>e.open),false);await page.locator('#rl-addnote').click();const pitch=Number(await page.locator('#rl-pitch').inputValue());await page.locator('[data-rl-step=pitch]').last().click();assert.equal(Number(await page.locator('#rl-pitch').inputValue()),Math.min(84,pitch+1));await page.locator('#mode-harp').click();
 const meter=page.locator('[data-av-meter]'),chart=page.locator('.av-charts');const before=await chart.boundingBox();const previous=await meter.textContent();await meter.evaluate(e=>e.textContent='单音估算 '+('超长实时分析数据 '.repeat(50)));const after=await chart.boundingBox();assert.ok(before&&after&&Math.abs(before.y-after.y)<1,'live meter must not move charts');await meter.evaluate((e,v)=>e.textContent=v,previous);assert.ok(await page.locator('[data-quick=cutoff]').locator('..').locator('svg path').getAttribute('d'));await page.locator('[data-v16-preset=Pluck]').click();const patch=()=>page.evaluate(()=>window.__airHarpTest.soundState().patch);
 const envelope=page.locator('[data-graph=adsr]');await envelope.scrollIntoViewIfNeeded();const rect=await envelope.boundingBox();assert.ok(rect);const initial=await patch();await page.mouse.move(rect.x+rect.width*(.08+.21*initial.attack/2),rect.y+rect.height*.12);await page.mouse.down();await page.mouse.move(rect.x+rect.width*.20,rect.y+rect.height*.12,{steps:5});await page.mouse.up();assert.ok((await patch()).attack>initial.attack+.1);
 const xy=page.locator('[data-graph=xy]');await xy.scrollIntoViewIfNeeded();await xy.click({position:{x:Math.floor((await xy.boundingBox()).width*.75),y:Math.floor((await xy.boundingBox()).height*.2)}});const changed=await patch();assert.ok(changed.cutoff>1000&&changed.wet>.6&&changed.delayOn);
 let pianoPeak=0;
  for(let attempt=0;attempt<3&&pianoPeak<=1e-5;attempt++){
   // Poll during the transient; do not rely on a single post-click analyser sample.
   await page.evaluate(()=>{const w=window;w.__v21PianoPeak=0;clearInterval(w.__v21PianoTimer);w.__v21PianoTimer=setInterval(()=>{w.__v21PianoPeak=Math.max(w.__v21PianoPeak,w.__airHarpTest.soundSamples()?.layer.peak??0);},16);});
   try{await page.locator('[data-piano-midi="69"]').click();assert.match(await page.locator('[data-piano-note]').textContent(),/440\.0 Hz/);await page.waitForTimeout(1200);pianoPeak=await page.evaluate(()=>window.__v21PianoPeak);}
   finally{await page.evaluate(()=>clearInterval(window.__v21PianoTimer));}
  }
  assert.ok(pianoPeak>1e-5,'virtual piano must produce measured audio; peak='+pianoPeak);
 await page.locator('[data-flow-track]').selectOption('9');await page.locator('[data-flow-fx=delay]').click();assert.equal(await page.locator('[data-flow-fx=delay]').getAttribute('aria-pressed'),'true');assert.ok((await page.evaluate(()=>window.__airHarpTest.fullProject())).sound.trackFx[9].enabled.includes('delay'));await page.locator('[data-flow-fx=delay]').click();assert.equal(await page.locator('[data-flow-fx=delay]').getAttribute('aria-pressed'),'false');
 assert.deepEqual(errors,[]);
 await mkdir('screenshots',{recursive:true});await page.screenshot({path:'screenshots/v21-hybrid-regression.png'});
 console.log('V1.21 emitter controls, beat clock, blank stage and mode switching passed');
}finally{await browser.close();}
