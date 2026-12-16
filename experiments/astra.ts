/** Replay the same thumb paths through the real pad, camera and walking rules. No rendering or wall clock.
 * Run with npx tsx experiments/astra.ts. Times below are game ticks (60 Hz), distances in CSS pixels. */
import { Input } from '../src/input';
import { Steering, type FpStyle } from '../src/firstperson';
import { createWorld, FLOOR, HARD, TICK_HZ, tileAt, walkRobot } from '../src/sim';

type Stroke = [tick: number, x: number, y: number];
const cases: [name: string, path: Stroke[], branch: boolean][] = [
  ['right from rest', [[0, 40, 3]], true],
  ['hold forward into a bend', [[0, 3, -44]], false],
  ['lean briefly then straighten', [[0, 3, -44], [9, 37, -44], [15, 3, -44]], true],
  ['pull straight back', [[0, 3, -44], [12, 2, 10]], true],
];

let now = 0;
Object.defineProperty(performance, 'now', { value: () => now, configurable: true });
function replay(style: FpStyle, path: Stroke[], branch: boolean): string {
  const world = createWorld({ seed: 5, players: [{ colorId: 'gold' }, { colorId: 'blue' }], softDensity: 0 });
  const me = world.players[0];
  Object.assign(me, { x: 5, y: 7 });
  world.tiles.fill(HARD);
  // A northbound corridor with a right turn two tiles away. Optionally add straight on and an immediate right.
  for (let y = branch ? 1 : 5; y <= 10; y++) world.tiles[y * world.w + 5] = FLOOR;
  for (let x = 6; x <= 11; x++) {
    world.tiles[5 * world.w + x] = FLOOR;
    if (branch && path.length === 1) world.tiles[7 * world.w + x] = FLOOR;
  }
  const steering = new Steering(), input = new Input();
  steering.setStyle(style);
  steering.reset(1);
  steering.free = (x, y) => tileAt(world, x, y) === FLOOR;
  const send: Record<string, (e: unknown) => void> = {};
  const zone = { addEventListener(type: string, f: (e: unknown) => void) { send[type] = f; },
    classList: { add() {} }, setPointerCapture() {} };
  input.attachDpad(zone as unknown as HTMLElement, { dataset: {} } as HTMLElement);
  const at = (x: number, y: number) => ({ pointerId: 1, clientX: 90 + x, clientY: 140 + y, preventDefault() {} });
  now = 0;
  send.pointerdown(at(0, 0));
  let first = -1, east = -1, south = -1;
  for (let i = 0; i < 90; i++) {
    now = i * 1000 / TICK_HZ;
    for (const [t, x, y] of path) if (t === i) send.pointermove(at(x, y));
    const raw = input.state();
    steering.joy = input.joystick(style === 'astra');
    steering.swipe = input.padSwipe();
    const move = steering.read(raw, me, now / 1000, world);
    walkRobot(world, me, move.dir);
    steering.angle(now / 1000);
    if (me.moving && first < 0) first = i;
    if (me.moving && me.heading === 4 && east < 0) east = i;
    if (me.moving && me.heading === 2 && south < 0) south = i;
  }
  return `first move ${first}, east ${east}, south ${south}, finish (${me.x.toFixed(2)}, ${me.y.toFixed(2)})`;
}
for (const [name, path, branch] of cases) {
  console.log(name, '(-1 means never)');
  for (const style of ['follow', 'auto', 'smart', 'astra'] as const) console.log(' ', style, replay(style, path, branch));
}
