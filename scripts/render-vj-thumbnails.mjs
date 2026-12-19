// Rebuild the six visual preset cards from our own live scene factories.
// No camera, audio permissions, external images or production playback.
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';
import {writeFile} from 'node:fs/promises';
const server=await createServer({configFile:false,appType:'custom',server:{host:'127.0.0.1',port:0},logLevel:'error'});
server.middlewares.use('/studio-frames',(_req,res)=>{
  res.setHeader('Content-Type','text/html');
  res.end('<!doctype html><link rel="icon" href="data:,"><canvas></canvas>');
});
await server.listen();
let browser;
try{
  browser=await chromium.launch(softwareCompositor());
  const page=await browser.newPage({viewport:{width:1100,height:760}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',entry=>{if(entry.type()==='error')errors.push(entry.text());});
  await page.goto(server.resolvedUrls.local[0]+'studio-frames');
  const image=await page.evaluate(async()=>{
    const {scenes}=await import('/src/vj/scenes.ts');
    const {generateSceneFrames,sceneFrame}=await import('/src/vj/thumbnail-cache.ts');
    const failed=await generateSceneFrames(()=>{});
    const picks=['crystal','galaxy','tunnel','ocean','laser','kaleido'];
    const sheet=document.querySelector('canvas');sheet.width=480;sheet.height=180;
    const ctx=sheet.getContext('2d');
    for(const [i,id] of picks.entries()){
      const frame=sceneFrame(scenes.findIndex(s=>s.id===id));
      if(!frame)throw Error('No preview: '+id+' '+JSON.stringify(failed));
      ctx.drawImage(frame,(i%3)*160,Math.floor(i/3)*90);
    }
    return sheet.toDataURL('image/webp',.88);
  });
  if(errors.length)throw Error(errors.join(';'));
  if(!image.startsWith('data:image/webp;base64,'))throw Error('No WebP encoder');
  await writeFile('src/vj/look-sheet.css','/* Generated from six live VJ engines by scripts/render-vj-thumbnails.mjs. */\n.vj-look-card i{background-image:url("'+image+'")}\n');
  if(process.env.VJ_SHEET)await writeFile(process.env.VJ_SHEET,Buffer.from(image.split(',')[1],'base64'));
}finally{await browser?.close();await server.close();}
