/** Astra move 1 uses the actual movement rules and the same input packets as online play. */
import assert from 'node:assert/strict';
import { AstraThumb } from '../src/astra';
import { Steering } from '../src/firstperson';
import { packInput, unpackInput, worldHash } from '../src/net';
import { defaultPrefs, FP_STYLE_IDS, FP_STYLE_NAMES, readPrefs } from '../src/setup';
import { BASE_SPEED, createWorld, DX, DY, FLOOR, HARD, MAX_SPEED_ITEMS, step, TICK_HZ, type Dir } from '../src/sim';

assert.equal(defaultPrefs().fpStyle, 'follow');
assert.equal(readPrefs({ fpStyle: 'astra' }).fpStyle, 'astra');
assert.equal(FP_STYLE_NAMES[FP_STYLE_IDS.indexOf('astra')], 'Astra move 1');

const up: [number, number] = [0, -1];
const right: [number, number] = [1, 0];
const left: [number, number] = [-1, 0];
const down: [number, number] = [0, 1];

for (const tilt of [-11.25, -4.95, 0, 4.95, 11.25]) for (const sign of [-1, 1]) {
  const t = new AstraThumb();
  t.press(100, 200);
  t.move(105, 195, tilt);
  assert.deepEqual(t.take(), [0, 0]);
  t.move(100, 135, tilt);
  assert.deepEqual(t.take(), up);
  for (const dx of [40, 55, 78]) {
    // A whole lean can fit between ticks. The trip back to centre is never an opposite lean.
    t.move(100 + dx * sign, 135, tilt);
    t.move(100, 135, tilt);
    assert.deepEqual(t.take(), [sign, 0]);
    assert.deepEqual(t.take(), up);
  }
  t.move(100 + sign * 60, 200, tilt);
  assert.deepEqual(t.take(), [sign, 0], 'a wide sideways return must not reverse');
  t.press(100, 200);
  t.move(100, 135, tilt);
  t.move(100, 189, tilt);
  assert.deepEqual(t.take(), down);
}

// A corridor ending at (5,5), approached from the south. Add the required branches per test.
function course() {
  const w = createWorld({ seed: 3, players: [{ colorId: 'gold' }, { colorId: 'blue' }], softDensity: 0, roundTicks: 0 });
  w.tiles.fill(HARD);
  const open = (x: number, y: number) => { w.tiles[y * w.w + x] = FLOOR; };
  for (let y = 5; y <= 10; y++) open(5, y);
  const p = w.players[0];
  Object.assign(p, { x: 5, y: 7 });
  open(w.players[1].x, w.players[1].y);
  const s = new Steering();
  s.setStyle('astra');
  s.reset(1);
  const go = (stick: [number, number] | null, n = 1, a = false, b = false) => {
    for (let i = 0; i < n; i++) {
      s.joy = stick;
      const move = s.read({ dir: 0, a, b }, p, w.tick / TICK_HZ, w);
      step(w, [unpackInput(packInput(move))]);
    }
  };
  return { w, p, s, open, go };
}

// Open sides move immediately in all orientations. The view glides without delaying movement.
for (const d of [1, 2, 3, 4] as Dir[]) for (const way of [left, right]) {
  const { w, p, s, open, go } = course();
  for (let y = 2; y < 10; y++) for (let x = 1; x <= 10; x++) open(x, y);
  s.reset(d);
  const angle = s.angle(0);
  const before = worldHash(w);
  s.joy = way;
  const m = s.read({ dir: 0, a: false, b: false }, p, 0, w);
  assert.equal(worldHash(w), before);
  assert.deepEqual([DX[m.dir], DY[m.dir]], [-DY[d] * way[0] || 0, DX[d] * way[0] || 0]);
  assert.equal(m.dir, s.facing);
  step(w, [m]);
  assert.ok(p.moving);
  const swing = (t: number) => (s.angle(t) - angle) * way[0];
  assert.ok(swing(1 / 60) > 0 && swing(2 / 60) < Math.PI / 2);
  assert.ok(swing(0.12) > 0.9);
  go(way, 30);
  assert.equal(s.facing, m.dir, 'holding the side through more openings only turns once');
  go(null);
  assert.ok(!p.moving);
}

