/**
 * Lookout (lookout.ts; the owner's ask, 1 January 2027: a first-person control as easy as the top-down game), with the
 * real rules, the real swipe pad and made-up thumbs. No DOM and no clock: times are handed in.
 */
import assert from 'node:assert/strict';
import { cameraTilt, looksAndWalks, movesAsTopDown, Steering, swipesArena } from '../src/firstperson';
import { Input } from '../src/input';
import { bombAhead, cornerIn, pullUp, walledIn, type Pose } from '../src/lookout';
import { FP_STYLE_IDS, FP_STYLE_NAMES, defaultPrefs, readPrefs } from '../src/setup';
import { BACK, createWorld, DX, DY, FLOOR, SOFT, step, tileAt, type Dir, type World, type WorldConfig } from '../src/sim';

const DEG = 180 / Math.PI, QUARTER = Math.PI / 2, LANES: Dir[] = [1, 4, 2, 3];
const close = (a: number, b: number, by: number, why = ''): void => assert.ok(Math.abs(a - b) <= by, `${why} ${a} is not ${b}`);
/** pad directions */
const UP = 1, DOWN = 2, LEFT = 3, RIGHT = 4;

assert.equal(FP_STYLE_NAMES[FP_STYLE_IDS.indexOf('lookout')], 'Lookout');
assert.equal(readPrefs({ fpStyle: 'lookout' }).fpStyle, 'lookout', 'saved by its id');
assert.deepEqual(FP_STYLE_IDS.filter(swipesArena), ['look90', 'lookout'], 'the arena swipes as Drag to look (90° swipes)');
assert.ok(!looksAndWalks('lookout') && !movesAsTopDown('lookout'), 'a style of its own');
assert.equal(readPrefs({}).fpStyle, 'follow', 'Turn as you walk is still the one everyone starts with');
assert.equal(defaultPrefs().rearView, false, 'Rear view is off until it is switched on');
assert.equal(readPrefs({ rearView: true }).rearView, true);
assert.equal(readPrefs({ rearView: 'yes' }).rearView, false);

/** One robot in the real rules, steered in Lookout by pad directions given one after another. */
function rig(facing: Dir, x: number, y: number, cfg: Partial<WorldConfig> = {}) {
  const w = createWorld({ seed: 3, players: ['gold', 'blue', 'red', 'green'].map((colorId) => ({ colorId })), softDensity: 0, roundTicks: 0, ...cfg });
  const me = w.players[0], s = new Steering();
  Object.assign(me, { x, y });
  s.setStyle('lookout');
  s.reset(facing);
  s.back = 1.6; // (Behind)
  s.free = (cx, cy) => tileAt(w, cx, cy) === FLOOR && !w.bombs.some((b) => b.cx === cx && b.cy === cy);
  let t = 10, dir: Dir = 0, a = false, b = false, view = LANES.indexOf(facing) * 90, asked: Dir = 0;
  const r = {
    w, me, s,
    get t() { return t; },
    /** degrees clockwise from north, as drawn */
    get view() { return view; },
    get asked() { return asked; },
    wall: (...cells: [number, number][]): void => cells.forEach(([cx, cy]) => (w.tiles[cy * w.w + cx] = SOFT)),
    press(d: number): void {
      if (d) s.strokes++;
      dir = d as Dir;
      s.swipe = d ? { dir, far: 45, down: true } : null;
    },
    /** the same from a keyboard or a controller */
    key(d: number): void {
      dir = d as Dir;
      s.swipe = null;
    },
    bomb: (): void => void (a = true),
    throwIt: (): void => void (b = true),
    tick(secs = 1 / 60, each?: () => void): void {
      for (let i = 0; i < Math.round(secs * 60); i++) {
        t += 1 / 60;
        const out = s.read({ dir, a, b }, me, t, w);
        a = b = false;
        asked = out.dir;
        step(w, [out]);
        view = s.angle(t) * DEG;
        each?.();
      }
    },
    until(done: () => boolean, secs = 5): void {
      for (let i = 0; i < secs * 60 && !done(); i++) r.tick();
      assert.ok(done(), 'never got there');
    },
    /** a press held for a while, then let go */
    flick(d: number, secs = 0.12, gap = 0.08): void {
      r.press(d);
      r.tick(secs);
      r.press(0);
      r.tick(gap);
    },
  };
  return r;
}
const go = ['stands', 'north', 'south', 'west', 'east'];

// ---------------------------------------------------------------- where the rules take a corner

