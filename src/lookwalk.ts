/**
 * First person's tests built on Drag to look (the owner's ask, 1 January 2027): the parts that stand on their own.
 * `Steering` in firstperson.ts puts them together with the pad.
 * - ArenaSwipe: the finger on the arena in Drag to look (90° swipes).
 * - Walked: how far the robot has walked one way, for Drag + smart (2 blocks).
 * - FaceRival: who is nearest and which way to face them, for Drag + smart (nearest enemy).
 * Pure: places and times are handed in and nothing is drawn. They only ever turn this player's own picture: the rules
 * and the online messages see none of it. Lanes are whole quarter turns clockwise from north, never wrapped round, as
 * `Steering` counts them, and so are the angles between them (half is 45°).
 */
import { allies, DX, DY, isLit, lights, type Dir, type Player, type World } from './sim';

const QUARTER = Math.PI / 2;
/** The map's directions in the order of the lanes: north, east, south, west. */
const CARDINAL: Dir[] = [1, 4, 2, 3];
/** The map direction of a lane. */
export const laneDir = (turns: number): Dir => CARDINAL[((turns % 4) + 4) % 4];
/** Quarter turns from a lane to a map direction by the shorter way: 0, 1, 2 (either way is as short) or -1. */
export function turnsTo(lane: number, dir: Dir): number {
  const n = (((CARDINAL.indexOf(dir) - lane) % 4) + 4) % 4;
  return n === 3 ? -1 : n;
}

// ---------------------------------------------------------------- the finger on the arena

/**
 * A quick swipe: the finger went SWIPE_PX (CSS px) within the last SWIPE_MS, at SWIPE_SPEED px a ms or faster, mostly
 * level (ROUND_PX, mostly upright, turns round). It counts while the finger is still moving, so the turn starts at
 * once. A flick lifted before that counts if it went FLICK_PX in under FLICK_MS. Claude's numbers, to be tried on the
 * owner's phone.
 */
const SWIPE_PX = 24;
const SWIPE_MS = 90;
const SWIPE_SPEED = 0.4;
const ROUND_PX = 36;
const FLICK_PX = 14;
const FLICK_MS = 200;
/** mostly level: this many times further across than up or down (and the other way about) */
const LEVEL = 1.3;
/**
 * A slow drag let go past this much (a share of a quarter turn: 15°, as the lane pull Finish the turn) carries on to
 * the next lane, else it goes back. And a swipe always turns at least this much, so one from a hair short of a lane
 * goes on to the next.
 */
const LEAST = 15 / 90;
/** A swipe that has turned is over once the finger has stayed within STILL_PX for STILL_MS: then it can look or swipe again. */
const STILL_PX = 6;
const STILL_MS = 120;

/**
 * What a move of the finger asks for: to look this much further round (quarter turns to the right), or to swing to a
 * lane, carrying on at the finger's own speed (quarter turns a second, to the right).
 */
export type Swiped = { look: number; to: number | null; speed: number };

/** The first lane past `at` that way (s: 1 right, -1 left) that is at least `least` further on. */
function nextLane(at: number, s: number, least: number): number {
  return s > 0 ? Math.ceil(at + least - 1e-9) : Math.floor(at - least + 1e-9);
}

/**
 * Drag to look (90° swipes): the finger on the arena (the owner's ask: Drag to look, but swiping on the map turns 90°).
 * Dragged slowly, the view follows the finger as in Drag to look. A quick swipe turns exactly one quarter turn that
 * way, however far it goes; up or down turns round. Let go of a slow drag and the view goes on to the next lane, or
 * back if it had hardly started: it always ends up square to the blocks.
 */
