/**
 * The decoy and the trip wire (the owner's design, 26 November 2026).
 *
 * Decoy: two copies of the robot that picks it up appear beside it, and each roams on its own, played like a Hard
 * CPU player, dropping bombs that look real but do nothing (the owner's ask, 12 December 2026; they used to copy
 * its moves). Blasts do not touch them; a falling block or the train pops one in a puff of smoke, and after 15 s
 * they vanish by themselves.
 *
 * Trip wire: B strings it across a gap one tile wide between two solid blocks. Anyone who walks into it, the one
 * who strung it too, sets it off: a blast the whole length of its lane, both ways, to the walls, breaking every
 * brick on the way.
 */
import assert from 'node:assert';
import {
  createWorld,
  step,
  cloneWorld,
  wireSpot,
  wireLane,
  PlayerInput,
  World,
  ITEM_CHANCE,
  DECOY_TICKS,
  DECOY_COUNT,
  POOF_TICKS,
  MAX_WIRES,
  FLAME_TICKS,
  FUSE_TICKS,
  FLOOR,
  SOFT,
  HARD,
  TICK_HZ,
  SHIELD_TICKS,
  playerSpeed,
  decoyInput,
  lights,
} from '../src/sim';
import { createBot, botInput, BOT_LEVELS, createDecoyBrains, decoyInputs } from '../src/bot';
import { ITEM_NAMES, SOUND_GROUPS, SOUND_NAMES, defaultSetup, worldConfig } from '../src/setup';
import { PROTOCOL, decodeWorld, encodeWorld, worldHash } from '../src/net';

/** An empty arena 13 by 11 inside its wall, no timer: pillars on even rows and columns. */
const arena = (players = 1): World =>
  createWorld({ seed: 5, players: Array.from({ length: players }, (_, i) => ({ colorId: ['gold', 'blue', 'red', 'pink'][i] })), softDensity: 0, roundTicks: 0 });
const none: PlayerInput = { dir: 0, a: false, b: false };
const go = (dir: 0 | 1 | 2 | 3 | 4, b = false): PlayerInput => ({ dir, a: false, b });
/** step with player 0 pressing this, the others standing still */
const run = (w: World, inp: PlayerInput, n = 1): void => {
  for (let i = 0; i < n; i++) step(w, [inp]);
};
/** walk player 0 to the middle of (x, y), across then down (the last bit of a step is snapped to the middle) */
const walkTo = (w: World, x: number, y: number): void => {
  const p = w.players[0];
  for (let i = 0; i < 400; i++) {
    const sp = playerSpeed(p);
    if (Math.abs(p.x - x) < sp) p.x = x;
    if (p.x === x && Math.abs(p.y - y) < sp) p.y = y;
    if (p.x === x && p.y === y) break;
    run(w, go(p.x < x ? 4 : p.x > x ? 3 : p.y < y ? 2 : 1));
  }
  assert.ok(p.x === x && p.y === y, `walked to ${x},${y} (at ${p.x},${p.y})`);
};
const flameOn = (w: World, x: number, y: number): boolean => w.flames.some((f) => f.cx === x && f.cy === y);

// ---------------------------------------------------------------- the two new kinds

assert.deepEqual(
  ITEM_CHANCE.slice(-5, -3).map(([k]) => k),
  ['decoy', 'wire'],
  'added at the end of the list (the bubble, the overclock and the scrambler came after them)',
);
assert.ok(ITEM_NAMES.some(([k, n]) => k === 'decoy' && n === 'Decoy'));
assert.ok(ITEM_NAMES.some(([k, n]) => k === 'wire' && n === 'Trip wire'));
for (const id of ['decoy', 'poof', 'wire', 'trip']) {
  assert.ok(SOUND_NAMES.some(([s]) => s === id), `a sound switch for ${id}`);
  assert.ok(SOUND_GROUPS.some(([, ids]) => ids.includes(id)), `${id} in a group`);
}
assert.ok(PROTOCOL >= 17, 'online pages from before them cannot join a room with them');
{
  // every arena is sure to have one of each, unless Custom power-ups switches them off
  const s = defaultSetup('gold');
  for (let seed = 1; seed <= 20; seed++) {
    const kinds = [...createWorld(worldConfig(s, 'gold', seed)).hidden.values()];
    assert.ok(kinds.includes('decoy') && kinds.includes('wire'), `seed ${seed}: a decoy and a trip wire`);
  }
  s.itemsOn = true;
  s.itemOn.decoy = false;
  s.itemOn.wire = false;
  for (let seed = 1; seed <= 20; seed++) {
    const kinds = [...createWorld(worldConfig(s, 'gold', seed)).hidden.values()];
    assert.ok(!kinds.includes('decoy') && !kinds.includes('wire'), 'switched off: none');
  }
}

