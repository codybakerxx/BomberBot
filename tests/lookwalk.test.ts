/**
 * First person's tests built on Drag to look (the owner's ask, 1 January 2027; lookwalk.ts and `Steering.lookWalk`):
 * Drag to look (90° swipes), and the three mixes of Drag to look and Turn as you walk (smart). Made-up fingers and
 * thumbs, and the real rules. No DOM and no clock: times are handed in.
 */
import assert from 'node:assert/strict';
import { looksAndWalks, movesAsTopDown, Steering, type FpStyle } from '../src/firstperson';
import { ArenaSwipe, FaceRival, laneDir, turnsTo, Walked } from '../src/lookwalk';
import { Input } from '../src/input';
import { SwipePad } from '../src/swipe';
import { createWorld, flashLight, FLOOR, HARD, SOFT, step, tileAt, type Dir, type PlayerInput, type World, type WorldConfig } from '../src/sim';
import { FP_STYLE_IDS, FP_STYLE_NAMES, readPrefs } from '../src/setup';

const DEG = 180 / Math.PI, QUARTER = Math.PI / 2;
const close = (a: number, b: number, by: number, why = ''): void => assert.ok(Math.abs(a - b) <= by, `${why} ${a} is not ${b}`);

// ---------------------------------------------------------------- listed, saved and told apart

{
  const mine = ['look90', 'looksmart', 'lookblocks', 'lookrival'] as const;
  assert.deepEqual(FP_STYLE_IDS.slice(-5), [...mine, 'lookout'], 'next to each other, with Lookout after them last in the list');
  assert.equal(FP_STYLE_NAMES.length, FP_STYLE_IDS.length);
  assert.equal(new Set(FP_STYLE_NAMES).size, FP_STYLE_NAMES.length, 'every style has a name of its own');
  for (const id of mine) assert.equal(readPrefs({ fpStyle: id }).fpStyle, id, 'saved by its id');
  assert.deepEqual(FP_STYLE_IDS.filter(looksAndWalks), ['looksmart', 'lookblocks', 'lookrival']);
  assert.deepEqual(FP_STYLE_IDS.filter(movesAsTopDown), ['auto', 'smart'], 'the older two are as they were');
  assert.equal(readPrefs({}).fpStyle, 'follow', 'and Turn as you walk is still the one everyone starts with');
}
assert.deepEqual([0, 1, 2, 3, -1, 6].map(laneDir), [1, 4, 2, 3, 3, 2]);
assert.deepEqual([turnsTo(0, 4), turnsTo(0, 3), turnsTo(0, 2), turnsTo(5, 4), turnsTo(-1, 1)], [1, -1, 2, 0, 1]);

// ---------------------------------------------------------------- the finger on the arena

const WIDTH = 390; // an upright phone's arena
const PER_PX = 2 / WIDTH; // quarter turns a px at Turn speed 100%: a drag right across looks half way round

/** A view steered by a made-up finger, drawn at 60 frames a second. */
function finger(hz = 60) {
  const s = new Steering();
  s.setStyle('look90');
  s.reset(1);
  const f = new ArenaSwipe();
  let t = 0, x = 200, y = 200, down = false;
  const done = (r: ReturnType<ArenaSwipe['up']>): void => {
    if (r.to !== null) s.swingTo(r.to, r.speed);
    else s.look(r.look * QUARTER, t / 1000);
  };
  const draw = (): number => s.angle(t / 1000) * DEG;
  return {
    s,
    /** the finger (coming down if it is up) goes (dx, dy) in `ms`, starting and ending gently, and lifts or stays */
    go(dx: number, dy: number, ms: number, lift = true): number {
      if (!down) f.down(x, y, t, s.quarter), s.grab(true), (down = true);
      const x0 = x, y0 = y, n = Math.max(1, Math.round((ms * hz) / 1000));
      for (let i = 1; i <= n; i++) {
        t += 1000 / hz;
        const k = 0.5 - 0.5 * Math.cos((Math.PI * i) / n);
        [x, y] = [x0 + dx * k, y0 + dy * k];
        done(f.move(x, y, t, PER_PX, s.quarter));
        draw();
      }
      if (lift) {
        done(f.up(t, PER_PX, s.quarter));
        s.grab(false);
        down = false;
      }
      return draw();
    },
    /** time goes by, the finger still */
    wait(ms: number): number {
      for (const end = t + ms; t < end; ) {
        t += 1000 / 60;
        draw();
      }
      return draw();
    },
  };
}

