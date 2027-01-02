/**
 * Experimental view. Only the local controller translates a direction. Everything drawn here is read from
 * the very same shownWorld as the overhead picture, including prediction, decoys and Blackout's lights.
 * Coordinates are the rules' x and y (south is positive y), with z up. One block is one tile high.
 */
import {
  AIM_STEPS, BACK, DX, DY, HARD, SOFT, TNT, FALL_TICKS, FLY_TICKS_PER_TILE, FLAME_TICKS, DROP_TICKS,
  TRAIN_CARS, TRAIN_COUPLING, BELT_WARN_TICKS, ANGEL_BOMBS, ANGEL_FIRE, TICK_HZ, TURN_STEPS, POOF_TICKS,
  allies, angelAim, angelReach, perimeterAt, trainSpan, flashLight, redFlash, lights, isLit,
  type World, type Decoy, type Dir, type Player, type PlayerInput, type ItemKind, type Flame, type Light,
} from './sim';
import {
  colorById, drawFloor, drawHard, drawSoft, drawBarrel, drawItemTile, ITEM_COLOR, hordeLook,
  softVariant, groundKey, type BotColor,
} from './render';
import type { MapId, Prefs } from './setup';
import type { PadSwipe } from './input';
import { AstraMove } from './astra';
import { FaceRival, turnsTo, Walked } from './lookwalk';
import { Lookout, pullUp } from './lookout';
import { HEAD_TOP, RobotModels } from './robot3d';
import { BombModels } from './bomb3d';
import { fuseShare, WARNING_TICKS, wickEnd } from './bomb';

const CARDINAL: Dir[] = [1, 4, 2, 3];
const QUARTER = Math.PI / 2;
const FLOAT = 2.7;
/** Behind: how much higher than the eye the camera sits, and how much more for each tile back. */
const CHASE_RISE = 0.35;
const CHASE_CLIMB = 0.35;
/** Watching someone else, the view turns after where they look over about this long (seconds). */
const WATCH_EASE = 0.12;
/** How quickly the camera catches up with a turn, at Turn speed 100% (a quarter turn looks done in about 0.15 s). */
const TURN_EASE = 0.045;
/** After a drag or a stick lets go, how long before the camera eases back into the nearest lane, and how fast. */
/** Turn as you walk: the camera glides round on a spring, easing in and out (the owner's ask, 13 December 2026:
 * it snapped into each direction). About this long to swing most of the way, at Turn speed 100%. */
const GLIDE = 0.17;
/** Astra starts running on the turn itself. Bring the next corridor into view within about 0.2 s. */
const ASTRA_GLIDE = 0.085;
/** Turn as you walk, left or right held: the camera turns smoothly and steadily for as long as it is held, in
 * radians a second at Turn speed 100% (the owner's asks, 13 December 2026: continuous, and no slowing at 45°
 * marks, which felt choppy). It picks up speed over about RAMP seconds and, let go, coasts to a stop over about
 * COAST seconds, wherever that is: no snapping to a mark. */
const SPIN_RATE = 3.2;
/** A lane pull's glide into a lane after a turn is let go is on a softer spring than a turn, about this long. */
const RELEASE_GLIDE = 0.22;
const RAMP = 0.08;
const COAST = 0.08;
/**
 * Turn as you walk reads the pad as a joystick (the owner's report, 14 December 2026: twirling when he
 * didn't mean to). The swipe pad answers "which way did the thumb last move", so a thumb that slid a little back
 * or sideways, then rested, held a turn for as long as it stayed down. Read as a joystick instead, the thumb counts
 * from where it came down: back near there is nothing, and a turn is only as fast as the thumb is far to the side.
 * Lengths are shares of a full push (input.ts STICK_REACH on the pad).
 * - STICK_DEAD: the middle, where nothing happens.
 * - TURN_DEAD: how far to the side before turning starts; it then eases up to full speed at a full push.
 * - UPRIGHT: a thumb this close to straight up or down (in sideways per up) only walks: a drifting thumb does not turn.
 * - WALK_ON, WALK_KEEP: how far up (or down) starts walking, and how far it may fall back before it stops.
 */
const STICK_DEAD = 0.25;
const TURN_DEAD = 0.3;
const UPRIGHT = 0.4;
const WALK_ON = 0.45;
const WALK_KEEP = 0.3;
/** Walking ahead with no turn held, the camera squares up with the lane being walked, over about this many seconds. */
const SQUARE_UP = 0.5;
const SETTLE_AFTER = 0.45;
const SETTLE_EASE = 0.12;
/** A full stick, or a held key, turns this many radians a second at Turn speed 100%. */
export const LOOK_RATE = 2.6;
/** How far a drag must stray from the lane counted as forward before the next lane takes over (in quarter turns). */
const LANE_SWITCH = 0.62;
/**
 * Snap turns and Corner steering (the owner's ask, 14 December 2026: another Turn as you walk that snaps the way
 * you mean to go, down spinning round, and a third with a different take). Both read the same joystick and sort
 * where the thumb points, in degrees from straight up, into ways: SNAP_WAYS for Snap turns (up, a side, down),
 * CORNER_WAYS for Corner steering (up, a lean, a side, down). A thumb has to be WAY_KEEP degrees past a border
 * before the way changes, so one resting on a border does not flick between two.
 */
const SNAP_WAYS = [45, 135];
const CORNER_WAYS = [25, 65, 135];
const WAY_KEEP = 8;
/**
 * Turn as you walk's pull toward the four lanes (the owner's ask, 14 December 2026: the same turn while moving, with
 * a slight magnetic lock to the next turn, subtle; as many variations as help him compare). In the order of setup.ts
 * LANE_PULL_NAMES. Only the four lanes pull, never the 45° marks between (slowing there felt choppy, 13 December).
 * - magnet: while a turn is held it slows by this share right at a lane, fading out over `width` degrees either
 *   side (a smooth bell, so there is no step in the speed): the view seems to want to stay on a lane.
 * - release: let go of the turn and the view glides into a lane: 'settle' the nearest one if it is within
 *   `window` degrees (else it stays where it is); 'finish' the next lane the way it was turning, unless it had
 *   turned less than `window` degrees off the last one, when it goes back.
 * - notch: a held turn stops dead for this many seconds each time it reaches a lane, then carries on.
 * - open: the magnet and the let-go only pull toward a way the robot can walk from its square right now.
 * - ahead: the magnet only catches a lane the turn is coming up to, never the one it is leaving, so a turn starts freely.
 */
type Pull = { magnet: number; width: number; release: 'none' | 'settle' | 'finish'; window: number; notch: number; open?: boolean; ahead?: boolean };
export const PULLS: Pull[] = [
  { magnet: 0, width: 1, release: 'none', window: 0, notch: 0 },
  { magnet: 0, width: 1, release: 'settle', window: 30, notch: 0 },
  { magnet: 0, width: 1, release: 'finish', window: 15, notch: 0 },
  { magnet: 0.3, width: 12, release: 'settle', window: 20, notch: 0 },
  { magnet: 0.55, width: 16, release: 'settle', window: 30, notch: 0 },
  { magnet: 0.4, width: 14, release: 'finish', window: 15, notch: 0 },
  { magnet: 0, width: 1, release: 'settle', window: 12, notch: 0.12 },
  { magnet: 0.5, width: 14, release: 'finish', window: 15, notch: 0, open: true, ahead: true },
  { magnet: 0.5, width: 14, release: 'finish', window: 15, notch: 0, ahead: true },
];
/** Snap turns: a quick flick only turns; held this long (seconds) after the turn, you walk the new way. */
const SNAP_WALK = 0.22;
/** Turn as you walk (auto): down pressed again within this long (s) turns round, as a double tap on the pad does */
const DOWN_TWICE = 0.35;
/**
 * Turn as you walk (smart), walled in on both sides, a side swipe turns round; a quick small swipe on the pad keeps
 * the plain quarter turn (the owner's ask, 15 December 2026, so a wall can still be faced on purpose). Small: the
 * thumb went less than SMALL_SWIPE CSS px along the swipe (the pad reads a direction from 14 px; STICK_REACH is 56).
 * Quick: let go within QUICK_SWIPE seconds of the pad reading it. A swipe that goes further turns round at once;
 * one still down and short after QUICK_SWIPE turns round then. Claude's numbers, to be tried on the owner's phone.
 */
const SMALL_SWIPE = 30;
const QUICK_SWIPE = 0.1;
/**
 * The mixes of Drag to look and Turn as you walk (smart) (`lookWalk`), when the view turns by itself unasked (after two
 * blocks, or to face an enemy):
 * - REACT: a press is made for the picture of about this long before (seconds). Until the view had swung more than
 *   half way by then, a press still counts from the lane it is leaving.
 * - HAND_PAUSE: facing the nearest enemy, a look made by hand is left alone for this long after the finger lifts.
 * A side with no opening after all, standing, is given up after SET_OFF (the rules set off for the next tile's opening
 * once asked for 0.15 s, LOOK_TICKS). Claude's numbers, to be tried on the owner's phone.
 */
const REACT = 0.12;
const HAND_PAUSE = 1.2;
const SET_OFF = 0.3;
/** Stopped this far out of the middle of its tile, a robot counts as reaching the opening on the next one (`canGo`). */
const LEANING = 0.2;
/** Lookout: Behind's camera pulls up, and comes back down, over about this long (seconds). Swinging right round it goes
 * up by this share of the way, while it has more than SWING_FROM quarter turns to go: over the blocks, not through them. */
const RISE_EASE = 0.25;
const SWING_RISE = 0.8;
const SWING_FROM = 0.6;
/** Lookout: a second swipe the same way, from a thumb that never lifted, sets off at least this fast (CSS px a ms). */
const BRISK = 0.3;
/** Rear view: the picture turns to look behind, and back, about this quickly (seconds: done in about 0.15). */
const REAR_EASE = 0.045;
/** The view never tilts down further than this (radians, about 80°): Look down on a high camera stops short of straight down. */
const MAX_TILT = 1.4;
/** The four plain pad directions as an aim (AIM_STEPS steps clockwise from the screen's right), for a pad that gives no aim. */
const AIM_OF_DIR: Record<number, number> = { 4: 0, 2: AIM_STEPS / 4, 3: AIM_STEPS / 2, 1: (AIM_STEPS * 3) / 4 };

/**
 * The ways to steer in first person (Settings in the lobby's View, and the quick menu). The rules only ever see
 * the four map directions; these only decide which one your pad, keys or stick ask for.
 * - follow: left and right turn on the spot, smoothly, while held; up walks ahead, down backs up; a diagonal
 *   does both.
 * - astra: hold to follow bends, lean to reserve an exit and pull back to reverse in one motion.
 * - auto: the pad moves as top down, turned to the view: walking, a side takes the next opening that way, as top
 *   down, and the view turns round the corner with you; standing (or with no opening ahead), a side turns a
 *   quarter turn on the spot. Up walks ahead, down backs up, a double tap on the pad turns round.
 * - smart: auto, but walled in on both sides with the way back open (a corridor, a dead end), a side turns round
 *   instead of a quarter turn into the wall; a quick small swipe still turns a quarter.
 * - snap: left and right swing the view a quarter turn, down turns round; held on, you walk the new way; up walks.
 * - corner: up runs down the lane; up and to a side takes the next opening that side and the view turns with it;
 *   a side alone turns a quarter turn on the spot, down turns round.
 * - look: drag the arena (or the right stick) to look; the pad moves forward, back and sideways from there.
 * - swipe: as look, but a long quick swipe turns a quarter turn (on the arena or the pad), and a swipe down turns round.
 * - look90: as look, but a quick swipe on the arena turns exactly a quarter turn, and a slow drag let go always ends on
 *   a lane (lookwalk.ts `ArenaSwipe`). The pad never turns.
 * - looksmart, lookblocks, lookrival: mixes of look and smart (`lookWalk`). The pad walks at once, any way from the
 *   camera, and the view turns by itself: with the robot at a corner, once it has walked two blocks one way, or to
 *   face the nearest enemy. A finger on the arena looks, and keeps the view while it is down.
 * - lookout: the pad walks at once, any way from the camera; the view turns with the robot at a corner, a moment ahead
 *   of it, and stays forward when it backs away, pulling up; swiped the way it is going, it comes round to face it
 *   (lookout.ts). The arena as look90, and looking never changes where the robot goes.
 */
export type FpStyle = Prefs['fpStyle'];
/** A pad direction as quarter turns from straight ahead: up 0, right 1, down 2, left -1. */
const TURNS: Record<number, number> = { 1: 0, 4: 1, 2: 2, 3: -1 };
const lane = (turns: number): Dir => CARDINAL[((turns % 4) + 4) % 4];

/** The styles that move as top down and turn the view for you: Turn as you walk (auto) and (smart). */
export function movesAsTopDown(style: FpStyle): boolean {
  return style === 'auto' || style === 'smart';
}

/** The mixes of Drag to look and Turn as you walk (smart): you look by hand, and the view also turns by itself. */
export function looksAndWalks(style: FpStyle): boolean {
  return style === 'looksmart' || style === 'lookblocks' || style === 'lookrival';
}
/** Drag to look (90° swipes) and Lookout: a quick swipe on the arena turns exactly a quarter turn (`ArenaSwipe`). */
export function swipesArena(style: FpStyle): boolean {
  return style === 'look90' || style === 'lookout';
}
/** The styles of 1 January 2027: while a finger is on the arena, the view keeps the look it has. */
function keepsLook(style: FpStyle): boolean {
  return swipesArena(style) || looksAndWalks(style);
}

/**
 * How far the view looks down (radians): a little, and more the higher the camera is (`z`, in blocks), so a raised
 * eye or Behind still sees the floor round the robot; plus Look down (`lookDown` degrees, Settings; the owner's ask,
 * 15 December 2026: to see where bombs go), never past MAX_TILT unless the height alone tilts it further.
 */
