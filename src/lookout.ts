/**
 * Lookout: a way to steer First person and Behind (the owner's ask, 1 January 2027: one that feels as easy and good as
 * the top-down game). What he had said about the others: Turn as you walk (auto) and (smart) in Behind feel the best;
 * quick 90° looks are good; after a bomb he sometimes wants to face the way he runs, and other times wants the camera
 * to stay forward. So the swipe chooses, and nothing ever makes you wait:
 * - Every swipe walks at once, any way from the screen, as top down, and the view turning by itself never changes where
 *   the robot goes. Turned by hand (the arena), a robot running ahead goes where you look; one backing away runs on.
 * - At a corner the view turns with the robot, as auto, and sets off a moment before it, so it looks down the new lane
 *   as the robot gets there. Until then it leans a little that way: the swipe was heard.
 * - Down backs away and the view stays. Backing off from a bomb, in Behind, it stays on the bomb round the corner too, so
 *   the way back is the same swipes as top down. It follows again once you go forward, or go on further than a hiding place.
 * - The way you are already going, swiped again, brings the view round to face it, and you run on.
 * - Between two blocks with no opening on that side, left or right spins you round, as smart, and you run.
 * - While the robot isn't going where the view looks, Behind's camera pulls up and back (`rise`), so you see behind
 *   and beside you and never run blind.
 *
 * Pure: places and times are handed in and nothing is drawn. It only turns this player's own picture and says which map
 * direction to ask the rules for: the rules and the online messages see nothing else of it. Lanes are whole quarter
 * turns clockwise from north, never wrapped round, as `Steering` (firstperson.ts) counts them.
 * Every number here is Claude's, from experiments/lookout.ts, to be tried on the owner's phone.
 */
import { BACK, DX, DY, playerSpeed, TICK_HZ, type Dir, type Player, type World } from './sim';
import { laneDir, turnsTo } from './lookwalk';

/** A pad direction as quarter turns from straight ahead: up 0, right 1, down 2, left -1. */
const TURNS: Record<number, number> = { 1: 0, 4: 1, 2: 2, 3: -1 };

/** The view sets off round a corner this long (s, at Turn speed 100%) before the robot gets there: it is half way round
 * as the robot turns (the camera's spring takes 0.14 s to get half way). */
const LEAD = 0.14;
/** Running up to the corner asked for, the view leans this much toward it (a share of a quarter turn: 10°). */
const LEAN = 10 / 90;
/** The same way swiped again counts as "face it" this long (s) after the last time, or from a thumb that never lifted. */
const TWICE = 0.45;
/** The same swipe once more, this soon (s) after it brought the view round, or after the last such, is still the old one:
 * run on. (Without it, down three times or more in a hurry would turn you back into the bomb.) Shorter after a spin
 * between two blocks, where the same side again soon means the next corner. */
const ONCE_MORE = 0.5;
const ONCE_MORE_SPIN = 0.25;
/** The same side swiped again this soon (s) after it is the same swipe, made in a hurry. */
const HURRIED = 0.2;
/**
 * For this long (s) after the view has set off round for a swipe, nobody can have seen the new picture and answered it:
 * the next swipe was planned with the first, and people say it either way, by the picture they were looking at ("left,
 * then up", as top down) or by the one to come ("left, then right"). Both are understood (`Lookout.means`). Swipes only:
 * on keys and a stick, up after left is a hand going back to up, to run on.
 */
const BOTH_WAYS = 0.35;
/** A zigzag ("left, up" round a pillar): if that next corner leads back the way the view was looking and is this near
 * (blocks), the view gives up the turn it had begun and looks that way again, so weaving hardly moves it. */
const ZIGZAG = 2.3;
/** A bomb this far ahead at most, and this far to one side (blocks), is one you are backing off from. */
const BOMB_AHEAD = 5.5;
const BOMB_ASIDE = 1.5;
/** Eyes on a bomb, this far (blocks) sideways on end is further than a hiding place: the view comes along. */
const LEAVING = 1.8;
/** ... and this far forward ends it. */
const FORWARD = 0.5;
/** A side with no opening after all, standing, is given up after this long (s): the rules set off for the next tile's
 * opening once it has been asked for 0.15 s (LOOK_TICKS). */
