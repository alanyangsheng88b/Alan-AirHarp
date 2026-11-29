import type {VJEvent} from './audio-reactive';
// Screen-space local feedback, deliberately separate from GPU fluid simulation.
export class SpatialFeedback{
 readonly canvas=document.createElement('canvas');
 private hits:VJEvent[]=[];
 private ctx=this.canvas.getContext('2d');
 constructor(){this.canvas.className='global-vj-spatial';this.canvas.setAttribute('aria-hidden','true');}
 clear(){this.hits=[];this.ctx?.clearRect(0,0,this.canvas.width,this.canvas.height);}
 render(events:readonly VJEvent[],clock:number){
  const ctx=this.ctx,w=this.canvas.clientWidth,h=this.canvas.clientHeight;if(!ctx||!w||!h)return;
  const d=Math.min(2,window.devicePixelRatio||1);if(this.canvas.width!==Math.round(w*d)||this.canvas.height!==Math.round(h*d)){this.canvas.width=Math.round(w*d);this.canvas.height=Math.round(h*d);}
  this.hits.push(...events.filter(e=>e.position));this.hits=this.hits.filter(e=>clock>=e.at-.15&&clock-e.at<.85).slice(-96);
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);
  ctx.globalCompositeOperation='lighter';
  for(const e of this.hits){const p=e.position!,age=Math.max(0,clock-e.at),alpha=Math.max(0,1-age/.85)*e.velocity,hue=((e.midi%12)+12)%12*30;
   ctx.strokeStyle='hsla('+hue+',95%,70%,'+alpha+')';ctx.lineWidth=1.5+e.velocity*2;
   const radius=5+age*Math.min(w,h)*.55;ctx.beginPath();ctx.arc(p.x*w,p.y*h,radius,0,Math.PI*2);ctx.stroke();
  }
  ctx.globalCompositeOperation='source-over';
 }
}
