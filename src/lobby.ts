/**
 * The lobby: where a match is set up before it starts. Two pages, with Start always in the middle of the
 * bottom bar and the other page's name beside it:
 *
 * - Players: your robot (‹ › arrows, a dot for each colour, or a swipe across it) and Ready, then a card
 *   for each player with a check mark once that player is ready (CPU players always are). Browsing shows a
 *   colour on your robot; Ready makes it yours and pops up a P1 tag under its dot (P2 to P9 sit under the
 *   CPU players' colours). Picking another colour takes Ready away until it is pressed again. If a CPU
 *   player wears the colour you take, it takes the one you had. This page has no Start: its main button
 *   goes on to the Match page. Online, every player will pick and press Ready the same way. Tap a CPU player's card for its panel: its colour, its level, and Remove. An empty card adds a
 *   CPU player. "All CPUs" sets every CPU player's level at once.
 * - Match: the arena (‹ ›, dots or a swipe; the picture is the real arena, drawn with the bricks the rules
 *   ask for), then the rules, which the host sets: the round timer and how fast the blocks close in, rounds
 *   to win, bricks, a custom start, and a custom power-up mix.
 *
 * Couch play: another controller joins by pressing A in the lobby, and gets a card of its own (P2, P3...,
 * before the CPU players). On it, left and right pick a robot, A or Y is Ready, and B takes Ready away or,
 * when not ready, leaves. Those players are not saved; they join again next time.
 *
 * Everything else is saved on this device as it changes (setup.ts), so the lobby opens the way it was left.
 * main.ts owns the match itself; it hands this file a `LobbyHost` to read and change what it needs.
 */
import { BOT_LEVELS, LEVELS } from './bot';
import { COLORS, botName, colorById, drawItemTile, drawRobot, drawStatic, drawDynamic, setMap, ROBOT } from './render';
import { type World, createWorld, keptSize, MAX_BOMBS, MAX_FIRE, MAX_LIVES, MAX_SPEED_ITEMS, START_FIRE } from './sim';
import {
  CpuSlot,
  Guest,
  AFTERLIVES,
  type Afterlife,
  ARENAS,
  MAPS,
  mapOf,
  type ArenaId,
  BRICK_SHARE_MAX,
  BRICK_SHARE_STEP,
  ALWAYS_ON,
  CLOSE_IN,
  ITEM_AMOUNTS,
  ITEM_SHARE_STEP,
  ITEM_NAMES,
  TORCH_NAME,
  MatchSetup,
  MAX_CPUS,
  MAX_FIRST_TO,
  ROUND_MAX,
  ROUND_MIN,
  ROUND_STEP,
  arenaOf,
  pickArena,
  arenaSize,
  GROW_AFTER,
  clockText,
  defaultRules,
  problem,
  fixedSize,
  lineUp,
  dropOnto,
  pickTeam,
  recolour,
  rowTeams,
  settleTeams,
  setTeamSize,
  startTeams,
  teamChoices,
  seatLast,
  seating,
  teamSizes,
  evenTeams,
  canEven,
  swapTeams,
  TEAMS,
  teamsFor,
  worldConfig,
  type MapId,
  type RuleGroup,
  groupIsDefault,
  resetGroup,
  MODES,
  modeRules,
  modeOf,
  settleMode,
  type ModeId,
} from './setup';
import { DANCES, danceFrame, danceOf, stepDance, type DanceId } from './dances';
import { BOMB_ICON, type GroupReset, Opt, choice, confirmFirst, group, heading, infoNames, mount, note, slider, swipeable, toggle } from './ui';

/** What the lobby needs to know in an online room (main.ts keeps the connection, online.ts). */
export interface OnlineView {
  code: string;
  /** you host the room: you set the match and start it */
  host: boolean;
  /** the host's name, as shown */
  hostName: string;
  /** your P-number in the room (people in the order they joined, then the CPU players) */
  myP: number;
  /** a match is on that you are not in (you joined during it): you play in the next one */
  waiting: boolean;
}

