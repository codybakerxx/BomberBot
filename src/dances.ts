/**
 * The victory dances: what a robot does when it wins a round. Each player picks one in the lobby (yours on
 * the Players page, under your robot; another player here with up and down on their controller; a CPU
 * player in its panel), and sees it played there before picking.
 *
 * A dance is worked out from the time alone (`danceFrame`): which way the robot faces, whether its legs
 * step, how high it is off the floor, how it leans, how far it has slid sideways, and how high each arm is.
 * Nothing here draws (render.ts and lobby.ts do) and nothing is random, so the same time always gives the
 * same picture.
 *
 * Arms can only be raised in the front view, and a robot's pictures are made once and kept, so the dances
 * stick to a few arm heights each: the first time a dance is played it is not slowed by making many new ones.
 */
import type { Face, Pose } from './robot';
import type { Dir } from './sim';

export type DanceId = 'party' | 'spin' | 'wave';

export interface Dance {
  id: DanceId;
  name: string;
  /** a few words on it, for the lobby */
  blurb: string;
}

/** In the order the lobby's arrows go through them. Party was the only dance before there was a choice. */
export const DANCES: Dance[] = [
  { id: 'party', name: 'Party', blurb: 'A jump, then a bounce side to side, pumping each arm' },
  { id: 'spin', name: 'Spin', blurb: 'Two spins in the air, then both arms up: ta-da' },
  { id: 'wave', name: 'Wave', blurb: 'Arms out, a ripple runs from one hand across the shoulders to the other, and back' },
];
export const DANCE_IDS: DanceId[] = DANCES.map((d) => d.id);

export function isDance(v: unknown): v is DanceId {
  return typeof v === 'string' && (DANCE_IDS as string[]).includes(v);
}
/**
 * A dance read back from where it was saved: the third dance was the Griddy until the owner had it turned
 * into the Wave, so a saved Griddy is the Wave now. Anything else unknown (the Percolator and Gangnam, which
 * were tried and taken out) is undefined.
 */
export function readDance(v: unknown): DanceId | undefined {
  if (v === 'griddy') return 'wave';
  return isDance(v) ? v : undefined;
}
export function danceOf(id: DanceId): Dance {
  return DANCES.find((d) => d.id === id) ?? DANCES[0];
}
/** The next dance that way (1 or -1), going round. */
export function stepDance(id: DanceId, d: number): DanceId {
  const i = DANCE_IDS.indexOf(id);
  return DANCE_IDS[(i + d + DANCE_IDS.length * 4) % DANCE_IDS.length];
}

/** One moment of a dance. */
export interface DanceFrame {
  /** 2 facing the viewer, 1 its back, 3 and 4 its sides (sim.ts's directions) */
  facing: Dir;
  /** stepping: true, with `walk` the step's phase in radians (as a walking robot's) */
  moving: boolean;
  walk: number;
  /** slid sideways from its tile, in tiles (right is +) */
  dx: number;
  /** off the floor, leaning, arms */
  pose: Pose;
}

const TAU = Math.PI * 2;
/** the same number of steps as a robot's walk pictures (robot.ts WALK_FRAMES), so each step is one picture */
const STEP_PICS = 8;

/** Dance `id`, `t` seconds after the round was decided. */
export function danceFrame(id: DanceId, t: number): DanceFrame {
  const f = id === 'spin' ? spin(t) : id === 'wave' ? wave(t) : party(t);
  f.pose.face = DANCE_FACE[id];
  return f;
}
/**
 * The face each dance is done with, its eyes glowing on the glass (robot.ts, `Face`; the owner's ask, December
 * 2026: faces for a robot that wins): Party happy, Spin starry-eyed, Wave with a wink.
 */
export const DANCE_FACE: Record<DanceId, Face> = { party: 'happy', spin: 'excited', wave: 'playful' };

/** Party: a jump with one arm in the air, then bouncing from side to side, one arm rising as the other falls. */
function party(t: number): DanceFrame {
  const JUMP = 0.7;
  const still = { facing: 2 as Dir, moving: false, walk: 0, dx: 0 };
  if (t < JUMP) return { ...still, pose: { jump: Math.sin((Math.PI * t) / JUMP) * 0.5, arms: [0, 1] } };
  const s = Math.sin((t - JUMP) * 7.5);
  return { ...still, pose: { jump: Math.abs(s) * 0.1, lean: s * 0.14, arms: [0.5 + 0.5 * s, 0.5 - 0.5 * s] } };
}

/**
 * Spin: a big jump turning round twice in the air (front, side, back, other side), a landing, then both
 * arms flung up with a little bounce, held, and again.
 */
function spin(t: number): DanceFrame {
  const AIR = 0.8;
  const LAND = 0.12;
  const CYCLE = 2.1;
  const u = t % CYCLE;
  const base = { moving: false, walk: 0, dx: 0 };
  if (u < AIR) {
    const turns: Dir[] = [2, 4, 1, 3];
    const q = Math.min(7, Math.floor((u / AIR) * 8)); // two turns, a quarter at a time
    return { ...base, facing: turns[q % 4], pose: { jump: Math.sin((Math.PI * u) / AIR) * 0.6 } };
  }
  if (u < AIR + LAND) return { ...base, facing: 2, pose: { arms: [0.5, 0.5], shrink: 0.94 } }; // knees bent on landing
  const v = u - AIR - LAND;
  const up = v < 0.95; // ta-da, then the arms come down ready for the next jump
  return { ...base, facing: 2, pose: { jump: up ? Math.abs(Math.sin(v * 8)) * 0.06 : 0, arms: up ? [1, 1] : [0.25, 0.25] } };
}

/**
 * Wave (the arm wave): arms held straight out to the sides, then a ripple runs along them, from the hand on
 * the left of the picture, through its shoulder (which lifts, tipping the body), across the chest (a little
 * pop up), through the other shoulder, out to the other hand; then back the other way. At the start the arms
 * come up from the sides to straight out. Arm heights stay on three steps (out, a little up, up), so it needs
 * only a few pictures.
 */
function wave(t: number): DanceFrame {
  const RISE = 0.35; // the arms coming up to straight out
  const ACROSS = 1.25; // the ripple going one way
  const still = { facing: 2 as Dir, moving: false, walk: 0, dx: 0 };
  if (t < RISE) {
    const up = (t / RISE) * 0.5;
    return { ...still, pose: { arms: [up, up] } };
  }
  const u = (t - RISE) % (ACROSS * 2);
  // where the ripple is: 0 the hand on the left of the picture, 1 the other hand; there and back
  const w = u < ACROSS ? u / ACROSS : 2 - u / ACROSS;
  const bump = (at: number, width = 0.22): number => Math.max(0, 1 - Math.abs(w - at) / width);
  return {
    ...still,
    pose: {
      arms: [0.5 + 0.25 * Math.max(bump(0.08), 0.6 * bump(0.3)), 0.5 + 0.25 * Math.max(bump(0.92), 0.6 * bump(0.7))],
      lean: 0.1 * bump(0.32) - 0.1 * bump(0.68), // the shoulder the ripple is in lifts, tipping the body
      jump: 0.04 * bump(0.5, 0.15), // the chest pops up as it crosses
    },
  };
}

/** Every moment worth having a picture of ahead of time, sampled across one go of the dance. */
export function danceSamples(id: DanceId): DanceFrame[] {
  const out: DanceFrame[] = [];
  for (let t = 0; t < 3; t += 1 / 40) out.push(danceFrame(id, t));
  return out;
}