{
  // cornerIn against the rules themselves: 9,000 places in arenas with bricks, running any way, asking either side
  let dice = 5, checked = 0, none = 0;
  const roll = (n: number): number => (dice = (dice * 48271) % 2147483647) % n;
  for (let k = 0; k < 9000; k++) {
    const w = createWorld({ seed: 1 + roll(40), players: [{ colorId: 'gold' }, { colorId: 'blue' }], roundTicks: 0, softDensity: 0.35, itemChance: [] });
    const me = w.players[0], free = (x: number, y: number): boolean => tileAt(w, x, y) === FLOOR;
    const h = LANES[roll(4)], side = LANES[(LANES.indexOf(h) + 1 + 2 * roll(2)) % 4];
    const x = 1 + roll(w.w - 2), y = 1 + roll(w.h - 2), on = roll(20) / 20; // (anywhere from its tile to the next, the way it runs)
    if (!free(x, y) || !free(x + DX[h], y + DY[h])) continue;
    Object.assign(me, { x: x + DX[h] * on, y: y + DY[h] * on, heading: h, moving: true });
    const d = cornerIn(me, side, free), x0 = me.x, y0 = me.y;
    let gone = 0;
    for (let i = 0; i < 900 && me.heading !== side; i++) {
      step(w, [{ dir: side, a: false, b: false }]);
      if (me.heading !== side) gone = Math.abs(me.x - x0) + Math.abs(me.y - y0);
      if (!me.moving) break;
    }
    if (me.heading === side && me.moving) {
      close(gone, d, 0.1, `at ${x0},${y0} running ${go[h]} asking ${go[side]}:`);
      checked++;
    } else {
      assert.equal(d, Infinity, `at ${x0},${y0} running ${go[h]} asking ${go[side]}: there is no corner`);
      none++;
    }
  }
  assert.ok(checked > 1000 && none > 200, `${checked} corners, ${none} without`);
}

// ---------------------------------------------------------------- every swipe walks at once, from the picture

for (const facing of LANES) for (const pad of [UP, RIGHT, DOWN, LEFT]) {
  const r = rig(facing, 7, 5), way = LANES[(LANES.indexOf(facing) + [0, 0, 2, 3, 1][pad]) % 4];
  r.press(pad);
  r.tick(2 / 60);
  assert.ok(r.me.moving && r.me.heading === way, `looking ${go[facing]}, pad ${pad}: it ${go[r.me.moving ? r.me.heading : 0]}, not ${go[way]}`);
  r.tick(0.6);
  assert.equal(r.s.facing, pad === DOWN ? facing : way, pad === DOWN ? 'backing away, the view stays' : 'the view goes with it');
}

// ---------------------------------------------------------------- a corner

for (const pad of [LEFT, RIGHT]) for (const speed of [0, 3, 6]) {
  const s = pad === LEFT ? -1 : 1, r = rig(1, 7, 11);
  r.me.speed = speed;
  r.press(UP);
  r.until(() => r.me.y < 8.4);
  r.press(pad);
  if (!speed) {
    r.tick(0.2);
    assert.ok(s * r.view > 2 && s * r.view <= 10.5, `it leans that way at once (${r.view}°)`);
  }
  let before = 0;
  r.until(() => {
    if (r.me.heading === 1) before = r.view;
    return r.me.heading !== 1;
  });
  assert.ok(s * before > 33 && s * before < 75, `at the corner the view is about half way round already (${before.toFixed(0)}°, speed ${speed})`);
  r.tick(0.2);
  assert.ok(s * r.view > 75, `and 0.2 s on it looks down the new lane (${r.view.toFixed(0)}°)`);
  r.tick(0.5, () => assert.ok(s * r.view < 90.01, 'never past it'));
  close(r.view, s * 90, 1);
}
{
  // let go just before the corner: the robot stops, and the view goes back to the lane it is in
  const r = rig(1, 7, 9);
  r.press(UP);
  r.until(() => r.me.y < 7.6);
  r.press(LEFT);
  r.until(() => r.view < -12);
  assert.equal(r.me.heading, 1, 'still short of the corner');
  r.press(0);
  r.tick(0.8);
  close(r.view, 0, 1, 'back to the lane:');
  // no opening on that side, but the other way is open: as auto, the view turns to face it and nobody walks off
  const shut = rig(1, 7, 5);
  shut.wall([6, 5]);
  shut.press(LEFT);
  shut.tick(0.7);
  close(shut.view, -90, 1, 'facing the brick:');
  assert.deepEqual([shut.me.x, shut.me.y], [7, 5]);
}

