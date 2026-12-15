/** All measurements here are relative to the ball radius. This is drawing data only. */
import { CARRY_FUSE_TICKS, FUSE_TICKS, type Bomb } from './sim';
import { WICK } from './bombShape';

export const WICK_STEPS = WICK.length - 1;
export const STRAND_RADIUS = 0.058;
export const TWIST_RADIUS = 0.059;
export const WARNING_TICKS = 45;

export function fuseShare(b: Pick<Bomb, 'fuse' | 'lifted'>): number {
  return Math.max(0, Math.min(1, b.fuse / (b.lifted ? CARRY_FUSE_TICKS : FUSE_TICKS)));
}

/** The last fraction of a station matters when the camera is right beside the spark. */
export function wickEnd(share: number): { x: number; z: number; nx: number; nz: number } {
  const at = Math.max(0, Math.min(1, share)) * WICK_STEPS;
  const i = Math.min(WICK_STEPS - 1, Math.floor(at));
  const a = WICK[i],
    b = WICK[i + 1],
    t = at - i;
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, nx: a[2] + (b[2] - a[2]) * t, nz: a[3] + (b[3] - a[3]) * t };
}

/** Three cords intertwined around the same centre line in the WebGL mesh and the overhead sprite. */
export function strand(i: number, cord: number) {
  const [x, z, nx, nz] = WICK[i];
  const phase = 2 * Math.PI * (cord / 3 + (3.25 * i) / WICK_STEPS);
  const u = Math.cos(phase),
    v = Math.sin(phase);
  return { x: x + TWIST_RADIUS * u * nx, y: TWIST_RADIUS * v, z: z + TWIST_RADIUS * u * nz, u, v };
}
