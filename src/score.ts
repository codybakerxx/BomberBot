/**
 * The original effects score. The short A–D–E pickup gesture comes back in the round win.
 * Small variations in playback rate keep repeated impacts distinct. Pitched rewards stay in tune.
 * Bomb placement retains the live Web Audio patch in audio.ts.
 */
import { renderBoom } from './boom';
import { Instrument, type Modes } from './synth';

// Each mode is [frequency ratio, strength, fraction of the fundamental's decay time].
// The slight inharmonicity and different decay rates give each material its signature.
const WOOD: Modes = [[1, 1, 1], [1.99, 0.24, 0.47], [3.96, 0.25, 0.31], [6.38, 0.09, 0.18]];
const FELT: Modes = [[1, 1, 1], [2.003, 0.32, 0.64], [3.01, 0.14, 0.37], [4.046, 0.09, 0.24], [5.12, 0.04, 0.13]];
const GLASS: Modes = [[1, 1, 1], [1.003, 0.38, 0.81], [2.005, 0.29, 0.6], [2.71, 0.09, 0.28], [4.18, 0.07, 0.23]];
const BRONZE: Modes = [[1, 0.68, 0.92], [2.007, 1, 1], [2.39, 0.17, 0.46], [3.02, 0.21, 0.58], [4.07, 0.09, 0.31], [5.42, 0.07, 0.21]];
const STRING: Modes = [[1, 1, 1], [2.001, 0.48, 0.8], [3.005, 0.32, 0.61], [4.011, 0.13, 0.45], [5.028, 0.09, 0.3], [7.062, 0.07, 0.22]];
const DRUM: Modes = [[1, 1, 1], [1.59, 0.55, 0.68], [2.15, 0.34, 0.63], [2.92, 0.16, 0.46], [4.11, 0.11, 0.3]];
const REED: Modes = [[1, 1, 1], [2, 0.32, 0.96], [3, 0.4, 0.86], [4, 0.13, 0.73], [5, 0.09, 0.72]];

function mallet(s: Instrument, t: number, f: number, v: number, d: number): void {
  s.strike(t, d, f, v, FELT, { attack: 0.006, from: f * 1.028, settle: 0.008 });
  s.strike(t, d * 0.33, f / 2, v * 0.32, WOOD, { attack: 0.003 });
  s.air(t, 0.043, 1280, v * 0.077, 0.6);
}

function thump(s: Instrument, t: number, f: number, v: number, d: number): void {
  s.strike(t, d, f, v, DRUM, { from: f * 1.69, settle: 0.018, attack: 0.004 });
  s.air(t, d * 0.83, f * 2.6, v * 0.29);
}

function drop(s: Instrument, t: number, f: number, v: number, d: number): void {
  s.tone(t, d, f, v, { from: f * 0.47, settle: d * 0.16, attack: 0.003 });
  s.tone(t, d * 0.65, f * 2, v * 0.14, { from: f * 0.94, settle: d * 0.16 });
  s.air(t, d * 0.5, f * 1.4, v * 0.09);
}

/** A quiet pair of nearly unison upper voices. Let them rise after the strike
 * so the note opens up gently as the mallet leaves the surface. */
function bloom(s: Instrument, t: number, f: number, v: number, d: number): void {
  const swell = { attack: d * 0.16, decay: 2.3, release: 0.48 };
  s.tone(t, d, f, v, swell);
  s.tone(t + 0.011, d * 0.92, f * 0.996, v * 0.53, swell);
  s.tone(t, d * 0.81, f * 2.006, v * 0.16, swell);
}

/** Short-window RMS target, room send and maximum fractional pitch variation. */
function cue(seconds: number, level: number, room: number, drift: number, play: (s: Instrument) => void) {
  return {
    drift,
    render(): Float32Array[] {
      const s = new Instrument(seconds);
      play(s);
      return s.finish(level, room);
    },
  };
}

