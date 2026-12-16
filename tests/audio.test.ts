/** Exercise the real synthesis without an audio device. */
import assert from 'node:assert/strict';
import { sfx } from '../src/audio';
import { effects, type EffectId } from '../src/score';
import { SOUND_NAMES } from '../src/setup';
import { SAMPLE_RATE } from '../src/synth';

const ids = Object.keys(effects) as EffectId[];
const names = SOUND_NAMES.map(([id]) => id).sort();
assert.deepEqual(Object.keys(sfx).sort(), names);
assert.deepEqual(['place', ...ids].sort(), names, 'only placement keeps the live patch');

const fingerprints = new Set<string>();
let bytes = 0;
for (const id of ids) {
  const sound = effects[id];
  const channels = sound.render();
  // The worker and the inline fallback must produce identical buffers.
  assert.deepEqual(channels, sound.render(), id);
  assert.equal(channels.length, id === 'explode' ? 1 : 2);
  assert.ok(sound.drift >= 0 && sound.drift < 0.1);
  const n = channels[0].length;
  assert.ok(n > SAMPLE_RATE / 5 && n < 4 * SAMPLE_RATE, id);
  let energy = 0, centre = 0, max = 0;
  for (const x of channels) {
    bytes += x.byteLength;
    assert.equal(x.length, n);
    assert.equal(Math.abs(x[0]) + Math.abs(x[n - 1]), 0, id + ' opens and closes at silence');
    assert.ok(x.every(Number.isFinite), id);
    for (const sample of x) {
      max = Math.max(max, Math.abs(sample));
      energy += sample * sample / channels.length;
    }
  }
  assert.ok(max > 0.047 && max < 0.68, id + ' leaves headroom');
  for (let i = 0; i < n; i++) centre += ((channels[0][i] + channels[channels.length - 1][i]) / 2) ** 2;
  assert.ok(centre > energy * 0.81, id + ' stays audible in mono');
  fingerprints.add(channels[0].slice(0, 240).join(','));
}
assert.equal(fingerprints.size, ids.length, 'each effect has its own attack');
assert.ok(bytes < 6 * 1024 * 1024, 'keep the generated sound bank small on phones');

// The blast has one low, smooth decay. Leave enough energy after the initial
// thump, but no second peak or abrupt ending.
const [blast] = effects.explode.render();
assert.equal(blast.length, 1.2 * SAMPLE_RATE);
const average = (start: number, stop: number) => {
  let total = 0;
  for (let i = start; i < stop; i++) total += blast[i] ** 2;
  return Math.sqrt(total / (stop - start));
};
const step = SAMPLE_RATE / 5;
let rms = average(0, step);
for (let i = step; i < blast.length; i += step) {
  const next = average(i, i + step);
  assert.ok(next < rms * 0.85);
  rms = next;
}
assert.ok(average(step, 2 * step) > 0.028);
assert.ok(average(blast.length - 480, blast.length) < 0.0001);
console.log('sound coverage, synthesis, levels, mono balance and blast decay passed');
