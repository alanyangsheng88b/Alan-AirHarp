import {chromium} from 'playwright';import assert from 'node:assert/strict';import fs from 'node:fs';
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const p=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];p.on('pageerror',e=>errors.push(String(e)));
 await p.goto('http://127.0.0.1:4173/?smoke=1');await p.locator('[data-v16-preset=Pluck]').click();
 await p.locator('[data-studio=listen]').click();await p.waitForFunction(()=>window.__airHarpTest.soundState().audio==='running',{},{timeout:25000});
 await p.locator('[data-studio=pro]').click();await p.locator('.sd-advanced .sd-module > summary').filter({hasText:'调制矩阵'}).click();
 await p.locator('[data-mod-source=xyX]').dragTo(p.locator('[data-mod-target=q]'));
 assert.equal(await p.locator('[data-mod-depth]').count(),1);
 await p.locator('[data-quick=cutoff]').evaluate(e=>{e.value='95';e.dispatchEvent(new Event('input',{bubbles:true}));});
 await p.waitForFunction(()=>window.__airHarpTest.effectivePatch().q>window.__airHarpTest.soundState().patch.q+1);
 const mod=await p.evaluate(()=>({base:window.__airHarpTest.soundState().patch.q,actual:window.__airHarpTest.effectivePatch().q}));
 assert.ok(mod.actual>mod.base+1);console.log('matrix actual/base',JSON.stringify(mod));
 await p.locator('#reset-strings').click();await p.locator('#mode-rhythm').click();await p.locator('#rl-addnote').click();await p.locator('[data-studio=a]').click();
 const A=await p.evaluate(()=>window.__airHarpTest.fullProject());
 await p.locator('#mode-harp').click();await p.locator('#clear-strings').click();await p.locator('[data-mod-remove="0"]').click();await p.locator('#mode-rhythm').click();await p.locator('#rl-addnote').click();
 await p.locator('[data-studio=b]').click();const B=await p.evaluate(()=>window.__airHarpTest.fullProject());
 assert.equal(A.external.strings.length,8);assert.equal(B.external.strings.length,0);assert.equal(B.external.rhythm.notes.length,A.external.rhythm.notes.length+1);
 await p.locator('[data-studio=ab]').click();let a=await p.evaluate(()=>window.__airHarpTest.fullProject());assert.equal(a.external.strings.length,8);assert.equal(a.sound.modulation.length,1);assert.equal(a.external.rhythm.notes.length,A.external.rhythm.notes.length);
 await p.locator('[data-studio=undo]').click();let b=await p.evaluate(()=>window.__airHarpTest.fullProject());assert.equal(b.external.strings.length,0);assert.equal(b.sound.modulation.length,0);
 await p.locator('[data-studio=redo]').click();a=await p.evaluate(()=>window.__airHarpTest.fullProject());assert.equal(a.external.strings.length,8);
 await p.locator('[data-project-load]').setInputFiles({name:'studio.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(B))});await p.waitForFunction(()=>window.__airHarpTest.fullProject().external.strings.length===0);
 assert.equal((await p.evaluate(()=>window.__airHarpTest.fullProject())).external.rhythm.notes.length,B.external.rhythm.notes.length);
 await p.locator('#mode-harp').click();await p.locator('.sd-advanced .sd-module > summary').filter({hasText:'独立轨道效果链'}).click();await p.locator('[data-rack-enable=distortion]').check();await p.locator('[data-rack-item=distortion] summary').click();assert.ok(await p.locator('[data-track=true][data-fx-visual=distortion]').isVisible());
 await p.locator('[data-rack-audition]').click();let peak=0;for(let i=0;i<30;i++){const s=await p.evaluate(()=>window.__airHarpTest.fxSignal(0,'distortion'));peak=Math.max(peak,s?.pre||0,s?.post||0);if(peak>1e-5)break;await p.waitForTimeout(40);}assert.ok(peak>1e-5,'effect insert tap has no audio');
 fs.mkdirSync('screenshots',{recursive:true});await p.screenshot({path:'screenshots/studio-matrix-project.png'});assert.deepEqual(errors,[]);console.log('Full studio regression passed; measured insert peak',peak);
}finally{await browser.close();}
