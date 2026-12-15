/**
 * The title screen's picture: drawn in code like everything else.
 *
 * Your robot, in the colour you have chosen, stands front and centre and waves now and then. Two rivals
 * stand a step behind it, and a bomb with a lit fuse sits at its feet. Behind them is a stretch of arena
 * (the game's own floor, solid blocks and bricks) that fades into the dark at the top and bottom, where the
 * name and the buttons go.
 *
 * The canvas covers the whole screen. The robots stand in `stage`: the part of the screen the page leaves
 * free between the name and the buttons (the element #titleStage in page.html). main.ts measures it and
 * hands it in.
 *
 * Reads nothing of the game and changes nothing: it is only a picture.
 */
import { type BotColor, colorById, drawRobot, drawBombArt, drawHard, drawSoft, forgetSprites, warmRobots } from './render';

type Ctx = CanvasRenderingContext2D;

/** A rectangle, in canvas pixels. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The rivals' colours, in order of preference: bright ones that stand out on the dark arena. */
const RIVALS = ['blue', 'pink', 'red', 'green', 'orange', 'purple', 'white', 'gold', 'black'];

/** How big a rival is next to your robot: they stand a step further back. */
const BACK = 0.72;
/** How far up the screen the rivals' feet are, in your robot's tiles: a step behind it. */
const BACK_RISE = 0.17;
/** How far either side of your robot the rivals stand, in your robot's tiles: partly behind it. */
const BACK_OUT = 0.64;
/** The arena behind them is drawn in tiles this share of your robot's tile. */
const FLOOR_TILE = 0.3;
/** The bomb, as a share of your robot's tile, and where its ball sits from your robot's feet. */
const BOMB_SIZE = 0.62;
const BOMB_AT: [number, number] = [-0.44, 0.13];
/** How much of the fuse is left: the spark burns there, flickering, but never reaches the cap. */
const FUSE_LEFT = 0.72;

/** The wave: every WAVE_EVERY seconds your robot raises the arm on the right of the picture and waves it. */
const WAVE_EVERY = 6.5;
const WAVE_FIRST = 1.6; // the first wave, this long after the title opens
const WAVE_UP = 0.28; // raising the arm
const WAVE_HOLD = 1.3; // waving it
const WAVE_DOWN = 0.3; // lowering it
const WAVE_RATE = 9; // how fast the hand goes to and fro, in radians a second

/** Your robot's two rivals: different from your colour and from each other. */
function rivalsOf(me: BotColor): [BotColor, BotColor] {
  const ids = RIVALS.filter((id) => id !== me.id);
  return [colorById(ids[0]), colorById(ids[1])];
}

/** How far the waving arm is raised, `t` seconds after the title opened: 0 hanging, 1 right up. */
function waveAt(t: number): number {
  if (t < WAVE_FIRST) return 0;
  const k = (t - WAVE_FIRST) % WAVE_EVERY;
  if (k < WAVE_UP) return k / WAVE_UP;
  if (k < WAVE_UP + WAVE_HOLD) return 0.82 + 0.18 * Math.cos((k - WAVE_UP) * WAVE_RATE);
  if (k < WAVE_UP + WAVE_HOLD + WAVE_DOWN) return 1 - (k - WAVE_UP - WAVE_HOLD) / WAVE_DOWN;
  return 0;
}

