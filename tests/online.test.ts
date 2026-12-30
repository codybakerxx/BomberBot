/**
 * Checks of the page's connection to a room (src/online.ts): what it does when the connection closes, when it goes
 * silent without closing (a phone going from Wi-Fi to mobile data), when it was only slow, and when the game comes
 * back into view; and what it says of your changes in the lobby, and of the answers that cross them on the way. The room on the other end is the real one (src/room.ts); the browser's pieces (WebSocket, timers,
 * the clock) are made up here, and time is wound on by hand.
 * Run with: npm test
 */
import assert from 'node:assert';
import { Room, type Conn, type Member } from '../src/room';
import { createWorld, makeRng, step, type World } from '../src/sim';
import { PROTOCOL, decodeWorld, unpackInput, type ClientMsg, type ServerMsg } from '../src/net';
import { Online, type OnlineHooks } from '../src/online';

// ---------------------------------------------------------------- a made-up browser

let now = 1_000_000;
let timers: { id: number; at: number; every: number; f: () => void; page: boolean }[] = [];
let nextTimer = 1;
/** (`page`: one of the page's own, which a phone holds while the game is out of view and lets go all at once after; the others are the network's) */
const timer = (f: () => void, ms: number, every: number, page = false): number => {
  timers.push({ id: nextTimer, at: now + ms, every, f, page });
  return nextTimer++;
};
const clear = (id: number | undefined): void => void (timers = timers.filter((t) => t.id !== id));

/** how long a message takes each way, and how long a connection takes to open */
const TRIP = 20;
const OPEN = 80;
let room = new Room('BCDF', makeRng(7));
let network = true;
/** connections made now open, and never say a word */
let mute = false;
class Socket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static made: Socket[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  /** nothing gets through any more, either way, and nobody is told */
  dead = false;
  /** each message takes this much longer */
  slow = 0;
  member: Member | null = null;
  /** everything the page said on it */
  readonly said: ClientMsg[] = [];
  private conn: Conn = {
    send: (text) => this.later(() => this.readyState === 1 && this.onmessage?.({ data: text })),
    close: () => this.later(() => this.closed()),
  };
  constructor(readonly url: string) {
    Socket.made.push(this);
    this.dead = mute;
    timer(() => {
      if (this.readyState !== 0 || !network) return;
      this.readyState = 1;
      this.onopen?.();
    }, OPEN, 0);
  }
  private later(f: () => void): void {
    timer(() => !this.dead && f(), TRIP + this.slow, 0);
  }
  send(text: string): void {
    const m = JSON.parse(text) as ClientMsg;
    this.said.push(m);
    this.later(() => {
      if (m.t === 'hello') this.member = room.hello(this.conn, m, now);
      else if (this.member) room.message(this.member, m, now);
    });
  }
  /** the browser finds out that it has closed */
  closed(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    if (this.member) room.disconnect(this.member, this.conn, now);
    this.onclose?.();
  }
  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.later(() => this.member && room.disconnect(this.member, this.conn, now));
  }
}

const page = { hidden: false };
const g = globalThis as unknown as Record<string, unknown>;
const real: Record<string, unknown> = {};
const fake: Record<string, unknown> = {
  WebSocket: Socket,
  window: { setTimeout: (f: () => void, ms: number) => timer(f, ms, 0, true), setInterval: (f: () => void, ms: number) => timer(f, ms, ms, true) },
  setTimeout: (f: () => void, ms: number) => timer(f, ms, 0, true),
  clearTimeout: clear,
  clearInterval: clear,
  document: page,
  location: { protocol: 'https:' },
  sessionStorage: { getItem: () => null, setItem: () => {} },
};
const realNow = Date.now;
const realPerf = performance.now;
for (const k of Object.keys(fake)) {
  real[k] = Object.getOwnPropertyDescriptor(globalThis, k);
  Object.defineProperty(globalThis, k, { value: fake[k], configurable: true, writable: true });
}
Date.now = () => now;
performance.now = () => now;

/**
 * A page in a room of its own (`match`: with a CPU player, its match under way for a few seconds). `guest`: in a room
 * somebody else made; `other` is them, straight on the server.
 */