export function cameraTilt(z: number, lookDown = 0): number {
  const usual = 0.22 + Math.max(0, z - 1.04) * 0.235;
  return Math.min(usual + (lookDown * Math.PI) / 180, Math.max(usual, MAX_TILT));
}

/**
 * The first-person camera and the translation of this player's directions. The camera's angle is local only:
 * it never goes into the rules or online. A held direction counts once (a held swipe turns exactly once).
 */
export class Steering {
  readonly astra = new AstraMove();
  style: FpStyle = 'follow';
  /** where the camera is heading (radians, clockwise from north), not counting a glance */
  private target = 0;
  /** a look away on top of the lane, which eases in and back: only the lean toward the nearest enemy (`lookWalk`) */
  private glance = 0;
  /** the angle drawn */
  private shown = 0;
  /** how fast the camera is turning (radians a second), for the gliding turn */
  private spin = 0;
  /** the lane counted as straight ahead, in quarter turns (any whole number: it is never wrapped) */
  private base = 0;
  private held: Dir = 0;
  /** turn as you walk: the map direction being walked, kept while the same pad direction is held */
  private walking: Dir = 0;
  /** a pad direction used up by a swipe that turned: ignored until the thumb asks for another */
  private muted: Dir = 0;
  /** turn as you walk: below 0 turning left, above 0 right, 0 not (1 is a full push to the side) */
  private turning = 0;
  /** turn as you walk: how fast the held turn is going (radians a second), easing up and coasting down */
  private rate = 0;
  private last = -1;
  private lookedAt = -Infinity;
  /** the right stick, -1 to 1, read each frame */
  stick = 0;
  /** Turn as you walk: the joystick (input.ts `joystick`), set before each `read`. Left undefined, the
   * pad's direction and aim stand in for it, at full push (the tests). */
  joy: [number, number] | null | undefined = undefined;
  /** turn as you walk: walking ahead (1), backing up (-1) or neither, for WALK_KEEP */
  private going = 0;
  /** turn as you walk: walking with no turn held, so the camera squares up with the lane */
  private squaring = false;
  /** Turn as you walk: the pull toward the lanes, an index into PULLS (set from the settings each frame) */
  pull = 0;
  /** whether a way (1 north, 2 south, 3 west, 4 east) is open from the robot's square, for the Smart magnet */
  opens: ((dir: number) => boolean) | null = null;
  /** the turn held last frame (its sign), to know the moment it is let go; and a notch's lane and until when */
  private wasTurning = 0;
  private notchAt: number | null = null;
  private notchUntil = 0;
  /** gliding into a lane after letting go of a turn (the softer spring) */
  private soft = false;
  /** snap turns and corner steering: the way the thumb is counted as pointing (`way`; null: none) and when it turned */
  private wayHeld: number | null = null;
  private turnedAt = -Infinity;
  /** corner steering: the lane a lean asks for, and whether that corner has been taken (lean again for the next) */
  private corner: Dir = 0;
  private cornered = false;
  private asking = false;
  /** Turn as you walk (auto): the corner's side (+1 right, -1 left), and when down was last pressed afresh */
  private side = 0;
  private downAt = -Infinity;
  /** Turn as you walk (auto): a double tap on the pad asked to turn round (main.ts sets it from input.ts) */
  turnRound = false;
  /** Turn as you walk (smart): whether a tile is floor with no bomb on it (main.ts sets it each frame); null: not known,
   * and then smart turns as auto does */
  free: ((x: number, y: number) => boolean) | null = null;
  /** Turn as you walk (smart): the pad's latest swipe (input.ts `padSwipe`), set before each `read`. Null, or one in
   * another direction than the side asked for, when the side comes from keys or a controller. */
  swipe: PadSwipe | null = null;
  /** Turn as you walk (smart): the pad direction that asked for the side, and when; and whether its turn is waiting
   * to see if it is a quick small swipe (a quarter turn) or not (round) */
  private sideDir: Dir = 0;
  private sideAt = -Infinity;
  private waiting = false;
  /** The mixes (`lookWalk`): a finger is on the arena (`grab`), so the view is the player's and never turns by itself.
   * Drag to look (90° swipes) uses it too, so a finger held still keeps the look it has. */
  private grabbed = false;
  /** the mixes: how many swipes the pad has had, and bends in them (swipe.ts), set before each `read`; and as last read */
  strokes = 0;
  bends = 0;
  /** Lookout: how briskly the last stroke set off (swipe.ts `brisk`) */
  brisk = Infinity;
  private strokesRead = 0;
  private bendsRead = 0;
  /** the mixes: half the field of view (radians) and how many blocks the camera is behind, set with the strokes */
  half = 0.65;
  back = 0;
  /** the mixes: the map direction the press held asks for. It stays that while it is held, however the view turns by
   * itself; only up (`onward`) follows a look made by hand. */
  private bound: Dir = 0;
  private onward = false;
  /** the mixes: the lane the press held was read from, and whether it has turned the view since */
  private pressLane = 0;
  private pressTurned = false;
  /** the mixes: the robot has moved since a side was asked for; and the corner it took, for the view to follow */
  private setOff = false;
  private follow: Dir = 0;
  /** the mixes: the view has swung by itself (`swing`): the lane it left, and when the picture was half way round */
  private swung = false;
  private swungFrom = 0;
  private halfwayAt = Infinity;
  /** the Turn speed, as last drawn */
  private pace = 100;
  private readonly walked = new Walked();
  private readonly rival = new FaceRival();
  /** Lookout (lookout.ts), and how far up its camera is, 0 to 1, and how fast it is going up */
  private readonly lookout = new Lookout();
  rise = 0;
  private rising = 0;

  /** The mixes: nothing held, nobody faced, the count of blocks walked starts again. */
  private letGo(): void {
    this.bound = this.follow = 0;
    this.onward = this.pressTurned = this.setOff = false;
    this.walked.reset();
    this.rival.reset();
    this.lookout.reset();
  }

  reset(direction: Dir): void {
    this.astra.reset();
    this.letGo();
    this.grabbed = this.swung = false;
    this.rise = this.rising = 0;
    this.base = CARDINAL.indexOf(direction || 2);
    this.target = this.shown = this.base * QUARTER;
    this.glance = 0;
    this.held = this.walking = this.muted = this.spin = this.turning = this.rate = 0;
    this.going = 0;
    this.squaring = false;
    this.wayHeld = null;
    this.corner = 0;
    this.cornered = this.asking = this.turnRound = this.waiting = false;
    this.side = 0;
    this.downAt = -Infinity;
    this.lookedAt = -Infinity;
  }

  setStyle(style: FpStyle): void {
    if (style === this.style) return;
    this.astra.reset();
    if (style === 'astra' || this.style === 'astra') {
      this.spin = this.rate = 0;
      this.soft = false;
      this.wasTurning = 0;
    }
    if (keepsLook(style) || keepsLook(this.style)) {
      this.letGo();
      this.grabbed = this.soft = this.swung = false;
    }
    this.style = style;
    this.target += this.glance;
    this.glance = 0;
    this.base = Math.round(this.target / QUARTER);
    this.held = this.walking = this.muted = this.turning = this.going = 0;
    this.squaring = false;
    this.wayHeld = null;
    this.corner = this.side = 0;
    this.cornered = this.asking = this.turnRound = this.waiting = false;
  }

  /** The joystick, right and down (see `joy`), or null with nothing held. */
  private joystick(raw: PlayerInput): [number, number] | null {
    if (this.joy !== undefined) return this.joy;
    if (!raw.dir) return null;
    const at = ((raw.aim ?? AIM_OF_DIR[raw.dir]) / AIM_STEPS) * 2 * Math.PI; // (screen ways: 0 right, a quarter down)
    return [Math.cos(at), Math.sin(at)];
  }

  /**
   * Snap turns and Corner steering: which way the thumb points, given `borders` in degrees from straight up. 0 is
   * up, then 1, 2... past each border, signed to the right (+) or left (-); past the last border is down,
   * unsigned. null in the dead middle.
   */
  private way(j: [number, number] | null, borders: number[]): number | null {
    if (!j || Math.hypot(j[0], j[1]) < STICK_DEAD) return (this.wayHeld = null);
    const a = (Math.atan2(j[0], -j[1]) * 180) / Math.PI, off = Math.abs(a);
    let n = borders.filter((b) => off > b).length;
    const last = borders.length;
    const signed = (k: number): number => (k === 0 || k === last ? k : k * Math.sign(a));
    const was = this.wayHeld;
    if (was !== null) {
      const k = Math.abs(was);
      // stay in the way held while the thumb is within WAY_KEEP of its edge (and on the same side)
      const lo = k === 0 ? -Infinity : borders[k - 1] - WAY_KEEP, hi = k === last ? Infinity : borders[k] + WAY_KEEP;
      if (off >= lo && off <= hi && (k === 0 || k === last || Math.sign(was) === Math.sign(a))) n = k;
    }
    return (this.wayHeld = signed(n));
  }

  /** The lane the camera counts as straight ahead. */
  get facing(): Dir {
    return lane(this.base);
  }
  /** That lane in quarter turns clockwise from north, never wrapped round. */
  get quarter(): number {
    return this.base;
  }

  /** Turn as you walk: a held turn spins the camera steadily, and it never settles into a lane. */
  private spinning(): boolean {
    return this.style === 'follow';
  }

  /** The styles whose camera glides on the spring (Snap turns and Corner steering turn by whole lanes, gliding). */
  private springy(): boolean {
    return this.spinning() || this.style === 'astra' || this.style === 'snap' || this.style === 'corner' || movesAsTopDown(this.style)
      || keepsLook(this.style);
  }

  /**
   * Turn as you walk (smart): the robot's square is walled in across the camera's lane, left and right both blocked
   * (a block, a brick, a bomb, the outer wall), and the way back is open: a corridor, or a dead end. Not known (no
   * `free`): no.
   */
  private walledIn(p: Player, here = Math.round(this.target / QUARTER)): boolean {
    const free = this.free;
    if (!free) return false;
    const x = Math.round(p.x), y = Math.round(p.y);
    const open = (turns: number): boolean => {
      const d = lane(here + turns);
      return free(x + DX[d], y + DY[d]);
    };
    return !open(1) && !open(-1) && open(2);
  }

  /**
   * Turn as you walk (smart), running: whether the rules' own lane turn (sim.ts movePlayer) has an opening to take on
   * the side asked for (`corner`): beside the tile the robot is crossing (so one just passed counts) or beside any
   * tile ahead, before its lane is blocked. Not known: yes (it then asks the rules, as auto does).
   */
  private openingAhead(p: Player): boolean {
    const free = this.free, h = p.heading, d = this.corner;
    if (!free || !h || DX[d] * DX[h] + DY[d] * DY[h] !== 0) return true;
    let x = DX[h] > 0 ? Math.floor(p.x) : DX[h] < 0 ? Math.ceil(p.x) : Math.round(p.x);
    let y = DY[h] > 0 ? Math.floor(p.y) : DY[h] < 0 ? Math.ceil(p.y) : Math.round(p.y);
    for (let n = 0; n < 32; n++, x += DX[h], y += DY[h]) {
      if (n && !free(x, y)) return false; // (the robot's own tile may hold the bomb it just dropped)
      if (free(x + DX[d], y + DY[d])) return true;
    }
    return false;
  }

  /**
   * Where a side would turn the view on the spot, how many quarter turns it turns (to the right; left is less than 0):
   * the side's own quarter turn, or in Turn as you walk (smart) when walled in (`walledIn`) round, by way of that side
   * (the owner's ask, 15 December 2026: there a side swipe almost always means "turn round"). There a quick small
   * swipe on the pad keeps the quarter turn: null while a short swipe is still down and too new to tell. `ended`: the
   * swipe asking for the side has just been let go.
   */
  private spotTurn(p: Player, time: number, ended = false): number | null {
    const quarter = this.side, round = 2 * this.side, mix = looksAndWalks(this.style);
    if (!(this.style === 'smart' || mix) || !this.walledIn(p, mix ? this.pressLane : undefined)) return quarter;
    const s = this.swipe;
    // keys and a controller have no size to read: always round (Q and E, LB and RB still turn a quarter)
    if (!s || s.dir !== this.sideDir) return ended ? quarter : round; // (ended: it was the pad's; a new touch since)
    if (s.far >= SMALL_SWIPE) return round;
    if (ended || !s.down) return quarter;
    return time - this.sideAt >= QUICK_SWIPE ? round : null;
  }

  /** A drag or the stick: radians to the right, applied at once. */
  look(radians: number, time: number): void {
    if (!radians) return;
    this.lookedAt = time;
    this.steady();
    this.shown += radians;
    this.target += radians;
    if (Math.abs(this.target / QUARTER - this.base) > LANE_SWITCH) {
      const was = this.base;
      this.base = Math.round(this.target / QUARTER);
      this.astra.cancel();
      if (looksAndWalks(this.style) || this.style === 'lookout') this.byHand(was);
      else this.held = 0; // turn as you walk: the held direction is read afresh from the new lane
      this.waiting = false;
    }
  }

  /**
   * Drag to look's newer tests: a finger comes down on the arena, or lifts. While it is there the view is the player's:
   * it does not ease back into its lane, and nothing turns it by itself. (The older styles go on as they did.)
   */
  grab(on: boolean): void {
    if (!keepsLook(this.style)) return;
    this.grabbed = on;
    if (on) this.steady();
  }

  /** A look made by hand sets off from where the view is, a lean toward an enemy included. */
  private steady(): void {
    this.target += this.glance;
    this.glance = 0;
  }

  /**
   * Drag to look (90° swipes): swing to a lane (quarter turns from north, `quarter`), carrying on at the speed the
   * finger had (quarter turns a second to the right), but never so fast that the view would swing past it.
   */
  swingTo(to: number, speed = 0): void {
    const was = this.base;
    this.base = to;
    if (to !== was && this.style === 'lookout') this.byHand(was);
    this.target = to * QUARTER;
    this.glance = 0;
    const gap = this.target - this.shown, most = (1.8 / GLIDE) * (this.pace / 100) * Math.abs(gap);
    this.spin = Math.sign(gap) * Math.min(most, Math.max(Math.sign(gap) * this.spin, Math.sign(gap) * speed * QUARTER, 0));
  }