/** A number from 0 to 1 that is always the same for the same tile: which tiles of the backdrop have bricks. */
function hash(i: number, j: number): number {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Where everything goes for one size of screen and stage. */
interface Scene {
  /** your robot's feet, and the size of its tile */
  x: number;
  y: number;
  S: number;
  /** the rivals' tile size */
  t: number;
}

function sceneFor(stage: Box): Scene {
  // The group, in your robot's tiles from its feet: the rivals reach about 0.9 either side (BACK_OUT, plus
  // half a rival's width); the raised arm reaches about 1.3 up; the bomb's shadow about 0.3 down. It is as
  // big as the stage allows and sits in the middle of it.
  const S = Math.max(24, Math.min(stage.w / 1.95, stage.h / 1.65));
  const y = stage.y + stage.h / 2 + S * (1.3 - 0.3) / 2;
  return { x: stage.x + stage.w / 2, y, S, t: S * BACK };
}

/**
 * The arena behind the robots, with the dark coming in over it, drawn once for a size of screen and kept.
 * Tiles are counted from the rivals' feet: they stand on row 0, in columns -1 and 1.
 */
function drawBackdrop(g: Ctx, W: number, H: number, sc: Scene, me: BotColor, stage: Box, bare = false): void {
  const t = Math.max(8, Math.round(sc.S * FLOOR_TILE));
  const ox = sc.x - t / 2; // the left edge of column 0, under your robot
  const oy = sc.y - t * 0.96; // the top edge of row 0, which your robot's feet are on (near the bottom of the tile, as in play)
  // the robots stand in an open corridor across the arena, from over the raised arm to under the bomb
  const clearUp = Math.ceil((sc.S * 1.3) / t);
  g.fillStyle = '#05060b';
  g.fillRect(0, 0, W, H);
  const i0 = Math.floor(-ox / t) - 1;
  const i1 = Math.ceil((W - ox) / t);
  const j0 = Math.floor(-oy / t) - 1;
  const j1 = Math.ceil((H - oy) / t);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const px = Math.round(ox + i * t);
      const py = Math.round(oy + j * t);
      g.fillStyle = '#0e1220';
      g.fillRect(px, py, t, t);
      // the corridor the robots stand in stays clear, so they stand out against the floor
      if (bare || (j >= -clearUp && j <= 1)) continue;
      // solid blocks on every other row and column, as in the arena; bricks scattered between them
      if (i % 2 === 0 && j % 2 !== 0) drawHard(g, px, py, t, 'midnight');
      else if (hash(i, j) < 0.42) drawSoft(g, px, py, t, 'midnight');
    }
  }
  // the dark comes in: a veil over everything, deeper at the top (the name) and bottom (the buttons)
  g.fillStyle = 'rgba(5,6,11,0.3)';
  g.fillRect(0, 0, W, H);
  // (upright, the name is over the stage and the buttons under it; sideways they sit beside it, and the
  // stage reaches the top and bottom of the screen, so this fade is gentle there)
  const fade = g.createLinearGradient(0, 0, 0, H);
  const at = (y: number): number => Math.max(0, Math.min(1, y / H));
  const top = at(stage.y);
  const bottom = Math.max(top, at(stage.y + stage.h));
  fade.addColorStop(0, 'rgba(5,6,11,0.97)');
  fade.addColorStop(at(stage.y * 0.85), 'rgba(5,6,11,0.9)');
  fade.addColorStop(Math.max(top, at(stage.y + sc.S * 0.15)), 'rgba(5,6,11,0.35)');
  fade.addColorStop(Math.max(top, (top + bottom) / 2), 'rgba(5,6,11,0)');
  fade.addColorStop(bottom, 'rgba(5,6,11,0.5)');
  fade.addColorStop(Math.max(bottom, at(stage.y + stage.h + (H - stage.y - stage.h) * 0.25)), 'rgba(5,6,11,0.88)');
  fade.addColorStop(1, 'rgba(5,6,11,0.97)');
  g.fillStyle = fade;
  g.fillRect(0, 0, W, H);
  // darker at the sides, so the eye goes to the middle
  const side = g.createRadialGradient(sc.x, sc.y - sc.S * 0.6, sc.S * 0.6, sc.x, sc.y - sc.S * 0.6, Math.max(W, H) * 0.75);
  side.addColorStop(0, 'rgba(5,6,11,0)');
  side.addColorStop(1, 'rgba(5,6,11,0.6)');
  g.fillStyle = side;
  g.fillRect(0, 0, W, H);
  // a soft light in your colour behind your robot
  const glow = g.createRadialGradient(sc.x, sc.y - sc.S * 0.62, 0, sc.x, sc.y - sc.S * 0.62, sc.S * 1.15);
  glow.addColorStop(0, me.glow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = 0.2;
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  if (!bare) launchStage(g, sc, me);
}

/** Painted once with the arena. Rings and floor pick up the colours of the
 * actual robots. No animation work or extra compositor layer while the title is open. */
