import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';

await mkdir('screenshots',{recursive:true});
const browser = await chromium.launch({
  headless: true,
  executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
  args: ['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--enable-webgl','--use-gl=angle','--use-angle=swiftshader']
});
const report = { browser:'Chromium (GitHub Actions, synthetic camera)', screenshots:[], errors:[], levels:[], audioDiagnostics:[], camera:'not tested', audio:'not tested' };
const context = await browser.newContext({viewport:{width:1440,height:900},permissions:['camera']});
const page=await context.newPage();
page.setDefaultTimeout(7000);
page.on('pageerror',err=>report.errors.push(err.message));
page.on('console',msg=>{if(msg.type()==='error')report.errors.push('console: '+msg.text());});
try {
  console.log('[smoke] open preview');
  await page.goto('http://127.0.0.1:4173/?smoke=1',{waitUntil:'domcontentloaded',timeout:30000});
  await page.locator('#stage-wrap').waitFor({state:'visible',timeout:15000});
  await page.waitForTimeout(1500);
  await page.locator('.alan-legacy-group').filter({has:page.locator('#string-tension')}).evaluate(e=>e.open=true);const tension=page.locator('#string-tension');
   report.defaultTension=await tension.inputValue();
   if(report.defaultTension!=='85')throw Error('Expected 85% tension');
   await tension.evaluate(el=>{el.value='100';el.dispatchEvent(new Event('input',{bubbles:true}));});
   if(await page.locator('#out-string-tension').textContent()!=='100%')throw Error('Tension slider failed');
   await tension.evaluate(el=>{el.value='85';el.dispatchEvent(new Event('input',{bubbles:true}));});
   console.log('[smoke] desktop screenshot');
  try { await page.screenshot({path:'screenshots/desktop.png',fullPage:false,timeout:10000});
    report.screenshots.push('desktop.png'); }
  catch(err) { report.errors.push('desktop screenshot: '+String(err)); }
  console.log('[smoke] activate audio');
  await page.getByRole('button',{name:/开始演奏/}).click({timeout:8000});
  await page.waitForFunction(()=>document.getElementById('status-short')?.textContent?.includes('声音已就绪'),null,{timeout:12000}).catch(()=>{});
  report.startupMessage=await page.locator('#status-detail').textContent();
  report.startupButton=await page.locator('#start-button').textContent();
  const ready = await page.evaluate(()=>Boolean(window.__airHarpTest) && document.getElementById('status-short')?.textContent?.includes('声音已就绪'));
  if(ready){
    for(const engine of ['superwave','pad','analog','karplus','wavetable','physical']){
      console.log('[smoke] measure '+engine);
      let best = null;
      const attempts = [];
      for(let attempt=0;attempt<3;attempt++){
        try {
          const level=await page.evaluate(async(name)=>Promise.race([
            window.__airHarpTest.measure(name),
            new Promise((_,reject)=>setTimeout(()=>reject(new Error('meter timed out')),7500))
          ]),engine);
          if(!best || level.rms>best.rms)best=level;
          attempts.push({attempt:attempt+1,peak:level.peak,rms:level.rms});
          if(level.strikes===1 && level.peak>0.00001 && level.rms>0.00001)break;
        }catch(err){attempts.push({attempt:attempt+1,error:String(err),debug:await page.evaluate(()=>window.__airHarpAudioDebug).catch(()=>null)});}
        await page.waitForTimeout(350);
      }
      report.audioDiagnostics.push({engine,attempts});
      if(best)report.levels.push(best);
      if(!best || best.peak<=0.00001 || best.rms<=0.00001)
        report.errors.push('Audio '+engine+' never produced measurable output in three retries');
    }
    report.audio=report.levels.length===6?'six engine meter samples obtained':'incomplete audio samples';
  } else {
    report.audio='Audio start not confirmed; engine metering skipped';
  }
  report.camera = await page.evaluate(()=>document.querySelector('#camera')?.srcObject ? 'stream connected (synthetic camera)' : 'no stream');
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(600);
  console.log('[smoke] mobile screenshot');
  try { await page.screenshot({path:'screenshots/mobile-responsive.png',fullPage:false,timeout:10000});
    report.screenshots.push('mobile-responsive.png'); }
  catch(err) { report.errors.push('mobile screenshot: '+String(err)); }
  await page.locator('#mode-synth').evaluate(el=>el.click());
  await page.locator('#mode-harp').evaluate(el=>el.click());
  await page.waitForFunction(()=>Number(document.getElementById('strings')?.textContent)===0);
  await page.locator('#reset-strings').evaluate(el=>el.click());
  await page.locator('#continuous-create').evaluate(el=>el.click());
  await page.locator('#tool-create').evaluate(el=>el.click());
  const stage=page.locator('#stage-wrap');
  const b=await stage.boundingBox();
  if(b){
    await page.mouse.move(b.x+b.width*.2,b.y+b.height*.25);
    await page.mouse.down();
    await page.mouse.move(b.x+b.width*.8,b.y+b.height*.6,{steps:2});
    await page.mouse.up();
  }
  report.stageBox=b;
  report.activeTool=await page.locator('#stage-wrap').getAttribute('data-tool');
  report.pointerTrace=await page.evaluate(()=>window.__airHarpPointerEvents);
  report.statusAfterCreate=await page.locator('#status-detail').textContent();
    await page.waitForFunction(()=>Number(document.getElementById('strings')?.textContent)>=9,null,{timeout:12000});
  report.stringsAfterCreate=await page.locator('#strings').textContent();
  await page.locator('#undo-strings').evaluate(el=>el.click());
  await page.waitForFunction(()=>Number(document.getElementById('strings')?.textContent)===8,null,{timeout:12000});
  report.stringsAfterUndo=await page.locator('#strings').textContent();
  await page.locator('#redo-strings').evaluate(el=>el.click());
  await page.waitForFunction(()=>Number(document.getElementById('strings')?.textContent)>=9,null,{timeout:12000});
  report.stringsAfterRedo=await page.locator('#strings').textContent();
  console.log('[smoke] create sixteen independent strings');
  if(b){
    for(let i=0;i<7;i++){
      const y=.11+i*.105;
      await page.mouse.move(b.x+b.width*.14,b.y+b.height*y);
      await page.mouse.down();
      await page.mouse.move(b.x+b.width*.86,b.y+b.height*y,{steps:2});
      await page.mouse.up();
    }
  }
  await page.waitForFunction(()=>Number(document.getElementById('strings')?.textContent)===16,null,{timeout:12000});
  report.stringsAfterSixteen=await page.locator('#strings').textContent();
  try { await page.screenshot({path:'screenshots/sixteen-strings.png',timeout:10000});report.screenshots.push('sixteen-strings.png'); }
  catch(error){report.errors.push('sixteen-string screenshot: '+String(error));}
  await page.locator('#tool-play').evaluate(el=>el.click());
  if(b){
    await page.mouse.click(b.x+b.width*.5,b.y+b.height*.2);
    report.selectedString=await page.locator('#selected-id').textContent();
    report.stringMidiBefore=await page.locator('#string-midi').inputValue();
    await page.locator('#string-midi').evaluate(el=>{el.value='80';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));});
    await page.locator('#string-volume').evaluate(el=>{el.value='23';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));});
    report.stringMidiAfter=await page.locator('#string-midi').inputValue();
    report.stringVolumeAfter=await page.locator('#string-volume').inputValue();
  }
}finally{
  console.log('[smoke] write report');
  await writeFile('screenshots/browser-report.json',JSON.stringify(report,null,2));
  await browser.close();
}
if(report.errors.length) console.log('Browser errors:',JSON.stringify(report.errors));
if(report.levels.length!==6 || report.levels.some(x=>x.strikes!==1||x.peak<=0.00001||x.rms<=0.00001) || Number(report.stringsAfterCreate)<9 || Number(report.stringsAfterUndo)!==8 || Number(report.stringsAfterRedo)<9 || Number(report.stringsAfterSixteen)!==16 || !report.selectedString?.includes('#') || Number(report.stringMidiAfter)!==80 || Number(report.stringVolumeAfter)!==23) process.exitCode=1;
console.log('Browser report:',JSON.stringify(report));