  /** The mixes: turn the view to another lane. `itself`: nobody asked for it just now, so it goes gently and presses
   * are read from the view it leaves for a moment longer. */
  private swing(quarters: number, time: number, itself = false): void {
    if (itself && !quarters) return;
    this.swungFrom = this.reading(time);
    this.swung = itself;
    this.halfwayAt = Infinity;
    this.base += quarters;
    this.target = this.base * QUARTER;
    this.soft = itself;
  }

  /** The mixes: the lane a press (or a throw) made now counts from: the camera's, or while it is only just swinging
   * there by itself the one it left (see REACT). */
  private reading(time: number): number {
    return this.swung && time < this.halfwayAt + REACT ? this.swungFrom : this.base;
  }

  /** The mixes and Lookout: the player has turned the view to another lane. Up walks where you look; the other ways carry
   * on. (In Lookout: running the way you looked, or not.) */
  private byHand(was: number): void {
    this.swung = this.soft = false;
    this.lookout.byHand(was, this.base);
    this.follow = 0;
    this.pressLane = this.base;
    this.pressTurned = false;
    if (this.onward) this.bound = this.facing;
    this.walked.restart();
  }

  /** Quarter turns to the right (a quick swipe, Q and E, a controller's shoulder buttons). */
  turn(quarters: number, time: number): void {
    this.astra.cancel();
    this.waiting = false;
    if (this.spinning()) {
      // a quarter turn from wherever you look (this style never snaps to a lane)
      this.target += quarters * QUARTER;
      this.base = Math.round(this.target / QUARTER);
      this.held = 0;
      return;
    }
    if (looksAndWalks(this.style) || this.style === 'lookout') {
      this.lookedAt = time;
      this.base += quarters;
      this.target = this.base * QUARTER;
      this.glance = 0;
      this.byHand(this.base - quarters);
      return;
    }
    this.base = Math.round(this.target / QUARTER) + quarters;
    this.target = this.base * QUARTER;
    this.glance = 0;
    this.held = 0;
  }

  /** The angle to draw (radians, clockwise from north). Call once a frame. */
  angle(time: number, speed = 100): number {
    const dt = this.last < 0 ? 0 : Math.max(0, Math.min(0.1, time - this.last));
    this.last = time;
    this.pace = speed;
    if (this.stick) this.look(this.stick * LOOK_RATE * (speed / 100) * dt, time);
    if (this.grabbed) this.lookedAt = time;
    if (this.spinning()) {
      // turn as you walk: held, the turn eases up to a steady speed; let go, it coasts to a stop and stays there
      const pull = PULLS[this.pull] ?? PULLS[0];
      const want = this.turning * SPIN_RATE * (speed / 100);
      this.rate += (want - this.rate) * (1 - Math.exp(-dt / (this.turning ? RAMP : COAST)));
      if (!this.turning && Math.abs(this.rate) < 1e-3) this.rate = 0;
      let d = this.rate * dt;
      const open = (n: number): boolean => !pull.open || !this.opens || this.opens(CARDINAL[((n % 4) + 4) % 4]);
      const lane = Math.round(this.target / QUARTER);
      if (pull.magnet && this.turning && open(lane)) {
        // the magnet: slower near a lane, on a smooth bell (Catch: a narrow one on the side the turn is leaving by,
        // so it lets go quickly but never with a jolt)
        const off = (this.target / QUARTER - lane) * 90, leaving = off * this.turning > 0;
        d *= 1 - pull.magnet * Math.exp(-((off / (pull.ahead && leaving ? pull.width / 3 : pull.width)) ** 2));
      }
      if (pull.notch && this.turning) {
        if (this.notchAt !== null && time < this.notchUntil) d = 0;
        else {
          // crossing a lane this frame (not the one just notched, or the one the turn set off from): stop on it a moment
          const a = this.target / QUARTER, b = a + d / QUARTER;
          if (!this.wasTurning && Math.abs(a - Math.round(a)) < 1e-3) this.notchAt = Math.round(a);
          let k = d > 0 ? Math.ceil(a - 1e-9) : Math.floor(a + 1e-9);
          if (k === this.notchAt) k += Math.sign(d);
          if (d && (d > 0 ? k <= b : k >= b)) {
            d = k * QUARTER - this.target;
            this.notchAt = k;
            this.notchUntil = time + pull.notch;
          }
        }
      }
      if (!this.turning) this.notchAt = null;
      this.target += d;
      this.shown += d;
      if (this.wasTurning && !this.turning && pull.release !== 'none') {
        // let go: glide into a lane, carrying on with the speed it had (the spring takes it from here)
        const at = this.target / QUARTER, near = Math.round(at), win = pull.window / 90;
        let to: number | null = null;
        if (pull.release === 'settle') to = Math.abs(at - near) <= win ? near : null;
        else {
          const s = Math.sign(this.wasTurning);
          const next = s > 0 ? Math.ceil(at - 1e-6) : Math.floor(at + 1e-6);
          to = Math.abs(at - (next - s)) < win ? next - s : next;
          // Smart magnet: never into a wall; try the other side, else stay where it is
          if (!open(to)) to = open(to === next ? next - s : next) ? (to === next ? next - s : next) : null;
        }
        if (to !== null) {
          this.soft = true;
          this.shown -= d; // (the spring carries it on this frame, at the same speed)
          this.spin += this.rate;
          this.rate = 0;
          this.target = to * QUARTER;
          this.base = to;
        }
      }
      if (this.turning) this.soft = false;
      this.wasTurning = Math.sign(this.turning);
      // walking straight on, the view squares up with the lane walked, so ahead on the screen is ahead on the grid
      if (this.squaring && !this.turning && time - this.lookedAt > SETTLE_AFTER)
        this.target += (this.base * QUARTER - this.target) * (1 - Math.exp(-dt / SQUARE_UP));
    } else if (time - this.lookedAt > SETTLE_AFTER) {
      const k = 1 - Math.exp(-dt / SETTLE_EASE);
      this.target += (this.base * QUARTER - this.target) * k;
    }
    const goal = this.target + this.glance;
    if (this.springy()) {
      // a critically damped spring: starts gently, swings and settles with no overshoot, whatever the frame rate
      const glide = this.style === 'astra' ? ASTRA_GLIDE : this.soft ? RELEASE_GLIDE : GLIDE;
      const w = 2 / (glide * 100 / speed), x = w * dt;
      const fade = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
      const off = this.shown - goal, push = (this.spin + w * off) * dt;
      this.spin = (this.spin - w * push) * fade;
      this.shown = goal + (off + push) * fade;
    } else {
      this.spin = 0;
      this.shown += (goal - this.shown) * (1 - Math.exp(-dt / (TURN_EASE * 100 / speed)));
    }
    if (this.style === 'lookout') {
      // (Behind's camera pulls up and comes down on a spring of its own; a swing right round goes up and over a little)
      const over = SWING_RISE * Math.min(1, Math.max(0, Math.abs(goal - this.shown) / QUARTER - SWING_FROM));
      const up = Math.max(this.lookout.rise, over), w = 2 / RISE_EASE;
      const off = this.rise - up, push = (this.rising + w * off) * dt, fade = Math.exp(-w * dt);
      this.rising = (this.rising - w * push) * fade;
      this.rise = up + (off + push) * fade;
    }
    if (this.swung && this.halfwayAt === Infinity) {
      const at = this.shown / QUARTER;
      if (Math.abs(at - this.base) < Math.abs(at - this.swungFrom)) this.halfwayAt = time;
    }
    return this.shown;
  }

  /**
   * A quick swipe that turned (Swipe to turn, on the pad): the pad direction it made is not also a step to that
   * side. The thumb has to ask for another direction (or lift) before it walks again.
   */
  swallow(dir: Dir): void {
    this.muted = dir;
  }

  read(raw: PlayerInput, p: Player, time: number, world?: World): PlayerInput {
    if (!p.alive || p.flying) {
      this.astra.reset();
      this.held = this.walking = this.turning = this.going = 0;
      this.squaring = this.waiting = false;
      this.letGo();
      return raw; // the wall and the plane have their own controls
    }
    const { a, b } = raw, mix = looksAndWalks(this.style), scout = this.style === 'lookout';
    let dir = raw.dir;
    // (the mixes, Lookout: a second swipe the same way, from a thumb at rest, is a new press)
    // (Lookout: only a brisk one. A thumb creeping on while it holds must never turn the view round)
    const again = (mix || (scout && (dir !== this.held || this.brisk >= BRISK))) && this.strokes !== this.strokesRead;
    if (this.muted && (dir !== this.muted || again)) this.muted = 0;
    if (this.muted) dir = 0;
    // The rules reverse walking themselves, after counting down one tick. Only turns are local.
    const flipped = p.scrambleTicks > 1;
    const was = this.held, fresh = dir !== was || (again && !!dir);
    this.held = dir;
    let walk: Dir = 0;
    switch (this.style) {
      case 'follow': {
        // The owner's design (13 December 2026): left and right turn on the spot, smoothly, for as long as they
        // are held, and never walk; up walks the way you look and down backs up, still looking ahead. A slant
        // walks and turns at once. Walking goes down the lane nearest where you look, so the robot stays on the
        // grid. Read as a joystick (14 December 2026, see STICK_DEAD): how far to the side sets how fast it turns.
        const [jx, jy] = this.joystick(raw) ?? [0, 0];
        let side = 0, up = 0;
        if (Math.hypot(jx, jy) >= STICK_DEAD) {
          const t = Math.min(1, Math.max(0, (Math.abs(jx) - TURN_DEAD) / (1 - TURN_DEAD)));
          if (Math.abs(jx) >= UPRIGHT * Math.abs(jy)) side = Math.sign(jx) * t * t * (3 - 2 * t);
          up = -jy;
        }
        const on = (way: number): number => (this.going === way ? WALK_KEEP : WALK_ON);
        this.going = up > on(1) ? 1 : -up > on(-1) ? -1 : 0;
        this.turning = flipped ? -side : side;
        this.squaring = this.going !== 0 && !side;
        const x = this.target / QUARTER;
        if (Math.abs(x - this.base) > LANE_SWITCH) this.base = Math.round(x);
        walk = this.going > 0 ? this.facing : this.going < 0 ? lane(this.base + 2) : 0;
        break;
      }
      case 'astra': {
        // Preserve a press that began and ended between ticks. A live, centred stick still stops.
        const stick = this.joystick(raw) ?? (dir ? [DX[dir], DY[dir]] : null);
        const move = this.astra.read(stick, p, this.facing, world);
        walk = move.dir;
        if (move.turn) {
          this.base += move.turn;
          this.target = this.base * QUARTER;
        }
        break;
      }
      case 'snap': {
        // The owner's ask (14 December 2026): snap the way you mean to go, down spins round. The view swings to
        // the way pushed the moment the thumb gets there; a quick flick stops at that, held on, the robot walks it.
        const was = this.wayHeld;
        const w = this.way(this.joystick(raw), SNAP_WAYS);
        if (w !== null && w !== was && w !== 0) {
          const quarters = w === 2 ? 2 : flipped ? -w : w;
          this.base = Math.round(this.target / QUARTER) + quarters;
          this.target = this.base * QUARTER;
          this.turnedAt = time;
        }
        if (w === 0) this.turnedAt = -Infinity;
        walk = w === null ? 0 : w === 0 || time - this.turnedAt >= SNAP_WALK ? this.facing : 0;
        break;
      }
      case 'corner': {
        // Claude's take on the same ask (14 December 2026): steer like a car on rails. Up runs down the lane; a lean
        // queues the next opening on that side and the rules' own lane turns take it (they keep running on until there
        // is one); the view follows round the corner. One lean, one corner: lean again for the next.
        const was = this.wayHeld;
        const w = this.way(this.joystick(raw), CORNER_WAYS);
        if (w !== null && w !== was) {
          this.cornered = false;
          this.corner = 0;
          if (Math.abs(w) === 1) this.corner = lane(this.base + (flipped ? -w : w));
          else if (w !== 0) {
            const quarters = w === 3 ? 2 : flipped ? -Math.sign(w) : Math.sign(w);
            this.base = Math.round(this.target / QUARTER) + quarters;
            this.target = this.base * QUARTER;
          }
        }
        if (this.corner && !this.cornered && p.moving && p.heading === this.corner) {
          // round the corner: the view turns into the new lane
          const d = (((CARDINAL.indexOf(this.corner) - this.base) % 4) + 4) % 4;
          this.base += d === 3 ? -1 : d;
          this.target = this.base * QUARTER;
          this.cornered = true;
        }
        const ahead = w === 0 || (w !== null && Math.abs(w) === 1);
        // the lean is asked of the rules only once running ahead, so a robot standing in a corridor sets off first
        // (and once asked, it stays asked until taken: the rules may step back half a tile to an opening just passed)
        if (Math.abs(w ?? 0) !== 1 || this.cornered) this.asking = false;
        else if (p.moving && p.heading === this.facing) this.asking = true;
        walk = !ahead ? 0 : this.asking ? this.corner : this.facing;
        break;
      }
      case 'auto':
      case 'smart': {
        // The owner's ask (15 December 2026): Turn as you walk that moves as top down does and turns the view for
        // you. The pad reads as in top down, from the camera: up runs ahead; a side while running takes the next
        // opening on that side (the rules' own lane turns, stepping back half a tile to one just passed) and the
        // view turns into the new lane as the robot does; standing, or with no opening before the robot stops, a
        // side turns on the spot (so between two blocks you can face either), and held on it walks that way after
        // SNAP_WALK. Down backs up, still looking ahead. A double tap on the pad (or down twice) turns round.
        // Smart (his next ask, the same day) is the same, but a side that would turn on the spot where the robot is
        // walled in on both sides turns round instead (`spotTurn`); running there with no opening ahead on that side
        // (so the rules would only stop), it turns round at once rather than running on to stop and face the wall.
        let round = this.turnRound;
        this.turnRound = false;
        const t = dir ? TURNS[dir] : 0;
        if (fresh && dir === 2) {
          if (time - this.downAt <= DOWN_TWICE) {
            round = true;
            this.downAt = -Infinity;
          } else this.downAt = time;
        }
        if (round) {
          this.base = Math.round(this.target / QUARTER) + 2;
          this.target = this.base * QUARTER;
          this.corner = this.side = 0;
          this.asking = this.cornered = this.waiting = false;
          if (dir) {
            // the press that turned round doesn't also walk: lift or ask for another way
            this.muted = dir;
            dir = 0;
          }
          walk = 0;
          break;
        }
        const turnSpot = (quarters: number): void => {
          this.base = Math.round(this.target / QUARTER) + quarters;
          this.target = this.base * QUARTER;
          this.cornered = true;
          this.asking = this.waiting = false;
          this.turnedAt = time;
        };
        // turn on the spot, or (smart) wait a moment to see whether a short swipe is a quick small one
        const spot = (): void => {
          const quarters = this.spotTurn(p, time);
          if (quarters !== null) turnSpot(quarters);
          else {
            this.waiting = true;
            this.asking = false;
          }
        };
        if (fresh) {
          // (smart) a swipe whose turn was waiting was let go before it went far: a quick small one, a quarter turn.
          // Read another way while still down (the pad's first read put right, more swipe said up), it never was a side.
          if (this.waiting && !dir) turnSpot(this.spotTurn(p, time, true) ?? this.side);
          this.corner = this.side = 0;
          this.asking = this.cornered = this.waiting = false;
          if (Math.abs(t) === 1) {
            this.side = flipped ? -t : t;
            this.sideDir = dir;
            this.sideAt = time;
            this.corner = lane(this.base + this.side);
            if (p.moving && (this.style !== 'smart' || this.openingAhead(p) || !this.walledIn(p))) this.asking = true;
            else spot();
          }
        } else if (this.waiting) spot();
        if (this.asking) {
          // the robot turned off its lane to a side: the view follows it round
          const d = (((CARDINAL.indexOf(p.heading) - this.base) % 4) + 4) % 4;
          if (p.moving && (d === 1 || d === 3)) {
            this.base += d === 3 ? -1 : 1;
            this.target = this.base * QUARTER;
            this.cornered = true;
            this.asking = false;
            this.turnedAt = -Infinity; // still running: carry straight on down the new lane
          } else if (!p.moving) spot(); // stopped with no opening: face that way on the spot (smart: or turn round)
        }
        if (t === 0 && dir) walk = this.facing;
        else if (t === 2) walk = lane(this.base + 2);
        else if (t) walk = this.asking ? this.corner : this.cornered && time - this.turnedAt >= SNAP_WALK ? this.facing : 0;
        break;
      }
      case 'looksmart':
      case 'lookblocks':
      case 'lookrival':
      case 'lookout': {
        // (the pad reads a swipe from very little of it, and puts that right as more of it comes: still the one press)
        const reread = fresh && !again && !!dir && !!was && this.bends === this.bendsRead && !!this.swipe?.down && this.swipe.dir === dir;
        walk = scout ? this.scout(dir, fresh, again && dir === was, reread, p, time, flipped, world)
          : this.lookWalk(dir, was, fresh, reread, p, time, flipped, world);
        break;
      }
      default: // look, swipe, look90: forward, back and sideways from the camera's lane
        walk = dir ? lane(this.base + TURNS[dir]) : 0;
    }
    this.strokesRead = this.strokes;
    this.bendsRead = this.bends;
    // There is no separate aim in a walking input. The rules read facing *after* walking, so on a fresh
    // throw only, ask for that direction if the last walk didn't already set it. Never edit the player.
    // (On the map's directions a throw goes the way the robot faces, as top down.)
    if (b && !p.prevB && p.carrying && p.throwWait <= 1 && !p.bubbleTicks) {
      const ahead = mix ? lane(this.reading(time)) : scout ? lane(this.lookout.ahead(this.base)) : this.facing;
      walk = !walk && p.facing === ahead ? 0 : flipped ? BACK[ahead] : ahead;
    }
    return { dir: walk, a, b };
  }

