/**
 * The game page's side of online play: the connection to a room on the server. main.ts owns the screens and
 * the server's world; predict.ts runs the round on this page. docs/ONLINE.md explains the design, net.ts the
 * messages.
 *
 * - Connecting: a room is made (`create`) or joined by its code. A page has an id of its own for the rest of
 *   the time it is open (sessionStorage), so a dropped connection comes back as the same person, in the same
 *   place, and is sent the round as it is.
 * - A round: the server sends what everyone pressed on each tick, and the server's world is stepped with them
 *   the moment they arrive (`Predictor.ticks`). What is drawn is a picture run on from it to now, with your
 *   own presses (`frame`, `view`), so your robot answers at once and moves evenly whatever the connection does.
 *   Every half second the server's checksum is compared with this page's world; if they differ, the page asks
 *   for the whole world and carries on from it.
 * - Pings: every 15 seconds to keep the connection open; in a round twice a second, to keep the picture's
 *   clock in step with the server's (predict.ts).
 * - A connection that goes silent without closing (`listen`, `ask`): a phone going from Wi-Fi to mobile data can
 *   leave one looking open that is long dead. Another is made beside it (`second`), and whichever speaks first is
 *   kept: so one that was only slow loses nothing, and a dead one costs about two seconds of a round.
 */
import { PROTOCOL, makeCode, parseMsg, type BellAnswer, type ClientMsg, type MemberInfo, type Score, type Seat, type ServerMsg, type WorldData } from './net';
import { Predictor } from './predict';
import type { GameEvent, World, WorldConfig } from './sim';
import type { MatchSetup } from './setup';
import type { DanceId } from './dances';

export interface OnlineHooks {
  /**
   * the room changed: who is in it, the host, the setup, whether a match is on. `late`: the server said this before it
   * had your latest change (its answer to that is still to come), so what it says of the setup, your robot and Ready
   * is older than what this page shows
   */
  room(msg: Extract<ServerMsg, { t: 'room' }>, late: boolean): void;
  /** a round starts */
  round(cfg: WorldConfig, seats: Seat[], score: Score): void;
  /** the whole world, to carry on from (after a dropped connection, or out of step) */
  snap(world: WorldData, seats: Seat[], score: Score): void;
  /** the server's world, as this page has it (null between rounds) */
  world(): World | null;
  /** step that world once, with these inputs (packInput codes, one per player) */
  step(codes: number[]): void;
  /** something happened in the picture ahead of the server's word on it: play its sound now */
  early(e: GameEvent): void;
  /** connecting, connected, or the connection dropped and is being tried again */
  status(s: 'connecting' | 'open' | 'lost'): void;
  /** something went wrong. `fatal`: the room is gone for this page (no room with that code, full...). */
  error(why: string, fatal: boolean): void;
  /** the answer to the host's bell (Tell friends): how it went, the server's line, how many friends were rung */
  bell(answer: BellAnswer, why: string, n: number): void;
  /** someone in the room said something in the quick chat (`id`: their member number) */
  chat(id: number, text: string): void;
}

/** In a round: a ping twice a second for the picture's clock, and a quick few at the start of each round. */
const ROUND_PING_MS = 500;
const FIRST_PINGS = 5;
const FIRST_PING_MS = 110;
/**
 * Give up trying to reconnect after this long, counted while the game is in view: a phone stops the page
 * altogether while another app is open, so time away is not held against it (the owner, 23 November 2026:
 * leaving the app for a while should not lose the room; it was 60 s, counted from the drop).
 */
const RETRY_FOR_MS = 5 * 60_000;
/**
 * In a round the server is never quiet: sixty ticks a second, and an answer to every ping. So this long without a
 * word (ms) means the connection is dead, though the browser may not find out for a minute or more. The round stood
 * still for all of it (the owner's ask, 29 December 2026: reconnect faster).
 */