function start(guest = false) {
  timers = [];
  Socket.made = [];
  network = true;
  mute = false;
  page.hidden = false;
  room = new Room('BCDF', makeRng(7));
  const quiet: Conn = { send: () => {}, close: () => {} };
  const join = (id: string, colorId: string, create: boolean): Member => room.hello(quiet, { t: 'hello', id, name: '', colorId, dance: 'party', create, pv: PROTOCOL }, now)!;
  const other = guest ? join('other', 'pink', true) : null;
  let world: World | null = null;
  const said: string[] = [];
  const rooms: { m: Extract<ServerMsg, { t: 'room' }>; late: boolean }[] = [];
  const heard = { snaps: 0, rounds: 0, fatal: '' };
  const net = new Online(
    {
      room: (m, late) => rooms.push({ m, late }),
      round: (cfg) => {
        world = createWorld(cfg);
        heard.rounds++;
      },
      snap: (w) => {
        world = decodeWorld(w);
        heard.snaps++;
      },
      world: () => world,
      step: (codes) => step(world!, codes.map(unpackInput)),
      early: () => {},
      status: (s) => said.push(s),
      error: (why, fatal) => {
        if (fatal) heard.fatal = why;
      },
      bell: () => {},
      chat: () => {},
    },
    'server',
  );
  /** wind time on: the server steps every 8 ms, the page draws 60 frames a second while it is in view */
  let frameAt = now;
  const run = (ms: number): void => {
    for (const end = now + ms; now < end; now++) {
      for (const t of timers.filter((t) => t.at <= now && !(t.page && page.hidden))) {
        if (!timers.includes(t)) continue; // (cleared by one before it)
        if (t.every) t.at = Math.max(t.at + t.every, now + 1);
        else timers = timers.filter((x) => x !== t);
        t.f();
      }
      if (now % 8 === 0) room.advance(now);
      if (now >= frameAt) {
        frameAt += 1000 / 60;
        if (!page.hidden && world) net.frame(now, 0);
      }
    }
  };
  net.start(guest ? 'BCDF' : null, { name: '', colorId: 'gold', dance: 'party' });
  run(500);
  return { net, run, said, heard, rooms, other, join, world: () => world!, match: () => {
    net.send({ t: 'setup', setup: { ...net.setup!, cpus: [{ colorId: 'blue', level: 'beginner' }], timerOn: false, lives: 5 } } as ClientMsg);
    run(100);
    net.send({ t: 'start' });
    run(3000);
    assert.ok(world && world.tick > 60, 'a match is under way');
  } };
}

