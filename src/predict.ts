/**
 * Online: this page's side of a round, and what makes it feel as quick as playing on this screen
 * (docs/ONLINE.md). Pure: no DOM and no clock of its own (the time is handed in), so tests run it against a
 * room over a made-up slow, uneven connection (tests/predict.test.ts).
 *
 * The page keeps two worlds.
 *
 * - **The server's** (`hooks.world()`): stepped only with the inputs the server sends, tick by tick, the
 *   moment they arrive. It is always right, and a little in the past. Scores, results and checksums use it.
 * - **The picture** (`view()`): that world copied and played on to the tick it is now, with what you have
 *   pressed since. Your own robot moves in it at once, and bombs, blasts and falling blocks are on time for
 *   it. It is thrown away and worked out again every time the server says more, so it cannot drift.
 *
 * **Your presses.** Each press says which tick it is for (the picture's next one), and the server keeps it
 * until then (`InputQueue` in net.ts, the same lines on both sides). So when the tick comes back from the
 * server it is the tick the picture already showed, and nothing moves. A press that arrives after its tick is
 * taken in on the next: the server's acks say how far it has got, the picture is worked out again from that,
 * and your robot shifts by a tick's walk, about a pixel.
 *
 * **The clock.** The picture runs ahead of the server's ticks by the trip there and back, so that presses
 * arrive just before their tick. Pings measure it: each pong says where the round's clock stood when the ping
 * arrived, which gives how far ahead this page must run for a press sent then to be `MARGIN` ticks early. The
 * page runs at the slowest of the last few (one freak ping aside), and moves there gently: a little faster or
 * slower for a moment, never a jump back.
 *
 * **The other robots** (`other`) are drawn a little in the past, where they are known to have been, so they walk
 * evenly however unevenly the ticks arrive. How little decides how soon you see a friend move, so
 * (the owner's ask, 29 December 2026: friends' moves sooner):
 *
 * - The server passes each person's press on the moment it has it (`soon`), `MARGIN` ticks before it is played.
 *   So where the other people will be on those next few ticks is known too, not guessed, and they are drawn
 *   there. (A CPU player presses nothing ahead of its tick: the server's last word is all there is.)
 * - They are kept back by how late the server's ticks usually are (`LATE_SHARE` of them), not by the worst lately.
 *   When one does come later than that, a robot walks on the way it was going for the few ticks missing
 *   (`WALK_ON`), and if it had turned meanwhile it is put right over a few frames (`PUT_RIGHT`), about a pixel or two.
 * - Decoys walk by inputs only the server has, so while a robot has decoys out it is drawn as the server last
 *   said, at the same tick as they are: drawn any sooner it would move a moment before them, and give itself away.
 */
import { BACK, TICK_HZ, cloneWorld, step, walkRobot, type Decoy, type Dir, type GameEvent, type Player, type PlayerInput, type World } from './sim';
import { IN_A, IN_ALL, IN_B, newQueue, takeInput, tickCodes, unpackInput, worldHash, type ClientMsg, type InputQueue, type ServerMsg, type StampedInput } from './net';

export const TICK_MS = 1000 / TICK_HZ;
/**
 * A press should reach the server this many ticks before its tick, by the slowest recent ping. (It was 2 until 29
 * December 2026. A third halves the presses that come too late, and costs nothing to look at: the others' presses
 * are passed on when they arrive, not when they are played.)
 */
export const MARGIN = 3;
/** So what the other people press is known this many ticks past the server's last. */
const KNOWN = MARGIN;
/** The picture never runs further than this past the server's last tick (when the connection stalls, it waits). */
export const MAX_AHEAD = 40;
/** Pongs remembered for the clock (they come twice a second in a round). */
const PONGS = 10;
/** The clock moves to where it should be at most this fast: a quarter faster, a twentieth slower. */
const SPEED_UP = 0.25;
const SLOW_DOWN = 0.05;
/** Further behind than this (half a second), it jumps ahead instead. */
const SNAP = 30;
/** The worst the server's ticks have lately been late by is forgotten at this many ticks a second. */
const DELAY_EASE = 1;
/** The others are kept back far enough for this share of the server's last LATE_KEEP ticks to have come in time. */
const LATE_SHARE = 0.93;
const LATE_KEEP = 180;
/** (all of them, until this many have come) */
const LATE_FEW = 30;
/** That moves by at most this many ticks a second: further back when ticks start coming later, closer again after. */
const BACK_OFF = 15;
const CLOSE_IN = 2;
/** When a tick is later still, a robot walks on the way it was going: for at most this many ticks, and this many tiles. */
const WALK_ON = 6;
const WALK_FAR = 0.25;
/** What is left, after each tick's time, of the difference when a robot was drawn a little wrong. */
const PUT_RIGHT = 0.6;
/** A difference this small (tiles: under a third of a page pixel) is simply put right... */
const HAIR = 0.012;
/** ...and one this big is a jump (back from a knock-out, landed from a bubble), and is drawn as one. */
const JUMP = 0.6;
/**
 * A frame's reading of the clock is kept this far (in ticks) from the moment one tick turns into the next
 * (`lean`, in `frame`): read right on that edge, a frame a hair early shows the same tick as the last one
 * and the next shows two, and everything that moves judders.
 */
