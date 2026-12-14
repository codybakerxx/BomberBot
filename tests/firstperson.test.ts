/** The camera is a client of the game. No DOM, GL or clocks needed for these checks. */
import assert from 'node:assert/strict';
import { fallHeight, Follow, ink, opening, seesHead, Steering } from '../src/firstperson';
import { HEAD_TOP, robotMesh } from '../src/robot3d';
import { defaultPad } from '../src/bindings';
import { aimOf, PadReader } from '../src/input';
import { BACK, createWorld, DX, DY, FALL_TICKS, HARD, SOFT, step, type Dir, type PlayerInput } from '../src/sim';
import { packInput, unpackInput, worldHash } from '../src/net';
import { defaultPrefs, readPrefs } from '../src/setup';

const arena = () => createWorld({ seed: 3, players: [{ colorId: 'gold' }, { colorId: 'blue' }], softDensity: 0, roundTicks: 0 });
const press = (dir: Dir, a = false, b = false): PlayerInput => ({ dir, a, b });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} differs from ${b}`);

// The dimensions seen by the depth buffer must match the sight line used by names and arrows.
{
  const { vertices, indices } = robotMesh();
  const stride = 9;
  const count = vertices.length / stride;
  assert.ok(Number.isInteger(count) && count > 0 && count < 65536);
  assert.ok(indices.length > 0 && indices.length % 3 === 0);
  for (const index of indices) assert.ok(index < count);
  assert.ok(vertices.every(Number.isFinite));
  let foot = Infinity, helmet = -Infinity;
  for (let i = 0; i < vertices.length; i += stride) {
    const [x, y, z, nx, ny, nz, material, joint] = vertices.subarray(i, i + stride);
    near(Math.hypot(nx, ny, nz), 1);
    assert.ok(Math.hypot(x, y) * HEAD_TOP / 1000 < 0.5);
    if (material === 4) helmet = Math.max(helmet, z * HEAD_TOP / 1000);
    if (Math.abs(joint) === 3) foot = Math.min(foot, z);
  }
  assert.equal(foot, 0);
  assert.ok(helmet > 1 && Math.abs(helmet - HEAD_TOP) < 0.001);
}

{
  const d = defaultPrefs();
  assert.deepEqual(readPrefs({}), d);
  assert.deepEqual([d.firstPerson, d.fpStyle, d.eyeHeight, d.fov, d.turnSpeed, d.miniMap, d.rivalArrows], [false, 'follow', 104, 75, 100, false, true]);
  const saved = { ...d, firstPerson: true, fpStyle: 'swipe' as const, miniMap: true, rivalArrows: false, turnSpeed: 150, fov: 118, eyeHeight: 95, chase: true, chaseBack: 220, lanePull: 4 };
  assert.deepEqual(readPrefs(JSON.parse(JSON.stringify(saved))), saved);
  const bad = readPrefs({ firstPerson: 'true', fpStyle: 'fly', eyeHeight: -10, fov: 170, turnSpeed: 0, chase: 1, chaseBack: 9999, lanePull: 99 });
  assert.deepEqual([bad.firstPerson, bad.fpStyle, bad.eyeHeight, bad.fov, bad.turnSpeed, bad.chase, bad.chaseBack, bad.lanePull], [false, "follow", 85, 130, 50, false, 320, 8]);
  assert.deepEqual([d.chase, d.chaseBack, d.lanePull], [false, 160, 0]);
}

assert.equal(ink('#ffcc42'), 0xffcc42);
assert.equal(ink('rgb(210,41,31)'), 0xd2291f);

// The camera eases frame by frame, so run it at 60 frames a second up to a time.
/** the map direction a camera angle in degrees looks down (0 north, clockwise) */
const CARDINAL_OF = (d: number): Dir => ([1, 4, 2, 3] as Dir[])[(((Math.round(d / 90)) % 4) + 4) % 4];
const run = (s: Steering, from: number, to: number, speed = 100) => {
  let a = s.angle(from, speed);
  for (let t = from + 1 / 60; t <= to + 1e-9; t += 1 / 60) a = s.angle(t, speed);
  return a;
};

// Use a real controller reader with a made-up left stick, D-pad and action buttons (the first version's tank turns).
{
  const pad = new PadReader(0);
  const s = new Steering(), p = arena().players[0];
  s.style = 'tank';
  s.reset(1);
  const input = (x: number, y: number, button = -1, rx = 0) => {
    const buttons = Array.from({ length: 16 }, (_, i) => ({ pressed: i === button, value: +(i === button) }));
    pad.read({ axes: [x, y, rx, 0], buttons } as unknown as Gamepad, defaultPad());
    return s.read(pad.state(), p, 1);
  };
  assert.deepEqual(input(0.9, 0), press(0));
  assert.equal(s.facing, 4);
  assert.deepEqual(input(0, -1, 0), press(4, true));
  assert.deepEqual(input(0, 0, 14), press(0));
  assert.equal(s.facing, 1);
  assert.deepEqual(input(0, 0, 1), press(0, false, true));
  input(0, 0, -1, -0.8);
  assert.equal(pad.rx, -0.8); // the right stick, for looking round
}

// Tank turns: up walks on, left and right a quarter turn each, down turns round; the camera eases after.
for (const start of [1, 4, 2, 3] as Dir[]) {
  const w = arena(), p = w.players[0], before = worldHash(w);
  const s = new Steering();
  s.style = 'tank';
  s.reset(start);
  const read = (dir: Dir) => s.read(press(dir), p, 0);
  assert.equal(read(1).dir, start);
  const a = s.angle(0);
  assert.deepEqual(read(4), press(0));
  near(s.angle(0), a);
  const mid = s.angle(0.05) - a;
  assert.ok(mid > 0.3 && mid < Math.PI / 2, `part way round after 0.05 s (${mid})`);
  for (let i = 0; i < 50; i++) assert.equal(read(4).dir, 0); // no spin on a held stick
  assert.ok(Math.abs(run(s, 0.05, 1) - (a + Math.PI / 2)) < 1e-4);
  assert.equal(DX[s.facing] + DY[start], 0);
  assert.equal(DY[s.facing], DX[start]);
  assert.equal(read(1).dir, s.facing);
  assert.equal(read(3).dir, 0);
  assert.equal(s.facing, start);
  assert.equal(read(2).dir, 0);
  assert.equal(read(1).dir, BACK[start]);
  assert.equal(worldHash(w), before);
}

{
  const w = arena(), p = w.players[0], s = new Steering();
  s.style = 'tank';
  s.reset(1);
  s.angle(0);
  s.read(press(3), p, 0);
  const fast = s.angle(0.05, 200), slow = new Steering();
  slow.style = 'tank';
  slow.reset(1);
  slow.angle(0);
  slow.read(press(3), p, 0);
  assert.ok(fast < slow.angle(0.05, 50), 'Turn speed: a faster camera is further round');
  p.flying = 1;
  const aim = { ...press(3, true), aim: 16 };
  assert.deepEqual(s.read(aim, p, 1), aim);
  p.flying = 0;
  p.alive = false;
  assert.deepEqual(s.read(press(4, true), p, 2), press(4, true));
}

// Turn as you walk (the owner's design, 13 December 2026): left and right turn on the spot, smoothly and steadily
// while held, and never walk; up walks the way you look, down backs up still looking ahead; a diagonal does both.
// Let go of a turn and it coasts to a stop wherever it is.
{
  const p = arena().players[0], s = new Steering();
  s.reset(1); // looking north
  s.angle(0);
  const deg = (a: number) => (a * 180) / Math.PI;
  let t = 0, walk = 0;
  const steps: number[] = [];
  const hold = (inp: PlayerInput, until: number) => {
    let prev = deg(s.angle(t));
    for (; t < until - 1e-9; ) {
      t += 1 / 60;
      walk = s.read(inp, p, t).dir;
      const now = deg(s.angle(t));
      steps.push(now - prev);
      prev = now;
    }
    return prev;
  };
  assert.equal(s.read(press(1), p, 0).dir, 1); // up: ahead
  assert.equal(s.read(press(2), p, 0).dir, 2); // down: back, still looking north
  assert.equal(s.facing, 1);
  let a = hold(press(4), 0.3);
  assert.equal(walk, 0); // right: turns, no step
  assert.ok(steps[0] > 0 && steps[0] < steps[steps.length - 1], 'eases into the turn');
  assert.ok(a > 20 && a < 90, `turning (${a}°)`);
  steps.length = 0;
  a = hold(press(4), 1.2);
  const most = Math.max(...steps), least = Math.min(...steps);
  assert.ok(least > most * 0.97, `a steady turn, never slowing at a mark (${least} to ${most} a frame)`);
  assert.ok(a > 135, `still turning, held (${a}°)`);
  assert.equal(walk, 0);
  // let go: it coasts a little further and stops there, not on any mark
  const before = a;
  steps.length = 0;
  a = hold(press(0), 3);
  assert.ok(a > before && a < before + 25, `coasts to a stop (${before}° to ${a}°)`);
  assert.ok(steps.every((d, i) => i === 0 || d <= steps[i - 1] + 1e-9), 'slowing all the way');
  assert.ok(Math.abs(steps[steps.length - 1]) < 1e-6, 'and stopped');
  const ahead = CARDINAL_OF(a);
  assert.equal(s.read(press(1), p, t).dir, ahead); // up: the lane nearest where you look
  assert.equal(s.read(press(2), p, t).dir, BACK[ahead]); // down: backs up, no turning round
  const still = deg(s.angle(t));
  a = hold(press(2), t + 0.5);
  // (backing up with no turn held only squares the view up with the lane, 14 December 2026: no spinning)
  const laneAt = [1, 4, 2, 3].indexOf(ahead) * 90 + Math.round((still - [1, 4, 2, 3].indexOf(ahead) * 90) / 360) * 360;
  assert.ok(Math.abs(a - laneAt) <= Math.abs(still - laneAt) + 1e-9 && Math.abs(a - still) < 46, `down does not turn, only squares up (${still}° to ${a}°)`);
  // a slant (a swipe up and to the left, two keys, a stick) walks and turns at once
  const look = deg(s.angle(t));
  const upLeft = { ...press(1), aim: aimOf(-1, -1) };
  a = hold(upLeft, t + 0.4);
  assert.equal(walk, CARDINAL_OF(a));
  assert.ok(a < look - 15, `turned left while walking (${look}° to ${a}°)`);
  // a plain sideways swipe, a little off level, only turns
  const flatRight = { ...press(4), aim: aimOf(1, -0.2) };
  assert.equal(s.read(flatRight, p, t).dir, 0);
  // a faster Turn speed turns further in the same time
  const slow = new Steering(), quick = new Steering();
  for (const [st, sp] of [[slow, 100], [quick, 200]] as const) {
    st.reset(1);
    st.angle(0, sp);
    for (let f = 1; f <= 15; f++) { st.read(press(4), p, f / 60); st.angle(f / 60, sp); }
  }
  assert.ok(quick.angle(0.25, 200) > slow.angle(0.25, 100) + 0.2, 'Turn speed counts');
}

// Turn as you walk read as a joystick (the owner's report, 14 December 2026: twirling when he didn't mean to).
// The thumb counts from where it came down: back near there does nothing, a drift while walking does not turn,
// and a turn is only as quick as the thumb is far to the side.
{
  const p = arena().players[0], s = new Steering();
  s.reset(1);
  s.angle(0);
  let t = 0;
  const hold = (joy: [number, number] | null, seconds: number) => {
    let walk: Dir = 0;
    s.joy = joy;
    for (const until = t + seconds; t < until - 1e-9; ) {
      t += 1 / 60;
      walk = s.read(press(joy ? 1 : 0), p, t).dir;
      s.angle(t);
    }
    return walk;
  };
  // a thumb resting near where it came down: nothing at all
  assert.equal(hold([0.15, 0.1], 1), 0);
  assert.ok(Math.abs(s.angle(t)) < 1e-9, 'resting thumb: no turn');
  // walking up with the thumb drifting a little to the side: walks, never turns
  assert.equal(hold([0.22, -0.9], 1), 1);
  assert.ok(Math.abs(s.angle(t)) < 1e-6, 'drift while walking: no turn');
  // a little to the side turns slowly, all the way to the side quickly
  let a0 = s.angle(t);
  assert.equal(hold([0.55, 0], 1), 0);
  const slow = s.angle(t) - a0;
  hold(null, 1);
  a0 = s.angle(t);
  hold([1, 0], 1);
  const quick = s.angle(t) - a0;
  assert.ok(slow > 0.1 && quick > slow * 2, `turn as fast as the thumb is far (${slow.toFixed(2)} then ${quick.toFixed(2)})`);
  // brought back to the middle: the turn coasts out at once, and stays out
  hold([0.1, 0], 0.4);
  const stopped = s.angle(t);
  hold([0.1, 0], 1);
  assert.ok(Math.abs(s.angle(t) - stopped) < 0.01, 'back in the middle: stopped');
  // walking: clearly up starts it, and it keeps going a little short of that
  hold(null, 0.1);
  assert.equal(hold([0, -0.4], 0.1), 0);
  assert.notEqual(hold([0, -0.6], 0.1), 0);
  assert.notEqual(hold([0, -0.35], 0.1), 0);
  assert.equal(hold([0, -0.2], 0.1), 0);
  // walking straight on squares the view up with the lane being walked
  hold(null, 0.1);
  s.look(0.3, t);
  const off = s.angle(t);
  hold([0, -1], 3);
  const laneAt = Math.round(off / (Math.PI / 2)) * (Math.PI / 2);
  assert.ok(Math.abs(s.angle(t) - laneAt) < Math.abs(off - laneAt) * 0.1, `squares up (${off.toFixed(2)} to ${s.angle(t).toFixed(3)})`);
  // Zones too: a thumb near the middle is in no zone
  s.setStyle('zones');
  assert.equal(hold([0.2, -0.1], 0.5), 0);
  assert.equal(hold([0, -0.8], 0.2), s.facing);
}

// Lane pull (the owner's ask, 14 December 2026): Turn as you walk with a subtle pull to the four lanes, in variations.
{
  const p = arena().players[0];
  /** from looking north, hold right for a time, let go, wait: where the view ends up and the biggest change of speed in a frame */
  const turn = (pull: number, hold: number, opens: ((d: number) => boolean) | null = null) => {
    const s = new Steering();
    s.setStyle('follow');
    s.reset(1);
    s.pull = pull;
    s.opens = opens;
    s.angle(0);
    let t = 0, prev = 0, v0 = 0, jerk = 0;
    for (let f = 0; f < 150; f++) {
      t += 1 / 60;
      s.joy = t <= hold ? [1, 0] : null;
      s.read(press(0), p, t);
      const a = (s.angle(t) * 180) / Math.PI, v = (a - prev) * 60;
      if (f > 1) jerk = Math.max(jerk, Math.abs(v - v0));
      v0 = v;
      prev = a;
    }
    return { end: prev, jerk, facing: s.facing };
  };
  const off = turn(0, 0.3);
  assert.ok(off.end > 40 && off.end < 70, `no pull: stops where let go (${off.end}°)`);
  // Settle: near a lane it glides in, far from one it stays
  assert.ok(Math.abs(turn(1, 0.12).end) < 0.5, 'settle: back into the lane just left');
  assert.ok(Math.abs(turn(1, 0.3).end - off.end) < 0.5, 'settle: far from a lane, it stays');
  assert.ok(Math.abs(turn(1, 0.45).end - 90) < 0.5);
  // Finish the turn: on into the next lane, unless only just started
  assert.ok(Math.abs(turn(2, 0.3).end - 90) < 0.5, 'finish: carries on to the next lane');
  assert.equal(turn(2, 0.3).facing, 4);
  assert.ok(Math.abs(turn(2, 0.1).end) < 0.5, 'finish: back when only just started');
  // Smart magnet: finishes into an open way, never into a wall (then back to the way it came from)
  assert.ok(Math.abs(turn(7, 0.3, () => true).end - 90) < 0.5, 'smart: on into an open way');
  assert.ok(Math.abs(turn(7, 0.3, d => d !== 4).end) < 0.5, 'smart: east walled, back to north');
  assert.ok(Math.abs(turn(7, 0.3, d => d === 2).end - turn(0, 0.3).end) < 15, 'smart: both walled, it stays near where let go');
  // Catch: no stickiness leaving a lane, so a turn through two lanes is quicker than Magnet + finish, and it ends in a lane
  {
    const lanes = (k: number, hold: number) => turn(k, hold).end / 90;
    assert.ok(Math.abs(lanes(8, 0.3) - 1) < 0.01 && Math.abs(lanes(8, 0.12)) < 0.01, 'catch: ends in a lane');
    assert.ok(turn(8, 0.4).end > turn(5, 0.4).end - 0.5, 'catch: starts no slower than Magnet + finish');
  }
  // the magnets slow a turn near a lane, the firm one more
  assert.ok(turn(3, 0.3).end < off.end - 2 && turn(4, 0.3).end < turn(3, 0.3).end - 2, 'magnets slow the turn off a lane');
  // every pull but the notch is as smooth as the plain turn: no sudden change of speed
  for (const k of [0, 1, 2, 3, 4, 5, 7, 8]) for (const hold of [0.1, 0.3, 0.45, 0.7]) {
    const r = turn(k, hold);
    assert.ok(r.jerk < 70, `pull ${k}, held ${hold} s: smooth (${r.jerk.toFixed(0)}°/s in a frame)`);
  }
  // the notch stops at each lane for a moment, then carries on
  const notch = turn(6, 1.2);
  assert.ok(Math.abs(notch.end - Math.round(notch.end / 90) * 90) < 0.5 && notch.end >= 180, `notch (${notch.end}°)`);
  assert.ok(notch.end < turn(0, 1.2).end, 'the notches cost a little time');
}

// Snap turns (the owner's ask, 14 December 2026): snap the way you mean to go, down spins round.
{
  const p = arena().players[0];
  const deg = (a: number) => (a * 180) / Math.PI;
  const thumb = (x: number, y: number): [number, number] => [x, y];
  /** from a fresh start looking north, hold the joystick for a time, then let go: what it walked, and the view */
  const play = (style: 'snap' | 'corner', script: [[number, number] | null, number][]) => {
    const s = new Steering();
    s.setStyle(style);
    s.reset(1);
    s.angle(0);
    const walks: Dir[] = [];
    let t = 0;
    for (const [joy, seconds] of script) {
      s.joy = joy;
      for (let f = 0; f < Math.round(seconds * 60); f++) {
        t += 1 / 60;
        walks.push(s.read(press(0), p, t).dir);
        s.angle(t);
      }
    }
    for (let f = 0; f < 60; f++) s.angle((t += 1 / 60));
    return { walks, view: deg(s.angle(t + 1 / 60)), s };
  };
  // a quick flick right: a quarter turn, no step
  {
    const r = play('snap', [[thumb(1, 0), 0.1], [null, 0.2]]);
    assert.ok(Math.abs(r.view - 90) < 1, `turned right (${r.view}°)`);
    assert.ok(r.walks.every((d) => d === 0), 'a flick does not walk');
    assert.equal(r.s.facing, 4);
  }
  // held right: turns, then walks east; a thumb resting on the border does not turn again
  {
    const r = play('snap', [[thumb(1, 0), 0.6], [thumb(0.72, -0.69), 0.4]]);
    assert.ok(Math.abs(r.view - 90) < 1, `one quarter turn (${r.view}°)`);
    assert.equal(r.walks[5], 0);
    assert.equal(r.walks[30], 4, 'held on, walks the new way');
  }
  // down spins round
  {
    const r = play('snap', [[thumb(0, 1), 0.1], [null, 0.1]]);
    assert.ok(Math.abs(Math.abs(r.view) - 180) < 1, `turned round (${r.view}°)`);
    assert.equal(r.s.facing, 2);
  }
  // up walks ahead at once; the dead middle does nothing
  {
    const r = play('snap', [[thumb(0, -1), 0.1], [thumb(0.1, 0.1), 0.2]]);
    assert.equal(r.walks[0], 1);
    assert.equal(r.walks[r.walks.length - 1], 0);
    assert.ok(Math.abs(r.view) < 1);
  }
  // Corner steering: a side alone turns on the spot, down turns round, up walks
  {
    const r = play('corner', [[thumb(-1, 0), 0.4]]);
    assert.ok(Math.abs(r.view + 90) < 1, `turned left (${r.view}°)`);
    assert.ok(r.walks.every((d) => d === 0));
    assert.equal(play('corner', [[thumb(0, 1), 0.1]]).s.facing, 2);
    assert.equal(play('corner', [[thumb(0, -1), 0.1]]).walks[0], 1);
  }
  // Corner steering in the rules: running east along the top row and leaning right takes the next opening down,
  // the view follows round the corner, and still leaning, it does not turn again at the next one
  {
    const w = arena();
    const me = w.players[0];
    const s = new Steering();
    s.setStyle('corner');
    s.reset(4);
    let t = 0;
    const lean: [number, number] = [0.7, -0.7];
    const tick = (joy: [number, number] | null) => {
      t += 1 / 60;
      s.joy = joy;
      step(w, [s.read(press(0), me, t)]);
      s.angle(t);
    };
    for (let i = 0; i < 10; i++) tick([0, -1]);
    assert.equal(me.heading, 4);
    for (let i = 0; i < 240 && (me.heading as Dir) !== 2; i++) tick(lean);
    assert.equal(me.heading, 2, 'took the opening on the right');
    assert.equal(Math.round(me.x) % 2, 1, 'down an open column');
    tick(lean);
    assert.equal(s.facing, 2, 'the view turned with it');
    const x = me.x;
    for (let i = 0; i < 120; i++) tick(lean);
    assert.equal(me.x, x, 'one lean, one corner');
    assert.ok(me.y > 2);
  }
}

// Zones (the owner's ask, 13 December 2026): Turn as you walk, but the pad is a joystick in eight zones of 45°.
{
  const p = arena().players[0];
  const deg = (a: number) => (a * 180) / Math.PI;
  /** an input pointing this many degrees clockwise from straight up the screen */
  const point = (degrees: number, dir: Dir = 1): PlayerInput => {
    const r = (degrees * Math.PI) / 180;
    return { ...press(dir), aim: aimOf(Math.sin(r), -Math.cos(r)) };
  };
  /** hold an input for a time from a fresh start looking north: what it walked, and how far the camera turned */
  const held = (inp: PlayerInput, seconds = 0.5, speed = 100) => {
    const s = new Steering();
    s.setStyle('zones');
    s.reset(1);
    s.angle(0, speed);
    let walk: Dir = 0;
    const steps: number[] = [];
    let prev = 0;
    for (let f = 1; f <= Math.round(seconds * 60); f++) {
      walk = s.read(inp, p, f / 60).dir;
      const now = deg(s.angle(f / 60, speed));
      steps.push(now - prev);
      prev = now;
    }
    return { walk, turned: prev, steps, s };
  };
  // each zone, from the thumb pointing at its middle: what it walks (north is ahead) and which way it turns
  const zones: [number, Dir, number][] = [
    [0, 1, 0], [45, 1, 1], [90, 0, 1], [135, 2, 1], [180, 2, 0], [225, 2, -1], [270, 0, -1], [315, 1, -1],
  ];
  const full = held(point(90)).turned;
  for (const [at, walk, turn] of zones) {
    const r = held(point(at), 0.25); // (a short hold: the camera has not yet turned into the next lane)
    assert.equal(r.walk, walk, `the zone at ${at}° walks ${walk}`);
    assert.equal(Math.sign(Math.round(r.turned)), turn, `the zone at ${at}° turns ${turn} (${r.turned}°)`);
  }
  // left and right turn on the spot for as long as they are held, smoothly: easing in, then steady, no marks
  {
    const r = held(point(90), 1.2);
    assert.equal(r.walk, 0);
    assert.ok(r.steps[0] > 0 && r.steps[0] < r.steps[20], 'eases into the turn');
    const steady = r.steps.slice(30);
    assert.ok(Math.min(...steady) > Math.max(...steady) * 0.97, 'a steady turn, never slowing at a mark');
    assert.ok(r.turned > 135, `still turning, held (${r.turned}°)`);
  }
  // a slant turns more gently than a plain left or right, and walks the lane nearest the view as it comes round
  {
    const r = held(point(45));
    assert.ok(r.turned > full * 0.4 && r.turned < full * 0.8, `a gentler turn (${r.turned}° against ${full}°)`);
    const long = held(point(45), 1.5);
    assert.equal(long.walk, CARDINAL_OF(long.turned));
    assert.notEqual(long.walk, 1); // it has come round into another lane
  }
  // back backs up without turning round; back and to a side backs up as the camera turns to that side
  assert.equal(held(point(180)).turned, 0);
  assert.equal(held(point(180)).s.facing, 1);
  // the dead middle: nothing held walks nowhere and turns nowhere, and a turn let go coasts to a stop
  {
    assert.deepEqual([held(press(0)).walk, held(press(0)).turned], [0, 0]);
    const { s } = held(point(90), 0.5);
    const before = deg(s.angle(0.5));
    let a = before, last = before, t = 0.5;
    for (let f = 0; f < 120; f++) {
      t += 1 / 60;
      assert.equal(s.read(press(0), p, t).dir, 0);
      last = a;
      a = deg(s.angle(t));
    }
    assert.ok(a > before && a < before + 25, `coasts to a stop (${before}° to ${a}°)`);
    assert.ok(Math.abs(a - last) < 1e-6, 'and stopped');
    // and the next touch starts in whichever zone it points at, at once
    assert.equal(s.read(point(0), p, t + 0.01).dir, CARDINAL_OF(a));
  }
  // intent: a thumb just over a border stays in its zone; clearly inside the next one, held a moment, it changes
  {
    const s = new Steering();
    s.setStyle('zones');
    s.reset(1);
    s.angle(0);
    let t = 0;
    const hold = (inp: PlayerInput, seconds: number) => {
      let walk: Dir = 0;
      for (const until = t + seconds; t < until - 1e-9; ) {
        t += 1 / 60;
        walk = s.read(inp, p, t).dir;
        s.angle(t);
      }
      return walk;
    };
    assert.equal(hold(point(0), 0.1), 1); // ahead
    assert.equal(hold(point(28), 0.5), 1); // 5.5° past the border (at 22.5°): still ahead
    near(s.angle(t), 0); // and no turn
    assert.equal(s.read(point(34), p, t + 0.001).dir, 1); // 11.5° past it, but only just: not yet
    near(s.angle(t), 0);
    hold(point(34), 0.1); // held there: ahead and right
    assert.ok(s.angle(t) > 0, 'turning right now');
    const a = s.angle(t);
    // coming back, the same holds the other way: just short of the border still turns
    hold(point(17), 0.2);
    assert.ok(s.angle(t) > a + 0.1, 'still ahead and right, 5.5° back over the border');
    // a flick through other zones on the way does not set them off: right, for less than the hold, then ahead
    hold(point(0), 0.5); // ahead again, the turn coasted out
    const still = s.angle(t);
    assert.equal(s.read(point(90), p, t + 0.02).dir, CARDINAL_OF(deg(still)));
    assert.equal(s.read(point(0), p, t + 0.04).dir, CARDINAL_OF(deg(still)));
    hold(point(0), 0.3);
    // (walking ahead with no turn only squares the view up with the lane, 14 December 2026)
    const laneAt = Math.round(still / (Math.PI / 2)) * (Math.PI / 2);
    assert.ok(Math.abs(s.angle(t) - laneAt) <= Math.abs(still - laneAt) + 0.01, 'the flick turned nothing');
  }
  // keys and a D-pad point eight ways, each straight at a zone's middle; a pad with no aim counts as four
  {
    const keys = (vx: number, vy: number, dir: Dir): PlayerInput => ({ ...press(dir), aim: aimOf(vx, vy) });
    const eight: [PlayerInput, Dir, number][] = [
      [keys(0, -1, 1), 1, 0], [keys(1, -1, 1), 1, 1], [keys(1, 0, 4), 0, 1], [keys(1, 1, 2), 2, 1],
      [keys(0, 1, 2), 2, 0], [keys(-1, 1, 2), 2, -1], [keys(-1, 0, 3), 0, -1], [keys(-1, -1, 1), 1, -1],
      [press(1), 1, 0], [press(4), 0, 1], [press(2), 2, 0], [press(3), 0, -1],
    ];
    for (const [inp, walk, turn] of eight) {
      const r = held(inp, 0.25);
      assert.deepEqual([r.walk, Math.sign(Math.round(r.turned))], [walk, turn], `keys ${JSON.stringify(inp)}`);
    }
  }
  // a controller's stick, through the real reader: pushed up and a little right is still ahead; well over, the slant
  {
    const pad = new PadReader(0);
    const stick = (x: number, y: number) => {
      const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
      pad.read({ axes: [x, y, 0, 0], buttons } as unknown as Gamepad, defaultPad());
      return pad.state();
    };
    assert.deepEqual([held(stick(0.2, -1), 0.25).walk, held(stick(0.2, -1), 0.25).turned], [1, 0]);
    assert.ok(held(stick(0.8, -0.8), 0.25).turned > 5);
    assert.equal(held(stick(1, 0), 0.25).walk, 0);
    assert.equal(held(stick(0, 0), 0.25).turned, 0); // the stick at rest
  }
  // Turn speed counts, and the rules are never touched
  assert.ok(held(point(90), 0.25, 200).turned > held(point(90), 0.25, 100).turned + 10, 'Turn speed counts');
  {
    const w = arena(), before = worldHash(w), s = new Steering();
    s.setStyle('zones');
    s.reset(1);
    for (let f = 0; f < 60; f++) { s.read(point(f * 7), w.players[0], f / 60); s.angle(f / 60); }
    assert.equal(worldHash(w), before);
  }
}

// Drag to look: a drag turns the camera at once; past half way to the next lane, forward is that lane.
{
  const p = arena().players[0], s = new Steering();
  s.style = 'look';
  s.reset(1);
  s.angle(0);
  s.look(0.4, 0);
  near(s.angle(0), 0.4); // at once, not eased
  assert.equal(s.read(press(1), p, 0).dir, 1); // still north
  s.look(0.7, 0);
  assert.equal(s.facing, 4);
  assert.equal(s.read(press(1), p, 0).dir, 4);
  assert.equal(s.read(press(4), p, 0).dir, 2); // right steps sideways: south
  assert.equal(s.read(press(2), p, 0).dir, 3); // down backs up: west
  assert.ok(Math.abs(run(s, 0, 0.3) - 1.1) < 1e-6, 'held where the drag left it for a moment');
  assert.ok(Math.abs(run(s, 0.3, 3) - Math.PI / 2) < 1e-3, 'then eases into the lane');
  s.stick = 1; // the right stick looks too
  const before = s.angle(3);
  assert.ok(s.angle(3.05) > before);
}

// Swipe to turn: quarter turns from swipes; a swipe on the pad is not also a step.
{
  const p = arena().players[0], s = new Steering();
  s.style = 'swipe';
  s.reset(1);
  s.turn(1, 0);
  assert.equal(s.facing, 4);
  assert.equal(s.read(press(1), p, 0).dir, 4);
  s.swallow(4);
  assert.equal(s.read(press(4), p, 0).dir, 0); // the thumb that swiped: no step
  assert.equal(s.read(press(4), p, 0).dir, 0);
  assert.equal(s.read(press(1), p, 0).dir, 4); // a new direction walks
  assert.equal(s.read(press(4), p, 0).dir, 2); // and right is a step sideways again
  s.turn(2, 0);
  assert.equal(s.facing, 3);
}

// Map directions: exactly the pad's directions, the camera looking the way the robot faces.
{
  const w = arena(), p = w.players[0], s = new Steering();
  s.style = 'map';
  s.reset(1);
  for (const d of [1, 2, 3, 4, 0] as Dir[]) assert.equal(s.read(press(d), p, 0).dir, d);
  p.facing = 3;
  s.read(press(0), p, 0);
  assert.equal(s.facing, 3);
  assert.ok(Math.abs(run(s, 0, 2) + Math.PI / 2) < 1e-3, 'west, the short way round');
  s.turn(1, 2); // a glance, which eases back
  assert.equal(s.facing, 3);
  assert.ok(Math.abs(run(s, 2, 5) + Math.PI / 2) < 1e-3);
}

// A fresh B after a stationary turn must throw along the camera's lane, with ordinary network inputs.
for (const flipped of [true, false]) {
  const w = arena(), p = w.players[0], s = new Steering();
  s.style = 'tank';
  p.canGrab = true;
  p.scrambleTicks = flipped ? 60 : 0;
  s.reset(2);
  const play = (raw: PlayerInput) => {
    const input = s.read(raw, p, w.tick / 60);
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
  assert.ok(eye.x > 1 && eye.x <= 1.1 && eye.z > 1.04 && eye.z < 3.7);
  // a walk drawn on a quick screen (a tick every other frame) moves the eye evenly, every frame (14 December 2026)
  const walker = new Follow();
  walker.track(0, 0, 1, 1, 1);
  let at = 1;
  const moves: number[] = [];
  for (let f = 1, was = 1; f <= 12; f++) {
    if (f % 2 === 0) at += 0.06;
    walker.track(0, f / 120, at, 1, 1);
    if (f > 2) moves.push(walker.x - was);
    was = walker.x;
  }
  assert.ok(moves.every((m) => Math.abs(m - 0.03) < 1e-9), `even steps: ${moves.map((m) => m.toFixed(3))}`);
  eye.track(0, 0.02, 8, 1, 1.04);
  assert.equal(eye.x, 8);
  eye.track(1, 0.03, 8.5, 1, 1.04);
  assert.equal(eye.x, 8.5);
}
console.log('first person checks passed');
