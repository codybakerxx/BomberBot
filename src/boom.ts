/** The blast is a single pressure wave. The resonant cavity expands quickly, then
 * the upper frequencies roll away into a low, smooth tail. No crack, echo or distortion. */
import { SAMPLE_RATE as SR } from './synth';

export function renderBoom(): Float32Array {
  const length = Math.round(1.2 * SR);
  const wave = new Float32Array(length);
  let seed = 0x508f6a31;
  let high = 0, mid = 0, low = 0, dc = 0;
  let y1 = 0, y2 = 0;
  let opening = 1, body = 1;
  const sweep = Math.exp(-1 / (0.058 * SR)), settle = Math.exp(-1 / (0.28 * SR));
  const energy = new Float64Array(length + 1);
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    const pressure = seed / 2147483648;
    const cutoff = 0.054 + 0.13 * opening + 0.041 * body;
    high += cutoff * (pressure - high);
    mid += cutoff * (high - mid);
    low += 0.034 * (mid - low);
    dc += 0.011 * (low - dc);
    // Keep a little of the opening impact in the range of small speakers.
    const angle = (2 * Math.PI / SR) * (49 + 62 * opening + 27 * body);
    const damping = 0.994 - 0.004 * opening;
    const y = angle * (mid - low) + 2 * damping * Math.cos(angle) * y1 - damping * damping * y2;
    y2 = y1;
    y1 = y;
    wave[i] = y + 0.85 * (low - dc) + (0.33 + 0.54 * opening) * (mid - low);
    energy[i + 1] = energy[i] + wave[i] * wave[i];
    opening *= sweep;
    body *= settle;
  }

  // Level across a few cycles before imposing one gradual fade. Keep the leading
  // edge soft and the final sample silent, even when the sample rate is converted.
  const radius = Math.round(SR * 0.033);
  let rms = Math.sqrt(energy[radius] / radius);
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const t = i / SR, lo = Math.max(0, i - radius), hi = Math.min(length, i + radius);
    rms += 0.003 * (Math.sqrt((energy[hi] - energy[lo]) / (hi - lo)) - rms);
    const start = Math.min(1, t / 0.008), tail = Math.min(1, (length - 1 - i) / (0.46 * SR));
    const envelope = start * start * (3 - 2 * start) * tail * tail * (3 - 2 * tail);
    wave[i] *= (0.136 * envelope * Math.exp(-2.72 * t - 0.75 * t * t)) / Math.max(0.01, rms);
    peak = Math.max(peak, Math.abs(wave[i]));
  }
  if (peak > 0.57) for (let i = 0; i < length; i++) wave[i] *= 0.57 / peak;
  return wave;
}
