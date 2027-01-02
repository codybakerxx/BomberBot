/**
 * Lookout (the owner's ask, 1 January 2027: a first-person control as easy as the top-down game) against top down and
 * the styles he likes best, with made-up players on the real swipe pad and the real rules.
 *
 *   npx tsx experiments/lookout.ts          the same bomb drills in every style (about a minute)
 *   SPEED=4 SLOPPY=1 npx tsx ...            ... with four speed power-ups, and swipes early, late and a little crooked
 *   npx tsx experiments/lookout.ts corners  how long a swipe takes to move the robot, and how soon the new lane shows
 *
 * A drill: the robot stands facing a brick in an arena with half its bricks gone and drops a bomb. WATCH: it runs to the
 * nearest place the blast cannot reach, waits there, and goes back to where the brick was. LEAVE: it runs off to
 * somewhere at least seven blocks away. The player knows the way (the shortest one) and swipes for each turn a moment
 * before it, as people do. All a swipe has to go on is the picture of SEES before: the way on the screen that goes
 * where he means (while the view is swinging, by where it is clearly going). When the robot goes another way than he
 * meant he lifts his thumb and swipes again once he has noticed (NOTICES). Running off down a lane of three blocks or
 * more he uses what the style has to face that way: auto backs out (the view comes round at the first corner), smart
 * turns round with a side swipe between two blocks, Lookout does the same or swipes down twice.
 */
import { cameraTilt, Steering, type FpStyle } from '../src/firstperson';
import { Input } from '../src/input';
import { pullUp } from '../src/lookout';
import { createWorld, DX, DY, FLOOR, HARD, SOFT, step, tileAt, type Dir, type Player, type World } from '../src/sim';

let clock = 0;
Object.defineProperty(performance, 'now', { value: () => clock, configurable: true });
const QUARTER = Math.PI / 2, DEG = 180 / Math.PI, LANES: Dir[] = [1, 4, 2, 3], BACK: Dir[] = [0, 2, 1, 4, 3];
/** seconds: how old the picture is that a swipe is made for; how soon a wrong turn is noticed; how long before a turn it is swiped */
const SEES = Number(process.env.SEES ?? 0.15), NOTICES = 0.3, BEFORE = 0.3;
/** PREDICTS=1: he swipes for the picture as it will be once a turn he has asked for is done, not for the one he sees. */
const PREDICTS = !!process.env.PREDICTS;

/** Sloppy hands: swipes up to 0.12 s early or late, up to 20° off, 32 to 75 px long in 60 to 150 ms. The same for every style. */
const SLOPPY = !!process.env.SLOPPY, SPEED = Number(process.env.SPEED ?? 0);
let dice = 1;
const chance = (): number => (dice = (dice * 48271) % 2147483647) / 2147483647;
const off = (by: number): number => (SLOPPY ? (chance() * 2 - 1) * by : 0);

/** A left thumb on the real swipe pad: strokes of 45 px in 90 ms, one after another. */
function thumb() {
  const input = new Input(), on: Record<string, (e: unknown) => void> = {};
  const zone = { addEventListener: (type: string, f: (e: unknown) => void) => (on[type] = f), classList: { add() {}, remove() {} }, setPointerCapture() {} };
  input.attachDpad(zone as unknown as HTMLElement, { dataset: {} } as unknown as HTMLElement);
  let x = 120, y = 200, down = false, strokes = 0;
  const jobs: { at: number; run: () => void }[] = [];
  const send = (type: string): void => on['pointer' + type]({ pointerId: 1, clientX: x, clientY: y, preventDefault() {} });
  const lift = (): void => {
    if (down) send('up');
    down = false;
  };
  return {
    input,
    get strokes() { return strokes; },
    get busy() { return jobs.length > 0; },
    /** a stroke the way of a pad direction, from wherever the thumb is, which then stays there */
    swipe(dir: Dir): void {
      strokes++;
      jobs.length = 0;
      let x0 = x, y0 = y;
      const ms = SLOPPY ? 60 + chance() * 90 : 90, px = SLOPPY ? 32 + chance() * 43 : 45, lean = off(20) / DEG, n = Math.round(ms / 15);
      const vx = DX[dir] * Math.cos(lean) - DY[dir] * Math.sin(lean), vy = DY[dir] * Math.cos(lean) + DX[dir] * Math.sin(lean);
      for (let k = 0; k <= n; k++) jobs.push({ at: clock + k * 15, run: () => {
        if (!down) {
          down = true;
          [x, y] = [x0, y0] = [120, 200];
          send('down');
        }
        const e = 0.5 - 0.5 * Math.cos((Math.PI * k) / n);
        x = x0 + vx * px * e;
        y = y0 + vy * px * e;
        send('move');
      } });
    },
    lift(): void {
      jobs.length = 0;
      lift();
    },
    run(): void {
      const now = clock;
      while (jobs.length && jobs[0].at <= now) {
        const j = jobs.shift()!;
        clock = j.at;
        j.run();
      }
      clock = now;
    },
  };
}

