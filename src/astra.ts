/** Astra move 1. A direction is a request to run, never a request to spin.
 * Only local input lives here. The simulation still does all alignment, walking, kicks and collisions. */
import { BACK, DX, DY, FLOOR, tileAt, type Dir, type Player, type World } from './sim';

const RIGHT: Dir[] = [0, 4, 3, 1, 2];
const REACH = 34; // CSS pixels, shorter than the game's normal stick for a quick pull back
const PUSH = 0.4;
const REST = 0.24;
// A lean counts well before horizontal. Use a narrower cone to re-arm a second turn.
const LEAN = 0.72;
const STRAIGHT = 0.46;
const REMEMBER = 2; // tiles. A brief lean can select the next crossing between pillars.
const CENTRED = 1e-6;

type Side = -1 | 0 | 1;
type Move = { dir: Dir; turn: Side | 2 };
const STOP: Move = { dir: 0, turn: 0 };

type Axes = [number, number];

function command(stick: Axes | null, held: Dir): Dir {
  if (!stick) return 0;
  const [x, y] = stick;
  const ax = Math.abs(x), ay = Math.abs(y);
  if (Math.hypot(x, y) < (held ? REST : PUSH)) return 0;
  const side = x < 0 ? 3 : 4;
  // Coming back from a full forward push can leave a diagonal. Only a clear pull reverses.
  if (y > 0) return y >= ax * (held === 2 ? STRAIGHT : 1.55) ? 2 : side;
  if (ax >= ay * (held === side ? STRAIGHT : LEAN)) return side;
  return 1;
}

/** Use the actual contact positions, including turns shorter than a game tick. */
export class AstraThumb {
  private x = 0;
  private y = 0;
  private held: Dir = 0;
  private nudge: Dir = 0;

  press(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.held = this.nudge = 0;
  }

  move(x: number, y: number, tilt: number): void {
    // Trail a long vertical stroke, but always measure left and right from the original
    // contact. Returning from a wide lean must never look like the opposite turn.
    this.y = Math.max(y - REACH, Math.min(y + REACH, this.y));
    const dx = (x - this.x) / REACH, dy = (y - this.y) / REACH;
    const angle = tilt * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    const next = command([dx * c + dy * s, dy * c - dx * s], this.held);
    if (!next || next === 2) this.nudge = 0;
    else if (next !== 1 && next !== this.held) this.nudge = next;
    this.held = next;
  }

  take(): Axes {
    const d = this.held === 1 && this.nudge ? this.nudge : this.held;
    this.nudge = 0;
    return [DX[d], DY[d]];
  }
}

export class AstraMove {
  private held: Dir = 0;
  private requested: Side = 0;
  private requestedAt = 0;
  private reversed = false;

  /** A gold elbow below the crosshair confirms the player's choice while approaching a turn. */
  get pending(): Side { return this.requested; }

  reset(): void {
    this.held = this.requested = 0;
    this.reversed = false;
  }

  /** A manual change of view cancels the previous lane choice without re-triggering a held lean. */
  cancel(): void {
    this.requested = 0;
  }

  get pressed(): Dir { return this.held; }

  read(stick: Axes | null, p: Player, ahead: Dir, w?: World): Move {
    const key = command(stick, this.held);
    if (!key) { this.reset(); return STOP; }
    const flipped = p.scrambleTicks > 1;
    const fresh = key !== this.held || flipped !== this.reversed;
    if (flipped !== this.reversed) this.cancel();
    this.reversed = flipped;
    this.held = key;

    // The rules invert walk directions. Pick the actual exit first, then encode it for those rules.
    const run = (dir: Dir, turn: Move['turn'] = 0): Move => ({ dir: flipped ? BACK[dir] : dir, turn });
    if (flipped && key === 1) return run(BACK[ahead]);
    if (key === 2 && fresh) {
      this.cancel();
      if (!flipped) return run(BACK[ahead], 2);
    }
    const x = Math.round(p.x), y = Math.round(p.y);
    const cell = x * DX[ahead] + y * DY[ahead];
    const sideHeld = key === 3 || key === 4;
    if (fresh && sideHeld) {
      this.requested = (key === 4) !== flipped ? 1 : -1;
    }
    // Count whole crossings from the last lean. A fractional step while lining
    // up with the chosen lane must never expire a request halfway into a turn.
    if (this.requested && sideHeld) this.requestedAt = cell;
    if (this.requested && cell - this.requestedAt > REMEMBER) this.cancel();

    const floor = (d: Dir, n = 0) => !w || tileAt(w,
      x + n * DX[ahead] + DX[d], y + n * DY[ahead] + DY[d]) === FLOOR;
    const occupied = (d: Dir) => w?.bombs.some(b =>
      b.state === 'ground' && b.cx === x + DX[d] && b.cy === y + DY[d]);
    const right = RIGHT[ahead], left = BACK[right];
    const exit = (side: Side) => side > 0 ? right : left;
    const off = (p.x - x) * DX[ahead] + (p.y - y) * DY[ahead];

    // At a bend the rules can still be lining us up, including the small step back
    // for a late turn. Keep looking down the original lane until we reach its centre.
    const enter = (side: Side): Move => {
      const d = exit(side);
      if (Math.abs(off) > CENTRED) return run(d);
      this.cancel();
      return run(d, side);
    };

    if (this.requested) {
      const d = exit(this.requested);
      if (floor(d) && (!occupied(d) || p.canKick)) return enter(this.requested);
      // A sideways push from rest should not launch us down a long, unrelated corridor.
      if (!p.moving && sideHeld && !((floor(ahead) && floor(d, 1)) ||
        (floor(ahead) && floor(ahead, 1) && floor(d, 2)))) return STOP;
    }

    // Only follow an unambiguous bend in the blocks. A bomb in front is still
    // a bomb to approach or kick, never an instruction to dodge or pick a fork.
    if (!floor(ahead) && floor(left) !== floor(right) && (off < -CENTRED || (p.moving && p.heading === ahead))) {
      const bend = floor(right) ? 1 : -1;
      if ((!this.requested || !sideHeld) && !occupied(exit(bend))) return enter(bend);
    }
    return run(ahead);
  }
}
