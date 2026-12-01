/** Captured from the actual VJ renderer, never fabricated previews. Session-only. */
const frames=new Map<number,HTMLCanvasElement>();let revision=0;
export function cacheSceneFrame(scene:number,canvas:HTMLCanvasElement){if(frames.has(scene)||canvas.width<2||canvas.height<2)return;const c=document.createElement('canvas');c.width=160;c.height=90;const g=c.getContext('2d');if(!g)return;g.drawImage(canvas,0,0,160,90);frames.set(scene,c);revision++;}
export const sceneFrame=(scene:number)=>frames.get(scene);
export const frameRevision=()=>revision;
