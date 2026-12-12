/**
 * The bubble power-up (the owner's design, 12 December 2026): rare by default. A robot that runs into it is put
 * in a see-through bubble at once, which floats off a random way over every block for 6 s and then pops, landing
 * it on the open floor nearest where it was. While it floats it is protected from everything and cannot place
 * bombs (or use B), and it picks nothing up.
 */
import assert from 'node:assert';
import {
  createWorld,
  step,
  cloneWorld,
  PlayerInput,
  World,
  Bomb,
  ITEM_CHANCE,
  ITEM_WEIGHT,
  BUBBLE_TICKS,
  BUBBLE_SPEED,
  FLOOR,
  HARD,
  SOFT,
  TICK_HZ,
  playerSpeed,
} from '../src/sim';
import { createBot, botInput, BOT_LEVELS } from '../src/bot';
import { CUSTOM_KINDS, ITEM_NAMES, SOUND_GROUPS, SOUND_NAMES, defaultSetup, itemChances, readSetup, worldConfig } from '../src/setup';
import { decodeWorld, encodeWorld, worldHash } from '../src/net';

/** An empty arena 13 by 11 inside its wall, no timer: pillars on even rows and columns. */
const arena = (players = 1, seed = 5): World =>
  createWorld({ seed, players: Array.from({ length: players }, (_, i) => ({ colorId: ['gold', 'blue', 'red', 'pink'][i] })), softDensity: 0, roundTicks: 0 });
const none: PlayerInput = { dir: 0, a: false, b: false };
const go = (dir: 0 | 1 | 2 | 3 | 4, a = false, b = false): PlayerInput => ({ dir, a, b });
const run = (w: World, inp: PlayerInput, n = 1): void => {
  for (let i = 0; i < n; i++) step(w, [inp]);
};
const bomb = (id: number, owner: number, cx: number, cy: number, fuse: number, range: number): Bomb => ({
  id, owner, x: cx, y: cy, cx, cy, fuse, range, age: 0, state: 'ground', slide: 0, speed: 0, heldBy: -1, lifted: false, fromX: 0, fromY: 0, flyDir: 0, flyDist: 0, flyT: 0,
});
/** player 0 walks right from (1, 1) into a bubble lying on (2, 1): in a bubble from that tick */
const bubbled = (w: World): void => {
  const p = w.players[0];
  w.items.push({ cx: 2, cy: 1, kind: 'bubble', age: 20 });
  for (let i = 0; i < 60 && !p.bubbleTicks; i++) run(w, go(4));
  assert.equal(p.bubbleTicks, BUBBLE_TICKS, 'in a bubble the moment it reaches it');
};

// ---------------------------------------------------------------- how rare it is

{
  assert.deepEqual(ITEM_WEIGHT.slice(-3).map(([k]) => k), ['bubble', 'clock', 'scramble'], 'among the newest kinds, at the end of the mix (the overclock and the scrambler came after it)');
  const chance = Object.fromEntries(ITEM_CHANCE) as Record<string, number>;
  assert.equal(chance.bubble, chance.shield, 'as rare as the shield');
  assert.ok(chance.bubble < chance.kick / 2, 'rarer than the boot and the glove');
  // not made sure of: plenty of arenas have none
  let without = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const w = createWorld({ roundTicks: 0, seed, players: [{ colorId: 'gold' }, { colorId: 'blue' }] });
    if (![...w.hidden.values()].includes('bubble')) without++;
  }
  assert.ok(without > 40 && without < 140, `some arenas have no bubble (${without} of 200)`);
}

// ---------------------------------------------------------------- picking it up, floating, popping