const EDGE = 0.15;
/** Ticks of history kept (the other robots, what was guessed). */
const RING = 128;
/** A sound made ahead of the server answers for the server's word on it up to this many ticks either side (a late press shifts what it does). */
const SAME = 10;

/** One of the other robots, as this page draws it. */
interface Other {
  /** a person's presses as the server holds them (its queue, mirrored), or null for a CPU player, whose are not known ahead */
  q: InputQueue | null;
  /** the same, played on to the last tick they are known for (`stepOn`) */
  then: InputQueue | null;
  /** past that: the ticks it has been walked on for (`on`) */
  ahead: Player[];
  walked: InputQueue | null;
  /** the tick it was last drawn at (never an earlier one again: a part of a tick while the cushion moves), and where that was */
  tick: number;
  x: number;
  y: number;
  /** what is left of a difference being put right */
  dx: number;
  dy: number;
}

/** A sound made in the picture, until the server's word on it comes. */
interface Made {
  /** the tick the picture has it on */
  tick: number;
  type: GameEvent['type'];
  /** who did it (-1: nobody in particular), and on which tile (-1: not said) */
  player: number;
  tile: number;
  /** found again in the picture as it was last worked out */
  found: boolean;
}
const whoOf = (e: GameEvent): number => ('player' in e ? e.player : -1);
const tileOf = (e: GameEvent): number => ('cx' in e ? e.cy * 64 + e.cx : -1);

export interface PredictHooks {
  /** the world as the server has it (stepped only by `step`) */
  world(): World;
  /** step that world one tick with the server's inputs (main.ts: its sounds, the score, the result) */
  step(codes: number[]): void;
  /** a press, to the server */
  send(msg: ClientMsg): void;
  /** something happened in the picture ahead of the server's word on it: play its sound now */
  early(e: GameEvent): void;
}

export class Predictor {
  /** your place in the round */
  readonly me: number;
  private hooks: PredictHooks;
  private epoch: number;

  // the clock: the picture's tick is now / TICK_MS + off
  private needs: number[] = [];
  private off = NaN;
  private slewAt = 0;
  /** the clock is read this much ahead (under a tick), so frames fall in the middle of a tick: see EDGE */
  private lean = 0;

  // your presses: those sent and not yet taken in by the server, and what the server holds for you
  private n = 0;
  private lastV = 0;
  private sent: StampedInput[] = [];
  private ackedV = 0;

  // the picture
  /** the tick the picture is at */
  head: number;
  private pred: World | null = null;
  /** the server's tick it was played on from */
  private from = 0;
  private q: InputQueue = newQueue();
  private dirty = true;
  private shown: World | null = null;
  /** what everyone was last pressing, by the server (the others keep their buttons as they were in the picture) */
  private lastCodes: number[] = [];

  // the other robots: where the server said they were, tick by tick (their decoys too), and where the presses
  // passed on ahead of their tick will take the people
  private hist: ({ tick: number; players: Player[]; decoys: Decoy[] } | undefined)[] = new Array(RING);
  private next: ({ tick: number; players: (Player | undefined)[] } | undefined)[] = new Array(RING);
  /** each of them as it is drawn; null for you */
  private others: (Other | null)[];
  // how late the server's ticks are: how many of the last LATE_KEEP were 0, 1, 2... behind the picture; the most
  // they have been lately; and how far back the others are kept
  private lateRing = new Uint8Array(LATE_KEEP);
  private lateOf = new Uint16Array(MAX_AHEAD + 1);
  private lateN = 0;
  private lateAt = 0;
  private worst = 0;
  private usual = 0;
  private frameAt = 0;
  /** the tick your own decoys are drawn at (they wait for the server's word too) */
  private decoyTick = 0;