export const effects = {
  explode: { drift: 0.032, render: () => [renderBoom()] },

  // A padded kick and a rush of air passing the ear.
  kick: cue(0.31, 0.095, 0.09, 0.055, (s) => {
    thump(s, 0, 103, 1, 0.185);
    s.strike(0.006, 0.081, 278, 0.24, WOOD);
    s.air(0.014, 0.19, 1280, 0.12, 1.2, { attack: 0.033 });
    s.air(0.026, 0.27, 506, 0.205, 1, { attack: 0.059 });
  }),

  // Also used for landing, an ice bounce and plane takeoff. A spring under a wooden cup.
  lift: cue(0.28, 0.076, 0.14, 0.043, (s) => {
    s.strike(0, 0.13, 170, 0.86, WOOD, { from: 219 });
    s.strike(0.014, 0.245, 369.99, 0.65, FELT, { from: 216, settle: 0.027, attack: 0.012 });
    s.air(0.007, 0.114, 917, 0.13, 0.82, { attack: 0.019 });
  }),

  pickup: cue(0.57, 0.072, 0.24, 0.008, (s) => {
    mallet(s, 0, 440, 0.83, 0.231);
    mallet(s, 0.058, 587.33, 1, 0.319);
    s.strike(0.115, 0.44, 659.26, 0.57, GLASS, { attack: 0.009 });
    s.tone(0.12, 0.32, 329.63, 0.33);
    bloom(s, 0.089, 880, 0.214, 0.468);
    bloom(s, 0.111, 1318.51, 0.101, 0.318);
  }),

  // A soft, two-syllable 'uh-oh'. The second syllable droops.
  curse: cue(0.58, 0.086, 0.13, 0.019, (s) => {
    s.strike(0, 0.22, 294, 0.76, REED, { attack: 0.012, from: 250, decay: 3.2 });
    s.strike(0.135, 0.435, 169, 1, REED, { attack: 0.021, from: 253, settle: 0.069, vibrato: [4, 4] });
    s.air(0.142, 0.3, 480, 0.1, 1.6, { attack: 0.024 });
  }),

  // The shield takes the hit, then rings like the rim of a glass bowl.
  shield: cue(0.83, 0.082, 0.245, 0.009, (s) => {
    thump(s, 0, 146, 0.82, 0.21);
    s.strike(0.006, 0.81, 440, 0.94, GLASS);
    s.strike(0.021, 0.57, 659.26, 0.54, GLASS, { attack: 0.031 });
    bloom(s, 0.043, 1318.51, 0.167, 0.73);
    s.air(0, 0.27, 1870, 0.104, 1.15, { attack: 0.014 });
  }),

  bubble: cue(0.81, 0.074, 0.24, 0.022, (s) => {
    drop(s, 0, 392, 1, 0.294);
    s.air(0.015, 0.51, 868, 0.07, 0.8, { attack: 0.094, decay: 2.7 });
    for (const [at, f, v] of [[0.136, 586, 0.56], [0.232, 878, 0.34], [0.298, 737, 0.24], [0.408, 1173, 0.15]])
      drop(s, at, f, v, 0.142);
    s.strike(0.205, 0.6, 587.33, 0.29, GLASS, { attack: 0.095 });
  }),

  pop: cue(0.34, 0.077, 0.13, 0.055, (s) => {
    s.tone(0, 0.079, 172, 1, { from: 845, settle: 0.009, attack: 0.0024 });
    s.air(0, 0.11, 1610, 0.151, 0.76, { attack: 0.002 });
    drop(s, 0.041, 802, 0.25, 0.095);
    drop(s, 0.091, 574, 0.21, 0.086);
    thump(s, 0.139, 113, 0.43, 0.19);
  }),

  // Motors spool up under a quickening series of little metal tongues.
  clock: cue(0.75, 0.081, 0.17, 0.008, (s) => {
    s.strike(0, 0.55, 216, 0.8, REED, { from: 64, settle: 0.217, attack: 0.042, decay: 1.3, release: 0.44 });
    s.air(0, 0.46, 660, 0.12, 0.66, { attack: 0.16 });
    for (const [at, f] of [[0, 220], [0.137, 329.63], [0.24, 440], [0.312, 554.37], [0.36, 659.26]])
      mallet(s, at, f, 0.53, 0.216);
    s.strike(0.393, 0.35, 880, 0.35, GLASS);
  }),

  // Interleaved ascending and descending plucks literally exchange registers.
  scramble: cue(0.65, 0.078, 0.16, 0.013, (s) => {
    for (const [at, hi, lo] of [[0, 659.26, 220], [0.096, 493.88, 293.66], [0.175, 369.99, 440], [0.272, 246.94, 587.33]]) {
      s.strike(at, 0.197, hi, 0.85, WOOD, { from: hi * 1.07 });
      s.strike(at + 0.034, 0.212, lo, 0.5, STRING, { from: lo * 0.92 });
    }
    s.tone(0.23, 0.412, 148, 0.68, { from: 299, settle: 0.083, vibrato: [7, 6] });
  }),

  // Urgency comes from the rhythm. Two short knocks followed by a larger, lower one.
  hurry: cue(0.71, 0.1, 0.17, 0, (s) => {
    for (const [at, f, d] of [[0, 369.99, 0.15], [0.132, 440, 0.15], [0.322, 293.66, 0.38]]) {
      thump(s, at, f / 3, 0.69, d);
      s.strike(at + 0.005, d, f, 0.92, BRONZE, { attack: 0.006, decay: 3.65 });
    }
  }),

  // The closing wall may land many of these in a row. Keep the tail very short.
  block: cue(0.232, 0.089, 0.054, 0.08, (s) => {
    thump(s, 0, 78, 0.86, 0.226);
    s.air(0, 0.105, 420, 0.38, 1.3);
    s.air(0.003, 0.084, 1450, 0.11);
    s.air(0.059, 0.132, 1007, 0.066, 0.85);
    s.strike(0.035, 0.111, 233, 0.19, WOOD, { from: 278 });
  }),

  // A little sigh from the robot, answered by the low wooden note.
  death: cue(0.884, 0.088, 0.21, 0.014, (s) => {
    s.strike(0, 0.305, 329.63, 0.77, FELT, { from: 411, settle: 0.052 });
    s.strike(0.144, 0.34, 246.94, 0.83, FELT, { from: 294, settle: 0.039 });
    s.strike(0.318, 0.56, 146.83, 0.96, STRING, { from: 176, settle: 0.07, vibrato: [3, 2.1] });
    s.air(0.025, 0.5, 668, 0.08, 1.1, { attack: 0.053 });
  }),

  // An original, syncopated answer to the pickup. The last chord opens out to D6/9.
  win: cue(1.83, 0.089, 0.265, 0, (s) => {
    for (const [at, f, v, d] of [
      [0, 440, 0.93, 0.27], [0.088, 587.33, 0.76, 0.26], [0.18, 659.26, 0.89, 0.32],
      [0.355, 739.99, 1, 0.47], [0.59, 554.37, 0.57, 0.22], [0.69, 659.26, 0.71, 0.23],
      [0.795, 880, 0.78, 0.92],
    ]) mallet(s, at, f, v, d);
    for (const [at, f] of [[0, 146.83], [0.355, 123.47], [0.59, 110], [0.79, 146.83]]) {
      const d = at > 0.7 ? 1.025 : 0.39;
      s.strike(at, d, f, 0.94, STRING, { attack: 0.009 });
      thump(s, at, f / 2, 0.64, 0.35);
    }
    [220, 293.66, 369.99, 493.88, 659.26].forEach((f, i) => {
      s.strike(0.79 + i * 0.021, 0.94, f, 0.48 - 0.045 * i, FELT, { attack: 0.024, decay: 3.15, release: 0.41 });
    });
    // A soft chord swells into the spaces between the mallet notes.
    for (const [at, f, d] of [[0, 293.66, 0.51], [0.32, 369.99, 0.50], [0.56, 329.63, 0.37]]) {
      bloom(s, at, f, 0.29, d);
      bloom(s, at, f * 1.5, 0.136, d);
    }
    for (const f of [293.66, 369.99, 440, 659.26]) bloom(s, 0.783, f, 0.234, 1.03);
    s.air(0.642, 0.507, 2200, 0.068, 0.82, { attack: 0.165 });
    s.strike(0.957, 0.81, 1174.66, 0.25, GLASS, { attack: 0.018 });
  }),

  slam: cue(0.54, 0.11, 0.17, 0.021, (s) => {
    thump(s, 0, 73.42, 1, 0.39);
    s.air(0, 0.164, 388, 0.28);
    s.strike(0.008, 0.53, 220, 0.26, BRONZE);
    s.strike(0.028, 0.33, 587.33, 0.12, GLASS);
  }),

  firework: cue(0.695, 0.062, 0.28, 0.026, (s) => {
    thump(s, 0, 135, 1, 0.22);
    s.air(0.006, 0.32, 720, 0.28, 0.73);
    [880, 1174.66, 739.99, 1318.51, 587.33, 1760, 987.77].forEach((f, i) => {
      const t = 0.063 + 0.011 * i + i * i * 0.0076;
      s.strike(t, 0.279, f, 0.132 - i * 0.008, GLASS, { attack: 0.009 });
      s.air(t, 0.054, 2190, 0.044);
      s.air(t + 0.029, 0.073, 3550 - 240 * i, 0.033);
    });
  }),

  // A small suspended bronze bell. The signal repeats twice a second.
  bell: cue(0.58, 0.061, 0.165, 0.006, (s) => {
    s.strike(0, 0.565, 369.99, 0.9, BRONZE, { from: 373, attack: 0.0045 });
    s.tone(0, 0.53, 737, 0.42, { decay: 2.94, release: 0.42 });
    s.tone(0.003, 0.36, 1487, 0.23, { decay: 3.1 });
    s.air(0, 0.046, 1620, 0.09, 0.98);
  }),

  // Three steam pipes catch at different speeds, then sag as the train passes.
  // The track joints come in pairs. Each chuff has a short, higher intake of air.
  train: cue(3.18, 0.077, 0.144, 0.014, (s) => {
    for (const [f, level, delay] of [[293.66, 0.76, 0], [369.99, 0.51, 0.029], [440, 0.46, 0.013]]) {
      s.strike(delay, 1.08, f, level, FELT, {
        from: f * 0.87, settle: 0.052, attack: 0.122, decay: 0.55, release: 0.49, vibrato: [5.21 + delay * 27, 1.6],
      });
      s.air(delay, 1.15, f * 3.1, 0.066, 4, { attack: 0.098, decay: 0.56, release: 0.46 });
    }
    s.air(0, 1.12, 1580, 0.115, 0.77, { attack: 0.14, decay: 1, release: 0.47 });
    for (const f of [293.66, 369.99, 440])
      s.tone(0.455, 0.806, f * 0.927, 0.145, { from: f, settle: 0.325, attack: 0.182, decay: 2.9, release: 0.46 });
    s.air(0.48, 2.67, 115, 0.34, 1.4, { attack: 0.87, decay: 0.89, release: 0.48 });
    s.air(0.73, 2.44, 386, 0.14, 1, { attack: 0.95, decay: 0.63, release: 0.48 });
    for (let i = 0; i < 9; i++) {
      const t = 0.58 + i * 0.261, amp = Math.sin(Math.PI * (i + 1) / 10);
      s.air(t, 0.226, 983 - i * 49, 0.223 * amp, 0.94, { attack: 0.028, decay: 2.8 });
      s.air(t + 0.132, 0.113, 1670, 0.085 * amp);
      for (const off of [0, 0.097]) {
        s.strike(t + off, 0.111, off ? 173 : 149, 0.37 * amp, DRUM, { attack: 0.003 });
        s.air(t + off, 0.062, 1880, 0.086 * amp, 1.82);
      }
    }
  }),

  // A big hollow barrel breaking apart, with a longer roll and falling wood.
  tnt: cue(1.345, 0.134, 0.084, 0.054, (s) => {
    thump(s, 0, 64, 1, 0.748);
    s.air(0, 0.365, 518, 0.31, 0.72);
    s.air(0.004, 1.34, 82, 0.49, 1.45, { attack: 0.054, decay: 3.7 });
    s.air(0.012, 0.71, 211, 0.32, 0.7, { attack: 0.023 });
    for (const [t, f, v] of [[0.063, 436, 0.37], [0.106, 268, 0.33], [0.169, 345, 0.23], [0.285, 187, 0.18], [0.414, 303, 0.094]])
      s.strike(t, 0.139, f, v, WOOD);
  }),

  alarm: cue(0.35, 0.069, 0.154, 0, (s) => {
    for (const [at, f] of [[0, 293.66], [0.116, 220]]) {
      s.strike(at, 0.224, f, 0.9, REED, { attack: 0.014, from: f * 0.96, decay: 3.37 });
      s.strike(at, 0.106, f * 2, 0.34, WOOD);
    }
  }),

  reverse: cue(0.668, 0.091, 0.119, 0.027, (s) => {
    for (const [t, f] of [[0, 165], [0.078, 103]]) {
      thump(s, t, f, 0.93, 0.203);
      s.air(t, 0.102, 899, 0.162, 1.14);
    }
    s.strike(0.097, 0.564, 151, 0.39, REED, { from: 65, settle: 0.17, attack: 0.163, decay: 2.4, release: 0.46 });
    s.air(0.111, 0.541, 345, 0.15, 1.37, { attack: 0.173 });
  }),

  // Two companions answering one another.
  decoy: cue(0.64, 0.073, 0.245, 0.012, (s) => {
    s.air(0, 0.401, 875, 0.097, 0.87, { attack: 0.074 });
    for (const [at, f] of [[0, 369.99], [0.157, 493.88]]) {
      s.strike(at, 0.267, f, 0.96, WOOD, { from: f * 0.66, settle: 0.017 });
      s.strike(at + 0.061, 0.396, f * 1.5, 0.55, GLASS, { from: f * 1.3, settle: 0.012 });
    }
  }),

  poof: cue(0.322, 0.065, 0.116, 0.081, (s) => {
    s.air(0, 0.236, 854, 0.42, 0.91, { attack: 0.012 });
    s.air(0.023, 0.291, 358, 0.36, 0.75, { attack: 0.029 });
    s.tone(0, 0.119, 158, 0.71, { from: 411, settle: 0.017 });
  }),

  wire: cue(0.631, 0.075, 0.196, 0.015, (s) => {
    s.strike(0, 0.619, 220, 0.85, STRING, { from: 237, settle: 0.013, vibrato: [6.3, 1.7] });
    s.strike(0.007, 0.35, 442, 0.29, FELT, { from: 465 });
    s.air(0, 0.048, 1690, 0.137, 0.93);
    s.strike(0.037, 0.102, 131, 0.39, WOOD);
  }),

  trip: cue(0.967, 0.109, 0.134, 0.043, (s) => {
    s.strike(0, 0.146, 164, 0.88, STRING, { from: 412, settle: 0.025 });
    s.air(0, 0.112, 1620, 0.19);
    thump(s, 0.049, 76, 1, 0.51);
    s.air(0.047, 0.5, 873, 0.24, 1.4, { attack: 0.041 });
    s.air(0.068, 0.68, 381, 0.36, 1.1, { attack: 0.09 });
    s.air(0.074, 0.883, 104, 0.41, 1.1, { attack: 0.096 });
  }),

  // The light comes on at once and leaves a glassy afterglow across the blackout.
  flash: cue(0.72, 0.061, 0.249, 0.015, (s) => {
    s.air(0, 0.197, 1618, 0.26, 0.66, { attack: 0.006 });
    s.strike(0, 0.441, 293.66, 0.63, GLASS, { from: 310 });
    bloom(s, 0.048, 659.26, 0.195, 0.634);
    s.strike(0.007, 0.7, 880, 0.31, GLASS, { attack: 0.051, decay: 3.7 });
    s.tone(0.026, 0.624, 146.83, 0.59, { from: 173, attack: 0.045, decay: 2.4, release: 0.52 });
  }),

  breach: cue(0.876, 0.112, 0.127, 0.068, (s) => {
    thump(s, 0, 89, 0.97, 0.42);
    thump(s, 0.113, 62, 0.76, 0.62);
    s.air(0, 0.5, 428, 0.39, 0.84);
    s.air(0.044, 0.82, 157, 0.42, 1.31, { attack: 0.112 });
    [279, 166, 320, 183, 242, 201].forEach((f, i) => {
      const at = 0.083 + i * 0.049 + i * i * 0.012;
      s.strike(at, 0.131, f, 0.42 / (1 + i * 0.37), DRUM);
      s.air(at, 0.111, f * 4, 0.18 / (1 + i * 0.62));
    });
  }),

  // The horde hums a sleepy, rounded vowel. A little breath before the mouth opens.
  groan: cue(0.834, 0.054, 0.157, 0.087, (s) => {
    s.air(0, 0.57, 433, 0.133, 1.91, { attack: 0.079 });
    const mouth: Modes = [[1, 0.79, 1], [2, 0.48, 0.95], [3, 0.83, 0.87], [4, 0.42, 0.77], [7, 0.12, 0.56]];
    s.strike(0.013, 0.81, 97, 0.85, mouth, { from: 148, settle: 0.352, attack: 0.124, vibrato: [4.2, 2.8], decay: 1.94, release: 0.46 });
    s.air(0.302, 0.496, 295, 0.107, 1.92, { attack: 0.178 });
  }),

  splat: cue(0.368, 0.076, 0.09, 0.086, (s) => {
    thump(s, 0, 97, 0.85, 0.194);
    s.air(0, 0.173, 605, 0.38, 0.83);
    s.tone(0, 0.135, 72, 0.66, { from: 323, settle: 0.021 });
    for (const [at, f, v] of [[0.038, 529, 0.45], [0.076, 392, 0.4], [0.139, 676, 0.29], [0.233, 337, 0.23]])
      drop(s, at, f, v, 0.117);
  }),
};

export type EffectId = keyof typeof effects;
