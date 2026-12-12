/**
 * The Zombies mode with CPU players only: four of one level on each map, a 30 s round timer, then the horde for
 * the usual 50 s, then sudden death. For each map: rounds won and drawn (everyone turned), how long a robot
 * still in at 0:00 lasted against the horde (out of the 50 s countdown), how many lasted the whole countdown,
 * and robots out to their own blast or trip wire once the horde was in (cornered between it and a zombie).
 *
 *   npx tsx experiments/zombie-matches.ts [beginner|normal|hard] [rounds per map]
 *
 * A measurement of the CPU players, not of how hard the horde is for a person: a person outruns a zombie
 * (it walks at half a robot's speed) far better than a CPU player does.
 */
import { createWorld, step, TICK_HZ, type PlayerInput } from '../src/sim';
import { createBot, botInput, createDecoyBrains, decoyInputs, type BotLevel } from '../src/bot';

const level = (process.argv[2] ?? 'normal') as BotLevel;
const ROUNDS = Number(process.argv[3] ?? 12);
const MAPS: Record<string, object> = { midnight: {}, western: { rails: true, tnt: true }, ice: { ice: true }, factory: { belts: true }, blackout: { dark: true } };

for (const [name, extra] of Object.entries(MAPS)) {
  let wins = 0;
  let draws = 0;
  let lasted = 0;
  let inAtZero = 0;
  let survived = 0;
  let cornered = 0;
  for (let seed = 1; seed <= ROUNDS; seed++) {
    const w = createWorld({ seed, roundTicks: 30 * TICK_HZ, shrinkTicks: 50 * TICK_HZ, horde: true, players: Array.from({ length: 4 }, (_, i) => ({ colorId: `c${i}` })), ...extra });
    const bots = w.players.map((p) => createBot(p.id, level, seed * 10 + p.id));
    const brains = createDecoyBrains(seed);
    const out = new Map<number, number>();
    for (let t = 0; t < 300 * TICK_HZ && !w.over; t++) {
      const ins: (PlayerInput | undefined)[] = bots.map((b) => botInput(w, b));
      decoyInputs(w, brains, ins);
      step(w, ins);
      for (const e of w.events) {
        if (e.type !== 'death' || !e.out) continue;
        if (!out.has(e.player)) out.set(e.player, w.tick);
        if (e.by === e.player && e.cause !== 'bite' && w.tick >= w.hordeFrom) cornered++;
      }
    }
    for (const p of w.players) {
      const t = out.get(p.id);
      if (t !== undefined && t < w.hordeFrom) continue;
      inAtZero++;
      const s = Math.min(t ?? w.hordeEnd, w.hordeEnd) - w.hordeFrom;
      survived += s;
      if (s >= w.hordeEnd - w.hordeFrom) lasted++;
    }
    if (w.over && w.over.winner >= 0) wins++;
    else if (w.over) draws++;
  }
  console.log(`${name.padEnd(9)} ${level}: won ${wins}, drawn ${draws} of ${ROUNDS}; lasted ${(survived / Math.max(1, inAtZero) / TICK_HZ).toFixed(1)} s of 50 on average, ${lasted} of ${inAtZero} the whole countdown; ${cornered} out to their own blast after 0:00`);
}