{
  const w = arena();
  const p = w.players[0];
  bubbled(w);
  assert.ok(w.events.some((e) => e.type === 'pickup' && e.kind === 'bubble' && e.player === 0));
  assert.ok(!w.items.length, 'the power-up is used up');
  const sp = Math.hypot(p.bubbleVx, p.bubbleVy);
  assert.ok(Math.abs(sp - BUBBLE_SPEED) < 1e-9, `it drifts at ${BUBBLE_SPEED} tiles a tick (${sp})`);
  // it floats by itself, whatever is pressed, staying over the arena; no bombs, nothing from B
  let x = p.x;
  let y = p.y;
  let left = BUBBLE_TICKS;
  let overBlock = false;
  for (let t = 0; t < BUBBLE_TICKS - 1; t++) {
    run(w, go((1 + (t % 4)) as 1 | 2 | 3 | 4, t % 2 === 0, t % 3 === 0));
    left--;
    assert.equal(p.bubbleTicks, left);
    assert.ok(Math.abs(Math.hypot(p.x - x, p.y - y) - BUBBLE_SPEED) < 1e-6 || p.x <= 1.04 || p.y <= 1.04 || p.x >= w.w - 2.04 || p.y >= w.h - 2.04, 'steady, but for a bounce off the wall');
    assert.ok(p.x >= 1 && p.y >= 1 && p.x <= w.w - 2 && p.y <= w.h - 2, 'inside the outer wall');
    x = p.x;
    y = p.y;
    if (w.tiles[Math.round(p.y) * w.w + Math.round(p.x)] === HARD) overBlock = true;
    assert.equal(w.bombs.length, 0, 'no bombs from a bubble');
  }
  assert.ok(overBlock, 'it floated over a solid block on the way');
  // the pop (A held through it): on the open floor nearest where it was, right on the tile's middle
  run(w, go(0, true));
  const pop = w.events.find((e) => e.type === 'pop');
  assert.ok(pop && pop.type === 'pop' && pop.player === 0, 'it pops after 6 s');
  assert.equal(p.bubbleTicks, 0);
  assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y), 'on a tile centre');
  assert.equal(w.tiles[p.y * w.w + p.x], FLOOR, 'on open floor');
  assert.ok(Math.abs(p.x - pop.x) + Math.abs(p.y - pop.y) <= 2, 'near where it popped');
  assert.equal(p.bubblePop, w.tick);
  // and walks, and places bombs, again (A held down through the pop counts only once let go)
  run(w, go(0, true));
  assert.equal(w.bombs.length, 0, 'A held since the bubble: nothing yet');
  run(w, none);
  run(w, go(0, true));
  assert.equal(w.bombs.length, 1, 'a fresh press places a bomb');
}

// it lands on open floor even when it pops over a block, a brick or a bomb
{
  const w = arena(1);
  const p = w.players[0];
  w.tiles[3 * w.w + 3] = SOFT;
  w.bombs.push(bomb(70, 0, 3, 4, 9999, 1));
  bubbled(w);
  p.x = 3;
  p.y = 3; // over the brick
  p.bubbleVx = 0;
  p.bubbleVy = 0;
  p.bubbleTicks = 1;
  run(w, none);
  assert.equal(p.bubbleTicks, 0);
  const at = w.tiles[p.y * w.w + p.x];
  assert.equal(at, FLOOR, 'on floor');
  assert.ok(!(p.x === 3 && p.y === 4), 'not on the bomb');
  assert.equal(Math.abs(p.x - 3) + Math.abs(p.y - 3), 1, 'next to the brick');
  // over a solid block (a pillar at 2, 2)
  const w2 = arena(1);
  const q = w2.players[0];
  bubbled(w2);
  Object.assign(q, { x: 2, y: 2, bubbleVx: 0, bubbleVy: 0, bubbleTicks: 1 });
  assert.equal(w2.tiles[2 * w2.w + 2], HARD);
  run(w2, none);
  assert.equal(w2.tiles[q.y * w2.w + q.x], FLOOR);
  assert.equal(Math.abs(q.x - 2) + Math.abs(q.y - 2), 1);
}

// a pocket shut in by bricks, too small to bomb out of, is skipped (the owner's pick, 12 December 2026)
{
  const w = arena(1);
  const q = w.players[0];
  bubbled(w);
  // a pocket of one tile at (5, 3): bricks on its four sides (pillars stand at even columns and rows)
  for (const [x, y] of [[5, 2], [5, 4], [4, 3], [6, 3]]) w.tiles[y * w.w + x] = SOFT;
  Object.assign(q, { x: 5, y: 3, bubbleVx: 0, bubbleVy: 0, bubbleTicks: 1 });
  run(w, none);
  assert.ok(!(q.x === 5 && q.y === 3), 'not into the pocket');
  assert.equal(w.tiles[q.y * w.w + q.x], FLOOR);
  assert.equal(Math.abs(q.x - 5) + Math.abs(q.y - 3), 2, 'just outside it');
}

