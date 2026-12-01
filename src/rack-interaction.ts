export type RackView={x:number;y:number;w:number;h:number};
export type RackPoint={x:number;y:number};
export function zoomRackView(v:RackView,factor:number,anchor:RackPoint):RackView{const w=Math.max(240,Math.min(1440,v.w*factor)),h=w*470/720;return {x:anchor.x-(anchor.x-v.x)*w/v.w,y:anchor.y-(anchor.y-v.y)*h/v.h,w,h};}
export function nearestRackPort<T extends RackPoint>(point:RackPoint,ports:readonly T[],radius:number):T|undefined{let best:T|undefined,distance=radius;for(const p of ports){const d=Math.hypot(point.x-p.x,point.y-p.y);if(d<distance){distance=d;best=p;}}return best;}
