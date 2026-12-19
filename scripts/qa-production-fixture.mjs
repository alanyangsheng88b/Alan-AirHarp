// Optional isolated browser-test origin. Without AIRHARP_TEST_DIST the
// existing CI deployable Vite server and every browser assertion are unchanged.
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';

export async function useProductionFixture(context,url){
 const dist=process.env.AIRHARP_TEST_DIST;
 if(!dist)return;
 const root=resolve(dist),origin=new URL(url).origin;
 // AudioWorklet blob URLs share their creator's origin but are not HTTP files.
 await context.route(u=>(u.protocol==='http:'||u.protocol==='https:')&&u.origin===origin,async route=>{
  const urlPath=decodeURIComponent(new URL(route.request().url()).pathname);
  const file=resolve(root,'.'+(urlPath==='/'?'/index.html':urlPath));
  if(!file.startsWith(root+sep)||!(await stat(file).catch(()=>null))?.isFile())return route.fulfill({status:404});
  await route.fulfill({path:file});
 });
}