// a quick swipe turns exactly a quarter turn, however far it goes, either way, and a small flick does too
for (const hz of [60, 120]) for (const px of [18, 30, 60, 120, 240, 380]) for (const ms of [50, 100, 160]) {
  if (px / ms < 0.15) continue;
  for (const way of [1, -1]) {
    const f = finger(hz);
    f.go(way * px, px * 0.1, ms);
    close(f.wait(700), way * 90, 0.5, `a swipe of ${way * px} px in ${ms} ms, ${hz} places a second:`);
  }
}
// ... up or down turns round
for (const dy of [90, -90]) {
  const f = finger();
  f.go(6, dy, 110);
  close(f.wait(700), 180, 0.5);
  assert.equal(f.s.facing, 2);
}
// ... and several, one straight after another, each turn another
{
  const f = finger();
  for (let i = 0; i < 3; i++) {
    f.go(80, 0, 80);
    f.wait(50);
  }
  close(f.wait(700), 270, 0.5, 'three swipes:');
  f.go(-80, 0, 80);
  close(f.wait(700), 180, 0.5, 'and one back:');
}
// the turn starts while the finger is still moving, and never swings past the lane, even from a very fast swipe
for (const ms of [50, 120]) {
  const f = finger(120);
  f.go(380, 0, ms, false);
  assert.equal(f.s.facing, 4, 'turning before the finger lifts');
  let most = 0;
  for (let i = 0; i < 60; i++) most = Math.max(most, f.wait(16));
  close(most, 90, 0.01, 'the furthest it swung:');
}
// a slow drag looks round with the finger, 1 to 1, and stays there while the finger does, however long
{
  const f = finger();
  close(f.go(60, 0, 700, false), 60 * PER_PX * 90, 0.01, 'looking with the finger:');
  close(f.wait(3000), 60 * PER_PX * 90, 0.01, 'a finger held still:');
  f.go(0, 0, 16);
  close(f.wait(700), 90, 0.5, 'let go past 15°, it goes on to the next lane:');
}
{
  const f = finger();
  f.go(25, 0, 500); // (about 11°)
  close(f.wait(700), 0, 0.5, 'hardly started, it goes back:');
  f.go(90, 0, 900, false);
  f.go(-60, 0, 700);
  close(f.wait(700), 0, 0.5, 'brought back, it goes back:');
  f.go(330, 0, 2600);
  close(f.wait(900), 180, 0.5, 'a long slow look ends at the nearest lane:');
}
// one swipe, one turn: the rest of the touch does nothing until the finger has been still a moment
{
  const f = finger();
  f.go(120, 0, 100, false);
  f.go(150, 0, 300, false);
  close(f.wait(700), 90, 0.5, 'still the one swipe:');
  f.go(100, 0, 100);
  close(f.wait(700), 180, 0.5, 'after a rest, in the same touch, another:');
}
// the camera turned from elsewhere with the finger down (Q and E, a new round): it carries on from there
{
  const f = finger();
  f.go(30, 0, 400, false);
  f.s.turn(1, 0.5);
  f.go(60, 0, 80);
  close(f.wait(900), 180, 0.5);
  f.go(20, 0, 300, false);
  f.s.reset(3);
  f.go(0, 0, 16);
  assert.ok(Math.abs(f.wait(900) - 270) < 1, 'a new round looking west: no spinning round to an old lane');
}
// the pad is Drag to look's own: forward, back and sideways, and it never turns the view
{
  const w = createWorld({ seed: 3, players: [{ colorId: 'gold' }, { colorId: 'blue' }], softDensity: 0, roundTicks: 0 });
  const a = new Steering(), b = new Steering();
  a.setStyle('look90');
  b.setStyle('look');
  for (const s of [a, b]) s.reset(4);
  let t = 0;
  for (const dir of [1, 3, 4, 2, 0, 1] as Dir[]) for (let i = 0; i < 20; i++) {
    t += 1 / 60;
    assert.equal(a.read({ dir, a: false, b: false }, w.players[0], t, w).dir, b.read({ dir, a: false, b: false }, w.players[0], t, w).dir);
    a.angle(t);
    b.angle(t);
    assert.equal(a.facing, 4);
  }
}

// ---------------------------------------------------------------- the pad counts its strokes, and reads as it did

