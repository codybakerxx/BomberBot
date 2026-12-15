/** The camera is a client of the game. No DOM, GL or clocks needed for these checks. */
import assert from 'node:assert/strict';
import { cameraTilt, fallHeight, Follow, ink, movesAsTopDown, opening, seesHead, Steering } from '../src/firstperson';
import { HEAD_TOP, robotMesh } from '../src/robot3d';
import { defaultPad } from '../src/bindings';
import { aimOf, Input, PadReader, type PadSwipe } from '../src/input';
import { BACK, createWorld, DX, DY, FALL_TICKS, FLOOR, HARD, SOFT, step, tileAt, type Dir, type PlayerInput } from '../src/sim';
import { packInput, unpackInput, worldHash } from '../src/net';
import { CAMERA, defaultPrefs, FP_STYLE_IDS, FP_STYLE_NAMES, readPrefs } from '../src/setup';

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
  // Look down (the owner's ask, 15 December 2026): saved, read back, kept within 0° to 45°, 0° for a save from before it
  assert.equal(d.lookDown, 0);
  assert.equal(readPrefs(JSON.parse(JSON.stringify({ ...d, lookDown: 30 }))).lookDown, 30);
  assert.deepEqual([readPrefs({ lookDown: 99 }).lookDown, readPrefs({ lookDown: -8 }).lookDown, readPrefs({ lookDown: '20' }).lookDown, readPrefs({ lookDown: 12.6 }).lookDown], [45, 0, 0, 13]);
  const old = { ...d } as Partial<typeof d>;
  delete old.lookDown;
  assert.equal(readPrefs(JSON.parse(JSON.stringify(old))).lookDown, 0);
  assert.deepEqual([CAMERA.lookDown.min, CAMERA.lookDown.max, CAMERA.lookDown.normal], [0, 45, 0]);
  // Turn as you walk (smart) is listed right after (auto), and both move as top down
  assert.equal(FP_STYLE_IDS.indexOf('smart'), FP_STYLE_IDS.indexOf('auto') + 1);
  assert.equal(FP_STYLE_NAMES[FP_STYLE_IDS.indexOf('smart')], 'Turn as you walk (smart)');
  assert.equal(FP_STYLE_NAMES.length, FP_STYLE_IDS.length);
  assert.equal(readPrefs({ fpStyle: 'smart' }).fpStyle, 'smart');
  assert.deepEqual(FP_STYLE_IDS.filter(movesAsTopDown), ['auto', 'smart']);
}