export class ArenaSwipe {
  /** the lane this look set off from, and how far the finger has turned the view since */
  private from = 0;
  private gone = 0;
  /** the way the finger last went (1 right, -1 left) */
  private way = 0;
  /** where it has been lately, oldest first, and how far the view had been turned there */
  private trail: { x: number; y: number; t: number; gone: number }[] = [];
  private x0 = 0;
  private y0 = 0;
  private t0 = 0;
  /** this swipe has turned already: the rest of it counts for nothing until the finger has been still, or lifts */
  private spent = false;
  private stillX = 0;
  private stillY = 0;
  private stillAt = 0;

  /** The finger comes down, the camera on its way to (or looking down) `lane`. */
  down(x: number, y: number, t: number, lane: number): void {
    this.start(x, y, t, lane);
    this.stillX = x;
    this.stillY = y;
    this.stillAt = t;
  }

  private start(x: number, y: number, t: number, lane: number): void {
    this.from = lane;
    this.gone = this.way = 0;
    this.x0 = x;
    this.y0 = y;
    this.t0 = t;
    this.trail = [{ x, y, t, gone: 0 }];
    this.spent = false;
  }

  /** Something else has turned the camera under the finger (Q and E, a new round): start again from where it is now. */
  private elsewhere(lane: number): boolean {
    return !this.spent && Math.abs(lane - this.from - this.gone) > 0.75; // (the camera's lane is never further from the drag)
  }

  /** The finger moves. `turnPerPx`: quarter turns for a px. `lane`: the lane the camera is heading for now. */
  move(x: number, y: number, t: number, turnPerPx: number, lane: number): Swiped {
    const none: Swiped = { look: 0, to: null, speed: 0 };
    const was = this.trail[this.trail.length - 1];
    if (!was) return none;
    if (this.elsewhere(lane)) this.start(was.x, was.y, was.t, lane);
    if (Math.hypot(x - this.stillX, y - this.stillY) > STILL_PX) {
      // off again after a rest: a new look, or a new swipe, from where the last one ended
      if (this.spent && t - this.stillAt >= STILL_MS) this.start(was.x, was.y, Math.max(this.stillAt, t - SWIPE_MS), lane);
      this.stillX = x;
      this.stillY = y;
      this.stillAt = t;
    }
    if (this.spent) {
      this.trail = [{ x, y, t, gone: 0 }];
      return none;
    }
    const dx = x - was.x;
    if (dx) this.way = Math.sign(dx);
    this.gone += dx * turnPerPx;
    this.trail.push({ x, y, t, gone: this.gone });
    while (this.trail.length > 2 && this.trail[1].t <= t - SWIPE_MS) this.trail.shift();
    const { qx, qy, ms, gone } = this.lately(t);
    const level = Math.abs(qx), upright = Math.abs(qy);
    if (level >= SWIPE_PX && level > LEVEL * upright && level / ms >= SWIPE_SPEED) {
      this.spent = true;
      return { look: 0, to: nextLane(this.from + gone, Math.sign(qx), LEAST), speed: (qx / ms) * 1000 * turnPerPx };
    }
    if (upright >= ROUND_PX && upright > LEVEL * level && upright / ms >= SWIPE_SPEED) {
      this.spent = true;
      return { look: 0, to: Math.round(this.from + gone) + 2, speed: 0 };
    }
    return { look: dx * turnPerPx, to: null, speed: 0 };
  }

  /** How far the finger has gone within the last SWIPE_MS, in how long, and how far the view had been turned before. */
  private lately(t: number): { qx: number; qy: number; ms: number; gone: number } {
    const a = this.trail[0], b = this.trail[this.trail.length - 1], next = this.trail[1];
    // (where it was SWIPE_MS ago, between the two places it was seen either side of then)
    const k = next && a.t < t - SWIPE_MS ? Math.min(1, (t - SWIPE_MS - a.t) / (next.t - a.t)) : 0;
    const then = (from: number, to: number): number => from + (to - from) * k;
    const x = next ? then(a.x, next.x) : a.x, y = next ? then(a.y, next.y) : a.y, gone = next ? then(a.gone, next.gone) : a.gone;
    return { qx: b.x - x, qy: b.y - y, ms: Math.max(8, Math.min(SWIPE_MS, t - a.t)), gone };
  }

