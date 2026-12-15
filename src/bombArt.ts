/** Small cached drawings for top down, the title and the lobby. Paint at a fixed
 * resolution so that a pulsing bomb never creates new pictures as its radius changes. */
import { SOCKET_TILT, WICK } from './bombShape';
import { strand, STRAND_RADIUS, wickEnd, WICK_STEPS } from './bomb';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const BOMB_R = 0.3;
const shells = new Map<string, HTMLCanvasElement>();
let twist: HTMLCanvasElement | undefined;
let spark: HTMLCanvasElement | undefined;

function canvas(w: number, h: number) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  return el.getContext('2d')!;
}
function stops(g: CanvasGradient, colors: string[]) {
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

function shell(band: string): HTMLCanvasElement {
  const old = shells.get(band);
  if (old) return old;
  const c = canvas(304, 352);
  c.translate(152, 204);
  c.scale(142, 142);
  const oval = (x: number, y: number, w: number, h: number, fill: string | CanvasGradient, a = 0) => {
    c.fillStyle = fill;
    c.beginPath();
    c.ellipse(x, y, w, h, a, 0, TAU);
    c.fill();
  };
  // Reflections of a cool ceiling, a darker horizon and a narrow edge light.
  oval(0, 0, 1.026, 1.026, '#030510');
  const body = c.createRadialGradient(-0.34, -0.55, 0.03, 0, 0, 1.05);
  for (const [d, color] of [
    [0, '#4a5a76'],
    [0.26, '#252d41'],
    [0.55, '#0d1020'],
    [0.8, '#070910'],
    [0.925, '#171c2a'],
    [1, '#414962'],
  ] as const)
    body.addColorStop(d, color);
  oval(0, 0, 1, 1, body);
  c.save();
  c.clip();
  const rim = c.createRadialGradient(0, 0, 0.74, 0, 0, 1);
  rim.addColorStop(0, '#9ecaff00');
  rim.addColorStop(0.85, '#a3c5ff26');
  rim.addColorStop(1, '#d6ebff9c');
  oval(0, 0, 1, 1, rim);
  oval(-0.42, -0.57, 0.31, 0.148, '#e1f2ff24', -0.672);
  oval(-0.43, -0.59, 0.252, 0.104, '#d9ecffce', -0.672);
  oval(-0.485, -0.597, 0.132, 0.046, '#ffffffd9', -0.69);
  oval(-0.724, -0.275, 0.045, 0.068, '#c8e7ffd4', 0.44);
  c.strokeStyle = '#accdff69';
  c.lineWidth = 0.07;
  c.lineCap = 'round';
  c.beginPath();
  c.arc(0, 0, 0.847, -0.75, -0.14);
  c.stroke();
  c.strokeStyle = '#f4fbffbd';
  c.lineWidth = 0.024;
  c.beginPath();
  c.arc(0, 0, 0.852, -0.695, -0.508);
  c.stroke();
  // Recessed band. The bright core remains thick enough to read at 15 pixels.
  const stripe = (width: number, ink: string, y: number) => {
    c.strokeStyle = ink;
    c.lineWidth = width;
    c.beginPath();
    c.ellipse(0, y, 0.955, 0.366, 0, 0, Math.PI);
    c.stroke();
  };
  stripe(0.34, band + '36', 0.164);
  stripe(0.24, '#03050a', 0.154);
  stripe(0.016, '#acbbd1a0', 0.035);
  stripe(0.02, '#aec0d7ac', 0.283);
  stripe(0.16, band, 0.157);
  stripe(0.046, '#fffeffaf', 0.135);
  for (const side of [-1, 1]) {
    oval(0.779 * side, 0.174, 0.051, 0.054, '#050811');
    oval(0.779 * side, 0.174, 0.029, 0.033, '#78839a');
    oval(0.779 * side, 0.16, 0.022, 0.013, '#cad6e2');
  }
  c.restore();
  c.save();
  c.rotate(SOCKET_TILT);
  const steel = stops(c.createLinearGradient(-0.34, 0, 0.34, 0), [
    '#394254',
    '#a5b1c5',
    '#fafcff',
    '#8c9aae',
    '#444e63',
    '#202634',
    '#7b849b',
    '#d7e4f9',
  ]);
  const lip = (y: number, w: number, h: number, col: string | CanvasGradient) => {
    c.beginPath();
    c.roundRect(-w / 2, y, w, h, 0.035);
    c.fillStyle = col;
    c.strokeStyle = '#090e18';
    c.lineWidth = 0.034;
    c.stroke();
    c.fill();
    c.fillStyle = '#ffffffa0';
    c.fillRect(-w / 2 + 0.036, y + 0.006, w - 0.072, 0.014);
  };
  oval(0, -0.897, 0.38, 0.145, '#050912b9');
  lip(-1.29, 0.436, 0.138, steel);
  lip(-1.189, 0.514, 0.22, '#191f2c');
  lip(-1.169, 0.576, 0.119, steel);
  for (let i = -5; i <= 5; i++) {
    const x = 0.263 * Math.sin(i * 0.26);
    c.fillStyle = '#15182699';
    c.fillRect(x, -1.151, 0.025, 0.091);
  }
  lip(-1.013, 0.667, 0.1, steel);
  c.restore();
  shells.set(band, c.canvas);
  return c.canvas;
}

// Shade the swept cords once, retaining the strand nearest the viewer at each pixel.
// This avoids drawing dozens of individual curves for every bomb every frame.
const SCALE = 192,
  LEFT = 0.3,
  TOP = 1.72,
  W = 256,
  H = 164;
function braid() {
  const c = canvas(W, H),
    image = c.createImageData(W, H),
    depth = new Float32Array(W * H).fill(-1);
  const radius = STRAND_RADIUS * SCALE;
  for (let k = 0; k < 3; k++) {
    let a = strand(0, k);
    for (let i = 1; i <= WICK_STEPS; i++) {
      const b = strand(i, k);
      const x = (a.x - LEFT) * SCALE,
        y = (TOP - a.z) * SCALE;
      const dx = (b.x - a.x) * SCALE,
        dy = (a.z - b.z) * SCALE;
      const length2 = dx * dx + dy * dy;
      for (let py = Math.floor(y + Math.min(0, dy) - radius); py <= y + Math.max(0, dy) + radius; py++) {
        for (let px = Math.floor(x + Math.min(0, dx) - radius); px <= x + Math.max(0, dx) + radius; px++) {
          const t = Math.min(1, Math.max(0, ((px - x) * dx + (py - y) * dy) / length2));
          const u = (px - x - t * dx) / radius,
            v = (py - y - t * dy) / radius,
            r = 1 - u * u - v * v;
          if (r <= 0) continue;
          const h = Math.sqrt(r),
            z = a.y + t * (b.y - a.y) + STRAND_RADIUS * h;
          const pos = py * W + px;
          if (z <= depth[pos]) continue;
          depth[pos] = z;
          const fibres = 0.96 + 0.055 * Math.sin((u * dy - v * dx) * 3.8 + i * 0.18);
          const lit =
            Math.min(1, Math.max(0, 0.45 + 0.51 * h - 0.29 * u - 0.39 * v)) * fibres * (0.63 + 0.37 * Math.min(1, z * 11));
          const j = 4 * pos;
          image.data[j] = 63 + 198 * lit;
          image.data[j + 1] = 26 + 194 * lit;
          image.data[j + 2] = 10 + 132 * lit;
          image.data[j + 3] = 255;
        }
      }
      a = b;
    }
  }
  c.putImageData(image, 0, 0);
  return c.canvas;
}

function glow() {
  const c = canvas(160, 160);
  const g = c.createRadialGradient(80, 80, 0, 80, 80, 80);
  g.addColorStop(0, '#ffffdf');
  g.addColorStop(0.125, '#fff093');
  g.addColorStop(0.28, '#ff890edc');
  g.addColorStop(0.55, '#ff470255');
  g.addColorStop(1, '#ff240000');
  c.fillStyle = g;
  c.fillRect(0, 0, 160, 160);
  return c.canvas;
}

// Only the two fixed fuse clocks and the constant title and wind-up poses supply
// these fractions. Reuse the outline for each tick across bombs and rounds.
const outlines = new Map<number, Path2D>();
function remainingWick(share: number, tip: ReturnType<typeof wickEnd>): Path2D {
  const old = outlines.get(share);
  if (old) return old;
  // Follow both edges of the arch. A straight cut would remove the other side too.
  const path = new Path2D();
  const end = Math.ceil(share * WICK_STEPS);
  for (let j = 0; j < end; j++) {
    const [x, z, nx, nz] = WICK[j];
    path.lineTo(x + 0.15 * nx, -z - 0.15 * nz);
  }
  path.lineTo(tip.x + 0.15 * tip.nx, -tip.z - 0.15 * tip.nz);
  path.lineTo(tip.x - 0.15 * tip.nx, -tip.z + 0.15 * tip.nz);
  for (let j = end - 1; j >= 0; j--) {
    const [x, z, nx, nz] = WICK[j];
    path.lineTo(x - 0.15 * nx, -z + 0.15 * nz);
  }
  outlines.set(share, path);
  return path;
}

export function paintBomb(
  c: Ctx,
  cx: number,
  cy: number,
  T: number,
  band: string,
  share: number,
  urgent: boolean,
  age: number,
  id: number,
  shadow: boolean,
): void {
  const r = T * BOMB_R * (1 + 0.07 * Math.sin(age * (urgent ? 0.6 : 0.22)));
  if (shadow) {
    c.fillStyle = '#00000066';
    c.beginPath();
    c.ellipse(cx, cy + T * BOMB_R, r * 0.95, r * 0.3, 0, 0, TAU);
    c.fill();
  }
  const tip = wickEnd(share);
  c.save();
  c.translate(cx, cy);
  c.scale(r, r);
  if (share > 0) {
    c.save();
    c.clip(remainingWick(share, tip));
    c.drawImage((twist ??= braid()), LEFT, -TOP, W / SCALE, H / SCALE);
    c.restore();
  }
  c.drawImage(shell(band), -152 / 142, -204 / 142, 304 / 142, 352 / 142);
  if (urgent) {
    c.fillStyle = age % 8 < 4 ? '#ff4222a5' : '#ff34163b';
    c.beginPath();
    c.arc(0, 0, 1, 0, TAU);
    c.fill();
  }
  c.translate(tip.x, -tip.z);
  const tick = age + Math.abs(id) * 11;
  const f = (1 + 0.12 * Math.sin(tick * 1.36) + 0.08 * Math.cos(tick * 2.22)) * (urgent ? 1.25 : 1);
  c.drawImage((spark ??= glow()), -0.83 * f, -0.83 * f, 1.66 * f, 1.66 * f);
  for (let i = 0; i < 10; i++) {
    const t = ((tick + i * 7) % 17) / 17;
    const a = i * 2.4 + Math.sin(Math.floor((tick + i * 7) / 17) * 7 + i) * 0.64;
    const u = Math.cos(a),
      v = Math.sin(a),
      d = (0.11 + t * 0.61) * f;
    const x = u * d,
      y = v * d + (t * t - t) * 0.27,
      w = 0.047 * (1 - t) + 0.012;
    c.globalAlpha = 1 - t * t;
    c.fillStyle = t < 0.5 ? '#fff7bd' : '#ffb134';
    c.beginPath();
    c.moveTo(x - w * v, y + w * u);
    c.lineTo(x + w * v, y - w * u);
    c.lineTo(x + u * w * 5, y + v * w * 5);
    c.fill();
  }
  c.globalAlpha = 1;
  c.fillStyle = '#fffde1';
  c.beginPath();
  c.arc(0, 0, 0.147 * f, 0, TAU);
  c.fill();
  c.restore();
}
