/** Shared by the floor, the first-person texture sheet and kit, the Key and the lobby. */
import type { ItemKind } from './sim';

type Ctx = CanvasRenderingContext2D;

export const ITEM_COLOR: Record<ItemKind, string> = {
  torch: '#fff1b8',
  bomb: '#5fd6ff',
  fire: '#ff8a3c',
  speed: '#6dff8a',
  kick: '#ffd84a',
  grab: '#d08cff',
  shield: '#f1f5ff',
  curse: '#ff4063',
  laptop: '#6f86ff',
  decoy: '#ff9ad5',
  wire: '#d6ad6e',
  bubble: '#6ff2d6',
  clock: '#c4f53a',
  scramble: '#f060ff',
};

/** Original paths on a 100-unit grid. Keep the silhouette readable before adding
 * recessed colour (cut) or small polished edges (shine). No browser work at import. */
interface Glyph {
  ink: string;
  cut?: string;
  shine?: string;
}
export const GLYPHS: Record<ItemKind, Glyph> = {
  torch: {
    ink: 'M19 68L43 44L42 36L51 27L73 49L64 58L56 57L32 81Q28 84 24 80L19 75Q15 72 19 68Z M57 28L64 16L69 20L61 32Z M65 35L78 22L83 27L69 39Z M73 42L84 35L87 41L77 46Z',
    cut: 'M44 56L49 51L53 55L47 61Q43 62 44 56Z M24 67L27 64L36 73L33 76Z',
    shine: 'M46 38L50 34L61 45L58 47Z M29 62L42 49L44 51L31 64Z',
  },
  bomb: {
    ink: 'M49 33L53 26L68 35L64 42A26 26 0 1 1 49 33Z M57 32Q64 14 76 29L72 33Q66 24 61 35Z M79 14L81 22L89 24L81 26L79 35L76 26L68 24L76 21Z',
    cut: 'M24 60Q43 72 65 60L63 67Q44 78 26 67Z',
    shine: 'M28 49Q33 38 44 39Q48 43 41 45Q36 46 33 51Q27 55 28 49Z M54 31L63 36L61 39L52 34Z',
  },
  fire: {
    ink: 'M24 53Q25 43 33 35Q32 46 39 46Q53 34 47 14Q64 22 65 43L72 35Q87 68 58 81C68 65 54 59 53 46C48 58 31 64 42 81Q21 76 24 53Z M52 58C47 66 42 70 46 77Q50 84 56 76Q59 70 52 58Z',
    shine: 'M54 26Q60 37 51 43Q54 37 54 26Z M30 52Q29 63 35 67Q34 56 30 52Z',
  },
  speed: {
    ink: 'M15 26H35L55 50L35 74H15L35 50Z M44 26H64L84 50L64 74H44L64 50Z',
    shine: 'M22 29H33L48 47H40Z M51 29H62L77 47H69Z',
  },
  kick: {
    ink: 'M19 21H51V30H19Z M21 34H50V44L61 51L74 53Q82 55 82 64V66H19L17 58L21 51Z M19 70H82V75L76 79H45L40 76H34V79H19Z',
    cut: 'M37 38H51V43H37Z M39 48L52 45L56 49L40 53Z M47 56L58 50L63 52L53 60Z',
    shine: 'M24 36H30L28 53H23Z M62 57Q75 56 76 61L65 60Z',
  },
  grab: {
    ink: 'M21 41V28Q21 20 31 22L33 42H36L34 22Q35 15 45 18L47 40H50L48 19Q55 14 60 21L61 41H64V25Q74 21 75 33V45Q86 41 83 52L67 69H35L22 55Z M33 73H68V82H33Z',
    cut: 'M43 52L64 45L73 46L65 54L49 58L47 64L41 62Z',
    shine: 'M25 44L31 44L34 53L40 62L35 61L27 53Z M40 76H52V79H40Z',
  },
  shield: {
    ink: 'M50 15L80 26V46Q80 70 50 85Q20 70 20 46V26Z',
    cut: 'M45 31H55V42H67V52H55V67H45V52H33V42H45Z',
    shine: 'M25 30L50 21L72 29L51 26L30 34V49Q30 60 39 69Q25 59 25 44Z',
  },
  curse: {
    ink: 'M21 44C21 9 79 9 79 44V52Q79 62 68 63L65 78H58V68H53V80H47V68H42V78H35L32 63Q21 62 21 52Z',
    cut: 'M30 40L46 46Q46 57 37 56Q27 54 30 40Z M70 40L54 46Q54 57 63 56Q73 54 70 40Z M50 53L55 62H45Z',
    shine: 'M29 36Q35 22 52 24Q36 29 35 36Z',
  },
  laptop: {
    ink: 'M18 27Q18 21 24 21H76Q82 21 82 27V64H18Z M17 67H83L88 74L86 79H14L12 74Z',
    cut: 'M25 29H75V57H25Z M40 69H60L62 73H38Z',
    shine: 'M32 74H18L21 70H35Z',
  },
  decoy: {
    ink: 'M16 42C16 18 47 9 61 32L53 32C42 21 23 29 23 42V51Q23 55 29 56V64Q16 62 16 53Z M33 57C33 27 82 27 82 57V65Q82 79 57 79Q33 79 33 65Z',
    cut: 'M39 55Q56 49 76 55L74 65Q56 73 41 65Z',
    shine: 'M42 48Q49 39 61 41Q50 43 48 48Z',
  },
  wire: {
    ink: 'M15 25H28V65H36V75H12V65H15Z M72 25H85V65H88V75H64V65H72Z M26 52H74V59H26Z M50 16L55 31L68 36L55 40L50 54L45 40L32 36L45 31Z',
    cut: 'M18 35H25V40H18Z M75 35H82V40H75Z',
    shine: 'M17 28H25V31H17Z M74 28H82V31H74Z M30 54H70V56H30Z',
  },
  bubble: {
    ink: 'M71 54A28 28 0 1 1 15 54A28 28 0 1 1 71 54Z M84 26A11 11 0 1 1 62 26A11 11 0 1 1 84 26Z M87 48A6 6 0 1 1 75 48A6 6 0 1 1 87 48Z',
    cut: 'M63 54A20 20 0 1 1 23 54A20 20 0 1 1 63 54Z M78 26A5 5 0 1 1 68 26A5 5 0 1 1 78 26Z',
    shine: 'M28 51Q29 40 43 39Q46 43 40 45Q35 46 33 53Q30 57 28 51Z M49 69Q56 65 59 58Q59 68 49 69Z',
  },
  clock: {
    ink: 'M24 29Q24 24 29 24H71Q76 24 76 29V71Q76 76 71 76H29Q24 76 24 71Z M32 24V15H39V24Z M46 24V15H54V24Z M61 24V15H68V24Z M32 76V85H39V76Z M46 76V85H54V76Z M61 76V85H68V76Z M15 32H24V39H15Z M15 46H24V54H15Z M15 61H24V68H15Z M76 32H85V39H76Z M76 46H85V54H76Z M76 61H85V68H76Z',
    cut: 'M52 30H61L54 45H66L41 71L46 54H34Z',
    shine: 'M28 29H42V32H32V48H28Z M68 61H72V71H60V68H68Z',
  },
  scramble: {
    ink: 'M15 25H29C46 25 56 63 66 63V52L87 69L66 85V74C44 74 38 36 27 36H15Z M16 63H27C32 63 34 58 38 54L45 63Q37 74 27 74H16Z M53 36Q60 25 66 25V14L87 30L66 47V36Q63 36 60 45Z',
    shine: 'M18 28Q37 23 42 42Q33 31 18 31Z M70 22L81 30L70 27Z M70 61L81 69L70 66Z',
  },
};

