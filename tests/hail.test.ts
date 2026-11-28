/**
 * ALL HAIL THE HUMAN (src/hail.ts): where the CPU players stand round your robot, and that the letters land
 * before the robots come in. The animation itself has to be seen on a phone.
 */
import assert from 'node:assert/strict';
import { ring, DRAW, HAIL, HAIL_SECONDS, YOU_WON, banner, lettersDone } from '../src/hail';
import { SOUND_GROUPS, SOUND_NAMES } from '../src/setup';

for (let n = 1; n <= 7; n++) {
  const r = ring(n);
  assert.equal(r.length, n, `${n} CPU players, ${n} places`);
  for (const s of r) {
    // nobody hides behind your robot, and everyone faces it
    assert.ok(Math.abs(s.x) > 0.9, `${n}: a place beside your robot, not behind it (${s.x.toFixed(2)})`);
    assert.equal(s.facing, s.x < 0 ? 4 : 3, `${n}: faces your robot`);
    assert.equal(s.from, s.x < 0 ? -1 : 1, `${n}: comes in from its own side`);
  }
  // no two in the same place
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) assert.ok(Math.hypot(r[i].x - r[j].x, r[i].y - r[j].y) > 0.25, `${n}: ${i} and ${j} apart`);
}
assert.ok(lettersDone(HAIL) < 1.6 && lettersDone(HAIL) < HAIL_SECONDS - 2, 'the letters are down well before the end');
assert.ok(lettersDone(YOU_WON) < 1 && YOU_WON.seconds < HAIL_SECONDS && !YOU_WON.stage, 'YOU WON! is quicker and plainer');
// every other win's banner (the owner's ask, 28 November 2026): its own words and colour, long enough for its
// letters to land and be read, never as long as ALL HAIL THE HUMAN
for (const lines of [['ROUND WON!'], ['RED TEAM', 'WINS!'], ['PURPLE TEAM', 'TAKES THE ROUND'], ['ROUND TO', 'ABCDEFGHIJKL']]) {
  const b = banner(lines, '#3fa7ff');
  assert.deepEqual(b.lines, lines);
  assert.ok(b.seconds >= YOU_WON.seconds && b.seconds >= lettersDone(b) + 1.2, `${lines.join(' ')}: time to read it`);
  assert.ok(b.seconds < HAIL_SECONDS && !b.stage, `${lines.join(' ')}: shorter than the special one`);
}
assert.equal(banner(['ROUND WON!']).ink, undefined, 'your own wins stay gold');
assert.ok(DRAW.lines[0] === 'DRAW!' && DRAW.fireFrom > DRAW.seconds, 'a draw: DRAW!, and no fireworks');
for (const id of ['slam', 'firework']) {
  assert.ok(SOUND_NAMES.some(([s]) => s === id), `a sound switch for ${id}`);
  assert.ok(SOUND_GROUPS.some(([, ids]) => ids.includes(id)), `${id} in a group`);
}
