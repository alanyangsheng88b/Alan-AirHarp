import {pianoBlack} from './piano-model.ts';

// Camera-relative input only: normalized image coordinates, not metric depth.
export type GesturePoint={x:number;y:number;z:number};
export type GestureHand={id:string;landmarks:readonly GesturePoint[];score:number};
export type GestureMode='desk'|'air';
export type GestureEvent={id:string;midi:number;velocity:number;down:boolean};
export const fingerTips=[4,8,12,16,20] as const;
export const handEdges=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]] as const;
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));

export type CalibrationPoint={x:number;y:number};
export type CalibrationQuad=readonly [CalibrationPoint,CalibrationPoint,CalibrationPoint,CalibrationPoint];
export type GestureSettings={quad?:CalibrationQuad;mode:GestureMode;left:number;right:number;top:number;bottom:number;threshold:number;low:number;high:number};

// Projective mapping from unit piano space to camera quadrilateral (TL, TR, BR, BL).
function solveProjection(q:CalibrationQuad){
 if(!q.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))return null;
 const cross=q.map((p,i)=>{const a=q[(i+1)%4],b=q[(i+2)%4];return (a.x-p.x)*(b.y-a.y)-(a.y-p.y)*(b.x-a.x);});
 if(!cross.every(v=>v>1e-5))return null;
 const [p0,p1,p2,p3]=q,dx1=p1.x-p2.x,dx2=p3.x-p2.x,dx3=p0.x-p1.x+p2.x-p3.x,dy1=p1.y-p2.y,dy2=p3.y-p2.y,dy3=p0.y-p1.y+p2.y-p3.y,det=dx1*dy2-dx2*dy1;if(Math.abs(det)<1e-8)return null;
 const g=(dx3*dy2-dx2*dy3)/det,h=(dx1*dy3-dx3*dy1)/det;
 return {a:p1.x-p0.x+g*p1.x,b:p3.x-p0.x+h*p3.x,c:p0.x,d:p1.y-p0.y+g*p1.y,e:p3.y-p0.y+h*p3.y,f:p0.y,g,h};
}
// A projected overlay asks for the same matrix at every corner of every key.
// Keep one snapshot and invalidate it even if a calibration handle is edited in place.
let projection:{corners:CalibrationPoint[];matrix:ReturnType<typeof solveProjection>}|undefined;
function homography(q:CalibrationQuad) {
 const previous=projection;
 if(previous && q.every((p,i)=>p.x===previous.corners[i].x && p.y===previous.corners[i].y)) return previous.matrix;
 projection={corners:q.map(({x,y})=>({x,y})),matrix:solveProjection(q)};
 return projection.matrix;
}
export function validCalibrationQuad(q:CalibrationQuad){return homography(q)!==null;}
export function pianoToCamera(u:number,v:number,s:GestureSettings):CalibrationPoint{
 const m=s.quad&&homography(s.quad);if(m){const w=m.g*u+m.h*v+1;return{x:(m.a*u+m.b*v+m.c)/w,y:(m.d*u+m.e*v+m.f)/w};}
 return{x:s.left+u*(s.right-s.left),y:s.top+v*(s.bottom-s.top)};
}
export function cameraToPiano(x:number,y:number,s:GestureSettings):CalibrationPoint|null{
 if(!Number.isFinite(x)||!Number.isFinite(y))return null;
 if(s.quad){const m=homography(s.quad);if(!m)return null;const a=m.a-x*m.g,b=m.b-x*m.h,c=x-m.c,d=m.d-y*m.g,e=m.e-y*m.h,f=y-m.f,det=a*e-b*d;if(Math.abs(det)<1e-8)return null;return{x:(c*e-b*f)/det,y:(a*f-c*d)/det};}
 if(s.right<=s.left||s.bottom<=s.top)return null;return{x:(x-s.left)/(s.right-s.left),y:(y-s.top)/(s.bottom-s.top)};
}
// Keep the overlay's key geometry (.62 wide, .56 tall) in calibrated piano space.
function whiteNotes(s:GestureSettings) {
 const white:number[]=[];
 for(let m=s.low;m<=s.high;m++) if(!pianoBlack(m)) white.push(m);
 return white;
}
function inside(p:CalibrationPoint|null):p is CalibrationPoint {
 return !!p && p.x>=0 && p.x<1 && p.y>=0 && p.y<=1;
}
function noteAt(p:CalibrationPoint,white:readonly number[]) {
 const u=p.x*white.length, edge=Math.round(u);
 if(p.y<.56 && Math.abs(u-edge)<.31 && edge>0 && edge<white.length && white[edge]-white[edge-1]===2) return white[edge]-1;
 return white[Math.floor(u)]??null;
}
export function cameraPianoKey(x:number,y:number,s:GestureSettings):number|null {
 const p=cameraToPiano(x,y,s);
 return inside(p)?noteAt(p,whiteNotes(s)):null;
}