const DARK = '#0b1021';
const paths = new Map<string, Path2D>();
function path(d: string) {
  let p = paths.get(d);
  if (!p) {
    p = new Path2D(d);
    paths.set(d, p);
  }
  return p;
}
const plane = 'M32 39L36 39L41 42L48 39L42 32L47 31L56 37L65 34Q71 34 68 39L58 43L54 53L49 54L50 46L38 49Z';

function glyph(c: Ctx, kind: ItemKind, ink: string | CanvasGradient, cut: string, tile: boolean) {
  const g = GLYPHS[kind];
  c.fillStyle = ink;
  c.fill(path(g.ink));
  if (g.cut) {
    c.fillStyle = cut;
    c.fill(path(g.cut));
  }
  if (kind === 'laptop') {
    c.fillStyle = ink;
    c.fill(path(plane));
  }
  if (tile && g.shine) {
    c.fillStyle = kind === 'bubble' ? '#ffffffec' : '#dfedff72';
    c.fill(path(g.shine));
  }
}

/** Standalone status mark above a robot. The colour here is the foreground. */
export function drawItemIcon(c: Ctx, kind: ItemKind, x: number, y: number, r: number, color = ITEM_COLOR[kind]): void {
  c.save();
  c.translate(x, y);
  c.scale(r / 41, r / 41);
  c.translate(-50, -50);
  glyph(c, kind, color, DARK, false);
  c.restore();
}

