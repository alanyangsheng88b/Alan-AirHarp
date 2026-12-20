import * as Tone from 'tone';
import { arpIndex, type ArpDirection } from './music';

/** Transport callback receives audio clock time; never schedules from RAF. */
export class Arpeggiator {
  private eventId: number | null = null;
  private step = 0;
  private notes: number[] = [];
  direction: ArpDirection = 'up';
  subdivision: '4n' | '8n' | '16n' = '8n';
  bpm = 100;
  private readonly play: (midi: number, time: number) => void;
  constructor(play: (midi: number, time: number) => void) { this.play = play; }
  get active(): boolean { return this.eventId !== null; }
  setNotes(notes: number[]): void { this.notes = notes.filter(n => Number.isFinite(n)); this.step = 0; }
  configure(bpm: number, subdivision: '4n' | '8n' | '16n', direction: ArpDirection): void {
    this.bpm = Math.max(40, Math.min(240, bpm));
    this.subdivision = subdivision; this.direction = direction;
    Tone.getTransport().bpm.value = this.bpm;
    if (this.active) { this.stop(); this.start(); }
  }
  start(): void {
    if (this.active || !this.notes.length) return;
    const transport = Tone.getTransport();
    transport.bpm.value = this.bpm;
    this.step = 0;
    this.eventId = transport.scheduleRepeat(time => {
      if (!this.notes.length) return;
      const idx = arpIndex(this.step++, this.notes.length, this.direction);
      this.play(this.notes[idx], time);
    }, this.subdivision);
    transport.start();
  }
  stop(): void {
    if (this.eventId === null) return;
    Tone.getTransport().clear(this.eventId);
    this.eventId = null;
  }
  dispose(): void { this.stop(); }
}