type Finger={
 base:number; filtered:number; raw:number; softOnset:number; midi:number|null; armed:boolean;
 contact:CalibrationPoint|null; outsideSince:number|null;
};
type Track={at:number;palm:CalibrationPoint;fingers:Finger[]};
const observationGapMs=180, lostHandMs=140, edgeGraceMs=65;
const fingerId=(hand:string,i:number)=>'hand'+hand+':'+i;

// Small deviations are smoothed in *white key widths*, not screen pixels. A leap
// bypasses smoothing on that axis. Air mode needs raw y for vertical strikes.
function stablePoint(p:CalibrationPoint,prev:CalibrationPoint|null,width:number,dt:number,mode:GestureMode) {
 if(!prev) return p;
 const keep=Math.exp(-dt/.04), dx=prev.x-p.x, dy=prev.y-p.y;
 return {
  x:Math.abs(dx)*width<.22?p.x+keep*dx:p.x,
  y:mode==='desk' && Math.abs(dy)<.06?p.y+keep*dy:p.y,
 };
}

function palmSize(h:GestureHand){
 const palm=h.landmarks[9],wrist=h.landmarks[0];
 return Math.hypot(palm.x-wrist.x,palm.y-wrist.y);
}
function usable(h:GestureHand) {
 return h.landmarks.length===21 && Number.isFinite(h.score) && h.score>=.5 &&
  h.landmarks.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z)) &&
  palmSize(h)>=.04;
}
function distance(a:CalibrationPoint,b:CalibrationPoint){
 return Math.hypot(a.x-b.x,a.y-b.y);
}

function selectHands(hands:readonly GestureHand[],tracks:Map<string,Track>,now:number) {
 const selected=new Map<string,GestureHand>();
 const candidates=hands.filter(usable);
 const l=tracks.get('left'), r=tracks.get('right');
 // If the classifier flips or duplicates labels but both previous palm
 // positions still have a unique nearby match, do not swap five note owners.
 // Near a crossing, position alone is ambiguous: trust the classifier instead.
 if(candidates.length===2 && l && r && now-Math.min(l.at,r.at)<=observationGapMs &&
    candidates.every(h=>h.id==='left'||h.id==='right')){
  const limit=Math.min(.14,distance(l.palm,r.palm)*.4);
  const left=candidates.find(h=>distance(h.landmarks[9],l.palm)<limit);
  const right=candidates.find(h=>distance(h.landmarks[9],r.palm)<limit);
  if(left && right){
   selected.set('left',left.id==='left'?left:{...left,id:'left'});
   selected.set('right',right.id==='right'?right:{...right,id:'right'});
   return selected;
  }
 }
 for(const h of candidates){
  const other=selected.get(h.id);
  // Handedness is not a unique tracking ID. During a label collision prefer
  // the continuing palm and let the absent hand use its normal dropout grace.
  if(other){
   const track=tracks.get(h.id);
   if(track && now-track.at<=observationGapMs){
    const dist=({x,y}:GesturePoint)=>Math.hypot(track.palm.x-x,track.palm.y-y);
    if(dist(other.landmarks[9])<=dist(h.landmarks[9])) continue;
   }else if(other.score>=h.score) continue;
  }
  selected.set(h.id,h);
 }
 return selected;
}

export class GesturePiano {
 private tracks=new Map<string,Track>();
 private lastFrame=-Infinity;
 private visible:GestureHand[]=[];
 // Calibration keeps only normalized offsets, not images or frames.
 private neutral=new Map<string,{desk:number;air:number}>();

 get currentHands():readonly GestureHand[]{return this.visible;}
 get status(){
  let held=0;
  for(const track of this.tracks.values()) for(const f of track.fingers) if(f.midi!==null) held++;
  return {hands:this.visible.length,held,occluded:this.tracks.size-this.visible.length};
 }

 canCalibrate(hands:readonly GestureHand[]){
  return hands.length>=1 && hands.length<=2 && hands.every(usable) &&
   new Set(hands.map(h=>h.id)).size===hands.length;
 }

 // The panel supplies one stabilized reference pose. Never overwrite a live
 // note without giving the caller a chance to release it via reset().
 calibrate(hands:readonly GestureHand[]){
  if(this.status.held || !this.canCalibrate(hands)) return false;
  this.reset();
  for(const h of hands){
   const size=palmSize(h),palm=h.landmarks[9];
   for(const [i,tip] of fingerTips.entries()){
    const p=h.landmarks[tip];
    this.neutral.set(fingerId(h.id,i),{desk:(p.z-palm.z)/size,air:(p.y-palm.y)/size});
   }
  }
  return true;
 }

 private release(id:string,track:Track,out:GestureEvent[]) {
  track.fingers.forEach((f,i)=>{
   if(f.midi!==null) out.push({id:fingerId(id,i),midi:f.midi,velocity:0,down:false});
  });
  this.tracks.delete(id);
 }