// The view's tilt down: as before with Look down at 0°, Look down added on top, and never straight down.
{
  near(cameraTilt(1.04), 0.22);
  near(cameraTilt(2.04), 0.22 + 0.235);
  near(cameraTilt(1.04, 0), cameraTilt(1.04));
  near(cameraTilt(1.04, 30), 0.22 + Math.PI / 6);
  for (const z of [0.85, 1.04, 2, 3.7, 5.2]) {
    let was = -Infinity;
    for (let down = 0; down <= 45; down += 5) {
      const tilt = cameraTilt(z, down);
      assert.ok(tilt >= was && tilt < Math.PI / 2 - 0.1, `tilt ${tilt} at height ${z}, ${down}° down`);
      was = tilt;
    }
  }
  // tilted, a name's place on the screen is worked out from the same tilt as the picture (FirstPerson.visor): a
  // head straight ahead at eye level is above the middle by the tilt, and one under the crosshair is in the middle
  const tilt = cameraTilt(1.04, 35), st = Math.sin(tilt), ct = Math.cos(tilt);
  const screen = (ahead: number, up: number) => { const depth = ahead * ct - up * st; return [depth, (ahead * st + up * ct) / depth]; };
  near(screen(3, 0)[1], Math.tan(tilt));
  const [depth, y] = screen(Math.cos(tilt) * 2, -Math.sin(tilt) * 2);
  near(depth, 2);
  near(y, 0);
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

// Use a real controller reader with a made-up left stick, D-pad and action buttons (Turn as you walk (auto): standing,
// a side turns a quarter turn on the spot).
{
  const pad = new PadReader(0);
  const s = new Steering(), p = arena().players[0];
  s.style = 'auto';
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

{
  const w = arena(), p = w.players[0], s = new Steering();
  s.style = 'auto';
  s.reset(1);
  s.angle(0);
  s.read(press(3), p, 0);
  const fast = s.angle(0.05, 200), slow = new Steering();
  slow.style = 'auto';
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

// Turn as you walk (auto), the owner's ask (15 December 2026): moves as top down, and the view turns for you.
{
  const setup = (facing: Dir) => {
    const w = arena(), me = w.players[0], s = new Steering();
    s.setStyle('auto');
    s.reset(facing);
    let t = 0;
    const tick = (dir: Dir) => {
      t += 1 / 60;
      const out = s.read(press(dir), me, t);
      step(w, [out]);
      s.angle(t);
      return out;
    };
    return { w, me, s, tick };
  };
  // running east along the top row, a swipe right takes the next opening down and the view turns with the robot;
  // held on, it carries on down that lane, and up afterwards runs on down it too
  {
    const { me, s, tick } = setup(4);
    for (let i = 0; i < 10; i++) tick(1);
    assert.equal(me.heading, 4);
    for (let i = 0; i < 240 && (me.heading as Dir) !== 2; i++) tick(4);
    assert.equal(me.heading, 2, 'took the opening on the right');
    tick(4);
    assert.equal(s.facing, 2, 'the view turned with it');
    const y = me.y;
    for (let i = 0; i < 30; i++) tick(4);
    assert.ok(me.y > y, 'still holding the side, it runs on down the new lane');
    const x = me.x;
    for (let i = 0; i < 30; i++) tick(1);
    assert.equal(s.facing, 2);
    assert.equal(me.x, x);
  }
  // running east with the outer wall on the left: a swipe left stops the robot and turns it to face the wall
  {
    const { me, s, tick } = setup(4);
    for (let i = 0; i < 10; i++) tick(1);
    for (let i = 0; i < 90; i++) tick(3);
    assert.equal(s.facing, 1, 'faced the wall on the spot');
    assert.equal(me.y, 1);
  }
  // standing: a side turns on the spot with no step; held on past a moment, it walks the new way
  {
    const { me, s, tick } = setup(2);
    const x = me.x, y = me.y;
    assert.equal(tick(3).dir, 0);
    assert.equal(s.facing, 4, 'facing south, left is east');
    assert.equal(me.x, x);
    assert.equal(me.y, y);
    let walked = 0;
    for (let i = 0; i < 30; i++) walked ||= tick(3).dir;
    assert.equal(walked, s.facing, 'held, it walks the way it now faces');
  }
  // down backs up still looking ahead; down twice quickly turns round; so does a double tap on the pad
  {
    const { s, tick } = setup(2);
    assert.equal(tick(2).dir, 1);
    assert.equal(s.facing, 2);
    tick(0);
    assert.equal(tick(2).dir, 0, 'the second press turns round and does not walk');
    assert.equal(s.facing, 1);
    assert.equal(tick(2).dir, 0, 'still held: that press stays used up');
    tick(0);
    s.turnRound = true;
    tick(0);
    assert.equal(s.facing, 2);
  }
}

// Turn as you walk (smart), the owner's ask (15 December 2026): as auto, but walled in on both sides (a corridor, a
// dead end), a side swipe turns round; a very quick small swipe on the pad still turns a quarter.
{
  /** player 0 put at (x, y), looking `facing`, with the tiles known to the steering as main.ts gives them */
  const setup = (facing: Dir, x = 1, y = 1, style: 'smart' | 'auto' = 'smart') => {
    const w = arena(), me = w.players[0], s = new Steering();
    Object.assign(me, { x, y });
    s.setStyle(style);
    s.reset(facing);
    s.free = (cx, cy) => tileAt(w, cx, cy) === FLOOR && !w.bombs.some((b) => b.cx === cx && b.cy === cy);
    let t = 0;
    const tick = (dir: Dir, swipe: PadSwipe | null = null) => {
      t += 1 / 60;
      s.swipe = swipe;
      const out = s.read(press(dir), me, t);
      step(w, [out]);
      s.angle(t);
      return out;
    };
    /** where the view ends up, in degrees, once it has finished gliding */
    const view = () => {
      let a = 0;
      for (let i = 0; i < 90; i++) a = s.angle((t += 1 / 60));
      return (a * 180) / Math.PI;
    };
    return { w, me, s, tick, view };
  };
  const thumb = (far: number, down = true): PadSwipe => ({ dir: 4, far, down });
  // (1, 2) is between the outer wall and a pillar, open to the north and south: a corridor
  // standing in it looking south, a swipe right (keys, or a normal swipe on the pad) turns round, by way of the right
  {
    const { me, s, tick, view } = setup(2, 1, 2);
    assert.equal(tick(4).dir, 0);
    assert.equal(s.facing, 1, 'between two blocks, a swipe right turns round');
    assert.ok(Math.abs(view() - 360) < 1, 'swinging round clockwise, the way of the swipe');
    // held on past a moment, it walks the way it now faces: back out of the corridor
    let walked = 0;
    for (let i = 0; i < 30; i++) walked ||= tick(4).dir;
    assert.equal(walked, 1);
    assert.ok(me.y < 2);
  }
  {
    const { s, tick, view } = setup(2, 1, 2);
    tick(3);
    assert.equal(s.facing, 1, 'and so does a swipe left');
    assert.ok(Math.abs(view()) < 1, 'swinging round anticlockwise');
  }
  {
    const { s, tick } = setup(2, 1, 2);
    tick(4, thumb(45));
    assert.equal(s.facing, 1, 'a normal swipe on the pad: round at once');
  }
  // a dead end: blocked ahead too
  {
    const { w, s, tick } = setup(2, 1, 2);
    w.tiles[3 * w.w + 1] = SOFT;
    tick(4);
    assert.equal(s.facing, 1, 'a dead end: round');
  }
  // a very quick small swipe keeps the quarter turn (to face a wall on purpose); the turn waits for it to end
  {
    const { me, s, tick, view } = setup(2, 1, 2);
    assert.equal(tick(4, thumb(18)).dir, 0);
    assert.equal(s.facing, 2, 'a short swipe still down: not yet');
    assert.equal(tick(0, thumb(22, false)).dir, 0);
    assert.equal(s.facing, 3, 'let go quickly and short: a quarter turn, to the wall on the right');
    assert.ok(Math.abs(view() - 270) < 1);
    assert.deepEqual([me.x, me.y], [1, 2]);
  }
  {
    const { s, tick } = setup(2, 1, 2);
    tick(4, thumb(20, false)); // (a flick that came and went between two ticks)
    assert.equal(s.facing, 3);
  }
  // a short swipe the pad then reads another way while the thumb is still down (it read right, more of it said
  // ahead): it never was a side, so no turn, and up walks ahead
  {
    const { s, tick } = setup(2, 1, 2);
    tick(4, thumb(16));
    assert.equal(tick(1, { dir: 1, far: 20, down: true }).dir, 2);
    assert.equal(s.facing, 2);
  }
  // short but held on, or going on further: round
  {
    const { s, tick } = setup(2, 1, 2);
    for (let i = 0; i < 6; i++) tick(4, thumb(20));
    assert.equal(s.facing, 2);
    for (let i = 0; i < 4; i++) tick(4, thumb(20));
    assert.equal(s.facing, 1, 'held a moment: round');
  }
  {
    const { s, tick } = setup(2, 1, 2);
    tick(4, thumb(16));
    tick(4, thumb(34));
    assert.equal(s.facing, 1, 'went on past a short swipe: round');
  }
  // open to a side, or nothing open behind: a quarter turn, as auto
  {
    const junction = setup(2, 3, 3);
    junction.tick(4);
    assert.equal(junction.s.facing, 3, 'an open junction: a quarter turn');
    const corner = setup(2, 1, 1);
    corner.tick(4);
    assert.equal(corner.s.facing, 3, 'a wall on the right but open on the left: a quarter turn to the wall');
    const closed = setup(1, 1, 2);
    closed.w.tiles[3 * closed.w.w + 1] = SOFT;
    closed.tick(4);
    assert.equal(closed.s.facing, 4, 'walled in behind as well: a quarter turn');
    const unknown = setup(2, 1, 2);
    unknown.s.free = null;
    unknown.tick(4);
    assert.equal(unknown.s.facing, 3, 'the tiles not known: as auto');
    const auto = setup(2, 1, 2, 'auto');
    auto.tick(4);
    assert.equal(auto.s.facing, 3, 'auto itself is as it was: a quarter turn');
  }
  // running east along the top row, past the opening at (1, 1) and between the outer wall and a pillar at (2, 1): a
  // swipe right still takes the next opening on the right, as auto does, and the view turns with it
  {
    const { me, s, tick } = setup(4);
    for (let i = 0; i < 14; i++) tick(1);
    assert.equal(Math.round(me.x), 2);
    assert.equal(me.heading, 4);
    for (let i = 0; i < 240 && (me.heading as Dir) !== 2; i++) tick(4);
    assert.equal(me.heading, 2, 'took the opening on the right');
    assert.equal(Math.round(me.x), 3);
    tick(4);
    assert.equal(s.facing, 2, 'the view turned with it');
  }
  // the same run, a swipe left toward the outer wall: no opening on that side anywhere ahead, so it turns round at
  // once (auto runs on to the next tile and faces the wall)
  {
    const { me, s, tick } = setup(4);
    for (let i = 0; i < 14; i++) tick(1);
    tick(3);
    assert.equal(s.facing, 3, 'round, to face back along the row');
    const x = me.x;
    for (let i = 0; i < 40; i++) tick(3);
    assert.ok(me.x < x, 'held on, it runs back the way it came');
  }
  // a double tap on the pad, or down twice, still turns round, here as anywhere
  {
    const { s, tick } = setup(2, 3, 3);
    s.turnRound = true;
    tick(0);
    assert.equal(s.facing, 1);
    tick(2);
    tick(0);
    tick(2);
    assert.equal(s.facing, 2);
  }
}

// The pad tells first person how far a swipe went and whether the thumb is still on it (input.ts `padSwipe`), with a
// stand-in for the pad's element.
{
  const input = new Input();
  const on: Record<string, (e: unknown) => void> = {};
  const zone = { addEventListener: (type: string, f: (e: unknown) => void) => (on[type] = f), classList: { add() {}, remove() {} }, setPointerCapture() {} };
  input.attachDpad(zone as unknown as HTMLElement, { dataset: {} } as unknown as HTMLElement);
  const ev = (x: number, y: number) => ({ pointerId: 1, clientX: x, clientY: y, preventDefault() {} });
  assert.equal(input.padSwipe(), null);
  on.pointerdown(ev(100, 100));
  assert.equal(input.padSwipe(), null, 'a thumb down, not yet swiping');
  on.pointermove(ev(110, 101));
  on.pointermove(ev(120, 102));
  const short = input.padSwipe();
  assert.ok(short && short.dir === 4 && short.down && short.far > 14 && short.far < 30, `a short swipe right: ${JSON.stringify(short)}`);
  on.pointermove(ev(150, 104));
  on.pointermove(ev(140, 104)); // (comes back a little: the furthest counts)
  const long = input.padSwipe()!;
  assert.ok(long.far > 45 && long.down, `on further: ${JSON.stringify(long)}`);
  on.pointerup(ev(140, 104));
  const gone = input.padSwipe()!;
  assert.ok(!gone.down && gone.dir === 4 && gone.far === long.far, 'let go: told once more, as let go');
  on.pointerdown(ev(100, 100));
  assert.equal(input.padSwipe(), null, 'a new touch starts afresh');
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

// A fresh B after a stationary turn must throw along the camera's lane, with ordinary network inputs.
for (const flipped of [true, false]) {
  const w = arena(), p = w.players[0], s = new Steering();
  s.style = 'auto';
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