function launchStage(c: Ctx, sc: Scene, me: BotColor): void {
  const [left, right] = rivalsOf(me);
  const circle = Math.PI * 2;
  c.save();
  c.translate(sc.x, sc.y);
  c.scale(sc.S, sc.S);
  function glow(x: number, y: number, w: number, h: number, color: string, strength: number) {
    c.save();
    c.translate(x, y);
    c.scale(w, h);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, color + '00');
    c.globalAlpha = strength;
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }

  // Staggered pools of light, reflected in the dark floor below the robots.
  glow(0, -0.64, 2.08, 1.75, '#283c70', 0.8);
  glow(0, -0.59, 1.28, 1.06, '#040a22', 0.88);
  const stations: [number, number, number, string][] = [
    [-BACK_OUT, -BACK_RISE, 0.72, left.glow],
    [BACK_OUT, -BACK_RISE, 0.72, right.glow],
    [0, 0, 1, me.glow],
  ];
  for (const [x, y, h, col] of stations) glow(x, y - h * 0.58, h * 0.64, h * 0.85, col, 0.29);

  // A segmented dial behind the line-up. The middle stays open for the waving arm.
  c.save();
  c.translate(0, -0.5);
  for (const [radius, ink] of [
    [0.79, '#a9ceff41'],
    [0.88, '#95bffe26'],
    [1.06, '#a9cbff15'],
  ] as const) {
    c.beginPath();
    c.arc(0, 0, radius, Math.PI, 2 * Math.PI);
    c.strokeStyle = ink;
    c.lineWidth = 0.004;
    c.stroke();
  }
  for (let i = 0; i <= 72; i++) {
    c.save();
    c.rotate((i * Math.PI) / 72);
    c.fillStyle = i % 6 ? '#d4e8ff47' : '#ffdc9fb5';
    c.fillRect(-0.865, -0.003, i % 6 ? 0.018 : 0.046, 0.006);
    c.restore();
  }
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    c.beginPath();
    c.arc(0, 0, 0.795, -1.27, -0.92);
    c.strokeStyle = side < 0 ? left.glow : right.glow;
    c.lineWidth = 0.011;
    c.stroke();
    c.restore();
  }
  c.restore();
  for (let i = 0; i < 112; i++) {
    const x = hash(i, 94) * 2.55 - 1.275,
      y = -hash(i, 123) * 1.97;
    const w = 0.003 + hash(i, 44) ** 5 * 0.014,
      col = i % 4 ? '#d1e7ff' : '#ffce81';
    c.fillStyle = col + (i % 5 ? '79' : 'd6');
    c.beginPath();
    c.arc(x, y, w * 0.5, 0, circle);
    c.fill();
    if (w > 0.013) glow(x, y, w * 4, w * 4, col, 0.36);
  }

  const deck = c.createLinearGradient(0, -0.32, 0, 0.59);
  deck.addColorStop(0, '#0b132600');
  deck.addColorStop(0.22, '#111c33f2');
  deck.addColorStop(0.58, '#101d38');
  deck.addColorStop(1, '#06091500');
  c.fillStyle = deck;
  c.fillRect(-1.6, -0.32, 3.2, 0.91);
  c.lineWidth = 0.003;
  c.strokeStyle = '#a2c8ff26';
  c.beginPath();
  for (let i = -7; i <= 7; i++) {
    c.moveTo(i * 0.14, -0.21);
    c.lineTo(i * 0.47, 0.43);
  }
  for (const y of [-0.17, -0.07, 0.05, 0.23, 0.43]) {
    c.moveTo(-1.22, y);
    c.lineTo(1.22, y);
  }
  c.stroke();

  for (const [x, y, h, col] of stations) {
    glow(x, y, h * 0.77, h * 0.24, col, 0.34);
    c.save();
    c.translate(x, y);
    c.scale(h, h * 0.246);
    c.beginPath();
    c.ellipse(0, 0.061, 0.47, 0.47, 0, 0, circle);
    c.fillStyle = '#050918';
    c.fill();
    c.beginPath();
    c.arc(0, 0, 0.46, 0, circle);
    c.fillStyle = '#17233d';
    c.fill();
    c.strokeStyle = col + '9a';
    c.lineWidth = 0.009;
    c.stroke();
    c.beginPath();
    c.arc(0, 0, 0.396, 0, circle);
    c.strokeStyle = col;
    c.lineWidth = 0.021;
    c.stroke();
    c.beginPath();
    c.arc(0, 0, 0.331, 0, circle);
    c.strokeStyle = col + '65';
    c.lineWidth = 0.009;
    c.stroke();
    c.fillStyle = '#090f20';
    c.fill();
    c.restore();
    glow(x, y + h * 0.055, h * 0.41, h * 0.093, col, 0.43);
  }
  c.restore();
}