// ---------------------------------------------------------------- decoys

/** step with player 0 pressing `inp`, and each decoy pressing what `decoy` gives it (by its slot) */
const runWith = (w: World, inp: PlayerInput, decoy: (slot: number) => PlayerInput, n = 1): void => {
  for (let i = 0; i < n; i++) {
    const inputs: (PlayerInput | undefined)[] = [inp];
    for (const d of w.decoys) inputs[decoyInput(w, d.id, d.slot)] = decoy(d.slot);
    step(w, inputs);
  }
};
const fakeLike = (w: World, x: number, y: number, owner = 0) => ({ id: -50, owner, slot: 0, from: w.decoys[0]?.born ?? 0, x, y, cx: x, cy: y, fuse: FUSE_TICKS, range: 2, age: 0, state: 'ground' as const, slide: 0 as const, speed: 0, heldBy: -1, lifted: false, fromX: 0, fromY: 0, flyDir: 0 as const, flyDist: 0, flyT: 0 });
{
  // picking one up: two copies appear on the nearest free tiles
  const w = arena();
  const p = w.players[0];
  w.items.push({ cx: 2, cy: 1, kind: 'decoy', age: 0 });
  for (let i = 0; i < 60 && !w.decoys.length; i++) run(w, go(4));
  assert.ok(w.events.some((e) => e.type === 'decoy' && e.player === 0));
  assert.equal(w.decoys.length, DECOY_COUNT, 'two of them');
  assert.ok(w.decoys.every((d) => d.id === p.id && d.colorId === p.colorId && d.popped < 0), 'copies of the robot');
  assert.deepEqual(w.decoys.map((d) => d.slot).sort(), [0, 1], 'each with its own inputs');
  for (const d of w.decoys) {
    assert.equal(Math.abs(d.x - 2) + Math.abs(d.y - 1), 1, 'right beside it');
    assert.equal(w.tiles[d.y * w.w + d.x], FLOOR);
  }
  assert.ok(!w.items.length, 'the power-up is used');
  assert.equal(p.bombsMax, 1, 'it gives nothing else');
  walkTo(w, 2, 1);

  // they no longer copy its moves: each walks by its own inputs (a Hard CPU player's: decoyInputs)
  const [a, b] = [w.decoys.find((d) => d.slot === 0)!, w.decoys.find((d) => d.slot === 1)!];
  const [ax, ay, bx, by] = [a.x, a.y, b.x, b.y];
  walkTo(w, 3, 1);
  assert.ok(a.x === ax && a.y === ay && b.x === bx && b.y === by, 'its robot walking moves neither');
  const ways = (slot: number): PlayerInput => go(slot === 0 ? (a.x < 3 ? 2 : 1) : 0);
  const [ax2, ay2] = [a.x, a.y];
  runWith(w, none, ways, 20);
  assert.ok(a.x !== ax2 || a.y !== ay2, 'one walks by its own presses');
  assert.ok(b.x === bx && b.y === by, 'the other, pressing nothing, stays');
  assert.equal(p.x, 3, 'and its robot stays put');

  // it vanishes after 15 s in a puff of smoke, and the puff goes too
  const until = a.until;
  assert.equal(until - a.born, DECOY_TICKS);
  run(w, none, until - w.tick - 1);
  assert.ok(w.decoys.every((d) => d.popped < 0), 'still there just before');
  run(w, none);
  assert.ok(w.decoys.every((d) => d.popped === w.tick), 'gone at 15 s');
  assert.equal(w.events.filter((e) => e.type === 'poof').length, 2, 'two puffs of smoke');
  run(w, none, POOF_TICKS);
  assert.equal(w.decoys.length, 0, 'the puffs clear');
}
{
  // a blast does not touch one (the owner's ask, 12 December 2026); it picks nothing up and blocks nobody
  const w = arena(2);
  w.items.push({ cx: 1, cy: 2, kind: 'decoy', age: 0 });
  walkTo(w, 1, 2);
  assert.equal(w.decoys.length, 2);
  const d = w.decoys[0];
  const [dx, dy] = [Math.round(d.x), Math.round(d.y)];
  w.items.push({ cx: dx, cy: dy, kind: 'bomb', age: 0 });
  run(w, none, 5);
  assert.equal(w.items.length, 1, 'a decoy picks nothing up');
  w.items.length = 0;
  w.bombs.push({ id: 99, owner: 1, x: dx, y: dy, cx: dx, cy: dy, fuse: 1, range: 0, age: 0, state: 'ground', slide: 0, speed: 0, heldBy: -1, lifted: false, fromX: 0, fromY: 0, flyDir: 0, flyDist: 0, flyT: 0 });
  run(w, none);
  assert.ok(w.flames.some((f) => f.cx === dx && f.cy === dy), 'the blast is on its tile');
  run(w, none, FLAME_TICKS);
  assert.equal(d.popped, -1, 'and it is still up');
  assert.ok(!w.events.some((e) => e.type === 'poof'));
  assert.ok(w.players[0].alive, 'its robot is fine');
}
{
  // its robot knocked out: its decoys go with it; a second decoy power-up replaces the first two
  const w = arena();
  const p = w.players[0];
  w.items.push({ cx: 2, cy: 1, kind: 'decoy', age: 0 });
  walkTo(w, 2, 1);
  w.items.push({ cx: 3, cy: 1, kind: 'decoy', age: 0 });
  walkTo(w, 3, 1);
  assert.equal(w.decoys.filter((d) => d.popped < 0).length, 2, 'two at a time');
  w.flames.push({ cx: 3, cy: 1, ttl: FLAME_TICKS, owner: 0, kind: 'c', tip: 0 });
  run(w, none);
  assert.ok(!p.alive);
  assert.ok(w.decoys.every((d) => d.popped >= 0), 'its decoys go when it is out');
}
{
  // a decoy's A drops a bomb that looks real: drawn, lit and heard like one, with a blast like one, that does
  // nothing at all (it knocks nobody out, breaks no brick, sets off no real bomb and destroys no power-up)
  const w = arena(2);
  const p = w.players[0];
  p.fire = 3;
  p.bombsMax = 2;
  w.items.push({ cx: 2, cy: 1, kind: 'decoy', age: 0 });
  walkTo(w, 2, 1);
  walkTo(w, 5, 1);
  const d = w.decoys.find((o) => o.slot === 0)!;
  d.x = 9;
  d.y = 5;
  const o = w.players[1];
  o.x = 10;
  o.y = 5;
  w.tiles[3 * w.w + 9] = SOFT; // a brick two up from it
  w.items.push({ cx: 9, cy: 6, kind: 'fire', age: 0 });
  w.bombs.push({ id: 98, owner: 1, x: 9, y: 7, cx: 9, cy: 7, fuse: 9999, range: 1, age: 0, state: 'ground', slide: 0, speed: 0, heldBy: -1, lifted: false, fromX: 0, fromY: 0, flyDir: 0, flyDist: 0, flyT: 0 });
  const A: PlayerInput = { dir: 0, a: true, b: false };
  runWith(w, none, (slot) => (slot === 0 ? A : none));
  assert.equal(w.fakeBombs.length, 1, 'a fake bomb');
  assert.ok(w.events.some((e) => e.type === 'place'), 'with the sound of a real one');
  assert.equal(w.bombs.length, 1, 'not a real one');
  assert.equal(p.activeBombs, 0, 'its robot can still drop all of its own');
  assert.ok(lights(w).some((l) => l.x === 9 && l.y === 5), 'it glows like a real one');
  runWith(w, none, (slot) => (slot === 0 ? A : none), 3);
  assert.equal(w.fakeBombs.length, 1, 'one a tile');
  runWith(w, none, () => none);
  runWith(w, none, (slot) => (slot === 0 ? go(2) : none), 12);
  runWith(w, none, (slot) => (slot === 0 ? A : none));
  runWith(w, none, () => none);
  runWith(w, none, (slot) => (slot === 0 ? go(1) : none), 12);
  runWith(w, none, (slot) => (slot === 0 ? A : none));
  assert.equal(w.fakeBombs.length, 2, 'as many as its robot may drop');
  let fakeBlast = false;
  for (let t = 0; t < FUSE_TICKS + 2 && w.fakeBombs.length; t++) {
    runWith(w, none, () => none);
    if (w.events.some((e) => e.type === 'explode' && e.fake)) fakeBlast = true;
  }
  assert.ok(fakeBlast, 'it goes off, with the sound of a real blast');
  assert.ok(w.fakeFlames.some((f) => f.cx === 10 && f.cy === 5), 'its blast reaches the robot beside it');
  assert.ok(!w.flames.length, 'no real blast');
  runWith(w, none, () => none, FLAME_TICKS + 2);
  assert.ok(o.alive, 'which is fine');
  assert.equal(w.tiles[3 * w.w + 9], SOFT, 'the brick is still there');
  assert.equal(w.items.length, 1, 'and the power-up');
  assert.equal(w.bombs[0].fuse > 9000, true, 'the real bomb was not set off');
  assert.equal(w.fakeFlames.length, 0, 'the fake blast dies down');
  // a real blast sets a fake bomb off early, as it would a real one
  w.fakeBombs.push(fakeLike(w, 11, 1));
  w.flames.push({ cx: 11, cy: 1, ttl: FLAME_TICKS, owner: 1, kind: 'c', tip: 0 });
  runWith(w, none, () => none, 6);
  assert.equal(w.fakeBombs.length, 0, 'set off by a real blast');
}
{
  // the CPU players cannot tell a decoy from its robot: a Hard one bombs a decoy in its line
  const w = arena(2);
  w.players[0].x = 1;
  w.players[0].y = 1;
  w.players[1].x = 11;
  w.players[1].y = 9;
  const bombsBy = (o: World): number => o.bombs.filter((b) => b.owner === 0).length;
  const without = cloneWorld(w);
  const decoyed = cloneWorld(w);
  decoyed.decoys.push({ ...decoyed.players[1], x: 2, y: 1, slot: 0, born: 0, until: DECOY_TICKS, popped: -1 });
  for (const [o, want] of [
    [without, 0],
    [decoyed, 1],
  ] as const) {
    const bot = createBot(0, 'hard', 3);
    for (let t = 0; t < 8 && !bombsBy(o); t++) step(o, [botInput(o, bot)]);
    assert.equal(bombsBy(o), want, want ? 'bombs the decoy' : 'nothing in line without it');
  }
}
{
  // nor a fake bomb from a real one: each level runs from a rival decoy's, but not from its own decoys'
  for (const level of BOT_LEVELS) {
    for (const owner of [0, 1]) {
      const w = arena(2);
      w.players[1].x = 5;
      w.players[1].y = 5;
      w.players[0].x = 11;
      w.players[0].y = 9;
      w.decoys.push({ ...w.players[owner], x: 1, y: 9, slot: 0, born: 0, until: DECOY_TICKS, popped: -1 });
      w.fakeBombs.push(fakeLike(w, 5, 5, owner));
      const bot = createBot(1, level, 4);
      for (let t = 0; t < 12; t++) step(w, [none, botInput(w, bot)]);
      const moved = w.players[1].x !== 5 || w.players[1].y !== 5;
      if (owner === 0) assert.ok(moved, `${level}: runs from a rival decoy's fake bomb`);
      else assert.notEqual(bot.doing, 'flee', `${level}: knows its own decoy's bomb is fake`);
    }
  }
}
{
  // the decoys' brains: each decoy is played by a Hard CPU player of its own (decoyInputs), so the two go their
  // own ways and drop fake bombs, the same way every time from the same seed (online, every page agrees)
  const play = (seed: number): { hash: number; fakes: number; apart: number; walked: number } => {
    // (bricks here and there, and its robot out in the open: a decoy's fake blasts break no bricks, so one that
    // appears boxed in by them stays boxed in)
    const w = createWorld({ seed: 9, players: [{ colorId: 'gold' }, { colorId: 'blue' }, { colorId: 'red' }], roundTicks: 0, softDensity: 0.3 });
    const brains = createDecoyBrains(seed);
    const p = w.players[0];
    p.x = 5;
    p.y = 5;
    w.items.push({ cx: 5, cy: 5, kind: 'decoy', age: 0 });
    let fakes = 0;
    let apart = 0;
    const start = new Map<number, [number, number]>();
    let walked = 0;
    for (let t = 0; t < DECOY_TICKS - 5; t++) {
      for (const q of w.players) q.shieldTicks = SHIELD_TICKS; // (nobody is knocked out: the decoys stay up)
      const inputs: (PlayerInput | undefined)[] = [none];
      decoyInputs(w, brains, inputs);
      step(w, inputs);
      fakes += w.events.filter((e) => e.type === 'place').length;
      const up = w.decoys.filter((d) => d.popped < 0);
      for (const d of up) {
        if (!start.has(d.slot)) start.set(d.slot, [d.x, d.y]);
        const [x0, y0] = start.get(d.slot)!;
        walked = Math.max(walked, Math.abs(d.x - x0) + Math.abs(d.y - y0));
      }
      if (up.length === 2) apart = Math.max(apart, Math.abs(up[0].x - up[1].x) + Math.abs(up[0].y - up[1].y));
    }
    assert.equal(w.bombs.length, 0, 'no real bombs from them');
    return { hash: worldHash(w), fakes, apart, walked };
  };
  const one = play(11);
  assert.ok(one.walked >= 3, `they roam (${one.walked} tiles from where they appeared)`);
  assert.ok(one.apart >= 3, `each its own way (${one.apart} tiles apart at most)`);
  assert.ok(one.fakes >= 1, `and drop fake bombs (${one.fakes})`);
  assert.equal(play(11).hash, one.hash, 'the same every time');
}
{
  // a falling block still pops a decoy, and crushes a fake bomb under it
  const w = arena();
  w.items.push({ cx: 2, cy: 1, kind: 'decoy', age: 0 });
  walkTo(w, 2, 1);
  const d = w.decoys[0];
  const [dx, dy] = [Math.round(d.x), Math.round(d.y)];
  w.fakeBombs.push(fakeLike(w, dx, dy));
  w.shrinkOrder = [dy * w.w + dx];
  w.shrinkNext = 0;
  w.roundTicks = w.tick + 1;
  for (let i = 0; i < 200 && w.tiles[dy * w.w + dx] !== HARD; i++) run(w, none);
  run(w, none);
  assert.ok(d.popped >= 0, 'a falling block pops it');
  assert.equal(w.fakeBombs.length, 0, 'and crushes the fake bomb');
}