const SET_OFF = 0.3;
/** Stopped this far out of the middle of its tile, a robot counts as reaching the opening on the next one. */
const LEANING = 0.2;
/** The camera starts to pull up once the robot has gone this far (blocks) another way than the view looks, and is all
 * the way up this much further on: a small step hardly moves it. Stopped, it stays up this long (s). */
const RISE_FROM = 0.1;
const RISE_OVER = 1;
const RISE_STAYS = 0.6;
/** A stop shorter than this (s) is still the same walk. */
const STOPPED = 0.4;

/** Whether a tile is floor with no bomb on it. */
export type Free = (x: number, y: number) => boolean;

/** What the pad (or the keys, or a stick) asks for this tick. */
export type Ask = {
  /** the direction on the screen, or 0 */
  dir: Dir;
  /** it is a new press, or has just been let go */
  fresh: boolean;
  /** a second swipe the same way, from a thumb that never lifted */
  again: boolean;
  /** the pad has put right its first reading of the same swipe */
  reread: boolean;
  /** it is a swipe on the pad, not a key or a controller */
  swiped: boolean;
  /** the lane the picture was showing when it was made */
  from: number;
  /** a finger on the arena (or the right stick) has the view: nothing turns it by itself */
  mine: boolean;
  /** scrambled: the rules walk the other way */
  flipped: boolean;
  /** Behind, whose camera can lift to watch a bomb over the blocks. (At eye level it would only look at the block he
   * hides behind, so there the view turns with him.) */
  lifts: boolean;
};
/** What comes of it: the map direction to ask for, quarter turns to swing the view by, and whether nobody asked for
 * that swing just now (so it goes gently, and a swipe made for the picture it leaves still counts). */
export type Go = { dir: Dir; turn: number; itself: boolean };

/**
 * How far (blocks) until the rules' own lane turn (sim.ts movePlayer) takes an opening toward `side`, for a robot
 * running across it: beside the tile it is leaving by less than half, else the first one ahead before its lane is
 * blocked, else the one it has just passed. Infinity: none, or it is not running across.
 */
export function cornerIn(p: Player, side: Dir, free: Free): number {
  const h = p.heading;
  if (!p.moving || !h || !side || DX[h] * DX[side] + DY[h] * DY[side] !== 0) return Infinity;
  const level = DX[h] !== 0, run = DX[h] + DY[h], at = level ? p.x : p.y, lane = Math.round(level ? p.y : p.x), own = Math.round(at);
  const floor = (c: number): boolean => c === own || (level ? free(c, lane) : free(lane, c)); // (its own may hold the bomb it dropped)
  const open = (c: number): boolean => (level ? free(c, lane + DY[side]) : free(lane + DX[side], c));
  const on = Math.abs(at - own) < 1e-6, behind = on ? own : run > 0 ? Math.floor(at) : Math.ceil(at);
  if (Math.abs(at - behind) <= 0.5 && floor(behind) && open(behind)) return Math.abs(at - behind);
  for (let c = behind + run, n = 0; n < 32 && floor(c); n++, c += run) if (open(c)) return Math.abs(c - at);
  return !on && floor(behind) && open(behind) ? Math.abs(at - behind) : Infinity; // (nothing ahead: back to the one just passed)
}

/** The robot's square is shut on both sides of `lane` (a block, a brick, a bomb) and open behind: a corridor, a dead end. */
export function walledIn(p: Player, lane: number, free: Free): boolean {
  const x = Math.round(p.x), y = Math.round(p.y);
  const open = (turns: number): boolean => free(x + DX[laneDir(lane + turns)], y + DY[laneDir(lane + turns)]);
  return !open(1) && !open(-1) && open(2);
}

