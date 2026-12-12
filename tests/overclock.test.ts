/**
 * The overclock and the scrambler (the owner's picks, 12 December 2026).
 *
 * Overclock: top speed for 4 s, then a cool-down of 4 s that starts slower than the robot's own speed and
 * eases back to it. A curse wins over it while both are on.
 *
 * Scrambler: one to avoid. For 6 s the robot's directions are turned round (up walks down, left walks right).
 * It is not the curse (that slows you down): both can be on at once. CPU players walk round it, never go for
 * it, and if they run into one they still go where they mean to.
 */
import assert from 'node:assert';
import {
  createWorld,
  step,
  cloneWorld,
  PlayerInput,
  World,
  ITEM_CHANCE,
  BASE_SPEED,
  SPEED_STEP,
  MAX_SPEED_ITEMS,
  CLOCK_TICKS,
  CLOCK_BURST_TICKS,
  CLOCK_COOL_TICKS,
  CLOCK_SPEED,
  CLOCK_COOL_SPEED,
  CURSE_SPEED,
  SCRAMBLE_TICKS,
  TICK_HZ,
  SHIELD_TICKS,
  playerSpeed,
} from '../src/sim';
import { createBot, botInput, BOT_LEVELS } from '../src/bot';
import { CUSTOM_KINDS, ITEM_NAMES, SOUND_GROUPS, SOUND_NAMES, defaultSetup, worldConfig } from '../src/setup';
import { PROTOCOL, decodeWorld, encodeWorld, worldHash } from '../src/net';

const arena = (players = 1, seed = 5): World =>
  createWorld({ seed, players: Array.from({ length: players }, (_, i) => ({ colorId: ['gold', 'blue', 'red', 'pink'][i] })), softDensity: 0, roundTicks: 0 });
const none: PlayerInput = { dir: 0, a: false, b: false };
const go = (dir: 0 | 1 | 2 | 3 | 4): PlayerInput => ({ dir, a: false, b: false });
const run = (w: World, inp: PlayerInput, n = 1): void => {
  for (let i = 0; i < n; i++) step(w, [inp]);
};
/** player 0 walks right from (1, 1) onto a power-up lying on (2, 1) */
const pick = (w: World, kind: 'clock' | 'scramble'): void => {
  w.items.push({ cx: 2, cy: 1, kind, age: 20 });
  for (let i = 0; i < 60 && w.items.length; i++) run(w, go(4));
  assert.ok(!w.items.length, `picked up the ${kind}`);
};

// ---------------------------------------------------------------- in the game

for (const kind of ['clock', 'scramble'] as const) {
  assert.ok(ITEM_CHANCE.some(([k, c]) => k === kind && c > 0), `${kind}: in the usual mix`);
  assert.ok(CUSTOM_KINDS.includes(kind), `${kind}: a block in Custom power-ups`);
  assert.ok(ITEM_NAMES.some(([k]) => k === kind), `${kind}: in the Key`);
  assert.ok(SOUND_NAMES.some(([s]) => s === kind) && SOUND_GROUPS.some(([, ids]) => ids.includes(kind)), `${kind}: a sound with a switch`);
  // switched off in Custom power-ups: never in an arena
  const s = defaultSetup('gold');
  s.itemsOn = true;
  s.itemOn[kind] = false;
  for (let seed = 1; seed <= 20; seed++) assert.ok(![...createWorld(worldConfig(s, 'gold', seed)).hidden.values()].includes(kind), `${kind} off: none`);
}
{
  const chance = Object.fromEntries(ITEM_CHANCE) as Record<string, number>;
  assert.equal(chance.clock, chance.shield, 'the overclock as rare as the shield');
  assert.equal(chance.scramble, chance.curse, 'the scrambler as rare as the curse');
}
assert.ok(PROTOCOL >= 27, 'online pages from before them cannot join a room with them');

// ---------------------------------------------------------------- the overclock

{
  const w = arena();
  const p = w.players[0];
  p.speed = 1;
  const own = BASE_SPEED + SPEED_STEP;
  assert.equal(playerSpeed(p), own);
  pick(w, 'clock');
  assert.equal(p.clockTicks, CLOCK_TICKS - 0, 'on from the tick it is picked up');
  assert.equal(playerSpeed(p), CLOCK_SPEED, 'top speed');
  assert.ok(CLOCK_SPEED > BASE_SPEED + SPEED_STEP * MAX_SPEED_ITEMS, 'faster than all the speed power-ups give');
  run(w, none, CLOCK_BURST_TICKS - 1);
  assert.equal(playerSpeed(p), CLOCK_SPEED, 'for 4 s');
  run(w, none);
  const cool = playerSpeed(p);
  assert.ok(cool < own && Math.abs(cool - BASE_SPEED * CLOCK_COOL_SPEED) < 0.01, `then slow (${cool})`);
  let last = cool;
  for (let t = 1; t < CLOCK_COOL_TICKS; t++) {
    run(w, none);
    assert.ok(playerSpeed(p) >= last, 'getting back to its own speed');
    last = playerSpeed(p);
  }
  run(w, none);
  assert.equal(p.clockTicks, 0);
  assert.equal(playerSpeed(p), own, 'back to its own speed after 8 s');
  assert.equal(CLOCK_TICKS, 8 * TICK_HZ);
  // a curse wins over it; a second one starts it again
  p.clockTicks = CLOCK_TICKS;
  p.curseTicks = 60;
  assert.equal(playerSpeed(p), BASE_SPEED * CURSE_SPEED, 'cursed: slow');
  p.curseTicks = 0;
  assert.equal(playerSpeed(p), CLOCK_SPEED);
  // it really runs faster
  const a = arena();
  const b = arena();
  a.players[0].clockTicks = CLOCK_TICKS;
  run(a, go(2), 30);
  run(b, go(2), 30);
  assert.ok(a.players[0].y > b.players[0].y + 0.5, `further in the same time (${a.players[0].y} against ${b.players[0].y})`);
}