  /** sounds made ahead of the server's word on them */
  private made: Made[] = [];
  /** what the picture took you to be pressing on each tick, to count the times it was wrong */
  private guess = new Int16Array(RING).fill(-1);
  private guessTick = new Int32Array(RING).fill(-1);

  /** checksums compared with the server's, and how many differed */
  checks = 0;
  misses = 0;
  /** ticks on which the server had you pressing something other than the picture showed (a press arrived late) */
  corrections = 0;

  /** `people`: which places in the round are people's (the others are CPU players) */
  constructor(hooks: PredictHooks, me: number, epoch: number, people: boolean[] = []) {
    this.hooks = hooks;
    this.me = me;
    this.epoch = epoch;
    const w = hooks.world();
    this.head = w.tick;
    this.lateAt = w.tick;
    this.decoyTick = w.tick;
    this.others = w.players.map((p, i) =>
      i === me ? null : { q: people[i] ? newQueue() : null, then: null, ahead: [], walked: null, tick: w.tick, x: p.x, y: p.y, dx: 0, dy: 0 },
    );
    this.record(w);
  }

  // ---------------------------------------------------------------- from the server

  /**
   * The server's inputs for the next ticks: its world is stepped with them at once. False if they do not
   * follow on, or this page's world turns out not to be the server's: the whole world is needed.
   */
  ticks(m: Extract<ServerMsg, { t: 'ticks' }>): boolean {
    if (m.from !== this.hooks.world().tick + 1) return false;
    for (const text of m.i) {
      const codes = tickCodes(text);
      this.hooks.step(codes);
      const w = this.hooks.world();
      this.lastCodes = codes;
      this.record(w);
      for (let i = 0; i < this.others.length; i++) {
        const q = this.others[i]?.q;
        // (the server's word is the last: it is told of nothing we were not, but it lets go of everything a person
        // held when their connection drops, and once the round is decided)
        if (q && takeInput(q, w.tick) !== (codes[i] ?? 0)) this.others[i]!.q = newQueue(codes[i] ?? 0, q.pending);
      }
      const g = w.tick % RING;
      if (this.guessTick[g] === w.tick && this.guess[g] !== (codes[this.me] ?? 0)) this.corrections++;
      if (m.sum && m.sum[0] === w.tick) {
        this.checks++;
        if (worldHash(w) !== m.sum[1]) {
          this.misses++;
          return false;
        }
      }
    }
    if (m.a) this.ack(m.a[this.me] ?? 0);
    this.dirty = true;
    return true;
  }

  /** Another person's press, passed on ahead of the tick it is for. */
  soon(m: Extract<ServerMsg, { t: 'soon' }>): void {
    const q = this.others[m.s]?.q;
    if (!q) return;
    q.pending.push({ k: m.k, v: m.v, n: m.n });
    this.dirty = true;
  }

  /** The server has taken in your presses up to number `n`. */
  private ack(n: number): void {
    while (this.sent.length && this.sent[0].n <= n) this.ackedV = this.sent.shift()!.v & IN_ALL;
  }

  /** Keep where everyone is after this tick, for drawing the others a few ticks back (the decoys too). */
  private record(w: World): void {
    this.hist[w.tick % RING] = { tick: w.tick, players: w.players.map((p) => ({ ...p })), decoys: w.decoys.map((d) => ({ ...d })) };
  }

  /**
   * A pong: the ping sent at `sentAt` (the time `frame` is given, in milliseconds) reached the server when the
   * round's clock stood at `due` ticks.
   */
  pong(sentAt: number, due: number): void {
    // the offset that would have had a press sent then arrive MARGIN ticks ahead of its tick
    this.needs.push(due + MARGIN - sentAt / TICK_MS);
    if (this.needs.length > PONGS) this.needs.shift();
  }

  // ---------------------------------------------------------------- every frame