{
  const pad = new SwipePad();
  pad.press(100, 100, 0);
  pad.move(80, 100, 20);
  pad.move(60, 100, 40);
  assert.deepEqual([pad.dir, pad.strokes, pad.bends], [3, 1, 0]);
  for (let t = 60; t < 400; t += 16) pad.poll(t); // at rest
  pad.move(40, 100, 410);
  assert.deepEqual([pad.dir, pad.strokes], [3, 1], 'inside the quiet zone: nothing');
  pad.move(20, 100, 420);
  assert.deepEqual([pad.dir, pad.strokes, pad.bends], [3, 2, 0], 'a second swipe the same way');
  pad.move(20, 70, 440);
  pad.move(20, 50, 450);
  assert.deepEqual([pad.dir, pad.strokes, pad.bends], [1, 2, 1], 'and a bend in it');
  // a first reading put right is neither
  const fix = new SwipePad();
  fix.press(100, 100, 0);
  fix.move(85, 99, 10);
  assert.equal(fix.dir, 3);
  fix.move(86, 74, 20);
  assert.deepEqual([fix.dir, fix.strokes, fix.bends], [1, 1, 0]);
}

// ---------------------------------------------------------------- how far it has walked one way

{
  const w = createWorld({ seed: 3, players: [{ colorId: 'gold' }], softDensity: 0, roundTicks: 0 });
  const me = w.players[0], n = new Walked();
  let t = 0;
  const go = (dir: Dir, until: () => boolean): Dir => {
    for (let i = 0; i < 300; i++) {
      t += 1 / 60;
      const d = n.read(me, t);
      if (d || until()) return d;
      step(w, [{ dir, a: false, b: false }]);
    }
    return 0;
  };
  Object.assign(me, { x: 1, y: 1 });
  assert.equal(go(4, () => me.x > 2.9), 0, 'not before two blocks');
  assert.equal(go(4, () => false), 4);
  close(me.x, 3, 0.05);
  n.restart();
  assert.equal(go(4, () => me.x > 4.8), 0, 'counted again from there');
  assert.equal(go(3, () => me.x < 3.2), 0, 'and from every change of direction');
  assert.equal(go(3, () => false), 3);
  // small steps one after another add up; a real stop starts again
  for (const [stop, want] of [[0.2, true], [0.8, false]] as const) {
    Object.assign(me, { x: 1, y: 1, moving: false });
    n.reset();
    let counted = false;
    for (let i = 0; i < 9 && me.x < 3.05; i++) {
      const from = me.x;
      counted ||= !!go(4, () => me.x - from > 0.3);
      const till = t + stop;
      go(0, () => t >= till);
    }
    assert.equal(counted, want, `stops of ${stop} s`);
  }
}

// ---------------------------------------------------------------- who is nearest, and facing them

const arena = (cfg: Partial<WorldConfig> = {}): World => createWorld({ seed: 3, players: ['gold', 'blue', 'red', 'green'].map((colorId) => ({ colorId })), softDensity: 0, roundTicks: 0, ...cfg });
const put = (w: World, i: number, x: number, y: number): void => void Object.assign(w.players[i], { x, y });
const HALF = (75 / 2 / 180) * Math.PI;

/** Everyone still, for a while: where the view ends up looking, from `lane`, leaning included (degrees from north). */
function faces(w: World, lane = 0, secs = 3, f = new FaceRival(), from = 0): { at: number; lane: number; foe: boolean; swings: number } {
  let lean = 0, foe = false, swings = 0;
  for (let t = from; t < from + secs; t += 1 / 60) {
    const r = f.read(w, w.players[0], lane, true, t, HALF, 1.6);
    lane += r.turn;
    if (r.turn) swings++;
    ({ lean, foe } = r);
  }
  return { at: (lane + lean) * 90, lane, foe, swings };
}