  /** The finger lifts: the lane to swing to, and how fast it was going. */
  up(t: number, turnPerPx: number, lane: number): Swiped {
    const b = this.trail[this.trail.length - 1];
    const none: Swiped = { look: 0, to: null, speed: 0 };
    if (!b || this.spent || this.elsewhere(lane)) return none;
    const dx = b.x - this.x0, dy = b.y - this.y0;
    const level = Math.abs(dx), upright = Math.abs(dy);
    if (t - this.t0 <= FLICK_MS) {
      if (level >= FLICK_PX && level > LEVEL * upright) return { look: 0, to: nextLane(this.from, Math.sign(dx), LEAST), speed: 0 };
      if (upright >= FLICK_PX * 1.5 && upright > LEVEL * level) return { look: 0, to: this.from + 2, speed: 0 };
    }
    if (!this.gone) return none;
    let to = Math.round(this.from + this.gone);
    // (turned away from the lane and let go still going that way, or there: on to the next. Brought back: back)
    if (to === this.from && Math.abs(this.gone) >= LEAST && this.way === Math.sign(this.gone)) to += this.way;
    const { qx, ms } = this.lately(t);
    return { look: 0, to, speed: t - b.t > 50 ? 0 : (qx / ms) * 1000 * turnPerPx };
  }
}

// ---------------------------------------------------------------- two blocks one way

/** Drag + smart (2 blocks): this many blocks walked one way turn the view that way (the owner's number). */
export const BLOCKS = 2;
/** A stop longer than this (seconds) starts the count again; a shorter one (small steps, one after another) does not. */
const STOPPED = 0.4;

/** How far the robot has walked the way it is going: the count starts again at every change of direction. */
export class Walked {
  private going: Dir = 0;
  private x0 = 0;
  private y0 = 0;
  private x = NaN;
  private y = NaN;
  private movedAt = -Infinity;

  /** Count from here. */
  restart(): void {
    this.going = 0;
  }

  /** Forget where it was too (out of the round, a new round). */
  reset(): void {
    this.going = 0;
    this.x = this.y = NaN;
  }

  /** Call every tick: the way it has now walked BLOCKS blocks on end, or 0. */
  read(p: Player, time: number): Dir {
    const x = Number.isNaN(this.x) ? p.x : this.x, y = Number.isNaN(this.y) ? p.y : this.y; // (before this step)
    this.x = p.x;
    this.y = p.y;
    if (p.moving) {
      if (p.heading !== this.going) {
        this.going = p.heading;
        this.x0 = x;
        this.y0 = y;
      }
      this.movedAt = time;
    } else if (time - this.movedAt > STOPPED) this.going = 0;
    if (!this.going) return 0;
    const far = (p.x - this.x0) * DX[this.going] + (p.y - this.y0) * DY[this.going];
    return far >= BLOCKS - 1e-6 ? this.going : 0;
  }
}

// ---------------------------------------------------------------- facing the nearest enemy

/** The one being faced keeps the view until another is nearer than this share of its distance. */
const KEEP = 0.75;
/** Blackout: one no longer lit is still faced, where it was last seen, for this long (s; a flash comes every 3). */
const REMEMBER = 3.5;
/** The view keeps its lane until they are this far off it (a share of a quarter turn: 56°). */
const OFF_LANE = 0.62;
/** They must be over there this long (s) before the view swings, and it rests this long between two swings. */
const SURE = 0.2;
const BETWEEN = 0.6;
/** Closer than this (blocks), which way they are changes with every step: the view stays. */
const TOO_CLOSE = 0.7;
/**
 * On top of its lane the view leans toward them, only as far as it takes to keep them within IN_VIEW of the way from
 * the middle of the picture to its side, and never more than LEAN_MOST (a share of a quarter turn: 30°).
 */