// ---------------------------------------------------------------- trip wires

{
  const w = arena();
  assert.equal(wireSpot(w, 1, 2), 'h', 'between the wall and a pillar, left and right');
  assert.equal(wireSpot(w, 2, 1), 'v', 'between the wall and a pillar, above and below');
  assert.equal(wireSpot(w, 3, 2), 'h', 'between two pillars');
  assert.equal(wireSpot(w, 1, 1), null, 'not at a crossing');
  assert.equal(wireSpot(w, 3, 3), null);
  assert.equal(wireSpot(w, 2, 2), null, 'not on a block');
}
{
  // holding one, B between two blocks strings it; anywhere else B does what it always does
  const w = arena();
  const p = w.players[0];
  w.items.push({ cx: 1, cy: 1, kind: 'wire', age: 0 });
  run(w, none);
  assert.equal(p.wires, 1);
  run(w, go(0, true));
  run(w, none);
  assert.equal(w.wires.length, 0, 'not at a crossing');
  assert.equal(p.wires, 1);
  walkTo(w, 1, 2);
  run(w, go(0, true));
  assert.deepEqual(w.wires.map((o) => [o.cx, o.cy, o.dir, o.owner, o.armed]), [[1, 2, 'h', 0, false]], 'strung, not yet armed');
  assert.ok(w.events.some((e) => e.type === 'wire' && e.player === 0));
  assert.equal(p.wires, 0);
  // armed once it has walked off; walking back into it sets it off, and catches it
  walkTo(w, 1, 1);
  assert.equal(w.wires[0].armed, true, 'armed once its tile is clear');
  let tripped = false;
  for (let i = 0; i < 30 && !tripped; i++) {
    run(w, go(2));
    tripped = w.events.some((e) => e.type === 'trip');
  }
  assert.ok(tripped, 'it walked into it');
  assert.equal(w.wires.length, 0, 'the wire is gone');
  assert.ok(!p.alive, 'the one who strung it is caught too');
  const death = w.events.find((e) => e.type === 'death');
  assert.ok(death && death.type === 'death' && death.cause === 'wire' && death.by === 0);
  // the blast: the whole column, wall to wall, and nothing beside it
  for (let y = 1; y <= w.h - 2; y++) assert.ok(flameOn(w, 1, y), `column 1, row ${y}`);
  assert.ok(!flameOn(w, 2, 1) && !flameOn(w, 3, 3), 'only its lane');
}
{
  // anyone trips it, and the blast is its owner's: it runs through bricks (burning them), sets off bombs and
  // barrels, and stops only at a solid block
  const w = arena(2);
  const p = w.players[0];
  const q = w.players[1];
  p.x = 1;
  p.y = 2;
  p.wires = 1;
  run(w, go(0, true));
  walkTo(w, 1, 1);
  walkTo(w, 3, 1);
  // bricks and a bomb further down the lane, a robot beyond them
  for (const y of [4, 6]) w.tiles[y * w.w + 1] = SOFT;
  w.bombs.push({ id: 50, owner: 0, x: 1, y: 8, cx: 1, cy: 8, fuse: FUSE_TICKS, range: 1, age: 0, state: 'ground', slide: 0, speed: 0, heldBy: -1, lifted: false, fromX: 0, fromY: 0, flyDir: 0, flyDist: 0, flyT: 0 });
  q.x = 1;
  q.y = 3;
  // q walks up into it
  let tripped = false;
  for (let i = 0; i < 40 && !tripped; i++) {
    step(w, [none, go(1)]);
    tripped = w.events.some((e) => e.type === 'trip');
  }
  assert.ok(tripped);
  const trip = w.events.find((e) => e.type === 'trip');
  assert.ok(trip && trip.type === 'trip' && trip.player === 1 && trip.owner === 0, 'tripped by one, owned by the other');
  const death = w.events.find((e) => e.type === 'death' && e.player === 1);
  assert.ok(death && death.type === 'death' && death.by === 0 && death.cause === 'wire', 'knocked out by the one who strung it');
  assert.ok(p.alive, 'off the lane, it is safe');
  assert.ok(w.burning.some((b) => b.cx === 1 && b.cy === 4) && w.burning.some((b) => b.cx === 1 && b.cy === 6), 'both bricks burn');
  assert.ok(flameOn(w, 1, 9), 'and on past them, to the wall');
  run(w, none, 6);
  assert.ok(!w.bombs.length, 'the bomb in the lane went off');
  assert.deepEqual(wireLane(w, { cx: 1, cy: 2, dir: 'h', owner: 0, armed: true, at: 0 }).length, w.h - 2, 'its lane: every tile of the column');
}
{
  // a bomb's blast does not set it off, a decoy does not trip it, and a falling block crushes it
  const w = createWorld({ seed: 5, players: [{ colorId: 'gold' }], softDensity: 0, roundTicks: 6000 });
  const p = w.players[0];
  p.x = 3;
  p.y = 2;
  p.wires = 1;
  run(w, go(0, true));
  walkTo(w, 3, 1);
  walkTo(w, 5, 1);
  w.flames.push({ cx: 3, cy: 2, ttl: FLAME_TICKS, owner: 0, kind: 'c', tip: 0 });
  run(w, none, FLAME_TICKS + 2);
  assert.equal(w.wires.length, 1, 'a blast leaves it be');
  w.decoys.push({ ...p, x: 3, y: 3, slot: 0, born: w.tick, until: w.tick + DECOY_TICKS, popped: -1, askDir: 0, askTicks: 0 });
  w.decoys[0].x = 3;
  w.decoys[0].y = 2.2;
  run(w, none, 2);
  assert.equal(w.wires.length, 1, 'nor does a decoy');
  w.decoys.length = 0;
  w.shrinkOrder = [2 * w.w + 3];
  w.shrinkNext = 0;
  w.roundTicks = w.tick + 1;
  for (let i = 0; i < 200 && w.tiles[2 * w.w + 3] !== HARD; i++) run(w, none);
  assert.equal(w.wires.length, 0, 'a block landing on it crushes it, and it does not go off');
}
{
  // with a laptop as well: between two blocks B strings the wire, anywhere else it flies the plane
  const w = arena();
  const p = w.players[0];
  p.laptop = true;
  p.wires = 1;
  p.x = 1;
  p.y = 2;
  run(w, go(0, true));
  assert.equal(w.wires.length, 1);
  assert.equal(p.flying, 0, 'the wire first');
  run(w, none);
  walkTo(w, 1, 1);
  run(w, go(0, true));
  assert.ok(p.flying > 0, 'then the plane');
}
{
  // Item Drop: trip wires not strung go down with the rest of the kit; coming back after a lost life, none
  const w = createWorld({ seed: 5, players: [{ colorId: 'gold' }, { colorId: 'blue' }], softDensity: 0, roundTicks: 0, itemDrop: true, lives: 2 });
  const p = w.players[0];
  p.wires = 2;
  w.flames.push({ cx: 1, cy: 1, ttl: FLAME_TICKS, owner: 1, kind: 'c', tip: 0 });
  run(w, none);
  assert.equal(w.items.filter((it) => it.kind === 'wire').length, 2, 'both dropped');
  assert.equal(p.wires, 0);
  w.items.length = 0;
  for (let i = 0; i < 3 * TICK_HZ && !p.alive; i++) run(w, none);
  assert.ok(p.alive && p.wires === 0, 'back with none');
}

