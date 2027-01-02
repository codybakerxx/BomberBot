/**
 * First person's tests built on Drag to look (the owner's ask, 1 January 2027), with made-up hands.
 *
 *   npx tsx experiments/look-mixes.ts finger   Drag to look (90° swipes): which swipes on the arena turn how far?
 *   npx tsx experiments/look-mixes.ts rounds   how each style's view behaves over whole rounds (about two minutes)
 *
 * `finger`: a finger comes down on a 390 px wide arena, goes across it in an eased stroke, lifts, and goes through the
 * real code (lookwalk.ts `ArenaSwipe`, firstperson.ts `Steering`), its places read 60 times a second.
 *
 * `rounds`: a Normal CPU player plays 40 rounds against three others, and every way it goes is pressed on the pad by
 * someone who only has the picture of LATE ticks before to go by (the direction on the screen that goes that way). The
 * robot goes where the CPU player sends it whatever the style asks, so every style sees the same rounds. What is
 * counted: how often the view swings to another lane, how much it turns, how much of the time the nearest enemy is in
 * the picture (Behind, the usual camera), and how much of the time the style asked for another way than was meant. That
 * last is not a mark for the styles whose corners turn the view at once: someone used to them presses for the view to
 * come, not for the one on the screen.
 */
import { Steering, type FpStyle } from '../src/firstperson';
import { ArenaSwipe } from '../src/lookwalk';
import { botInput, createBot } from '../src/bot';
import { createWorld, FLOOR, step, tileAt, type Dir } from '../src/sim';

const QUARTER = Math.PI / 2, DEG = 180 / Math.PI;

function swipe(px: number, ms: number, angle = 0): string {
  const s = new Steering(), f = new ArenaSwipe(), perPx = 2 / 390;
  s.setStyle('look90');
  s.reset(1);
  s.grab(true);
  f.down(200, 400, 0, s.quarter);
  let decided = -1;
  const done = (r: ReturnType<ArenaSwipe['up']>, t: number): void => {
    if (r.to === null) s.look(r.look * QUARTER, t / 1000);
    else {
      if (decided < 0) decided = t;
      s.swingTo(r.to, r.speed);
    }
  };
  for (let frame = 1, lifted = false; frame < 200; frame++) {
    const t = (frame * 1000) / 60, k = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, t / ms));
    if (t <= ms + 17) done(f.move(200 + px * k * Math.cos(angle), 400 - px * k * Math.sin(angle), t, perPx, s.quarter), t);
    else if (!lifted) {
      lifted = true;
      done(f.up(t, perPx, s.quarter), t);
      s.grab(false);
    }
    s.angle(t / 1000);
  }
  return `${Math.round(s.angle(4) * DEG)}°`.padStart(5) + ` ${decided < 0 ? '' : `at ${Math.round(decided)} ms`}`.padEnd(12);
}

function rounds(style: FpStyle, late: number): string {
  const lanes: Dir[] = [1, 4, 2, 3];
  let ticks = 0, swings = 0, turned = 0, inView = 0, seen = 0, other = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const w = createWorld({ seed, players: ['gold', 'blue', 'red', 'green'].map((colorId) => ({ colorId })), roundTicks: 0 });
    const me = w.players[0], s = new Steering(), bots = w.players.map((p) => createBot(p.id, 'normal', seed));
    s.setStyle(style);
    s.reset(2);
    s.half = (75 / 2) / DEG;
    s.back = 1.6;
    s.free = (x, y) => tileAt(w, x, y) === FLOOR && !w.bombs.some((b) => b.cx === x && b.cy === y);
    const picture: number[] = [s.angle(0)];
    let want: Dir = 0, pad: Dir = 0, lane = s.facing;
    for (let i = 1; i < 3600 && me.alive && !w.over; i++) {
      const t = i / 60, inputs = bots.map((bot) => botInput(w, bot)), { dir, a, b } = inputs[0];
      ticks++;
      if (dir !== want) {
        want = dir;
        const saw = Math.round(picture[Math.max(0, picture.length - 1 - late)] / QUARTER);
        pad = dir ? lanes[(((lanes.indexOf(dir) - saw) % 4) + 4) % 4] : 0;
        s.strokes++;
        s.swipe = pad ? { dir: pad, far: 45, down: true } : null;
      }
      const asked: Dir = s.read({ dir: pad, a, b }, me, t, w).dir;
      if (want && !b && asked !== want) other++;
      step(w, inputs);
      const view = s.angle(t);
      turned += Math.abs(view - picture[picture.length - 1]);
      picture.push(view);
      if (s.facing !== lane) swings++;
      lane = s.facing;
      let near = Infinity, off = 0;
      for (const r of w.players) {
        const d = Math.hypot(r.x - me.x, r.y - me.y);
        if (r === me || !r.alive || d >= near) continue;
        near = d;
        const dx = r.x - me.x + Math.sin(view) * s.back, dy = r.y - me.y - Math.cos(view) * s.back; // (from the camera)
        off = Math.abs(Math.atan2(dx * Math.cos(view) + dy * Math.sin(view), dx * Math.sin(view) - dy * Math.cos(view)));
      }
      if (near < Infinity) {
        seen++;
        if (off < s.half) inView++;
      }
    }
  }
  const mins = ticks / 3600, share = (n: number, of: number): string => `${((100 * n) / of).toFixed(1)}%`;
  return `${style.padEnd(11)}${String(Math.round(swings / mins)).padStart(7)}${String(Math.round((turned * DEG) / mins)).padStart(13)}°${share(inView, seen).padStart(17)}${share(other, ticks).padStart(16)}`;
}

if (process.argv[2] === 'rounds') {
  const late = Number(process.env.LATE ?? 7);
  console.log(`Pressed by the picture of ${late} ticks before, a minute of play:\n`);
  console.log('style      swings  turned in all  enemy in picture  went another way');
  for (const style of ['look', 'smart', 'looksmart', 'lookblocks', 'lookrival', 'lookout'] as FpStyle[]) console.log(rounds(style, late));
} else {
  const times = [60, 120, 200, 300, 500, 900];
  console.log('A level swipe across the arena (390 px wide): where the view ends up, and when that was settled\n');
  console.log('length  ' + times.map((ms) => `in ${ms} ms`.padEnd(17)).join(' '));
  for (const px of [12, 16, 24, 32, 40, 60, 90, 140, 200, 300]) console.log(`${String(px).padStart(4)} px ${times.map((ms) => swipe(px, ms)).join(' ')}`);
  console.log('\nAn 80 px swipe at an angle (90° is straight up):\n');
  for (const deg of [15, 30, 45, 60, 75, 90]) console.log(`${String(deg).padStart(4)}°  ${times.map((ms) => swipe(80, ms, deg / DEG)).join(' ')}`);
}