// nearest in a straight line from where the bubble was, not from the tile it was over (every open tile here a
// pocket of one, so the nearest open tile)
{
  const w = arena(1);
  const q = w.players[0];
  bubbled(w);
  // over the brick at (5, 4), a little right of it and down: every other tile a brick but three
  for (let y = 1; y <= w.h - 2; y++) for (let x = 1; x <= w.w - 2; x++) if (w.tiles[y * w.w + x] === FLOOR) w.tiles[y * w.w + x] = SOFT;
  w.tiles[3 * w.w + 5] = FLOOR; // 1.4 away
  w.tiles[4 * w.w + 7] = FLOOR; // 1.75 away
  w.tiles[4 * w.w + 3] = FLOOR; // 2.3 away
  Object.assign(q, { x: 5.3, y: 4.4, bubbleVx: 0, bubbleVy: 0, bubbleTicks: 1 });
  run(w, none);
  assert.deepEqual([q.x, q.y], [5, 3], 'the open tile nearest the bubble');
  // the same with (5, 3) taken by a bomb: the next nearest
  const w2 = arena(1);
  const r = w2.players[0];
  bubbled(w2);
  for (let y = 1; y <= w2.h - 2; y++) for (let x = 1; x <= w2.w - 2; x++) if (w2.tiles[y * w2.w + x] === FLOOR) w2.tiles[y * w2.w + x] = SOFT;
  for (const [x, y] of [[5, 3], [7, 4], [3, 4]]) w2.tiles[y * w2.w + x] = FLOOR;
  w2.bombs.push(bomb(70, 0, 5, 3, 9999, 1));
  Object.assign(r, { x: 5.3, y: 4.4, bubbleVx: 0, bubbleVy: 0, bubbleTicks: 1 });
  run(w2, none);
  assert.deepEqual([r.x, r.y], [7, 4], 'the next nearest, not the bomb');
}

// ---------------------------------------------------------------- protected

{
  const w = arena(2);
  const p = w.players[0];
  bubbled(w);
  p.bubbleVx = 0;
  p.bubbleVy = 0;
  const cx = Math.round(p.x);
  const cy = Math.round(p.y);
  const x0 = p.x;
  const y0 = p.y;
  // a rival's blast right under it, a falling block on its tile, a power-up under it
  w.bombs.push(bomb(80, 1, cx, cy, 1, 3));
  w.falling.push({ cx, cy, landAt: w.tick + 5 });
  w.items.push({ cx, cy, kind: 'shield', age: 20 });
  run(w, none, 20);
  assert.ok(p.alive, 'nothing reaches it');
  assert.ok(!w.events.some((e) => e.type === 'death'));
  assert.equal(p.shieldTicks, 0, 'and it picked nothing up');
  assert.ok(w.items.some((it) => it.kind === 'shield'), 'the power-up is still there');
  assert.ok(p.x === x0 && p.y === y0, 'the block did not push it about');
  // a rival can place a bomb under it
  const r = w.players[1];
  Object.assign(r, { x: 3, y: 3 });
  Object.assign(p, { x: 3, y: 3 });
  step(w, [none, go(0, true)]);
  assert.ok(w.bombs.some((b) => b.cx === 3 && b.cy === 3 && b.owner === 1), 'a robot in a bubble does not keep bombs off its tile');
}

// a bomb it was carrying is set down where it stands, and a plane it was flying comes home
{
  const w = arena();
  const p = w.players[0];
  p.canGrab = true;
  w.bombs.push(bomb(60, 0, 1, 1, 9999, 1));
  p.activeBombs = 1;
  run(w, go(0, false, true));
  assert.ok(p.carrying, 'lifted');
  run(w, none);
  w.items.push({ cx: 2, cy: 1, kind: 'bubble', age: 20 });
  for (let i = 0; i < 60 && !p.bubbleTicks; i++) run(w, go(4));
  assert.ok(p.bubbleTicks > 0);
  assert.equal(p.carrying, 0);
  const b = w.bombs.find((o) => o.id === 60)!;
  assert.equal(b.state, 'ground', 'set down');
  assert.equal(b.heldBy, -1);
  run(w, none, 3);
  assert.equal(b.state, 'ground', 'left behind');
}
{
  const w = arena(2);
  const p = w.players[0];
  Object.assign(p, { laptop: true, flying: 100, planeX: 5, planeY: 5, planeDir: 0, planeBombs: 1 });
  w.items.push({ cx: Math.round(p.x), cy: Math.round(p.y), kind: 'bubble', age: 20 });
  step(w, [none, none]);
  assert.ok(p.bubbleTicks > 0);
  assert.equal(p.flying, 0, 'the plane comes home');
  assert.ok(!p.laptop, 'the laptop used up');
}

// ---------------------------------------------------------------- the same everywhere (online)