  /**
   * The mixes of Drag to look and Turn as you walk (smart) (the owner's asks, 1 January 2027). The pad is Drag to
   * look's: it walks at once, forward, back or sideways from the camera, taking the next opening as top down. What a
   * press asks for is a way on the map, kept while it is held, so the view turning by itself never changes where the
   * robot is going; only up goes where you look when you look by hand. From Smart: a side in a corridor (`walledIn`)
   * turns you round, a quick small one a quarter, and a double tap on the pad turns round.
   * Then the view turns by itself, never while a finger (or the right stick) has it:
   * - looksmart: with the robot, as it goes off to a side. A side it cannot go turns you on the spot, and down twice
   *   turns round, as in Smart.
   * - lookblocks: once the robot has walked two blocks one way, backing up too, to face that way. (So down twice only
   *   ever backs up: with the view coming round by itself, it would stop you as you ran from a bomb.)
   * - lookrival: to the lane nearest the nearest enemy, leaning a little to keep them in the picture. Nothing in a
   *   corridor turns round here (back is a swipe down, the view being theirs). With nobody to face, as lookblocks.
   */
  private lookWalk(dir: Dir, was: Dir, fresh: boolean, reread: boolean, p: Player, time: number, flipped: boolean, w?: World): Dir {
    const facesFoe = this.style === 'lookrival', turnsWith = this.style === 'looksmart';
    let round = this.turnRound;
    this.turnRound = false;
    if (dir === 2 && was !== 2 && turnsWith) {
      if (time - this.downAt <= DOWN_TWICE) {
        round = true;
        this.downAt = -Infinity;
      } else this.downAt = time;
    }
    if (round) {
      this.onward = false;
      this.bound = this.corner = this.side = 0;
      this.asking = this.waiting = false;
      this.turnedAt = -Infinity;
      this.turn(2, time);
      this.muted = dir; // (the press that turned round doesn't also walk)
      return 0;
    }
    // turn on the spot, from the lane the press was read from; held on, it walks the way it then faces
    const turnSpot = (quarters: number): void => {
      this.swing(this.pressLane + quarters - this.base, time);
      this.pressTurned = true;
      this.turnedAt = time;
      this.bound = dir ? this.facing : 0;
    };
    // a side the robot cannot go
    const shut = (): void => {
      this.asking = this.waiting = false;
      if (facesFoe || !(turnsWith || this.walledIn(p, this.pressLane))) return;
      const quarters = this.spotTurn(p, time);
      if (quarters !== null) turnSpot(quarters);
      else this.waiting = true;
    };
    if (fresh) {
      // let go while a short swipe was being weighed up: a quick small one, a quarter turn
      if (this.waiting && !dir) turnSpot(this.spotTurn(p, time, true) ?? this.side);
      const from = reread ? this.pressLane : this.reading(time);
      // (a turn made for a reading the pad has put right was never asked for; and a view on its way round to where the
      // robot was walking goes back when that press sends it another way: see REACT)
      if (dir && from !== this.base && (reread ? this.pressTurned : !facesFoe)) this.swing(from - this.base, time);
      this.pressLane = from;
      this.asking = this.waiting = this.pressTurned = false;
      this.turnedAt = -Infinity;
      this.side = this.corner = 0;
      this.onward = dir === 1;
      this.bound = dir ? lane(from + TURNS[dir]) : 0;
      if (dir) this.follow = 0;
      if (dir === 3 || dir === 4) {
        this.side = flipped ? -TURNS[dir] : TURNS[dir];
        this.corner = lane(from + this.side);
        this.sideDir = dir;
        this.sideAt = time;
        this.setOff = false;
        if (this.canGo(p, w)) this.asking = true;
        else shut();
      }
    } else if (this.waiting) shut();
    if (this.asking) {
      if (p.moving) {
        this.setOff = true;
        if (p.heading === this.corner) {
          this.asking = false;
          if (turnsWith) this.follow = this.corner;
        }
      } else if (this.setOff || time - this.sideAt > SET_OFF) shut(); // (stopped, or never got away: no opening after all)
    }
    const mine = this.grabbed || !!this.stick;
    if (mine) this.steady();
    if (this.follow && !mine) {
      this.swing(turnsTo(this.base, this.follow), time);
      this.follow = 0;
      this.pressTurned = true;
    }
    if (!turnsWith) {
      if (mine) this.walked.restart();
      const walked = this.walked.read(p, time);
      let foe = false;
      if (facesFoe && w) {
        const f = this.rival.read(w, p, this.base, !mine && time - this.lookedAt >= HAND_PAUSE, time, this.half, this.back);
        this.swing(f.turn, time, true);
        this.glance = f.lean * QUARTER;
        foe = f.foe;
      }
      // (only the way it was sent: not while it is still running on to an opening to one side)
      if (!foe && walked && walked === (flipped ? BACK[this.bound] : this.bound)) this.swing(turnsTo(this.base, walked), time, true);
    }
    return this.waiting || time - this.turnedAt < SNAP_WALK ? 0 : this.bound;
  }

  /** Lookout (lookout.ts): what the pad asks for, and the view swung and leaned as it says. */
  private scout(dir: Dir, fresh: boolean, again: boolean, reread: boolean, p: Player, time: number, flipped: boolean, w?: World): Dir {
    if (this.turnRound) {
      // a double tap on the pad: the view turns round where you stand
      this.turnRound = false;
      this.turn(2, time);
    }
    const mine = this.grabbed || !!this.stick;
    if (mine) this.steady();
    const swiped = !!dir && this.swipe?.dir === dir;
    const go = this.lookout.read({ dir, fresh, again, reread, swiped, from: this.reading(time), mine, flipped, lifts: this.back > 0 }, p, this.base, time, this.pace, this.free ?? (() => true), w);
    if (go.turn) this.swing(go.turn, time, go.itself);
    if (!mine) this.glance = this.lookout.lean * QUARTER;
    return go.dir;
  }

  /**
   * The mixes: whether the robot can go the way a side asks (`corner`). Running across it: if the rules have an opening
   * to take there (or, as in Smart, it is not walled in, and they stop it at the next tile). Standing: if that side of
   * its tile is open, or has a bomb the boot can kick, or the tile it is leaning out over is open that way (the rules
   * step there for a press held a moment). Already going that way, or straight back: yes.
   */
  private canGo(p: Player, w?: World): boolean {
    const free = this.free, d = this.corner;
    if (!free) return true;
    if (p.moving) return DX[p.heading] * DX[d] + DY[p.heading] * DY[d] !== 0 || this.openingAhead(p) || !this.walledIn(p, this.pressLane);
    const x = Math.round(p.x), y = Math.round(p.y), bx = x + DX[d], by = y + DY[d];
    if (free(bx, by) || (p.canKick && w?.bombs.some((b) => b.state === 'ground' && b.cx === bx && b.cy === by))) return true;
    const lean = (off: number): number => (Math.abs(off) > LEANING ? Math.sign(off) : 0);
    const ox = DX[d] ? 0 : lean(p.x - x), oy = DY[d] ? 0 : lean(p.y - y);
    return !!(ox || oy) && free(x + ox, y + oy) && free(bx + ox, by + oy);
  }
}

/** Start looking down a clear lane, including for players starting against the bottom or right wall. */
export function opening(w: World, p: Player): Dir {
  let best = p.facing, far = -1;
  for (const d of [p.facing, ...CARDINAL]) {
    if (!d) continue;
    let n = 0;
    let x = Math.round(p.x) + DX[d], y = Math.round(p.y) + DY[d];
    while (x >= 0 && x < w.w && w.tiles[y * w.w + x] === 0) {
      n++;
      x += DX[d];
      y += DY[d];
    }
    if (n > far) { best = d; far = n; }
  }
  return best || 2;
}

/** The same sight line as the depth buffer for a name tag. Check each tile boundary, including grazing
 * along an edge. A head can peek over a wall from the normal height, but lowering the eyes can hide it. */
export function seesHead(w: World, x: number, y: number, z: number, px: number, py: number, top: number): boolean {
  const dx = px - x, dy = py - y;
  const length2 = dx * dx + dy * dy;
  if (!length2) return false;
  for (const group of [w.players, w.decoys]) for (const r of group) {
    if (!r.alive || ('popped' in r && r.popped !== -1)) continue;
    const u = ((r.x - x) * dx + (r.y - y) * dy) / length2;
    if (!(u > 0 && u < 1) || length2 * u * u < 0.09 || length2 * (1-u) ** 2 < 0.09) continue;
    const base = r.bubbleTicks ? FLOAT : 0;
    const height = z + u * (top - z);
    if (height > base && height < base + HEAD_TOP && (r.x - x - dx*u) ** 2 + (r.y - y - dy*u) ** 2 < 0.05) return false;
  }
  if (Math.min(z, top) > 1 && !w.falling.length && !w.train) return true;
  let cx = Math.round(x), cy = Math.round(y);
  const sx = Math.sign(dx), sy = Math.sign(dy);
  let tx = dx ? (cx + sx * 0.5 - x) / dx : Infinity;
  let ty = dy ? (cy + sy * 0.5 - y) / dy : Infinity;
  const train = w.train, line = train && w.rails[train.line];
  const span = train && trainSpan(w, train, w.tick);
  while (Math.min(tx, ty) < 1) {
    const t = Math.min(tx, ty);
    if (tx === t) { cx += sx; tx += 1 / Math.abs(dx); }
    if (ty === t) { cy += sy; ty += 1 / Math.abs(dy); }
    const h = z + (top - z) * t;
    const tile = w.tiles[cy * w.w + cx];
    if (tile && h <= (tile === TNT ? 0.88 : 1)) return false;
    if (line && span && (line.dir === 'h' ? cy : cx) === line.at) {
      const u = line.dir === 'h' ? cx : cy;
      if (u >= span[0] && u <= span[1] && h < 1.3) return false;
    }
    for (const f of w.falling) if (cx === f.cx && cy === f.cy) {
      const bottom = fallHeight(f.landAt - w.tick);
      if (h >= bottom && h < bottom + 1) return false;
    }
  }
  return true;
}

