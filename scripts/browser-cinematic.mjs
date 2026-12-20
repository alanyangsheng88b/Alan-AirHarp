import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';

await mkdir('screenshots',{recursive:true});
const browser=await chromium.launch({headless:true,
 executablePath:existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,
 args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream',
 '--use-fake-device-for-media-stream','--enable-webgl','--use-gl=angle','--use-angle=swiftshader']});
const report={kind:'V1.3 Chromium synthetic-camera visualization (NOT a real Mac/iPhone test)',
 screenshots:[],themes:{},modes:{},settings:{},stats:[],errors:[]};
const page=await browser.newPage({viewport:{width:1280,height:840}});
page.on('pageerror',err=>report.errors.push('pageerror: '+err.message));
page.on('console',msg=>{if(msg.type()==='error')report.errors.push('console: '+msg.text());});
try{
 await page.goto('http://127.0.0.1:4173/?smoke=1',{waitUntil:'domcontentloaded'});
 await page.locator('#stage-wrap').waitFor();
 await page.waitForTimeout(1250);
 await page.waitForFunction(()=>document.getElementById('strings')?.textContent==='0');
 await page.locator('#stage-wrap').screenshot({path:'screenshots/v14-empty.png'});
 for(const p of [{x:.16,y:.2},{x:.84,y:.8},{x:.5,y:.5}]){
 const q=await page.evaluate(p=>window.__airHarpTest.projectPoint(p),p);
 if(Math.abs(q.x-p.x)>1e-6||Math.abs(q.y-p.y)>1e-6)report.errors.push('projection mismatch '+JSON.stringify({p,q}));
 }
 await page.locator('#reset-strings').evaluate(el=>el.click());
 const themes=['neon','cyber','cosmic','minimal'];
 for(const theme of themes){
  await page.locator('.alan-legacy-group').filter({has:page.locator('#visual-theme')}).evaluate(e=>e.open=true);await page.locator('#visual-theme').selectOption(theme);
  await page.evaluate(()=>window.__airHarpTest?.triggerVisual());
  await page.waitForTimeout(450);
  const image='v13-'+theme+'.png';
  await page.locator('#stage-wrap').screenshot({path:'screenshots/'+image,timeout:12000});
  report.screenshots.push(image);
  report.themes[theme]=await page.locator('#stage-theme-caption').textContent();
  report.stats.push({theme,...await page.evaluate(()=>window.__airHarpTest.stageStats())});
 }
 await page.locator('.alan-legacy-group').filter({has:page.locator('#string-fx')}).locator('summary').click();
 const effects=['classic','electric','plasma','stardust','liquid','minimal'];
 report.effects={};
 for(const fx of effects){
  await page.locator('#string-fx').selectOption(fx);
  const strikes=await page.evaluate(()=>window.__airHarpTest.replay([
   {at:performance.now(),hands:[{id:'right',x:.5,y:.1,pinched:false}]},
   {at:performance.now()+35,hands:[{id:'right',x:.5,y:.9,pinched:false}]}
  ]));
  if(strikes.strikes!==8||strikes.strings!==8)report.errors.push('String FX sweep '+fx+': '+JSON.stringify(strikes));
  const image='v15-fx-'+fx+'.png';
  await page.locator('#stage-wrap').screenshot({path:'screenshots/'+image,timeout:12000});
  report.screenshots.push(image);report.effects[fx]=strikes;
 }
 await page.locator('#visual-theme').selectOption('neon');
 for(const mode of ['standard','immersive','record']){
  await page.locator('#stage-display').selectOption(mode);
  await page.waitForTimeout(350);
  const image='v13-mode-'+mode+'.png';
  await page.locator('#stage-wrap').screenshot({path:'screenshots/'+image,timeout:12000});
  report.screenshots.push(image);
  report.modes[mode]={value:await page.locator('#stage-display').inputValue(),
    immersive:await page.locator('body').evaluate(el=>el.classList.contains('airharp-immersive')),
    record:await page.locator('body').evaluate(el=>el.classList.contains('airharp-record'))};
 }
 await page.locator('#stage-display').selectOption('standard');
 await page.locator('#visual-bloom').uncheck();
 report.settings.bloomDisabled=await page.evaluate(()=>window.__airHarpTest.stageStats().bloomActive===false);
 await page.locator('#visual-bloom').check();
 await page.locator('#visual-quality').selectOption('power');
 await page.waitForTimeout(450);
 report.settings.lowPowerNoBloom=await page.evaluate(()=>window.__airHarpTest.stageStats().bloomActive===false);
 await page.locator('#visual-quality').selectOption('balanced');
 await page.locator('#visual-intensity').evaluate(el=>{el.value='111';el.dispatchEvent(new Event('input',{bubbles:true}));});
 report.settings.slider=await page.locator('#visual-out-intensity').textContent();
 report.settings.persisted=await page.evaluate(()=>Boolean(localStorage.getItem('alan-airharp-v13-stage')));
 await page.reload({waitUntil:'domcontentloaded'});
 report.settings.restored=await page.locator('#visual-out-intensity').textContent();
 await page.locator('.alan-legacy-group').filter({has:page.locator('#visual-reset')}).locator('summary').click();
 await page.locator('#visual-reset').click();
 report.settings.reset=await page.locator('#visual-out-intensity').textContent();
 await page.setViewportSize({width:390,height:844});
 await page.waitForTimeout(600);
 await page.locator('#stage-wrap').screenshot({path:'screenshots/v13-mobile-viewport.png',timeout:12000});
 report.screenshots.push('v13-mobile-viewport.png');
 report.settings.mobileControls=await page.locator('#visual-theme').count()===1;
 if(!report.settings.bloomDisabled||!report.settings.lowPowerNoBloom||
  report.settings.slider!=='111%'||report.settings.restored!=='111%'||
  report.settings.reset!=='78%'||!report.settings.persisted||!report.settings.mobileControls)
    report.errors.push('stage settings regression assertion failed');
 if(Object.keys(report.themes).length!==4||Object.keys(report.modes).length!==3)
    report.errors.push('theme or display mode coverage incomplete');
} catch(error){report.errors.push('test: '+String(error));}
finally{await writeFile('screenshots/cinematic-report.json',JSON.stringify(report,null,2));await browser.close();}
console.log('V1.3 stage browser report',JSON.stringify(report));
if(report.errors.length)process.exitCode=1;