/** A bomb still ticking ahead of the robot, the way the view looks. (Rivals' decoys' bombs count like any: nothing may
 * give them away.) */
export function bombAhead(p: Player, lane: number, w: World): boolean {
  const d = laneDir(lane);
  for (const list of [w.bombs, w.fakeBombs]) for (const b of list) {
    if (b.state === 'held') continue;
    const dx = b.x - p.x, dy = b.y - p.y, ahead = dx * DX[d] + dy * DY[d], aside = Math.abs(dx * DY[d]) + Math.abs(dy * DX[d]);
    if (ahead > -0.5 && ahead < BOMB_AHEAD && aside < BOMB_ASIDE) return true;
  }
  return false;
}

// ---------------------------------------------------------------- Behind's camera

/** Where Behind's camera is: blocks behind the robot, how high, and how far it looks down (radians). */
export type Pose = { back: number; z: number; tilt: number };
/** Pulled all the way up it is this much further back (but not past FAR, unless Camera back puts it there), this much
 * higher than the eye, and looks down far enough to have this many blocks behind the robot in the picture (never
 * steeper than STEEPEST). Mostly up: from there it sees into the lanes that run across, and the robot hiding in one. */
const FURTHER = 0.7;
const FAR = 3.2;
const HIGHER = 3;
const SEE_BEHIND = 1.9;
const STEEPEST = 1;
/** ... and with a lot of Look down, beside the wall, never past this (radians: 80°). */
const DOWN_MOST = 1.4;
/** The robot's middle, and how much of its legs a wall in front of it may hide (blocks off the floor). */
const MIDDLE = 0.55;
const SHINS = 0.3;
/** With the outer wall behind the robot the camera goes over it, this far at most, and up to this high to see over it. */
const OVER_WALL = 1.6;
const HIGHEST = 4.2;

/**
 * Lookout's camera in Behind, from the usual place pulled up by `rise`. `eye`: how high the robot's eye is. `half`: half
 * the picture's height, as an angle. `gap`: blocks from the robot back to the inside of the outer wall. (The older
 * styles stop the camera at that wall, which puts it on top of a robot standing beside it: here it goes over, rising
 * to look down past the wall, so the robot keeps its place in the picture.)
 */
export function pullUp(usual: Pose, rise: number, eye: number, half: number, gap: number): Pose {
  const under = (p: Pose): number => Math.atan2(p.z - MIDDLE, p.back) - p.tilt; // how far under the middle of the picture it is
  const mix = (a: number, b: number): number => a + (b - a) * rise;
  const back = Math.max(usual.back, Math.min(FAR, usual.back + FURTHER)), z = Math.max(usual.z, eye + HIGHER);
  const up = { back, z, tilt: Math.max(usual.tilt, Math.min(STEEPEST, Math.atan2(z, back - SEE_BEHIND) - half)) };
  const at = { back: Math.min(mix(usual.back, back), gap + OVER_WALL), z: mix(usual.z, z), tilt: 0 };
  if (at.back > gap) at.z = Math.max(at.z, Math.min(HIGHEST, SHINS + ((1 - SHINS) * at.back) / gap));
  at.tilt = Math.min(DOWN_MOST, Math.atan2(at.z - MIDDLE, at.back) - mix(under(usual), under(up)));
  return at;
}

// ---------------------------------------------------------------- the steering

