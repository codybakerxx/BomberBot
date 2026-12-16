/** Web Audio playback. All effects are synthesised in code. See score.ts for their
 * instruments, and place() below for the original placement sound. */
import { effects, type EffectId } from './score';
import { SAMPLE_RATE } from './synth';

let ac: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
const buffers = new Map<EffectId, AudioBuffer>();
const ids = Object.keys(effects) as EffectId[];

let level = 0.8;
let muted = new Set<string>();
export function setSound(on: boolean, volume: number, off: string[]): void {
  level = on ? Math.max(0, Math.min(1, volume / 100)) : 0;
  muted = new Set(off);
  if (master) master.gain.value = level;
}

/** Switch sound on from a user gesture. Keep the original master and placement signal path. */
export function initAudio(): void {
  try {
    if (!ac) {
      ac = new AudioContext();
      const squash = ac.createDynamicsCompressor();
      squash.threshold.value = -16;
      squash.knee.value = 10;
      squash.ratio.value = 5;
      squash.attack.value = 0.003;
      squash.release.value = 0.18;
      master = ac.createGain();
      master.gain.value = level;
      master.connect(squash).connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      warm(ac);
    }
    void ac.resume();
  } catch {
    ac = null;
  }
}

/** A single source per cue, even for the train and fanfare. The browser converts
 * the cached buffers to the output device's sample rate at playback. */
function buffer(a: AudioContext, id: EffectId, prepared?: Float32Array[]): AudioBuffer {
  const old = buffers.get(id);
  if (old) return old;
  const channels = prepared ?? effects[id].render();
  const sound = a.createBuffer(channels.length, channels[0].length, SAMPLE_RATE);
  channels.forEach((channel, i) => sound.getChannelData(i).set(channel));
  buffers.set(id, sound);
  return sound;
}

declare const __AUDIO_WORKER__: string;
type Prepared = { id: EffectId; channels: Float32Array[] };

/** Prepare the sounds off the main thread. The worker lives in the HTML. A cue
 * requested before its turn can still play immediately from the same recipe.
 * When workers are blocked, spread preparation across small jobs after the tap. */
function warm(a: AudioContext): void {
  let i = 0;
  const next = () => {
    if (a !== ac) return;
    buffer(a, ids[i++]);
    if (i < ids.length) setTimeout(next, 16);
  };
  let url: string | undefined;
  try {
    if (typeof __AUDIO_WORKER__ !== 'undefined' && typeof Worker !== 'undefined') {
      url = URL.createObjectURL(new Blob([__AUDIO_WORKER__], { type: 'text/javascript' }));
      const worker = new Worker(url);
      const stop = () => {
        worker.terminate();
        URL.revokeObjectURL(url!);
      };
      worker.onmessage = ({ data }: MessageEvent<Prepared | null>) => {
        if (!data || a !== ac) return stop();
        buffer(a, data.id, data.channels);
      };
      worker.onerror = (event) => {
        event.preventDefault();
        stop();
        setTimeout(next, 0);
      };
      return;
    }
  } catch {
    if (url) URL.revokeObjectURL(url);
  }
  setTimeout(next, 0);
}

/** Resume after the phone returns from the background, a call or a locked screen. */
export function wakeAudio(): void {
  if (ac && ac.state !== 'running' && ac.state !== 'closed') void ac.resume().catch(() => {});
}

const vary = (by = 0.06): number => 1 + (Math.random() * 2 - 1) * by;

/** Untouched sound of setting a bomb down. Preserve both exponential ramps, the
 * filter and the random section of fuse noise, including the original timings. */
function place(a: AudioContext, out: GainNode): void {
  const p = vary();
  function voice(type: OscillatorType, from: number, to: number, dur: number, vol: number): void {
    const t = a.currentTime;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from * p, t);
    o.frequency.exponentialRampToValueAtTime(to * p, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  voice('sine', 210, 95, 0.14, 0.32);
  voice('triangle', 640, 420, 0.05, 0.08);
  const t = a.currentTime + 0.05;
  const src = a.createBufferSource();
  src.buffer = noiseBuf;
  const f = a.createBiquadFilter();
  f.type = 'highpass';
  f.Q.value = 0.8;
  f.frequency.setValueAtTime(4200, t);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.05, t + 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 0.5, 0.16 + 0.02);
}

export type SoundId = 'place' | EffectId;

// An eight-player chain can start many copies of a buffer almost together. Keep
// the first hit clear and ease back the copies before the master compressor.
const bursts = new Map<EffectId, { start: number; count: number }>();

function play(id: SoundId, audition = false): void {
  if (!ac || !master || ac.state !== 'running' || level <= 0) return;
  if (id === 'place') return place(ac, master);
  const src = ac.createBufferSource();
  src.buffer = buffer(ac, id);
  src.playbackRate.value = vary(effects[id].drift);
  const t = ac.currentTime;
  const burst = bursts.get(id);
  if (!audition && burst && t - burst.start < 0.115) {
    const trim = ac.createGain();
    trim.gain.value = 1 / ++burst.count;
    src.connect(trim).connect(master);
  } else {
    if (!audition) bursts.set(id, { start: t, count: 1 });
    src.connect(master);
  }
  src.start();
}

/** main.ts plays by event. The Settings play buttons ignore the individual
 * switches but always respect the master sound switch and volume. */
const all: SoundId[] = ['place', ...ids];
export const sfx = Object.fromEntries(
  all.map((id) => [id, (): void => { if (!muted.has(id)) play(id); }]),
) as Record<SoundId, () => void>;

export function preview(id: string): void {
  if (all.includes(id as SoundId)) play(id as SoundId, true);
}