  /**
   * Once a frame: `now` in milliseconds, `v` what you are pressing (packInput). Sends a press when it changes,
   * moves the picture on to the tick it is now, and makes the world to draw (`view`).
   */
  frame(now: number, v: number): void {
    const base = this.hooks.world();
    if (v !== this.lastV) {
      // for the picture's next tick: this frame's, when a new tick has come round
      this.lastV = v;
      const m: StampedInput = { k: this.head + 1, v, n: ++this.n };
      this.sent.push(m);
      if (!this.dirty) this.q.pending.push(m);
      this.hooks.send({ t: 'in', v, k: m.k, n: m.n, e: this.epoch });
    }
    this.slew(now);
    let want = base.tick;
    if (!Number.isNaN(this.off)) {
      // Which tick is it now? Frames come a tick apart (on most screens), each at the same point in its tick.
      // If that point is right where one tick turns into the next, the smallest wobble in a frame's time (a
      // phone gives them in whole milliseconds) shows one tick twice and then skips one. So when a frame
      // falls near that edge the reading is leaned, once, to put frames in the middle of a tick: always
      // forwards, by under a tick (16 ms), so a press is never stamped for an earlier tick than it would
      // have been and reaches the server no later for its tick.
      const exact = now / TICK_MS + this.off;
      const at = exact + this.lean - Math.floor(exact + this.lean); // 0 to 1: where in its tick this frame falls
      if (at < EDGE || at > 1 - EDGE) {
        this.lean += 0.5 - at;
        this.lean -= Math.floor(this.lean);
      }
      want = Math.floor(exact + this.lean);
    }
    this.head = Math.max(this.head, base.tick, Math.min(want, base.tick + MAX_AHEAD));

    let w = this.pred;
    if (!w || this.dirty || w.tick < base.tick || w.tick > this.head) w = this.rebuild(base);
    while (w.tick < this.head) this.stepOn(w);

    // how late the server's ticks are: the most lately, and what most of them are within
    const since = Math.max(0, now - this.frameAt);
    this.frameAt = now;
    const gap = this.head - base.tick;
    this.worst = Math.max(gap, this.worst - (since / 1000) * DELAY_EASE);
    if (this.head > this.lateAt) {
      this.lateAt = this.head;
      this.note(gap);
    }
    const usual = this.mostly();
    if (this.lateN < LATE_FEW) this.usual = Math.max(this.usual, usual);
    else this.usual += Math.max(-CLOSE_IN * (since / 1000), Math.min(BACK_OFF * (since / 1000), usual - this.usual));

    const players = w.players.map((p, i) => (i === this.me ? p : this.other(i, base, w, since)));
    // (a bomb one of them carries sits on that robot's head)
    const bombs = w.bombs.some((b) => b.state === 'held' && b.heldBy !== this.me)
      ? w.bombs.map((b) => (b.state === 'held' && b.heldBy !== this.me && players[b.heldBy] ? { ...b, x: players[b.heldBy].x, y: players[b.heldBy].y } : b))
      : w.bombs;
    this.decoyTick = Math.max(this.decoyTick, Math.min(base.tick, this.head - Math.ceil(this.worst)));
    this.shown = { ...w, players, bombs, decoys: this.decoys(base, w) };
  }

  /** A tick of the picture was this far past the server's last. */
  private note(gap: number): void {
    const g = Math.min(gap, MAX_AHEAD);
    const at = this.lateN++ % LATE_KEEP;
    if (this.lateN > LATE_KEEP) this.lateOf[this.lateRing[at]]--;
    this.lateRing[at] = g;
    this.lateOf[g]++;
  }
  /** What LATE_SHARE of those were within. */
  private mostly(): number {
    let left = Math.min(this.lateN, LATE_KEEP) * (this.lateN < LATE_FEW ? 1 : LATE_SHARE);
    for (let g = 0; g < MAX_AHEAD; g++) if ((left -= this.lateOf[g]) <= 0) return g;
    return MAX_AHEAD;
  }

  /** Does the server's world, or what is drawn of it a few ticks back, have decoys of robot `i`'s? */
  private hasDecoys(i: number, base: World): boolean {
    if (base.decoys.some((d) => d.id === i)) return true;
    const h = this.hist[Math.floor(this.others[i]!.tick) % RING];
    return !!h && h.decoys.some((d) => d.id === i);
  }

