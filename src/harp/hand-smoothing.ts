import type { Vec2 } from './geometry';
type Track = { point: Vec2; derivative: Vec2; at: number };
const blend = (x: number, y: number, a: number): number => x + a * (y - x);
const alpha = (cutoff: number, dt: number): number => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
/** 2-D One Euro adaptive smoothing with short-gap reset. Coordinates are screen-normalized. */
export class OneEuro2D {
  private tracks = new Map<string, Track>();
  constructor(privateMinCutoff = 2.5, privateBeta = .8, privateDerivativeCutoff = 1) { this.minCutoff = privateMinCutoff; this.beta = privateBeta; this.derivativeCutoff = privateDerivativeCutoff; }
  private minCutoff: number;
  private beta: number;
  private derivativeCutoff: number;
  sample(id: string, p: Vec2, nowMs: number): Vec2 {
    const previous = this.tracks.get(id);
    const dt = previous ? (nowMs - previous.at) / 1000 : 0;
    if (!previous || dt <= 0 || dt > .20) {
      this.tracks.set(id, { point: { ...p }, derivative: { x: 0, y: 0 }, at: nowMs });
      return p;
    }
    const aDerivative = alpha(this.derivativeCutoff, dt);
    const dx = blend(previous.derivative.x, (p.x - previous.point.x) / dt, aDerivative);
    const dy = blend(previous.derivative.y, (p.y - previous.point.y) / dt, aDerivative);
    const a = alpha(this.minCutoff + this.beta * Math.hypot(dx, dy), dt);
    const point = { x: blend(previous.point.x, p.x, a), y: blend(previous.point.y, p.y, a) };
    this.tracks.set(id, { point, derivative: { x: dx, y: dy }, at: nowMs });
    return point;
  }
  lost(id: string): void { this.tracks.delete(id); }
  reset(): void { this.tracks.clear(); }
}