export function fallHeight(left: number): number {
  return 3.6 * (1 - (1 - left / FALL_TICKS) ** 2);
}

// One texture sheet, made when the map changes. Its upper half holds the game's own art, the lower half
// the distant skyline. Inset the edges of each picture so filtering never pulls in a neighbouring tile.
const SHEET = 1024, CELL = 128, SIDE = 124;
const WHITE = 0, WALL = 1, BRICK = 2, FLOOR = 6, BARREL = 8, ICON = 9, FIRE = 23, SHADE = 29, HALO = 30, SHELL = 31;
const kinds = Object.keys(ITEM_COLOR) as ItemKind[];
const SKY: Record<MapId, [string, string, string]> = {
  midnight: ['#070d27', '#624c99', '#151c3b'],
  western: ['#29649b', '#ffd28c', '#aa5340'],
  ice: ['#124877', '#c2f7ff', '#689bc0'],
  factory: ['#101927', '#d3845b', '#303345'],
  blackout: ['#020307', '#444456', '#101019'],
};
type Ctx = CanvasRenderingContext2D;

function horizon(c: Ctx, map: MapId): void {
  const [top, low, ridge] = SKY[map];
  const sky = c.createLinearGradient(0, 570, 0, 1010);
  sky.addColorStop(0, top);
  sky.addColorStop(1, low);
  c.fillStyle = sky;
  c.fillRect(0, 512, SHEET, 512);
  const city = map === 'midnight' || map === 'factory' || map === 'blackout';
  if (map === 'midnight' || map === 'ice') {
    for (let i = 0; i < 220; i++) {
      c.fillStyle = i % 3 ? '#e7faffaa' : '#e7faff55';
      c.fillRect((i * 137) % 1024, 534 + (i * i * 11) % 415, 1 + i % 2, 1 + i % 2);
    }
  }
  if (map !== 'blackout') {
    c.fillStyle = map === 'western' ? '#ffebae' : '#dcf6ff';
    c.shadowColor = c.fillStyle;
    c.shadowBlur = 42;
    c.beginPath(); c.arc(282, 885, 34, 0, Math.PI * 2); c.fill();
    c.shadowBlur = 0;
  }
  for (let layer = 0; layer < 2; layer++) {
    c.globalAlpha = layer ? 1 : 0.48;
    for (let i = 0; i < 32; i++) {
      const h = 26 + ((i * 359 + i * i * 11 + layer * 71) % (layer ? 54 : 90));
      const x = i * 32, y = 1024 - h;
      c.fillStyle = ridge;
      if (city) {
        c.fillRect(x, y, 33, h);
        if (map === 'factory' && i % 4 === 1) {
          c.fillRect(x + 7, y - 46, 11, 47);
          c.fillStyle = '#ff985e';
          c.fillRect(x + 7, y - 46, 11, 4);
        }
        c.fillStyle = map === 'midnight' ? '#83d4ff' : '#ffca82';
        for (let j = 0; j < 12; j++) if ((j * i + i) % 5 < 2) c.fillRect(x + 6 + j % 3 * 8, y + 7 + Math.floor(j / 3) * 10, 3, 3);
      } else {
        const mesa = map === 'western' ? 21 : 1;
        c.beginPath(); c.moveTo(x - 65, 1024); c.lineTo(x - mesa, y); c.lineTo(x + mesa, y);
        c.lineTo(x + 92, 1024); c.fill();
        c.fillStyle = map === 'ice' ? '#d6fbff' : '#e19057';
        c.beginPath(); c.moveTo(x - mesa, y); c.lineTo(x + mesa, y); c.lineTo(x + 31, y + h * 0.35); c.fill();
      }
    }
  }
  c.globalAlpha = 1;
}

/** One tinted quad per column, including its glow, sparks and white-hot core. Red holds the coloured
 * fire and green holds the amount of white to mix into it. All six frames are made once per map. */
function plume(c: Ctx, frame: number): void {
  c.translate(62, 122);
  const glow = c.createRadialGradient(0,-39,1,0,-39,61);
  glow.addColorStop(0, '#ff0000cc');
  glow.addColorStop(1, '#ff000000');
  c.fillStyle = glow;
  c.fillRect(-62, -120, 124, 122);
  c.shadowBlur = 8;
  c.shadowColor = '#ff0000';
  for (let j = -3; j <= 3; j++) {
    const x = j * 10, h = 106 - Math.abs(x) * 1.85 + 12 * Math.sin(j * 9 + frame * 4);
    const lean = Math.cos(j + frame) * 14;
    const fire = c.createLinearGradient(0, -h, 0, 0);
    fire.addColorStop(0, '#ff0000bc');
    fire.addColorStop(0.38, '#ff0000f2');
    fire.addColorStop(1, j === 0 ? '#ffffff' : '#ffa9a9');
    c.fillStyle = fire;
    c.beginPath(); c.moveTo(x - 13, 0);
    c.bezierCurveTo(x - 19, -h * 0.5, x + 12, -h * 0.52, x + lean, -h);
    c.bezierCurveTo(x + 8, -h * 0.5, x + 18, -h * 0.53, x + 13, 0); c.fill();
  }
  c.shadowBlur = 0;
  c.fillStyle = '#ff7979';
  for (let i = 0; i < 16; i++) c.fillRect((i * 31 + frame * 7) % 106 - 53, -45 - (i * 17 + frame * 12) % 73, 2, 4);
}

function atlas(map: MapId): HTMLCanvasElement {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = SHEET;
  const c = sheet.getContext('2d')!;
  horizon(c, map);
  for (let i = 0; i < 32; i++) {
    c.save();
    c.translate(i % 8 * CELL + 2, Math.floor(i / 8) * CELL + 2);
    c.beginPath(); c.rect(0, 0, SIDE, SIDE); c.clip();
    c.fillStyle = '#fff';
    if (i === WHITE) c.fillRect(0, 0, SIDE, SIDE);
    else if (i < BARREL) {
      c.fillStyle = SKY[map][2]; c.fillRect(0, 0, SIDE, SIDE);
      if (i === WALL) drawHard(c, 0, 0, SIDE, map);
      else if (i < FLOOR) drawSoft(c, 0, 0, SIDE, map, i - BRICK);
      else {
        drawFloor(c, i - FLOOR, 1, 0, 0, SIDE, map);
        c.strokeStyle = '#b1d5ed22'; c.lineWidth = 3; c.strokeRect(0, 0, SIDE, SIDE);
      }
      // The base of each wall falls into shadow, with a narrow rim catching the sky.
      const shade = c.createLinearGradient(0, 0, 0, SIDE);
      if (i < FLOOR) {
        shade.addColorStop(0, '#ffffff48');
        shade.addColorStop(0.05, '#ffffff06');
        shade.addColorStop(0.6, '#080d1a0a');
        shade.addColorStop(1, '#03061386');
      } else {
        shade.addColorStop(0, '#080d1a28');
        shade.addColorStop(0.5, '#ffffff08');
        shade.addColorStop(1, '#080d1a28');
      }
      c.fillStyle = shade; c.fillRect(0, 0, SIDE, SIDE);
    } else if (i === BARREL) {
      c.fillStyle = '#831f1b'; c.fillRect(0, 0, SIDE, SIDE);
      drawBarrel(c, 0, 0, SIDE);
    } else if (i < FIRE) drawItemTile(c, kinds[i - ICON], 4, 4, SIDE - 8);
    else if (i < SHADE) plume(c, i - FIRE);
    else {
      const g = c.createRadialGradient(62, 62, 0, 62, 62, 61);
      g.addColorStop(0, i === SHELL ? '#ffffff00' : '#fff');
      g.addColorStop(i === SHELL ? 0.94 : 0.56, i === SHELL ? '#ffffffbd' : '#ffffff66');
      g.addColorStop(1, '#ffffff00');
      c.fillStyle = g; c.fillRect(0, 0, SIDE, SIDE);
    }
    c.restore();
  }
  return sheet;
}

// Position, sheet coordinates, tint, opacity. Each batch reuses its storage and its WebGL buffer.
const STRIDE = 9;
const WHITE_INK = 0xffffff;
/** The robot palette is hex. The same colours mixed for a zombie come back as rgb(r,g,b). */
export function ink(s: string): number {
  if (s[0] === '#') return parseInt(s.slice(1), 16);
  const [r, g, b] = s.slice(4, -1).split(',').map(Number);
  return r * 65536 + g * 256 + b;
}
class Batch {
  data = new Float32Array(8192 * STRIDE);
  used = 0;
  buffer: WebGLBuffer;

  constructor(gl: WebGLRenderingContext) {
    this.buffer = gl.createBuffer()!;
  }

  point(x: number, y: number, z: number, u: number, v: number, color: number, light: number, alpha: number): void {
    if (this.used === this.data.length) {
      const next = new Float32Array(this.used * 2);
      next.set(this.data);
      this.data = next;
    }
    const a = this.data;
    let i = this.used;
    a[i++] = x; a[i++] = y; a[i++] = z;
    a[i++] = u / SHEET; a[i++] = v / SHEET;
    a[i++] = (color >> 16) * light / 255;
    a[i++] = ((color >> 8) & 255) * light / 255;
    a[i++] = (color & 255) * light / 255;
    a[i++] = alpha;
    this.used = i;
  }

  /** Starting at bottom left, across by (dx,dy), then up by dz (or back along the floor by bx,by). */
  face(x: number, y: number, z: number, dx: number, dy: number, dz: number, tile: number, color = WHITE_INK, light = 1, alpha = 1, bx = 0, by = 0): void {
    const u = tile % 8 * CELL + 3, v = Math.floor(tile / 8) * CELL + 3, end = SIDE - 2;
    this.point(x, y, z, u, v + end, color, light, alpha);
    this.point(x + dx, y + dy, z, u + end, v + end, color, light, alpha);
    this.point(x + dx + bx, y + dy + by, z + dz, u + end, v, color, light, alpha);
    this.point(x, y, z, u, v + end, color, light, alpha);
    this.point(x + dx + bx, y + dy + by, z + dz, u + end, v, color, light, alpha);
    this.point(x + bx, y + by, z + dz, u, v, color, light, alpha);
  }

  flat(x: number, y: number, z: number, w: number, h: number, tile: number, color = WHITE_INK, light = 1, alpha = 1): void {
    this.face(x - w / 2, y + h / 2, z, w, 0, 0, tile, color, light, alpha, 0, -h);
  }

  box(x: number, y: number, z: number, w: number, d: number, h: number, color: number, tile = WHITE, sides = 15): void {
    const l = x - w / 2, r = x + w / 2, f = y - d / 2, b = y + d / 2;
    if (sides & 1) this.face(r, f, z, -w, 0, h, tile, color, 0.98);
    if (sides & 2) this.face(r, b, z, 0, -d, h, tile, color, 0.68);
    if (sides & 4) this.face(l, b, z, w, 0, h, tile, color, 0.83);
    if (sides & 8) this.face(l, f, z, 0, d, h, tile, color, 0.79);
    this.flat(x, y, z + h, w, d, tile, color, 1.1);
    if (z > 0.04) this.flat(x, y, z, w, d, tile, color, 0.49);
  }

}

function scenery(b: Batch, w: World): void {
  b.used = 0;
  const breaking = new Set(w.burning.map(t => t.cy * w.w + t.cx));
  const solid = (k: number): boolean => w.tiles[k] === HARD || (w.tiles[k] === SOFT && !breaking.has(k));
  for (let k = 0; k < w.tiles.length; k++) {
    const x = k % w.w, y = Math.floor(k / w.w), tile = w.tiles[k];
    if (!solid(k)) b.flat(x, y, 0, 1, 1, FLOOR + ((x + y) & 1));
    if (solid(k)) {
      // (the outer wall's outside is drawn too: Lookout's camera can look over it from there)
      const mask = +!solid(k - w.w) + 2 * +!(x < w.w - 1 && solid(k + 1)) + 4 * +!solid(k + w.w) + 8 * +!(x > 0 && solid(k - 1));
      b.box(x, y, 0, 1, 1, 1, WHITE_INK, tile === HARD ? WALL : BRICK + softVariant(x, y), mask);
    } else if (tile === TNT) b.box(x, y, 0, 0.8, 0.8, 0.88, WHITE_INK, BARREL);
  }
  for (const line of [...w.rails, ...w.belts]) {
    const h = line.dir === 'h', belt = 'way' in line;
    const len = (h ? w.w : w.h) - 2;
    const strip = (along: number, across: number, z: number, l: number, d: number, color: number) =>
      b.flat(h ? along : line.at + across, h ? line.at + across : along, z + (h ? 0 : 0.001), h ? l : d, h ? d : l, WHITE, color);
    if (belt) strip((len + 1) / 2, 0, 0.003, len, 0.9, 0x192331);
    else for (let i = 1; i <= len * 3; i++) strip(0.34 + i / 3, 0, 0.003, 0.14, 0.91, 0x784934);
    for (const side of [-1,1]) strip((len + 1) / 2, side * (belt ? 0.43 : 0.29), 0.006, len, 0.065, 0xb9c9d5);
  }
  // A panorama on a distant ring, behind the outer wall. Two wraps per revolution.
  const sky = (i: number, u: number, high: boolean): void => {
    const a = i * Math.PI / 16;
    b.point(w.w / 2 + 36 * Math.sin(a), w.h / 2 - 36 * Math.cos(a), high ? 51 : -1,
      u, high ? 513 : 1023, WHITE_INK, 1, 1);
  };
  for (let i = 0; i < 32; i++) {
    const u = (i % 16) * 64;
    sky(i,u,false); sky(i+1,u+64,false); sky(i,u,true);
    sky(i,u,true); sky(i+1,u+64,false); sky(i+1,u+64,true);
  }
}