{
  const w = arena();
  put(w, 0, 7, 7);
  put(w, 1, 13, 7);
  put(w, 2, 7, 1);
  put(w, 3, 1, 11);
  w.players[2].alive = w.players[3].alive = false;
  assert.deepEqual(faces(w), { at: 90, lane: 1, foe: true, swings: 1 }, 'east of you: east');
  assert.equal(faces(w, 2).lane, 1);
  w.players[2].alive = true;
  put(w, 2, 7, 3);
  assert.equal(faces(w, 1).lane, 0, 'the nearest of two');
  // the one being faced is kept until another is clearly nearer
  const f = new FaceRival();
  assert.equal(faces(w, 0, 1, f).lane, 0);
  put(w, 1, 10.5, 7); // (3.5 blocks away, the other 4)
  assert.equal(faces(w, 0, 1, f, 1).lane, 0);
  put(w, 1, 9.5, 7);
  assert.equal(faces(w, 0, 1, f, 2).lane, 1);
  // right behind: one swing, all the way round
  put(w, 1, 7, 9);
  w.players[2].alive = false;
  const back = faces(w, 0);
  assert.deepEqual([Math.abs(back.lane), back.swings], [2, 1]);
  // no one: nothing to face
  w.players[1].alive = false;
  assert.equal(faces(w).foe, false);
}
// it only turns away from its lane once they are well off it, and leans so they stay in the picture all the same
for (let deg = 0; deg < 360; deg += 7) for (const r of [2, 4, 8]) {
  const w = arena();
  for (const i of [2, 3]) w.players[i].alive = false;
  put(w, 0, 50, 50);
  const a = (deg / 180) * Math.PI;
  put(w, 1, 50 + r * Math.sin(a), 50 - r * Math.cos(a));
  for (const lane of [0, 1, 2, 3]) {
    const v = faces(w, lane);
    assert.ok(v.swings <= 1, `no more than one swing (${deg}° away, from lane ${lane}: ${v.swings})`);
    const view = (v.at / 180) * Math.PI;
    const cx = 50 - 1.6 * Math.sin(view), cy = 50 + 1.6 * Math.cos(view); // (the camera in Behind)
    const dx = w.players[1].x - cx, dy = w.players[1].y - cy;
    const off = Math.abs(Math.atan2(dx * Math.cos(view) + dy * Math.sin(view), dx * Math.sin(view) - dy * Math.cos(view)));
    assert.ok(off < HALF * 0.62, `${r} blocks away at ${deg}°, they are ${(off * DEG).toFixed(0)}° from the middle of the picture`);
    assert.ok(Math.abs(v.at - v.lane * 90) <= 30.01, 'and the lean is never more than 30°');
  }
}
// your own side is never an enemy; nor are your own decoys. A rival's decoys are, like the robot they stand in for
{
  const w = arena({ teams: [0, 0, 1, 1] });
  put(w, 0, 7, 7);
  put(w, 1, 7, 5);
  put(w, 2, 11, 7);
  w.players[3].alive = false;
  assert.equal(faces(w).lane, 1, 'past a friend, to the enemy');
  const decoy = (id: number, x: number, y: number): void => void w.decoys.push({ ...w.players[id], x, y, slot: 0, born: 0, until: 1e9, popped: -1 });
  decoy(0, 7, 8);
  assert.equal(faces(w).lane, 1);
  decoy(2, 7, 9);
  assert.equal(Math.abs(faces(w).lane), 2);
  w.decoys[1].popped = 5;
  assert.equal(faces(w).lane, 1, 'gone up in smoke');
  const all = arena({ teams: [0, 0, 0, 0] });
  assert.equal(faces(all).foe, false, 'everyone on one side: nobody');
}
// the horde counts; a robot turned into a zombie looks for those who are not
{
  const w = arena();
  put(w, 0, 7, 7);
  for (const i of [1, 2, 3]) put(w, i, 7, 1);
  w.horde.push({ id: 1, x: 9, y: 7, tx: 9, ty: 7, facing: 3, walk: 0, moving: false, born: 0, dead: -1 });
  assert.equal(faces(w).lane, 1);
  w.horde[0].dead = 3;
  assert.equal(faces(w).lane, 0);
  w.horde[0].dead = -1;
  w.players[0].zombie = true;
  assert.equal(faces(w, 1).lane, 0);
}
// Blackout: only what you can see. Nobody is given away in the dark, and one seen is faced where they were last seen
{
  const w = arena({ dark: true });
  put(w, 0, 7, 7);
  put(w, 1, 11, 7);
  for (const i of [2, 3]) w.players[i].alive = false;
  w.tick = 280; // (between two flashes, the lights out)
  assert.ok(flashLight(w) < 0.01);
  const f = new FaceRival();
  assert.equal(faces(w, 0, 1, f).foe, false, 'in the dark: nobody to face');
  w.players[1].torchTicks = 900;
  assert.equal(faces(w, 0, 1, f, 1).lane, 1, 'their flashlight shows them');
  w.players[1].torchTicks = 0;
  put(w, 1, 7, 1);
  const kept = faces(w, 1, 1, f, 2);
  assert.deepEqual([kept.lane, kept.foe], [1, true], 'gone dark: still where they were seen, not where they are');
  assert.equal(faces(w, 1, 4, f, 3).foe, false, 'and after a while, forgotten');
}