const backdrop = document.createElement('canvas');
let backdropKey = '';
/** The tile sizes the robots were last drawn at, so their pictures can be let go when the title closes. */
const usedPx = new Set<number>();

/**
 * Draw the title picture. `ctx` is the full-screen canvas, `stage` where the robots stand (both in canvas
 * pixels), `me` your colour, `t` seconds since the title opened.
 */
export function drawTitle(ctx: Ctx, stage: Box, me: BotColor, t: number, bare = false): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const sc = sceneFor(stage);
  const key = `${W}x${H}|${Math.round(stage.x)},${Math.round(stage.y)},${Math.round(stage.w)},${Math.round(stage.h)}|${me.id}|${bare}`;
  if (key !== backdropKey) {
    backdropKey = key;
    backdrop.width = W;
    backdrop.height = H;
    drawBackdrop(backdrop.getContext('2d')!, W, H, sc, me, stage, bare);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(backdrop, 0, 0);

  const [left, right] = rivalsOf(me);
  const backY = sc.y - sc.S * BACK_RISE;
  // the two rivals, a step behind
  drawRobot(ctx, sc.x - sc.S * BACK_OUT, backY, sc.t, left, 2, 0, false, { fine: false });
  drawRobot(ctx, sc.x + sc.S * BACK_OUT, backY, sc.t, right, 2, 0, false, { fine: false });
  // your robot, waving now and then. Its arm is drawn in whole steps of a quarter (the pictures made
  // ahead of time: see `wave` in robot.ts), which is plenty for a wave.
  const arm = Math.round(waveAt(t) * 4) / 4;
  drawRobot(ctx, sc.x, sc.y, sc.S, me, 2, 0, false, { arms: [0, arm], fine: false });
  // the bomb at its feet, lit
  const T = sc.S * BOMB_SIZE;
  drawBombArt(ctx, sc.x + sc.S * BOMB_AT[0], sc.y + sc.S * BOMB_AT[1] - T * 0.3, T, me.glow, FUSE_LEFT, Math.floor(t * 60));
  // the pictures of the wave, made a few at a time ahead of the first one
  warmRobots(ctx, sc.S, [{ c: me, kind: 'wave' }], 6);
  usedPx.add(Math.max(4, Math.round(sc.S)));
  usedPx.add(Math.max(4, Math.round(sc.t)));
}

/** The title has closed: let go of its large pictures and its backdrop. */
export function closeTitle(): void {
  for (const px of usedPx) forgetSprites(px);
  usedPx.clear();
  backdrop.width = 1;
  backdrop.height = 1;
  backdropKey = '';
}

/**
 * The game's icon (the owner's ask: a small version of the title screen, not just a letter): the title picture
 * in a square, the gold robot with its arm up in a wave, its two rivals and the lit bomb, on the arena fading
 * into the dark. Used for the browser tab, and, saved as pictures by tools/icons.py, for a phone's home screen.
 */
export function drawIcon(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  // the stage fills the square (a little room over the raised arm); the arm right up, mid-wave
  drawTitle(g, { x: 0, y: size * 0.04, w: size, h: size * 0.96 }, colorById('gold'), WAVE_FIRST + WAVE_UP + 0.001, true); // bare: no blocks or bricks behind (the owner's ask: a brick showed at the bottom)
  backdropKey = ''; // (the title screen draws its own again next time)
  return c;
}