export interface LobbyHost {
  setup: MatchSetup;
  /** in an online room, what the lobby needs to know about it; null when playing on this screen */
  online(): OnlineView | null;
  /** the other players on this screen, each with a controller (couch play); kept by main.ts, not saved */
  guests: Guest[];
  /** how many controllers are connected (the "join" card shows only when there is one) */
  controllers(): number;
  myColor: string;
  /** your victory dance (dances.ts); saved by save() */
  myDance: DanceId;
  /** the name you typed, or '' (shown on your card in place of "You"); saved when set */
  myName: string;
  /** save the setup and your colour */
  save(): void;
  /** the screen's pixel density, as every canvas is drawn at */
  density(): number;
  start(): void;
  back(): void;
  /** open Settings, on one of its pages, or on the one last seen */
  settings(tab?: 'sound' | 'controls' | 'gamepad' | 'graphics'): void;
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

/** The order a new CPU player's colour is picked in: bright colours first, black and white last. */
const CPU_COLOURS = ['pink', 'blue', 'red', 'green', 'orange', 'purple', 'gold', 'white', 'black'];
/** The bin on a card. */
const BIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/></svg>';
/** The arena picture is always drawn from the same arena, so it changes only when a setting does. */
const PREVIEW_SEED = 20261114;

export type LobbyPage = 'players' | 'match';

export function createLobby(host: LobbyHost): {
  /** `fresh`: arriving from the title or from a match, when everyone is not ready yet; not when coming back from Settings */
  show(page?: LobbyPage, fresh?: boolean): void;
  hide(): void;
  page(): LobbyPage;
  turn(d: number): void;
  redraw(): void;
  /** have you pressed Ready (on the robot you are showing)? */
  isReady(): boolean;
  /** online: the server says whether you are ready, and `moved` if it changed your robot */
  setReady(ready: boolean, moved: boolean): void;
  /** A controller nobody has yet pressed A: a new player joins. False if there is no room. */
  join(pad: number): boolean;
  /** That player's left or right: the next robot. */
  guestStep(pad: number, d: number): void;
  /** That player's up or down: the next victory dance. */
  guestDance(pad: number, d: number): void;
  /** That player's A or Y: Ready. */
  guestReady(pad: number): void;
  /** That player's B: not ready any more or, if not ready, leave. */
  guestBack(pad: number): void;
  /** That player's controller has gone: they leave. */
  dropGuest(pad: number): void;
} {
  let page: LobbyPage = 'players';
  /**
   * The colour shown on your robot while browsing. It is only yours (`host.myColor`) once OK is pressed.
   * Online, every player will pick and OK their own the same way, and can pick and OK again until the start.
   */
  let pick = host.myColor;
  /** set by Ready, so the next redraw makes the P1 tag pop up */
  let popMine = false;
  /** whether you have pressed Ready (with the colour you are showing). Lost when another colour is picked. */
  let ready = false;
  const wideScreen = window.matchMedia('(min-width: 820px) and (min-height: 480px)');
  const wide = (): boolean => wideScreen.matches;
  const s = (): MatchSetup => host.setup;
  const guests = (): Guest[] => host.guests;
  /** everyone in the match: you, the other players here, the CPU players */
  const total = (): number => 1 + guests().length + s().cpus.length;
  /** P-number of a CPU player (its place in s().cpus) */
  const cpuP = (i: number): number => i + 2 + guests().length;
  /** the colours other people on this screen wear (not `pad`'s own), which nobody else can take */
  const humanColours = (pad = -2): Set<string> =>
    new Set([...(pad === -1 ? [] : [host.myColor]), ...guests().filter((g) => g.pad !== pad).map((g) => g.colorId)]);
  /** online, the room as main.ts sees it; null on this screen */
  const net = (): OnlineView | null => host.online();
  /** can you change the CPU players and the rules? Yes on this screen; online, only the host */
  const canEdit = (): boolean => !net() || net()!.host;
  /** another player's P-number: P2, P3... here; online, their place in the room */
  const guestP = (g: Guest): number => g.remote?.p ?? guests().indexOf(g) + 2;
  /** your own P-number */
  const myP = (): number => net()?.myP ?? 1;
  /** Most CPU players there is room for: eight players in all. */
  const maxCpus = (): number => Math.min(MAX_CPUS, MAX_CPUS - guests().length);

  // ------------------------------------------------------------ changes
  /** After any change: save, and redraw everything that shows it. */
  function changed(): void {
    // in a teams match, everyone's seat and team written down as they are, so they stay put as players come
    // and go, and the server (online) works them out the same
    if (s().teamsOn && canEdit()) settleTeams(s(), inOrder());
    if (canEdit()) settleMode(s()); // (a rule changed by hand: no longer Random)
    host.save();
    refresh();
  }
  /** Colours nobody else in the match wears (you, and the CPU players except `except`). */
  function freeFor(except: number): string[] {
    const used = new Set([...humanColours(), ...s().cpus.filter((_, i) => i !== except).map((c) => c.colorId)]);
    return COLORS.map((c) => c.id).filter((id) => !used.has(id));
  }
  /** Show a colour on your robot (not yours until Ready). Any colour, a CPU player's included. */
  function setPick(id: string): void {
    const was = ready;
    pick = id;
    if (id !== host.myColor) ready = false;
    // online, the room is told you are not ready any more: otherwise it still had you as ready in your old robot,
    // and put it back on your screen each time anyone in the room changed anything
    if (was && !ready && net()) host.save();
    refresh();
  }
  /** The next colour that way, past `skip` (other players' own). */
  function nextColour(from: string, d: number, skip: Set<string>): string {
    const ids = COLORS.map((c) => c.id);
    let i = ids.indexOf(from);
    for (let n = 0; n < ids.length; n++) {
      i = (i + d + ids.length) % ids.length;
      if (!skip.has(ids[i])) return ids[i];
    }
    return from;
  }
  function stepMine(d: number): void {
    setPick(nextColour(pick, d, humanColours(-1)));
  }
  /** Ready: the colour on your robot becomes yours, and you are ready. A CPU player wearing it takes the colour you had. */
  function readyUp(): void {
    if (ready && pick === host.myColor) return;
    // another player here took that robot meanwhile: the next one free instead
    if (humanColours(-1).has(pick)) pick = nextColour(pick, 1, humanColours(-1));
    const old = host.myColor;
    if (pick !== old) {
      for (const c of s().cpus) if (c.colorId === pick) c.colorId = old;
      swapTeams(s(), pick, old); // (you keep your side, and so does the CPU player that had this robot)
    }
    host.myColor = pick;
    ready = true;
    popMine = true;
    changed();
  }
  function addCpu(): void {
    if (s().cpus.length >= maxCpus() || !canEdit()) return;
    const free = freeFor(-1);
    const colorId = CPU_COLOURS.find((c) => free.includes(c)) ?? free[0];
    const level = s().cpus[s().cpus.length - 1]?.level ?? 'normal';
    s().cpus.push({ colorId, level });
    changed();
  }
  /** The next or last map (the arrows and a swipe on the arena panel go through the maps: the owner's ask). */
  function stepArena(d: number): void {
    if (!canEdit()) return;
    const i = MAPS.findIndex((m) => m.id === s().map);
    const old = mapCard();
    s().map = MAPS[(i + d + MAPS.length) % MAPS.length].id;
    changed();
    mapFlip(old, d);
  }

  /**
   * Going through the maps (the owner's ask, 18 November 2026: up and to the side, a bit like a carousel,
   * pleasing and fun). The map on show is copied into a card of its own, which lifts, tips and flies off the
   * way the swipe went, up in an arc, shrinking and fading; the new map swoops in from the other side,
   * from a little above, overshoots a touch (a little high, a little big, tipped the other way) and settles
   * with a small bounce. Its name slides in after it. Both animations leave no transform behind, so the
   * picture ends exactly on its pixels (a transformed canvas is soft). With Less movement on, a short fade.
   */
  let flipCard: HTMLCanvasElement | null = null;
  function mapCard(): HTMLCanvasElement | null {
    const cv = $<HTMLCanvasElement>('arenaPic');
    const row = cv.parentElement!;
    if (cv.width < 2 || !row.offsetParent) return null; // (not on screen: nothing to animate)
    flipCard?.remove();
    const card = overlay('map-card');
    card.getContext('2d')!.drawImage(cv, 0, 0);
    return card;
  }
  /** A canvas the size of the arena picture, placed exactly over it (the picture must not be transformed). */
  function overlay(cls: string): HTMLCanvasElement {
    const cv = $<HTMLCanvasElement>('arenaPic');
    const card = document.createElement('canvas');
    card.width = cv.width;
    card.height = cv.height;
    const box = cv.getBoundingClientRect();
    const at = cv.parentElement!.getBoundingClientRect();
    card.className = cls;
    Object.assign(card.style, { left: `${box.left - at.left}px`, top: `${box.top - at.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    card.setAttribute('aria-hidden', 'true');
    return card;
  }

  /**
   * Holding the map (the owner's ask, 18 November 2026: hold it, drag it, flick it, and bring it back before
   * letting go). Pressed anywhere on the arena panel and moved sideways, the map follows the finger one to one
   * along the same arc as the swoop: lifting as it goes, tipping, shrinking a little, fading near the end, and
   * the next map comes in from the other side as it goes, a step behind. Moved back, all of it comes back:
   * nothing is decided until the finger lifts. Let go past a third of the way, or with a flick that way, and
   * it flies on at the speed it was thrown while the new map swoops in from where it had got to, overshoots a
   * touch and settles; otherwise it springs back into place. A drag up to 55° from level still moves the maps
   * (the owner's ask, 19 November 2026: a swipe or flick at 45 to 50° should work; it had to be within 40°),
   * and is then the map's for good, the page kept from scrolling; anything steeper is left to the page, so it
   * still scrolls. A drag that starts on a button inside (a dot, a size, Start) does not press it. With Less
   * movement on it only slides, and changes with a short fade.
   */
  const SLOP = 6; // page pixels moved before it is decided, map or page (less, and a tap on a dot would wiggle it)
  const STEEP = 1.43; // up or down at most this many times as far as sideways (55° from level) is still the map's
  const COMMIT = 0.33; // let go past this share of the map's width and it goes
  const FLICK = 0.45; // page pixels a millisecond: a flick this fast that way sends it whatever the distance
  const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
  /** the map being dragged off, `u` across its width W (signed), as on the swoop's arc */
  function leavePose(u: number, W: number, calm: boolean): Keyframe {
    const a = Math.abs(u);
    if (calm) return { transform: `translateX(${u * W}px)`, opacity: 1 - clamp01((a - 0.5) / 0.6) * 0.8 };
    return {
      transform: `translate(${u * W}px, ${-a * W * 0.2}px) rotate(${u * 14}deg) scale(${1 - 0.26 * Math.min(1, a)})`,
      opacity: 1 - clamp01((a - 0.6) / 0.5),
    };
  }
  /** the map coming in from `side` (+1 the right), `t` of the way (0 waiting off to the side, 1 in place) */
  function comePose(t: number, side: number, W: number): Keyframe {
    const r = 1 - t;
    return {
      transform: `translate(${side * r * W * 0.85}px, ${-r * W * 0.16}px) rotate(${side * r * 12}deg) scale(${0.74 + 0.26 * t})`,
      opacity: Math.min(1, t * 1.8),
    };
  }
  function setPose(el: HTMLElement, k: Keyframe): void {
    el.style.transform = String(k.transform);
    el.style.opacity = String(k.opacity);
  }
  /** another map, drawn as the picture is, to come in while the map is dragged */
  function paintPeek(mapId: MapId): HTMLCanvasElement | null {
    const cv = $<HTMLCanvasElement>('arenaPic');
    const w = previewWorld();
    const T = cv.width / w.w;
    if (!Number.isInteger(T) || T < 4) return null;
    const peek = overlay('map-card peek');
    const g = peek.getContext('2d')!;
    setMap(mapId);
    drawStatic(g, w, T);
    drawDynamic(g, w, T, 0, 0);
    setMap(s().map);
    return peek;
  }
  function dragMaps(area: HTMLElement): void {
    let id = -1;
    let x0 = 0;
    let y0 = 0;
    let held = false;
    let quietUntil = 0;
    let W = 1;
    let calm = false;
    let peek: HTMLCanvasElement | null = null;
    let peekMap: MapId | '' = '';
    let u = 0;
    let trail: { t: number; x: number; y: number }[] = [];
    let tx0 = 0;
    let ty0 = 0;
    // A finger on the map panel never lets the browser scroll the page by itself (the owner's report, 23 November
    // 2026: a flick well under 55° still scrolled the page down). The browser starts a scroll in the first few
    // pixels, before a move can be told apart, and once it has, it cannot be stopped; so every move of a touch
    // here is held, and a move steeper than 55° from level scrolls the page by hand instead, following the
    // finger, and coasting on when it lets go as a scroll does. Pointer events keep coming either way.
    area.style.touchAction = 'none';
    /** a move from where it started: still too small to say (0), the map's (1), or the page's to scroll (-1) */
    const way = (dx: number, dy: number): number => (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP ? 0 : Math.abs(dy) > Math.abs(dx) * STEEP ? -1 : 1);
    /** what scrolls the page round the map: the nearest box that scrolls, or the page itself */
    const scroller = (): HTMLElement => {
      for (let el = area.parentElement; el; el = el.parentElement) {
        const o = getComputedStyle(el).overflowY;
        if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) return el;
      }
      return (document.scrollingElement as HTMLElement) ?? document.documentElement;
    };
    const cv = $<HTMLCanvasElement>('arenaPic');
    const name = $('arenaName');
    const target = (d: number): MapId => {
      const i = MAPS.findIndex((m) => m.id === s().map);
      return MAPS[(i + d + MAPS.length) % MAPS.length].id;
    };
    area.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // the first finger on the screen, and one is still being followed: its lift was never heard (the app left in the
      // middle of a drag). Without this the map, its dots and the Start under it stayed dead until a reload
      if (id !== -1 && e.isPrimary) letGo(new PointerEvent('pointercancel', { pointerId: id }), true);
      if (id !== -1 || !canEdit() || cv.width < 2) return;
      id = e.pointerId;
      x0 = e.clientX;
      y0 = e.clientY;
      held = false;
      trail = [{ t: e.timeStamp, x: e.clientX, y: e.clientY }];
    });
    // the touch's own way, decided as the pointer's is (same start, same rule): 0 not yet, 1 the map's, -1 a scroll
    let tOn = false;
    let tWay = 0;
    let tBox: HTMLElement | null = null;
    let tLastY = 0;
    let tLastT = 0;
    let tV = 0; // page pixels a millisecond, + when the finger goes down
    let coast = 0;
    area.addEventListener(
      'touchstart',
      (e) => {
        cancelAnimationFrame(coast);
        // (read-only, online: the page scrolls as usual)
        tOn = e.touches.length === 1 && canEdit() && cv.width >= 2;
        if (!tOn) return;
        tx0 = e.touches[0].clientX;
        ty0 = e.touches[0].clientY;
        tWay = 0;
        tBox = null;
        tLastY = ty0;
        tLastT = e.timeStamp;
        tV = 0;
      },
      { passive: true },
    );
    area.addEventListener(
      'touchmove',
      (e) => {
        if (!tOn || e.touches.length !== 1) return;
        if (e.cancelable) e.preventDefault();
        const t = e.touches[0];
        if (tWay === 0) tWay = way(t.clientX - tx0, t.clientY - ty0);
        if (tWay === -1) {
          tBox ??= scroller();
          const dy = t.clientY - tLastY;
          tBox.scrollTop -= dy;
          const dt = Math.max(1, e.timeStamp - tLastT);
          tV = tV * 0.4 + (dy / dt) * 0.6;
        }
        tLastY = t.clientY;
        tLastT = e.timeStamp;
      },
      { passive: false },
    );
    area.addEventListener('touchend', (e) => {
      if (!tOn || e.touches.length) return;
      tOn = false;
      if (tWay !== -1 || !tBox || Math.abs(tV) < 0.05 || e.timeStamp - tLastT > 80) return;
      // coasting on, slowing as a scroll does
      const box = tBox;
      let v = tV;
      let last = performance.now();
      const step = (now: number): void => {
        const dt = Math.min(32, now - last);
        last = now;
        box.scrollTop -= v * dt;
        v *= Math.pow(0.95, dt / 16);
        if (Math.abs(v) > 0.02) coast = requestAnimationFrame(step);
      };
      coast = requestAnimationFrame(step);
    });
    area.addEventListener('touchcancel', () => (tOn = false));
    const hold = (): void => {
      held = true;
      quietUntil = Infinity;
      // whatever was still moving is finished first, so the map is where it rests
      flipCard?.remove();
      flipCard = null;
      cv.getAnimations().forEach((a) => a.finish());
      name.getAnimations().forEach((a) => a.finish());
      cv.style.transform = '';
      W = cv.getBoundingClientRect().width;
      calm = document.body.classList.contains('calm');
      cv.classList.add('held');
    };
    const pose = (): void => {
      const a = Math.abs(u);
      setPose(cv, leavePose(u, W, calm));
      name.style.transform = `translateX(${u * 36}px)`;
      name.style.opacity = String(1 - Math.min(1, a * 1.6) * 0.75);
      if (calm || a < 0.005) {
        if (peek) peek.style.opacity = '0';
        return;
      }
      const d = u < 0 ? 1 : -1; // thumb to the left: the next map
      const want = target(d);
      if (!peek || peekMap !== want) {
        peek?.remove();
        peek = paintPeek(want);
        peekMap = want;
        if (peek) cv.parentElement!.append(peek);
      }
      if (peek) setPose(peek, comePose(clamp01(a), -Math.sign(u), W));
    };
    window.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - x0;
      const dy = e.clientY - y0;
      trail.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
      while (trail.length > 2 && e.timeStamp - trail[0].t > 90) trail.shift();
      if (!held) {
        const w = way(dx, dy);
        if (w === 0) return;
        if (w === -1) {
          id = -1; // steeper: the page's, to scroll
          return;
        }
        hold();
        x0 += Math.sign(dx) * Math.min(Math.abs(dx), SLOP); // (no jump as it is picked up)
      }
      const raw = (e.clientX - x0) / W;
      const a = Math.abs(raw);
      u = Math.sign(raw) * (a <= 1 ? a : 1 + (a - 1) * 0.35); // past a whole width it resists
      pose();
    });
    const letGo = (e: PointerEvent, cancelled: boolean): void => {
      if (e.pointerId !== id) return;
      id = -1;
      if (!held) return;
      held = false;
      quietUntil = performance.now() + 400; // the click a drag leaves on a button inside is not a press
      cv.classList.remove('held');
      const first = trail[0];
      const dt = e.timeStamp - first.t;
      // page pixels a millisecond, + to the right: the flick's whole speed, when it went that way within the
      // angle the map takes (at 50° only two thirds of it is sideways)
      const vx = dt > 0 ? (e.clientX - first.x) / dt : 0;
      const vy = dt > 0 ? (e.clientY - first.y) / dt : 0;
      const v = Math.abs(vy) <= Math.abs(vx) * STEEP ? Math.sign(vx) * Math.hypot(vx, vy) : vx;
      const flung = Math.abs(v) >= FLICK && Math.sign(v) === Math.sign(u) && Math.abs(u) * W > 16;
      const flungBack = Math.abs(v) >= FLICK && Math.sign(v) === -Math.sign(u);
      const go = !cancelled && (flung || (Math.abs(u) >= COMMIT && !flungBack)); // past a third it goes, unless thrown back
      const from = leavePose(u, W, calm);
      const peekFrom = peek ? comePose(clamp01(Math.abs(u)), -Math.sign(u), W) : null;
      cv.style.transform = '';
      cv.style.opacity = '';
      name.style.transform = '';
      name.style.opacity = '';
      if (!go) {
        // back where it was, with a little spring
        cv.animate(
          calm
            ? [from, { transform: 'none', opacity: 1 }]
            : [from, { transform: `translate(${-u * W * 0.05}px, 0) rotate(${-u * 1.2}deg) scale(1.01)`, opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }],
          { duration: calm ? 160 : 380, easing: 'cubic-bezier(0.22, 0.8, 0.36, 1)' },
        );
        name.animate([{ transform: `translateX(${u * 36}px)`, opacity: 1 - Math.min(1, Math.abs(u) * 1.6) * 0.75 }, { transform: 'none', opacity: 1 }], {
          duration: 300,
          easing: 'cubic-bezier(0.22, 0.8, 0.36, 1)',
        });
        const p = peek;
        if (p && peekFrom) p.animate([peekFrom, comePose(0, -Math.sign(u), W)], { duration: 240, easing: 'ease-in', fill: 'forwards' }).finished.finally(() => p.remove());
        peek = null;
        return;
      }
      // it goes: on at the speed it was thrown, while the new map comes in from where it had got to
      const out = Math.sign(u);
      const d = out < 0 ? 1 : -1;
      const card = mapCard();
      peek?.remove();
      peek = null;
      s().map = target(d);
      changed();
      if (!card) return;
      if (calm) {
        cv.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
        return;
      }
      cv.parentElement!.append(card);
      flipCard = card;
      const end = { ...leavePose(out * 1.35, W, false), opacity: 0 };
      const left = Math.max(0.05, 1.35 - Math.abs(u)) * W;
      const speed = Math.max(Math.abs(v), 0.8);
      card
        .animate([from, end], { duration: Math.max(150, Math.min(340, (2.2 * left) / speed)), easing: 'cubic-bezier(0.3, 0.7, 0.5, 1)', fill: 'forwards' })
        .finished.then(
          () => card.remove(),
          () => card.remove(),
        )
        .finally(() => {
          if (flipCard === card) flipCard = null;
        });
      cv.getAnimations().forEach((a) => a.cancel());
      cv.animate(
        [
          peekFrom ?? comePose(0, -out, W),
          { transform: `translate(${out * W * 0.03}px, ${-W * 0.025}px) rotate(${out * 1.6}deg) scale(1.035)`, opacity: 1, offset: 0.55 },
          { transform: `translate(${-out * W * 0.008}px, ${W * 0.005}px) rotate(${-out * 0.4}deg) scale(0.995)`, opacity: 1, offset: 0.8 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 500, easing: 'cubic-bezier(0.22, 0.8, 0.36, 1)' },
      );
      name.getAnimations().forEach((a) => a.cancel());
      name.animate(
        [
          { transform: `translateX(${-out * 40}px)`, opacity: 0, filter: 'blur(3px)' },
          { transform: `translateX(${out * 3}px)`, opacity: 1, filter: 'blur(0)', offset: 0.7 },
          { transform: 'none', opacity: 1, filter: 'none' },
        ],
        { duration: 420, delay: 60, easing: 'cubic-bezier(0.22, 0.8, 0.36, 1)', fill: 'backwards' },
      );
    };
    window.addEventListener('pointerup', (e) => letGo(e, false));
    window.addEventListener('pointercancel', (e) => letGo(e, true));
    area.addEventListener(
      'click',
      (e) => {
        if (performance.now() < quietUntil) {
          e.preventDefault();
          e.stopPropagation();
          quietUntil = 0;
        }
      },
      true,
    );
  }
  function mapFlip(card: HTMLCanvasElement | null, d: number): void {
    const cv = $<HTMLCanvasElement>('arenaPic');
    const name = $('arenaName');
    if (!card || !cv.animate) return;
    cv.getAnimations().forEach((a) => a.cancel());
    name.getAnimations().forEach((a) => a.cancel());
    if (document.body.classList.contains('calm')) {
      cv.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
      return;
    }
    cv.parentElement!.append(card);
    flipCard = card;
    const out = -d; // the old map leaves the way the thumb went
    card
      .animate(
        [
          { transform: 'none', opacity: 1 },
          { transform: `translate(${out * 6}%, -7%) rotate(${out * 2}deg) scale(1.02)`, opacity: 1, offset: 0.18 },
          { transform: `translate(${out * 48}%, -18%) rotate(${out * 9}deg) scale(0.86)`, opacity: 0.85, offset: 0.6 },
          { transform: `translate(${out * 90}%, -24%) rotate(${out * 15}deg) scale(0.72)`, opacity: 0 },
        ],
        { duration: 330, easing: 'cubic-bezier(0.3, 0, 0.6, 1)', fill: 'forwards' },
      )
      .finished.then(
        () => card.remove(),
        () => card.remove(),
      )
      .finally(() => {
        if (flipCard === card) flipCard = null;
      });
    cv.animate(
      [
        { transform: `translate(${-out * 80}%, -18%) rotate(${-out * 12}deg) scale(0.74)`, opacity: 0 },
        { transform: `translate(${-out * 18}%, -9%) rotate(${-out * 4}deg) scale(0.94)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${out * 3}%, -3%) rotate(${out * 1.6}deg) scale(1.035)`, opacity: 1, offset: 0.72 },
        { transform: `translate(${-out * 0.8}%, 0.6%) rotate(${-out * 0.4}deg) scale(0.995)`, offset: 0.88 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 560, delay: 70, easing: 'cubic-bezier(0.22, 0.8, 0.36, 1)', fill: 'backwards' },
    );
    name.animate(
      [
        { transform: `translateX(${-out * 40}px)`, opacity: 0, filter: 'blur(3px)' },
        { transform: `translateX(${out * 3}px)`, opacity: 1, filter: 'blur(0)', offset: 0.7 },
        { transform: 'none', opacity: 1, filter: 'none' },
      ],
      { duration: 420, delay: 90, easing: 'cubic-bezier(0.22, 0.8, 0.36, 1)', fill: 'backwards' },
    );
  }

  // ------------------------------------------------------------ the Players page
  $('colPrev').addEventListener('click', () => stepMine(-1));
  $('colNext').addEventListener('click', () => stepMine(1));
  swipeable($('youBot').closest<HTMLElement>('.panel')!, stepMine); // the whole robot panel

  // ------------------------------------------------------------ victory dances (the owner's design)
  // Each card has a small ‹ dance › along its foot; arrows, a tap on the name, or a swipe across the card
  // pick it, and the card's robot then does it once through. Another player here also uses up and down on
  // their controller. A CPU player's dance is on its panel too, where its robot dances while it is open.
  /** the cards doing their dance just now, by who (`me`, `g<pad>`, `c<i>`), and since when */
  const previews = new Map<string, number>();
  function preview(who: string): void {
    previews.set(who, performance.now());
    startDancing();
  }
  let looping = false;
  function danceLoop(now: number): void {
    if ($('lobby').hidden) {
      looping = false;
      return;
    }
    for (const [who, from] of previews) {
      const cv = document.querySelector<HTMLCanvasElement>(`canvas[data-who="${who}"]`);
      const colour = cardColour(who);
      if (!cv || !colour) {
        previews.delete(who);
        continue;
      }
      const t = (now - from) / 1000;
      const d = cardDance(who);
      if (t >= PREVIEW[d]) {
        previews.delete(who);
        drawBotOn(cv, colour); // done: standing again
      } else drawDancer(cv, colour, d, t, 0.8);
    }
    if (previews.size) requestAnimationFrame(danceLoop);
    else looping = false;
  }
  /** whose card: its robot's colour now, and its dance */
  function cardColour(who: string): string | null {
    if (who === 'me') return host.myColor;
    if (who[0] === 'g') return guestOf(Number(who.slice(1)))?.pick ?? null;
    return s().cpus[Number(who.slice(1))]?.colorId ?? null;
  }
  function cardDance(who: string): DanceId {
    if (who === 'me') return host.myDance;
    if (who[0] === 'g') return guestOf(Number(who.slice(1)))?.dance ?? 'party';
    return s().cpus[Number(who.slice(1))]?.dance ?? 'party';
  }
  function setCardDance(who: string, id: DanceId): void {
    if (who === 'me') {
      host.myDance = id;
      host.save();
    } else if (who[0] === 'g') {
      const g = guestOf(Number(who.slice(1)));
      if (g) g.dance = id;
    } else {
      const c = s().cpus[Number(who.slice(1))];
      if (!c) return;
      c.dance = id;
      host.save();
    }
    const name = document.getElementById(`dp-name-${who}`);
    if (name) {
      name.querySelector('.dp-text')!.textContent = danceOf(id).name;
      name.setAttribute('aria-label', `Victory dance: ${danceOf(id).name}. Tap to see it.`);
    }
    preview(who);
  }
  /** The small ‹ dance › along the foot of a card, and a swipe across the whole card. */
  function dancePick(wrap: HTMLElement, who: string, readOnly = false, random = false): void {
    const row = document.createElement('div');
    row.className = 'dance-pick emote';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Victory dance');
    if (random) {
      // Randomize CPUs: its emote is picked when the match starts, so there is nothing to choose here
      row.classList.add('ro', 'rand');
      row.innerHTML = '<span class="dp-name"><span class="dp-label">Emote</span><span class="dp-text">Random</span></span>';
      row.setAttribute('aria-label', 'Emote: picked at random each match');
      wrap.append(row);
      return;
    }
    const mk = (id: string, html: string, label: string, act: () => void): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = id;
      b.innerHTML = html;
      b.setAttribute('aria-label', label);
      b.addEventListener('click', act);
      return b;
    };
    const step = (d: number): void => setCardDance(who, stepDance(cardDance(who), d));
    const name = mk(`dp-name-${who}`, '', `Victory dance: ${danceOf(cardDance(who)).name}. Tap to see it.`, () => preview(who));
    name.className = 'dp-name';
    // a small "Emote" over the dance's name, so it is clear what it is (the owner's ask)
    name.innerHTML = '<span class="dp-label">Emote</span><span class="dp-text"></span>';
    name.querySelector('.dp-text')!.textContent = danceOf(cardDance(who)).name;
    if (readOnly) {
      // someone else's to pick (another person online, or a CPU player when you are not the host): shown, and
      // a tap on it plays it, but it cannot be changed from here
      row.classList.add('ro');
      row.append(name);
      wrap.append(row);
      return;
    }
    row.append(
      mk(`dp-prev-${who}`, '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>', 'Previous dance', () => step(-1)),
      name,
      mk(`dp-next-${who}`, '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>', 'Next dance', () => step(1)),
    );
    wrap.append(row);
    swipeable(row, step); // (a swipe along the row, as along each row on the card)
  }
  function startDancing(): void {
    if (looping) return;
    looping = true;
    requestAnimationFrame(danceLoop);
  }
  /** How long each dance plays before it starts again, in the lobby: a whole go, start included. */
  const PREVIEW: Record<DanceId, number> = { party: 3.4, spin: 4.2, wave: 2.85 };
  /**
   * A robot doing a dance on a card's canvas: a little smaller than it stands there, and with its jumps
   * halved, so the jumps and slides stay inside the card.
   */
  function drawDancer(cv: HTMLCanvasElement, colorId: string, dance: DanceId, t: number, _fill = 0): void {
    const r = cv.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const dpr = host.density();
    const w = Math.round(r.width * dpr);
    const h = Math.round(r.height * dpr);
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    const g = cv.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    const size = 0.8 * Math.min((h * 0.92) / -ROBOT.top, (w * 0.95) / 0.78); // drawBotOn's size, 80%
    const f = danceFrame(dance, t % PREVIEW[dance]);
    const pose = { ...f.pose, jump: (f.pose.jump ?? 0) * 0.5, fine: false };
    drawRobot(g, w / 2 + f.dx * size, h * 0.96, size, colorById(colorId), f.facing, f.walk, f.moving, pose);
  }
  const dots = $('youDots');
  for (const c of COLORS) {
    // a dot, with a tag under it saying which player wears that colour (P1 is you)
    const cell = document.createElement('div');
    cell.className = 'dot-cell';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dot';
    b.id = `dot-${c.id}`;
    b.style.setProperty('--c', c.body);
    b.addEventListener('click', () => {
      if (!humanColours(-1).has(c.id)) setPick(c.id);
    });
    b.addEventListener('dblclick', () => readyUp()); // a double tap is a quick Ready
    const tag = document.createElement('span');
    tag.className = 'ptag';
    tag.id = `ptag-${c.id}`;
    cell.append(b, tag);
    dots.append(cell);
  }
  // Ready, and once ready, Next: on to the Match page (the owner's ask)
  $('colOk').addEventListener('click', () => {
    if (ready && pick === host.myColor && !wide()) setPage('match');
    else readyUp();
  });
  // Your own name: the pencil beside the name over the colours swaps it for a box to type in (the owner's
  // design). Your name then shows there and on your card in place of the robot's. Emptied, it goes back to
  // the robot's name. Online, every real player will type theirs the same way.
  const nameBox = $<HTMLInputElement>('myName');
  function editName(on: boolean): void {
    if (on) {
      nameBox.value = host.myName;
      nameBox.hidden = false;
      $('youName').hidden = true;
      nameBox.focus();
      nameBox.select();
    } else if (!nameBox.hidden) {
      host.myName = nameBox.value.replace(/\s+/g, ' ').trim().slice(0, 12);
      nameBox.hidden = true;
      $('youName').hidden = false;
      changed();
    }
  }
  $('editName').addEventListener('pointerdown', (e) => e.preventDefault()); // keep the box's focus: the pencil then finishes the edit
  $('editName').addEventListener('click', () => editName(nameBox.hidden === true));
  nameBox.addEventListener('input', () => {
    host.myName = nameBox.value.replace(/\s+/g, ' ').trimStart().slice(0, 12);
    buildSlots();
  });
  nameBox.addEventListener('blur', () => editName(false));
  nameBox.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.stopPropagation();
      editName(false);
    }
  });

  const allCpus: Opt[] = [
    choice({
      label: 'All CPUs',
      values: () => BOT_LEVELS.map((l) => LEVELS[l].label),
      get: () => {
        const lv = new Set(s().cpus.map((c) => c.level));
        return lv.size === 1 ? BOT_LEVELS.indexOf([...lv][0]) : 1;
      },
      set: (i) => {
        for (const c of s().cpus) c.level = BOT_LEVELS[i];
        changed();
      },
      disabled: () => s().cpus.length === 0 || s().randLevels,
    }),
    // Randomize CPUs (the owner's ask): an emote and a level picked at random for each CPU player, every match.
    // One switch for both, with each on its own under it. No explanations: this page has none (the owner's call).
    toggle({
      label: 'Randomize CPUs',
      get: () => s().randEmotes || s().randLevels,
      set: (on) => {
        s().randEmotes = s().randLevels = on;
        changed();
      },
      under: [
        toggle({
          label: 'Random emotes',
          get: () => s().randEmotes,
          set: (on) => {
            s().randEmotes = on;
            changed();
          },
        }),
        toggle({
          label: 'Random CPU difficulty',
          get: () => s().randLevels,
          set: (on) => {
            s().randLevels = on;
            changed();
          },
        }),
      ],
    }),
    // Teams (the owner's asks, November 2026): Team size (Custom, or teams all one size), the teams as they are
    // with Even out, and whether teammates' blasts can knock each other out. Each robot's team is picked on
    // its card (the cards: see `card`).
    toggle({
      label: 'Teams',
      get: () => s().teamsOn,
      set: (on) => {
        s().teamsOn = on;
        if (on) startTeams(s(), inOrder()); // (switched on: in Custom everyone on a team of their own)
        changed();
      },
      under: [
        // Custom (the default: any robot on any team), or teams all one size, as the players divide into
        choice({
          label: 'Team size',
          values: () => ['Custom', ...teamSizes(inOrder().length).map((k) => `Teams of ${k}`)],
          get: () => Math.max(0, [0, ...teamSizes(inOrder().length)].indexOf(fixedSize(s(), inOrder().length))),
          set: (i) => {
            setTeamSize(s(), inOrder(), [0, ...teamSizes(inOrder().length)][i] ?? 0);
            changed();
          },
          wrap: false,
        }),
        splitRow(),
        toggle({
          label: 'Friendly fire',
          get: () => s().friendlyFire,
          set: (on) => {
            s().friendlyFire = on;
            changed();
          },
        }),
      ],
    }),
  ];
  const refreshAll = mount($('allCpus'), allCpus);
  // Reset (the owner's ask, 21 November 2026): everyone back on a team of their own, each in a colour of its own,
  // the cards where they are; at once, no question
  $('teamReset').addEventListener('click', () => {
    if (!canEdit()) return;
    startTeams(s(), inOrder());
    changed();
  });

  /**
   * The row under Team size: the teams as they are (2 v 2 v 1), and Even out, which evens out the teams there are
   * (Custom only). Putting everyone back on their own is the gold Reset chip at the top right of the Players page
   * (`teamReset`).
   */
  function splitRow(): Opt {
    const row = document.createElement('div');
    row.className = 'opt opt-split';
    const box = document.createElement('div');
    box.className = 'opt-name';
    const label = document.createElement('span');
    label.className = 'opt-label';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mini';
    b.id = 'teamSplit';
    b.textContent = 'Even out';
    box.append(label);
    row.append(box, b);
    b.addEventListener('click', () => {
      if (!canEdit()) return;
      evenTeams(s(), inOrder());
      changed();
    });

    return {
      el: row,
      refresh(): void {
        label.textContent = lineUp(s(), inOrder());
        b.hidden = !!fixedSize(s(), inOrder().length); // (teams all one size are even already)
        b.disabled = !b.hidden && !canEven(s(), inOrder()); // already as even as it gets
        // the gold Reset chip at the top right of the Players page (the owner's design, 21 November 2026): only in
        // Custom, and only once teams have been put together (by a drag or the Team ‹ ›)
        $('teamReset').hidden = !s().teamsOn || !!fixedSize(s(), inOrder().length) || !canEdit() || new Set(teamsFor(s(), inOrder())).size === inOrder().length;
      },
    };
  }

  /** Everyone's colour, in P-number order (you, the other players, the CPU players). */
  function inOrder(): string[] {
    const all: [number, string][] = [[myP(), host.myColor], ...guests().map((g): [number, string] => [guestP(g), g.colorId]), ...s().cpus.map((c, i): [number, string] => [cpuP(i), c.colorId])];
    return all.sort((a, b) => a[0] - b[0]).map(([, c]) => c);
  }
  /** The team a robot is on (an index into TEAMS), by its colour. */
  function teamOf(colour: string): number {
    const order = inOrder();
    return teamsFor(s(), order)[order.indexOf(colour)] ?? 0;
  }
  /** The next colour for the row `colour` sits in (with a team size, its team's rows): everyone there changes with it (the owner's ask). */
  function nextTeamColour(colour: string): void {
    if (!canEdit() || !s().teamsOn) return;
    recolour(s(), inOrder(), colour);
    changed();
  }
  function drawBotOn(cv: HTMLCanvasElement, colorId: string, fill = 0.92, r: { width: number; height: number } = cv.getBoundingClientRect()): void {
    const dpr = host.density();
    const w = Math.round((r.width || cv.clientWidth || 56) * dpr);
    const h = Math.round((r.height || cv.clientHeight || 72) * dpr);
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    const g = cv.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    // as big as fits: the robot is 1.09 tiles tall (ROBOT.top) and about 0.75 wide
    const size = Math.min((h * fill) / -ROBOT.top, (w * 0.95) / 0.78);
    drawRobot(g, w / 2, h * 0.96, size, colorById(colorId), 2, 0, false, { fine: false });
  }

  // ------------------------------------------------------------ the player cards
  // Each card (the owner's design, 17 November 2026): the robot, its name, P-number and whether it is ready;
  // then along its foot a ‹ › for each thing to pick: Team (in a teams match), Level (a CPU player) and Emote.
  // A tap on a CPU player's robot gives it the next colour free; a tap where the name is gives the robot's
  // team the next colour (in Custom the next one no other team has; with Teams of 2 or 4 its whole row's next
  // colour, another team's too, which makes them one team; the Team ‹ › change only that robot). A card held down can be dragged onto another: it joins that
  // robot's team and, for a CPU player, takes the place after it. (There was a panel for each CPU player.)
  const CHEV_L = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  const CHEV_R = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  /** The colour of the robot on a card (`me`, `g<pad>`, `c<i>`): the one it plays in. */
  function colourOf(who: string): string {
    if (who === 'me') return host.myColor;
    if (who[0] === 'g') return guestOf(Number(who.slice(1)))?.colorId ?? '';
    return s().cpus[Number(who.slice(1))]?.colorId ?? '';
  }
  /**
   * One ‹ value › row along a card's foot. `step` moves it one way or the other; none, and it only shows the
   * value. `colour`: the value in that colour (a team).
   */
  function pickRow(id: string, label: string, text: string, step: ((d: number) => void) | null, colour = ''): HTMLElement {
    const row = document.createElement('div');
    row.className = 'dance-pick';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', `${label}: ${text}`);
    const name = document.createElement('span');
    name.className = 'dp-name';
    name.id = `${id}-name`;
    name.innerHTML = '<span class="dp-label"></span><span class="dp-text"></span>';
    name.querySelector('.dp-label')!.textContent = label;
    const t = name.querySelector<HTMLElement>('.dp-text')!;
    t.textContent = text;
    if (colour) {
      t.style.color = colour;
      row.classList.add('team-pick');
    }
    if (!step) {
      row.classList.add('ro');
      row.append(name);
      return row;
    }
    const mk = (dir: number, svg: string): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = `${id}-${dir < 0 ? 'prev' : 'next'}`;
      b.innerHTML = svg;
      b.setAttribute('aria-label', `${dir < 0 ? 'Previous' : 'Next'} ${label.toLowerCase()}`);
      b.addEventListener('click', () => step(dir));
      return b;
    };
    row.append(mk(-1, CHEV_L), name, mk(1, CHEV_R));
    swipeable(row, step);
    return row;
  }
  /**
   * The Team row on a card: ‹ its team colour ›, through `teamChoices` (every colour). It changes this one robot's
   * team, in Custom and with Teams of 2 or 4 alike (the owner's ask, 18 November 2026): a colour another robot
   * has puts it on that team. The whole row (a team of 2 or 4) is the tap where the name is (`recolour`).
   */
  function teamRow(who: string): HTMLElement {
    const colour = colourOf(who);
    const t = teamOf(colour);
    const step = (d: number): void => {
      const order = inOrder();
      const list = teamChoices(s(), order, colour);
      const at = list.indexOf(teamOf(colour));
      const next = list[(at + d + list.length) % list.length];
      if (next !== undefined && pickTeam(s(), order, colour, next)) changed();
    };
    return pickRow(`tp-${who}`, 'Team', TEAMS[t].short, canEdit() ? step : null, TEAMS[t].color);
  }
  /**
   * The Level row on a CPU player's card. It goes round (the owner's ask, 26 November 2026): past Hard is
   * Beginner again, and before Beginner is Hard. (It stopped at each end.)
   */
  function levelRow(i: number): HTMLElement {
    const c = s().cpus[i];
    if (s().randLevels) return pickRow(`lv-c${i}`, 'Level', 'Random', null);
    const step = (d: number): void => {
      const n = BOT_LEVELS.length;
      const at = (((BOT_LEVELS.indexOf(s().cpus[i].level) + d) % n) + n) % n;
      s().cpus[i].level = BOT_LEVELS[at];
      changed();
    };
    return pickRow(`lv-c${i}`, 'Level', LEVELS[c.level].label, canEdit() ? step : null);
  }
  /** A CPU player's robot in the next colour nobody else wears (a tap on its robot). It keeps its team. */
  function nextCpuColour(i: number): void {
    const c = s().cpus[i];
    if (!c || !canEdit()) return;
    const free = freeFor(i);
    const ids = COLORS.map((x) => x.id);
    let at = ids.indexOf(c.colorId);
    for (let n = 0; n < ids.length; n++) {
      at = (at + 1) % ids.length;
      if (free.includes(ids[at]) && ids[at] !== c.colorId) {
        swapTeams(s(), c.colorId, ids[at]);
        c.colorId = ids[at];
        changed();
        return;
      }
    }
  }

  /** A card: the robot and its name (`top`), the rows along its foot, and the bin if it has one. */
  /** online: the people whose dot has been shown, so it pops in only when someone first joins (or comes back) */
  const dotShown = new Set<string>();
  /**
   * Online, a person's card has a dot at its top left (the owner's ask, 23 November 2026): green while they are
   * connected, grey while their connection is away (another app, a call: they keep their place). It pops in
   * the first time it is shown for them.
   */
  function presence(slot: HTMLElement, key: string, on: boolean): void {
    const dot = document.createElement('span');
    dot.className = `presence ${on ? 'on' : 'away'}`;
    dot.setAttribute('aria-hidden', 'true');
    const seen = `${key}:${on}`;
    if (on && !dotShown.has(seen)) dot.classList.add('pop');
    dotShown.add(seen);
    if (!on) dotShown.delete(`${key}:true`);
    slot.append(dot);
  }

  function card(who: string, cls: string, label: string, nameHtml: (t: HTMLElement) => void, opts: { cpu?: number; bin?: HTMLButtonElement; dance: [boolean, boolean]; online?: [string, boolean] }): HTMLElement {
    const colour = colourOf(who);
    const teamed = s().teamsOn;
    const wrap = document.createElement('div');
    wrap.className = 'slot-wrap';
    wrap.dataset.who = who;
    wrap.style.setProperty('--suit', colorById(colour).glow);
    const slot = document.createElement('div');
    slot.className = `slot ${cls}`;
    slot.setAttribute('role', 'group');
    slot.setAttribute('aria-label', label);
    if (who[0] === 'c') slot.id = `slot-${Number(who.slice(1)) + 1}`;
    if (who[0] === 'g') slot.id = `guest-${who.slice(1)}`;
    // the robot: a CPU player's is a button that gives it the next colour
    const cv = document.createElement('canvas');
    cv.dataset.who = who;
    let pic: HTMLElement = cv;
    if (opts.cpu !== undefined && canEdit()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pic';
      b.id = `pic-${who}`;
      b.setAttribute('aria-label', `${botName(colorById(colour))}: tap for the next robot colour`);
      b.append(cv);
      const i = opts.cpu;
      b.addEventListener('click', () => nextCpuColour(i));
      pic = b;
    }
    // where the name is: in a teams match a button that gives the team the next colour
    const t = document.createElement(teamed && canEdit() ? 'button' : 'div');
    t.className = 'who';
    if (t instanceof HTMLButtonElement) {
      t.type = 'button';
      t.id = `who-${who}`;
      t.setAttribute('aria-label', `${TEAMS[teamOf(colour)].name}: tap to change the team’s colour, for everyone on it`);
      t.addEventListener('click', () => nextTeamColour(colour));
    }
    nameHtml(t);
    slot.append(pic, t);
    if (opts.online) presence(slot, opts.online[0], opts.online[1]);
    wrap.append(slot);
    if (opts.bin) wrap.append(opts.bin);
    const rows: HTMLElement[] = [];
    if (teamed) {
      wrap.classList.add('teamed');
      wrap.style.setProperty('--team', TEAMS[teamOf(colour)].color);
      rows.push(teamRow(who));
    }
    if (opts.cpu !== undefined) rows.push(levelRow(opts.cpu));
    const foot = document.createElement('div');
    foot.className = 'picks';
    foot.append(...rows);
    wrap.append(foot);
    dancePick(foot, who, opts.dance[0], opts.dance[1]);
    wrap.style.setProperty('--rows', String(foot.children.length));
    dragFrom(wrap, who);
    return wrap;
  }

  function buildSlots(): void {
    const box = $('slots');
    box.textContent = '';
    const cvs: [HTMLCanvasElement, string][] = [];
    const lastOne = s().cpus.length + guests().length <= 1;
    /** the cards made, by the colour of their robot: laid out by where each sits, at the end */
    const made: [string, HTMLElement][] = [];
    const add = (wrap: HTMLElement, colour: string): void => {
      made.push([colour, wrap]);
      cvs.push([wrap.querySelector('canvas')!, colour]);
    };
    // you
    add(
      card('me', 'me', `${host.myName || 'You'}, P${myP()}, playing as ${botName(colorById(host.myColor))}, ${ready ? 'ready' : 'not ready'}`, (t) => {
        t.innerHTML = `<b></b><small>P${myP()} · you${net()?.host ? ' · host' : ''}</small><span class="rdy${ready ? ' on' : ''}">${ready ? '✓ Ready' : 'Not ready'}</span>`;
        t.querySelector('b')!.textContent = host.myName || 'You'; // typed by the player: set as text, never as markup
      }, { dance: [false, false], online: net() ? ['me', true] : undefined }),
      host.myColor,
    );
    // the other players here, or online
    guests().forEach((g) => {
      const n = guestP(g);
      const on = g.ready && g.pick === g.colorId;
      const looking = botName(colorById(g.pick));
      const label = g.remote ? `${g.remote.name || looking}, P${n}, online, ${on ? 'ready' : 'not ready'}` : `${looking}, P${n}, on controller ${g.pad + 1}, ${on ? 'ready' : 'not ready'}`;
      let bin: HTMLButtonElement | undefined;
      if (!g.remote) {
        bin = document.createElement('button'); // nobody removes another person from an online room
        bin.type = 'button';
        bin.className = 'bin';
        bin.id = `gbin-${g.pad}`;
        bin.innerHTML = BIN;
        bin.disabled = lastOne;
        bin.setAttribute('aria-label', lastOne ? 'A match needs someone to play against' : `Remove P${n}`);
        bin.addEventListener('click', () => leave(g.pad));
      }
      const wrap = card(`g${g.pad}`, 'guest', label, (t) => {
        t.innerHTML = `<b></b><small></small><span class="rdy${on ? ' on' : ''}">${on ? '✓ Ready' : g.remote ? 'Not ready' : 'Not ready: A'}</span>`;
        // (a name typed by another person: set as text, never as markup)
        t.querySelector('b')!.textContent = g.remote ? g.remote.name || looking : looking;
        t.querySelector('small')!.textContent = g.remote ? `P${n} · ${g.remote.host ? 'host' : 'online'}${g.remote.on ? '' : ' · away'}` : `P${n} · controller ${g.pad + 1}`;
      }, { bin, dance: [!!g.remote, false], online: g.remote ? [`p${g.remote.p}`, g.remote.on] : undefined });
      made.push([g.colorId, wrap]);
      cvs.push([wrap.querySelector('canvas')!, g.pick]);
    });
    // the CPU players
    s().cpus.forEach((c, i) => {
      const name = botName(colorById(c.colorId));
      let bin: HTMLButtonElement | undefined;
      if (canEdit()) {
        // the bin: removes this CPU player at once
        bin = document.createElement('button');
        bin.type = 'button';
        bin.className = 'bin';
        bin.id = `bin-${i + 1}`;
        bin.innerHTML = BIN;
        bin.disabled = lastOne;
        bin.setAttribute('aria-label', lastOne ? 'A match needs someone to play against' : `Remove ${name}`);
        bin.addEventListener('click', () => removeCpu(i));
      }
      const lv = s().randLevels ? 'Random' : LEVELS[c.level].label;
      add(
        card(`c${i}`, `cpu${canEdit() ? '' : ' ro'}`, `${name}, CPU player, P${cpuP(i)}, ${lv}, ready`, (t) => {
          t.innerHTML = `<b></b><small>P${cpuP(i)} · CPU</small><span class="rdy on">✓ Ready</span>`;
          t.querySelector('b')!.textContent = name;
        }, { cpu: i, bin, dance: [!canEdit(), s().randEmotes] }),
        c.colorId,
      );
    });
    const extras: HTMLElement[] = [];
    if (s().cpus.length < maxCpus() && canEdit()) {
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'slot add';
      addBtn.id = 'slotAdd';
      addBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><b>Add CPU player</b>';
      addBtn.addEventListener('click', addCpu);
      addBtn.dataset.who = 'add'; // (a card dropped here takes the last seat)
      addBtn.classList.add('slot-drop');
      extras.push(addBtn);
    }
    // with a controller connected and room for one more: how another player joins
    if (total() < MAX_CPUS + 1 && host.controllers() > 0 && !net()) {
      const j = document.createElement('div');
      j.className = 'slot join';
      j.id = 'slotJoin';
      j.innerHTML = '<span class="pada">A</span><b>Another controller? Press A on it to join</b>';
      extras.push(j);
    }
    // two to a row, in the order they sit (the owner's design: in a teams match the row is the team, and is
    // tinted with its colour; with Teams of 4, two rows together)
    const seats = seating(s(), inOrder());
    made.sort((a, b) => seats.indexOf(a[0]) - seats.indexOf(b[0]));
    const items = [...made.map(([, w]) => w), ...extras];
    const order = inOrder();
    const rowsNow = rowTeams(s(), order.length);
    for (let r = 0; r * 2 < items.length; r++) {
      const row = document.createElement('div');
      row.className = 'slot-row';
      row.append(...items.slice(r * 2, r * 2 + 2));
      const first = made[r * 2];
      // (the rows are tinted only with Teams of 2 or 4, where the row is the team, in the row's colour: a card
      // given a team of its own by its ‹ › shows its own colour along its top; in Custom each card shows its own)
      if (s().teamsOn && first && fixedSize(s(), order.length)) {
        const t = rowsNow[r];
        row.classList.add('teamed');
        row.style.setProperty('--team', TEAMS[t].color);
        // (the same team as the row before: drawn joined to it)
        if (r > 0 && rowsNow[r - 1] === t) row.classList.add('same');
      }
      box.append(row);
    }
    // the canvases have their size only once they are on the page (all of them measured first, then drawn: measured
    // and drawn one by one, the browser laid the whole page out again for each)
    const boxes = cvs.map(([cv]) => cv.getBoundingClientRect());
    cvs.forEach(([cv, id], i) => drawBotOn(cv, id, undefined, boxes[i]));
    $('playerCount').textContent = `${total()} of ${MAX_CPUS + 1}`;
  }

  // ------------------------------------------------------------ dragging a card onto another
  /** The card being dragged, if one is: who, its picture following the finger, and the card under it. */
  let drag: { who: string; wrap: HTMLElement; ghost: HTMLElement; dx: number; dy: number; over: HTMLElement | null; id: number } | null = null;
  /** Clicks are not presses for a moment after a drag ends (the finger lifting over a button). */
  let quietUntil = 0;
  /** How long a card is held still before it lifts to be dragged, and how far a finger may wander meanwhile. */
  const HOLD_MS = 380;
  const HOLD_SLOP = 10;
  /**
   * A card can be held down and dragged onto another (the owner's ask): the two swap seats, so each plays for
   * the other's row's team (`dropOn`). With a mouse it lifts as soon as it moves. Only for whoever can change
   * the players (online, the host).
   */
  function dragFrom(wrap: HTMLElement, who: string): void {
    let timer = 0;
    let x0 = 0;
    let y0 = 0;
    let pid = -1;
    const lift = (e: PointerEvent): void => {
      window.clearTimeout(timer);
      timer = 0;
      if (drag || !canEdit() || !wrap.isConnected) return;
      const r = wrap.getBoundingClientRect();
      const ghost = wrap.cloneNode(true) as HTMLElement;
      ghost.classList.add('drag-ghost');
      ghost.removeAttribute('data-who');
      for (const el of ghost.querySelectorAll('[id]')) el.removeAttribute('id');
      // (the copy's canvases are blank: draw the robot again on it)
      const src = wrap.querySelector('canvas');
      const dst = ghost.querySelector('canvas');
      if (src && dst) {
        dst.width = src.width;
        dst.height = src.height;
        dst.getContext('2d')!.drawImage(src, 0, 0);
      }
      Object.assign(ghost.style, { width: `${r.width}px`, height: `${r.height}px`, left: `${r.left}px`, top: `${r.top}px` });
      document.body.append(ghost);
      wrap.classList.add('dragging');
      drag = { who, wrap, ghost, dx: e.clientX - r.left, dy: e.clientY - r.top, over: null, id: e.pointerId };
      navigator.vibrate?.(12);
    };
    wrap.addEventListener('pointerdown', (e) => {
      if (!canEdit() || drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if ((e.target as HTMLElement).closest('.picks, .bin')) return; // (the arrows and the bin are for tapping)
      x0 = e.clientX;
      y0 = e.clientY;
      pid = e.pointerId;
      window.clearTimeout(timer);
      if (e.pointerType !== 'mouse') timer = window.setTimeout(() => lift(e), HOLD_MS);
    });
    wrap.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pid || drag) return;
      const far = Math.hypot(e.clientX - x0, e.clientY - y0);
      if (e.pointerType === 'mouse' && e.buttons === 1 && far > 6) lift(e);
      else if (far > HOLD_SLOP) window.clearTimeout(timer); // scrolling, or a swipe: not a hold
    });
    const stop = (): void => {
      window.clearTimeout(timer);
      pid = -1;
    };
    wrap.addEventListener('pointerup', stop);
    wrap.addEventListener('pointercancel', stop);
    wrap.addEventListener('contextmenu', (e) => e.preventDefault()); // (a long press is a drag, not the phone's menu)
  }
  // while a card is dragged: it follows the finger, the card under it lights up, and the page scrolls near its edges
  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.ghost.style.left = `${e.clientX - drag.dx}px`;
    drag.ghost.style.top = `${e.clientY - drag.dy}px`;
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('#slots .slot-wrap, #slots .slot-drop') ?? null;
    const over = under && under !== drag.wrap ? under : null;
    if (over !== drag.over) {
      drag.over?.classList.remove('drop-on');
      over?.classList.add('drop-on');
      drag.over = over;
    }
    const sc = $('lobby').querySelector<HTMLElement>('.scroll');
    if (sc) {
      const r = sc.getBoundingClientRect();
      if (e.clientY < r.top + 70) sc.scrollTop -= 12;
      else if (e.clientY > r.bottom - 70) sc.scrollTop += 12;
    }
  });
  const endDrag = (e: PointerEvent, drop: boolean): void => {
    if (!drag || e.pointerId !== drag.id) return;
    const { who, wrap, ghost, over } = drag;
    drag = null;
    ghost.remove();
    wrap.classList.remove('dragging');
    over?.classList.remove('drop-on');
    quietUntil = performance.now() + 400;
    if (drop && over?.dataset.who) dropOn(who, over.dataset.who);
  };
  window.addEventListener('pointerup', (e) => endDrag(e, true));
  window.addEventListener('pointercancel', (e) => endDrag(e, false));
  // (a card whose finger was lifted unheard, as when the app is left in the middle of a drag: put back at the next
  // touch, or it hung over the page and nothing scrolled)
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (drag && e.isPrimary && e.pointerId !== drag.id) endDrag(new PointerEvent('pointercancel', { pointerId: drag.id }), false);
    },
    true,
  );
  // (the page must not scroll under a card being dragged)
  document.addEventListener(
    'touchmove',
    (e) => {
      if (drag) e.preventDefault();
    },
    { passive: false },
  );
  // the click a drag leaves behind, where the finger lifts, is not a press
  $('slots').addEventListener(
    'click',
    (e) => {
      if (performance.now() < quietUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  /**
   * Card `who` dropped on card `on` (`dropOnto`): with Teams of 2 or 4 the two swap seats, so each plays for
   * the other's row (the owner's design: the row is the team); in Custom it sits beside `on` and joins its
   * team. Dropped on the empty place at the end (Add CPU player): the last seat.
   */
  function dropOn(who: string, on: string): void {
    if (!canEdit()) return;
    if (on === 'add') seatLast(s(), inOrder(), colourOf(who));
    else dropOnto(s(), inOrder(), colourOf(who), colourOf(on), s().teamsOn);
    changed();
  }

  // ------------------------------------------------------------ removing
  /**
   * Remove a CPU player at once (the bin on its card): the owner asked for a quick way, with no question
   * first. No note pops up either (the owner's call, 18 November 2026: it was a bar with Undo at the foot);
   * Add CPU player brings one back. The last CPU player stays.
   */
  function removeCpu(i: number): void {
    if (s().cpus.length + guests().length <= 1 || !s().cpus[i]) return;
    s().cpus.splice(i, 1);
    changed();
    ($(`bin-${Math.min(i + 1, s().cpus.length)}`) ?? $('slotAdd'))?.focus({ preventScroll: true });
  }
  // ------------------------------------------------------------ the Match page
  $('arenaPrev').addEventListener('click', () => stepArena(-1));
  $('arenaNext').addEventListener('click', () => stepArena(1));
  dragMaps($('arenaPic').closest<HTMLElement>('.panel')!); // the whole arena panel: the map is held and dragged
  // a dot for each map, under its picture
  for (const m of MAPS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dot';
    b.setAttribute('aria-label', `${m.name} map`);
    b.addEventListener('click', () => {
      if (!canEdit() || s().map === m.id) return;
      const old = mapCard();
      const d = MAPS.indexOf(m) > MAPS.findIndex((x) => x.id === s().map) ? 1 : -1;
      s().map = m.id;
      changed();
      mapFlip(old, d);
    });
    b.dataset.map = m.id;
    $('arenaDots').append(b);
  }
  // the sizes: a bubble each, its name and its size in blocks
  for (const a of ARENAS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.arena = a.id;
    b.innerHTML = `<span></span><small></small>`;
    b.querySelector('span')!.textContent = a.name;
    b.addEventListener('click', () => {
      if (!canEdit() || s().arena === a.id) return;
      const was = modeOf(s(), host.myColor);
      pickArena(s(), a.id); // (the arena's own round length and closing in: Classic stays Classic)
      if (was !== 'custom' && was !== 'classic') host.setup = modeRules(was, s(), host.myColor, Math.random);
      changed();
    });
    $('sizePick').append(b);
  }
  // the modes (the owner's ask, 23 November 2026): a bubble each, between the map and the rules. A tap puts in
  // that mode's rules at once (the rules' cards glow); Random picks rules at random, and again on another tap
  for (const m of MODES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.mode = m.id;
    b.id = `mode-${m.id}`;
    b.innerHTML = `<span></span><small></small>`;
    b.querySelector('span')!.textContent = m.name;
    b.addEventListener('click', () => {
      if (!canEdit()) return;
      if (m.id !== 'random' && modeOf(s(), host.myColor) === m.id) return;
      host.setup = modeRules(m.id, s(), host.myColor, Math.random);
      changed();
      for (const box of $('rules').querySelectorAll<HTMLElement>('.set-group')) {
        box.classList.remove('was-reset');
        void box.offsetWidth; // (so the glow starts again)
        box.classList.add('was-reset');
      }
    });
    $('modePick').append(b);
  }
  // the mode row scrolls sideways (the owner's ask, 24 November 2026): its edges fade where there is more to see
  const modeRow = $('modePick');
  const modeEdges = (): void => {
    modeRow.classList.toggle('more-left', modeRow.scrollLeft > 2);
    modeRow.classList.toggle('more-right', modeRow.scrollLeft + modeRow.clientWidth < modeRow.scrollWidth - 2);
  };
  modeRow.addEventListener('scroll', modeEdges, { passive: true });
  // (shown, turned sideways or resized: the fades and the lit mode looked at again)
  new ResizeObserver(() => showLitMode(modeOf(s(), host.myColor))).observe(modeRow);
  /** The mode lit last time the row was brought round to show it ('' until it has been, while the page was hidden). */
  let modeInView = '';
  /** Scroll the row so the lit mode is in view, once each time the lit mode changes (not while you scroll it yourself). */
  function showLitMode(mode: string): void {
    const lit = modeRow.querySelector<HTMLElement>(`[data-mode="${mode}"]`);
    const row = modeRow.getBoundingClientRect();
    if (!row.width) return;
    if (mode === modeInView) return modeEdges();
    modeInView = mode;
    if (lit) {
      const r = lit.getBoundingClientRect();
      if (r.left < row.left + 2 || r.right > row.right - 2) modeRow.scrollLeft += r.left < row.left ? r.left - row.left - 4 : r.right - row.right + 4;
    }
    modeEdges();
  }
  /** The arena picture: a real arena built with the setup's size and bricks, with everyone in their corners. */
  // the arena picture is drawn again whenever the room for it changes: shown, turned sideways, resized
  let arenaRoom = 0;
  new ResizeObserver(() => {
    const room = $('arenaPic').parentElement!.getBoundingClientRect().width;
    if (room > 0 && room !== arenaRoom) {
      arenaRoom = room;
      drawArena();
    }
  }).observe($('arenaPic').parentElement!);
  /** The arena the picture shows: everyone where they will start: online, in the room's order (P1 first), which is the round's. */
  function previewWorld(): World {
    const people = [{ p: myP(), c: host.myColor }, ...guests().map((g) => ({ p: guestP(g), c: g.colorId }))].sort((x, y) => x.p - y.p).map((x) => x.c);
    return createWorld({ ...worldConfig(s(), people[0], PREVIEW_SEED, people.slice(1)), roundTicks: 0 });
  }
  function drawArena(): void {
    const cv = $<HTMLCanvasElement>('arenaPic');
    const w = previewWorld();
    cv.style.aspectRatio = `${w.w} / ${w.h}`;
    const dpr = host.density();
    // measured at the size the row gives it, then set to exactly the size of what is drawn, so that each of
    // its pixels is one of the screen's (stretched even a little, it is soft). Not on screen (the Match page
    // hidden), it is drawn once it is: see the watch on its row below.
    cv.style.width = '';
    cv.style.height = '';
    cv.style.flex = '';
    const box = cv.getBoundingClientRect();
    if (box.width < 2) return;
    const T = Math.max(4, Math.floor((box.width * dpr) / w.w));
    cv.width = T * w.w;
    cv.height = T * w.h;
    cv.style.width = `${cv.width / dpr}px`;
    cv.style.height = `${cv.height / dpr}px`;
    cv.style.flex = '0 0 auto'; // (no longer stretched to fill the row)
    const g = cv.getContext('2d')!;
    setMap(s().map);
    drawStatic(g, w, T);
    drawDynamic(g, w, T, 0, 0);
  }

  // Post-Mortem Behavior (the owner's design): a switch, off by default (everyone out of lives watches, the
  // standard); on, a switch each for Angel and Zombie, at most one of them on (neither: still watching), and
  // Angels come back under Angel, which can only be switched while Angel is on
  const lifeAfter = (id: Afterlife) =>
    toggle({
      label: AFTERLIVES.find((x) => x.id === id)!.name,
      hint: AFTERLIVES.find((x) => x.id === id)!.blurb,
      get: () => s().afterlife === id,
      set: (on) => {
        s().afterlife = on ? id : 'watch';
        changed();
      },
    });
  const angelsBack = toggle({
    label: 'Angels come back',
    hint: () => (s().afterlife === 'angel' ? 'An angel whose bomb knocks a robot out takes its place.' : 'Turn Angel on first.'),
    get: () => s().afterlife === 'angel' && s().angelsBack,
    set: (v) => {
      s().angelsBack = v;
      changed();
    },
    locked: () => s().afterlife !== 'angel',
  });
  angelsBack.el.classList.add('sub-of'); // set in under Angel, which it belongs to
  const postMortem = toggle({
    label: 'Post-Mortem Behavior',
    hint: 'What a robot out of lives does for the rest of the round.',
    get: () => s().postMortem,
    set: (v) => {
      s().postMortem = v;
      changed();
    },
    offText: 'Out of lives, you watch.',
    under: [lifeAfter('angel'), angelsBack, lifeAfter('zombie')],
  });
  // The rules in groups, each under a small label (the owner's ask, 18 November 2026): the round's time, how
  // the match is won, lives and what comes after, the arena, and what the robots start with. Each label ends
  // in its own Reset, which puts back only that group's rules (RULE_GROUPS in setup.ts) at once, with no
  // question and no note at the foot (the owner's call: the group's cards glow once, which is enough).
  /** the rules as they are by default for the arena shown: each slider marks where its own is */
  const usual = (): MatchSetup => defaultRules(s(), host.myColor);
  function groupReset(key: RuleGroup): GroupReset {
    return {
      isDefault: () => groupIsDefault(s(), key, host.myColor),
      reset: () => {
        if (!canEdit()) return;
        resetGroup(s(), key, host.myColor);
        changed();
      },
    };
  }
  const rules: Opt[] = [
    group('Round time', '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>', [
      toggle({
        label: 'Round timer',
        hint: () => (s().horde ? 'At 0:00 zombies break in from the edge.' : 'At 0:00 blocks fall in from the edge.'),
        get: () => s().timerOn,
        set: (v) => {
          s().timerOn = v;
          changed();
        },
        offText: 'No timer: play until one robot is left.',
        under: [
          slider({
            label: 'Round length',
            min: ROUND_MIN,
            max: ROUND_MAX,
            step: ROUND_STEP,
            normal: () => usual().roundSecs,
            get: () => s().roundSecs,
            set: (v) => {
              s().roundSecs = v;
              changed();
            },
            text: clockText,
          }),
          toggle({
            // the Zombies mode's own rule (the owner's design, 8 December 2026)
            label: 'Zombie horde',
            hint: 'At 0:00 zombies break in instead of falling blocks. Their touch turns you.',
            get: () => s().horde,
            set: (v) => {
              s().horde = v;
              changed();
            },
            offText: 'Blocks fall in at 0:00.',
          }),
          slider({
            label: 'Closing in',
            relabel: () => (s().horde ? 'Zombie countdown' : 'Closing in'),
            hint: () => {
              if (s().horde) return `Survive ${CLOSE_IN[s().closeIn].secs} s of zombies, then sudden death.`;
              const pw = previewWorld();
              const [kw, kh] = keptSize(pw.w, pw.h); // (9 by 7 on Standard, 7 by 5 on Mini and Big)
              return `Blocks fall for ${CLOSE_IN[s().closeIn].secs} s, leaving ${kw}×${kh} open in the middle.`;
            },
            min: 0,
            max: CLOSE_IN.length - 1,
            normal: () => usual().closeIn,
            get: () => s().closeIn,
            set: (v) => {
              s().closeIn = v;
              changed();
            },
            text: (v) => (s().horde ? `${CLOSE_IN[v].secs} s` : CLOSE_IN[v].name),
          }),
        ],
      }),
    ], groupReset('time')),
    group('Winning', '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5.5a2.5 2.5 0 0 0 2.8 3.6M16 6h2.5a2.5 2.5 0 0 1-2.8 3.6M12 13v3.5M8.5 20h7M10 16.5h4V20h-4z"/>', [
      slider({
        label: 'Rounds to win',
        hint: 'First to win this many rounds takes the match.',
        min: 1,
        max: MAX_FIRST_TO,
        normal: () => usual().firstTo,
        get: () => s().firstTo,
        set: (v) => {
          s().firstTo = v;
          changed();
        },
        text: (v) => (v === 1 ? 'One round' : `First to ${v}`),
      }),
    ], groupReset('winning')),
    group('Lives', '<path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/>', [
      slider({
        label: 'Lives',
        hint: 'Per round. Lose one and you restart in your corner.',
        min: 1,
        max: MAX_LIVES,
        normal: () => usual().lives,
        get: () => s().lives,
        set: (v) => {
          s().lives = v;
          changed();
        },
        text: (v) => (v === 1 ? 'One life' : `${v} lives`),
      }),
      postMortem,
    ], groupReset('lives')),
    group('Arena', '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 12h18M9.5 5v7M14.5 12v7"/>', [
      slider({
        // the owner's ask and name, 19 November 2026: a percentage of the arena (it was Few to Packed)
        label: 'Brick density',
        hint: 'Share of open floor that starts as bricks. Corners stay clear.',
        min: 0,
        max: BRICK_SHARE_MAX,
        step: BRICK_SHARE_STEP,
        normal: () => usual().brickShare,
        get: () => s().brickShare,
        set: (v) => {
          s().brickShare = v;
          changed();
        },
        text: (v) => (v ? `${v}%` : 'None'),
      }),
      slider({
        // the owner's ask, 19 November 2026: how many power-ups an arena has (his name for it)
        label: 'Power-up density',
        hint: () => {
          const n = previewWorld().hidden.size; // (the arena in the picture: its own bricks, as Bricks sets them)
          return `Share of bricks hiding a power-up. This arena: ${n === 0 ? 'none' : n}.`;
        },
        min: 0,
        max: 100,
        step: ITEM_SHARE_STEP,
        normal: () => usual().itemShare,
        get: () => s().itemShare,
        set: (v) => {
          s().itemShare = v;
          changed();
        },
        text: (v) => (v ? `${v}%` : 'None'),
      }),
      toggle({
        // the owner's ask, 24 November 2026 (and the Item Drop mode's own rule)
        label: 'Item drop',
        hint: 'A robot knocked out drops its power-ups for anyone to grab.',
        get: () => s().itemDrop,
        set: (v) => {
          s().itemDrop = v;
          changed();
        },
        offText: 'Power-ups vanish with it.',
      }),
      toggle({
        label: 'Custom power-ups',
        hint: 'Pick which power-ups turn up, and how often.',
        get: () => s().itemsOn,
        set: (v) => {
          s().itemsOn = v;
          changed();
        },
        offText: 'The usual mix, with the special ones very rare.',
        // One block per power-up (the owner's asks, 19 November 2026): its picture, name and what it does, its
        // switch (none for the extra bomb and the flame: always on), and right under it, set in under the name,
        // How often while it is on. A line only between one power-up and the next, so each slider and switch
        // plainly belongs to the power-up above it.
        under: [...ITEM_NAMES, TORCH_NAME].map(([kind, name, what]) => {
          const icon = document.createElement('canvas');
          let drawnAt = 0;
          const paint = (): void => {
            const dpr = host.density();
            if (dpr === drawnAt) return;
            drawnAt = dpr;
            icon.width = icon.height = Math.round(30 * dpr); // (drawn at the size it shows, so it stays sharp)
            drawItemTile(icon.getContext('2d')!, kind, 0, 0, icon.width);
          };
          const always = ALWAYS_ON.includes(kind);
          const block = toggle({
            label: name,
            hint: what,
            icon,
            cls: 'pu',
            always: always ? 'Always on' : undefined,
            get: () => always || s().itemOn[kind],
            set: (v) => {
              s().itemOn[kind] = v;
              changed();
            },
            offText: 'Never turns up.',
            under: [
              slider({
                label: 'How often',
                min: 1, // (Off is the kind's switch, not a step: Very rare is the least)
                max: ITEM_AMOUNTS.length - 1,
                normal: () => usual().items[kind],
                get: () => s().items[kind],
                set: (v) => {
                  s().items[kind] = v;
                  changed();
                },
                text: (v) => ITEM_AMOUNTS[v].name,
              }),
            ],
          });
          return {
            el: block.el,
            refresh(): void {
              paint();
              block.refresh();
            },
          };
        }),
      }),
    ], groupReset('arena')),
    group('Start items', BOMB_ICON, [ // (the owner's name, 19 November 2026: it was Starting kit)
      toggle({
        label: 'Custom start',
        hint: 'What everyone starts each round with.',
        get: () => s().startOn,
        set: (v) => {
          s().startOn = v;
          changed();
        },
        offText: '1 bomb, 1-tile blast, normal speed.',
        under: [
          slider({ label: 'Bombs', min: 1, max: MAX_BOMBS, normal: () => usual().startBombs, get: () => s().startBombs, set: (v) => ((s().startBombs = v), changed()), text: (v) => `${v} at a time` }),
          slider({ label: 'Blast', min: START_FIRE, max: MAX_FIRE, normal: () => usual().startFire, get: () => s().startFire, set: (v) => ((s().startFire = v), changed()), text: (v) => (v === 1 ? '1 tile' : `${v} tiles`) }),
          slider({ label: 'Speed', min: 0, max: MAX_SPEED_ITEMS, normal: () => usual().startSpeed, get: () => s().startSpeed, set: (v) => ((s().startSpeed = v), changed()), text: (v) => (v === 0 ? 'Normal' : `+${v}`) }),
        ],
      }),
    ], groupReset('start')),
  ];
  const refreshRules = mount($('rules'), rules);
  infoNames($('lobbyMatch')); // names only, what each does in a pop-up (the owner's ask, 13 December 2026)
  // Blackout's Lights on: a switch over the top middle of its picture (the owner's ask, 8 and 13 December 2026)
  const lights = $<HTMLButtonElement>('lightsChip');
  for (const ev of ['pointerdown', 'touchstart'] as const) lights.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  lights.addEventListener('click', () => {
    if (!canEdit()) return;
    s().lightsOn = !s().lightsOn;
    changed();
  });
  const refreshLights = (): void => {
    lights.hidden = s().map !== 'blackout';
    const on = s().lightsOn;
    lights.setAttribute('aria-pressed', String(on));
    lights.querySelector('span')!.textContent = on ? 'Lights on' : 'Lights off';
    lights.title = on ? 'Lights on: Blackout never goes dark. Tap to turn them off.' : 'Lights off: pitch black, with flashes and flashlights. Tap to turn them on.';
  };
  $('rulesReset').addEventListener('click', () =>
    confirmFirst('Reset all settings?', `Every match setting under the map (round time, winning, lives, arena and start items) goes back to the defaults for the ${arenaOf(s()).name} arena. The map, its size and your players stay as they are.`, 'Reset all', (yes) => {
      if (!yes) return;
      host.setup = defaultRules(s(), host.myColor);
      changed();
    }),
  );

  // ------------------------------------------------------------ pages, Start, the bar
  function setPage(p: LobbyPage): void {
    page = p;
    $('pgPlayers').setAttribute('aria-selected', String(p === 'players'));
    $('pgMatch').setAttribute('aria-selected', String(p === 'match'));
    $('lobbyPlayers').hidden = p !== 'players';
    $('lobbyMatch').hidden = p !== 'match';
    // ‹ back to Players, at the top left beside the page names (the owner's ask); none on the Players page
    $('lobbyPrev').hidden = p === 'players';
    const sc = document.querySelector('#lobby .scroll');
    if (sc) sc.scrollTop = 0;
    refresh();
  }
  function turn(d: number): void {
    setPage(d < 0 ? 'players' : 'match');
  }
  $('pgPlayers').addEventListener('click', () => setPage('players'));
  $('pgMatch').addEventListener('click', () => setPage('match'));
  $('lobbyPrev').addEventListener('click', () => setPage('players'));
  $('lobbyBack').addEventListener('click', () => host.back());
  $('lobbySound').addEventListener('click', () => host.settings('sound'));
  $('lobbySettings').addEventListener('click', () => host.settings());
  // No bottom bar (the owner's ask): Start is at the end of the Match page (and under the arena), and Next › at
  // the end of the Players page, lit once you are ready. Other ways on: Ready's own Next ›, the page name, RB or E.
  $('lobbyStart').addEventListener('click', tryStart);
  // Ready first, then Next ›, like the button under the colours (the owner's ask)
  $('playersNext').addEventListener('click', () => (ready && pick === host.myColor ? setPage('match') : readyUp()));
  // a second Start right under the arena picture, close to hand (the owner's ask); the same as the one in the bar
  $('arenaStart').addEventListener('click', tryStart);
  /** The other players here who have not pressed Ready (with the robot they are showing). */
  const waiting = (): Guest[] => guests().filter((g) => !(g.ready && g.pick === g.colorId));
  /** Start the match, asking first if anyone has not pressed Ready. */
  function tryStart(): void {
    if (problem(s(), guests().length) || !canEdit() || net()?.waiting) return;
    const others = waiting();
    if (ready && !others.length) {
      host.start();
      return;
    }
    // not everyone is ready: ask rather than guess
    const go = (yes: boolean): void => {
      if (!yes) return;
      if (!ready) readyUp();
      for (const g of waiting()) guestReady(g.pad);
      host.start();
    };
    if (!others.length) {
      confirmFirst('Are you ready?', `You have not pressed Ready on the Players page. Everyone must be ready to start.`, 'Ready & Start', go); // the owner's wording: short, with no robot names
      return;
    }
    const names = [...(ready ? [] : ['You']), ...others.map((g) => `P${guestP(g)}`)];
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    confirmFirst(
      'Are you ready?',
      `${list} ${names.length === 1 && names[0] !== 'You' ? 'has' : 'have'} not pressed Ready. They play as the robots showing now.`,
      'Ready & Start',
      go,
    );
  }

  // ------------------------------------------------------------ the other players here (couch play)
  const guestOf = (pad: number): Guest | undefined => guests().find((g) => g.pad === pad);
  function join(pad: number): boolean {
    if (net()) return false; // online, everyone plays on their own screen
    if (guestOf(pad)) return true;
    if (1 + guests().length >= MAX_CPUS + 1) return false;
    // a full match: the last CPU player makes room (no note: the cards show it)
    if (total() >= MAX_CPUS + 1) s().cpus.pop();
    const free = freeFor(-1);
    const colorId = CPU_COLOURS.find((c) => free.includes(c)) ?? free[0];
    // each new player starts on a different dance from the one before, so a couch match is not all the same
    guests().push({ pad, colorId, pick: colorId, ready: false, dance: DANCES[(guests().length + 1) % DANCES.length].id });
    if (!wide() && page !== 'players') setPage('players');
    changed();
    $(`guest-${pad}`)?.scrollIntoView({ block: 'nearest' });
    return true;
  }
  function guestStep(pad: number, d: number): void {
    const g = guestOf(pad);
    if (!g) return;
    g.pick = nextColour(g.pick, d, humanColours(pad));
    if (g.pick !== g.colorId) g.ready = false;
    refresh();
  }
  /** That player's up or down: the next dance, played on their card from its start. */
  function guestDance(pad: number, d: number): void {
    const g = guestOf(pad);
    if (g) setCardDance(`g${pad}`, stepDance(g.dance, d));
  }
  /** Ready: the robot that player is showing becomes theirs. A CPU player wearing it takes the one they had. */
  function guestReady(pad: number): void {
    const g = guestOf(pad);
    if (!g || humanColours(pad).has(g.pick)) return;
    if (g.pick !== g.colorId) {
      for (const c of s().cpus) if (c.colorId === g.pick) c.colorId = g.colorId;
      swapTeams(s(), g.pick, g.colorId); // (they keep their side, and so does the CPU player, as when you change robot)
    }
    g.colorId = g.pick;
    g.ready = true;
    changed();
  }
  function guestBack(pad: number): void {
    const g = guestOf(pad);
    if (!g) return;
    if (g.ready) {
      g.ready = false;
      refresh();
    } else leave(pad);
  }
  /** A player here leaves. Nobody left to play against: a CPU player comes back. */
  function leave(pad: number): void {
    const i = guests().findIndex((g) => g.pad === pad);
    if (i < 0) return;
    guests().splice(i, 1);
    if (s().cpus.length === 0) addCpu();
    changed();
  }

  function refresh(): void {
    const shown = colorById(pick);
    $('lobbyPlayers').style.setProperty('--suit', shown.glow);
    const mine = pick === host.myColor;
    const wearer = s().cpus.findIndex((x) => x.colorId === pick);
    const G = guests().length;
    // your robot, in the colour being looked at, and the dots with who wears each colour under them
    drawBotOn($<HTMLCanvasElement>('youBot'), pick, 0.95);
    $('youBot').setAttribute('aria-label', `Your robot, in ${shown.name}${mine ? '' : ' (not yours until you press OK)'}`);
    $('youName').textContent = host.myName || botName(shown);
    // no explanations on this page (the owner's call): only a short note when Ready would swap with a CPU player
    $('youState').textContent = !mine && wearer >= 0 ? `Swaps with P${cpuP(wearer)}` : '';
    const ok = $<HTMLButtonElement>('colOk');
    // just Ready (the owner's wording): the robot's name is right above it. Once ready it becomes Next, on to
    // the Match page; a wide screen already shows that page, so there it just says it is done.
    const next = mine && ready && !wide();
    ok.disabled = mine && ready && !next;
    ok.textContent = next ? 'Next ›' : mine && ready ? '✓ Ready' : 'Ready';
    ok.setAttribute('aria-label', next ? 'Ready. Next: the Match page' : ok.textContent);
    for (const c of COLORS) {
      const b = $<HTMLButtonElement>(`dot-${c.id}`);
      const cpu = s().cpus.findIndex((x) => x.colorId === c.id);
      const guest = guests().findIndex((g) => g.colorId === c.id);
      const tag = $(`ptag-${c.id}`);
      const isMe = c.id === host.myColor;
      tag.textContent = isMe ? `P${myP()}` : guest >= 0 ? `P${guestP(guests()[guest])}` : cpu >= 0 ? `P${cpuP(cpu)}` : '';
      tag.classList.toggle('me', isMe);
      tag.classList.toggle('guest', guest >= 0);
      b.disabled = guest >= 0;
      b.classList.toggle('taken', guest >= 0);
      b.setAttribute('aria-pressed', String(c.id === pick));
      b.setAttribute(
        'aria-label',
        `${botName(c)}, ${c.name}${isMe ? `, yours (P${myP()})` : guest >= 0 ? `, P${guestP(guests()[guest])}'s` : cpu >= 0 ? `, worn by CPU ${cpu + 1} (P${cpuP(cpu)})` : ''}`,
      );
    }
    if (popMine) {
      popMine = false;
      const tag = $(`ptag-${host.myColor}`);
      tag.classList.remove('pop');
      void tag.offsetWidth; // so the animation starts again
      tag.classList.add('pop');
    }
    // (the cards only while they are on the screen: they were made again on every step of a slider on the Match page)
    if (page === 'players' || wide()) buildSlots();
    refreshAll();
    // the arena
    const a = arenaOf(s());
    const map = mapOf(s());
    $('arenaName').textContent = map.name;
    $('arenaPic').setAttribute('aria-label', `The ${map.name} map, ${a.name} size`);
    $('arenaCount').textContent = `${MAPS.indexOf(map) + 1} of ${MAPS.length}`;
    for (const b of $('arenaDots').querySelectorAll<HTMLButtonElement>('.dot')) b.setAttribute('aria-pressed', String(b.dataset.map === map.id));
    // each size bubble: its name, and its size in blocks (a grown arena shows its grown size)
    for (const b of $('sizePick').querySelectorAll<HTMLButtonElement>('button')) {
      const id = b.dataset.arena as ArenaId;
      const size = arenaSize({ ...s(), arena: id }, G);
      b.querySelector('small')!.textContent = `${size.cols} × ${size.rows}`;
      b.setAttribute('aria-pressed', String(id === a.id));
      b.setAttribute('aria-label', `${ARENAS.find((x) => x.id === id)!.name} size, ${size.cols} by ${size.rows} blocks${size.grown ? `, grown for more than ${GROW_AFTER} players` : ''}`);
    }
    if (!$('lobbyMatch').hidden || wide()) drawArena();
    // the mode bubbles: the one the rules are lit; none, and Custom beside the heading, once a rule is changed
    const mode = modeOf(s(), host.myColor);
    $('modeNow').textContent = mode === 'custom' ? 'Custom' : '';
    requestAnimationFrame(() => showLitMode(mode)); // (once the page is laid out)
    for (const b of $('modePick').querySelectorAll<HTMLButtonElement>('button')) {
      const m = MODES.find((x) => x.id === b.dataset.mode)!;
      const on = m.id === mode;
      b.setAttribute('aria-pressed', String(on));
      b.querySelector('small')!.textContent = on && m.id === 'random' && canEdit() ? 'Tap to reroll' : m.line;
      b.setAttribute('aria-label', `${m.name} mode: ${m.line}${on ? ', on' : ''}${on && m.id === 'random' && canEdit() ? '. Tap for new rules' : ''}`);
    }
    refreshRules();
    refreshLights();
    // whether Start can be pressed
    // Start at the end of the Match page, Next › at the end of the Players page (lit once you are ready;
    // not needed on a wide screen, which shows both pages)
    const go = $<HTMLButtonElement>('lobbyStart');
    const toMatch = page === 'players' && !wide();
    const nx = $<HTMLButtonElement>('playersNext');
    nx.hidden = wide();
    const done = ready && pick === host.myColor;
    nx.disabled = false;
    nx.textContent = done ? 'Next ›' : 'Ready';
    nx.setAttribute('aria-label', done ? 'Next: the Match page' : 'Ready');
    const why = problem(s(), G);
    go.disabled = !!why;
    ($('arenaStart') as HTMLButtonElement).disabled = !!why;
    const note = $('startNote');
    const late = waiting().map((g) => `P${guestP(g)}`);
    const room = net();
    note.textContent = room?.waiting
      ? 'A match is on. You play in the next one, once the host is back in the lobby.'
      : room && !room.host
        ? `${!ready ? 'Press Ready on the Players page. ' : ''}${room.hostName} sets the match and starts it.`
        : why ||
          (toMatch
            ? ''
            : !ready
              ? 'You are not ready yet: press Ready on the Players page.'
              : late.length
                ? `Waiting for ${late.join(', ')} to press Ready${room ? '' : ' (A)'}.`
                : '');
    note.classList.toggle('info', !why || !!room);
    // online, the match is the host's: shown to everyone, changed and started only by the host
    const ro = !canEdit() || !!room?.waiting;
    document.querySelector<HTMLElement>('#lobbyMatch .panel.arena')!.inert = !canEdit();
    $('rules').inert = !canEdit();
    $('allCpus').inert = !canEdit();
    $('lobbyMatch').classList.toggle('readonly', !canEdit());
    $('rulesReset').hidden = !canEdit();
    go.hidden = ro;
    ($('arenaStart') as HTMLButtonElement).hidden = ro;
  }

  // a tablet turned on its side, or a window made wider: both pages show from now on, or only one
  wideScreen.addEventListener?.('change', () => {
    if (!$('lobby').hidden) refresh();
  });

  return {
    show(p?: LobbyPage, fresh = false): void {
      if (fresh) {
        // a new visit: Ready again for every match, as every player will be online
        pick = host.myColor;
        ready = false;
        for (const g of guests()) {
          g.pick = g.colorId;
          g.ready = false;
        }
        p = p ?? 'players';
      }
      $('lobby').hidden = false;
      nameBox.hidden = true;
      previews.clear();
      $('youName').hidden = false;
      setPage(p ?? page);
      $(page === 'players' && !wide() ? 'colOk' : 'arenaStart').focus({ preventScroll: true });
    },
    hide(): void {
      $('lobby').hidden = true;
    },
    page: () => page,
    turn,
    redraw: refresh,
    isReady: () => ready && pick === host.myColor,
    setReady(r: boolean, moved: boolean): void {
      // the server's word on it (online): Ready is as it says, and your robot is the one it says if you are
      // ready or it gave you another (a colour you were only looking at is left showing)
      if (r || moved) pick = host.myColor;
      ready = r;
      refresh();
    },
    join,
    guestStep,
    guestDance,
    guestReady,
    guestBack,
    dropGuest: leave,
  };
}