// ---------------------------------------------------------------- backing off from a bomb: the view stays on it

for (const side of [LEFT, RIGHT]) {
  const r = rig(1, 7, 3);
  r.wall([7, 2]);
  r.bomb();
  r.tick(0.1);
  r.press(DOWN);
  r.tick(0.75, () => close(r.view, 0, 0.01, 'eyes forward:'));
  assert.ok(r.s.rise > 0.7, `the camera is up (${r.s.rise})`);
  r.press(side);
  r.until(() => Math.abs(r.me.x - 7) > 0.95);
  assert.equal(r.me.y, 5, 'round the corner');
  r.press(0);
  r.until(() => !r.w.bombs.length);
  r.tick(0.6, () => close(r.view, 0, 0.01, 'through the blast:'));
  assert.ok(r.me.alive);
  assert.ok(r.s.rise > 0.95, 'still up');
  // the way back is the same two swipes as top down, and forward again the camera comes down
  r.press(side === LEFT ? RIGHT : LEFT);
  r.tick(0.3);
  r.press(UP);
  r.until(() => r.me.y < 3.2);
  close(r.view, 0, 0.01);
  assert.equal(r.me.x, 7);
  assert.ok(r.s.rise < 0.1, `down again (${r.s.rise})`);
  // and from then on a corner turns the view as ever
  r.press(DOWN);
  r.tick(0.1);
  r.press(0);
  r.tick(1);
  r.press(UP);
  r.tick(0.3);
  r.press(LEFT);
  r.tick(1);
  close(r.view, -90, 1);
}
{
  // gone on further than a hiding place: the view comes along, gently, and nobody is turned round for it
  const r = rig(1, 7, 3);
  r.bomb();
  r.tick(0.1);
  r.press(DOWN);
  r.tick(0.7);
  r.press(LEFT);
  r.until(() => r.me.x < 5.4);
  close(r.view, 0, 0.01, 'within a hiding place it stays:');
  r.tick(1.2);
  close(r.view, -90, 1.5, 'then it follows:');
  assert.ok(r.me.moving && r.me.heading === 3);
  // swiped for the old picture just as it sets off: read by that one, and the view goes back
  const q = rig(1, 7, 3);
  q.bomb();
  q.tick(0.1);
  q.press(DOWN);
  q.tick(0.7);
  q.press(LEFT);
  q.until(() => q.s.facing === 3);
  q.tick(0.05);
  q.press(UP);
  q.tick(1);
  assert.equal(q.me.heading, 1, 'up is north still');
  close(q.view, 0, 1);
}
for (const bomb of [false, true]) {
  // with no bomb ahead, or at eye level in First person, backing round a corner turns the view as auto does
  const r = rig(1, 7, 3);
  if (bomb) {
    r.s.back = 0;
    r.bomb();
    r.tick(0.1);
  }
  r.press(DOWN);
  r.tick(0.6);
  r.press(LEFT);
  r.tick(1);
  close(r.view, -90, 1);
}
{
  // which bombs count: ahead, near and on the floor (a rival decoy's too, or the camera would give it away)
  const r = rig(1, 7, 7), bomb = (x: number, y: number, state = 'ground') => ({ x, y, cx: x, cy: y, state }) as never;
  const sees = (b: never, fake = false): boolean => {
    r.w.bombs = fake ? [] : [b];
    r.w.fakeBombs = fake ? [b] : [];
    return bombAhead(r.me, 0, r.w);
  };
  assert.ok(sees(bomb(7, 5)) && sees(bomb(7, 2)) && sees(bomb(7, 7)) && sees(bomb(8, 5)) && sees(bomb(7, 5), true));
  assert.ok(!sees(bomb(7, 9)) && !sees(bomb(7, 1)) && !sees(bomb(9, 5)) && !sees(bomb(7, 5, 'held')));
  assert.ok(bombAhead(r.me, 2, Object.assign(r.w, { bombs: [bomb(7, 9)] })), 'by the lane the view is on');
}

// ---------------------------------------------------------------- the same way again: face the way you run