export class Lookout {
  /** how far Behind's camera should be pulled up, 0 (as usual) to 1, and how far the view leans (quarter turns) */
  rise = 0;
  lean = 0;
  /** the map direction asked for, for as long as the press is held */
  private bound: Dir = 0;
  /** ... kept when it is let go */
  private sent: Dir = 0;
  /** the lane the press counts from, its side of it (right 1, left -1) and the way the robot goes for it */
  private from = 0;
  private side = 0;
  private corner: Dir = 0;
  /** whether that side with no opening spins you round (not up or down meant for the picture before) */
  private spins = false;
  /** what the last press was read by, should the pad put its reading right: the lane, and the one the view had only just
   * left (BOTH_WAYS), or null */
  private sight: { lane: number; left: number | null } = { lane: 0, left: null };
  /** a side has been asked for and the robot has not gone that way yet: since when, and whether it has moved since */
  private asking = false;
  private askedAt = 0;
  private setOff = false;
  /** ... and the view has set off round the corner already */
  private early = false;
  /** when the view last set off for a swipe, and from which lane */
  private swungAt = -Infinity;
  private swungFrom = 0;
  /** eyes on a bomb: backing off from one, the view stays where it is */
  private watch = false;
  /** the pad's last direction and when; and the one that turned the view to face the way the robot runs, what it asked
   * for, and until when the same again still means that */
  private pad: Dir = 0;
  private padAt = -Infinity;
  private facedBy: Dir = 0;
  private facedBound: Dir = 0;
  private facedUntil = -Infinity;
  private facedFor = 0;
  /** the way the robot has been going, how far on end, and when it last moved */
  private going: Dir = 0;
  private far = 0;
  private movedAt = -Infinity;
  private awayAt = -Infinity;
  private x = NaN;
  private y = NaN;
  /** the lane the view should be on after this tick */
  private to = 0;
  private flipped = false;

  /** Nothing held, nothing watched (out of the round, flying, a new round). */
  reset(): void {
    this.drop();
    this.watch = false;
    this.rise = this.lean = 0;
    this.pad = this.facedBy = this.going = this.far = 0;
    this.padAt = this.facedUntil = this.swungAt = this.movedAt = this.awayAt = -Infinity;
    this.x = this.y = NaN;
  }

  private drop(): void {
    this.bound = this.corner = 0;
    this.side = 0;
    this.asking = this.early = false;
  }

  /**
   * The view has been turned by hand, from one lane to another: it is no longer watching a bomb, and a swipe made now is
   * for the picture there is. Running ahead, the robot goes where you look, as Drag to look; sent any other way than the
   * view faced (backing off, to one side), it runs on.
   */
  byHand(was: number, now: number): void {
    if (this.bound && this.goes(this.bound) === laneDir(was)) {
      this.bound = this.sent = this.goes(laneDir(now));
      this.asking = false;
    }
    this.watch = this.early = false;
    this.swungAt = this.facedUntil = -Infinity;
  }
  /** The way the robot goes for a direction asked of the rules (and the one to ask for a way): scrambled, the other. */
  private goes(d: Dir): Dir {
    return this.flipped ? BACK[d] : d;
  }

  /** The lane a throw goes along: the one the robot is still in while the view sets off round a corner ahead of it. */
  ahead(lane: number): number {
    return this.early ? this.from : lane;
  }

  /** Call once a tick. `lane`: the one the view is on (or on its way to). `pace`: Turn speed, in per cent. */
  read(ask: Ask, p: Player, lane: number, time: number, pace: number, free: Free, w?: World): Go {
    this.track(p, time);
    this.to = lane;
    this.flipped = ask.flipped;
    let itself = false;
    if (p.bubbleTicks > 0) this.asking = this.early = this.watch = false; // (it goes where the bubble goes)
    if (ask.fresh) this.press(ask, p, time, free, w);
    if (this.asking) this.turnIn(ask, p, lane, time, pace, free);
    if (p.moving) {
      const asked = p.heading === this.goes(this.bound); // (not running on to a corner, or sliding)
      if (p.heading === laneDir(lane + 2)) this.watch ||= ask.lifts && asked && !!w && bombAhead(p, lane, w);
      else if (p.heading === laneDir(lane)) this.watch &&= this.far < FORWARD;
      else if (this.watch && this.far >= LEAVING && !ask.mine && asked) {
        this.to = lane + turnsTo(lane, p.heading);
        this.watch = false;
        itself = true;
      }
    }
    // the camera is up while the robot goes another way than the view looks (not if it has been sent that way and is only
    // running on to the opening), and for as long as it watches a bomb
    const facing = laneDir(this.to), sentAhead = this.goes(this.bound) === facing;
    if (p.moving && !this.early && p.heading !== facing && !sentAhead) {
      const beside = this.watch && p.heading !== BACK[facing];
      this.rise = Math.max(this.rise, beside ? 1 : Math.min(1, Math.max(0, (this.far - RISE_FROM) / RISE_OVER)));
      this.awayAt = time;
    } else if (!this.watch && (p.moving || time - this.awayAt > RISE_STAYS)) this.rise = 0;
    this.lean = this.asking && !this.early && !this.watch && !ask.mine && p.moving && lane === this.from ? this.side * LEAN : 0;
    return { dir: this.bound, turn: this.to - lane, itself };
  }

