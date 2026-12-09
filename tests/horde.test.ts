/**
 * Checks of the Zombies mode (src/sim.ts, `horde` in the round's config): at 0:00 no blocks fall; gates break
 * open in the outer wall and a slow horde of zombies comes in through them after the robots. A blast kills a
 * zombie of the horde. A zombie's touch turns a robot into a zombie that only bites, and turns others in turn.
 * Nobody wins while the zombie countdown runs; after it, sudden death: the last one standing wins.
 * Run with: npm test
 */
import assert from 'node:assert';
import {
  createWorld,
  step,
  cloneWorld,
  World,
  PlayerInput,
  FLOOR,
  SOFT,
  HARD,
  FLAME_TICKS,
  TICK_HZ,
  HORDE_SPEED,
  TURN_TICKS,
  SPLAT_TICKS,
  tileAt,
  type Walker,
} from '../src/sim';
import { createBot, botInput } from '../src/bot';
import { worldHash } from '../src/net';
import { classicRules, defaultRules, defaultSetup, modeOf, readSetup, summary, worldConfig, zombieRules } from '../src/setup';

const press: PlayerInput = { dir: 0, a: true, b: false };
const run = (w: World, n: number, inputs: (PlayerInput | undefined)[] = []): void => {
  for (let i = 0; i < n; i++) step(w, inputs);
};
const ZERO = 60; // the round timer reaches 0:00 a second in

/** An open arena (no bricks), the timer at 0:00 after a second, the horde's countdown `count` ticks. */
function zombies(count = 30 * TICK_HZ, n = 2, cols?: number): World {
  return createWorld({ seed: 11, softDensity: 0, roundTicks: ZERO, shrinkTicks: count, horde: true, cols, players: Array.from({ length: n }, (_, i) => ({ colorId: `c${i}` })) });
}
/** A zombie of the horde standing on (x, y). */
function walker(w: World, x: number, y: number): Walker {
  const z: Walker = { id: w.nextWalker++, x, y, tx: x, ty: y, facing: 2, walk: 0, moving: false, born: w.tick, dead: -1 };
  w.horde.push(z);
  return z;
}
function blast(w: World, x: number, y: number, by = 0): void {
  w.flames.push({ cx: x, cy: y, ttl: FLAME_TICKS, owner: by, kind: 'c', tip: 0 });
}

{
  // off unless asked for, and never without a round timer
  const plain = createWorld({ seed: 1, players: [{ colorId: 'a' }, { colorId: 'b' }], roundTicks: ZERO });
  assert.ok(!plain.hordeOn && !plain.gates.length && plain.shrinkOrder.length > 0, 'no horde: the blocks fall as ever');
  const timeless = createWorld({ seed: 1, players: [{ colorId: 'a' }, { colorId: 'b' }], roundTicks: 0, horde: true });
  assert.ok(!timeless.hordeOn && !timeless.gates.length, 'no timer: no horde');
}

{
  // the gates: on the outer wall, clear of its corners, each opening onto the floor inside; four on a small
  // arena, six on a big one; the first two at 0:00, facing each other
  for (const cols of [11, 13, 17]) {
    const w = zombies(30 * TICK_HZ, 2, cols);
    assert.ok(w.hordeOn && !w.shrinkOrder.length, 'Zombies: no blocks to fall');
    assert.strictEqual(w.gates.length, w.w >= 17 ? 6 : 4, `gates on ${w.w} by ${w.h}`);
    const seen = new Set<string>();
    for (const g of w.gates) {
      const onWall = g.cx === 0 || g.cy === 0 || g.cx === w.w - 1 || g.cy === w.h - 1;
      assert.ok(onWall, 'on the outer wall');
      assert.ok((g.cx >= 2 && g.cx <= w.w - 3) || (g.cy >= 2 && g.cy <= w.h - 3), 'clear of the corners');
      assert.strictEqual(tileAt(w, g.cx, g.cy), HARD, 'the wall itself stays solid (nobody walks out)');
      assert.strictEqual(tileAt(w, g.inX, g.inY), FLOOR, 'it opens onto the floor');
      seen.add(`${g.cx},${g.cy}`);
    }
    assert.strictEqual(seen.size, w.gates.length, 'all in different places');
    assert.ok(w.gates[0].openAt === ZERO && w.gates[1].openAt === ZERO, 'two open at 0:00');
    assert.ok(w.gates[0].dir + w.gates[1].dir === 3 || w.gates[0].dir + w.gates[1].dir === 7, 'facing each other');
    for (let k = 2; k < w.gates.length; k++) assert.ok(w.gates[k].openAt > w.gates[k - 1].openAt, 'the rest one after another');
  }
}