{
  const r = rig(1, 7, 3);
  r.bomb();
  r.tick(0.1);
  r.flick(DOWN);
  close(r.view, 0, 0.01, 'once, it only backs away:');
  r.press(DOWN);
  const y = r.me.y;
  r.tick(0.5, () => assert.ok(r.me.moving && r.me.heading === 2, 'it never stops'));
  assert.ok(r.me.y > y + 1.2);
  close(r.view, 180, 15);
  r.tick(0.3);
  close(r.view, 180, 1.5);
  // the thumb never lifted: a second brisk swipe does it, a thumb creeping on does not
  for (const brisk of [0.1, 0.6]) {
    const q = rig(1, 7, 1);
    q.press(DOWN);
    q.tick(0.5);
    q.s.brisk = brisk;
    q.press(DOWN);
    q.tick(0.6);
    assert.equal(q.s.facing, brisk > 0.3 ? 2 : 1);
    assert.ok(q.me.moving && q.me.heading === 2);
  }
  // in a hurry, however many times, it only ever runs away from the bomb
  for (const n of [3, 4, 5, 9]) {
    const q = rig(1, 7, 2);
    q.bomb();
    q.tick(0.1);
    let low = q.me.y;
    for (let i = 0; i < n; i++) {
      q.press(DOWN);
      q.tick(0.1, () => {
        assert.ok(q.me.y >= low - 1e-9, `down ${i + 1} times turned it back`);
        low = q.me.y;
      });
      q.press(0);
      q.tick(0.08);
    }
    q.tick(0.6);
    close(q.view, 180, 1);
  }
  // well apart they are two steps back
  const two = rig(1, 7, 3);
  two.flick(DOWN, 0.3, 0.4);
  two.flick(DOWN, 0.3, 0.6);
  close(two.view, 0, 0.01);
}

// ---------------------------------------------------------------- between two blocks: a side spins you round and you run

for (const side of [LEFT, RIGHT]) {
  const s = side === LEFT ? -1 : 1, r = rig(1, 7, 3);
  r.wall([7, 2], [6, 3], [8, 3]);
  r.bomb();
  r.tick(0.1);
  r.press(side);
  r.tick(2 / 60);
  assert.ok(r.me.moving && r.me.heading === 2, 'off at once');
  r.tick(0.1);
  assert.ok(s * r.view > 10, 'round by that side');
  r.tick(0.7);
  close(r.view, s * 180, 1);
  // running up a corridor with no opening on that side: the same
  const q = rig(1, 7, 9);
  q.wall([7, 2], [6, 3], [8, 3], [6, 5], [8, 5], [6, 7], [8, 7]);
  q.press(UP);
  q.tick(0.7);
  q.press(side);
  q.tick(0.6);
  assert.ok(q.me.moving && q.me.heading === 2);
  // ... and with an opening there, however late, it is taken as top down takes it
  for (const late of [4.7, 4.35]) {
    const o = rig(1, 7, 9);
    o.wall([7, 2], [6, 3], [8, 3]);
    o.press(UP);
    o.until(() => o.me.y <= late);
    o.press(side);
    o.tick(0.7);
    assert.ok(o.me.y === 5 && o.me.heading === side, `${late}: it is at ${o.me.x},${o.me.y}`);
    close(o.view, s * 90, 3);
  }
}
{
  const r = rig(1, 7, 3);
  r.wall([6, 3], [8, 3]);
  const free = (x: number, y: number): boolean => tileAt(r.w, x, y) === FLOOR;
  assert.ok(walledIn(r.me, 0, free) && walledIn(r.me, 2, free) && !walledIn(r.me, 1, free));
  r.wall([7, 4]);
  assert.ok(!walledIn(r.me, 0, free), 'no way back');
}

// ---------------------------------------------------------------- two swipes at once are understood either way