{
  // the way it floats is picked by the rules alone: two copies of a round, and a copy sent over the wire, agree
  const a = arena(2, 9);
  const b = arena(2, 9);
  bubbled(a);
  bubbled(b);
  assert.equal(a.players[0].bubbleVx, b.players[0].bubbleVx);
  assert.equal(a.players[0].bubbleVy, b.players[0].bubbleVy);
  const sent = decodeWorld(encodeWorld(a));
  assert.equal(worldHash(sent), worldHash(a));
  const c = cloneWorld(a);
  for (let t = 0; t < BUBBLE_TICKS + 10; t++) {
    step(a, [none, none]);
    step(c, [none, none]);
    step(sent, [none, none]);
  }
  assert.equal(worldHash(a), worldHash(c));
  assert.equal(worldHash(a), worldHash(sent));
  assert.equal(a.players[0].x, sent.players[0].x);
  // a different moment, or another robot, floats another way
  const ways = new Set<string>();
  for (let seed = 1; seed <= 12; seed++) {
    const w = arena(1, seed);
    run(w, none, seed * 3);
    bubbled(w);
    ways.add(`${w.players[0].bubbleVx.toFixed(4)},${w.players[0].bubbleVy.toFixed(4)}`);
  }
  assert.ok(ways.size >= 10, `random ways (${ways.size} of 12 differ)`);
  // floating changes the checksum: a copy that has it floating elsewhere is noticed
  const d = cloneWorld(a);
  d.players[0].bubbleTicks = 5;
  assert.notEqual(worldHash(d), worldHash(a));
}

// ---------------------------------------------------------------- the lobby and the sounds

{
  assert.ok(ITEM_NAMES.some(([k, name]) => k === 'bubble' && name === 'Bubble'), 'in the Key and Custom power-ups');
  assert.ok(CUSTOM_KINDS.includes('bubble'));
  const s = defaultSetup('gold');
  assert.equal(s.itemOn.bubble, true);
  const mix = Object.fromEntries(itemChances(s));
  assert.equal(mix.bubble, Object.fromEntries(ITEM_CHANCE).bubble, 'the usual chance by default');
  // switched off in Custom power-ups: none
  const off = { ...s, itemsOn: true, itemOn: { ...s.itemOn, bubble: false } };
  assert.equal(Object.fromEntries(itemChances(off)).bubble, 0);
  const cfg = worldConfig(off, 'gold', 3);
  assert.ok(!cfg.itemChance || !cfg.itemChance.some(([k, c]) => k === 'bubble' && c > 0));
  // a setup saved before the bubble: it comes in at the usual amount, switched on
  const saved = JSON.parse(JSON.stringify(s));
  delete saved.items.bubble;
  delete saved.itemOn.bubble;
  const back = readSetup(saved, 'gold', ['gold', 'blue']);
  assert.equal(back.items.bubble, s.items.bubble);
  assert.equal(back.itemOn.bubble, true);
  for (const id of ['bubble', 'pop']) {
    assert.ok(SOUND_NAMES.some(([k]) => k === id), `${id} has a switch in Settings › Sound`);
    assert.ok(SOUND_GROUPS.some(([, ids]) => ids.includes(id)));
  }
}

// ---------------------------------------------------------------- CPU players

for (const level of BOT_LEVELS) {
  // in a bubble a CPU player presses nothing; bubbles everywhere, it keeps playing, never knocked out while
  // floating, and never blasts itself after landing any more than usual (it is checked over long matches by
  // experiments/cpu-matches.ts)
  const w = createWorld({
    roundTicks: 0,
    seed: 21,
    players: [{ colorId: 'gold' }, { colorId: 'blue' }, { colorId: 'red' }],
    itemChance: [['bubble', 0.5], ['bomb', 0.1]],
  });
  const bots = [0, 1, 2].map((i) => createBot(i, level, 40 + i));
  let floated = 0;
  let pops = 0;
  for (let t = 0; t < 60 * TICK_HZ && !w.over; t++) {
    const inputs = bots.map((bot) => botInput(w, bot));
    w.players.forEach((p, i) => {
      if (p.bubbleTicks > 0) {
        assert.deepStrictEqual(inputs[i], none, `${level}: nothing pressed in a bubble`);
        floated++;
      }
    });
    const before = w.players.map((p) => p.bubbleTicks > 0 && p.alive);
    step(w, inputs);
    w.players.forEach((p, i) => {
      if (before[i] && p.bubbleTicks > 0) assert.ok(p.alive, `${level}: nobody knocked out in a bubble`);
    });
    pops += w.events.filter((e) => e.type === 'pop').length;
  }
  assert.ok(floated > 0 && pops > 0, `${level}: some went into bubbles and came out (${floated} ticks, ${pops} pops)`);
}

// after a bubble a robot walks as fast as it did before
{
  const w = arena();
  const p = w.players[0];
  const speed = playerSpeed(p);
  bubbled(w);
  run(w, none, BUBBLE_TICKS);
  assert.equal(p.bubbleTicks, 0);
  assert.equal(playerSpeed(p), speed);
}
