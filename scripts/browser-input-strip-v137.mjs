// Run against the preview build. This probe requests no hardware access.
// Synthetic input enables the existing replay route to inspect camera alignment UI only.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
  args:['--disable-accelerated-2d-canvas','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const url = new URL(process.env.AIRHARP_BASE_URL || 'http://127.0.0.1:4173/');
  url.searchParams.set('studio','piano');
  url.searchParams.set('smoke','1');
  const page = await browser.newPage({viewport:{width:1280,height:900},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  const pick = name=>page.locator('.piano-studio [data-p="'+name+'"]');
  const panel = page.locator('.piano-studio');
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await pick('input-keyboard').click();
  assert.equal(await panel.getAttribute('data-input-mode'),'keyboard');
  assert.equal(await pick('input-status').getAttribute('aria-live'),'polite');
  await pick('input-touch').tap();
  assert.equal(await panel.getAttribute('data-input-mode'),'touch');
  assert.equal(await panel.getAttribute('data-camera-state'),'off');
  assert.ok(await pick('guide').isDisabled());
  const card = page.locator('.vj-studio');
  const bounds = () => page.evaluate(()=>{
    const el=s=>document.querySelector(s);
    const b=s=>el(s).getBoundingClientRect();
    const visible = selector=>{
      const r=b(selector), x=r.left+r.width/2,y=r.top+r.height/2;
      return r.width>0 && r.height>0 && r.left>=0 && r.right<=innerWidth+1 &&
        r.top>=-1 && r.bottom<=innerHeight+1 && el(selector).contains(document.elementFromPoint(x,y));
    };
    const keys=b('.piano-keys');
    const playable=keys.top>=-1 && keys.left>=-1 && keys.right<=innerWidth+1 &&
      [.08,.5,.92].every(x=>Boolean(document.elementFromPoint(keys.left+keys.width*x,keys.top+keys.height*.8)
        ?.closest('.piano-keys button[data-midi]')));
    return {
      playable,
      top:Math.round(keys.top),bottom:Math.round(keys.bottom),
      all:['camera-quick','input-keyboard','input-touch','play','record','drawer','focus'].every(name=>visible('[data-p="'+name+'"]')),
      keys:Math.round(b('.piano-keys').height), stage:Math.round(b('#vj-canvas').height),
      clipped:b('.piano-keys').bottom>innerHeight+1,
      overflow:el('.vj-studio').scrollWidth>el('.vj-studio').clientWidth+1
    };
  });
  for(const [width,height] of [[390,844],[375,667],[320,568],[844,390],[568,320]]){
    await page.setViewportSize({width,height});
    if(width>height) await page.locator('.vj-studio.piano-focus').waitFor({state:'visible'});
    await page.waitForFunction(()=>document.querySelector('.piano-keys').getBoundingClientRect().bottom<=innerHeight+1);
    const pass=await bounds();
    assert.ok(pass.all && pass.keys>55 && pass.stage>30 && !pass.clipped && !pass.overflow,JSON.stringify(pass));
    assert.ok(pass.playable,'Left, middle and right keys must be reachable: '+JSON.stringify(pass));
    console.log(width,height,pass);
  }
  await pick('drawer').click();
  await pick('gesture').check();
  await page.locator('.piano-drawer-close').click();
  await pick('guide').click();
  await page.waitForFunction(()=>document.querySelector('.piano-studio').dataset.gestureCalibration==='align');
  const canvas=await pick('gesture-view').boundingBox(), button=await pick('guide').boundingBox();
  assert.ok(canvas.width>100&&canvas.height>30&&canvas.x+canvas.width<=button.x+1,'controls must stay reachable');
  const aspect=await pick('gesture-view').evaluate(c=>c.width/c.height);
  assert.ok(Math.abs(canvas.width/canvas.height-aspect)<.03,'no stretching or dead calibration space');
  await pick('guide').click();
  assert.equal(await panel.getAttribute('data-gesture-calibration'),'collecting');
  await pick('input-keyboard').click();
  assert.equal(await panel.getAttribute('data-input-mode'),'keyboard');
  assert.ok(!await pick('gesture').isChecked());
  assert.ok(await card.evaluate(el=>el.scrollHeight<=el.clientHeight+2));
  assert.deepEqual(errors,[]);
  console.log('Calibration controls reached in 568×320, keyboard restored, simulated hand input off');
} finally { await browser.close(); }