for (const [second, way] of [[UP, 1], [RIGHT, 1], [DOWN, 2], [LEFT, 2]] as const) for (const gap of [0.22, 0.3]) for (const speed of [1, 4]) {
  // "left, then up" by the picture he sees, "left, then right" by the one to come: north both ways. And south.
  const r = rig(1, 7, 7);
  r.me.speed = speed;
  r.press(LEFT);
  r.tick(gap);
  r.press(second);
  r.until(() => r.me.heading === way || r.me.x < 2);
  close(r.me.x, 5, 0.01, `left then ${second}, ${gap} s apart, speed ${speed}: the next opening`);
  r.tick(0.9);
  close(r.view, way === 1 ? 0 : -180, 2, 'looking where it runs:');
}
{
  // a zigzag hardly moves the view: it gives up the turn it had begun
  const r = rig(1, 7, 9);
  let most = 0;
  r.press(LEFT);
  r.tick(0.2, () => (most = Math.max(most, -r.view)));
  r.press(UP);
  r.tick(1.2, () => {
    most = Math.max(most, -r.view);
    assert.ok(r.s.rise < 0.1, 'nor does the camera go up for it');
  });
  assert.ok(most < 65, `${most}°`);
  close(r.view, 0, 1);
  assert.ok(r.me.x === 5 && r.me.heading === 1);
  // the same side twice in a hurry is one swipe
  const q = rig(1, 7, 7);
  q.press(LEFT);
  q.tick(0.08);
  q.press(0);
  q.tick(0.05);
  q.press(LEFT);
  q.tick(0.9);
  assert.ok(q.me.heading === 3 && q.me.y === 7);
  // once the new picture has been there a moment, it is the only one
  const late = rig(1, 7, 7);
  late.press(LEFT);
  late.tick(0.5);
  late.press(DOWN);
  late.tick(0.3);
  assert.equal(late.me.heading, 4, 'down backs out');
  close(late.view, -90, 2);
}
{
  // on a keyboard, up held and left tapped at the corner: round it and on, however soon the hand is back on up
  for (const tap of [0.1, 0.2, 0.3]) {
    const r = rig(1, 7, 9);
    r.key(UP);
    r.until(() => r.me.y < 7.25);
    r.key(LEFT);
    r.until(() => r.me.heading === 3);
    r.tick(tap);
    r.key(UP);
    r.tick(0.8);
    assert.ok(r.me.heading === 3 && r.me.y === 7, `tapped ${tap} s past the corner it goes ${go[r.me.heading]}`);
    close(r.view, -90, 1);
  }
}
{
  // right round, then a side at once: by the new picture, unless only the other side has an opening
  for (const [pad, x] of [[LEFT, 8], [RIGHT, 6]] as const) {
    for (const ticks of [0, 600]) {
      const only = rig(1, 7, 3);
      only.me.scrambleTicks = ticks;
      only.wall([7, 2], [6, 3], [8, 3], [6, 5], [6, 7], [6, 9], [6, 11]); // (openings on the east side only)
      only.press(RIGHT);
      only.tick(0.28);
      only.press(pad);
      only.tick(0.9);
      assert.ok(only.me.x > 7, 'the side that is there');
    }
    const r = rig(1, 7, 3);
    r.wall([7, 2], [6, 3], [8, 3]);
    r.press(RIGHT);
    r.tick(0.28);
    r.press(pad);
    r.tick(0.9);
    assert.equal(Math.sign(r.me.x - 7), Math.sign(x - 7), 'turned round, left is east');
  }
}

// ---------------------------------------------------------------- a swipe on the arena: ahead you go that way, backing off you look

