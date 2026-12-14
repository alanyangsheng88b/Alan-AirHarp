import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';
const url=new URL(process.env.AIRHARP_BASE_URL || 'http://127.0.0.1:4173/');
url.searchParams.set('studio','gesture');
const modes=(process.env.AIRHARP_ENGINES??'chromium,webkit').split(',');
for(const mode of modes){
 const browser=mode==='webkit'?await webkit.launch():await chromium.launch(softwareCompositor());
 const page=await browser.newPage(mode==='webkit'?{viewport:{width:390,height:844},hasTouch:true,isMobile:true}:{viewport:{width:1366,height:900}});
 const errors=[],media=[];
 page.on('pageerror',e=>errors.push(String(e)));
 try{
  await page.exposeFunction('cameraProbe',mode=>media.push(mode));
  await page.addInitScript(()=>Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async mode=>{await window.cameraProbe(mode);throw new DOMException('Test capture blocked','NotAllowedError');}}));
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  const open=page.getByRole('button',{name:'查找工作室功能',exact:true});
  const dlg=page.getByRole('dialog',{name:'查找工作室功能',exact:true});
  const input=dlg.getByRole('searchbox',{name:'搜索功能'});
  if(mode==='webkit')await open.tap();
  else await page.keyboard.press('Control+k');
  await dlg.waitFor();
  assert.equal(await dlg.locator('li').count(),5);
  await input.fill('钢琴 跟弹');
  assert.equal(await dlg.locator('li').count(),1);
  if(mode==='webkit')await dlg.getByRole('button',{name:'钢琴工作台 钢琴演奏'}).tap();
  else{await input.press('ArrowDown');await page.keyboard.press('Enter');}
  await page.locator('.piano-keys').waitFor();
  await dlg.waitFor({state:'hidden'});
  assert.equal(new URL(page.url()).searchParams.get('studio'),'piano');
  await page.goBack();await page.locator('.shell[data-studio=gesture]').waitFor();
  await open.click();
  await input.fill('不存在的功能');
  assert.match(await dlg.getByRole('status').textContent(),/没有找到/);
  assert.equal(await dlg.locator('li').count(),0);
  await page.keyboard.press('Escape');
  await dlg.waitFor({state:'hidden'});
  await open.click();
  await dlg.getByRole('button',{name:'关闭功能搜索'}).click();
  await page.waitForFunction(()=>document.activeElement===document.querySelector('.studio-command-launcher'));
  assert.deepEqual(errors,[]);assert.deepEqual(media,[]);
  console.log(mode+': real launcher, search, piano navigation, return, no-result, focus restoration, no camera passed');
 }finally{await browser.close();}
}
