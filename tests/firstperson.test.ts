/** The camera is a client of the game. No DOM, GL or clocks needed for these checks. */
import assert from 'node:assert/strict';
import { fallHeight, Follow, ink, opening, seesHead, Steering } from '../src/firstperson';
import { defaultPad } from '../src/bindings';
import { PadReader } from '../src/input';
import { BACK, createWorld, DX, DY, FALL_TICKS, HARD, SOFT, step, type Dir, type PlayerInput } from '../src/sim';
import { packInput, unpackInput, worldHash } from '../src/net';
import { defaultPrefs, readPrefs } from '../src/setup';

const arena = () => createWorld({ seed: 3, players: [{ colorId: 'gold' }, { colorId: 'blue' }], softDensity: 0, roundTicks: 0 });
const press = (dir: Dir, a = false, b = false): PlayerInput => ({ dir, a, b });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} differs from ${b}`);

{
  const d = defaultPrefs();
  assert.deepEqual(readPrefs({}), d);
  assert.deepEqual([d.firstPerson, d.eyeHeight, d.fov, d.turnSpeed, d.miniMap, d.rivalArrows], [false, 104, 75, 100, false, true]);
  const saved = { ...d, firstPerson: true, miniMap: true, rivalArrows: false, turnSpeed: 150, fov: 88, eyeHeight: 95 };
  assert.deepEqual(readPrefs(JSON.parse(JSON.stringify(saved))), saved);
  const bad = readPrefs({ firstPerson: 'true', eyeHeight: -10, fov: 120, turnSpeed: 0 });
  assert.deepEqual([bad.firstPerson, bad.eyeHeight, bad.fov, bad.turnSpeed], [false, 85, 100, 50]);
}

assert.equal(ink('#ffcc42'), 0xffcc42);
assert.equal(ink('rgb(210,41,31)'), 0xd2291f);

// Use a real controller reader with a made-up left stick, D-pad and action buttons.
{
  const pad = new PadReader(0);
  const s = new Steering(), p = arena().players[0];
  s.reset(1);
  const input = (x: number, y: number, button = -1) => {
    const buttons = Array.from({ length: 16 }, (_, i) => ({ pressed: i === button, value: +(i === button) }));
    pad.read({ axes: [x, y], buttons } as unknown as Gamepad, defaultPad());
    return s.read(pad.state(), p, 1, 100);
  };
  assert.deepEqual(input(0.9, 0), press(0));
  assert.equal(s.facing, 4);
  assert.deepEqual(input(0, -1, 0), press(4, true));
  assert.deepEqual(input(0, 0, 14), press(0));
  assert.equal(s.facing, 1);
  assert.deepEqual(input(0, 0, 1), press(0, false, true));
}

for (const start of [1, 4, 2, 3] as Dir[]) {
  const w = arena(), p = w.players[0], before = worldHash(w);
  const s = new Steering();
  s.reset(start);
  const read = (dir: Dir, t = 0) => s.read(press(dir), p, t, 100);
  assert.equal(read(1).dir, start);
  const a = s.angle(0);
  assert.deepEqual(read(4), press(0));
  near(s.angle(0), a);
  near(s.angle(0.075), a + Math.PI / 4);
  for (let i = 0; i < 50; i++) assert.equal(read(4, i / 60).dir, 0); // no spin on a held stick
  near(s.angle(1), a + Math.PI / 2);
  assert.equal(DX[s.facing] + DY[start], 0);
  assert.equal(DY[s.facing], DX[start]);
  assert.equal(read(1, 1).dir, s.facing);
  assert.equal(read(3, 1).dir, 0);
  assert.equal(s.facing, start);
  assert.equal(read(2, 2).dir, 0);
  assert.equal(read(1, 2.2).dir, BACK[start]);
  assert.equal(worldHash(w), before);
}

{
  const w = arena(), p = w.players[0], s = new Steering();
  s.reset(1);
  s.read(press(3), p, 0, 200);
  near(s.angle(0.075), -Math.PI / 2);
  s.read(press(4), p, 0.075, 50);
  near(s.angle(0.225), -Math.PI / 4);
  const half = s.angle(0.225);
  s.read(press(2), p, 0.225, 100);
  near(s.angle(0.225), half); // a second turn starts from where the eye is now
  near(s.angle(0.375), Math.PI);
  p.flying = 1;
  const aim = { ...press(3, true), aim: 16 };
  assert.deepEqual(s.read(aim, p, 1, 100), aim);
  p.flying = 0;
  p.alive = false;
  assert.deepEqual(s.read(press(4, true), p, 2, 100), press(4, true));
}

// A fresh B after a stationary turn must throw along the camera's lane, with ordinary network inputs.
for (const flipped of [true, false]) {
  const w = arena(), p = w.players[0], s = new Steering();
  p.canGrab = true;
  p.scrambleTicks = flipped ? 60 : 0;
  s.reset(2);
  const play = (raw: PlayerInput) => {
    const input = s.read(raw, p, w.tick / 60, 100);
    step(w, [unpackInput(packInput(input))]);
  };
  play(press(0, true));
  play(press(0, false, true));
  assert.ok(p.carrying);
  play(press(flipped ? 4 : 3));
  assert.equal(s.facing, 4);
  assert.equal(p.x, 1);
  assert.equal(p.y, 1);
  play(press(0, false, true));
  assert.equal(w.bombs[0].flyDir, 4);
  const x = p.x;
  play(press(0, false, true));
  assert.equal(p.x, x);
  play(press(1));
  assert.equal(Math.sign(p.x - x), flipped ? -1 : 1);
}

{
  const w = arena();
  for (const p of w.players) {
    const d = opening(w, p);
    assert.equal(w.tiles[(p.y + DY[d]) * w.w + p.x + DX[d]], 0);
  }
  for (const tile of [SOFT, HARD]) {
    w.tiles[w.w + 2] = tile;
    assert.equal(opening(w, w.players[0]), 2);
    assert.ok(seesHead(w, 1, 1, 1.04, 3, 1, 1.16));
    assert.ok(!seesHead(w, 1, 1, 0.85, 3, 1, 1.16));
    assert.ok(!seesHead(w, 3, 1, 0.85, 1, 1, 1.16));
  }
  assert.ok(!seesHead(w, 1, 1, 1.04, 1, 1, 1.16));
  const rival = w.players[1];
  Object.assign(rival, { x: 2, y: 1 });
  assert.ok(!seesHead(w, 1, 1, 1.04, 4, 1, 1.16));
  rival.y = 3;
  assert.ok(seesHead(w, 1, 1, 1.04, 4, 1, 1.16));
  assert.equal(fallHeight(0), 0);
  assert.ok(fallHeight(FALL_TICKS) > fallHeight(FALL_TICKS / 2));
  w.falling.push({ cx: 2, cy: 1, landAt: w.tick + 3 });
  assert.ok(!seesHead(w, 1, 1, 1.04, 3, 1, 1.16));
  const eye = new Follow();
  eye.track(0, 0, 1, 1, 1.04);
  eye.track(0, 0.01, 1.1, 1, 3.7);
  assert.ok(eye.x > 1 && eye.x < 1.1 && eye.z > 1.04 && eye.z < 3.7);
  eye.track(0, 0.02, 8, 1, 1.04);
  assert.equal(eye.x, 8);
  eye.track(1, 0.03, 8.5, 1, 1.04);
  assert.equal(eye.x, 8.5);
}
console.log('first person checks passed');