// ---------------------------------------------------------------- the three mixes, with the real rules

/** A robot, its steering and the rules: a thumb held one way on the pad, a finger on the arena, 60 ticks a second. */
function rig(style: FpStyle, facing: Dir, x: number, y: number, cfg: Partial<WorldConfig> = {}) {
  const w = arena(cfg), me = w.players[0], s = new Steering();
  for (const r of w.players.slice(1)) r.alive = false; // (nobody to face, and nobody in the way)
  Object.assign(me, { x, y });
  s.setStyle(style);
  s.reset(facing);
  s.half = HALF;
  s.back = 1.6;
  s.free = (cx, cy) => tileAt(w, cx, cy) === FLOOR && !w.bombs.some((b) => b.cx === cx && b.cy === cy);
  let t = 0, thumb: Dir = 0, view = s.angle(0) * DEG;
  const out: Dir[] = [];
  const r = {
    w, me, s,
    /** the ways asked of the rules, a tick at a time */
    asked: out,
    /** where the picture looks, in degrees from north */
    get view(): number { return view; },
    wait(secs: number, buttons: Partial<PlayerInput> = {}): void {
      for (let i = 0; i < Math.round(secs * 60); i++) {
        t += 1 / 60;
        const input = s.read({ dir: thumb, a: false, b: false, ...buttons }, me, t, w);
        out.push(input.dir);
        step(w, [input]);
        view = s.angle(t) * DEG;
      }
    },
    /** the thumb goes that way on the pad (1 up, 2 down, 3 left, 4 right) and stays, or lifts (0); `again`: another swipe
     * the way it already went */
    press(dir: Dir, secs: number, again = false): void {
      if (dir && (again || dir !== thumb)) s.strokes++;
      thumb = dir;
      r.wait(secs);
    },
    /** the finger drags the arena this many degrees to the right, and stays or lifts */
    drag(deg: number, secs: number, lift = true): void {
      s.grab(true);
      const n = Math.round(secs * 60);
      for (let i = 0; i < n; i++) {
        s.look(deg / DEG / n, t);
        r.wait(1 / 60);
      }
      if (lift) s.grab(false);
    },
  };
  return r;
}
const MIXES: FpStyle[] = ['looksmart', 'lookblocks', 'lookrival'];
const WAYS: Dir[] = [1, 4, 2, 3];

// All three: whichever way the thumb goes, the robot sets off that way at once, from wherever you look (as Drag to look)
for (const style of MIXES) for (const facing of WAYS) for (const thumb of WAYS) {
  const r = rig(style, facing, 7, 5), want = WAYS[(WAYS.indexOf(facing) + WAYS.indexOf(thumb)) % 4];
  r.press(thumb, 1 / 60);
  assert.equal(r.asked[0], want, 'asked on the very tick');
  r.press(thumb, 0.3);
  assert.equal(r.me.heading, want);
  r.press(thumb, 1.5);
  assert.deepEqual([...new Set(r.asked)], [want], 'and it keeps going that way, however the view has turned meanwhile');
}