type Style = FpStyle | 'top down';

/** One robot, one thumb, one style. */
function play(w: World, style: Style, facing: Dir) {
  const me = w.players[0], t = thumb(), s = new Steering(), FPS = 60;
  const fov = 75 / DEG, half = fov / 2, upright = Math.atan(Math.tan(half) * (w.h / w.w));
  if (style !== 'top down') s.setStyle(style);
  s.reset(facing);
  const free = (x: number, y: number): boolean => tileAt(w, x, y) === FLOOR && !w.bombs.some((b) => b.cx === x && b.cy === y);
  s.free = free;
  s.half = half;
  s.back = 1.6;
  const first = LANES.indexOf(facing) * QUARTER, seen: number[] = [first], frames: number[] = [LANES.indexOf(facing)];
  let a = false, turned = 0, rest = LANES.indexOf(facing);
  const api = {
    w, me, s, t, time: 0,
    get turned() { return turned * DEG; },
    /** the direction on the screen that goes this way on the map, by the picture of SEES ago */
    screen(dir: Dir): Dir {
      if (style === 'top down') return dir;
      const lane = PREDICTS ? s.quarter : frames[Math.max(0, frames.length - 1 - Math.round(SEES * FPS))];
      return LANES[(((LANES.indexOf(dir) - lane) % 4) + 4) % 4];
    },
    view: () => seen[seen.length - 1],
    bomb(): void { a = true; },
    tap(): void { s.turnRound = true; }, // (a double tap on the pad)
    tick(): void {
      clock += 1000 / FPS;
      api.time = clock / 1000;
      t.run();
      const raw = { ...t.input.state(), a };
      a = false;
      s.joy = t.input.joystick();
      s.swipe = t.input.padSwipe();
      s.strokes = t.input.pad.strokes;
      s.bends = t.input.pad.bends;
      s.brisk = t.input.pad.brisk;
      step(w, [style === 'top down' ? raw : s.read(raw, me, api.time, w)]);
      const now = style === 'top down' ? 0 : s.angle(api.time);
      turned += Math.abs(now - seen[seen.length - 1]);
      seen.push(now);
      // the lane the picture is taken to be on: the one a swing is going to, once it is 30% of the way there
      const near = Math.round(now / QUARTER), to = s.quarter;
      if (Math.abs(now - near * QUARTER) * DEG < 5) rest = near;
      frames.push(to !== rest && Math.abs(now / QUARTER - rest) / Math.abs(to - rest) >= 0.3 ? to : rest);
    },
    /** whether a place on the floor is in Behind's picture, and no block is in front of it */
    sees(px: number, py: number, high = 0.3): boolean {
      if (style === 'top down') return true;
      const v = api.view(), sin = Math.sin(v), cos = Math.cos(v);
      const gap = Math.min(...[[-sin, me.x, w.w], [cos, me.y, w.h]].map(([d, at, size]) => (d ? ((d > 0 ? size - 1.5 : 0.5) - at) / d : Infinity)));
      let pose = { back: 1.6, z: 1.04 + 0.35 + 1.6 * 0.35, tilt: 0 };
      pose.tilt = cameraTilt(pose.z);
      if (style === 'lookout') pose = pullUp(pose, s.rise, 1.04, upright, Math.max(0.3, gap));
      else pose.back = Math.min(pose.back, gap);
      const cx = me.x - sin * pose.back, cy = me.y + cos * pose.back;
      const dx = px - cx, dy = py - cy, ahead = dx * sin - dy * cos, across = dx * cos + dy * sin, down = pose.z - high;
      const depth = ahead * Math.cos(pose.tilt) + down * Math.sin(pose.tilt), under = down * Math.cos(pose.tilt) - ahead * Math.sin(pose.tilt);
      if (depth <= 0.05 || Math.abs(across / depth) > Math.tan(half) || Math.abs(under / depth) > Math.tan(upright)) return false;
      for (let k = 0.02; k < 1; k += 0.02) {
        const tile = tileAt(w, Math.round(cx + dx * k), Math.round(cy + dy * k));
        if ((tile === HARD || tile === SOFT) && pose.z - down * k < 1) return false;
      }
      return true;
    },
  };
  return api;
}

