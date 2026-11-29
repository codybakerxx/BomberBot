// How often two CPU players in the square settle it within 90 s, over many arenas (the fuse check).
import { createWorld, step, World, HARD, TICK_HZ, ROUND_TICKS, SHRINK_TICKS, FUSE_TICKS } from '../src/sim';
import { createBot, botInput, BotLevel } from '../src/bot';
const N = Number(process.env.N ?? 80);
const square = (seed: number): World => {
  const w = createWorld({ seed, players: [{ colorId: 'gold' }, { colorId: 'blue' }], softDensity: 0 });
  for (const i of w.shrinkOrder.slice(0, w.shrinkMain)) w.tiles[i] = HARD;
  w.shrinkNext = w.shrinkMain;
  w.tick = ROUND_TICKS + SHRINK_TICKS + 1;
  if (process.env.NO_OVERTIME === '1') { w.shrinkOrder = w.shrinkOrder.slice(0, w.shrinkMain); w.shrinkRings = []; }
  const [a, b] = w.players; a.x = 5; a.y = 5; b.x = 9; b.y = 7;
  return w;
};
for (const level of (process.env.LEVELS ?? 'beginner,normal,hard').split(',') as BotLevel[]) {
  let d24 = 0, d = 0, won = 0, draws = 0;
  for (let seed = 1; seed <= N; seed++) {
    const w = square(seed);
    const bots = [0, 1].map((i) => createBot(i, level, 21 + seed));
    const SECS = Number(process.env.SECS ?? 90);
    for (let t = 0; t < SECS * TICK_HZ && !w.over; t++) step(w, bots.map((bot) => botInput(w, bot)));
    if (w.over) { d++; if (seed <= 24) d24++; if (w.over.winner < 0) draws++; else won++; }
  }
  console.log(`fuse ${FUSE_TICKS} ${level}${process.env.NO_OVERTIME === '1' ? ' (no overtime)' : ''}: ${d24} of 24, ${d} of ${N} decided within ${process.env.SECS ?? 90} s (${won} won, ${draws} draws)`);
}
