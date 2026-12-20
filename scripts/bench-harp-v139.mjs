// Run at repo root with Playwright and Chromium installed. To compare an older
// checkout copy this script into that checkout's scripts/ folder, run there
// with --baseline, and keep the same Chromium. Optional HARP_IMAGE_PREFIX saves frames.
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const server=await createServer({configFile:false,appType:'custom',server:{host:'127.0.0.1',port:0},logLevel:'error'});
server.middlewares.use('/harp-measure',(_req,res)=>{
  res.setHeader('Content-Type','text/html');
  res.end('<!doctype html><link rel="icon" href="data:,"><canvas style="width:480px;height:300px"></canvas>');
});
await server.listen();
let browser;
try{
  browser=await chromium.launch(softwareCompositor());
  const page=await browser.newPage({viewport:{width:1100,height:760}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',entry=>{if(entry.type()==='error')errors.push(entry.text());if(process.env.HARP_LOG)console.error(entry.text());});
  await page.goto(server.resolvedUrls.local[0]+'harp-measure?smoke=1');
  const result=await page.evaluate(async()=>{
    const {HarpModel}=await import('/src/harp/geometry.ts');
    const {LightStage}=await import('/src/harp/visual.ts');
    const model=new HarpModel(),canvas=document.querySelector('canvas');
    const stage=new LightStage(canvas,model);
    if(!stage.renderer)throw Error('WebGL2 unavailable');
    const gl=stage.renderer.getContext();
    const upload=gl.bufferSubData.bind(gl);
    let writeBytes=0;
    gl.bufferSubData=(target,offset,data,srcOffset,length)=>{
      writeBytes+=(length||data.length-(srcOffset||0))*data.BYTES_PER_ELEMENT;
      return length===undefined?upload(target,offset,data):upload(target,offset,data,srcOffset,length);
    };
    model.defaultStrings(60,[0,2,4,5,7,9,11],0);
    stage.setConfig({quality:'high',bloom:false});
    const tick=()=>stage.update(1/60,1100);
    tick();
    // Deterministic CPU work alongside noisy wall time: count real per-strand
    // uniform color conversions over one frame. Restore before timing.
    let strandColorWrites=0;
    const restores=[];
    stage.scene.traverse(o=>{
      const uniforms=o.material?.uniforms;
      if(!uniforms?.uPluck)return;
      const color=uniforms.uColor.value,original=color.setHSL;
      color.setHSL=function(...args){strandColorWrites++;return original.apply(this,args);};
      restores.push(()=>{color.setHSL=original;});
    });
    writeBytes=0;tick();
    restores.forEach(restore=>restore());
    // The injected delta is synthetic; do not express it as an FPS result.
    const stats=()=>{
      const {drawCalls,triangles,bloomActive,fallback}=stage.getStats();
      return {drawCalls,triangles,bloomActive,fallback};
    };
    const idle=stats(),idleSubDataBytes=writeBytes;
    model.strike(3,1000,.85,.35);
    model.update(1/60);
    const images={};
    for(const effect of ['classic','electric','plasma','stardust','liquid','minimal']){
      stage.setStringFX(effect);tick();
      images[effect]=canvas.toDataURL();
    }
    stage.setStringFX('classic');
    stage.setConfig({quality:'power',particles:1});
    tick();const power=stats();
    // Force many successive bursts to traverse more than one 512-slot cycle.
    // Sample a single burst after every previous set of particles expires.
    let missingBursts=0;
    for(let i=0;i<48;i++){
      stage.emitSparks({x:.5,y:.5},1);
      tick();
      if(!stage.getStats().particles)missingBursts++;
      for(let j=0;j<8;j++)stage.update(.1,1100);
    }
    stage.setConfig({quality:'high',bloom:true});tick();
    const bloom=stats();
    stage.setConfig({quality:'high',bloom:false});
    // This final section deliberately suppresses GPU submission. It measures
    // stage-side JS preparation only: no physics step, GPU or frame timing.
    const render=stage.renderer.render;
    stage.renderer.render=()=>{};
    const prep=()=>{
      const t=performance.now();
      for(let i=0;i<2000;i++)tick();
      return performance.now()-t;
    };
    prep();
    const prepTimes=Array.from({length:9},prep).sort((a,b)=>a-b);
    stage.renderer.render=render;
    stage.dispose();
    return {idle,power,bloom,strandColorWrites,idleSubDataBytes,missingBursts,prepMs:+prepTimes[4].toFixed(3),images};
  });
  assert.deepEqual(errors,[]);
  assert.ok(result.bloom.bloomActive&&!result.bloom.fallback,'active bloom, no fallback');
  for(const [fx,url] of Object.entries(result.images)){
    const png=Buffer.from(url.split(',')[1],'base64');
    if(process.env.HARP_IMAGE_PREFIX)writeFileSync(process.env.HARP_IMAGE_PREFIX+fx+'.png',png);
    result.images[fx]=createHash('sha256').update(png).digest('hex');
  }
  assert.equal(new Set(Object.values(result.images)).size,6,'all six effects must be distinguishable');
  assert.equal(result.idle.triangles,3794,'preserve three 80-sample layers and the backdrop');
  assert.equal(result.power.triangles,2530,'preserve both power layers');
  if(!process.argv.includes('--baseline')){
    assert.ok(result.idle.drawCalls<=9&&result.power.drawCalls<=9);
    assert.ok(result.strandColorWrites<=8);
    assert.equal(result.idleSubDataBytes,0);
    assert.equal(result.missingBursts,0);
  }
  console.log(JSON.stringify({browser:browser.version(),canvas:'480x300',burstCount:48,
    timing:'Median JS prep of 2000 ticks over 9 runs; excludes GPU, physics, camera and audio.',...result},null,2));
}finally{
  await browser?.close();
  await server.close();
}
