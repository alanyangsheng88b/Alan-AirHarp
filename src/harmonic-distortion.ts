/** Harmonic distortion of a steady, known-frequency test tone.
 * Input must be a settled capture, not a sweep or arbitrary music.
 * Reports band-limited THD, excluding noise and DC.
 */
export function measureTHD(samples: Float32Array, rate: number, fundamental: number, maxHarmonics = 10) {
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(fundamental) || fundamental <= 0 || fundamental * 2 >= rate / 2 || samples.length * fundamental / rate < 12 || !Number.isFinite(maxHarmonics)) return null;
  const count = Math.min(32, Math.floor(maxHarmonics), Math.ceil(rate / (2 * fundamental)) - 1);
  if (count < 2) return null;
  let mean = 0, peak = 0;
  for (const x of samples) { if (!Number.isFinite(x)) return null; mean += x; peak = Math.max(peak, Math.abs(x)); }
  mean /= samples.length;
  const harmonics: number[] = [];
  for (let h = 1; h <= count; h++) {
    let re = 0, im = 0, sum = 0;
    for (let i = 0; i < samples.length; i++) {
      const w = .5 - .5 * Math.cos(2 * Math.PI * i / samples.length);
      const phase = 2 * Math.PI * h * fundamental * i / rate;
      const x = (samples[i] - mean) * w;
      re += x * Math.cos(phase); im -= x * Math.sin(phase); sum += w;
    }
    harmonics.push(2 * Math.hypot(re, im) / sum);
  }
  if (harmonics[0] < .001) return null;
  const ratio = Math.hypot(...harmonics.slice(1)) / harmonics[0];
  return { percent: 100 * ratio, db: 20 * Math.log10(Math.max(1e-12, ratio)), harmonics, fundamental, highestHarmonic: count, clipped: peak >= 1 };
}
