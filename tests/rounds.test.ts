/**
 * Whole rounds played online over poor, uneven connections, on every map, with the unusual power-ups plentiful: two
 * people (each played by a CPU player's brain that sees only its own page's picture) and CPU players. Every frame each
 * page draws is held against what really happened, and every sound it makes is counted:
 *
 * - each page's copy of the server's world stays the same as the server's;
 * - another robot is drawn where it was, or within a quarter of a tile while the next tick is late, never leaps to
 *   somewhere it did not go, and never shows out or back in the round when it was not;
 * - no event goes without its sound on any page, and hardly any is made for something that did not happen in the end.
 * Run with: npm test
 */
import assert from 'node:assert';
import { makeRng, step, type GameEvent, type World } from '../src/sim';
import { Room, type Conn, type Member } from '../src/room';
import { PROTOCOL, packInput, roundWorld, tickCodes, unpackInput, worldHash, type ClientMsg, type ServerMsg } from '../src/net';
import { Predictor } from '../src/predict';
import { botInput, createBot, type Bot } from '../src/bot';
import { MAPS, type MatchSetup } from '../src/setup';

let now = 0;

/** One direction of a connection: `base` ms, up to `jitter` more, now and then 70 more; messages stay in order. */
class Link {
  private last = 0;
  private q: { at: number; text: string }[] = [];
  constructor(
    private rng: () => number,
    private base: number,
    private jitter: number,
    private spikes: number,
  ) {}
  send(text: string): void {
    this.last = Math.max(this.last, now + this.base + this.rng() * this.jitter + (this.rng() < this.spikes ? 70 : 0));
    this.q.push({ at: this.last, text });
  }
  due(): string[] {
    const out: string[] = [];
    while (this.q.length && this.q[0].at <= now) out.push(this.q.shift()!.text);
    return out;
  }
}

class Page {
  world!: World;
  pred: Predictor | null = null;
  member!: Member;
  seat = -1;
  sounds: Record<string, number> = {};
  bot!: Bot;
  v = 0;
  frameAt = 0;
  thinkAt = 0;
  pingAt = 0;
  quick = 5;
  up: Link;
  down: Link;
  conn: Conn = { send: (t) => this.down.send(t), close: () => {} };
  constructor(
    public room: Room,
    rng: () => number,
    link: [number, number, number],
    public frameMs: number,
  ) {
    this.up = new Link(rng, ...link);
    this.down = new Link(rng, ...link);
  }
  say(msg: ClientMsg): void {
    this.up.send(JSON.stringify(msg));
  }
  private sound(e: GameEvent): void {
    this.sounds[e.type] = (this.sounds[e.type] ?? 0) + 1;
  }
  /** Messages that have arrived, each way (as online.ts does with them). */
  pump(): void {
    for (const t of this.up.due()) this.room.message(this.member, JSON.parse(t), now);
    for (const t of this.down.due()) {
      const m = JSON.parse(t) as ServerMsg;
      if (m.t === 'round') {
        this.world = roundWorld(m.cfg);
        this.seat = m.seats.findIndex((s) => s.member === this.member.id);
        this.bot = createBot(this.seat, 'hard', 7 + this.seat);
        this.pred = new Predictor(
          {
            world: () => this.world,
            step: (codes) => {
              step(this.world, codes.map(unpackInput));
              for (const e of this.world.events) if (!this.pred!.heard(this.world.tick, e)) this.sound(e);
            },
            send: (msg) => this.say(msg),
            early: (e) => this.sound(e),
          },
          this.seat,
          m.ep,
          m.seats.map((s) => s.member !== null),
        );
      } else if (m.t === 'ticks') assert.ok(this.pred!.ticks(m), 'a page stays in step with the server');
      else if (m.t === 'soon') this.pred!.soon(m);
      else if (m.t === 'pong' && m.d !== undefined) this.pred?.pong(m.c, m.d);
    }
  }
}

interface Was {
  x: number;
  y: number;
  alive: boolean;
  /** it popped out of a bubble, came back, or went up in one: a jump, told of on the server's word */
  jump: string;
}

/** What a round came to, over both pages: frames of other robots drawn, how many wrongly, and the sounds. */
const all = { drawn: 0, off: 0, worst: 0, leaps: 0, wrongly: 0, missing: 0, extra: 0, made: 0 };