 reset(keepNeutral=false):GestureEvent[]{
  const out:GestureEvent[]=[];
  for(const [id,track] of this.tracks) this.release(id,track,out);
  this.lastFrame=-Infinity;
  this.visible=[];
  if(!keepNeutral) this.neutral.clear();
  return out;
 }

 update(hands:readonly GestureHand[],now:number,s:GestureSettings):GestureEvent[] {
  if(!Number.isFinite(now) || now<=this.lastFrame) return [];
  const previousFrame=this.lastFrame;
  this.lastFrame=now;
  const out:GestureEvent[]=[],selected=selectHands(hands,this.tracks,now);
  for(const [id,track] of this.tracks){
   if(now-track.at>(selected.has(id)?observationGapMs:lostHandMs)) this.release(id,track,out);
  }
  this.visible=Array.from(selected.values());
  if(!selected.size) return out;
  const white=whiteNotes(s);
  for(const [label,h] of selected){
   const palm=h.landmarks[9],size=palmSize(h);
   const track:Track=this.tracks.get(label)??{at:now,palm,fingers:[]};
   const dt=Math.max(.008,(now-track.at)/1000);
   for(const [i,tip] of fingerTips.entries()){
    const id=fingerId(label,i), p=h.landmarks[tip];
    const relative=s.mode==='desk'?(p.z-palm.z)/size:(p.y-palm.y)/size;
    const raw=cameraToPiano(p.x,p.y,s);
    const f=track.fingers[i];
    if(!f){
     const base=this.neutral.get(id)?.[s.mode]??relative;
     track.fingers[i]={base,filtered:relative,raw:relative,softOnset:0,midi:null,armed:relative-base<s.threshold*.45,
      contact:inside(raw)?raw:null,outsideSince:null};
     continue;
    }
    const last=f.filtered,previous=f.raw;
    f.raw=relative;
    // Follow slow rest-angle drift only in the neutral zone. An attack or
    // sustain must not move its own release target as time passes.
    if(f.midi===null && f.armed && Math.abs(relative-f.base)<s.threshold*.65 &&
       Math.abs(relative-previous)<dt*.45){
     f.base+=(relative-f.base)*(1-Math.exp(-dt/.19));
    }
    f.filtered+=(relative-last)*(1-Math.exp(-dt/.035));
    const depth=f.filtered-f.base, speed=(f.filtered-last)/dt;
    const rawDepth=relative-f.base, previousDepth=previous-f.base, lifted=depth<s.threshold*.45;
    const continuous=track.at===previousFrame;
    const decisive=rawDepth>=s.threshold*1.7;
    // A quick tap may only show one rest frame before the next attack.
    // Match the real rest/restrike pair without dropping a note on one noisy
    // frame, and never infer a repeat through a tracking gap.
    const restrike=f.midi!==null && inside(raw) && continuous && previousDepth<=s.threshold*.2 && decisive && speed>.15;

    f.contact=inside(raw)?stablePoint(raw,f.contact,white.length,dt,s.mode):null;
    // Brief edge jitter can sustain an existing contact, never start a new
    // one. Lifting or moving clearly outside still releases immediately.
    if(f.contact) f.outsideSince=null;
    else f.outsideSince??=now;
    const near=raw && raw.x*white.length>=-.14 && (raw.x-1)*white.length<=.14 &&
     raw.y>=-.04 && raw.y<=1.04;
    const left=f.outsideSince!==null && (!near || now-f.outsideSince>=edgeGraceMs);
    if(f.midi!==null && (lifted || left || restrike)){
     out.push({id,midi:f.midi,velocity:0,down:false});
     f.midi=null;
    }
    if(lifted || restrike) f.armed=true;
    else if(!f.contact && depth>=s.threshold) f.armed=false; // entering while depressed isn't an attack
    // Soft strikes need corroboration. Decisive ones still sound on the
    // first threshold crossing, even at mobile camera cadence.
    const confirmed=decisive || (continuous && previousDepth>=s.threshold*.65);
    // At low camera rates the onset may already be over on the sample that
    // confirms a soft strike. Carry only one frame, never across an occlusion.
    const attackSpeed=continuous?Math.max(speed,f.softOnset):speed;
    f.softOnset=!confirmed && f.contact && f.armed && rawDepth>=s.threshold ? speed : 0;
    if(f.midi===null && f.armed && f.contact && depth>=s.threshold &&
       rawDepth>=s.threshold && confirmed && attackSpeed>.15){
     const key=noteAt(f.contact,white);
     if(key===null) continue;
     const bend=clamp(Math.abs(p.z-h.landmarks[tip-1].z)/size,0,1);
     f.midi=key; f.armed=false;
     out.push({id,midi:key,velocity:clamp(.20+attackSpeed*.065+depth*.18+bend*.12,.12,1),down:true});
    }
   }
   track.palm={x:palm.x,y:palm.y};
   track.at=now;
   this.tracks.set(label,track);
  }
  return out;
 }
}
