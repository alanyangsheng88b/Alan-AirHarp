import {DEFAULT_TENSION,normalizedTension,geometryMidi} from './music.ts';
import {closestCurve,curvePoints,elasticImpulse,stepElastic} from './elastic-string.ts';
export type Vec2 = { x: number; y: number };
export type LightString = { id: number; a: Vec2; b: Vec2; midi: number; color: number; energy: number; born: number; lastPluck: number; phase: number; volume: number; sustain: number; locked: boolean; lastPosition: number; tension?:number; manualMidi?:boolean; damping?:number; elasticity?:number; sensitivity?:number };
export type Strike = { id: number; point: Vec2; speed: number; velocity: number; t: number; position: number };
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
  { point: Vec2; position: number; depth: number } | null {
  const r = sub(current, previous), s = sub(b, a);
  const den = cross(r, s);
  if (Math.abs(den) < 1e-8) return null;
  const ap = sub(a, previous);
  const motionT = cross(ap, s) / den;
  const stringT = cross(ap, r) / den;
  // Endpoint grazing is not treated as a pluck; avoids accidental edge noise.
  if (motionT < 0 || motionT > 1 || stringT < endpointMargin || stringT > 1-endpointMargin) return null;
  const normalSpeed = Math.abs(cross(r, s)) / Math.max(Math.hypot(s.x, s.y), 1e-8);
  return { point: interpolate(previous, current, motionT), position: stringT, depth: normalSpeed };
}
type Prev = { point: Vec2; at: number };
export class ContinuousStringCollider {
  private previous = new Map<string, Prev>();
  private cooled = new Map<string, number>();
  private lastPluck = new Map<number, number>();
  private readonly minSpeed: number;
  private readonly cooldownMs: number;
  private maxGapMs:number; private minMovement:number;
  constructor(minSpeed = 0.14, cooldownMs = 95,maxGapMs=140,minMovement=.009) { this.minSpeed = minSpeed; this.cooldownMs = cooldownMs;this.maxGapMs=maxGapMs;this.minMovement=minMovement; }
  sample(pointerId: string, point: Vec2, now: number, strings: LightString[], enabled = true): Strike[] {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return [];
    const before = this.previous.get(pointerId);
    this.previous.set(pointerId, { point, at: now });
    if (!enabled || !before) return [];
    const dt = (now - before.at) / 1000;
    if (dt < 0.006 || dt > this.maxGapMs/1000) return []; // reject discontinuities and tracking loss
    const d = distance(before.point, point);
    const speed = d / dt;
    if (speed < this.minSpeed || d < this.minMovement) return [];
    const hits: Strike[] = [];
    for (const string of strings) {
      const points=curvePoints(string);
      let c: ReturnType<typeof sweptIntersection>=null;
      for(let i=0;i<points.length-1;i++){
        const hit=sweptIntersection(before.point,point,points[i],points[i+1],0);
        if(!hit)continue;
        const position=(i+hit.position)/(points.length-1);
        if(position<.025||position>.975||hit.depth/dt<this.minSpeed*.25)continue;
        if(!c||distance(before.point,hit.point)<distance(before.point,c.point))c={...hit,position};
      }
      if (!c || c.depth / dt < this.minSpeed * 0.25) continue;
      const key = pointerId + ':' + string.id;
      if (now - (this.cooled.get(key) ?? -Infinity) < this.cooldownMs) continue;
      if (now - (this.lastPluck.get(string.id) ?? -Infinity) < 70) continue;
      this.cooled.set(key, now);
      this.lastPluck.set(string.id, now);
      hits.push({ id: string.id, point: c.point, position: c.position, speed, velocity: clamp(0.2 + c.depth / dt * 0.6, 0.2, 1), t: now });
    }
    return hits.sort((a,b)=>distance(before.point,a.point)-distance(before.point,b.point));
  }
  lost(pointerId: string): void { this.previous.delete(pointerId); }
  reset(): void { this.previous.clear(); this.cooled.clear(); this.lastPluck.clear(); }
}
export class HarpModel {
  readonly strings: LightString[] = [];
  private nextId = 1;
  readonly maximum = 24;
  damping=.45; elasticity=.58; sensitivity=.55;
  setPhysical(key:'damping'|'elasticity'|'sensitivity',value:number):void {this[key]=clamp(value,0,1);for(const s of this.strings)s[key]=this[key];}
  tension=DEFAULT_TENSION;
  setTension(value:number):void {this.tension=normalizedTension(value);for(const s of this.strings)s.tension=this.tension;}
  add(a: Vec2, b: Vec2, midi: number, now = performance.now()): LightString | null {
    if (this.strings.length >= this.maximum || distance(a, b) < 0.06) return null;
    const string: LightString = {
      id: this.nextId++, a: { ...a }, b: { ...b }, midi, color: (midi * 0.091) % 1,
      energy: 0, born: now, lastPluck: -Infinity, phase: Math.random() * Math.PI * 2, volume: .75, sustain: 1, locked: false, lastPosition: .5, tension:this.tension,damping:this.damping,elasticity:this.elasticity,sensitivity:this.sensitivity,
    };
    this.strings.push(string);
    return string;
  }
  restore(snapshot: readonly LightString[]): void {
    this.strings.splice(0, this.strings.length, ...snapshot.map(s => ({...s, tension:this.tension,damping:this.damping,elasticity:this.elasticity,sensitivity:this.sensitivity, a:{...s.a}, b:{...s.b}})));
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
  strike(id: number, at: number, amount: number, position = .5, excite=true): void {
    const s = this.strings.find((v) => v.id === id);
    if (s) { s.energy = Math.max(s.energy, Math.min(amount, 1)); s.lastPluck = at; s.lastPosition = position; if(excite)elasticImpulse(s,position,amount); }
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