  /** Robot `i`, one of the others, as it is drawn this frame. */
  private other(i: number, base: World, w: World, since: number): Player {
    const o = this.others[i]!;
    const now = base.players[i];
    const known = Math.min(o.q ? KNOWN : 0, this.head - base.tick);
    const decoys = this.hasDecoys(i, base);
    // one that does not walk about (up in its plane, an angel on the wall) has no way to be walked on
    const walks = !now.flying && !(now.angel && base.tick >= now.angelFrom);
    let t: number;
    if (decoys) t = Math.min(base.tick, this.head - Math.ceil(this.worst));
    else if (!walks) t = Math.min(base.tick + known, this.head - Math.max(0, Math.ceil(this.worst) - known));
    else t = Math.min(base.tick + known + WALK_ON, this.head - Math.max(0, this.usual - known));
    const was = o.tick;
    // never back to an earlier tick: when it is to be drawn further back from now on, it waits for that
    t = Math.max(was, t);
    if (decoys) {
      // exactly where the server said, as its decoys are: a whole tick, and nothing left to put right
      t = Math.ceil(t);
      o.dx = o.dy = 0;
    } else if (since > 0) {
      // where it was drawn last frame, against where that tick is now known to have had it
      const then = this.at(i, was, base);
      this.amend(o, o.x - then.x, o.y - then.y);
      // closer to now than a frame brings it (its decoys are gone, its plane is home): it gets there evenly too
      const leap = t - was - Math.max(1, (since / TICK_MS) * 1.5);
      if (leap > 1) {
        const from = this.at(i, t - leap, base);
        const to = this.at(i, t, base);
        this.amend(o, from.x - to.x, from.y - to.y);
      }
      const keep = PUT_RIGHT ** (since / TICK_MS);
      o.dx *= keep;
      o.dy *= keep;
      if (Math.abs(o.dx) + Math.abs(o.dy) < HAIR) o.dx = o.dy = 0;
    }
    const p = this.at(i, t, base);
    o.tick = t;
    o.x = p.x;
    o.y = p.y;
    // (the moments it is waiting for, coming back or appearing as an angel, are told in ticks: moved on to the
    // picture's tick, which is ahead of its own, so those are drawn at their own pace too)
    const shift = p.respawnAt >= 0 || p.angel ? Math.round(w.tick - t) : 0;
    if (!shift && !o.dx && !o.dy) return p;
    return { ...p, x: p.x + o.dx, y: p.y + o.dy, respawnAt: p.respawnAt >= 0 ? p.respawnAt + shift : p.respawnAt, angelFrom: p.angelFrom + shift };
  }
  /** Something to put right: added to what is left of the last, unless it is a jump. */
  private amend(o: Other, dx: number, dy: number): void {
    if (Math.abs(dx) + Math.abs(dy) < JUMP) {
      o.dx += dx;
      o.dy += dy;
    } else o.dx = o.dy = 0;
  }

  /** Robot `i` at tick `t`, by what is known now. Between two ticks (the cushion is moving), part of the way. */
  private at(i: number, t: number, base: World): Player {
    const from = Math.floor(t);
    const p = this.on(i, from, base);
    const f = t - from;
    if (f < 1e-6) return p;
    const n = this.on(i, from + 1, base);
    if (Math.abs(n.x - p.x) + Math.abs(n.y - p.y) > JUMP) return f < 0.5 ? p : n;
    return { ...(f < 0.5 ? p : n), x: p.x + (n.x - p.x) * f, y: p.y + (n.y - p.y) * f };
  }
  /**
   * Robot `i` on tick `t`: as the server said; as the presses already here will have it; or, past those, walked on
   * the way it was going, by the rules' own walking on a copy of it (with `canKick` off nothing else is touched).
   */
  private on(i: number, t: number, base: World): Player {
    if (t <= base.tick) {
      const h = this.hist[t % RING];
      return h && h.tick === t ? h.players[i] : base.players[i];
    }
    const o = this.others[i]!;
    const last = base.tick + (o.q ? KNOWN : 0);
    const n = this.next[Math.min(t, last) % RING];
    const p = (o.q && n && n.tick === Math.min(t, last) && n.players[i]) || base.players[i];
    if (t <= last) return p;
    const w = this.pred;
    if (!w || !p.alive || p.bubbleTicks || p.flying || w.over) return p;
    if (!o.ahead.length && o.then) o.walked = { ...o.then, pending: o.then.pending.slice() };
    while (o.ahead.length < t - last) {
      const g = { ...(o.ahead[o.ahead.length - 1] ?? p), canKick: false };
      const code = o.walked ? takeInput(o.walked, last + o.ahead.length + 1) : (this.lastCodes[i] ?? 0);
      const dir = unpackInput(code).dir;
      if (Math.abs(g.x - p.x) + Math.abs(g.y - p.y) < WALK_FAR) walkRobot(w, g, (g.scrambleTicks > 0 ? BACK[dir] : dir) as Dir);
      if (g.safeTicks > 0) g.safeTicks--;
      g.canKick = p.canKick;
      o.ahead.push(g);
    }
    return o.ahead[t - last - 1];
  }