{
  // at 0:00 the first gates break open (a brick behind one crumbles), the horde comes in and walks
  const w = zombies();
  const g = w.gates[0];
  w.tiles[g.inY * w.w + g.inX] = SOFT;
  run(w, ZERO - 1);
  assert.ok(!w.horde.length && !w.events.some((e) => e.type === 'breach'), 'nothing before 0:00');
  run(w, 1);
  assert.strictEqual(w.events.filter((e) => e.type === 'breach').length, 2, 'two gates break open at 0:00');
  assert.ok(w.burning.some((b) => b.cx === g.inX && b.cy === g.inY), 'the brick behind one crumbles');
  assert.strictEqual(w.horde.length, 1, 'a zombie comes in at the other (the first waits for the brick)');
  run(w, FLAME_TICKS + 1);
  assert.strictEqual(w.horde.length, 2, 'then at the first, once the brick is gone');
  assert.ok(!w.falling.length, 'no block falls');
  const z = w.horde[0];
  const x0 = z.x;
  const y0 = z.y;
  run(w, 30);
  const moved = Math.abs(z.x - x0) + Math.abs(z.y - y0);
  assert.ok(moved > 0 && moved <= 30 * HORDE_SPEED + 1e-9, 'it walks in, slowly');
  assert.ok(w.horde.every((h) => tileAt(w, h.tx, h.ty) === FLOOR), 'only ever onto open floor');
}

{
  // the horde walks after the robots and its touch turns one: it gets up a zombie with no bombs
  const w = zombies(60 * TICK_HZ);
  Object.assign(w.players[1], { x: 9, y: 9 }); // (in the middle, so the two are not reached at the same moment)
  run(w, ZERO);
  let bitten = -1;
  for (let i = 0; i < 40 * TICK_HZ && bitten < 0; i++) {
    step(w, []);
    const e = w.events.find((ev) => ev.type === 'death');
    if (e && e.type === 'death') {
      assert.strictEqual(e.cause, 'bite', 'turned by a bite');
      assert.ok(e.out, 'out of the round');
      bitten = e.player;
    }
  }
  assert.ok(bitten >= 0, 'the horde reaches a robot standing still');
  const p = w.players[bitten];
  assert.ok(p.zombie && p.infected && !p.alive, 'turned');
  w.horde.length = 0; // (so the other is not turned too, which would end the round)
  w.gates.forEach((g) => (g.nextAt = 1e9));
  run(w, TURN_TICKS);
  assert.ok(p.alive && p.zombie && p.bombsMax === 0, 'on its feet a second later, a zombie with no bombs');
  const inputs: PlayerInput[] = [];
  inputs[bitten] = press;
  run(w, 2, inputs);
  assert.ok(!w.bombs.some((b) => b.owner === bitten), 'A drops nothing');
}

{
  // lives do not help against a bite
  const w = createWorld({ seed: 11, softDensity: 0, roundTicks: ZERO, horde: true, lives: 3, players: [{ colorId: 'a' }, { colorId: 'b' }] });
  run(w, ZERO + 1);
  const p = w.players[0];
  walker(w, p.x, p.y);
  run(w, 1);
  assert.ok(!p.alive && p.zombie && p.lives === 0, 'bitten with lives left: turned all the same');
}

{
  // a blast kills a zombie of the horde; it is gone half a second later
  const w = zombies();
  run(w, ZERO + 1);
  w.horde.length = 0;
  const z = walker(w, 7, 5);
  blast(w, 7, 5);
  run(w, 1);
  assert.ok(z.dead >= 0 && w.events.some((e) => e.type === 'splat'), 'blasted');
  run(w, SPLAT_TICKS);
  assert.ok(!w.horde.includes(z), 'and gone');
}

{
  // a robot turned bites others in turn; a zombie of the Post-Mortem rule (with bombs) does not
  const w = zombies(30 * TICK_HZ, 3);
  run(w, ZERO + 1);
  w.horde.length = 0;
  w.gates.forEach((g) => (g.nextAt = 1e9));
  const [a, b, c] = w.players;
  Object.assign(b, { zombie: true, infected: true, x: a.x + 0.3, y: a.y });
  run(w, 1);
  const e = w.events.find((ev) => ev.type === 'death');
  assert.ok(!a.alive && a.zombie && e && e.type === 'death' && e.cause === 'bite' && e.by === b.id, 'a turned robot turns another');
  Object.assign(b, { infected: false }); // (a zombie of the Post-Mortem rule)
  b.x = c.x + 0.2;
  b.y = c.y;
  run(w, 1);
  assert.ok(c.alive, 'a Post-Mortem zombie does not bite');
}

{
  // before 0:00 the last one standing wins as ever
  const w = createWorld({ seed: 11, softDensity: 0, roundTicks: 600, horde: true, players: [{ colorId: 'a' }, { colorId: 'b' }] });
  run(w, 5);
  blast(w, Math.round(w.players[1].x), Math.round(w.players[1].y), 0);
  run(w, 60);
  assert.deepStrictEqual(w.over, { winner: 0 }, 'won before the horde comes');
}