try {
  {
    // a connection that goes silent in a round without closing: another is made, and the round goes on
    const t = start();
    t.match();
    assert.strictEqual(Socket.made.length, 1);
    Socket.made[0].dead = true;
    const at = t.world().tick;
    t.run(1300);
    assert.strictEqual(Socket.made.length, 1, 'a second or so of silence is waited out');
    assert.ok(t.world().tick < at + 5, 'nothing has come meanwhile');
    t.run(700);
    assert.strictEqual(Socket.made.length, 2, 'then another connection is made');
    assert.strictEqual(t.said.at(-1), 'open', 'and is the one from now on');
    assert.strictEqual(t.heard.snaps, 1, 'the server sent the round as it is');
    assert.ok(t.world().tick > at + 90, `and it goes on, within two seconds (tick ${at} to ${t.world().tick})`);
    assert.strictEqual(room.members.length, 1, 'as the same person');
    assert.ok(room.members[0].conn, 'still in the room');
    t.run(3000);
    assert.strictEqual(Socket.made.length, 2, 'with no more tries');
    assert.strictEqual(t.net.stats().misses, 0);
  }
  {
    // one that was only slow is kept: the one being made beside it is let go, and nothing is lost
    const t = start();
    t.match();
    const s = Socket.made[0];
    s.slow = 1530; // (everything from now on takes a second and a half longer: the gap ends as another is being made)
    const at = t.world().tick;
    t.run(1500);
    assert.strictEqual(t.world().tick - at < 5, true);
    t.run(400);
    assert.strictEqual(Socket.made.length, 2, 'another was being made');
    assert.strictEqual(Socket.made[1].readyState, 3, 'and was let go');
    assert.strictEqual(t.said.at(-1), 'open');
    assert.strictEqual(t.heard.snaps, 0, 'the round was not sent again');
    assert.ok(t.world().tick > at + 10, 'it goes on over the old one');
  }
  {
    // no network at all for a while: tried again and again, and back once there is one
    const t = start();
    t.match();
    network = false;
    Socket.made[0].dead = true;
    t.run(12_000);
    assert.ok(Socket.made.length >= 3 && Socket.made.length <= 5, `tried again now and then (${Socket.made.length - 1} times in 12 s)`);
    assert.strictEqual(t.heard.fatal, '');
    network = true;
    t.net.wake(); // (the browser says the network is back)
    const at = t.world().tick;
    t.run(1500);
    assert.ok(t.world().tick > at + 60 && t.heard.snaps === 1, 'back in the round soon after the network is');
    // and given up only after five minutes in view
    network = false;
    Socket.made.at(-1)!.dead = true;
    t.run(5 * 60_000 + 10_000);
    assert.match(t.heard.fatal, /was lost/, 'after five minutes it is given up');
    const made = Socket.made.length;
    t.run(20_000);
    assert.strictEqual(Socket.made.length, made, 'and no more is tried');
  }
  {
    // the browser says it has closed (as before): tried again after half a second
    const t = start();
    t.match();
    Socket.made[0].closed();
    t.run(900);
    assert.strictEqual(Socket.made.length, 2);
    assert.strictEqual(t.heard.snaps, 1);
    assert.strictEqual(t.said.at(-1), 'open');
  }
  {
    // in the lobby: the keepalive ping goes on after a reconnect (it had stopped for good), and finds a dead connection
    const t = start();
    const pings = (s: Socket): number[] => {
      const at: number[] = [];
      const send = s.send.bind(s);
      s.send = (text) => {
        if (text.includes('"ping"')) at.push(now);
        send(text);
      };
      return at;
    };
    Socket.made[0].closed();
    t.run(1000);
    assert.strictEqual(Socket.made.length, 2);
    const at = pings(Socket.made[1]);
    t.run(46_000);
    assert.strictEqual(at.length, 3, 'a ping every 15 s on the new connection too');
    Socket.made[1].dead = true;
    t.run(21_000);
    assert.strictEqual(Socket.made.length, 3, 'one that is not answered finds it dead');
    assert.strictEqual(t.said.at(-1), 'open');
  }
  {
    // the game out of view for a while, its connection dead but looking open: back soon after it is in view again
    const t = start();
    t.match();
    page.hidden = true;
    Socket.made[0].dead = true;
    t.run(30_000);
    assert.strictEqual(Socket.made.length, 1, 'nothing is tried out of view');
    page.hidden = false;
    t.net.wake();
    t.run(1300);
    assert.strictEqual(t.said.at(-1), 'open', 'back in just over a second');
    assert.strictEqual(t.heard.snaps, 1);
    // and one still alive is not touched
    page.hidden = true;
    t.run(5000);
    page.hidden = false;
    t.net.wake();
    t.run(3000);
    assert.strictEqual(Socket.made.length, 2);
  }
  {
    // leaving: nothing is tried after it
    const t = start();
    t.match();
    Socket.made[0].dead = true;
    t.run(1520);
    t.net.leave();
    const made = Socket.made.length;
    t.run(20_000);
    assert.strictEqual(Socket.made.length, made);
  }
  {
    // the line opens and the room never answers (a network that has gone): given up, and another made
    const t = start();
    t.match();
    mute = true;
    Socket.made[0].closed();
    t.run(6000);
    assert.strictEqual(Socket.made.length, 2, 'tried again, and waited on');
    mute = false;
    t.run(6000);
    assert.strictEqual(Socket.made.length, 3, 'a hello nobody answers is given up');
    assert.strictEqual(t.said.at(-1), 'open');
    assert.strictEqual(t.heard.snaps, 1, 'and the round goes on over the next one');
  }
  {
    // the first one of all: said at once that the server cannot be reached, not left at Connecting…
    const t = start();
    t.net.leave();
    mute = true;
    t.heard.fatal = '';
    const n = new Online({ ...(t.net as unknown as { hooks: OnlineHooks }).hooks }, 'server');
    n.start('BCDF', { name: '', colorId: 'blue', dance: 'party' });
    t.run(9000);
    assert.match(t.heard.fatal, /Could not reach/);
    mute = false;
  }
  {
    // what the server said before it had your latest change is marked late: the screen keeps what you chose
    const t = start(true);
    t.rooms.length = 0;
    t.net.meChanged('blue', true, 'party', '');
    t.run(5);
    room.message(t.other!, { t: 'me', name: '', colorId: 'pink', dance: 'wave', ready: false }, now); // (somebody else changes something at the same moment)
    t.run(200);
    assert.ok(t.rooms.length >= 2);
    assert.strictEqual(t.rooms[0].late, true, 'said before it had your change');
    assert.strictEqual(t.rooms[0].m.members.find((x) => x.id === t.net.me)!.colorId, 'gold');
    const last = t.rooms.at(-1)!;
    assert.strictEqual(last.late, false, 'and the answer to it is not');
    assert.strictEqual(last.m.members.find((x) => x.id === t.net.me)!.colorId, 'blue');
    // one the room cannot take is answered all the same (somebody else's robot): the screen is put right
    t.rooms.length = 0;
    t.net.meChanged('pink', true, 'party', '');
    t.run(200);
    assert.strictEqual(t.rooms.length, 1);
    assert.strictEqual(t.rooms[0].late, false);
    assert.strictEqual(t.rooms[0].m.members.find((x) => x.id === t.net.me)!.colorId, 'blue');
    // and the same thing said twice goes out once
    const mes = (): number => Socket.made[0].said.filter((m) => m.t === 'me').length;
    const before = mes();
    for (let i = 0; i < 5; i++) t.net.meChanged('blue', false, 'party', '');
    t.run(200);
    assert.strictEqual(mes(), before + 1);
    for (let i = 0; i < 5; i++) t.net.meChanged('blue', false, 'party', '');
    assert.strictEqual(mes(), before + 1);
  }
  {
    // a slider dragged by the host: a few messages, not one a frame, the last of them where the thumb stopped
    const t = start();
    const sent = (): (ClientMsg & { t: 'setup' })[] => Socket.made[0].said.filter((m) => m.t === 'setup') as (ClientMsg & { t: 'setup' })[];
    t.rooms.length = 0;
    for (let i = 0; i <= 60; i++) {
      t.net.setupChanged({ ...t.net.setup!, itemShare: i });
      t.run(16);
    }
    t.run(400);
    assert.ok(sent().length >= 5 && sent().length <= 10, `${sent().length} messages for a second of dragging`);
    assert.strictEqual(room.setup.itemShare, 60, 'and the last is where it was let go');
    for (const r of t.rooms) assert.ok(r.late || r.m.setup.itemShare === 60, 'every answer before the last one is marked late');
    assert.strictEqual(t.rooms.at(-1)!.late, false);
    // a change waiting to go when the connection drops: hello comes first on the next one, then the change
    t.net.setupChanged({ ...t.net.setup!, itemShare: 30 });
    t.net.setupChanged({ ...t.net.setup!, itemShare: 35 });
    Socket.made[0].closed();
    t.run(1500);
    assert.strictEqual(Socket.made[1].said[0].t, 'hello');
    assert.strictEqual(Socket.made[1].said.filter((m) => m.t === 'setup').length <= 1, true);
    assert.strictEqual(room.members[0].conn !== null, true);
    assert.strictEqual(t.net.setup!.itemShare, room.setup.itemShare, 'and the page and the room agree');
    // Start pressed straight after a change: the change goes first
    t.net.setupChanged({ ...t.net.setup!, cpus: [{ colorId: 'blue', level: 'beginner' }], itemShare: 5 });
    t.net.setupChanged({ ...t.net.setup!, cpus: [{ colorId: 'blue', level: 'beginner' }], itemShare: 10 });
    t.net.send({ t: 'start' });
    t.run(200);
    assert.strictEqual(room.setup.itemShare, 10);
    assert.ok(room.playing, 'and the match starts with it');
  }
  {
    // away while the match ends and another starts without you: your round is over, and you wait in the lobby
    const t = start(true);
    room.message(t.other!, { t: 'setup', setup: { ...room.setup, timerOn: false, lives: 5 } }, now);
    room.message(t.other!, { t: 'start' }, now);
    t.run(3000);
    assert.ok(t.world().tick > 60 && t.heard.rounds === 1);
    const playing = (): boolean => !!(t.net as unknown as { pred: unknown }).pred;
    assert.ok(playing());
    network = false;
    Socket.made[0].closed();
    t.run(100);
    room.message(t.other!, { t: 'lobby' }, now);
    t.join('third', 'white', false);
    room.message(t.other!, { t: 'start' }, now);
    assert.ok(room.playing);
    network = true;
    t.run(6000);
    assert.strictEqual(t.said.at(-1), 'open');
    const m = t.rooms.at(-1)!.m;
    assert.ok(m.playing && !m.members.find((x) => x.id === t.net.me)!.playing, 'a match is on, and this page is not in it');
    assert.strictEqual(playing(), false, 'so its round is over');
    assert.strictEqual(t.heard.snaps, 0);
  }
} finally {
  for (const k of Object.keys(fake)) {
    const was = real[k] as PropertyDescriptor | undefined;
    if (was) Object.defineProperty(globalThis, k, was);
    else delete g[k];
  }
  Date.now = realNow;
  performance.now = realPerf;
}

console.log('connection checks passed');