const key = (w: World, x: number, y: number): number => y * w.w + x;
/** The shortest way over the floor to the nearest place `good` likes, as tiles, or null. */
function way(w: World, x: number, y: number, good: (x: number, y: number, far: number) => boolean): [number, number][] | null {
  const from = new Map<number, number>([[key(w, x, y), -1]]), queue: [number, number, number][] = [[x, y, 0]];
  for (let i = 0; i < queue.length; i++) {
    const [cx, cy, far] = queue[i];
    if (far && good(cx, cy, far)) {
      const out: [number, number][] = [];
      for (let k = key(w, cx, cy); k !== -1; k = from.get(k)!) out.unshift([k % w.w, Math.floor(k / w.w)]);
      return out;
    }
    for (const d of LANES) {
      const nx = cx + DX[d], ny = cy + DY[d], k = key(w, nx, ny);
      if (from.has(k) || tileAt(w, nx, ny) !== FLOOR || w.bombs.some((b) => b.cx === nx && b.cy === ny)) continue;
      from.set(k, key(w, cx, cy));
      queue.push([nx, ny, far + 1]);
    }
  }
  return null;
}

type Tally = { runs: number; secs: number; late: number; swipes: number; wrong: number; turned: number; blind: number; moving: number; bombSeen: number; fuse: number; blastSeen: number; blasts: number; lost: number };
const tally = (): Tally => ({ runs: 0, secs: 0, late: 0, swipes: 0, wrong: 0, turned: 0, blind: 0, moving: 0, bombSeen: 0, fuse: 0, blastSeen: 0, blasts: 0, lost: 0 });