const SILENT_MS = 1500;
/** Time counts towards that in frames of at most this long: a page that was held up has words waiting that it has not read yet. */
const SILENT_STEP = 100;
/** Back in view with what looks like a live connection: if the server says nothing within this long of a ping, another is made. */
const PROBE_MS = 1000;
/** A message every so often keeps the connection from being closed as idle, and measures the delay. */
const PING_MS = 15_000;
/** ...and one not answered within this long finds a dead connection in the lobby too. */
const PONG_MS = 4000;
/** One being made beside a silent one that has not opened in this long is given up, and another made. */
const AGAIN_MS = 4000;
/** One being made with no answer from the room in this long is given up (a browser can try for a minute, on a network that has gone). */
const CONNECT_MS = 8000;
/** The host's changes to the match go out at most this often: a slider being dragged changes it on every frame, and each change was sent to everyone, twice. */
const SETUP_GAP_MS = 120;

/** Be done with a connection: nothing it does from now on is heard. */
function shut(ws: WebSocket | null): void {
  if (!ws) return;
  ws.onopen = ws.onmessage = ws.onclose = null;
  try {
    ws.close();
  } catch {
    /* already gone */
  }
}

/** What a `me` says, to tell whether anything in it has changed. */
const meText = (colorId: string, ready: boolean, dance: DanceId, name: string): string => JSON.stringify([colorId, ready, dance, name]);

/** This page's id for itself, kept while it is open (a reload keeps it; a new tab gets its own). */
function pageKey(): string {
  try {
    let k = sessionStorage.getItem('onlineKey');
    if (!k) {
      k = makeCode(Math.random) + Math.random().toString(36).slice(2, 12);
      sessionStorage.setItem('onlineKey', k);
    }
    return k;
  } catch {
    return makeCode(Math.random) + Math.random().toString(36).slice(2, 12);
  }
}

export class Online {
  code = '';
  /** this page's member id in the room, the host's, everyone, and the host's setup */
  me = -1;
  host = -1;
  members: MemberInfo[] = [];
  setup: MatchSetup | null = null;
  playing = false;
  /** round trip to the server, in milliseconds (measured by the pings) */
  rtt = 0;
  private ws: WebSocket | null = null;
  private hooks: OnlineHooks;
  private key = pageKey();
  /** what hello says about you (kept up to date by `meChanged`) */
  private you = { name: '', colorId: 'gold', dance: 'party' as DanceId };
  private creating = false;
  private tries = 0;
  /** connected once: a drop after that is tried again */
  private joined = false;
  private leaving = false;
  private lostAt = 0;
  private retry = 0;
  private pinger = 0;
  /** waiting for a sign of life (`ask`, `second`), and until when */
  private probe = 0;
  private probeBy = 0;
  private giveUp = 0;
  /** a connection being made beside one that has gone silent */
  private spare: WebSocket | null = null;
  /** how long the server has been silent, in frames of a round (ms), and the last of those frames */
  private silent = 0;
  private frameAt = 0;
  /** when the server last said anything (Date.now()) */
  private lastHeard = 0;
  /** the round on this page (predict.ts), while one is being played */
  private pred: Predictor | null = null;
  /** asked for the whole world and waiting for it */
  private syncing = false;
  /** the round's pings: when the next is due, and how many quick ones are left */
  private pingAt = 0;
  private quick = 0;
  /** `me` and `setup` messages sent on this connection (`n` in them); what the last `me` said; the setup waiting to go */
  private said = 0;
  private meSaid = '';
  private nextSetup: MatchSetup | null = null;
  private setupTimer = 0;
  /** the last few round trips, for `rtt` */
  private trips: number[] = [];
  /** checksums compared and how many differed, and presses that reached the server late, over this visit */
  checks = 0;
  misses = 0;
  corrections = 0;

  /** the server's address (host and port) */
  private server: string;

  constructor(hooks: OnlineHooks, server: string) {
    this.hooks = hooks;
    this.server = server;
  }

  get isHost(): boolean {
    return this.me >= 0 && this.me === this.host;
  }
  get connected(): boolean {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN && this.me >= 0;
  }

  /** Make a new room (a code of our own; another is tried if it is taken), or join one by its code. */
  start(code: string | null, you: { name: string; colorId: string; dance: DanceId }): void {
    this.you = { ...you };
    this.creating = code === null;
    this.tries = 0;
    this.code = code ?? makeCode(Math.random);
    this.open();
  }

  private url(): string {
    const proto = location.protocol === 'http:' ? 'ws:' : 'wss:';
    return `${proto}//${this.server}/api/room/${this.code}`;
  }