const IN_VIEW = 0.6;
const LEAN_MOST = 1 / 3;

/** What facing them asks of the view: whether there is anyone to face, quarter turns to swing by now, and the lean. */
export type Facing = { foe: boolean; turn: number; lean: number };

/** Who is nearest in a straight line, of those you can know about, and how the view turns to face them. */
export class FaceRival {
  /** who is being faced (a robot, a decoy, a zombie), where, and when that was known */
  private foe: { key: number; x: number; y: number; at: number } | null = null;
  private to: Dir = 0;
  private toAt = 0;
  private swungAt = -Infinity;

  reset(): void {
    this.foe = null;
    this.to = 0;
    this.swungAt = -Infinity;
  }

  /**
   * Enemies are everyone still up who is not on your side, rivals' decoys as well (nothing may give them away) and the
   * horde. Your own decoys are not. On Blackout only what you can see counts: who is lit, or where the one being faced
   * was last seen.
   */
  private look(w: World, p: Player, time: number): void {
    const was = this.foe;
    const light = w.dark ? lights(w) : null;
    let near = Infinity;
    this.foe = null;
    const see = (key: number, x: number, y: number): void => {
      let at = time;
      if (light && !isLit(w, x, y, light)) {
        if (!was || was.key !== key || time - was.at > REMEMBER) return;
        ({ x, y, at } = was);
      }
      const d = Math.hypot(x - p.x, y - p.y) * (was?.key === key ? KEEP : 1);
      if (d >= near) return;
      near = d;
      this.foe = { key, x, y, at };
    };
    for (const r of w.players) if (r.alive && r.id !== p.id && !allies(r, p) && !(p.zombie && r.zombie)) see(r.id, r.x, r.y);
    for (const d of w.decoys) if (d.alive && d.popped === -1 && d.id !== p.id && !allies(d, p)) see(100 + d.id * 2 + d.slot, d.x, d.y);
    if (!p.zombie) for (const z of w.horde) if (z.dead < 0) see(1000 + z.id, z.x, z.y);
  }

  /**
   * Call every tick. `lane`: the camera's. `free`: nobody else has the view just now (a finger on the arena, or a look
   * made by hand a moment ago). `half`: half the field of view, and `back`: how many blocks the camera is behind.
   */
  read(w: World, p: Player, lane: number, free: boolean, time: number, half: number, back: number): Facing {
    this.look(w, p, time);
    const f = this.foe;
    if (!f) {
      this.to = 0;
      return { foe: false, turn: 0, lean: 0 };
    }
    const dx = f.x - p.x, dy = f.y - p.y, r = Math.hypot(dx, dy);
    const at = Math.atan2(dx, -dy) / QUARTER;
    const offFrom = (from: number): number => at - from - 4 * Math.round((at - from) / 4); // (-2 to 2)
    let off = offFrom(lane), turn = 0;
    if (Math.abs(off) <= OFF_LANE || r < TOO_CLOSE) this.to = 0;
    else {
      const to = laneDir(lane + Math.round(off));
      if (to !== this.to) {
        this.to = to;
        this.toAt = time;
      }
      if (free && time - this.toAt >= SURE && time - this.swungAt >= BETWEEN) {
        turn = Math.round(off);
        off = offFrom(lane + turn);
        this.to = 0;
        this.swungAt = time;
      }
    }
    if (!free || r < TOO_CLOSE) return { foe: true, turn, lean: 0 };
    // From a camera `back` behind you they look less far to the side than they are from you (the sine rule)
    const edge = half * IN_VIEW;
    const clear = (edge + Math.asin(Math.min(1, (back * Math.sin(edge)) / r))) / QUARTER;
    const lean = Math.sign(off) * Math.min(LEAN_MOST, Math.max(0, Math.abs(off) - clear));
    return { foe: true, turn, lean };
  }
}