// Drag + smart: the view turns with the robot as it goes off to a side, and a press then counts from there
{
  const r = rig('looksmart', 1, 7, 5);
  r.press(3, 0.05);
  assert.equal(r.s.facing, 3, 'as soon as it has set off');
  r.press(3, 0.6);
  close(r.view, -90, 1);
  r.press(0, 0.1);
  r.press(1, 0.5);
  assert.deepEqual([r.me.heading, r.s.facing], [3, 3], 'up is on down the new lane');
  r.press(4, 2);
  assert.deepEqual([r.me.heading, r.s.facing], [1, 1], 'right, at the next opening: north again');
  // down backs up, still looking ahead, however far
  const back = rig('looksmart', 1, 7, 3);
  back.press(2, 2);
  assert.deepEqual([back.me.heading, back.s.facing], [2, 1]);
  close(back.view, 0, 0.01);
}
// ... running, the next opening on that side; with none before the lane ends in a corridor, round at once (as Smart)
{
  const r = rig('looksmart', 1, 7, 9);
  r.press(1, 0.3);
  const x = r.me.x;
  r.press(4, 0.2);
  assert.equal(r.me.x, x);
  assert.equal(r.s.facing, 1, 'not before it gets there');
  r.press(4, 0.6);
  assert.deepEqual([r.me.heading, r.s.facing, r.me.y], [4, 4, 7]);
}
// ... a side in a corridor turns round, and held it walks back; a quick small swipe is a quarter turn to the wall
for (const style of ['looksmart', 'lookblocks'] as const) {
  const r = rig(style, 1, 7, 4);
  r.press(3, 0.1);
  assert.deepEqual([r.s.facing, r.asked.filter(Boolean).length], [2, 0], 'round, on the spot');
  r.press(3, 0.5);
  assert.equal(r.me.heading, 2, 'held, it walks the way it now looks');
  assert.ok(r.me.y > 4.3);
  close(r.view, -180, 8, 'by way of the left:');
  const small = rig(style, 1, 7, 4);
  small.s.swipe = { dir: 3, far: 18, down: true };
  small.press(3, 1 / 60);
  small.s.swipe = { dir: 3, far: 20, down: false };
  small.press(0, 0.5);
  assert.equal(small.s.facing, 3);
  assert.deepEqual([small.me.x, small.me.y], [7, 4]);
}
// ... and a side that is shut, standing at a junction: Drag + smart turns to face it, as Smart. The others don't turn
for (const style of MIXES) {
  const r = rig(style, 1, 7, 5);
  r.w.tiles[5 * r.w.w + 6] = SOFT;
  r.press(3, 0.6);
  assert.equal(r.s.facing, style === 'looksmart' ? 3 : 1);
  assert.deepEqual([r.me.x, r.me.y], [7, 5]);
}
// stopped just short of an opening (the middle of a corridor tile is further), a side goes there and does not turn round
for (const style of MIXES) {
  const r = rig(style, 1, 7, 4);
  r.me.y = 3.6;
  r.press(3, 0.9);
  assert.equal(r.me.heading, 3, 'went left at the opening half a block ahead');
  assert.equal(r.me.y, 3);
}

// Drag + smart (2 blocks): the view stays put until two blocks have been walked one way, backwards too
for (const [thumb, heading, view] of [[3, 3, -90], [4, 4, 90], [2, 2, 180]] as [Dir, Dir, number][]) {
  const r = rig('lookblocks', 1, 7, 5);
  r.press(thumb, 0.75);
  close(r.view, 0, 0.01, 'before two blocks:');
  r.press(thumb, 0.9);
  assert.equal(r.s.facing, heading);
  close(r.view, view, 2);
}
// ... a press as it starts to come round is for the view you saw, and sends it back; a moment later, for the new one
{
  const r = rig('lookblocks', 1, 7, 5);
  r.press(3, 0.85);
  assert.equal(r.s.facing, 3, 'coming round');
  r.press(1, 0.7);
  assert.deepEqual([r.me.heading, r.s.facing], [1, 1], 'up was north');
  close(r.view, 0, 3);
  const stop = rig('lookblocks', 1, 7, 5);
  stop.press(3, 0.85);
  stop.press(0, 1);
  assert.equal(stop.s.facing, 3, 'let go instead, it comes round all the same');
  close(stop.view, -90, 2);
  const late = rig('lookblocks', 1, 7, 5);
  late.press(3, 1.3);
  late.press(1, 0.3);
  assert.deepEqual([late.me.heading, late.s.facing], [3, 3], 'up is west');
}
// ... and not while it is still on its way to an opening to one side
{
  const r = rig('lookblocks', 1, 11, 9);
  for (const y of [6, 8]) for (const x of [10, 12]) assert.equal(tileAt(r.w, x, y), HARD);
  for (const x of [10, 9, 8]) r.w.tiles[8 * r.w.w + x] = HARD;
  r.press(3, 0.3); // west along the row, looking north
  r.press(1, 1.6); // then north: shut until x = 7
  assert.ok(r.me.y < 9 && Math.round(r.me.x) === 7, 'ran on west to the way north');
  assert.equal(r.s.facing, 1, 'and the view never went west');
}

