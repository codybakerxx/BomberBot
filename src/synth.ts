/** Small, deterministic instruments for the effects in score.ts. Times in seconds, pitches in Hz.
 * Rendered once into memory. Nothing here needs a browser, a file, or the game's random stream. */
export const SAMPLE_RATE = 24000;
const TAU = 2 * Math.PI;
const STEP = TAU / SAMPLE_RATE;
const samples = (s: number) => Math.round(s * SAMPLE_RATE);

interface Shape {
  attack?: number;
  /** How many e-folds of decay over the note, from sustained (0) to quite short (7). */
  decay?: number;
  /** Initial pitch and the time constant for settling onto the note. */
  from?: number;
  settle?: number;
  /** A slow movement of pitch, in cycles per second and Hz. */
  vibrato?: [number, number];
  /** Portion of the note spent releasing, usually just the quiet end of the tail. */
  release?: number;
}

function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Each resonant mode has its own frequency ratio, strength and relative ringing time. */
export type Modes = readonly [ratio: number, strength: number, length: number][];

export class Instrument {
  private readonly dry: Float32Array;
  private seed = 0x635adf71;

  constructor(seconds: number) {
    this.dry = new Float32Array(samples(seconds));
  }

  // A shared envelope gives both pitched and noisy components rounded edges.
  private add(at: number, duration: number, level: number, shape: Shape, next: () => number): void {
    const start = samples(at);
    const n = Math.min(samples(duration), this.dry.length - start);
    const attack = Math.max(1, samples(shape.attack ?? 0.005));
    const release = Math.max(1, Math.round(n * (shape.release ?? 0.22)));
    const fall = Math.exp(-(shape.decay ?? 4.6) / Math.max(1, n - attack));
    let gain = level;
    for (let i = 0; i < n; i++) {
      const fadeIn = i < attack ? ease(i / attack) : 1;
      const fadeOut = i < n - release ? 1 : ease((n - 1 - i) / release);
      this.dry[start + i] += next() * gain * fadeIn * fadeOut;
      if (i >= attack) gain *= fall;
    }
  }

  tone(at: number, duration: number, hz: number, level: number, shape: Shape = {}): void {
    let phase = 0;
    let bend = ((shape.from ?? hz) - hz) * STEP;
    const settle = Math.exp(-1 / (SAMPLE_RATE * (shape.settle ?? 0.023)));
    const [rate, depth] = shape.vibrato ?? [0, 0];
    let wobble = 0;
    this.add(at, duration, level, shape, () => {
      phase += STEP * hz + bend;
      bend *= settle;
      if (depth) phase += STEP * depth * Math.sin((wobble += STEP * rate));
      return Math.sin(phase);
    });
  }

  /** Strike a resonant body. The higher modes usually die well before the fundamental. */
  strike(at: number, duration: number, hz: number, level: number, modes: Modes, shape: Shape = {}): void {
    for (const [ratio, strength, length] of modes) {
      this.tone(at, duration * length, hz * ratio, level * strength, {
        ...shape,
        from: shape.from === undefined ? undefined : shape.from * ratio,
        vibrato: shape.vibrato && [shape.vibrato[0], shape.vibrato[1] * ratio],
      });
    }
  }

  /** Excite a band of frequencies. Two passes keep the texture soft above the resonance. */
  air(at: number, duration: number, hz: number, level: number, q = 0.85, shape: Shape = {}): void {
    const w = STEP * hz, a = Math.sin(w) / (2 * q);
    const b = a / (1 + a), c = 2 * Math.cos(w) / (1 + a), d = (a - 1) / (1 + a);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
    // Compensate for the different bandwidth of bass and treble filters.
    this.add(at, duration, level * Math.sqrt(6 / b), shape, () => {
      this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0;
      const x = this.seed / 2147483648;
      const y = b * (x - x2) + c * y1 + d * y2;
      const z = b * (y - y2) + c * z1 + d * z2;
      x2 = x1; x1 = x; y2 = y1; y1 = y; z2 = z1; z1 = z;
      return z;
    });
  }

  /** Set the level by the loudest short interval, then leave space for overlapping events.
   * The dry sound stays centred so every cue survives a phone's mono speaker. */
  finish(level: number, room: number): Float32Array[] {
    const dry = this.dry;
    const window = samples(0.032);
    let peak = 0, energy = 0, loudest = 0;
    for (let i = 0; i < dry.length; i++) {
      peak = Math.max(peak, Math.abs(dry[i]));
      energy += dry[i] ** 2;
      if (i >= window) energy -= dry[i - window] ** 2;
      loudest = Math.max(loudest, energy);
    }
    const gain = peak ? Math.min(0.56 / peak, level / Math.sqrt(loudest / window)) : 0;
    for (let i = 0; i < dry.length; i++) dry[i] *= gain;
    if (!room) return [dry];
    return reflections(dry, room);
  }
}

/** Four short, unequal paths in a small room. Each return scatters into all four paths.
 * The walls absorb treble, and a high-pass at the entrance keeps low impacts centred. */
function reflections(dry: Float32Array, send: number): Float32Array[] {
  const l = new Float32Array(dry.length + samples(0.18)), r = new Float32Array(l.length);
  const a = new Float32Array(307), b = new Float32Array(409), c = new Float32Array(499), d = new Float32Array(631);
  let bass = 0, p = 0, q = 0, u = 0, v = 0;
  for (let i = 0; i < l.length; i++) {
    const x = i < dry.length ? dry[i] : 0;
    bass += 0.058 * (x - bass);
    const input = (x - bass) * send;
    const j = i % a.length, k = i % b.length, m = i % c.length, n = i % d.length;
    p += 0.6 * (a[j] - p); q += 0.6 * (b[k] - q);
    u += 0.6 * (c[m] - u); v += 0.6 * (d[n] - v);
    a[j] = input + 0.26 * (p + q + u + v);
    b[k] = input + 0.26 * (p - q + u - v);
    c[m] = input + 0.26 * (p + q - u - v);
    d[n] = -input + 0.26 * (p - q - u + v);
    const tail = Math.min(1, (l.length - 1 - i) / 720);
    l[i] = x + (p + u - v) * 0.52 * tail;
    r[i] = x + (q - u - v) * 0.52 * tail;
  }
  return [l, r];
}
