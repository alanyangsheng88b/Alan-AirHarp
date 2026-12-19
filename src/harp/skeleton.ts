import type { TrackedHand } from '../hand-tracking';
import type { Vec2, LightString } from './geometry';
const JOINTS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
export function mapCameraPoint(raw:Vec2, video:HTMLVideoElement,rect:DOMRect,mirror:boolean):Vec2 {
  const vw=video.videoWidth||rect.width,vh=video.videoHeight||rect.height;
  const scale=Math.max(rect.width/vw,rect.height/vh);
  const rw=vw*scale,rh=vh*scale;
  let x=((rect.width-rw)*.5+raw.x*rw)/rect.width;
  const y=((rect.height-rh)*.5+raw.y*rh)/rect.height;
  if(mirror)x=1-x;
  return {x,y};
}
export function drawHands(canvas:HTMLCanvasElement,video:HTMLVideoElement,hands:TrackedHand[],mirror:boolean):void {
  const rect=canvas.getBoundingClientRect(),scale=Math.min(window.devicePixelRatio,matchMedia('(pointer: coarse)').matches?1.25:2);
  const width=Math.round(rect.width*scale),height=Math.round(rect.height*scale);
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  const ctx=canvas.getContext('2d');if(!ctx)return;
  ctx.clearRect(0,0,width,height);ctx.lineCap='round';ctx.lineJoin='round';
  for(const hand of hands){
    const pts=hand.landmarks.map(p=>mapCameraPoint(p,video,rect,mirror));
    ctx.strokeStyle=hand.hand==='right'?'rgba(90,230,255,.54)':'rgba(210,126,255,.55)';
    ctx.lineWidth=2*scale;
    ctx.beginPath();for(const [a,b] of JOINTS){ctx.moveTo(pts[a].x*width,pts[a].y*height);ctx.lineTo(pts[b].x*width,pts[b].y*height);}ctx.stroke();
    for(let i=0;i<pts.length;i++){
      const p=pts[i];ctx.beginPath();ctx.arc(p.x*width,p.y*height,(i===4||i===8?4:2)*scale,0,Math.PI*2);
      ctx.fillStyle=i===4||i===8?'#b6ffff':'rgba(190,170,255,.65)';ctx.fill();
    }
  }
}

/** Accessible 2D light-pass above WebGL: soft glow, damped wave and
 * multi-pixel string thickness even on GPUs with limited WebGL line width.
 * The physical source of truth remains the shared Three.js HarpModel. */
export function drawLightStringOverlay(canvas:HTMLCanvasElement,strings:LightString[],now:number):void{
  const ctx=canvas.getContext('2d');if(!ctx)return;
  const w=canvas.width,h=canvas.height;
  if(!w||!h)return;
  ctx.save();ctx.lineCap='round';ctx.globalCompositeOperation='screen';
  for(const s of strings){
    const secs=Number.isFinite(s.lastPluck) ? (now-s.lastPluck)/1000 : 0;
    const hue=184+Math.round(s.color*90);
    const trace=()=>{
      ctx.beginPath();
      const dx=(s.b.x-s.a.x)*w,dy=(s.b.y-s.a.y)*h;
      const length=Math.max(1,Math.hypot(dx,dy));
      const nx=-dy/length,ny=dx/length;
      for(let i=0;i<=54;i++){
        const t=i/54;
        const v=s.energy*Math.sin(t*Math.PI)*Math.sin(secs*22+s.phase)*8;
        const x=(s.a.x+(s.b.x-s.a.x)*t)*w+nx*v;
        const y=(s.a.y+(s.b.y-s.a.y)*t)*h+ny*v;
        if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
    };
    ctx.strokeStyle='hsla('+hue+',100%,64%,.16)';
    ctx.shadowBlur=22;ctx.shadowColor='hsla('+hue+',100%,70%,.9)';ctx.lineWidth=9;
    trace();ctx.stroke();
    ctx.strokeStyle='hsla('+hue+',100%,68%,.50)';
    ctx.shadowBlur=14;ctx.lineWidth=3.4;trace();ctx.stroke();
    ctx.strokeStyle='rgba(220,249,255,'+(.72+s.energy*.28)+')';
    ctx.shadowBlur=6;ctx.lineWidth=1.2;trace();ctx.stroke();
  }
  ctx.restore();
}