/** Walk a way, swiping for each turn; returns the seconds it took, or null if it never got there. */
function walk(g: ReturnType<typeof play>, path: [number, number][], n: Tally, style: Style, runs: boolean, each: () => void): number | null {
  const { me, t, w } = g, t0 = g.time;
  const legs: { dir: Dir; x: number; y: number }[] = []; // each straight stretch, and where it ends
  for (let i = 1; i < path.length; i++) {
    const dir = LANES.find((d) => DX[d] === path[i][0] - path[i - 1][0] && DY[d] === path[i][1] - path[i - 1][1])!;
    if (legs.length && legs[legs.length - 1].dir === dir) Object.assign(legs[legs.length - 1], { x: path[i][0], y: path[i][1] });
    else legs.push({ dir, x: path[i][0], y: path[i][1] });
  }
  const before = t.strokes, speed = 2.55 + SPEED * 0.5;
  let at = -1, askedAt = -Infinity, second = Infinity, early = BEFORE + off(0.12);
  const ask = (i: number): void => {
    const dir = legs[i].dir, pad = g.screen(dir);
    at = i;
    askedAt = g.time;
    early = BEFORE + off(0.12);
    const far = Math.abs(legs[i].x - Math.round(me.x)) + Math.abs(legs[i].y - Math.round(me.y));
    if (i === 0 && runs && pad === 2 && far >= 3 && style !== 'top down' && style !== 'auto' && style !== 'look90') {
      // running off: turn to face it
      const x = Math.round(me.x), y = Math.round(me.y), v = Math.round(g.view() / QUARTER);
      const shut = [1, -1].every((q) => !g.s.free!(x + DX[LANES[(((v + q) % 4) + 4) % 4]], y + DY[LANES[(((v + q) % 4) + 4) % 4]]));
      if (shut) return t.swipe(3); // (between two blocks a side turns round)
      if (style === 'lookout') second = g.time + 0.3;
    }
    t.swipe(pad);
  };
  ask(0);
  let started = false;
  for (let i = 0; i < 60 * 14; i++) {
    const last = legs[legs.length - 1], leg = legs[at];
    const left = (last.x - me.x) * DX[last.dir] + (last.y - me.y) * DY[last.dir];
    if (at === legs.length - 1 && left < speed * 0.05 && Math.abs(me.x - last.x) + Math.abs(me.y - last.y) < 0.6) {
      t.lift();
      for (let k = 0; k < 6; k++) { g.tick(); each(); }
      n.swipes += t.strokes - before;
      return g.time - t0;
    }
    if (g.time >= second) {
      second = Infinity;
      t.swipe(2);
    } else if (at < legs.length - 1) {
      const toTurn = (leg.x - me.x) * DX[leg.dir] + (leg.y - me.y) * DY[leg.dir];
      if (toTurn / speed < early && (me.heading === leg.dir || toTurn < 0.05) && !t.busy) ask(at + 1);
    }
    g.tick();
    each();
    if (!started && me.moving) {
      started = true;
      n.late += g.time - t0;
    }
    // gone another way than he meant (not simply running on to the corner): noticed a moment later, swiped again
    const meant = legs[at].dir, was = at ? legs[at - 1].dir : 0;
    const stuck = !me.moving && g.time - askedAt > NOTICES + 0.15;
    if (g.time - askedAt > NOTICES && !t.busy && (stuck || (me.moving && me.heading !== meant && me.heading !== was && me.heading !== BACK[was]))) {
      n.wrong++;
      if (process.env.WHY) console.log(style, g.time.toFixed(2), 'alive', me.alive, 'over', !!w.over, 'pad', t.input.pad.dir, 'bombs', w.bombs.map((b) => [b.cx, b.cy, b.fuse].join()).join(' '), 'wrong', `${me.x.toFixed(2)},${me.y.toFixed(2)}`, 'meant', meant, 'heading', me.heading, me.moving, 'view', (g.view() * DEG).toFixed(0), JSON.stringify(legs), at);
      const x = Math.round(me.x), y = Math.round(me.y);
      const end = legs[legs.length - 1], again = way(w, x, y, (cx, cy) => cx === end.x && cy === end.y);
      n.swipes += t.strokes - before;
      if (!again || !me.alive) return null;
      t.lift(); // (he lifts his thumb and swipes afresh)
      for (let k = 0; k < 4; k++) { g.tick(); each(); }
      const rest = walk(g, again, n, style, false, each);
      return rest === null ? null : g.time - t0;
    }
  }
  return null;
}

function drills(style: Style, leave: boolean, seeds: number): Tally {
  const n = tally();
  for (let seed = 1; seed <= seeds; seed++) {
    const w = createWorld({ seed, players: [{ colorId: 'gold' }, { colorId: 'blue' }], roundTicks: 0, softDensity: 0.42, itemChance: [] });
    w.players[1].alive = true;
    Object.assign(w.players[1], { x: w.w - 2, y: w.h - 2 });
    const me = w.players[0], spots: [number, number, Dir][] = [];
    for (let y = 1; y < w.h - 1; y++) for (let x = 1; x < w.w - 1; x++) for (const d of LANES)
      if (tileAt(w, x, y) === FLOOR && tileAt(w, x + DX[d], y + DY[d]) === SOFT && tileAt(w, x - DX[d], y - DY[d]) === FLOOR && Math.hypot(x - w.w + 2, y - w.h + 2) > 5) spots.push([x, y, d]);
    const [x, y, d] = spots[(seed * 7919) % spots.length];
    Object.assign(me, { x, y, fire: 2, facing: d, speed: SPEED });
    dice = seed;
    const hit = new Set<number>([key(w, x, y)]);
    for (const q of LANES) for (let i = 1; i <= 2 && tileAt(w, x + DX[q] * i, y + DY[q] * i) === FLOOR; i++) hit.add(key(w, x + DX[q] * i, y + DY[q] * i));
    const path = way(w, x, y, (cx, cy, far) => !hit.has(key(w, cx, cy)) && (!leave || far >= 7));
    if (!path || path.length > (leave ? 12 : 7)) continue;
    const g = play(w, style, d);
    clock += 5000;
    for (let i = 0; i < 30; i++) g.tick();
    g.bomb();
    g.tick();
    const from = g.turned;
    let bomb = w.bombs[0], blast = 0, blastIn = 0;
    const each = (): void => {
      if (me.moving) {
        n.moving++;
        const px = me.x + DX[me.heading] * 1.5, py = me.y + DY[me.heading] * 1.5;
        if (tileAt(w, Math.round(px), Math.round(py)) === FLOOR && !g.sees(px, py)) n.blind++;
      }
      if (w.bombs.includes(bomb)) {
        n.fuse++;
        if (g.sees(bomb.x, bomb.y)) n.bombSeen++;
      } else if (w.flames.length) {
        blast++;
        if (g.sees(x, y, 0.5)) blastIn++;
      }
    };
    const out = walk(g, path, n, style, leave, each);
    let secs = out;
    if (out !== null && !leave) {
      while (w.bombs.length || w.flames.length || w.burning.length) { g.tick(); each(); }
      for (let i = 0; i < 12; i++) { g.tick(); each(); }
      const back = walk(g, [...path].reverse(), n, style, false, each);
      secs = back === null ? null : out + back;
    }
    if (secs === null || !me.alive) { n.lost++; continue; }
    n.runs++;
    n.secs += secs;
    n.turned += g.turned - from;
    if (blast) { n.blasts++; if (blastIn > blast / 2) n.blastSeen++; }
  }
  return n;
}

