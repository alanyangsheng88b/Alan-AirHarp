// Run from the repo root with Playwright + Chromium installed. No camera
// permission or remote model is needed: a canvas controls the video cadence.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';

const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0}});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
  const page=await browser.newPage();
  await page.route('**/frame-test.html',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
  await page.goto(server.resolvedUrls.local[0]+'frame-test.html');
  const result=await page.evaluate(async()=>{
    const {HandTracker}=await import('/src/hand-tracking.ts');
    const gate=new HandTracker(),video=document.createElement('video'),canvas=document.createElement('canvas');
    canvas.width=160; canvas.height=90;
    const ctx=canvas.getContext('2d'),stream=canvas.captureStream(0),track=stream.getVideoTracks()[0];
    video.muted=true;
    video.playsInline=true;
    document.body.append(canvas,video);
    video.srcObject=stream;
    const present=(brightness)=>new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('No frame was presented')),5000);
      video.requestVideoFrameCallback(()=>{clearTimeout(timer);resolve();});
      ctx.fillStyle='rgb('+brightness+',80,100)';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      track.requestFrame();
    });
    try {
      await Promise.all([video.play(),present(1)]);
      const first=gate.takeFrame(video);
      let accepted=0,duplicates=0;
      for(let n=1;n<=6;n++){
        await present(n*40);
        if(gate.takeFrame(video)) accepted++;
        if(gate.takeFrame(video)) duplicates++;
      }
      for(let i=0;i<15;i++){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        if(gate.takeFrame(video)) duplicates++;
      }
      gate.resetFrames();
      return {first,accepted,duplicates,restarted:gate.takeFrame(video)};
    } finally {
      gate.dispose();
      track.stop();
      video.srcObject=null;
    }
  });
  assert.deepEqual(result,{first:true,accepted:6,duplicates:0,restarted:true});
  console.log('Synthetic CanvasCaptureMediaStream in Chromium (no camera or model):',result);
} finally {
  await browser?.close();
  await server.close();
}