/** A rounded enamel face, polished lip and dark relief. Cache the fine drawing
 * and two smaller copies so a row of pickups costs just one blit apiece. */
const tiles = new Map<ItemKind, HTMLCanvasElement[]>();
function tileImages(kind: ItemKind) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 192;
  const c = tile.getContext('2d')!,
    hue = ITEM_COLOR[kind];
  c.scale(1.92, 1.92);
  const face = (inset: number, end: number, fill: string | CanvasGradient) => {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(inset, inset, 100 - inset * 2, end - inset, 19 - inset);
    c.fill();
  };
  const grad = (from: string, mid: string, to: string) => {
    const g = c.createLinearGradient(35, 2, 65, 96);
    g.addColorStop(0, from);
    g.addColorStop(0.48, mid);
    g.addColorStop(1, to);
    return g;
  };
  face(0, 100, '#060d21');
  face(2, 98, hue);
  face(2, 98, grad('#ffffff99', '#0c153046', '#0a0f2678'));
  face(3, 93, hue);
  face(3, 93, grad('#ffffff90', '#ffffff14', '#120e391a'));
  c.lineWidth = 2.2;
  c.strokeStyle = grad('#ffffffef', '#ffffff4d', hue);
  c.stroke();
  c.save();
  c.clip();
  c.fillStyle = '#ffffff27';
  c.fill(path('M0 0H85L31 54H0Z M94 0H100V9L59 50H44Z'));
  c.restore();
  c.beginPath();
  c.roundRect(7, 7, 86, 82, 13);
  c.strokeStyle = '#14264e39';
  c.lineWidth = 1.2;
  c.stroke();
  c.translate(0, -1);
  c.fillStyle = '#ffffffac';
  c.fill(path(GLYPHS[kind].ink));
  c.translate(0, -2);
  glyph(c, kind, grad('#485671', '#151c32', '#060912'), hue, true);
  const out = [tile];
  for (const size of [96, 48]) {
    const small = document.createElement('canvas');
    small.width = small.height = size;
    small.getContext('2d')!.drawImage(out[out.length - 1], 0, 0, size, size);
    out.push(small);
  }
  tiles.set(kind, out);
  return out;
}

export function drawItemTile(c: Ctx, kind: ItemKind, x: number, y: number, size: number, pulse = 0): void {
  if (size <= 0) return;
  const pictures = tiles.get(kind) ?? tileImages(kind);
  c.drawImage(pictures[size <= 44 ? 2 : size <= 88 ? 1 : 0], x, y, size, size);
  if (pulse > 0) {
    c.fillStyle = 'rgba(255,255,255,' + pulse * 0.135 + ')';
    c.beginPath();
    c.roundRect(x + 0.03 * size, y + 0.03 * size, 0.94 * size, 0.9 * size, 0.16 * size);
    c.fill();
  }
}
