/**
 * Karplus-Strong plucked string, single-delay-loop variant: a noise burst is
 * written into a circular buffer whose length sets the pitch, then read back
 * and fed through a one-zero lowpass in the feedback path (`0.5*(a+b)`) so
 * each pass round the loop loses a little energy and brightness — the
 * physical damping of a real string. `DECAY` and `BRIGHTNESS` shape how fast
 * and how dark that damping is; both support bounded per-pluck parameters in V1.8.
 *
 * Plain JS, not TypeScript: this file is served as-is from /public — it runs
 * in the AudioWorkletGlobalScope, which has no bundler/module graph of its
 * own, so shipping it unprocessed avoids depending on the main app's build
 * pipeline to get it right.
 */

const MAX_DELAY_SAMPLES = 4096;
const DECAY = 0.9945;
const BRIGHTNESS = 0.55; // 0 = very dark pluck excitation, 1 = raw white noise

class KarplusStrongProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super(options);
    this.buffer = new Float32Array(MAX_DELAY_SAMPLES);
    this.writeIndex = 0;
    this.length = 0;
    this.noiseFilterState = 0;

    this.port.onmessage = (event) => {
      const data = event.data;
      if (data.type === 'pluck' && data.frequency) {
        this.pluck(data.frequency,data.brightness,data.decay);
      } else if (data.type === 'setFrequency' && data.frequency) {
        this.retune(data.frequency);
      }
    };
  }

  pluck(frequency,brightness=BRIGHTNESS,decay=DECAY) {
    this.decay=Number.isFinite(decay)?Math.max(.96,Math.min(.999,decay)):DECAY;
    brightness=Number.isFinite(brightness)?Math.max(.15,Math.min(1,brightness)):BRIGHTNESS;
    const length = Math.max(2, Math.min(MAX_DELAY_SAMPLES - 1, Math.round(sampleRate / frequency)));
    this.length = length;
    this.writeIndex = 0;
    this.noiseFilterState = 0;
    for (let i = 0; i < length; i++) {
      const noise = Math.random() * 2 - 1;
      this.noiseFilterState += brightness * (noise - this.noiseFilterState);
      this.buffer[i] = this.noiseFilterState;
    }
  }

  /** Live pitch change on an already-ringing string (used while a note is
   * held and the performer's hand glides to a new scale degree). This is a
   * deliberate simplification — a real string doesn't retune this way — but
   * it reads as a pleasant pitch-bend rather than a discontinuity. */
  retune(frequency) {
    this.length = Math.max(2, Math.min(MAX_DELAY_SAMPLES - 1, Math.round(sampleRate / frequency)));
    this.writeIndex = this.writeIndex % this.length;
  }

  process(_inputs, outputs) {
    const output = outputs[0] && outputs[0][0];
    if (!output) return true;
    if (this.length < 2) {
      output.fill(0);
      return true;
    }
    for (let i = 0; i < output.length; i++) {
      const readIndex = this.writeIndex;
      const nextIndex = (readIndex + 1) % this.length;
      const current = this.buffer[readIndex];
      const next = this.buffer[nextIndex];
      const filtered = 0.5 * (current + next) * (this.decay??DECAY);
      this.buffer[readIndex] = filtered;
      output[i] = current;
      this.writeIndex = nextIndex;
    }
    return true;
  }
}

registerProcessor('ks-processor', KarplusStrongProcessor);