{
  // once the horde is coming, the one left has to last until its countdown runs out
  const count = 2 * TICK_HZ;
  const w = zombies(count);
  run(w, ZERO + 5);
  w.horde.length = 0;
  w.gates.forEach((g) => (g.nextAt = 1e9)); // (no zombie gets to it in this check)
  blast(w, Math.round(w.players[1].x), Math.round(w.players[1].y), 0);
  run(w, w.hordeEnd - w.tick - 1);
  assert.strictEqual(w.over, null, 'not decided while the countdown runs');
  run(w, 60);
  assert.deepStrictEqual(w.over, { winner: 0 }, 'the last one standing wins once it is over');
}

{
  // sudden death: two still standing at the end of the countdown play on, the horde still coming; the last one
  // standing wins
  const w = zombies(2 * TICK_HZ);
  run(w, ZERO + 1);
  w.horde.length = 0;
  w.gates.forEach((g) => (g.nextAt = 1e9));
  run(w, w.hordeEnd - w.tick + 60);
  assert.strictEqual(w.over, null, 'two still standing: it goes on');
  w.gates.forEach((g) => (g.nextAt = w.tick + 1));
  run(w, 2);
  assert.ok(w.horde.length > 0, 'the horde still comes');
  w.horde.length = 0;
  w.gates.forEach((g) => (g.nextAt = 1e9));
  const p = w.players[1];
  walker(w, p.x, p.y);
  run(w, 60);
  assert.deepStrictEqual(w.over, { winner: 0 }, 'the first one out loses');
}

{
  // everyone turned: a draw
  const w = zombies();
  run(w, ZERO + 1);
  for (const p of w.players) walker(w, p.x, p.y);
  run(w, 60);
  assert.deepStrictEqual(w.over, { winner: -1 }, 'the horde got everyone: a draw');
}

{
  // the same round twice, and a copy stepped beside it, agree tick for tick (CPU players included)
  const play = (): number[] => {
    const w = createWorld({ seed: 4, roundTicks: 20 * TICK_HZ, shrinkTicks: 40 * TICK_HZ, horde: true, players: Array.from({ length: 4 }, (_, i) => ({ colorId: `c${i}` })) });
    const bots = w.players.map((p) => createBot(p.id, 'normal', 100 + p.id));
    const out: number[] = [];
    for (let t = 0; t < 70 * TICK_HZ && !w.over; t++) {
      step(w, bots.map((b) => botInput(w, b)));
      if (t % 30 === 0) {
        const copy = cloneWorld(w);
        step(copy, []);
        const again = cloneWorld(w);
        step(again, []);
        assert.strictEqual(worldHash(copy), worldHash(again), 'a copy steps as the world does');
        out.push(worldHash(w));
      }
    }
    return out;
  };
  assert.deepStrictEqual(play(), play(), 'the same seed and inputs give the same round');
}


{
  // the lobby: the Zombies mode is Classic with the horde; it goes to the round only with the timer on; Blackout's
  // Lights on takes the dark away (and its flashlights); both are kept when read back
  const me = 'gold';
  const base = defaultSetup(me);
  const z = zombieRules(base, me);
  assert.ok(z.horde && !base.horde, 'Zombies: the horde on');
  assert.strictEqual(modeOf(z, me), 'zombies', 'its bubble lit');
  assert.strictEqual(modeOf(classicRules(z, me), me), 'classic', 'Classic takes it off again');
  assert.ok(worldConfig(z, me, 1).horde, 'the round has the horde');
  assert.ok(!worldConfig({ ...z, timerOn: false }, me, 1).horde, 'no timer: no horde');
  assert.ok(!worldConfig(base, me, 1).horde, 'not in Classic');
  const dark = { ...base, map: 'blackout' as const };
  assert.ok(worldConfig(dark, me, 1).dark, 'Blackout is dark');
  const lit = { ...dark, lightsOn: true };
  const cfg = worldConfig(lit, me, 1);
  assert.ok(!cfg.dark && !cfg.torches, 'Lights on: never dark, no flashlights');
  const litWorld = createWorld(cfg);
  assert.ok(!litWorld.dark && ![...litWorld.hidden.values()].includes('torch'), 'and the round is lit, with no flashlights');
  assert.ok(defaultRules(lit, me).lightsOn, 'Reset leaves Lights on alone (it is part of the map)');
  const back = readSetup(JSON.parse(JSON.stringify({ ...z, map: 'blackout', lightsOn: true })), me, ['gold', 'black', 'pink', 'blue', 'red', 'orange', 'white', 'green', 'purple']);
  assert.ok(back.horde && back.lightsOn, 'both read back');
  assert.ok(summary(z).includes('Zombie horde'), 'the summary says so');
}