  /**
   * The decoys: each where the server said it was at the very tick its robot is drawn at (yours a few ticks back:
   * they walk by inputs only the server has, so in the picture they would stand still). One that has only just
   * appeared in the picture, from a decoy you picked up there, stands where it appeared until the server's word on
   * it comes.
   */
  private decoys(base: World, w: World): Decoy[] {
    const mine = this.hist[this.decoyTick % RING];
    if (!w.decoys.length && !base.decoys.length && !mine?.decoys.length && !this.others.some((o) => o && this.hist[Math.floor(o.tick) % RING]?.decoys.length)) return w.decoys;
    const out = w.decoys.filter((d) => d.id === this.me && d.born > this.decoyTick);
    for (let i = 0; i < w.players.length; i++) {
      const t = i === this.me ? this.decoyTick : this.others[i]!.tick;
      const h = this.hist[t % RING];
      if (!h || h.tick !== t) continue; // (just picked up: its robot is still ahead of the server's word on them)
      const shift = w.tick - t;
      for (const d of h.decoys) if (d.id === i) out.push(shift ? { ...d, born: d.born + shift, popped: d.popped >= 0 ? d.popped + shift : -1 } : d);
    }
    return out;
  }

  /** Move the clock towards where the pongs say it should be. */
  private slew(now: number): void {
    if (!this.needs.length) return;
    // the slowest recent ping; with enough of them, one freak is left out
    const sorted = [...this.needs].sort((a, b) => b - a);
    const target = sorted.length >= 5 ? sorted[1] : sorted[0];
    const dt = Math.max(0, now - this.slewAt) / TICK_MS;
    this.slewAt = now;
    const d = target - this.off;
    if (Number.isNaN(this.off) || d > SNAP) this.off = target;
    else this.off += Math.max(-SLOW_DOWN * dt, Math.min(SPEED_UP * dt, d));
  }

  /** The picture afresh: the server's world, to be played on with the presses it has not taken in yet. */
  private rebuild(base: World): World {
    const w = cloneWorld(base);
    // nothing is decided for the others in the picture: what happens to them is the server's to say
    for (const p of w.players) if (p.id !== this.me) p.safeTicks = Math.max(p.safeTicks, MAX_AHEAD + 2);
    this.q = newQueue(this.ackedV, this.sent.slice());
    for (const o of this.others) {
      if (!o) continue;
      o.then = o.q && { ...o.q, pending: o.q.pending.slice() };
      o.ahead.length = 0;
    }
    // the sounds made so far: each is looked for again as the picture is played on; one that has had no word from the
    // server long after its time was a mistake
    this.made = this.made.filter((m) => m.tick >= base.tick - SAME);
    for (const m of this.made) m.found = false;
    this.from = base.tick;
    this.pred = w;
    this.dirty = false;
    return w;
  }

