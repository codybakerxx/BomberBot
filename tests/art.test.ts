/** The two views must have the same timer, fuse shape and set of pickups. */
import assert from 'node:assert/strict';
import { CARRY_FUSE_TICKS, FUSE_TICKS } from '../src/sim';
import { fuseShare, strand, STRAND_RADIUS, TWIST_RADIUS, WARNING_TICKS, wickEnd, WICK_STEPS } from '../src/bomb';
import { ORB, SOCKET, SOCKET_TILT, WICK } from '../src/bombShape';
import { bombMesh } from '../src/bomb3d';
import { GLYPHS, ITEM_COLOR } from '../src/items';

const near = (a: number, b: number, eps = 0.00002) => assert.ok(Math.abs(a - b) < eps, `${a} differs from ${b}`);

for (const lifted of [false, true]) {
  const full = lifted ? CARRY_FUSE_TICKS : FUSE_TICKS;
  assert.equal(fuseShare({ lifted, fuse: full + 1 }), 1);
  assert.equal(fuseShare({ lifted, fuse: -1 }), 0);
  for (let fuse = full; fuse >= 0; fuse--) near(fuseShare({ lifted, fuse }), fuse / full);
}
assert.equal(WARNING_TICKS, 45);

// A full-length fuse shrinks at a steady rate all the way to the socket.
assert.deepEqual(wickEnd(-1), wickEnd(0));
assert.deepEqual(wickEnd(2), wickEnd(1));
near(wickEnd(0).x, 1.24 * Math.sin(SOCKET_TILT));
near(wickEnd(0).z, 1.24 * Math.cos(SOCKET_TILT));
const gap = Math.hypot(WICK[1][0] - WICK[0][0], WICK[1][1] - WICK[0][1]);
for (let i = 0; i <= WICK_STEPS; i++) {
  const [x, z, nx, nz] = WICK[i];
  const tip = wickEnd(i / WICK_STEPS);
  near(tip.x, x);
  near(tip.z, z);
  near(tip.nx, nx);
  near(tip.nz, nz);
  if (i) {
    const [a, b] = WICK[i - 1];
    near(Math.hypot(x - a, z - b), gap, gap * 0.01);
    const half = wickEnd((i - 0.5) / WICK_STEPS);
    near(half.x, (x + a) / 2);
    near(half.z, (z + b) / 2);
  }
  const cords = [0, 1, 2].map((k) => strand(i, k));
  for (let k = 0; k < cords.length; k++) {
    const p = cords[k],
      q = cords[(k + 1) % 3];
    near(Math.hypot(p.x - x, p.y, p.z - z), TWIST_RADIUS);
    const distance = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
    near(distance, Math.sqrt(3) * TWIST_RADIUS);
    assert.ok(distance < 2 * STRAND_RADIUS);
  }
}

// Indexed WebGL 1 geometry, with separate material regions and one strip per cord.
const { vertices, indices } = bombMesh();
const count = vertices.length / 9;
assert.equal(count, ORB.length * 33 + SOCKET.length * 25 + 3 * WICK.length * 8);
assert.ok(count < 2500 && vertices.every(Number.isFinite));
assert.ok(indices.length > 0 && indices.length % 3 === 0 && indices.length / 3 < 5000);
assert.ok(indices.every((i) => i < count));
const materials = new Set<number>();
for (let i = 0; i < vertices.length; i += 9) {
  const [, , , nx, ny, nz, material, progress] = vertices.subarray(i, i + 9);
  near(Math.hypot(nx, ny, nz), 1);
  materials.add(material);
  if (material === 2) assert.ok(progress >= 0 && progress <= 1);
}
assert.deepEqual([...materials], [0, 1, 2]);
assert.deepEqual(Object.keys(GLYPHS).sort(), Object.keys(ITEM_COLOR).sort());
assert.equal(new Set(Object.values(GLYPHS).map((g) => g.ink)).size, 14);
for (const hue of Object.values(ITEM_COLOR)) assert.match(hue, /^#[a-f\d]{6}$/i);
console.log('bomb model, fuse and power-up art passed');
