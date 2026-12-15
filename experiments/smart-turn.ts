/**
 * Turn as you walk (smart), the owner's ask (15 December 2026): standing between two blocks, a swipe to the side
 * turns round, but a very quick small swipe keeps the plain quarter turn. Which swipes count as which, and how long
 * after the thumb comes down the view starts to turn?
 *
 * A made-up thumb comes down on the pad and swipes right by a length over a time (eased, sampled every 8 ms as a
 * phone's touch screen does), then lets go or stays down. It goes through the real pad (swipe.ts), the real input
 * wiring (input.ts `padSwipe`, with a stand-in for the pad's element and a made-up clock) and the real steering
 * (firstperson.ts), read once a game tick, with the robot standing in a corridor looking south.
 *
 *   npx tsx experiments/smart-turn.ts
 */
import { Steering } from '../src/firstperson';
import { Input } from '../src/input';
import { createWorld, FLOOR, step, tileAt } from '../src/sim';

let clock = 0;
Object.defineProperty(performance, 'now', { value: () => clock, configurable: true });

function trial(length: number, ms: number, lift: boolean): string {
  clock = 1000;
  const w = createWorld({ seed: 3, players: [{ colorId: 'gold' }, { colorId: 'blue' }], softDensity: 0, roundTicks: 0 });
  const me = w.players[0];
  Object.assign(me, { x: 1, y: 2 }); // between the outer wall and a pillar
  const s = new Steering();
  s.setStyle('smart');
  s.reset(2);
  s.free = (x, y) => tileAt(w, x, y) === FLOOR && !w.bombs.some((b) => b.cx === x && b.cy === y);
  const input = new Input();
  const on: Record<string, (e: unknown) => void> = {};
  const zone = { addEventListener: (type: string, f: (e: unknown) => void) => (on[type] = f), classList: { add() {}, remove() {} }, setPointerCapture() {} };
  input.attachDpad(zone as unknown as HTMLElement, { dataset: {} } as unknown as HTMLElement);
  const ev = (x: number, y: number) => ({ pointerId: 1, clientX: x, clientY: y, preventDefault() {} });
  // the thumb's events, by time after it comes down
  const events: [number, string, number][] = [[0, 'pointerdown', 0]];
  for (let at = 8; at < ms; at += 8) events.push([at, 'pointermove', length * (0.5 - 0.5 * Math.cos((Math.PI * at) / ms))]);
  events.push([ms, 'pointermove', length]);
  if (lift) events.push([ms + 8, 'pointerup', length]);
  const start = clock;
  let result = 'nothing';
  for (let tick = 0; tick < 40 && result === 'nothing'; tick++) {
    const now = start + 4 + (tick * 1000) / 60;
    while (events.length && start + events[0][0] <= now) {
      const [at, type, x] = events.shift()!;
      clock = start + at;
      on[type](ev(100 + x, 100 + x * 0.08)); // (a little drift down, as a left thumb swiping right does)
    }
    clock = now;
    const raw = input.state();
    s.joy = input.joystick();
    s.swipe = input.padSwipe();
    step(w, [s.read(raw, me, now / 1000)]);
    if (s.facing !== 2) result = `${s.facing === 1 ? 'round  ' : 'quarter'} after ${Math.round(now - start)} ms`;
  }
  return result;
}

console.log('Standing in a corridor, a swipe right on the pad (time from the thumb coming down):\n');
console.log('length  time   let go                     held down');
for (const length of [16, 20, 25, 29, 32, 40, 60]) {
  for (const ms of [40, 80, 140]) {
    console.log(`${String(length).padStart(4)} px ${String(ms).padStart(4)} ms  ${trial(length, ms, true).padEnd(27)}${trial(length, ms, false)}`);
  }
}
