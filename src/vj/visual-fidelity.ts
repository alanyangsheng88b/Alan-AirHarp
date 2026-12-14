// A CSS pixel is not a GPU pixel. Bound both the framebuffer's longest
// edge and pixel area before allocating multiple full-size film buffers.
export const VISUAL_FRAME_PIXELS=2_800_000;
export const VISUAL_FRAME_EDGE=2560;
const size=(value:number)=>Number.isFinite(value)&&value>1?value:1;
export function visualScaleCeiling(requested:number,width:number,height:number,mobile:boolean,transition:boolean){
 const scale=Number.isFinite(requested)?Math.min(1.5,Math.max(.65,requested)):1;
 const w=size(width),h=size(height);
 return Math.min(scale,mobile?(transition?.6:.8):1.5,VISUAL_FRAME_EDGE/Math.max(w,h),Math.sqrt(VISUAL_FRAME_PIXELS/(w*h)));
}
// Do not select an expensive film tier while the adaptive pixel scale is
// already giving up detail to stay within the device's frame budget.
export type VisualFilmTier=.65|1|1.5;
export function visualFilmQuality(requested:number,effective:number,mobile:boolean,previous:VisualFilmTier=1):VisualFilmTier{
 // Separate enter/exit thresholds prevent repeated texture allocation when
 // adaptive resolution hovers around a tier boundary.
 const standardFloor=previous===.65?.77:.73;
 const highFloor=previous===1.5?1.12:1.18;
 if(!Number.isFinite(effective)||effective<standardFloor||requested<=.65)return .65;
 return !mobile&&effective>=highFloor&&requested>1?1.5:1;
}
