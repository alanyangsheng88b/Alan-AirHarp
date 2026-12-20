import {DEFAULT_TENSION,normalizedTension,geometryMidi} from './music.ts';
import {closestCurve,curvePoints,elasticImpulse,stepElastic,elasticGrab,elasticMove,elasticRelease,elasticDrop,elasticDamp,elasticIsHeld,elasticCancel,type ElasticRelease} from './elastic-string.ts';
export type Vec2 = { x: number; y: number };
export type StringPhysics = 'classic'|'elastic'|'hybrid';
export type LightString = { id: number; a: Vec2; b: Vec2; midi: number; color: number; energy: number; born: number; lastPluck: number; phase: number; volume: number; sustain: number; locked: boolean; lastPosition: number; tension?:number; manualMidi?:boolean; damping?:number; elasticity?:number; sensitivity?:number; physics?:StringPhysics; width?:number };
export type Strike = { id: number; point: Vec2; speed: number; velocity: number; t: number; observedAt?:number; position: number; direction?:number; release?:ElasticRelease };
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.y * b.y;
const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
const cross = (a: Vec2, b: Vec2) => a.x * b.y - a.y * b.x;
export const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
export const interpolate = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export function closestPointOnString(p: Vec2, a: Vec2, b: Vec2): { point: Vec2; t: number; distance: number } {
  const ab = sub(b, a);
  const t = clamp(dot(sub(p, a), ab) / Math.max(dot(ab, ab), 1e-10), 0, 1);
  const point = interpolate(a, b, t);
  return { point, t, distance: distance(p, point) };
}
/** Continuous swept-fingertip collision: movement segment MUST cross a string.
 * A proximity-only gesture is intentionally NOT a hit. */