  private track(p: Player, time: number): void {
    if (p.moving) {
      if (p.heading !== this.going) {
        this.going = p.heading;
        this.far = 0;
      }
      if (!Number.isNaN(this.x)) this.far += (p.x - this.x) * DX[p.heading] + (p.y - this.y) * DY[p.heading];
      this.movedAt = time;
    } else if (time - this.movedAt > STOPPED) this.going = this.far = 0;
    this.x = p.x;
    this.y = p.y;
  }

  private press(ask: Ask, p: Player, time: number, free: Free, w?: World): void {
    const { dir, reread, swiped } = ask;
    if (!dir) {
      if (this.early) this.to = this.from; // let go before the corner: the view goes back to the lane the robot is in
      this.drop();
      return;
    }
    const since = time - this.padAt, same = !reread && dir === this.pad;
    const sideways = dir === 3 || dir === 4;
    const hurried = swiped && same && sideways && !ask.again && since <= HURRIED && this.swungAt >= this.padAt && !this.early;
    if (!reread) {
      // (the view has set off but the robot is not at the corner: a swipe is still for the lane it is in)
      this.sight = this.early ? { lane: this.from, left: null } : { lane: ask.from, left: swiped && time - this.swungAt < BOTH_WAYS ? this.swungFrom : null };
      this.padAt = time;
    }
    this.pad = dir;
    if (hurried) {
      this.bound = this.sent;
      return;
    }
    if (dir === this.facedBy && time < this.facedUntil) {
      this.bound = this.facedBound;
      this.facedUntil = time + this.facedFor;
      return;
    }
    this.drop();
    const to = this.means(dir, p, free), goes = this.goes(to), { lane, left } = this.sight;
    const back = left !== null && goes === laneDir(left) && Math.abs(lane - left) === 1 && cornerIn(p, goes, free) <= ZIGZAG;
    // (a view on its way round for the last press, or for a reading the pad has put right, goes back first)
    const from = (this.to = this.from = back ? left : lane), turn = turnsTo(from, goes);
    this.bound = this.sent = to;
    if (!turn) return;
    const going = p.moving ? p.heading : time - this.movedAt <= STOPPED ? this.going : 0;
    if (same && (ask.again || since <= TWICE) && (turn === 2 || going === goes || this.watch)) {
      this.face(from + turn, to, time, ONCE_MORE);
      return;
    }
    if (turn === 2) return; // back away: the view stays
    if (p.bubbleTicks > 0) {
      this.swing(from + turn, time); // (floating, a side only looks that way)
      return;
    }
    this.side = turn;
    this.corner = goes;
    this.spins = sideways;
    if (p.moving && p.heading === goes) {
      if (!this.watch) this.swing(from + turn, time);
      return;
    }
    if (!this.canGo(p, free, w)) {
      this.shut(p, time, free);
      return;
    }
    this.asking = true;
    this.askedAt = time;
    this.setOff = false;
    if (!p.moving && !this.watch && !ask.mine) this.comeRound(time); // (standing at the opening: the two set off together)
  }