// Drag + smart (nearest enemy): the view faces them, the robot goes on the way it was sent, a new press is from there
{
  const r = rig('lookrival', 1, 7, 9);
  const foe = r.w.players[1];
  Object.assign(foe, { alive: true, x: 7, y: 1 });
  r.press(1, 0.5);
  close(r.view, 0, 0.5);
  Object.assign(foe, { x: 13, y: 7 });
  r.press(1, 0.1);
  Object.assign(foe, { x: 13, y: 7 });
  r.wait(0.9);
  assert.deepEqual([r.s.facing, r.me.heading], [4, 1], 'facing them, still walking north');
  r.press(1, 0.7, true);
  assert.equal(r.me.heading, 4, 'pressed again, up is toward them');
  // a throw goes the way you look
  const t = rig('lookrival', 1, 7, 7);
  Object.assign(t.w.players[1], { alive: true, x: 12, y: 7 });
  Object.assign(t.me, { canGrab: true });
  t.wait(1);
  t.wait(1 / 60, { a: true });
  t.wait(0.05);
  t.wait(1 / 60, { b: true });
  t.wait(0.1);
  assert.ok(t.me.carrying, 'holding the bomb');
  t.wait(1 / 60, { b: true });
  assert.equal(t.w.bombs[0].flyDir, 4);
  // nobody to face: as the two blocks
  const alone = rig('lookrival', 1, 7, 5);
  alone.press(3, 1.6);
  assert.equal(alone.s.facing, 3);
}

// All three: dragging the arena looks as Drag to look, and the view is yours while the finger is there
for (const style of MIXES) {
  const r = rig(style, 1, 9, 5);
  if (style === 'lookrival') Object.assign(r.w.players[1], { alive: true, x: 9, y: 1 });
  r.drag(40, 0.3, false);
  close(r.view, 40, 0.01);
  r.wait(3);
  close(r.view, 40, 0.01, `${style}, a finger held still:`);
  r.press(3, 1.5);
  close(r.view, 40, 0.01, `${style}, walking meanwhile:`);
  assert.equal(r.me.heading, 3, 'left is a step to the side');
  r.press(0, 0.1);
  r.s.grab(false);
  r.wait(1.1);
  if (style === 'looksmart') close(r.view, -90, 2, 'let go: round to where the robot went');
  else close(r.view, 0, 3, 'let go: square again');
}
// ... up walks where you look, as you drag; the other ways carry on as they were sent
for (const style of MIXES) {
  const r = rig(style, 1, 7, 9);
  r.press(1, 0.3);
  r.drag(-95, 0.4);
  r.wait(0.5);
  assert.deepEqual([r.me.heading, r.s.facing], [3, 3], `${style}: up goes round with the view`);
  const side = rig(style, 1, 9, 5);
  side.drag(0, 0.1, false); // (the finger down first, so Drag + smart does not turn with it)
  side.press(4, 0.3);
  side.drag(95, 0.4);
  side.wait(0.3);
  assert.deepEqual([side.me.heading, side.s.facing], [4, 4], `${style}: right carries on east`);
  assert.deepEqual([...new Set(side.asked.filter(Boolean))], [4]);
}
// ... facing an enemy, a look made by hand is left alone a while, then the view goes back to them
{
  const r = rig('lookrival', 1, 7, 7);
  Object.assign(r.w.players[1], { alive: true, x: 7, y: 2 });
  r.wait(0.5);
  r.drag(95, 0.3);
  r.wait(1);
  assert.equal(r.s.facing, 4);
  r.wait(1);
  assert.equal(r.s.facing, 1);
  close(r.view, 0, 3);
}
// ... a double tap on the pad turns round; Q and E a quarter. Down twice turns round only where Smart's corners are
for (const style of MIXES) {
  const r = rig(style, 1, 7, 5);
  r.s.turnRound = true;
  r.wait(0.3);
  assert.equal(r.s.facing, 2, style);
  r.s.turn(1, 0.3);
  assert.equal(r.s.facing, 3);
  const twice = rig(style, 1, 7, 3);
  twice.press(2, 0.1);
  twice.press(0, 0.05);
  twice.press(2, 0.4);
  assert.equal(twice.s.facing, style === 'looksmart' ? 2 : 1);
  assert.equal(twice.me.moving, style !== 'looksmart', 'the others are still backing away');
}
// ... a second swipe the same way, from a resting thumb, is a new press: left and left again goes round the block
{
  const r = rig('looksmart', 1, 7, 5);
  r.press(3, 0.5);
  assert.equal(r.me.heading, 3);
  r.press(3, 1, true);
  assert.deepEqual([r.me.heading, r.s.facing], [2, 2]);
}
// ... the scrambler: the robot goes the other way, and the view goes with the robot
for (const style of MIXES) {
  const r = rig(style, 1, 7, 5);
  r.me.scrambleTicks = 600;
  r.press(3, 1.6);
  assert.deepEqual([r.me.heading, r.s.facing], [4, 4], style);
  const shut = rig(style, 1, 7, 4); // a corridor
  shut.me.scrambleTicks = 600;
  shut.press(3, 0.15);
  if (style !== 'lookrival') close(Math.sign(shut.view), 1, 0, 'round by way of the other side:');
}
// ... out of the round, or flying the plane: the pad as it is, and nothing left over for afterwards
for (const style of MIXES) {
  const r = rig(style, 1, 7, 5);
  r.press(3, 0.2);
  r.me.flying = 30;
  assert.equal(r.s.read({ dir: 2, a: true, b: false }, r.me, 5, r.w).dir, 2);
  r.me.flying = 0;
  assert.equal(r.s.read({ dir: 0, a: false, b: false }, r.me, 5.1, r.w).dir, 0);
}