// A single forward push can snake through bends at different speeds without a hitch.
for (const speed of [0, MAX_SPEED_ITEMS]) {
  const { p, s, go, open } = course();
  p.speed = speed;
  open(6, 5); open(7, 5); open(7, 4); open(7, 3);
  for (let i = 0; i < 140 && p.y >= 4.5; i++) {
    go(up);
    assert.equal(p.moving, true, 'no idle tick at a bend');
  }
  assert.equal(p.x, 7);
  assert.ok(p.y < 4.5);
  assert.equal(s.facing, 1);
  go(up, 80);
  assert.equal(p.y, 3, 'no unrequested U-turn at a dead end');
  assert.equal(s.facing, 1);
  go(down);
  assert.ok(p.y > 3);
  assert.equal(s.facing, 2);
  go(down, 10);
  assert.equal(s.facing, 2);
}
{
  const { p, go, s, open } = course();
  open(4, 5); open(6, 5);
  go(up, 66);
  assert.ok(!p.moving && p.y === 5 && s.facing === 1, 'wait at a T');
  go(left);
  assert.equal(p.x, 5 - BASE_SPEED);
}
for (const order of ['straight', 'early', 'change', 'cancel', 'late']) {
  const { p, go, s, open } = course();
  for (let x = 1; x <= 10; x++) open(x, 5);
  for (let y = 1; y <= 4; y++) open(5, y);
  go(up, 9);
  if (order === 'late') go(up, 46);
  if (order !== 'straight') go([0.77, -0.8]);
  if (order === 'change') go(left);
  if (order === 'cancel') go(null);
  if (order === 'early') assert.equal(s.astra.pending, 1);
  go(up, 74);
  assert.equal(s.astra.pending, 0);
  if (order === 'straight' || order === 'cancel') assert.ok(p.x === 5 && p.y < 5, order);
  else assert.ok(p.y === 5 && (order === 'change' ? p.x < 5 : p.x > 5), order);
}
{
  const { p, go, s, open } = course();
  go(up, 4); go(right); go(up, 4);
  assert.equal(s.astra.pending, 1);
  s.turn(-1, 0.2);
  assert.equal(s.astra.pending, 0);
  s.reset(1);
  go(right);
  s.setStyle('follow'); s.setStyle('astra');
  assert.equal(s.astra.pending, 0);
  open(6, 5); open(5, 4);
  go(up, 47);
  assert.ok(p.y < 5 && p.x === 5);
}
{
  // The thumb can start leaning a fraction before a tile boundary. Once in
  // range the queued request must survive the last fraction of alignment.
  const { p, go, s, open } = course();
  p.y = 7.002;
  open(6, 5); open(7, 5); open(5, 4);
  go(right, 35);
  go(up, 18);
  assert.ok(p.x > 5 && p.y === 5 && s.facing === 4, 'do not drop a turn while centring');
}
{
  const { p, go, s, open } = course();
  open(6, 3); open(5, 4); open(5, 3); open(5, 2);
  go(up, 4); go(right); go(up, 60);
  assert.equal(s.astra.pending, 0, 'an early tap expires after two tiles');
  go(up, 38);
  assert.ok(p.y < 3 && p.x === 5);
}
{
  const { w, p, go, s, open } = course();
  go(up, 4);
  go(up, 1, true);
  assert.equal(w.bombs.length, 1);
  go(down, 33);
  assert.ok(p.y > 7.5 && s.facing === 2);
  open(6, 8);
  go(null); go(down, 40);
  assert.ok(p.y === 8 && p.x === 5, 'a bomb is not an automatic bend');
  p.canKick = true;
  go(up, 2);
  assert.ok(w.bombs[0].slide === 1, 'a deliberate kick still works');
}
for (const flipped of [true, false]) {
  const { w, p, go, s, open } = course();
  open(6, 7); open(7, 7);
  p.scrambleTicks = flipped ? 60 : 0;
  p.canGrab = true;
  go(null, 1, true);
  go(null, 1, false, true);
  assert.ok(p.carrying);
  go(flipped ? left : right);
  assert.ok(p.x > 5);
  assert.equal(s.facing, 4);
  go(null, 1, false, true);
  assert.equal(w.bombs[0].flyDir, 4);
}
{
  const { w, p, s, go } = course();
  go(up, 3); go(right);
  const raw = { dir: 4 as Dir, aim: 12, a: true, b: false };
  p.flying = 80;
  assert.deepEqual(s.read(raw, p, 0, w), raw);
  assert.equal(s.astra.pending, 0);
  p.flying = 0; p.alive = false;
  assert.deepEqual(s.read(raw, p, 0, w), raw);
}
console.log('Astra move 1 touch paths, turns, camera, reversals and actions passed');
