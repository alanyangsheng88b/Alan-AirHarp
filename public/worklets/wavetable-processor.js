/**
 * Wavetable oscillator: a handful of single-cycle frames generated
 * procedurally (no external samples), phase-accumulated and linearly
 * interpolated both within a frame (for a clean pitch) and between two
 * adjacent frames (for timbre). The frame-morph position drifts on its own
 * via a slow internal LFO so a held note stays alive instead of sitting on
 * one static timbre — the position isn't gesture-controlled in this MVP.
 *
 * Plain JS, not TypeScript: see karplus-strong-processor.js for why.
 */

const TABLE_SIZE = 2048;
const MORPH_PERIOD_SECONDS = 7;

function makeFrame(fn) {
  const frame = new Float32Array(TABLE_SIZE);
  for (let i = 0; i < TABLE_SIZE; i++) {
    frame[i] = fn(i / TABLE_SIZE);
  }
  return frame;
}

function buildTables() {
  const sine = makeFrame((p) => Math.sin(2 * Math.PI * p));
  const triangle = makeFrame((p) => 2 * Math.abs(2 * (p - Math.floor(p + 0.5))) - 1);
  const saw = makeFrame((p) => 2 * (p - Math.floor(p + 0.5)));
  const square = makeFrame((p) => (p < 0.5 ? 1 : -1));
  // Additive frames with deliberately unbalanced harmonics for a more
  // "digital" character, distinct from the pure geometric shapes above.
  const oddHarsh = makeFrame((p) => {
    let v = 0;
    for (let k = 1; k <= 9; k += 2) v += Math.sin(2 * Math.PI * p * k) / (k * 0.85);
    return v * 0.6;
  });
  const evenBell = makeFrame((p) => {
    let v = 0;
    for (let k = 2; k <= 10; k += 2) v += Math.sin(2 * Math.PI * p * k) / (k * 0.6);
    return v * 0.6;
  });
  return [sine, triangle, saw, square, oddHarsh, evenBell];
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

class WavetableProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'frequency', defaultValue: 220, minValue: 20, maxValue: 20000, automationRate: 'a-rate' }];
  }

  constructor(options) {
    super(options);
    this.tables = buildTables();
    this.phase = 0;
    this.morphPhase = 0;
    this.morphRate = 1 / (MORPH_PERIOD_SECONDS * sampleRate);
  }

  process(_inputs, outputs, parameters) {
    const output = outputs[0] && outputs[0][0];
    if (!output) return true;
    const freqParam = parameters.frequency;

    for (let i = 0; i < output.length; i++) {
      const freq = freqParam.length > 1 ? freqParam[i] : freqParam[0];
      this.phase += freq / sampleRate;
      if (this.phase >= 1) this.phase -= 1;
      this.morphPhase += this.morphRate;
      if (this.morphPhase >= 1) this.morphPhase -= 1;

      const morphPos = (Math.sin(this.morphPhase * 2 * Math.PI) * 0.5 + 0.5) * (this.tables.length - 1);
      const frameA = Math.floor(morphPos);
      const frameB = Math.min(frameA + 1, this.tables.length - 1);
      const frameFrac = morphPos - frameA;

      const readPos = this.phase * TABLE_SIZE;
      const i0 = Math.floor(readPos) % TABLE_SIZE;
      const i1 = (i0 + 1) % TABLE_SIZE;
      const sampleFrac = readPos - Math.floor(readPos);

      const sA = lerp(this.tables[frameA][i0], this.tables[frameA][i1], sampleFrac);
      const sB = lerp(this.tables[frameB][i0], this.tables[frameB][i1], sampleFrac);
      output[i] = lerp(sA, sB, frameFrac);
    }
    return true;
  }
}

registerProcessor('wavetable-processor', WavetableProcessor);
