/**
 * The bomb's blast: "Deep bomb noise 3", rebuilt in code (the owner's pick, 30 November 2026). No sound
 * file: the sound is worked out from the numbers in `DEEP_BOMB` when sound is first switched on.
 *
 * 1.2 seconds of deep rumble (mostly 20 to 400 Hz) fading along one smooth curve and tapering to silence:
 * no swells, no echo, no click at the start, no crackle and no clipping (the owner's asks). Claude made it by
 * measuring the owner's ElevenLabs file "Deep bomb noise 3" and matching its tone and fade.
 *
 * How it is made:
 *   1. 21 streams of random noise, each filtered to one pitch range (deep sub-bass up to 2 kHz).
 *   2. Each range has its own loudness and fade rate, measured from the original.
 *   3. A leveller holds the whole sound to one smooth loudness curve, so the random rumble cannot swell.
 *   4. A soft 4 ms start, a smooth taper from 0.7 s to silence at 1.2 s, and a gentle roll-off of the highs.
 *
 * The same seed always gives the same sound. Change the numbers in `DEEP_BOMB` to change it.
 */

export interface BoomSettings {
  /** sample rate it is built at */
  sr: number;
  /** which random rumble to use; another number gives a slightly different take */
  seed: number;
  /** length in samples */
  len: number;
  /** edges of the pitch ranges (Hz), one more than `bands` */
  edges: number[];
  /** each pitch range: [loudness at the start (dB), how fast it fades (dB per second)] */
  bands: [number, number][];
  /** the overall loudness curve: dB = a + b t + c t² (t in seconds) */
  curve: [number, number, number];
  /** the soft start (seconds) */
  att: number;
  /** the taper to silence starts here (seconds)… */
  taperFrom: number;
  /** …and follows a cosine to this power down to silence at the end */
  taperPow: number;
  /** the leveller's window (seconds): it smooths out any swell longer than this */
  lw: number;
  /** the roll-off of the highs (Hz) and its steepness (2 or 4) */
  lpf: number;
  lpfOrder: 2 | 4;
  /** never louder than this, so it never clips */
  ceiling: number;
}

/** The numbers measured from "Deep bomb noise 3". */
export const DEEP_BOMB: BoomSettings = {
  sr: 44100,
  seed: 2,
  len: 52920,
  edges: [
    5.0, 17.88854, 22.36068, 28.06243, 35.49648, 44.72136, 56.12486, 70.99296, 89.44272, 111.8034, 141.42136, 178.88544,
    223.6068, 280.6243, 354.96479, 447.2136, 561.24861, 709.92957, 894.42719, 1118.03399, 1414.21356, 2000.0,
  ],
  bands: [
    [6.99103, -19.78613],
    [11.12759, -29.69664],
    [11.82642, -20.93353],
    [5.28239, -10.77911],
    [5.1921, -8.79183],
    [5.55447, -16.23477],
    [2.55249, -16.87098],
    [4.70471, -14.79649],
    [5.73261, -16.39083],
    [5.0827, -16.42063],
    [-0.66022, -15.49879],
    [-5.18444, -17.78434],
    [-7.97785, -15.91541],
    [-10.13372, -20.39883],
    [-16.55997, -17.57831],
    [-25.35877, -17.59086],
    [-31.99118, -18.58797],
    [-46.06634, -13.81765],
    [-54.23808, -24.58003],
    [-63.41338, -13.50605],
    [-70.0703, -6.19408],
  ],
  curve: [-19.82235, -18.58371, -3.50544],
  att: 0.004,
  taperFrom: 0.7,
  taperPow: 2.0,
  lw: 0.035,
  lpf: 650,
  lpfOrder: 4,
  ceiling: 0.95,
};

type Coeffs = [number, number, number, number, number];

/** a small random-number maker, the same numbers for the same seed */
function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function lowpass(f: number, q: number, sr: number): Coeffs {
  const w = (2 * Math.PI * f) / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al;
  return [(1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0, (-2 * c) / a0, (1 - al) / a0];
}
function highpass(f: number, q: number, sr: number): Coeffs {
  const w = (2 * Math.PI * f) / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al;
  return [(1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, (-2 * c) / a0, (1 - al) / a0];
}
/** run a filter over `x`, in place */
function biquad(x: Float64Array, k: Coeffs): void {
  const [b0, b1, b2, a1, a2] = k;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = y;
    x[i] = y;
  }
}
/** how loud the sound is around each sample (RMS over a triangle window, from two running averages) */
function rmsAround(y: Float64Array, width: number): Float64Array {
  const n = y.length, m = Math.max(1, Math.round(width / 2)) | 1, h = (m - 1) / 2;
  const box = (src: Float64Array): Float64Array => {
    const sum = new Float64Array(n + 1), out = new Float64Array(n);
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + src[i];
    for (let i = 0; i < n; i++) {
      const s = Math.max(0, i - h), e = Math.min(n, i + h + 1);
      out[i] = (sum[e] - sum[s]) / m;
    }
    return out;
  };
  const sq = new Float64Array(n);
  for (let i = 0; i < n; i++) sq[i] = y[i] * y[i];
  const e = box(box(sq));
  for (let i = 0; i < n; i++) e[i] = Math.sqrt(Math.max(0, e[i]));
  return e;
}

/** Work out the sound's samples (mono, at `p.sr`). About 4 million sums: done once, when sound starts. */
export function renderBoom(p: BoomSettings = DEEP_BOMB): Float32Array {
  const { sr, len } = p;
  const out = new Float64Array(len), r = rng(p.seed);
  for (let b = 0; b < p.bands.length; b++) {
    const x = new Float64Array(len);
    for (let i = 0; i < len; i++) x[i] = r() * 2 - 1;
    const lo = p.edges[b], hi = p.edges[b + 1];
    if (lo > 6) {
      biquad(x, highpass(lo, 0.5412, sr));
      biquad(x, highpass(lo, 1.3066, sr));
    }
    biquad(x, lowpass(hi, 0.5412, sr));
    biquad(x, lowpass(hi, 1.3066, sr));
    const [g0, slope] = p.bands[b];
    for (let i = 0; i < len; i++) out[i] += x[i] * Math.pow(10, (g0 + (slope * i) / sr) / 20);
  }
  // hold the whole sound to one smooth curve: divide out the noise's own swells, multiply in the curve
  const env = rmsAround(out, Math.round(p.lw * sr)), T = len / sr, [a, b, c] = p.curve;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let want = Math.pow(10, (a + b * t + c * t * t) / 20);
    if (t < p.att) want *= 0.5 - 0.5 * Math.cos((Math.PI * t) / p.att);
    if (t > p.taperFrom) want *= Math.pow(Math.cos(0.5 * Math.PI * Math.min(1, (t - p.taperFrom) / (T - p.taperFrom))), p.taperPow);
    out[i] *= env[i] > 1e-12 ? Math.min(want / env[i], 8) : 0;
  }
  if (p.lpfOrder === 4) {
    biquad(out, lowpass(p.lpf, 0.5412, sr));
    biquad(out, lowpass(p.lpf, 1.3066, sr));
  } else biquad(out, lowpass(p.lpf, 0.707, sr));
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(out[i]));
  const g = peak > p.ceiling ? p.ceiling / peak : 1;
  const res = new Float32Array(len);
  for (let i = 0; i < len; i++) res[i] = out[i] * g;
  res[len - 1] = 0;
  return res;
}
