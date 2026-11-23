/** V1.3 visual-only fixed-end damped modal string, never modifies MIDI or audio timing. */
export type Excitation = { at: number; position: number; velocity: number };
const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));
export class StringWaveField {
  private impulses = new Map<number, Excitation[]>();
  pluck(id: number, position: number, velocity: number, at: number): void {
    const queue = this.impulses.get(id) ?? [];
    queue.push({ at, position: clamp(position, .02, .98), velocity: clamp(velocity, .05, 1) });
    if (queue.length > 8) queue.shift();
    this.impulses.set(id, queue);
  }
  displacement(id: number, u: number, now: number, midi: number, length: number, strength = 1): number {
    if (u <= 0 || u >= 1 || strength <= 0) return 0;
    const queue = this.impulses.get(id);
    if (!queue?.length) return 0;
    // Physical modal solution with fixed endpoints: excitation location weights
    // each normal mode by sin(n*pi*p); spatial modes vanish exactly at endpoints.
    // Lower string length raises the visual frequency slightly without retuning MIDI.
    const hz = clamp(4.2 + (midi - 48) * .075, 3.1, 10.5) / Math.sqrt(clamp(length / .65, .4, 2));
    let d = 0;
    for (const event of queue) {
      const t = (now - event.at) / 1000;
      if (t < 0 || t > 2.8) continue;
      let modes = 0;
      for (let n = 1; n <= 7; n++) {
        modes += Math.sin(n * Math.PI * u) * Math.sin(n * Math.PI * event.position) *
          Math.sin(n * 2 * Math.PI * hz * t) / Math.pow(n, 1.55);
      }
      d += modes * event.velocity * Math.exp(-t * 4.1);
    }
    return clamp(d * .017 * clamp(strength, 0, 2), -.035, .035);
  }
  prune(now: number, activeIds: Set<number>): void {
    for (const [id, impulses] of this.impulses) {
      if (!activeIds.has(id)) { this.impulses.delete(id); continue; }
      const alive = impulses.filter(e => now - e.at < 2800);
      if (alive.length) this.impulses.set(id, alive);
      else this.impulses.delete(id);
    }
  }
  count(id: number): number { return this.impulses.get(id)?.length ?? 0; }
}