// The pad's first reading of a swipe put right: the view does not stay turned for a way that was never meant
{
  const clock = { now: 1000 };
  const real = Object.getOwnPropertyDescriptor(performance, 'now');
  Object.defineProperty(performance, 'now', { value: () => clock.now, configurable: true });
  const input = new Input();
  const on: Record<string, (e: unknown) => void> = {};
  const zone = { addEventListener: (type: string, f: (e: unknown) => void) => (on[type] = f), classList: { add() {}, remove() {} }, setPointerCapture() {} };
  input.attachDpad(zone as unknown as HTMLElement, { dataset: {} } as unknown as HTMLElement);
  const at = (x: number, y: number) => ({ pointerId: 1, clientX: x, clientY: y, preventDefault() {} });
  const r = rig('looksmart', 1, 7, 5);
  const tick = (): PlayerInput => {
    clock.now += 1000 / 60;
    const raw = input.state();
    Object.assign(r.s, { swipe: input.padSwipe(), strokes: input.pad.strokes, bends: input.pad.bends });
    const out = r.s.read(raw, r.me, clock.now / 1000, r.w);
    step(r.w, [out]);
    r.s.angle(clock.now / 1000);
    return out;
  };
  on.pointerdown(at(100, 100));
  on.pointermove(at(85, 99));
  assert.equal(tick().dir, 3, 'read as left from its first 15 px');
  tick();
  assert.equal(r.s.facing, 3);
  on.pointermove(at(86, 74));
  assert.equal(tick().dir, 1, 'then as up: north, where you were looking');
  assert.equal(r.s.facing, 1);
  for (let i = 0; i < 40; i++) tick();
  assert.deepEqual([r.me.heading, r.s.facing], [1, 1]);
  if (real) Object.defineProperty(performance, 'now', real);
  else delete (performance as { now?: unknown }).now;
}

// Presses, drags and turns at random, on every kind of floor: the robot only ever changes its way when a hand does
// something, the view always ends square to the blocks, and nothing is ever not a number
{
  let seed = 7;
  const rnd = (): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return seed / 2 ** 32;
  };
  for (const style of MIXES) for (const floor of [{}, { ice: true }, { belts: true }, { dark: true }]) {
    const r = rig(style, 2, 1, 1, { softDensity: 0.5, ...floor });
    for (const p of r.w.players) p.alive = true;
    for (let i = 0; i < 160; i++) {
      const roll = rnd();
      for (const p of r.w.players.slice(1)) if (rnd() < 0.1) Object.assign(p, { x: 1 + Math.floor(rnd() * 13), y: 1 + Math.floor(rnd() * 11) });
      if (rnd() < 0.05) r.me.scrambleTicks = 60;
      const before = r.asked.length;
      if (roll < 0.6) r.press(Math.floor(rnd() * 5) as Dir, rnd() * 0.9);
      else if (roll < 0.8) r.drag((rnd() - 0.5) * 240, 0.05 + rnd() * 0.4, rnd() < 0.8);
      else if (roll < 0.9) r.s.grab(false);
      else r.s.turn(rnd() < 0.5 ? 1 : -1, 0);
      r.wait(rnd() * 0.5);
      assert.ok(Number.isFinite(r.view));
      // within one press the way asked changes at most once by itself: the turn on the spot, then off that way
      if (roll < 0.6) {
        const ways = r.asked.slice(before).filter((d, k, all) => d && d !== all[k - 1]);
        assert.ok(ways.length <= 2, `${style}: ${ways} from one press`);
      }
    }
    r.s.grab(false);
    for (const p of r.w.players.slice(1)) p.alive = false;
    r.press(0, 3);
    close(r.view / 90, Math.round(r.view / 90), 0.01, 'square to the blocks in the end:');
    assert.equal(WAYS[((Math.round(r.view / 90) % 4) + 4) % 4], r.s.facing);
  }
}

console.log('drag to look mixes passed');