// Big with seven or eight players is 19 by 17 including the wall.
const RES = 8, TILES = 20, GRID = RES * TILES;
const VERTEX = `
attribute vec3 pos;
attribute vec2 uv;
attribute vec4 tint;
uniform vec3 eye;
uniform vec4 axes;
uniform vec2 lens;
varying mediump vec2 tex, cell;
varying lowp vec4 color;
varying mediump float fog;
void main() {
  vec3 d = pos-eye;
  float across = dot(d.xy, axes.xy);
  float ahead = dot(d.xy, vec2(axes.y,-axes.x));
  float depth = ahead*axes.z-d.z*axes.w;
  float up = ahead*axes.w+d.z*axes.z;
  gl_Position = vec4(across*lens.x, up*lens.y, 1.001*depth-0.07, depth);
  tex = uv;
  cell = (pos.xy+0.5)/${TILES}.0;
  color = tint;
  fog = uv.y>0.5 ? 0.0 : min(0.55, length(d.xy)*0.032);
}`;

const PIXEL = `
precision mediump float;
uniform sampler2D sheet, lightmap;
uniform vec3 mist;
uniform float daylight;
varying mediump vec2 tex, cell;
varying lowp vec4 color;
varying mediump float fog;
void main() {
  vec4 art = texture2D(sheet, tex);
  vec3 surface = color.a<0.0 ? mix(color.rgb,vec3(1.0),art.g) : art.rgb*color.rgb;
  vec3 rgb = mix(surface,mist,fog);
  if (daylight >= 0.0) rgb *= tex.y>0.5 ? vec3(daylight) : texture2D(lightmap,cell).rgb;
  gl_FragColor = vec4(rgb, art.a*abs(color.a));
}`;

// Eight samples per tile. Paint each light into only its own footprint once, even in a long chain.
// The fragment shader reads at most two textures, independent of how many bombs are burning.
function illuminate(data: Uint8Array, w: World, sources: Light[], day: number): void {
  const red = redFlash(w);
  data.fill(Math.round(255 * day));
  if (red) for (let i = 0; i < data.length; i += 4) data[i + 1] = data[i + 2] = day * 255 * (1 - 0.76 * red);
  if (day === 1 && !red) return;
  for (const l of sources) {
    const cx = (l.x + 0.5) * RES - 0.5, cy = (l.y + 0.5) * RES - 0.5, r = l.r * RES;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(GRID - 1, cy + r); y++) {
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(GRID - 1, cx + r); x++) {
        const k = (y * GRID + x) * 4;
        const t = Math.min(255, (1 - ((x - cx) ** 2 + (y - cy) ** 2) / (r * r)) * 430);
        if (t <= 0) continue;
        data[k] = Math.max(data[k], l.green ? t * 0.3 : t);
        data[k+1] = Math.max(data[k+1], l.red ? t * 0.22 : t);
        data[k+2] = Math.max(data[k+2], l.red || l.green ? t * 0.18 : t * 0.93);
      }
    }
  }
}

function program(gl: WebGLRenderingContext): WebGLProgram {
  const p = gl.createProgram()!;
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, PIXEL]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(p, shader);
    gl.deleteShader(shader);
  }
  // Both programs share the first three attribute slots. RobotModels returns them to the arena.
  ['pos','uv','tint'].forEach((name,i) => gl.bindAttribLocation(p,i,name));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'WebGL unavailable');
  gl.useProgram(p);
  for (const [i, name] of ['sheet', 'lightmap'].entries()) {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(p, name), i);
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GRID, GRID, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.enable(gl.DEPTH_TEST);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  return p;
}

function machinery(b: Batch, w: World): void {
  const tr = w.train;
  if (tr && w.tick >= tr.warnAt && w.tick <= tr.exitAt) {
    const line = w.rails[tr.line], h = line.dir === 'h', end = (h ? w.w : w.h) - 1.5;
    const [back, front] = trainSpan(w, tr, w.tick);
    const along = (u: number, v: number, z: number, len: number, width: number, height: number, color: number) =>
      b.box(h ? u : line.at + v, h ? line.at + v : u, z, h ? len : width, h ? width : len, height, color);
    for (const u of [0.53, end - 0.03]) {
      for (const s of [-1,1]) along(u, s * 0.34, 0.77, 0.1, 0.19, 0.19, (w.tick % 24 < 12) === (s < 0) ? 0xff3223 : 0x550808);
    }
    let nose = tr.dir > 0 ? front : back;
    for (const [i, len] of TRAIN_CARS.entries()) {
      const tail = nose - tr.dir * len;
      const lo = Math.max(0.5, Math.min(nose, tail)), hi = Math.min(end, Math.max(nose, tail));
      if (hi > lo) {
        const mid = (hi + lo) / 2;
        along(mid, 0, 0.03, hi - lo, 0.9, 1.09, i === 0 ? 0xa52d20 : 0x2a4555);
        along(mid, 0, 1.12, hi - lo, 0.96, 0.14, 0x1b2436);
        for (const s of [-1,1]) along(mid, s * 0.454, 0.69, (hi - lo) * 0.77, 0.025, 0.31, 0xffdc89);
        if (!i) {
          along(mid, 0, 1.22, 0.23, 0.23, 0.39, 0x222735);
          along(nose, 0, 0.65, 0.1, 0.24, 0.23, 0xffe391);
        }
      }
      nose = tail - tr.dir * TRAIN_COUPLING;
    }
  }
  for (const belt of w.belts) {
    const h = belt.dir === 'h', len = (h ? w.w : w.h) - 2;
    const warning = w.beltFlip > w.tick && w.beltFlip - w.tick <= BELT_WARN_TICKS;
    const col = warning && w.tick % 20 < 10 ? 0xff921c : 0x6ddbea;
    for (let i = 0; i < len; i++) {
      const u = i + 0.5 + ((w.beltRun * belt.way % 1) + 1) % 1;
      for (const side of [-1,1]) {
        const a = belt.way * w.beltWay * -0.21, d = side * 0.29;
        b.face(h ? u : belt.at, h ? belt.at : u, h ? 0.013 : 0.016, h ? a : d, h ? d : a, 0, WHITE, col, 1, 1, h ? 0.11 : 0, h ? 0 : 0.11);
      }
    }
  }
  for (const wire of w.wires) {
    const h = wire.dir === 'h';
    b.box(wire.cx, wire.cy, 0.28, h ? 1 : 0.025, h ? 0.025 : 1, 0.035, wire.armed ? 0xff3653 : 0xffc650);
    for (const s of [-0.44,0.44]) b.box(wire.cx + (h ? s : 0), wire.cy + (h ? 0 : s), 0, 0.09, 0.09, 0.4, 0xce9566);
  }
  for (const gate of w.gates) if (w.tick >= gate.openAt - 2 * TICK_HZ) {
    const dx = DX[gate.dir], dy = DY[gate.dir];
    b.box(gate.cx + dx * 0.48, gate.cy + dy * 0.48, 0, dx ? 0.06 : 0.8, dy ? 0.06 : 0.8, 0.95, w.tick >= gate.openAt ? 0x213922 : 0x66fc49);
    for (const s of [-1,1]) b.box(gate.cx + dy * s * 0.4 + dx * 0.51, gate.cy + dx * s * 0.4 + dy * 0.51, 0, 0.04, 0.04, 1.04, 0xa9ff42);
  }
}

/** The key a robot glides by: a player's id, or a decoy's owner, slot and birth (a new decoy starts afresh). */
const glideKey = (r: Player): string => ('popped' in r ? `d${r.id}.${(r as Decoy).slot}.${(r as Decoy).born}` : `p${r.id}`);

/**
 * Where the eye is. The rules move a robot in ticks (a sixtieth of a second) and the screen draws frames that
 * never line up with them exactly: a frame with no tick, the next with two, or on a quick screen a tick every
 * other frame. Read straight, the view judders as it walks (the owner's report, 14 December 2026: stuttering).
 * So each new position is glided to over the time the last one took to come, starting from where the eye was
 * drawn last frame: a steady walk is drawn exactly, and an uneven one evenly. A respawn or someone new to watch snaps.
 */
export class Follow {
  x = 0;
  y = 0;
  z = 0;
  last = -1;
  id = -1;
  private fromX = 0;
  private fromY = 0;
  private toX = 0;
  private toY = 0;
  private from = 0;
  private span = 1 / 60;
  private changed = -1;
  track(id: number, time: number, x: number, y: number, z: number): void {
    const jump = this.id !== id || Math.abs(x - this.toX) + Math.abs(y - this.toY) > 1.25;
    if (jump) {
      this.fromX = this.toX = this.x = x;
      this.fromY = this.toY = this.y = y;
      this.from = this.changed = time;
    } else if (x !== this.toX || y !== this.toY) {
      this.span = Math.min(1 / 20, Math.max(1 / 240, time - this.changed));
      this.fromX = this.x;
      this.fromY = this.y;
      this.toX = x;
      this.toY = y;
      this.from = this.last < 0 ? time : Math.min(time, this.last);
      this.changed = time;
    }
    const k = this.span > 0 ? Math.min(1, Math.max(0, (time - this.from) / this.span)) : 1;
    this.x = this.fromX + (this.toX - this.fromX) * k;
    this.y = this.fromY + (this.toY - this.fromY) * k;
    const dt = Math.max(0, time - this.last);
    this.z += (jump ? 1 : 1 - Math.exp(-dt / 0.08)) * (z - this.z);
    this.id = id;
    this.last = time;
  }
}

/** One WebGL surface under the existing transparent ghost layer, which now carries the visor.
 * Only created if a player actually requests first person. No readbacks or canvas copies per frame. */
export class FirstPerson {
  readonly steering = new Steering();
  private eye = new Follow();
  /** where the picture is drawn from: the eye, or behind and above it (Behind) */
  private cam = { x: 0, y: 0, z: 0 };
  private chasing = false;
  /** Rear view (the owner's ask, 1 January 2027: "turn my head 180 degrees without actually moving my direction just as
   * a viewer"): while it is on the picture looks behind, in every control style. Only the picture: the steering, and so
   * the pad, the robot and a throw, go by the way ahead as before. */
  rear = false;
  /** how far round the picture has turned for it (radians), and when last drawn */
  private behind = 0;
  private behindAt = 0;
  /** Every other robot and every bomb glides between the rules' ticks as the eye does (Follow), by a key of its own,
   * so they move as evenly as the view; each remembers the frame it was last drawn, to forget the gone. */
  /** watching someone else: who (-2 the angel's ring, -1 nobody), the angle drawn, and when last drawn */
  private watched = -1;
  private watching = 0;
  private watchedAt = 0;
  private glides = new Map<string, { f: Follow; seen: number }>();
  private frames = 0;
  private map?: MapId;
  private ground?: number;
  private sheet!: HTMLCanvasElement;
  private readonly arena: WebGLProgram;
  private readonly models: RobotModels;
  private readonly bombs: BombModels;
  private fog = 0;
  private built: Batch;
  private live: Batch;
  private fx: Batch;
  private cols = new Uint8Array(GRID * GRID * 4);
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private attrs: number[];
  private angle = 0;
  private cos = 1;
  private sin = 0;
  private tilt = 0;
  private lens = 0;
  private light: Light[] = [];
  /** when you were knocked out (frame time), for the red glow; -1 while you are in the round */
  private downAt = -1;

  constructor(private gl: WebGLRenderingContext) {
    const p = this.arena = program(gl);
    this.models = new RobotModels(gl, TILES);
    this.bombs = new BombModels(gl, TILES);
    this.attrs = ['pos', 'uv', 'tint'].map(n => gl.getAttribLocation(p, n));
    for (const i of this.attrs) gl.enableVertexAttribArray(i);
    for (const k of ['eye', 'axes', 'lens', 'mist', 'daylight']) this.loc[k] = gl.getUniformLocation(p, k);
    this.built = new Batch(gl);
    this.live = new Batch(gl);
    this.fx = new Batch(gl);
  }

  reset(w: World, me: Player): void {
    this.steering.reset(opening(w, me));
    this.eye.id = -1;
    this.glides.clear();
    this.ground = undefined;
    this.downAt = -1;
  }

  private draw(b: Batch, upload = true): void {
    if (!b.used) return;
    const g = this.gl;
    g.bindBuffer(g.ARRAY_BUFFER, b.buffer);
    if (upload) g.bufferData(g.ARRAY_BUFFER, b.data.subarray(0,b.used), b === this.built ? g.STATIC_DRAW : g.STREAM_DRAW);
    g.vertexAttribPointer(this.attrs[0], 3, g.FLOAT, false, STRIDE * 4, 0);
    g.vertexAttribPointer(this.attrs[1], 2, g.FLOAT, false, STRIDE * 4, 12);
    g.vertexAttribPointer(this.attrs[2], 4, g.FLOAT, false, STRIDE * 4, 20);
    g.drawArrays(g.TRIANGLES, 0, b.used / STRIDE);
  }