  /**
   * The picture one tick on: your presses as the server will take them in, and the other people's for as long as
   * they are known. Past that, and the CPU players all along, keep still.
   */
  private stepOn(w: World): void {
    const t = w.tick + 1;
    const code = takeInput(this.q, t);
    const mine = w.over ? 0 : code; // (once the round is decided nobody is asked for anything)
    const known = t <= this.from + KNOWN;
    // (another player flying a plane presses nothing past that: its bombs come when the server says so, as its
    // plane is drawn where it is known to have been)
    const inputs: PlayerInput[] = w.players.map((p, i) => {
      if (i === this.me) return unpackInput(mine);
      const q = this.others[i]?.then;
      if (q && known) {
        const c = takeInput(q, t);
        return unpackInput(w.over ? 0 : c);
      }
      return unpackInput(p.flying ? 0 : (q ? q.held : (this.lastCodes[i] ?? 0)) & (IN_A | IN_B));
    });
    step(w, inputs);
    if (known) this.next[t % RING] = { tick: t, players: w.players.map((p, i) => (this.others[i]?.q ? this.kept(p, this.hooks.world().players[i], t - this.from) : undefined)) };
    const g = t % RING;
    this.guess[g] = mine;
    this.guessTick[g] = t;
    // sounds: made now, the first time the picture has them (as it reaches this tick, or when a friend's press that
    // had not got here yet turns out to be for a tick it has passed). Worked out again, it finds them made; and so
    // does the server's word on them (heard)
    for (const e of w.events) {
      if (!this.foreseen(e)) continue;
      const m = this.nearest(t, e, true);
      if (m) {
        m.found = true;
        m.tick = t;
      } else {
        this.made.push({ tick: t, type: e.type, player: whoOf(e), tile: tileOf(e), found: true });
        this.hooks.early(e);
      }
    }
  }
  /** The sound made for this event of tick `t`, or near enough to it to be the same one (`fresh`: not found again yet). */
  private nearest(t: number, e: GameEvent, fresh: boolean): Made | undefined {
    let best: Made | undefined;
    for (const m of this.made) {
      if (m.type !== e.type || (fresh && m.found) || Math.abs(m.tick - t) > SAME) continue;
      if (m.player !== whoOf(e) || m.tile !== tileOf(e)) continue;
      if (!best || Math.abs(m.tick - t) < Math.abs(best.tick - t)) best = m;
    }
    return best;
  }
  /**
   * Another person's robot as the picture has it `ahead` ticks past the server's last word on it (`was`), to be
   * drawn. If the picture has it knocked out, back, turned or in a bubble by then, that is still the server's to
   * say, and it stays as it was until it does. (In the picture it is safe from blasts, `rebuild`; it is not to be
   * drawn blinking for that.)
   */
  private kept(p: Player, was: Player, ahead: number): Player {
    if (p.alive !== was.alive || p.lives !== was.lives || p.zombie !== was.zombie || p.angel !== was.angel || !p.bubbleTicks !== !was.bubbleTicks) return was;
    return { ...p, safeTicks: Math.max(0, was.safeTicks - ahead) };
  }

  /**
   * Things the picture can know ahead of the server: what you do, what the others do on the ticks their presses are
   * known for, and what follows from bombs already down.
   */
  private foreseen(e: GameEvent): boolean {
    switch (e.type) {
      case 'place':
      case 'explode':
      case 'kick':
      case 'lift':
      case 'throw':
      case 'land':
      case 'bounce':
      case 'block':
      case 'tnt':
      case 'bell':
      case 'train':
      case 'alarm':
      case 'reverse':
      case 'breach': // (the Zombies mode: a gate breaks open on time, whatever anyone does)
        return true;
      case 'pickup':
      case 'decoy':
      case 'wire':
      case 'pop': // (a bubble pops on time, wherever it has drifted)
        return e.player === this.me;
      default:
        return false;
    }
  }

  /** Was this event of the server's tick `tick` already sounded in the picture? (Each early sound answers once.) */
  heard(tick: number, e: GameEvent): boolean {
    if (!this.made.length || !this.foreseen(e)) return false;
    const m = this.nearest(tick, e, false);
    if (!m) return false;
    this.made.splice(this.made.indexOf(m), 1);
    return true;
  }

  /** The world to draw: the picture, with the other robots a little in the past (`other`). */
  view(): World {
    return this.shown ?? this.hooks.world();
  }

  /** The tick robot `i` is drawn at, for tests (part of one while it is being moved closer to now, or further back). */
  drawnAt(i: number): number {
    return this.others[i]?.tick ?? this.head;
  }

  /** How it is going, for the menu and for tests. */
  stats(): { ahead: number; behind: number; synced: boolean; corrections: number; checks: number; misses: number } {
    let behind = 0;
    for (const o of this.others) if (o) behind = Math.max(behind, this.head - o.tick);
    return {
      /** ticks the picture is ahead of the server's last */
      ahead: this.head - this.hooks.world().tick,
      /** ticks back the other robots are drawn (the one furthest back) */
      behind: Math.round(behind),
      synced: !Number.isNaN(this.off),
      corrections: this.corrections,
      checks: this.checks,
      misses: this.misses,
    };
  }
}
