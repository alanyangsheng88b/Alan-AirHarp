import {chromium} from 'playwright';import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
try{const page=await browser.newPage({viewport:{width:1280,height:900}});const errors=[];page.on('pageerror',e=>errors.push(String(e)));await page.goto('http://127.0.0.1:4173/?smoke=1');
await page.locator('#start-button').click();await page.waitForFunction(()=>document.querySelector('#start-button').textContent.includes('声音已启动'));await page.locator('#mode-piano').click();
await page.locator('[data-p=gesture]').check();await page.locator('[data-p=range]').selectOption('60,71');await page.locator('[data-p=calibrate]').click();
const frame=z=>['left','right'].map((id,j)=>{const landmarks=Array.from({length:21},(_,i)=>({x:.2+j*.35+Math.floor(i/4)*.04,y:i===0?.85:i===9?.65:.75,z:[4,8,12,16,20].includes(i)?z:0}));return{id,index:landmarks[8],thumb:landmarks[4],middle:landmarks[12],palm:landmarks[9],pinch:1,menuRatio:1,landmarks,score:1};});
const replay=async z=>page.evaluate(h=>window.__airHarpTest.pianoGestureReplay(h),frame(z));
await replay(0);await page.waitForTimeout(45);await replay(.18);await page.waitForTimeout(65);await replay(.18);
assert.ok(await page.locator('.piano-keys button.on').count()>1,'polyphonic input drives real piano panel');
await page.waitForTimeout(350);assert.equal(await page.locator('.piano-keys button.on').count(),0,'stale camera releases notes');assert.deepEqual(errors,[]);console.log('Synthetic landmarks drove polyphonic piano UI and stale-frame release; not hardware camera validation');
}finally{await browser.close();}