  frame(w: World, me: Player, map: MapId, prefs: Prefs, time: number, c: Ctx, width: number, height: number, name: (i: number) => string, crown: (i: number) => boolean): void {
    const g = this.gl;
    if (g.isContextLost()) throw new Error('WebGL context lost');
    const angel = me.angel && w.tick >= me.angelFrom;
    // Knocked out, you watch someone still in: the round's winner once it is over (the owner's report, 14 December
    // 2026: the view used to jump to top down for the result), else the first robot still standing.
    const winner = w.over && w.over.winner >= 0 ? w.players[w.over.winner] : undefined;
    const p = me.alive || angel ? me : winner?.alive ? winner : w.players.find(r => r.alive && !r.zombie) ?? me;
    const down = !me.alive && !angel;
    if (down && this.downAt < 0) this.downAt = time;
    else if (!down) this.downAt = -1;
    const at = angel ? perimeterAt(w, me.angelS) : p;
    const floating = p.bubbleTicks > 0;
    this.eye.track(p.id, time, at.x, at.y, angel ? 2.35 : floating ? FLOAT + 1 : prefs.eyeHeight / 100);
    const dir = angel ? angelAim(w, me).dir : p.facing;
    if (angel || p !== me) {
      // Watching someone else, or the angel's ring: the view turns smoothly to where they look (it used to snap)
      const want = angel && !dir ? Math.atan2(w.w / 2 - this.eye.x, this.eye.y - w.h / 2) : CARDINAL.indexOf(dir || 2) * QUARTER;
      const key = angel ? -2 : p.id, dt = Math.max(0, Math.min(0.1, time - this.watchedAt));
      if (key !== this.watched) this.watching = this.angle;
      const off = want - this.watching;
      this.watching += (off - 2 * Math.PI * Math.round(off / (2 * Math.PI))) * (1 - Math.exp(-dt / WATCH_EASE));
      this.angle = this.watching;
      this.watched = key;
      this.watchedAt = time;
    } else {
      this.angle = this.steering.angle(time, prefs.turnSpeed);
      this.watched = -1;
    }
    const behind = this.rear && p === me && !angel ? Math.PI : 0, since = Math.max(0, Math.min(0.1, time - this.behindAt));
    this.behind = prefs.calm ? behind : behind + (this.behind - behind) * Math.exp(-since / REAR_EASE);
    this.behindAt = time;
    this.angle += this.behind;
    this.cos = Math.cos(this.angle);
    this.sin = Math.sin(this.angle);
    // Behind (the owner's ask, 14 December 2026: a camera further back, to see more of the arena): the eye moves back
    // along the view and up, kept inside the outer wall, and your own robot is drawn.
    const back = (this.chasing = prefs.chase && !angel) ? prefs.chaseBack / 100 : 0;
    const cam = this.cam;
    cam.x = Math.min(w.w - 1.5, Math.max(0.5, this.eye.x - this.sin * back));
    cam.y = Math.min(w.h - 1.5, Math.max(0.5, this.eye.y + this.cos * back));
    cam.z = this.eye.z + (back ? CHASE_RISE + back * CHASE_CLIMB : 0);
    this.tilt = cameraTilt(cam.z, prefs.lookDown);
    this.lens = 1 / Math.tan(prefs.fov * Math.PI / 360);
    if (back && p === me && prefs.fpStyle === 'lookout') {
      // Lookout: pulled up while the robot isn't going where you look, and over the outer wall rather than stopped by it
      const { x, y } = this.eye, out = (d: number, at: number, size: number): number => (d ? ((d > 0 ? size - 1.5 : 0.5) - at) / d : Infinity);
      const gap = Math.max(0.3, Math.min(out(-this.sin, x, w.w), out(this.cos, y, w.h)));
      const at = pullUp({ back, z: cam.z, tilt: this.tilt }, this.steering.rise, this.eye.z, Math.atan(height / (width * this.lens)), gap);
      cam.x = x - this.sin * at.back;
      cam.y = y + this.cos * at.back;
      cam.z = at.z;
      this.tilt = at.tilt;
    }
    const { x, y, z } = cam;
    g.viewport(0, 0, g.drawingBufferWidth, g.drawingBufferHeight);
    g.uniform3f(this.loc.eye, x, y, z);
    g.uniform4f(this.loc.axes, this.cos, this.sin, Math.cos(this.tilt), Math.sin(this.tilt));
    g.uniform2f(this.loc.lens, this.lens, this.lens * width / height);
    const day = flashLight(w);
    g.uniform1f(this.loc.daylight, w.dark ? day : -1);
    if (map !== this.map) {
      this.sheet = atlas(map);
      g.activeTexture(g.TEXTURE0);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, this.sheet);
      const fog = this.fog = ink(SKY[map][1]);
      g.uniform3f(this.loc.mist, (fog >> 16) / 255, ((fog >> 8) & 255) / 255, (fog & 255) / 255);
      this.map = map;
      this.ground = undefined;
    }
    this.light = w.dark ? lights(w) : [];
    if (w.dark) {
      illuminate(this.cols, w, this.light, day);
      g.activeTexture(g.TEXTURE1);
      g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, GRID, GRID, g.RGBA, g.UNSIGNED_BYTE, this.cols);
    }
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    const key = groundKey(w);
    if (this.ground !== key) scenery(this.built, w);
    // The static geometry has outward-facing sides and top faces. Dynamic solids may also be
    // viewed from below (a falling block or a plane), and the two-sided effects face the eye.
    g.enable(g.CULL_FACE);
    this.draw(this.built, this.ground !== key);
    g.disable(g.CULL_FACE);
    this.ground = key;
    this.live.used = this.fx.used = 0;
    machinery(this.live, w);
    this.objects(w, p, time, prefs, crown);
    this.draw(this.live);
    this.models.draw(x, y, z, this.cos, this.sin, this.tilt, this.lens, width / height, this.fog, w.dark ? day : -1);
    this.bombs.draw(x, y, z, this.cos, this.sin, this.tilt, this.lens, width / height, this.fog, w.dark ? day : -1);
    g.useProgram(this.arena);
    g.enable(g.BLEND);
    g.depthMask(false);
    this.draw(this.fx);
    g.depthMask(true);
    g.disable(g.BLEND);
    this.visor(c, w, p, me, prefs, width, height, name);
    if (this.downAt >= 0) this.hurt(c, width, height, time - this.downAt);
  }

  /**
   * Knocked out (the owner's ask, 14 December 2026): the screen flashes red and fades to a red glow round its
   * edges, which stays while you watch the rest of the round.
   */
  private hurt(c: Ctx, width: number, height: number, since: number): void {
    const flash = Math.exp(-since / 0.4);
    const x0 = width / 2, y0 = height / 2;
    const glow = c.createRadialGradient(x0, y0, Math.min(x0, y0) * 0.35, x0, y0, Math.hypot(x0, y0));
    glow.addColorStop(0, `rgba(255,24,32,${(0.38 * flash).toFixed(3)})`);
    glow.addColorStop(1, `rgba(255,24,32,${(0.42 + 0.4 * flash).toFixed(3)})`);
    c.save();
    c.fillStyle = glow;
    c.fillRect(0, 0, width, height);
    c.restore();
  }

  private billboard(x: number, y: number, z: number, width: number, height: number, tile: number, color: number, alpha = 1, light = 1): void {
    const dx = this.cos * width, dy = this.sin * width;
    this.fx.face(x - dx / 2, y - dy / 2, z, dx, dy, height, tile, color, light, alpha);
  }

  /** Cull a sphere around the whole robot, including its crown, before adding it to the shared mesh. */
  /** Where to draw something the rules move in ticks, glided like the eye (see `glides`). */
  private glide(key: string, x: number, y: number, time: number): { x: number; y: number } {
    let g = this.glides.get(key);
    if (!g) this.glides.set(key, (g = { f: new Follow(), seen: 0 }));
    g.seen = this.frames;
    g.f.track(0, time, x, y, 0);
    return g.f;
  }

  private robot(x: number, y: number, z: number, facing: Dir, walk: number | null, c: BotColor, crown: boolean, reach: number): void {
    const dx = x - this.cam.x, dy = y - this.cam.y;
    const ahead = dx * this.sin - dy * this.cos, across = dx * this.cos + dy * this.sin;
    const depth = ahead * Math.cos(this.tilt) + (this.cam.z - z - 0.62) * Math.sin(this.tilt);
    if (depth < -0.81 || Math.abs(across) * this.lens > depth + 0.81 * Math.hypot(1, this.lens)) return;
    this.models.add(x, y, z, DX[facing || 2], DY[facing || 2], walk, ink(c.body), crown, reach);
  }

  /** All the metal and the rope go in one indexed draw. Sparks use the existing effects batch. */
  private bomb(x: number, y: number, z: number, r: number, color: number, share: number, heat: number, t: number): void {
    const dx = x - this.cam.x,
      dy = y - this.cam.y;
    const depth = (dx * this.sin - dy * this.cos) * Math.cos(this.tilt) + (this.cam.z - z) * Math.sin(this.tilt);
    if (depth < -0.96 || Math.abs(dx * this.cos + dy * this.sin) * this.lens > depth + 0.96 * Math.hypot(1, this.lens)) return;
    const tip = wickEnd(share),
      glow = 0.91 + 0.15 * Math.sin(t * 54) + 0.12 * Math.sin(t * 97);
    this.bombs.add(x, y, z, r, color, share, tip.x, tip.z, heat, glow);
    // Offset the light towards the eye so the cord never hides its own glowing tip.
    const sx = x + r * (tip.x * this.cos - 0.13 * this.sin);
    const sy = y + r * (tip.x * this.sin + 0.13 * this.cos),
      sz = z + r * (tip.z + 0.045);
    const halo = r * glow * (1.44 + heat);
    this.billboard(sx, sy, sz - halo / 2, halo, halo, HALO, 0xff600c, 0.6, 1.45);
    this.billboard(sx, sy, sz - 0.22 * r, 0.44 * r, 0.44 * r, HALO, 0xffd548, 1, 1.6);
    this.billboard(sx, sy, sz - 0.13 * r, 0.26 * r, 0.26 * r, HALO, WHITE_INK);
    if (depth > 5) return;
    for (let i = 0; i < 8; i++) {
      const age = (t * 4.3 + i / 8) % 1,
        a = i * 2.4 + Math.sin(Math.floor(t * 4.3 + i / 8) * 7 + i) * 0.64;
      const u = Math.cos(a),
        v = Math.sin(a),
        l = (0.12 + age * 0.68) * r;
      const ox = sx + this.cos * u * l,
        oy = sy + this.sin * u * l,
        oz = sz + v * l + age * r * (0.32 - 0.27 * age);
      const w = r * 0.025,
        len = r * (0.29 - 0.16 * age);
      this.fx.point(ox - this.cos * v * w, oy - this.sin * v * w, oz + u * w, 64, 64, 0xffda69, 1, 1 - age);
      this.fx.point(ox + this.cos * v * w, oy + this.sin * v * w, oz - u * w, 64, 64, 0xffefb3, 1, 1 - age);
      this.fx.point(ox + this.cos * u * len, oy + this.sin * u * len, oz + v * len, 64, 64, 0xff720c, 1, 1 - age);
    }
  }

  private objects(w: World, p: Player, time: number, prefs: Prefs, crown: (i: number) => boolean): void {
    const b = this.live, fx = this.fx;
    if (++this.frames % 120 === 0) for (const [k, g] of this.glides) if (this.frames - g.seen > 60) this.glides.delete(k);
    for (const t of w.burning) {
      const k = t.ttl / FLAME_TICKS;
      b.box(t.cx, t.cy, 0, k, k, k * k, WHITE_INK, BRICK + softVariant(t.cx, t.cy));
    }
    for (const t of w.tntLit) this.billboard(t.cx, t.cy, -0.2, 1.55, 1.55, HALO, 0xff5f1e);
    for (const f of w.falling) {
      const z = fallHeight(f.landAt - w.tick);
      const floor = w.tiles[f.cy * w.w + f.cx] ? 1.015 : 0.025;
      fx.flat(f.cx, f.cy, floor, 1, 1, WHITE, 0x010208, 1, 0.85 - z * 0.08);
      for (const s of [-0.43,0.43]) {
        b.flat(f.cx + s, f.cy, floor + 0.003, 0.08, 0.94, WHITE, 0xff5234);
        b.flat(f.cx, f.cy + s, floor + 0.003, 0.94, 0.08, WHITE, 0xff5234);
      }
      b.box(f.cx, f.cy, z, 1, 1, 1, WHITE_INK, WALL);
      b.flat(f.cx, f.cy, z - 0.004, 0.98, 0.98, WHITE, 0xc92d17);
    }
    for (const it of w.items) {
      fx.flat(it.cx, it.cy, 0.022, 0.88, 0.88, SHADE, 0, 1, 0.7);
      this.billboard(it.cx, it.cy, 0.14 + Math.sin(time * 3 + it.cx) * 0.05, 0.61, 0.61, ICON + kinds.indexOf(it.kind), WHITE_INK);
    }
    for (const group of [w.players, w.decoys]) for (const r of group) {
      if (r.flying > 0) {
        const a = r.planeDir * 2 * Math.PI / TURN_STEPS;
        const x = r.planeX, y = r.planeY;
        const col = ink(colorById(r.colorId).body);
        b.box(x, y, 2.85, 0.32, 0.32, 0.24, col);
        for (let i = -3; i <= 3; i++) {
          b.box(x + 0.16 * i * Math.cos(a), y + 0.16 * i * Math.sin(a), 2.86, 0.21, 0.21, 0.15, col);
          b.box(x - 0.18 * i * Math.sin(a), y + 0.18 * i * Math.cos(a), 2.87, 0.23, 0.23, 0.07, WHITE_INK);
        }
      }
      if (r === p && !this.chasing) continue;
      if ('popped' in r) {
        // a decoy comes and goes in a puff of smoke, as top down (so a second robot of yours out of nowhere reads as one)
        const d = r as Decoy;
        const k = (w.tick - (d.popped >= 0 ? d.popped : d.born)) / POOF_TICKS;
        if (k >= 0 && k < 1) this.billboard(r.x, r.y, 0.05 + 0.4 * k, 1.1 + 0.7 * k, 1.1 + 0.7 * k, HALO, 0xdfe3ee, (1 - k) * 0.9);
      }
      const angel = r.angel && w.tick >= r.angelFrom;
      if (!r.alive && !angel || 'popped' in r && r.popped !== -1) continue;
      // (your own robot, seen from Behind, is exactly where the eye is)
      const { x, y } = angel ? perimeterAt(w, r.angelS) : r === p ? this.eye
        : this.glide(glideKey(r), r.x, r.y, time);
      const z = angel ? 1.24 : r.bubbleTicks ? FLOAT : 0;
      const col = r.zombie ? hordeLook() : colorById(r.colorId);
      fx.flat(x, y, 0.023, 0.95, 0.72, SHADE, 0, 1, 0.85);
      this.robot(x, y, z, r.facing, r.moving ? r.walk : null, col, crown(r.id), r.zombie ? 1.28 : r.carrying ? 2.55 : 0);
      if (r.bubbleTicks || r.shieldTicks || r.graceTicks || r.safeTicks || angel)
        this.billboard(x, y, z - 0.1, 1.28, 1.48, SHELL, r.bubbleTicks ? 0x6ff2d6 : 0xffffff);
    }
    for (const z of w.horde) if (z.dead < 0) this.robot(z.x, z.y, 0, z.facing, z.walk, hordeLook(), false, 1.28);
    for (const group of [w.bombs, w.fakeBombs]) for (const bomb of group) {
      if (bomb.state === 'held' && bomb.heldBy === p.id && !this.chasing) continue;
      const { x, y } = bomb.state === 'held' && bomb.heldBy === p.id ? this.eye : 'id' in bomb ? this.glide(`b${bomb.id}`, bomb.x, bomb.y, time) : bomb;
      const z = bomb.state === 'held' ? 1.56 : bomb.state === 'air'
        ? 1.22 + 1.25 * Math.sin(Math.PI * bomb.flyT / (FLY_TICKS_PER_TILE * bomb.flyDist)) : 0.34;
      const col = ink(colorById(w.players[bomb.owner]?.colorId).glow);
      const urgent = bomb.fuse < WARNING_TICKS;
      const pulse = Math.sin(time * (urgent ? 33 : 12));
      const heat = urgent ? (bomb.age % 8 < 4 ? .8 : .24) : 0;
      fx.flat(x, y, 0.026, 1, 1, SHADE, 0, 1, 0.95);
      this.bomb(x, y, z, .33 + pulse * .022, col, fuseShare(bomb), heat, time + Math.abs(bomb.id) * .13);
    }
    for (const d of w.drops) this.bomb(d.x, d.y, .27 + d.t * 2.55 / DROP_TICKS, .25,
      ink(colorById(w.players[d.owner].colorId).glow), .24, 0, time);
    for (const flames of [w.flames, w.fakeFlames]) for (const f of flames) this.fire(w, f, time, prefs.orangeFire);
  }

  private fire(w: World, f: Flame, time: number, orange: boolean): void {
    const { cx: x, cy: y } = f;
    // Cull whole tiles first, by a ball round the flame and its glow on the floor (centred a block up, 1.5 across
    // each way) against the sides of the view: right however far the view looks down (Look down, or a high camera),
    // including at tiles under or a little behind the eye.
    const dx = x - this.cam.x, dy = y - this.cam.y, ahead = dx * this.sin - dy * this.cos;
    const depth = ahead * Math.cos(this.tilt) + (this.cam.z - 1) * Math.sin(this.tilt);
    if (depth < -1.5 || Math.abs(dx * this.cos + dy * this.sin) * this.lens > depth + 1.5 * Math.hypot(1, this.lens)) return;
    const color = orange || f.tnt || !w.players[f.owner] ? 0xff7628 : ink(colorById(w.players[f.owner].colorId).glow);
    const phase = time * 23 + 3 * x + y * 5;
    const h = Math.min(1, f.ttl / 8) * (1.52 + 0.21 * Math.sin(phase) + (f.kind === 'c' ? 0.49 : 0));
    const tile = FIRE + Math.floor(phase) % 6;
    // (its glow on the floor, unless it is under the eye where a low, level view cannot see the floor; looking
    // down, or from high up, it can)
    if (ahead > 0.4 || this.cam.z > 1.5 || this.tilt > 0.5) this.fx.flat(x, y, 0.032, 1.4, 1.4, HALO, color, 1.2, 0.75);
    this.billboard(x, y, 0, 1.15, h, tile, color, -1, 1.12); // (only a little wider than a tile, so a blast in the next lane does not poke out through the wall between)
  }

  private visor(c: Ctx, w: World, p: Player, me: Player, prefs: Prefs, width: number, height: number, name: (i: number) => string): void {
    const x0 = width / 2, y0 = height / 2;
    const { x, y, z } = this.cam;
    const plate = (left: number, top: number, width: number, height: number) => {
      c.fillStyle = 'rgba(5,10,22,.8)';
      c.beginPath(); c.roundRect(left, top, width, height, 7); c.fill();
    };
    const text = (s: string, x: number, y: number, color = '#fff', max = 120) => {
      c.fillStyle = color;
      c.fillText(s, x, y, max);
    };
    const icon = (kind: ItemKind, x: number, y: number) => {
      const i = ICON + kinds.indexOf(kind);
      c.drawImage(this.sheet, i % 8 * CELL, Math.floor(i / 8) * CELL, CELL, CELL, x, y, 19, 19);
    };
    c.save();
    c.beginPath(); c.rect(0, 0, width, height); c.clip();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 12px system-ui';
    const lit = (x: number, y: number) => !w.dark || isLit(w, x, y, this.light);
    const labels: { x: number; y: number; half: number }[] = [];
    const arrows: { x: number; y: number }[] = [];
    const angle = this.angle / QUARTER;
    const st = Math.sin(this.tilt), ct = Math.cos(this.tilt);
    for (const group of [w.players, w.decoys]) for (const r of group) {
      if (r === p || !r.alive || 'popped' in r && r.popped !== -1 || !lit(r.x, r.y)) continue;
      // (where the robot is drawn, so the name stays on it)
      const at = this.glides.get(glideKey(r))?.f ?? r;
      const dx = at.x - x, dy = at.y - y;
      const across = dx * this.cos + dy * this.sin;
      const ahead = dx * this.sin - dy * this.cos;
      const top = HEAD_TOP + (r.bubbleTicks ? FLOAT : 0);
      const depth = ahead * ct - (top - z) * st;
      const px = x0 + across * this.lens * x0 / depth;
      const py = y0 - (ahead * st + (top - z) * ct) * this.lens * x0 / depth;
      const col = r.zombie ? '#b8f66b' : colorById(r.colorId).glow;
      if (depth > 0.04 && px > 0 && px < width && py > 0 && py < height && seesHead(w, x, y, z, r.x, r.y, top)) {
        const label = name(r.id);
        const half = Math.min(40, c.measureText(label).width / 2 + 5);
        const lx = Math.max(half + 2, Math.min(width - half - 2, px));
        let ly = py - 14;
        for (let i = 0; i < labels.length && labels.some(l => Math.abs(l.x - lx) < half + l.half && Math.abs(l.y - ly) < 18); i++) ly -= 18;
        if (ly < 11) ly = 11;
        labels.push({ x: lx, y: ly, half });
        plate(lx - half, ly - 9, half * 2, 17);
        text(label, lx, ly, col, half * 2 - 8);
      } else if (prefs.rivalArrows && !allies(r, p) && r.id !== p.id && Math.abs(across) + Math.abs(ahead) > 0.05) {
        const side = across >= 0 ? 1 : -1;
        let ax = side > 0 ? width - 13 : 13;
        let ay = y0 - Math.cos(Math.atan2(across, ahead)) * height * 0.26;
        const step = ay > y0 ? -18 : 18;
        for (let i = 0; i < arrows.length && arrows.some(a => Math.abs(a.y - ay) < 17 && Math.abs(a.x - ax) < 17); i++) {
          if (i % 4 === 3) { ax -= 18 * side; ay -= step * 3; }
          else ay += step;
        }
        arrows.push({ x: ax, y: ay });
        c.save(); c.translate(ax, ay); c.rotate(Math.atan2(across, ahead));
        c.beginPath(); c.moveTo(0,-9); c.lineTo(7,6); c.lineTo(0,3); c.lineTo(-7,6); c.closePath();
        c.strokeStyle = '#080e1d'; c.lineWidth = 3; c.stroke(); c.fillStyle = col; c.fill(); c.restore();
      }
    }
    // A scrolling compass tape. Crosshair at the centre of the lens.
    plate(x0 - 52, 7, 104, 23);
    c.save();
    c.beginPath(); c.rect(x0 - 50, 7, 100, 23); c.clip();
    for (let i = Math.floor(angle * 4) - 6; i <= angle * 4 + 6; i++) {
      const u = x0 + (i / 4 - angle) * 42;
      if (i % 4 === 0) text('NESW'[(i / 4) & 3], u, 19, Math.abs(u - x0) < 15 ? '#ffd483' : '#aebfd8');
      else { c.fillStyle = '#ffffff65'; c.fillRect(u, 17, 1, i % 2 ? 3 : 5); }
    }
    c.restore();
    c.fillStyle = '#ffd483'; c.fillRect(x0 - 2, 28, 4, 2);
    if (this.behind > 1) {
      // looking behind: say so, with no crosshair (a throw still goes the way ahead)
      plate(x0 - 38, 34, 76, 20);
      text('Rear view', x0, 45, '#ffd483');
    } else {
      c.strokeStyle = '#ffffffc0'; c.lineWidth = 1.4;
      c.beginPath();
      for (const s of [-1,1]) {
        c.moveTo(x0 + s * 3, y0); c.lineTo(x0 + s * 8, y0);
        c.moveTo(x0, y0 + s * 3); c.lineTo(x0, y0 + s * 8);
      }
      c.stroke();
    }
    // The small elbow shows the queued input, never the contents of a hidden lane.
    if (prefs.fpStyle === 'astra' && me.alive && this.steering.astra.pending) {
      c.save();
      c.translate(x0, y0 + 28);
      c.scale(this.steering.astra.pending, 1);
      c.lineCap = c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(-6, 6); c.lineTo(-6, 1); c.quadraticCurveTo(-6, -3, -2, -3);
      c.lineTo(7, -3); c.moveTo(3, -7); c.lineTo(7, -3); c.lineTo(3, 1);
      c.strokeStyle = '#091123ce'; c.lineWidth = 5; c.stroke();
      c.strokeStyle = '#ffda83'; c.lineWidth = 2.5; c.stroke();
      c.restore();
    }
    if (prefs.miniMap) {
      const scale = Math.max(3, Math.floor(Math.min(width * 0.22, height * 0.28) / w.w));
      const x1 = width - w.w * scale - 12;
      plate(x1 - 5, 7, w.w * scale + 10, w.h * scale + 10);
      c.save(); c.translate(x1, 12); c.scale(scale, scale);
      for (let i = 0; i < w.tiles.length; i++) {
        const cx = i % w.w, cy = Math.floor(i / w.w);
        if (!lit(cx, cy)) continue;
        c.fillStyle = ['#101525', '#758498', '#b87956', '#ff3945'][w.tiles[i]];
        c.fillRect(cx, cy, 0.93, 0.93);
      }
      for (const flames of [w.flames,w.fakeFlames]) for (const f of flames) {
        c.fillStyle = '#ff8b32'; c.fillRect(f.cx, f.cy, 1, 1);
      }
      for (const group of [w.bombs,w.fakeBombs]) for (const r of group) {
        c.fillStyle = '#fff'; c.fillRect(r.x + 0.2, r.y + 0.2, 0.6, 0.6);
      }
      for (const group of [w.players,w.decoys]) for (const r of group) {
        if (r === p || !r.alive || 'popped' in r && r.popped !== -1 || !lit(r.x, r.y)) continue;
        c.fillStyle = colorById(r.colorId).glow;
        c.beginPath(); c.arc(r.x + 0.5, r.y + 0.5, 0.56, 0, 2 * Math.PI); c.fill();
      }
      c.translate(this.eye.x + 0.5, this.eye.y + 0.5); c.rotate(this.angle);
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0,-1.05); c.lineTo(-0.76,0.84); c.lineTo(0,0.53); c.lineTo(0.76,0.84); c.fill();
      c.restore();
    }
    const bottom = height - 22;
    const kit: ItemKind[] = [];
    if (p.canGrab) kit.push('grab');
    if (p.canKick) kit.push('kick');
    if (p.speed) kit.push('speed');
    if (p.shieldTicks || p.graceTicks) kit.push('shield');
    if (p.curseTicks) kit.push('curse');
    if (p.laptop) kit.push('laptop');
    if (p.wires) kit.push('wire');
    if (p.clockTicks) kit.push('clock');
    if (p.scrambleTicks) kit.push('scramble');
    if (p.torchTicks) kit.push('torch');
    if (p.bubbleTicks) kit.push('bubble');
    const per = Math.max(1, Math.floor((width - 112) / 21));
    plate(7, bottom - 14, 82 + 21 * Math.min(per, kit.length), 28);
    icon('bomb', 12, bottom - 10);
    text(String(Math.max(0, (p.angel ? ANGEL_BOMBS : p.bombsMax) - p.activeBombs)), 39, bottom);
    icon('fire', 50, bottom - 10);
    text(String(p.angel ? ANGEL_FIRE : p.fire), 77, bottom);
    kit.forEach((kind, i) => icon(kind, 86 + i % per * 21, bottom - 10 - 22 * Math.floor(i / per)));
    const underfoot = (b: World['bombs'][number]) => b.state === 'ground' && b.cx === Math.round(p.x) && b.cy === Math.round(p.y);
    const own = p.carrying ? w.bombs.find(b => b.id === p.carrying) : w.bombs.find(underfoot) ?? w.fakeBombs.find(underfoot);
    const danger = w.falling.some(f => f.cx === Math.round(p.x) && f.cy === Math.round(p.y));
    const status = danger ? 'BLOCK ABOVE' : p !== me ? 'Watching ' + name(p.id) :
      p.bubbleTicks ? 'Bubble ' + Math.ceil(p.bubbleTicks / TICK_HZ) + 's' :
      p.angel ? 'Throw · ' + angelReach(w, angelAim(w, p).dir, p.angelHeld) :
      own ? (p.carrying ? 'B · Throw ' : 'Bomb ') + (own.fuse / TICK_HZ).toFixed(1) + 's' : '';
    if (status) {
      const span = Math.min(146, c.measureText(status).width + 17);
      plate(x0 - span / 2, bottom - 43, span, 23);
      text(status, x0, bottom - 31, danger || own ? '#ffb27b' : '#c1f8ff');
    }
    c.restore();
  }
}