  private open(): void {
    this.hooks.status(this.joined ? 'lost' : 'connecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url());
    } catch {
      this.dropped();
      return;
    }
    const made = Date.now();
    this.use(ws);
    clearTimeout(this.giveUp);
    this.giveUp = window.setTimeout(() => {
      if (this.ws !== ws || this.lastHeard >= made) return; // (it has answered)
      shut(ws);
      this.dropped();
    }, CONNECT_MS);
  }

  /** `ws` is the connection from now on: hello as soon as it is open, and what it says is taken. */
  private use(ws: WebSocket): void {
    this.ws = ws;
    this.silent = 0;
    this.said = 0;
    this.meSaid = '';
    const hello = (): void => this.send({ t: 'hello', id: this.key, ...this.you, create: this.creating && !this.joined, pv: PROTOCOL });
    if (ws.readyState === WebSocket.OPEN) hello();
    else ws.onopen = hello;
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      this.lastHeard = Date.now();
      this.silent = 0;
      if (this.spare) {
        // it was only slow: the one being made beside it is not needed
        shut(this.spare);
        this.spare = null;
        this.lostAt = 0;
        this.hooks.status('open');
      }
      const m = parseMsg<ServerMsg>(e.data);
      if (m) this.take(m);
    };
    ws.onclose = () => {
      if (this.ws === ws) this.dropped();
    };
  }

  /** Tried for long enough? Then the room is lost for this page. (Time out of view does not count: `wake`.) */
  private tooLong(): boolean {
    if (!this.lostAt) this.lostAt = Date.now();
    if (document.hidden || Date.now() - this.lostAt <= RETRY_FOR_MS) return false;
    this.joined = false;
    shut(this.ws);
    this.ws = null;
    this.stop();
    this.hooks.error('The connection to the room was lost.', true);
    return true;
  }

  /** The connection closed without our asking: try again for a while. */
  private dropped(): void {
    this.ws = null;
    clearInterval(this.pinger);
    this.pinger = 0;
    if (this.leaving) return;
    if (!this.joined) {
      this.hooks.error('Could not reach the server. Check your connection and try again.', true);
      return;
    }
    if (this.tooLong()) return;
    this.hooks.status('lost');
    clearTimeout(this.retry);
    if (this.spare) {
      // another is on its way already
      const next = this.spare;
      this.spare = null;
      this.use(next);
      return;
    }
    this.retry = window.setTimeout(() => this.open(), Math.min(4000, 500 + (Date.now() - this.lostAt) / 4));
  }

  /**
   * The connection looks open but nothing comes from it: make another beside it. Whichever speaks first is kept: the
   * old one, if it was only slow; or the new one once it is open (the server knows this page by its id: it lets the
   * old one go, and sends the round as it is).
   */
  private second(): void {
    if (this.leaving || !this.joined || !this.ws || this.tooLong()) return;
    this.hooks.status('lost');
    shut(this.spare);
    this.spare = null;
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url());
    } catch {
      return;
    }
    this.spare = ws;
    ws.onopen = () => {
      if (this.spare !== ws) return;
      const old = this.ws;
      this.spare = null;
      this.use(ws);
      shut(old); // (after its hello, so the room never sees this page gone)
    };
    ws.onclose = () => {
      if (this.spare === ws) this.spare = null;
    };
    // (and again, for as long as there is no word from either)
    clearTimeout(this.probe);
    this.probeBy = Date.now() + AGAIN_MS;
    this.probe = window.setTimeout(() => {
      this.probe = 0;
      if (this.lostAt) this.second();
    }, AGAIN_MS);
  }

  /** Is the server there? A ping, and if it says nothing at all within `ms` (or sooner, if it was asked before), a second connection. */
  private ask(ms: number): void {
    const ws = this.ws;
    const asked = Date.now();
    this.send({ t: 'ping', c: performance.now() });
    if (this.probe && this.probeBy <= asked + ms) return;
    clearTimeout(this.probe);
    this.probeBy = asked + ms;
    this.probe = window.setTimeout(() => {
      this.probe = 0;
      if (this.ws === ws && this.lastHeard < asked) this.second();
    }, ms);
  }

  /** Once a frame in a round: a server that has gone silent (SILENT_MS). */
  private listen(now: number): void {
    const dt = Math.max(0, Math.min(SILENT_STEP, now - this.frameAt));
    this.frameAt = now;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return; // (being made again as it is)
    this.silent += dt;
    if (this.silent >= SILENT_MS && !this.lostAt) this.second();
  }

  /**
   * The game is back in view (another app, a call, the screen locked: a phone closes the connection, or leaves
   * one that looks open but is dead), or the phone is back on a network. Try again at once, with the time away not
   * counted; and an open-looking connection is asked for a sign of life, and another made if none comes. Your place
   * in the room is kept on the server meanwhile (room.ts, AWAY_MS).
   */
  wake(): void {
    if (this.leaving || !this.joined) return;
    if (this.lostAt) this.lostAt = Date.now();
    const ws = this.ws;
    if (!ws || ws.readyState === WebSocket.CLOSING || ws.readyState === WebSocket.CLOSED) {
      shut(ws);
      shut(this.spare);
      this.ws = this.spare = null;
      clearTimeout(this.retry);
      this.open();
      return;
    }
    if (ws.readyState === WebSocket.OPEN) this.ask(PROBE_MS); // (otherwise it is being made already)
  }

  private take(m: ServerMsg): void {
    switch (m.t) {
      case 'room': {
        const back = !this.joined || !!this.lostAt;
        this.joined = true;
        this.lostAt = 0;
        this.code = m.code;
        this.me = m.you;
        this.host = m.host;
        this.members = m.members;
        this.setup = m.setup;
        this.playing = m.playing;
        const mine = m.members.find((x) => x.id === m.you);
        // (the match over, or, this page having been away, over and another begun without it)
        if (!m.playing || !mine?.playing) this.endRound();
        // (it does not have you as your last `me` said, or not yet: the next one is sent whatever it says)
        if (mine && this.meSaid !== meText(mine.colorId, mine.ready, mine.dance, mine.name)) this.meSaid = '';
        // (each time a connection is made: it stopped with the last one, and a room joined again was left without
        // it until 29 December 2026)
        if (!this.pinger) {
          this.pinger = window.setInterval(() => {
            if (!this.lostAt) this.ask(PONG_MS);
          }, PING_MS);
          this.send({ t: 'ping', c: performance.now() });
        }
        if (back) this.hooks.status('open'); // (not on every change: it takes the line at the top away)
        this.hooks.room(m, !!this.nextSetup || (m.n ?? 0) < this.said);
        return;
      }
      case 'round':
        this.endRound();
        this.hooks.round(m.cfg, m.seats, m.score);
        this.beginRound(m.seats, m.ep);
        return;
      case 'snap':
        this.endRound();
        this.hooks.snap(m.world, m.seats, m.score);
        this.beginRound(m.seats, m.ep);
        return;
      case 'ticks':
        // (while the whole world is on its way, ticks that came before it are of no use)
        if (this.pred && !this.syncing && !this.pred.ticks(m)) this.askSync();
        return;
      case 'soon':
        if (!this.syncing) this.pred?.soon(m);
        return;
      case 'pong': {
        this.trips.push(performance.now() - m.c);
        if (this.trips.length > 7) this.trips.shift();
        this.rtt = Math.round([...this.trips].sort((a, b) => a - b)[this.trips.length >> 1]);
        if (m.d !== undefined) this.pred?.pong(m.c, m.d);
        return;
      }
      case 'chat':
        this.hooks.chat(m.id, m.text);
        return;
      case 'note':
        if (m.bell) this.hooks.bell(m.bell, m.why, m.n ?? 0);
        else this.hooks.error(m.why, false);
        return;
      case 'error': {
        if (m.fatal && this.creating && !this.joined && m.why.includes('taken') && this.tries++ < 6) {
          // that code was in use: another
          this.code = makeCode(Math.random);
          this.ws = null;
          this.open();
          return;
        }
        if (m.fatal) {
          this.leaving = true;
          this.ws = null;
          this.stop();
        }
        this.hooks.error(m.why, !!m.fatal);
        return;
      }
    }
  }

  /** A round (or the whole world again) has come: run it on this page from here. */
  private beginRound(seats: Seat[], epoch: number): void {
    const world = this.hooks.world();
    if (!world) return;
    this.syncing = false;
    this.pred = new Predictor(
      {
        world: () => this.hooks.world() ?? world,
        step: (codes) => this.hooks.step(codes),
        send: (msg) => this.send(msg),
        early: (e) => this.hooks.early(e),
      },
      Math.max(0, seats.findIndex((s) => s.member === this.me)),
      epoch,
      seats.map((s) => s.member !== null),
    );
    // a quick few pings, so the picture's clock is set before the round's first tick
    this.quick = FIRST_PINGS;
    this.pingAt = 0;
  }
  private endRound(): void {
    if (!this.pred) return;
    const st = this.pred.stats();
    this.checks += st.checks;
    this.misses += st.misses;
    this.corrections += st.corrections;
    this.pred = null;
  }

  private askSync(): void {
    if (this.syncing) return;
    this.syncing = true;
    this.send({ t: 'sync' });
  }

  send(msg: ClientMsg): void {
    // (Start, say, comes after the last change to the match; hello is always the first thing said on a connection)
    if (msg.t !== 'in' && msg.t !== 'ping' && msg.t !== 'hello') this.sendSetup();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  /** Your robot, Ready, dance and name in the lobby, if they have changed. Also what hello says next time. */
  meChanged(colorId: string, ready: boolean, dance: DanceId, name: string): void {
    this.you = { name, colorId, dance };
    const text = meText(colorId, ready, dance, name);
    if (text === this.meSaid) return;
    this.meSaid = text;
    this.send({ t: 'me', colorId, ready, dance, name, n: ++this.said });
  }

  /** The host has changed the match: sent at once, or, changing it all the time (a slider), every SETUP_GAP_MS and at the end. */
  setupChanged(setup: MatchSetup): void {
    this.nextSetup = setup;
    if (this.setupTimer) return;
    this.sendSetup();
    this.setupTimer = window.setTimeout(() => {
      this.setupTimer = 0;
      if (this.nextSetup) this.setupChanged(this.nextSetup);
    }, SETUP_GAP_MS);
  }
  private sendSetup(): void {
    const setup = this.nextSetup;
    this.nextSetup = null;
    if (setup) this.send({ t: 'setup', setup, n: ++this.said });
  }

  /**
   * Once a frame in a round: `now` (performance.now()), and what you are pressing (packInput). Sends your
   * presses, keeps the clock's pings going, and moves the picture on to now.
   */
  frame(now: number, v: number): void {
    this.listen(now);
    if (!this.pred || this.syncing) return;
    if (now >= this.pingAt) {
      this.pingAt = now + (this.quick-- > 0 ? FIRST_PING_MS : ROUND_PING_MS);
      this.send({ t: 'ping', c: now });
    }
    this.pred.frame(now, v);
  }

  /** The world to draw in a round: the picture, a little ahead of the server's world (null between rounds). */
  view(): World | null {
    return this.pred ? this.pred.view() : this.hooks.world();
  }

  /** Was this event of the server's tick `tick` already sounded ahead of time? */
  heard(tick: number, e: GameEvent): boolean {
    return !!this.pred && this.pred.heard(tick, e);
  }

  /** How the connection is doing, for the menu and for checking from the console. */
  stats(): { rtt: number; ahead: number; behind: number; synced: boolean; checks: number; misses: number; corrections: number } {
    const st = this.pred?.stats();
    return {
      rtt: this.rtt,
      ahead: st?.ahead ?? 0,
      behind: st?.behind ?? 0,
      synced: st?.synced ?? false,
      checks: this.checks + (st?.checks ?? 0),
      misses: this.misses + (st?.misses ?? 0),
      corrections: this.corrections + (st?.corrections ?? 0),
    };
  }

  /** Leave the room for good. */
  leave(): void {
    this.leaving = true;
    this.stop();
    this.send({ t: 'bye' });
    const ws = this.ws;
    this.ws = null;
    setTimeout(() => ws?.close(), 100);
  }
  /** No more pings, tries or second connections. */
  private stop(): void {
    clearInterval(this.pinger);
    clearTimeout(this.retry);
    clearTimeout(this.probe);
    clearTimeout(this.giveUp);
    clearTimeout(this.setupTimer);
    this.nextSetup = null;
    this.pinger = this.probe = this.setupTimer = 0;
    shut(this.spare);
    this.spare = null;
  }
}