export function sweptIntersection(previous: Vec2, current: Vec2, a: Vec2, b: Vec2, endpointMargin=.025):
  { point: Vec2; position: number; depth: number; progress:number } | null {
  const r = sub(current, previous), s = sub(b, a);
  const den = cross(r, s);
  if (Math.abs(den) < 1e-8) return null;
  const ap = sub(a, previous);
  const motionT = cross(ap, s) / den;
  const stringT = cross(ap, r) / den;
  // Endpoint grazing is not treated as a pluck; avoids accidental edge noise.
  if (motionT < 0 || motionT > 1 || stringT < endpointMargin || stringT > 1-endpointMargin) return null;
  const normalSpeed = Math.abs(cross(r, s)) / Math.max(Math.hypot(s.x, s.y), 1e-8);
  return { point: interpolate(previous, current, motionT), position: stringT, depth: normalSpeed, progress:motionT };
}
type Prev = { point: Vec2; at: number };
export class ContinuousStringCollider {
  private previous = new Map<string, Prev>();
  private cooled = new Map<string, number>();
  private lastPluck = new Map<number, number>();
  private lastSweptDirection=new Map<number,{pointer:string;direction:number}>();
  private rapidReturn=false;
  setRapidReturn(enabled:boolean){this.rapidReturn=enabled;}
  private readonly minSpeed: number;
  private triggerRatio=1;
  private contactRatio=1;
  configureTrigger(speedRatio:number, contactRatio:number){this.triggerRatio=clamp(speedRatio,.65,1.45);this.contactRatio=clamp(contactRatio,.7,1.45);}
  private readonly cooldownMs: number;
  private maxGapMs:number; private minMovement:number;
  private contacts=new Map<string,{pointer:string;string:LightString;grip:string;side:number;anchor:Vec2;normal:Vec2;position:number;start:number}>();
  private touched=new Set<string>();
  private readonly onTouch?: (id:number)=>void;
  constructor(minSpeed = 0.14, cooldownMs = 95,maxGapMs=140,minMovement=.009,onTouch?:(id:number)=>void) { this.minSpeed = minSpeed; this.cooldownMs = cooldownMs;this.maxGapMs=maxGapMs;this.minMovement=minMovement;this.onTouch=onTouch; }
  sample(pointerId: string, point: Vec2, now: number, strings: LightString[], enabled = true): Strike[] {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(now)) return [];
    const before = this.previous.get(pointerId);
    // Ignore stale or duplicate timestamps without destroying the last real point.
    if(!enabled){this.lost(pointerId);return [];}
    if(before&&now<=before.at)return [];
    this.previous.set(pointerId,{point,at:now});
    if(!before)return [];
    const dt=(now-before.at)/1000;
    if(dt>this.maxGapMs/1000){this.lost(pointerId);this.previous.set(pointerId,{point,at:now});return [];}  // reject discontinuities and tracking loss
    const d = distance(before.point, point);
    const speed = d / dt;
    const moving=speed>=this.minSpeed*this.triggerRatio&&d>=this.minMovement*this.triggerRatio;
    const hits: Strike[] = [];
    if(this.onTouch)for(const [key,c] of this.contacts)if(c.pointer===pointerId&&!strings.includes(c.string)){elasticDrop(c.string,c.grip);this.contacts.delete(key);}
    for (const string of strings) {
      const key=pointerId+':'+string.id;
      const contact=this.contacts.get(key);
      const ready=now-(this.cooled.get(key)??-Infinity)>=this.cooldownMs&&now-(this.lastPluck.get(string.id)??-Infinity)>=70;
      if(contact){
        const signed=dot(sub(point,contact.anchor),contact.normal)*contact.side;
        if(signed>.035||now-contact.start>1200||distance(point,contact.anchor)>.14){
          elasticDrop(string,contact.grip);this.contacts.delete(key);
          // A fast, valid movement can cross the string before exceeding the
          // grip radius. Drop the grip but continue through the swept test.
          if(signed>=0||now-contact.start>1200||
            dot(sub(before.point,contact.anchor),contact.normal)*contact.side<=0)continue;
        }else{
        elasticMove(string,contact.grip,point,now);
        if(signed<-.014){
          const release=elasticRelease(string,contact.grip);this.contacts.delete(key);
          if(ready&&release){
            this.cooled.set(key,now);this.lastPluck.set(string.id,now);this.lastSweptDirection.delete(string.id);
            hits.push({id:string.id,point:release.point,position:release.position,speed,velocity:clamp(Math.max(release.velocity,.16+speed*.35),.12,1),t:now,release});
          }
        }
        continue;
        }
      }
      if(this.onTouch&&!elasticIsHeld(string)){
        const near=closestCurve(string,point),old=closestCurve(string,before.point);
        const len=Math.max(.0001,distance(string.a,string.b)),normal={x:-(string.b.y-string.a.y)/len,y:(string.b.x-string.a.x)/len};
        const side0=dot(sub(before.point,near.point),normal),side1=dot(sub(point,near.point),normal);
        if(near.distance>.03)this.touched.delete(key);
        if(!moving&&near.distance<.012&&string.energy>.015&&!this.touched.has(key)){
          this.touched.add(key);elasticDamp(string);this.onTouch(string.id);
        }
        if(moving&&ready&&near.t>.045&&near.t<.955&&near.distance<.024*this.contactRatio&&old.distance>.018*this.contactRatio&&Math.abs(side0)-Math.abs(side1)>.004&&side0*side1>0){
          const grip='contact:'+key;
          this.onTouch(string.id);elasticDamp(string);
          const anchor=closestCurve(string,point).point;
          if(elasticGrab(string,grip,near.t,point,now)){
            this.contacts.set(key,{pointer:pointerId,string,grip,side:side0>0?1:-1,anchor,normal,position:near.t,start:now});continue;
          }
        }
      }
      if(!moving)continue;
      const points=curvePoints(string);
      let c: ReturnType<typeof sweptIntersection>=null;
      for(let i=0;i<points.length-1;i++){
        const hit=sweptIntersection(before.point,point,points[i],points[i+1],0);
        if(!hit)continue;
        const position=(i+hit.position)/(points.length-1);
        if(position<.025||position>.975||hit.depth/dt<this.minSpeed*this.triggerRatio*.25)continue;
        if(!c||distance(before.point,hit.point)<distance(before.point,c.point))c={...hit,position};
      }
      if (!c || c.depth / dt < this.minSpeed * 0.25) continue;
      const direction=Math.sign(cross(sub(string.b,string.a),sub(point,before.point)))||1;
      const prior=this.lastSweptDirection.get(string.id);
      // Fast mode only: a genuine return needs the same pointer, opposite
      // direction and an observed excursion on both sides. Keep the normal
      // cooldown for all jitter, elastic releases and inter-hand duplicates.
      const rearmed=this.rapidReturn&&prior?.pointer===pointerId&&prior.direction===-direction&&
        now-(this.lastPluck.get(string.id)??now)>=35&&c.depth*c.progress>=.026&&c.depth*(1-c.progress)>=.026;
      if(!ready&&!rearmed)continue;
      this.cooled.set(key, now);
      this.lastPluck.set(string.id, now);this.lastSweptDirection.set(string.id,{pointer:pointerId,direction});
      hits.push({ id: string.id, point: c.point, position: c.position, speed, velocity: clamp(0.2 + c.depth / dt * 0.6, 0.2, 1), t: now, observedAt:before.at+(now-before.at)*c.progress, direction });
    }
    return hits.sort((a,b)=>distance(before.point,a.point)-distance(before.point,b.point));
  }
  private clearContacts(pointerId?:string):void{
    for(const [key,c] of this.contacts)if(pointerId===undefined||c.pointer===pointerId){elasticDrop(c.string,c.grip);this.contacts.delete(key);}
    for(const key of this.touched)if(pointerId===undefined||key.startsWith(pointerId+':'))this.touched.delete(key);
  }
  observedIntersections(pointerId:string,point:Vec2,now:number,strings:LightString[]):number[]{
    const before=this.previous.get(pointerId);
    if(!before||now<=before.at||now-before.at>this.maxGapMs)return [];
    const result:{id:number;t:number}[]=[];
    for(const string of strings){
      const points=curvePoints(string);let first=Infinity;
      for(let i=0;i<points.length-1;i++){
        const hit=sweptIntersection(before.point,point,points[i],points[i+1],0);
        if(!hit)continue;
        const position=(i+hit.position)/(points.length-1);
        if(position>=.025&&position<=.975)first=Math.min(first,hit.progress);
      }
      if(Number.isFinite(first))result.push({id:string.id,t:first});
    }
    return result.sort((a,b)=>a.t-b.t).map(x=>x.id);
  }
  lost(pointerId: string): void { this.previous.delete(pointerId);this.clearContacts(pointerId);for(const [id,prior] of this.lastSweptDirection)if(prior.pointer===pointerId)this.lastSweptDirection.delete(id); }
  reset(): void { this.clearContacts();this.previous.clear(); this.cooled.clear(); this.lastPluck.clear();this.lastSweptDirection.clear(); }
}
export class HarpModel {
  readonly strings: LightString[] = [];
  private nextId = 1;
  readonly maximum = 24;
  damping=.45; elasticity=.58; sensitivity=.55;
  physics:StringPhysics='elastic';
  setPhysics(value:StringPhysics):void{this.physics=value;for(const s of this.strings){s.physics=value;s.energy=0;elasticCancel(s);}}
  setPhysical(key:'damping'|'elasticity'|'sensitivity',value:number):void {this[key]=clamp(value,0,1);for(const s of this.strings)s[key]=this[key];}
  tension=DEFAULT_TENSION;
  setTension(value:number):void {this.tension=normalizedTension(value);for(const s of this.strings)s.tension=this.tension;}
  add(a: Vec2, b: Vec2, midi: number, now = performance.now()): LightString | null {
    if (this.strings.length >= this.maximum || distance(a, b) < 0.06) return null;
    const string: LightString = {
      id: this.nextId++, a: { ...a }, b: { ...b }, midi, color: (midi * 0.091) % 1,
      energy: 0, born: now, lastPluck: -Infinity, phase: Math.random() * Math.PI * 2, volume: .75, sustain: 1, locked: false, lastPosition: .5, tension:this.tension,damping:this.damping,elasticity:this.elasticity,sensitivity:this.sensitivity,physics:this.physics,
    };
    this.strings.push(string);
    return string;
  }
  restore(snapshot: readonly LightString[]): void {
    this.strings.splice(0, this.strings.length, ...snapshot.map(s => ({...s, tension:this.tension,damping:this.damping,elasticity:this.elasticity,sensitivity:this.sensitivity,physics:this.physics, a:{...s.a}, b:{...s.b}})));
    this.nextId = Math.max(1, ...this.strings.map(s => s.id + 1));
  }
  remove(id: number): void {
    const idx = this.strings.findIndex((s) => s.id === id);
    if (idx >= 0) this.strings.splice(idx, 1);
  }
  nearest(p: Vec2, maxDist = 0.055): LightString | null {
    let candidate: LightString | null = null;
    let best = maxDist;
    for (const s of this.strings) {
      const d = closestCurve(s,p).distance;
      if (d < best) { best = d; candidate = s; }
    }
    return candidate;
  }
  strike(id: number, at: number, amount: number, position = .5, excite=true,direction=1): void {
    const s = this.strings.find((v) => v.id === id);
    if (s) { s.energy = Math.max(s.energy, Math.min(amount, 1)); s.lastPluck = at; s.lastPosition = position; if(excite)elasticImpulse(s,position,amount,direction); }
  }
  update(dtSeconds: number): void {
    for (const s of this.strings) { s.energy *= Math.exp(-3.2 * Math.max(0, dtSeconds) / Math.max(.1, s.sustain)); stepElastic(s,dtSeconds); }
  }
  defaultStrings(rootMidi: number, intervals: readonly number[], now = performance.now()): void {
    this.strings.length = 0;
    this.nextId = 1;
    for (let i = 0; i < 8; i++) {
      const y = 0.20 + i * 0.085;
      const a={x:.16,y},b={x:.84,y};
      this.add(a,b,geometryMidi(a,b,rootMidi,intervals),now);
    }
  }
}
