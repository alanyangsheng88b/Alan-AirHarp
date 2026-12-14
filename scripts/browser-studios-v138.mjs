// npm run build; npm run preview; node scripts/browser-studios-v138.mjs
// Production routes, real link/button/pointer actions, no smoke switches or device access.
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {chromium, webkit} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';

const base = new URL(process.env.AIRHARP_BASE_URL || 'http://127.0.0.1:4173/');
base.search = base.hash = '';
const dir = process.env.AIRHARP_EVIDENCE || 'screenshots';
await mkdir(dir, {recursive:true});
const report = {
  tests:[],
  limits:'Production build, desktop browser and emulated mobile viewports. No hardware camera, touch screen, audio latency or GPU performance measurement.'
};
const groups = {
  gesture:['harp','synth','ball','draw'], piano:['piano'], rhythm:['rhythm'],
  sound:['sound','anatomy','library'], visual:['vj']
};
const views = {
  harp:'#light-canvas', synth:'#light-canvas', ball:'#ball-tools', draw:'.dm-canvas',
  piano:'.piano-keys', rhythm:'.rl-stage-canvas', sound:'.studio-sound-host .sd-body',
  anatomy:'.music-anatomy [data-scene]', library:'.studio-sound-host [data-lib-select]',
  vj:'.vj-screen #vj-canvas'
};
const nav = 'nav[aria-label="五大音乐工作室"] a[data-studio]';
const tools = '.mode-tabs button[id^="mode-"]';
const link = id => nav+'[data-studio="'+id+'"]';
const groupFor = tool => Object.keys(groups).find(g => groups[g].includes(tool));
const checks = async (browser, name, phone) => {
  const result={name,version:browser.version(),steps:[],errors:[],media:[]};
  report.tests.push(result);
  const page=await browser.newPage(phone
    ? {viewport:{width:390,height:844},isMobile:true,hasTouch:true}
    : {viewport:{width:1366,height:900}});
  page.setDefaultTimeout(35000);
  page.on('pageerror', e => result.errors.push(String(e)));
  // Observe and deny all capture attempts even on the first load. A successful
  // permission denial is still a failure if the app initiated the request.
  await page.exposeFunction('observeCapture',c => result.media.push(c));
  await page.addInitScript(()=>{
    if(!navigator.mediaDevices)throw Error('Capture guard requires a secure origin');
    // Browser clock, trusted clicks only. Synchronous dispatch, not display or sound latency.
    const marks=new WeakMap();
    window.studioDispatch=[];
    window.addEventListener('click',event=>{
      if(event.isTrusted && event.target.closest('.studio-nav a,.mode-tabs button')) marks.set(event,performance.now());
    },true);
    window.addEventListener('click',event=>{
      if(marks.has(event))window.studioDispatch.push({
        tool:document.querySelector('.shell')?.dataset.studioTool,
        ms:+(performance.now()-marks.get(event)).toFixed(2)
      });
    });
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async constraints=>{
      await window.observeCapture(constraints);
      throw new DOMException('Camera not opted in','NotAllowedError');
    }});
  });
  const mark = step => {result.steps.push(step); console.log('[v138]',name,step);};
  const act = selector => phone ? page.locator(selector).tap() : page.locator(selector).click();
  const shot = step => page.screenshot({path:dir+'/v138-'+name+'-'+step+'.png',scale:'css'});
  const goto = query => page.goto(new URL(query,base).href,{waitUntil:'domcontentloaded'});
  async function current(tool, canonical = true) {
    const group=groupFor(tool);
    const shell='.shell[data-studio="'+group+'"][data-studio-tool="'+tool+'"]';
    await page.locator(shell).waitFor({state:'attached'});
    await page.locator(views[tool]).waitFor({state:'visible'});
    const state=await page.evaluate(({nav,tools})=>{
      const all=s=>Array.from(document.querySelectorAll(s));
      return {
        active:all(nav+'[aria-current=page]').map(a=>a.dataset.studio),
        tools:all(tools).filter(b=>!b.hidden).map(b=>b.id.slice(5)).sort(),
        selected:all(tools).filter(b=>b.dataset.studioActive==='true').map(b=>b.id.slice(5)),
        overflow:document.documentElement.scrollWidth-innerWidth
      };
    },{nav,tools});
    assert.deepEqual(state.active,[group],tool+' must have exactly one active studio');
    assert.deepEqual(state.tools,[...groups[group]].sort(),tool+' secondary actions');
    assert.deepEqual(state.selected,[tool],tool+' selected tool');
    assert.ok(state.overflow<=1,tool+' horizontal overflow '+state.overflow);
    if(canonical) {
      const params=new URL(page.url()).searchParams;
      assert.equal(params.get('studio'),group);
      assert.equal(params.get('tool'),groups[group][0]===tool?null:tool);
    }
    assert.deepEqual(result.media,[],'Unexpected media request after '+tool);
    assert.deepEqual(result.errors,[],'Script error after '+tool);
  }
  // A hidden canvas still has a bounding box in some transitions. The
  // desktop and landscape phone entries must both restore a *side* rail,
  // not a giant full-width header above an unreachable gesture stage.
  const assertGestureReturn = async () => {
    const frame=await page.evaluate(()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect();
      const rail=rect('.studio-nav'), stage=rect('#stage-wrap');
      return {
        hiddenPianoActive:!!document.querySelector('.vj-studio.piano-active'),
        railWidth:rail.width, width:innerWidth, side:rail.right<=stage.left+1,
        stageWidth:stage.width, stageHeight:stage.height
      };
    });
    assert.equal(frame.hiddenPianoActive,false,'Leaving the piano must release its active state');
    assert.ok(frame.side && frame.railWidth>0 && frame.railWidth<frame.width*.25 &&
      frame.stageWidth>frame.width*.38 && frame.stageHeight>=190,
      'Gesture workspace did not recover its usable stage: '+JSON.stringify(frame));
    result.gestureReturn=frame;
  };
  const open = async tool => {
    const group=groupFor(tool);
    await act(groups[group][0]===tool ? link(group) : '#mode-'+tool);
    await current(tool);
  };
  try {
    await goto('');
    await current('harp',false);
    const inventory=await page.evaluate(({nav,tools})=>({
      links:Array.from(document.querySelectorAll(nav),a=>[a.dataset.studio,new URL(a.href).searchParams.get('studio')]),
      modes:Array.from(document.querySelectorAll(tools),b=>b.id.slice(5)).sort()
    }),{nav,tools});
    assert.deepEqual(inventory.links,Object.keys(groups).map(g=>[g,g]));
    assert.deepEqual(inventory.modes,Object.keys(views).sort());
    await shot('home');
    if(await page.locator('#first-play-skip').isVisible())await act('#first-play-skip');
    await act('#start-button');
    await page.waitForFunction(()=>document.querySelector('#start-button').textContent.includes('声音已启动'));
    assert.deepEqual(result.media,[]);
    mark('Five ordered navigation links, ten legacy tools, manual sound start with no capture');
    if(!phone) {
      await open('synth');
      assert.equal(await page.locator('#mode-synth').getAttribute('aria-pressed'),'true');
      await open('ball');
      await open('draw');
      await open('rhythm');
      await page.goBack();
      await current('draw');
      await page.goForward();
      await current('rhythm');
      mark('Gesture tools, rhythm canvas and history back/forward');
      await open('sound');
      await act('.studio-sound-host [data-studio=pro]');
      await open('library');
      await page.locator('[data-lib-name]').fill('Studio QA');
      await open('anatomy');
      await page.goBack();
      await current('library');
      assert.equal(await page.locator('[data-lib-name]').inputValue(),'Studio QA');
      assert.equal(await page.locator('.sd-lab').count(),1,'Sound design must not be cloned');
      mark('Sound design, library, anatomy and draft preservation across history');
      await open('vj');
      await page.waitForFunction(()=>document.querySelector('#vj-canvas').width>1 && document.querySelector('#vj-canvas').height>1);
      await act('.studio-visual-shortcut[aria-controls="vj-physics"]');
      assert.ok(await page.locator('#vj-physics').evaluate(panel=>panel.open));
      await act('#vj-close');
      await current('library');
      await open('harp');
      await open('piano');
      await page.keyboard.down('a');
      try { await page.locator('.piano-keys [data-midi="60"].on').waitFor({state:'attached'}); }
      finally { await page.keyboard.up('a'); }
      await page.locator('.piano-keys .on').waitFor({state:'detached'});
      await act('#vj-close');
      await current('harp');
      mark('Visual and piano workspaces close to their origin; keyboard down/up without camera');
      // The close button and top-level navigation use different event paths.
      await open('piano');
      await open('harp');
      await assertGestureReturn();
      mark('Direct piano-to-gesture transition restores side rail and stage');
      result.synchronousDispatchMs=await page.evaluate(()=>window.studioDispatch);
      await goto('?mode=ball');
      await current('ball',false);
      await goto('#mode-draw');
      await current('draw',false);
      await goto('?layout=classic');
      await page.locator('#mode-piano').waitFor({state:'visible'});
      assert.deepEqual(await page.locator(tools+':visible').evaluateAll(els=>els.map(b=>b.id.slice(5)).sort()),Object.keys(views).sort());
      mark('Mode query, legacy hash and explicit classic layout');
    } else {
      await open('draw');
      await open('rhythm');
      await open('sound');
      await open('library');
      await open('harp');
      await open('piano');
      await page.setViewportSize({width:844,height:390});
      await page.locator('.vj-studio.piano-focus').waitFor({state:'visible'});
      await page.waitForFunction(()=>{
        const r=document.querySelector('.piano-keys').getBoundingClientRect();
        return r.top>=-1 && r.bottom<=innerHeight+1 && r.height>55;
      });
      await act('[data-p="input-touch"]');
      assert.equal(await page.locator('.piano-studio').getAttribute('data-input-mode'),'touch');
      await shot('landscape');
      await page.goBack();
      await current('harp');
      await assertGestureReturn();
      result.synchronousDispatchMs=await page.evaluate(()=>window.studioDispatch);
      mark('Portrait taps through four studios, landscape piano, touch selection and back');
    }
    await goto('?studio=piano');
    await current('piano');
    assert.equal(await page.locator('.piano-studio').getAttribute('data-camera-state'),'off');
    assert.deepEqual(result.media,[]);
    assert.deepEqual(result.errors,[]);
    mark('Original direct piano link and zero camera or microphone requests');
    result.passed=true;
  } catch(error) {
    result.failure=String(error);
    await shot('failure').catch(()=>{});
    throw error;
  } finally {
    await page.close();
    await writeFile(dir+'/studios-v138.json',JSON.stringify(report,null,2)+'\n');
  }
};

const engines=process.env.AIRHARP_ENGINES?.split(',')??['chromium','webkit'];
for(const engine of engines) {
  assert.ok(['chromium','webkit'].includes(engine));
  const browser=engine==='chromium' ? await chromium.launch(softwareCompositor()) : await webkit.launch();
  try { await checks(browser,engine,engine==='webkit'); }
  finally { await browser.close(); }
}