for (const turns of [1, -1, 2]) {
  // running ahead he goes where he looks, taking the next opening there, or straight back
  const r = rig(1, 7, 9), way = LANES[(turns + 4) % 4];
  r.press(UP);
  r.tick(0.3);
  r.s.grab(true);
  r.s.swingTo(r.s.quarter + turns);
  r.tick(0.2);
  r.s.grab(false);
  r.until(() => r.me.heading === way, 1);
  r.tick(0.3, () => assert.ok(r.me.moving && r.me.heading === way));
  close(r.view, turns * 90, 10);
  assert.ok(r.s.rise < 0.4, 'the camera does not go up for it');
  // backing away he runs on the way he was going, and the next swipe is by what he now sees
  const q = rig(1, 7, 1);
  q.press(DOWN);
  q.tick(0.3);
  q.s.swingTo(q.s.quarter + turns);
  q.tick(1.4, () => assert.ok(q.asked === 2 && q.me.moving && q.me.heading === 2, 'on the same way'));
  close(q.view, turns * 90, 1);
  q.press(UP);
  q.tick(1);
  assert.equal(q.me.heading, way);
}
{
  // standing, it only looks. Hiding round the corner, sent sideways, it only looks too
  const r = rig(1, 7, 5);
  r.s.swingTo(r.s.quarter + 1);
  r.tick(0.6);
  assert.ok(!r.me.moving && r.asked === 0);
  const q = rig(1, 7, 3);
  q.bomb();
  q.tick(0.1);
  q.press(DOWN);
  q.tick(0.7);
  q.press(LEFT);
  q.until(() => q.me.heading === 3);
  q.s.swingTo(q.s.quarter + 1);
  q.tick(0.3, () => assert.equal(q.asked, 3));
  // scrambled, running ahead: the same, the rules being asked the other way
  const f = rig(1, 7, 9);
  f.me.scrambleTicks = 360;
  f.press(DOWN); // (which goes ahead)
  f.tick(0.3);
  assert.equal(f.me.heading, 1);
  f.s.swingTo(f.s.quarter + 1);
  f.until(() => f.me.heading === 4, 1);
  // once he has looked away himself, the same swipe again is a new one, for what he now sees
  const t = rig(1, 7, 3);
  t.flick(DOWN);
  t.press(DOWN);
  t.tick(0.1);
  t.s.swingTo(t.s.quarter + 1); // (west)
  t.tick(0.1);
  t.press(0);
  t.tick(0.02);
  t.press(DOWN);
  t.tick(0.1);
  assert.equal(t.asked, 4);
  // looking away as the view sets off round a corner: let go, and it stays where he looked
  const e = rig(1, 7, 9);
  e.press(UP);
  e.until(() => e.me.y < 7.6);
  e.press(LEFT);
  e.until(() => e.s.facing === 3);
  e.s.swingTo(e.s.quarter + 2);
  e.tick();
  e.press(0);
  e.tick(0.8);
  close(e.view, 90, 1);
}
{
  // a look by hand ends the watch over a bomb: from then on the view follows as ever
  const r = rig(1, 7, 3);
  r.wall([7, 2]);
  r.bomb();
  r.tick(0.1);
  r.press(DOWN);
  r.tick(0.5);
  r.s.swingTo(r.s.quarter + 2);
  r.tick(0.1);
  r.press(LEFT); // (looking south: east)
  r.tick(0.7);
  assert.equal(r.me.heading, 4);
  close(r.view, 90, 5);
  // and a look to the side is kept for as long as he runs on
  const q = rig(1, 7, 3);
  q.bomb();
  q.tick(0.1);
  q.press(DOWN);
  q.tick(0.5);
  q.s.swingTo(q.s.quarter + 1);
  q.tick(1.9);
  assert.ok(q.me.heading === 2 && q.me.moving);
  close(q.view, 90, 0.5);
}
{
  // a double tap on the pad turns the view round where you stand
  const r = rig(1, 7, 5);
  r.s.turnRound = true;
  r.tick(0.8);
  close(r.view, 180, 1);
  assert.ok(!r.me.moving);
  // a finger on the arena has the view: the corner does not turn it
  const q = rig(1, 7, 9);
  q.press(UP);
  q.tick(0.2);
  q.press(LEFT);
  q.s.grab(true);
  q.tick(1);
  assert.equal(q.me.heading, 3);
  close(q.view, 0, 0.5);
}

// ---------------------------------------------------------------- throws, the scrambler, a kick

{
  // a throw while the view sets off round the corner goes down the lane the robot is still in
  const r = rig(1, 7, 9);
  r.me.canGrab = true;
  r.bomb();
  r.tick(0.1);
  r.throwIt();
  r.tick(0.2);
  assert.ok(r.me.carrying);
  r.press(UP);
  r.until(() => r.me.y < 7.6);
  r.press(LEFT);
  r.until(() => r.s.facing === 3);
  assert.equal(r.me.heading, 1);
  r.throwIt();
  r.tick();
  assert.equal(r.w.bombs[0].flyDir, 1);
  // backing off it goes ahead, at what you see
  const q = rig(1, 7, 7);
  q.me.canGrab = true;
  q.bomb();
  q.tick(0.1);
  q.throwIt();
  q.tick(0.2);
  q.press(DOWN);
  q.tick(0.2);
  q.throwIt();
  q.tick();
  assert.equal(q.w.bombs[0].flyDir, 1);
}
{
  // scrambled, the robot goes the other way and the view goes with it
  const r = rig(1, 7, 9);
  r.me.scrambleTicks = 360;
  r.press(LEFT);
  r.tick(0.8);
  assert.equal(r.me.heading, 4);
  close(r.view, 90, 1.5);
  const q = rig(1, 7, 3);
  q.wall([7, 2], [6, 3], [8, 3]);
  q.me.scrambleTicks = 360;
  q.press(LEFT);
  q.tick(0.8);
  assert.ok(q.me.heading === 2 && q.me.moving);
  close(Math.abs(q.view), 180, 1.5);
  // a side with a bomb in it is open to a boot
  const k = rig(1, 7, 5);
  k.me.canKick = true;
  k.w.bombs.push({ id: 99, owner: 1, x: 6, y: 5, cx: 6, cy: 5, fuse: 200, range: 1, age: 0, state: 'ground', slide: 0, speed: 0, heldBy: -1, lifted: false, fromX: 0, fromY: 0, flyDir: 0, flyDist: 0, flyT: 0 });
  k.wall([8, 5]); // (without the boot he would be shut in, and a side would spin him round)
  k.press(LEFT);
  k.tick(0.5);
  assert.ok(k.w.bombs[0].x < 5 && k.me.heading === 3);
  close(k.view, -90, 10);
}

