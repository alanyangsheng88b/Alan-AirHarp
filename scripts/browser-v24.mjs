import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import {softwareCompositor} from './qa-software-compositor.mjs';
// Keep the same real WebGL2 scenes/extension assertions. On CPU-only CI,
// don't run unrelated raster/UI compositing on the same emulated GPU.
const options=softwareCompositor();
const browser=await chromium.launch({...options,args:[...options.args,'--autoplay-policy=no-user-gesture-required','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const report={scenes:[],errors:[]};
try{
 const page=await browser.newPage({viewport:{width:1280,height:900},permissions:['camera']});
 // This suite verifies renderer continuity and the chosen visual source.
 // Keep the fake browser camera, but make the external model failure
 // deterministic. Camera permissions, live signals, and stale streams
 // are exercised separately; a CDN download must not block visual QA.
 await page.route('https://cdn.jsdelivr.net/npm/@mediapipe/**',route=>route.abort());
 await page.route('https://storage.googleapis.com/mediapipe-models/**',route=>route.abort());
 page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/Shader Error|VALIDATE_STATUS|GL_INVALID|shader compilation/i.test(m.text()))report.errors.push(m.text());});
 await page.goto('http://127.0.0.1:4173/?smoke',{waitUntil:'domcontentloaded'});
 await page.locator('#mode-vj').click({timeout:30000});
 await page.locator('#vj-canvas').waitFor({state:'visible'});
 await page.waitForFunction(()=>document.querySelector('#vj-fps')?.textContent?.includes('FPS')&&!document.querySelector('#vj-fps')?.textContent?.includes('—'),{},{timeout:20000});
 assert.equal(await page.locator('#vj-strict').isChecked(),true);assert.equal(await page.locator('#vj-drive').inputValue(),'100');
 await page.locator('#vj-rhythm-test summary').click();await page.locator('#vj-test-kind').selectOption('kick');await page.locator('#vj-quality').selectOption('.65');await page.locator('#vj-reduce').check();await page.locator('#vj-start').click();await page.waitForTimeout(1500);await page.locator('#vj-test-play').click();await page.waitForFunction(()=>document.querySelector('#vj-sync-report')?.textContent?.includes('P95'),{},{timeout:30000}).catch(async e=>{throw Error('VJ audio diagnostic: '+await page.locator('#vj-sync-report').textContent()+' / '+await page.locator('#vj-status').textContent()+' / '+report.errors.join('; '),{cause:e});});await page.locator('#vj-test-stop').click();
 const options=await page.locator('#vj-scene option').count();assert.equal(options,21);
 // Fast scene switching intentionally bypasses fades in reduced-motion mode.
 await page.locator('#vj-reduce').check();
 for(let i=0;i<options;i++){
   const label=await page.locator('#vj-scene option').nth(i).textContent();
   await page.locator('#vj-scene').selectOption(String(i));
   await page.waitForTimeout(140);
   const title=await page.locator('#vj-name').textContent();
   assert.ok(label.includes(title),label+' != '+title);
   assert.ok(await page.locator('#vj-canvas').evaluate(c=>c.width>1&&c.height>1));
   report.scenes.push(title);
 }
 await page.locator('#vj-style').selectOption('hard-techno');
 assert.equal(await page.locator('#vj-bpm').inputValue(),'160');
 await page.locator('#vj-feedback').evaluate(el=>{el.value='60';el.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.locator('#vj-save').click();
 await page.locator('#vj-feedback').evaluate(el=>{el.value='0';el.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.locator('#vj-power').evaluate(el=>{el.value='10';el.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.locator('#vj-load').click();
 assert.equal(await page.locator('#vj-power').inputValue(),'145');assert.equal(await page.locator('#vj-feedback').inputValue(),'60');
 await page.locator('#vj-reduce').uncheck();await page.locator('#vj-film summary').click();await page.locator('#vj-second').selectOption('6');await page.locator('#vj-blend-mode').selectOption('screen');await page.locator('#vj-education summary').click();await page.locator('#vj-education .vj-waveforms').waitFor({state:'visible'});
 await page.locator('#vj-scene').selectOption('11');
 await page.waitForFunction(()=>document.querySelector('#vj-name')?.textContent==='粒子星系');
 const supportsGpu=await page.locator('#vj-canvas').evaluate(c=>Boolean(c.getContext('webgl2')?.getExtension('EXT_color_buffer_float')));
 await page.locator('#vj-physics summary').click();await page.locator('#vj-trail').evaluate(e=>{e.value='70';e.dispatchEvent(new Event('input',{bubbles:true}));});
 report.galaxyMode=await page.locator('#vj-physical-mode').textContent();
 if(supportsGpu)assert.match(report.galaxyMode,/GPU 粒子动力学/);
 await page.locator('#vj-test-play').click();
 await page.waitForTimeout(700);
 await page.locator('#vj-test-stop').click();

 await page.locator('#vj-scene').selectOption('5');await page.waitForFunction(()=>document.querySelector('#vj-name')?.textContent==='磁性流体');
 await page.locator('#vj-magnet-angle').evaluate(e=>{e.value='90';e.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.locator('#vj-magnet').evaluate(e=>{e.value='150';e.dispatchEvent(new Event('input',{bubbles:true}));});
 report.magneticMode=await page.locator('#vj-physical-mode').textContent();if(supportsGpu)assert.match(report.magneticMode,/GPU 多磁极.*SDF/);
 await mkdir('screenshots',{recursive:true});
 await page.locator('.vj-studio').screenshot({path:'screenshots/v24-vj.png'});
 console.log('V24: 21 scenes, film, galaxy and magnetic checks completed');
 // UI continuity phase does not need a second scene or education drawing.
 await page.locator('#vj-reduce').check();
 await page.locator('#vj-education summary').click();
 const off=await page.locator('#vj-second option').evaluateAll(opts=>opts.find(o=>Number(o.value)<0)?.value??null);
 if(off!==null)await page.locator('#vj-second').selectOption(off);
 await page.locator('#vj-close').click();assert.equal(await page.locator('.vj-studio').isVisible(),false);
 await page.locator('#mode-harp').click();await page.locator('#mode-vj').click();await page.locator('#vj-canvas').waitFor({state:'visible'});
 await page.locator('#vj-close').click();
 await page.locator('#global-vj-scene').selectOption('0');
 await page.locator('#global-vj-background').selectOption('camera');
 assert.equal(await page.locator('#stage-wrap').getAttribute('data-background-source'),'camera');
 await page.locator('#global-vj-enabled').check();
 assert.equal(await page.locator('#global-vj-background').inputValue(),'vj');
 assert.equal(await page.locator('#camera').evaluate(c=>getComputedStyle(c).opacity),'0');
 const bg=page.locator('#stage-wrap > #vj-canvas');
 await bg.waitFor({state:'visible'});
 await bg.evaluate(c=>c.dataset.continuity='same-renderer');
 assert.equal(await page.locator('#global-vj-scene option').count(),21);
 for(const id of ['mode-ball','mode-synth','mode-rhythm','mode-draw','mode-harp']){
   await page.locator('#'+id).click();
   assert.equal(await bg.getAttribute('data-continuity'),'same-renderer');
   assert.equal(await bg.evaluate(c=>getComputedStyle(c).pointerEvents),'none');
 }
 await page.locator('#mode-vj').click();
 assert.equal(await page.locator('.vj-screen #vj-canvas').getAttribute('data-continuity'),'same-renderer');
 await page.locator('#vj-close').click();
 assert.equal(await bg.getAttribute('data-continuity'),'same-renderer');
 await page.locator('#stage-wrap').screenshot({path:'screenshots/v27-global-vj.png'});
 await page.locator('#global-vj-enabled').uncheck();
 assert.equal(await page.locator('#global-vj-background').inputValue(),'camera');
 await page.locator('#global-vj-background').selectOption('original');
 assert.equal(await page.locator('#stage-wrap').getAttribute('data-background-source'),'original');
 assert.equal(await bg.count(),0);
 report.globalVjContinuity=true;console.log('V24: global renderer continuity completed');
 // First Play operates the real audio and stage rather than a parallel demo.
 await page.locator('#first-play-open').click();
 await page.locator('#first-play').waitFor({state:'visible'});
 for(let step=1;step<=4;step++){
   assert.match(await page.locator('#first-play-progress').textContent(),new RegExp(step+' / 5'));
   await page.locator('#first-play-next').click();
   await page.waitForFunction(n=>document.querySelector('#first-play-progress')?.textContent?.includes(n+' / 5'),step+1);
 }
 await page.locator('#first-play-next').click();
 await page.locator('#first-play').waitFor({state:'hidden'});
 assert.equal(await page.locator('#global-vj-background').inputValue(),'vj');
 assert.equal(await page.evaluate(()=>localStorage.getItem('alan-first-play-v27')),'complete');
 await page.locator('#global-vj-enabled').uncheck();
 await page.locator('#first-play-open').click();
 await page.locator('#first-play-skip').click();
 await page.locator('#first-play').waitFor({state:'hidden'});
 await page.setViewportSize({width:390,height:844});
 const nav=page.locator('.mode-tabs');
 const before=await nav.boundingBox();
 await page.locator('#mode-draw').click();
 const after=await nav.boundingBox();
 assert.equal(before.height,after.height);
 assert.equal(await page.locator('#mode-draw').getAttribute('aria-pressed'),'true');
 await page.locator('#control-body').evaluate(el=>el.classList.add('collapsed'));
 await page.locator('#mode-library').click();
 assert.equal(await page.locator('#control-body').evaluate(el=>el.classList.contains('collapsed')),false);
 assert.equal(await page.locator('[data-lib-select]').isVisible(),true);
 report.firstPlayAndMobileNavigation=true;
 assert.deepEqual(report.errors,[]);
}finally{await mkdir('screenshots',{recursive:true});await writeFile('screenshots/v24-vj-report.json',JSON.stringify(report,null,2));await browser.close();}