  /**
   * The map direction a swipe means. From a picture that has been there a while, the way on the screen. From one that
   * has only just set off round (BOTH_WAYS), whichever reading has a point:
   * - round a corner, up and down by the picture he was looking at, left and right by the one to come. (Read the other
   *   way, up is the way he is already going, and a side is that way or straight back.) Either way it is the next corner.
   * - right round, up and down both mean run on, and a side is by the one to come, unless only the other has an opening.
   */
  private means(dir: Dir, p: Player, free: Free): Dir {
    const { lane, left } = this.sight, turns = TURNS[dir], there = laneDir(lane + turns), level = dir === 3 || dir === 4;
    if (left === null || lane === left) return there;
    if (Math.abs(lane - left) % 2) return level ? there : laneDir(left + turns);
    if (!level) return this.sent;
    const opens = (d: Dir): boolean => cornerIn(p, this.goes(d), free) < Infinity;
    return !opens(there) && opens(BACK[there]) ? BACK[there] : there;
  }

  /** The view sets off for a lane because the swipe asks for it. */
  private swing(lane: number, time: number): void {
    this.swungFrom = this.from;
    this.swungAt = time;
    this.to = lane;
  }

  /** The view turns to this lane because the swipe says so, and the robot runs on the way it asks. */
  private face(lane: number, bound: Dir, time: number, onceMore: number): void {
    this.swing(lane, time);
    this.bound = this.sent = this.facedBound = bound;
    this.facedBy = this.pad;
    this.facedUntil = time + onceMore;
    this.facedFor = onceMore;
    this.side = 0;
    this.asking = this.early = this.watch = false;
  }

  private comeRound(time: number): void {
    this.swing(this.from + this.side, time);
    this.early = true;
  }

  /** Running (or setting off) toward the corner asked for. */
  private turnIn(ask: Ask, p: Player, lane: number, time: number, pace: number, free: Free): void {
    const follows = !this.watch && !ask.mine && lane === this.from;
    if (p.moving && p.heading === this.corner) {
      if (follows && !this.early) this.swing(this.from + this.side, time);
      this.asking = this.early = false;
    } else if (p.moving) {
      this.setOff = true;
      if (follows && !this.early && cornerIn(p, this.corner, free) <= playerSpeed(p) * TICK_HZ * LEAD * (100 / pace)) this.comeRound(time);
    } else if (this.setOff || time - this.askedAt > SET_OFF) this.shut(p, time, free); // (no opening after all)
  }

  /**
   * A side the robot cannot go: between two blocks with the way back open it spins round by that side and runs (a side
   * there means "turn round": the owner's word for smart, 15 December 2026); anywhere else the view turns a quarter to
   * face it, as auto, unless it is watching a bomb.
   */
  private shut(p: Player, time: number, free: Free): void {
    this.asking = this.early = false;
    if (!this.spins) return;
    if (walledIn(p, this.from, free)) {
      this.face(this.from + 2 * this.side, this.goes(laneDir(this.from + 2)), time, ONCE_MORE_SPIN);
    } else if (!this.watch) this.swing(this.from + this.side, time);
  }

  /**
   * Whether the robot can go the way a side asks. Running across it: if the rules have an opening to take there, or it
   * is not shut in (they then stop it at the next tile). Standing: if that side of its tile is open, or has a bomb the
   * boot can kick, or the tile it is leaning out over is open that way. Straight back: yes.
   */
  private canGo(p: Player, free: Free, w?: World): boolean {
    const d = this.corner;
    if (p.moving) return DX[p.heading] * DX[d] + DY[p.heading] * DY[d] !== 0 || cornerIn(p, d, free) < Infinity || !walledIn(p, this.from, free);
    const x = Math.round(p.x), y = Math.round(p.y), bx = x + DX[d], by = y + DY[d];
    if (free(bx, by) || (p.canKick && w?.bombs.some((b) => b.state === 'ground' && b.cx === bx && b.cy === by))) return true;
    const lean = (off: number): number => (Math.abs(off) > LEANING ? Math.sign(off) : 0);
    const ox = DX[d] ? 0 : lean(p.x - x), oy = DY[d] ? 0 : lean(p.y - y);
    return !!(ox || oy) && free(x + ox, y + oy) && free(bx + ox, by + oy);
  }
}