// ---------------------------------------------------------------- the camera

{
  // running ahead it stays down; running on to an opening it has been sent to, too; a bubble or the sidelines put it down
  const r = rig(1, 7, 11);
  r.press(UP);
  r.tick(1.5, () => assert.ok(r.s.rise < 1e-6));
  r.press(DOWN);
  r.tick(0.8);
  assert.ok(r.s.rise > 0.7);
  r.press(0);
  r.tick(0.3);
  assert.ok(r.s.rise > 0.7, 'a short stop');
  r.tick(1.5);
  assert.ok(r.s.rise < 0.05, 'standing, with no bomb to watch, it comes down');
}
{
  const half = Math.atan(Math.tan((75 / 2) / DEG) * (13 / 15));
  const usual = (back: number, eye: number, look: number): Pose => {
    const z = eye + 0.35 + back * 0.35;
    return { back, z, tilt: cameraTilt(z, look) };
  };
  /** how far up the picture a height over the robot's square is, 1 the top and -1 the bottom */
  const at = (p: Pose, high: number, h: number, behind = 0): number => {
    const ahead = p.back - behind, down = p.z - high;
    return (ahead * Math.sin(p.tilt) - down * Math.cos(p.tilt)) / (ahead * Math.cos(p.tilt) + down * Math.sin(p.tilt)) / Math.tan(h);
  };
  const plain = usual(1.6, 1.04, 0);
  assert.deepEqual(Object.values(pullUp(plain, 0, 1.04, half, 9)).map((v) => v.toFixed(6)), Object.values(plain).map((v) => v.toFixed(6)), 'down, it is the usual camera');
  const up = pullUp(plain, 1, 1.04, half, 9);
  assert.ok(at(plain, 0, half, 1.5) < -1, 'usually a block and a half behind is out of the picture');
  assert.ok(at(up, 0, half, 1.8) > -1 && at(up, 0, half, 1.8) < 0, 'up, it is in');
  for (const back of [0.6, 1.6, 2.4, 3.2]) for (const eye of [0.85, 1.04, 2]) for (const look of [0, 20, 45]) for (const fov of [60, 75, 130]) {
    const h = Math.atan(Math.tan(fov / 2 / DEG) * (13 / 15)), from = usual(back, eye, look), seen = at(from, 0.9, h);
    let last = pullUp(from, 0, eye, h, 0.5);
    for (let gap = 0.5; gap < 6; gap += 0.05) for (let rise = 0; rise <= 1; rise += 0.25) {
      const p = pullUp(from, rise, eye, h, gap);
      assert.ok(p.z >= from.z - 1e-9 && p.back <= Math.max(back, gap + 1.6) + 0.8 && p.tilt > 0 && p.tilt < 1.5, JSON.stringify(p));
      // the robot's head is in the picture whenever the usual camera has it there
      if (Math.abs(seen) < 0.95) assert.ok(Math.abs(at(p, 0.9, h)) < 1, `back ${back} eye ${eye} look ${look} fov ${fov} gap ${gap} rise ${rise}: ${at(p, 0.9, h)}`);
      if (!rise) {
        assert.ok(Math.abs(p.z - last.z) < 0.5 && Math.abs(p.tilt - last.tilt) < 0.12, 'no jumps as it leaves the wall');
        last = p;
      }
      // over the outer wall it looks down past it at the robot
      if (p.back > gap + 1e-6 && p.z < 4.19) assert.ok(1 + ((1 - p.z) * gap) / (p.back - gap) <= 0.62, 'the robot shows over the wall');
    }
  }
}

// ---------------------------------------------------------------- the pad tells a swipe from a creeping thumb