// ---------------------------------------------------------------- CPU players

for (const level of BOT_LEVELS) {
  // a CPU player holding trip wires strings them now and then, and never walks into one, its own included
  // (Beginner strings at only 5% of gaps, so one arena of three can go without by luck: it is counted over the
  // three; 27 November 2026, the 2.58 s fuse left arena 3 at 0, arenas 1 to 12 at 13 against 15 before)
  let all = 0;
  for (let seed = 1; seed <= 3; seed++) {
    const w = createWorld({ roundTicks: 0, seed, players: [{ colorId: 'gold' }, { colorId: 'blue' }] });
    const bot = createBot(0, level, seed * 17 + 3);
    let strung = 0;
    for (let t = 0; t < 90 * TICK_HZ && !w.over; t++) {
      if (t % (20 * TICK_HZ) === 0) w.players[0].wires = MAX_WIRES;
      w.players[1].shieldTicks = SHIELD_TICKS; // (the other player cannot be knocked out: the round goes on)
      step(w, [botInput(w, bot)]);
      strung += w.events.filter((e) => e.type === 'wire').length;
    }
    assert.ok(w.players[0].alive, `${level}, arena ${seed}: still in`);
    all += strung;
    if (level !== 'beginner') assert.ok(strung > 0, `${level}, arena ${seed}: strung some (${strung})`);
  }
  assert.ok(all > 0, `${level}: strung some over three arenas (${all})`);
}

// ---------------------------------------------------------------- online

{
  const w = arena(2);
  const before = worldHash(w);
  const a = cloneWorld(w);
  a.players[0].x = 1;
  a.players[0].y = 2;
  a.players[0].wires = 1;
  step(a, [go(0, true)]);
  const b = cloneWorld(w);
  b.players[0].x = 1;
  b.players[0].y = 2;
  b.players[0].wires = 1;
  step(b, [none]);
  assert.notEqual(worldHash(a), worldHash(b), 'a wire is part of the checksum');
  const c = cloneWorld(w);
  c.items.push({ cx: 1, cy: 1, kind: 'decoy', age: 0 });
  step(c, [none]);
  assert.equal(c.decoys.length, 2);
  const back = decodeWorld(JSON.parse(JSON.stringify(encodeWorld(c))));
  assert.equal(worldHash(back), worldHash(c), 'decoys go whole over the wire');
  assert.notEqual(worldHash(c), before);
}

console.log('decoy and trip wire checks passed');