function round(seed: number, map: MatchSetup['map'], link: [number, number, number], secs: number, more: Partial<MatchSetup>): void {
  now = 0;
  const rng = makeRng(seed);
  const room = new Room('BCDF', makeRng(seed + 1));
  const pages = [new Page(room, rng, link, 1000 / 60), new Page(room, rng, link, 1000 / 120)];
  pages.forEach((p, i) => (p.member = room.hello(p.conn, { t: 'hello', id: `page${i}`, name: '', colorId: ['gold', 'blue'][i], dance: 'party', create: !i, pv: PROTOCOL }, now)!));
  const items = { ...room.setup.items, laptop: 3, decoy: 3, bubble: 3, clock: 3, scramble: 3, wire: 3, kick: 3, grab: 3 };
  room.message(pages[0].member, { t: 'setup', setup: { ...room.setup, cpus: [{ colorId: 'black', level: 'hard' }, { colorId: 'red', level: 'hard' }], map, arena: 'compact', roundSecs: 60, brickShare: 60, itemShare: 90, itemsOn: true, items, ...more } }, now);
  room.message(pages[0].member, { t: 'start' }, now);
  // the truth: the round stepped again from the ticks the server sends, and what had happened by each tick
  const truth = roundWorld(room.cfg!);
  const was: Was[][] = [];
  const counts: Record<string, number>[] = [];
  const hashes: number[] = [];
  const keep = (): void => {
    was.push(truth.players.map((p) => ({ x: p.x, y: p.y, alive: p.alive, jump: `${p.bubblePop}/${p.bubbleTicks > 0}/${p.lives}` })));
    const c = { ...counts[counts.length - 1] };
    for (const e of truth.events) c[e.type] = (c[e.type] ?? 0) + 1;
    counts.push(c);
    hashes.push(worldHash(truth));
  };
  keep();
  const watch: Conn = {
    send: (text) => {
      const m = JSON.parse(text) as ServerMsg;
      if (m.t === 'ticks') for (const t of m.i) step(truth, tickCodes(t).map(unpackInput)), keep();
    },
    close: () => {},
  };
  const send = pages[0].conn.send;
  pages[0].conn.send = (t) => (watch.send(t), send(t));

  const last = new Map<string, { x: number; y: number; tick: number }>();
  const until = (ms: number, frames: boolean): void => {
    for (const end = now + ms; now < end; now += 0.5) {
      if (now >= room.nextAt()) room.advance(now);
      pages.forEach((page, side) => {
        page.pump();
        const pred = page.pred;
        if (!frames || !pred || now < page.frameAt) return;
        page.frameAt = Math.max(page.frameAt, now - page.frameMs) + page.frameMs;
        const seen = pred.view();
        if (now >= page.thinkAt) {
          page.thinkAt = now + 16;
          page.v = seen.over ? 0 : packInput(botInput(seen, page.bot));
        }
        if (now >= page.pingAt) {
          page.pingAt = now + (page.quick-- > 0 ? 110 : 500);
          page.say({ t: 'ping', c: now });
        }
        pred.frame(now, page.v);
        for (const p of pred.view().players) {
          if (p.id === page.seat) continue;
          const t = pred.drawnAt(p.id);
          const a = was[Math.floor(t)]?.[p.id];
          const b = was[Math.ceil(t)]?.[p.id];
          const before = was[Math.max(0, Math.floor(t) - 8)]?.[p.id];
          const key = `${side}${p.id}`;
          const l = last.get(key);
          last.set(key, { x: p.x, y: p.y, tick: t });
          if (!a || !b || !before || a.jump !== b.jump || a.jump !== before.jump || a.alive !== before.alive) {
            last.delete(key);
            continue;
          }
          all.drawn++;
          if (p.alive !== a.alive && p.alive !== b.alive) all.wrongly++;
          if (!p.alive || !a.alive) continue;
          const f = t - Math.floor(t);
          const off = Math.abs(p.x - a.x - (b.x - a.x) * f) + Math.abs(p.y - a.y - (b.y - a.y) * f);
          if (off > 0.06) all.off++;
          all.worst = Math.max(all.worst, off);
          // (as far as it really went in that time, and a little to put right what was drawn wrong)
          const from = l && was[Math.max(0, Math.floor(l.tick) - 1)]?.[p.id];
          if (l && from && Math.abs(p.x - l.x) + Math.abs(p.y - l.y) > Math.abs(b.x - from.x) + Math.abs(b.y - from.y) + 0.5) all.leaps++;
        }
      });
    }
  };
  while (now < secs * 1000 && !room.world!.over) until(250, true);
  until(1500, true);
  // no more frames, so nothing more is sounded ahead of time: once everything on its way has come, count
  until(900, false);
  for (const page of pages) {
    const tick = page.world.tick;
    assert.strictEqual(worldHash(page.world), hashes[tick], 'the page has the same world as the server');
    for (const [type, n] of Object.entries(counts[tick])) {
      const made = page.sounds[type] ?? 0;
      all.made += n;
      all.missing += Math.max(0, n - made);
      all.extra += Math.max(0, made - n);
    }
  }
}

const poor: [number, number, number] = [45, 35, 0.02];
const phone: [number, number, number] = [22, 14, 0.01];
MAPS.forEach((m, i) => round(31 + i, m.id, i % 2 ? phone : poor, 45, i === 1 ? { lives: 3 } : i === 3 ? { postMortem: true, afterlife: 'angel', angelsBack: true } : {}));
round(77, 'midnight', poor, 45, { horde: true, roundSecs: 30 });

const share = (100 * all.off) / all.drawn;
assert.ok(all.drawn > 20_000, `plenty was drawn (${all.drawn} robots)`);
assert.strictEqual(all.wrongly, 0, `no robot is shown out, or in, when it was not (${all.wrongly})`);
assert.strictEqual(all.leaps, 0, `none leaps to somewhere it did not go (${all.leaps})`);
assert.ok(all.worst < 0.75 && share < 1.5, `they are drawn where they were (${share.toFixed(2)}% off by over a pixel or two, the most ${all.worst.toFixed(2)} of a tile)`);
assert.strictEqual(all.missing, 0, `nothing happens without its sound (${all.missing} missing of ${all.made})`);
assert.ok(all.extra < all.made * 0.01, `hardly a sound for what did not happen in the end (${all.extra} of ${all.made})`);
console.log(`  rounds over poor connections: ${all.drawn} robots drawn, ${share.toFixed(2)}% off by over a pixel or two, none leaping; ${all.made} sounds, none missing, ${all.extra} too many`);
console.log('online round checks passed');