{
  let clock = 0;
  const real = performance.now;
  Object.defineProperty(performance, 'now', { value: () => clock, configurable: true });
  const thumb = (more: number, ms: number): { strokes: number; brisk: number } => {
    const input = new Input(), on: Record<string, (e: unknown) => void> = {};
    input.attachDpad({ addEventListener: (type: string, f: (e: unknown) => void) => (on[type] = f), classList: { add() {}, remove() {} }, setPointerCapture() {} } as never, { dataset: {} } as never);
    const ev = (y: number) => ({ pointerId: 1, clientX: 100, clientY: y, preventDefault() {} });
    const stroke = (from: number, to: number, time: number): void => {
      const t0 = clock;
      for (let t = 8; t <= time; t += 8) {
        clock = t0 + t;
        on.pointermove(ev(from + (to - from) * (0.5 - 0.5 * Math.cos((Math.PI * t) / time))));
        input.pad.poll(clock);
      }
      on.pointermove(ev(to));
    };
    clock += 1000;
    on.pointerdown(ev(100));
    stroke(100, 150, 100);
    assert.ok(input.pad.dir === 2 && input.pad.strokes === 1 && input.pad.brisk > 0.3, `a swipe is brisk (${input.pad.brisk})`);
    stroke(150, 150, 300);
    stroke(150, 150 + more, ms);
    assert.equal(input.pad.dir, 2);
    return input.pad;
  };
  for (const [more, ms] of [[45, 90], [60, 120], [80, 160]]) assert.ok(thumb(more, ms).brisk >= 0.3, `${more} px in ${ms} ms is another swipe`);
  for (const [more, ms] of [[35, 300], [45, 500], [60, 800]]) {
    const p = thumb(more, ms);
    assert.ok(p.strokes === 1 || p.brisk < 0.3, `${more} px in ${ms} ms is a thumb creeping on (${p.brisk})`);
  }
  Object.defineProperty(performance, 'now', { value: real, configurable: true });
}

{
  // in a bubble the pad only looks round, a quarter at a time, and the camera stays as it is
  const r = rig(1, 7, 4);
  r.me.bubbleTicks = 300;
  r.press(LEFT);
  r.tick(1);
  close(r.view, -90, 1);
  r.press(DOWN);
  r.tick(0.5);
  close(r.view, -90, 1);
  assert.ok(r.s.rise < 0.01);
}

// ---------------------------------------------------------------- whatever you do with it

for (const cfg of [{}, { ice: true }, { belts: true }] as Partial<WorldConfig>[]) for (let seed = 1; seed <= 12; seed++) {
  // thumbs and fingers at random, in arenas with bricks and bombs
  let dice = seed * 7919;
  const roll = (n: number): number => (dice = (dice * 48271) % 2147483647) % n;
  const r = rig(LANES[roll(4)], 1, 1, { softDensity: 0.25, seed, ...cfg });
  Object.assign(r.me, { speed: roll(7), canKick: !!roll(2), canGrab: !!roll(2), fire: 1 });
  let pressed = -9, swiped = -9, held = 0, lane = r.s.quarter, asked: Dir = 0, finger = false;
  for (let i = 0; i < 2400 && r.me.alive; i++) {
    if (!roll(14)) {
      held = roll(6) ? 1 + roll(4) : 0;
      r.press(held);
      pressed = r.t;
    }
    if (!roll(60)) {
      r.s.grab((finger = !finger));
      if (finger) r.s.swingTo(r.s.quarter + [1, -1, 2][roll(3)]), (swiped = r.t);
      lane = r.s.quarter;
    }
    if (!roll(90)) r.bomb();
    if (!roll(200)) r.me.scrambleTicks = 120;
    r.tick();
    assert.ok(Number.isFinite(r.view) && r.s.rise > -0.05 && r.s.rise < 1.05);
    // where the robot is sent changes only with a press or a look by hand, or when a side held has no opening after all
    const spun = Math.abs(r.s.quarter - lane) === 2;
    if (r.asked !== asked && !r.me.carrying) assert.ok(Math.min(r.t - pressed, r.t - swiped) < 0.1 || (spun && held), `seed ${seed}: sent ${go[r.asked]} by nobody`);
    // and the view never turns right round by itself
    if (spun) assert.ok(held && (r.t - pressed < 0.1 || held > 2), `seed ${seed}: turned round by nobody`);
    asked = r.asked;
    lane = r.s.quarter;
  }
  if (finger) r.s.grab(false);
  r.press(0);
  r.tick(2);
  close(r.view / 90, Math.round(r.view / 90), 0.02, `seed ${seed}: in the end it is square to the blocks`);
}
console.log('Lookout checks passed');