const STYLES = (process.env.STYLES?.split(',') ?? ['top down', 'auto', 'smart', 'looksmart', 'look90', 'lookout']) as Style[];
const pct = (a: number, b: number): string => (b ? `${Math.round((100 * a) / b)}%` : '-');
if (process.argv[2] === 'corners') {
  for (const style of STYLES) {
    const row: string[] = [];
    // standing at a crossing, a swipe to the side: how long until the robot moves that way
    for (const dir of [3, 2] as Dir[]) {
      const w = createWorld({ seed: 3, players: [{ colorId: 'gold' }, { colorId: 'blue' }], softDensity: 0, roundTicks: 0 });
      Object.assign(w.players[0], { x: 7, y: 5 });
      const g = play(w, style, 1);
      for (let i = 0; i < 30; i++) g.tick();
      const t0 = g.time;
      g.t.swipe(dir);
      while (!(g.me.moving && g.me.heading === dir) && g.time - t0 < 2) g.tick();
      row.push(`${Math.round((g.time - t0) * 1000)} ms`.padStart(9));
    }
    // running up to a crossing: how far the view has come round as the robot turns in, and when the lane is in the picture
    const w = createWorld({ seed: 3, players: [{ colorId: 'gold' }, { colorId: 'blue' }], softDensity: 0, roundTicks: 0 });
    Object.assign(w.players[0], { x: 7, y: 9 });
    const g = play(w, style, 1);
    for (let i = 0; i < 30; i++) g.tick();
    g.t.swipe(1);
    while (g.me.y > 7.9) g.tick();
    g.t.swipe(3);
    while (g.me.heading !== 3) g.tick();
    const at = Math.round(-g.view() * DEG);
    let n = 0;
    while (!g.sees(g.me.x - 1.5, 7) && n < 90) { g.tick(); n++; }
    console.log(`${style.padEnd(10)}${row.join('')}${`${at}°`.padStart(14)}${(n ? `${Math.round((n * 1000) / 60)} ms after` : 'already').padStart(18)}`);
  }
} else {
  const seeds = Number(process.env.SEEDS ?? 400);
  for (const leave of [false, true]) {
    console.log(`\n${leave ? 'LEAVE: a bomb, then off to somewhere seven blocks away' : 'WATCH: a bomb, hide, and back to where the brick was'}\n`);
    console.log('style       drills   seconds   first step   swipes   wrong turns   turned   ran blind   bomb in view   blast seen');
    for (const style of STYLES) {
      const n = drills(style, leave, seeds);
      console.log(`${style.padEnd(12)}${String(n.runs).padStart(6)}${(n.secs / n.runs).toFixed(2).padStart(10)}${`${Math.round((1000 * n.late) / (n.runs * (leave ? 1 : 2)))} ms`.padStart(13)}${(n.swipes / n.runs).toFixed(1).padStart(9)}${(n.wrong / n.runs).toFixed(2).padStart(14)}${`${Math.round(n.turned / n.runs)}°`.padStart(9)}${pct(n.blind, n.moving).padStart(12)}${pct(n.bombSeen, n.fuse).padStart(15)}${pct(n.blastSeen, n.blasts).padStart(13)}${n.lost ? `   (${n.lost} not finished)` : ''}`);
    }
  }
}