// ---------------------------------------------------------------- the scrambler

{
  const w = arena();
  const p = w.players[0];
  pick(w, 'scramble');
  assert.equal(p.scrambleTicks, SCRAMBLE_TICKS);
  assert.equal(SCRAMBLE_TICKS, 6 * TICK_HZ);
  assert.equal(playerSpeed(p), BASE_SPEED, 'no slower');
  const x = p.x;
  run(w, go(4), 20);
  assert.ok(p.x < x, 'right walks left');
  assert.equal(p.facing, 3);
  const y = p.y;
  run(w, go(1), 10);
  assert.ok(p.y >= y, 'up does not walk up');
  // it wears off after 6 s
  run(w, none, SCRAMBLE_TICKS);
  assert.equal(p.scrambleTicks, 0);
  const x2 = p.x;
  run(w, go(4), 20);
  assert.ok(p.x > x2, 'right walks right again');
  // with a curse as well: slow, and turned round
  p.scrambleTicks = SCRAMBLE_TICKS;
  p.curseTicks = SCRAMBLE_TICKS;
  assert.equal(playerSpeed(p), BASE_SPEED * CURSE_SPEED);
  const x3 = p.x;
  run(w, go(3), 20);
  assert.ok(p.x > x3, 'cursed and scrambled: left walks right');
}
for (const level of BOT_LEVELS) {
  // a scrambled CPU player still goes where it means to: it is not knocked out by its own bombs, and moves about
  const w = createWorld({ roundTicks: 0, seed: 3, players: [{ colorId: 'gold' }, { colorId: 'blue' }] });
  const bot = createBot(0, level, 8);
  let moved = 0;
  let px = w.players[0].x;
  let py = w.players[0].y;
  for (let t = 0; t < 30 * TICK_HZ && !w.over; t++) {
    w.players[0].scrambleTicks = SCRAMBLE_TICKS;
    w.players[1].shieldTicks = SHIELD_TICKS;
    step(w, [botInput(w, bot)]);
    const p = w.players[0];
    moved += Math.abs(p.x - px) + Math.abs(p.y - py);
    px = p.x;
    py = p.y;
  }
  assert.ok(w.players[0].alive, `${level}: scrambled for 30 s and still in`);
  assert.ok(moved > 10, `${level}: and getting about (${moved.toFixed(1)} tiles)`);
}
for (const level of ['normal', 'hard'] as const) {
  // Normal and Hard walk round a scrambler lying in their way, as round a curse; no level goes out of its way for one
  const w = arena(2);
  const p = w.players[0];
  w.players[1].x = 13;
  w.players[1].y = 11;
  w.players[1].shieldTicks = SHIELD_TICKS;
  w.items.push({ cx: 2, cy: 1, kind: 'scramble', age: 20 });
  const bot = createBot(0, level, 2);
  for (let t = 0; t < 20 * TICK_HZ; t++) {
    w.players[1].shieldTicks = SHIELD_TICKS;
    step(w, [botInput(w, bot)]);
  }
  assert.equal(p.scrambleTicks, 0, `${level}: never ran into it`);
  assert.ok(w.items.some((it) => it.kind === 'scramble'), `${level}: left it lying`);
  assert.ok(p.alive);
}

// ---------------------------------------------------------------- online

{
  const w = arena();
  const a = cloneWorld(w);
  a.players[0].clockTicks = 5;
  const b = cloneWorld(w);
  b.players[0].scrambleTicks = 5;
  assert.notEqual(worldHash(a), worldHash(w), 'the overclock is part of the checksum');
  assert.notEqual(worldHash(b), worldHash(w), 'and the scrambler');
  assert.notEqual(worldHash(a), worldHash(b));
  const back = decodeWorld(JSON.parse(JSON.stringify(encodeWorld(a))));
  assert.equal(back.players[0].clockTicks, 5, 'both go whole over the wire');
}

console.log('overclock and scrambler checks passed');
