"""
Online play's awkward moments, walked through in two or three real browser windows on the server's own code: what each
page shows when the next round starts while its win animation is still playing, when a connection drops and the round,
the match or the host has moved on meanwhile, when a link to another room is tapped, when the host drags a slider. Each
of these left somebody stuck or confused until 29 December 2026.

    npm run build && npx wrangler dev          # the game and its server on this computer, in another terminal
    CHROME=/usr/bin/google-chrome python3 tools/online-check.py

URL is http://127.0.0.1:8787/ unless set. ONLY=2,5 runs those checks alone. It prints a line for each, and ends with an
error if any went wrong. Needs Python with Playwright.
"""
import asyncio, os, sys
from playwright.async_api import async_playwright

URL = os.environ.get("URL", "http://127.0.0.1:8787/")
ONLY = [int(x) for x in os.environ.get("ONLY", "").split(",") if x]
# every socket the page makes, so a check can cut its line: `cut` closes it as a network would, and holds new ones off
SHIM = """
localStorage.clear();
(() => {
  const Real = window.WebSocket;
  window.__socks = []; window.__down = false;
  const D = %d;  // each way, milliseconds
  window.WebSocket = class extends Real {
    constructor(u, p) {
      super(window.__down ? 'ws://127.0.0.1:9/' : u, p);
      window.__socks.push(this);
      let handler = null;
      const send = super.send.bind(this);
      if (D) this.send = (d) => setTimeout(() => this.readyState === 1 && send(d), D);
      Object.defineProperty(this, 'onmessage', { set: (h) => { handler = h; }, get: () => handler });
      super.addEventListener('message', (e) => D ? setTimeout(() => handler && handler(e), D) : handler && handler(e));
    }
  };
  window.__cut = () => { window.__down = true; for (const s of window.__socks) s.close(); };
  window.__back = () => { window.__down = false; };
})();
"""
STATE = """() => {
  const g = __game, vis = (id) => { const e = document.getElementById(id); return !!e && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  return { mode: g.mode, hail: g.hailing, tick: g.world.tick, over: !!g.world.over, live: g.roundLive, code: g.net ? g.net.code : null,
    host: g.net ? g.net.isHost : null, playing: g.net ? g.net.playing : null, panel: vis('result'), title: vis('result') ? document.getElementById('resultTitle').textContent : '',
    text: vis('result') ? document.getElementById('resultText').textContent : '', next: vis('again'), lobby: vis('lobby'), colour: g.net ? g.net.members.find(m => m.id === g.net.me)?.colorId : null };
}"""


class Table:
    """A few browser windows, and a room between them."""

    def __init__(self, browser, delay=0):
        self.b, self.delay, self.ctx = browser, delay, []

    async def page(self, path=""):
        c = await self.b.new_context(viewport={"width": 390, "height": 780}, has_touch=True, is_mobile=True)
        await c.route("**/*fonts*", lambda r: r.abort())
        await c.add_init_script(SHIM % self.delay)
        self.ctx.append(c)
        p = await c.new_page()
        await p.goto(URL + path)
        await p.wait_for_timeout(300)
        return p

    async def room(self, friends=1, **setup):
        h = await self.page()
        await h.click("#titleOnline")
        await h.click("#onlineMake")
        await h.wait_for_function("__game.mode === 'lobby'")
        self.code = await h.evaluate("__game.net.code")
        out = [h]
        for _ in range(friends):
            f = await self.page("?room=" + self.code)
            await f.click("#onlineJoin")
            await f.wait_for_function("__game.mode === 'lobby'")
            out.append(f)
        rules = {"cpus": [], "timerOn": False, "brickShare": 0, "itemShare": 0, "firstTo": 5, **setup}
        await h.evaluate("(r) => __game.net.send({t:'setup', setup: {...__game.setup, ...r}})", rules)
        await h.wait_for_timeout(200)
        return out

    async def start(self, *pages):
        await pages[0].evaluate("__game.net.send({t:'start'})")
        for p in pages:
            await p.wait_for_function("__game.mode === 'playing' && __game.world.tick > 5")

    async def close(self):
        for c in self.ctx:
            await c.close()


async def blast_self(p):
    """This page's robot drops a bomb and stands on it, which decides a round between two."""
    await p.keyboard.press("Space")


async def st(p):
    return await p.evaluate(STATE)


async def decided(p):
    await p.wait_for_function("!!__game.world.over", timeout=15000)


# ---------------------------------------------------------------- the checks: each gives None, or what went wrong


async def next_round_under_animation(t):
    "The next round starts while a player's win animation is still playing: they are in the new round, not behind the old panel"
    h, f = await t.room()
    await t.start(h, f)
    await blast_self(h)  # (the friend wins: ROUND WON! plays on the friend's page, and none on the host's)
    await decided(f)
    await f.wait_for_function("__game.hailing", timeout=3000)
    await h.wait_for_timeout(300)
    await h.evaluate("__game.net.send({t:'next'})")
    await f.wait_for_function("!__game.world.over && __game.world.tick > 5", timeout=5000)
    await f.wait_for_timeout(3500)
    s = await st(f)
    if s["mode"] != "playing" or s["panel"]:
        return f"the old panel ({s['title']}) came up over the new round, which cannot be played (mode {s['mode']})"


async def lobby_under_animation(t):
    "The host goes back to the lobby while the winner's animation is still playing: no panel over the lobby"
    h, f = await t.room(firstTo=1)
    await t.start(h, f)
    await blast_self(h)
    await decided(f)
    await f.wait_for_function("__game.hailing", timeout=3000)
    await h.evaluate("__game.net.send({t:'lobby'})")
    await f.wait_for_timeout(4000)
    s = await st(f)
    if s["mode"] != "lobby" or s["panel"]:
        return f"mode {s['mode']}, panel {s['title']!r} over the lobby"


async def decided_while_away(t):
    "A host whose connection drops, and the round is decided meanwhile: back, they are told, and have Next round"
    h, f = await t.room()
    await t.start(h, f)
    await blast_self(f)
    await h.evaluate("__cut()")
    await f.wait_for_function("!!__game.world.over", timeout=15000)
    await f.wait_for_timeout(500)
    await h.evaluate("__back()")
    await h.wait_for_function("__game.world.over", timeout=15000)
    await h.wait_for_timeout(4000)
    s = await st(h)
    if not s["panel"] or not s["next"]:
        return f"no result and no Next round button (mode {s['mode']}, panel {s['panel']}, next {s['next']})"


async def another_round_while_away(t):
    "A player away while the next round starts: back, they are in the new round, not behind the old result"
    h, f = await t.room()
    await t.start(h, f)
    await blast_self(f)
    await decided(h)
    await f.wait_for_timeout(4000)  # (the panel is up)
    await f.evaluate("__cut()")
    await h.wait_for_timeout(300)
    await h.evaluate("__game.net.send({t:'next'})")
    await h.wait_for_function("!__game.world.over && __game.world.tick > 30", timeout=8000)
    await f.evaluate("__back()")
    await f.wait_for_function("!__game.world.over", timeout=15000)
    await f.wait_for_timeout(1000)
    s = await st(f)
    if s["mode"] != "playing" or s["panel"]:
        return f"still behind the old result ({s['title']!r}, mode {s['mode']}): the robot cannot be moved"


async def another_match_while_away(t):
    "A player away while the match ends and another starts without them: back, they wait in the lobby"
    h, f, g = await t.room(friends=2)
    await t.start(h, f, g)
    await f.evaluate("__cut()")
    await h.wait_for_timeout(500)
    await h.evaluate("__game.net.send({t:'lobby'})")
    await h.wait_for_function("__game.mode === 'lobby'")
    await h.evaluate("__game.net.send({t:'start'})")
    await h.wait_for_function("__game.mode === 'playing' && __game.world.tick > 5")
    await f.evaluate("__back()")
    await f.wait_for_function("__socks.at(-1).readyState === 1", timeout=15000)
    await f.wait_for_timeout(1500)
    s = await st(f)
    if s["mode"] != "lobby":
        return f"left in the old round, frozen (mode {s['mode']}, tick {s['tick']})"


async def host_leaves_on_the_result(t):
    "The host leaves while the result is up: whoever hosts now gets the Next round button"
    h, f, g = await t.room(friends=2)
    await t.start(h, f, g)
    await blast_self(h)
    await blast_self(g)
    await decided(f)
    await f.wait_for_timeout(4000)
    before = await st(f)
    await h.evaluate("__game.net.leave()")
    await f.wait_for_timeout(600)
    s = await st(f)
    if before["next"] or not s["host"] or not s["next"]:
        return f"the new host has no Next round button (host {s['host']}, button {s['next']}, says {s['text']!r})"


async def link_to_another_room(t):
    "A link to another room, opened by a page still in one: it goes to the room in the link"
    h, f = await t.room()
    other = await t.page()
    await other.click("#titleOnline")
    await other.click("#onlineMake")
    await other.wait_for_function("__game.mode === 'lobby'")
    code = await other.evaluate("__game.net.code")
    await f.goto(URL + "?room=" + code)
    await f.wait_for_timeout(1500)
    s = await st(f)
    box = await f.evaluate("document.getElementById('onlineCode').value")
    if s["code"] == t.code or (s["mode"] == "title" and box != code):
        return f"it opened the old room again (room {s['code']}, asked for {code})"
    # and a reload in a room goes back to that room, whatever link once led there
    await f.click("#onlineJoin")
    await f.wait_for_function("__game.mode === 'lobby'")
    await f.reload()
    await f.wait_for_timeout(1500)
    s = await st(f)
    if s["code"] != code or s["mode"] != "lobby":
        return f"a reload lost the room (room {s['code']}, mode {s['mode']})"


async def picking_another_robot(t):
    "Ready, then looking at another robot: a friend changing something does not put the old one back"
    h, f = await t.room()
    await h.click("#colOk")
    await h.wait_for_timeout(300)
    await h.click("#colNext")
    await h.wait_for_timeout(100)
    name = await h.inner_text("#youName")
    ready = await f.evaluate("__game.net.members[0].ready")
    await h.wait_for_timeout(200)
    ready = await f.evaluate("__game.net.members[0].ready")
    await f.click("[id^='dp-next-me']")
    await h.wait_for_timeout(400)
    after = await h.inner_text("#youName")
    if after != name:
        return f"the robot went back from {name} to {after}"
    if ready:
        return "the others still saw them as ready"


async def host_drags_a_slider(t):
    "The host drags a slider: it never jumps back, the friend sees where it ends, and the line is not flooded"
    h, f = await t.room()
    await h.click("#pgMatch")
    await f.click("#pgMatch")
    await h.evaluate("""() => { window.__sent = 0; const n = __game.net, s = n.send.bind(n); n.send = (m) => { if (m.t === 'setup' || m.t === 'me') __sent++; s(m); };
      window.__fr = 0; }""")
    await f.evaluate("""() => { window.__rooms = 0; const s = __socks.at(-1); s.addEventListener('message', (e) => { if (e.data.includes('"t":"room"')) __rooms++; }); }""")
    back = await h.evaluate("""async () => {
      const r = [...document.querySelectorAll('#rules input[type=range]')].find((x) => x.getAttribute('aria-label') === 'Brick density');
      let jumps = 0, last = -1;
      for (let v = 0; v <= 100; v += 5) {   // the thumb dragged across: a step every 30 ms or so
        if (last >= 0 && Number(r.value) !== last) jumps++;
        r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); last = v;
        for (let k = 0; k < 2; k++) { await new Promise((ok) => requestAnimationFrame(ok)); if (Number(r.value) !== last) jumps++; }
      }
      await new Promise((ok) => setTimeout(ok, 800));
      return { jumps, end: Number(r.value), setup: __game.setup.brickShare };
    }""")
    seen = await f.evaluate("__game.setup.brickShare")
    rooms = await f.evaluate("__rooms")
    print(f"     (dragged across 21 steps: jumped back {back['jumps']} times; the friend's lobby drawn again {rooms} times)")
    if back["jumps"] or back["end"] != 100 or back["setup"] != 100 or seen != 100:
        return f"the slider jumped back {back['jumps']} times; it ended at {back['end']} here and {seen} at the friend's"
    if rooms > 16:
        return f"the friend's lobby was drawn again {rooms} times for one drag"


CHECKS = [next_round_under_animation, lobby_under_animation, decided_while_away, another_round_while_away, another_match_while_away,
          host_leaves_on_the_result, link_to_another_room, picking_another_robot, host_drags_a_slider]


async def main():
    bad = 0
    async with async_playwright() as p:
        chrome = os.environ.get("CHROME")
        args = ["--no-sandbox", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]
        b = await p.chromium.launch(executable_path=chrome, args=args) if chrome else await p.chromium.launch(args=args)
        for i, check in enumerate(CHECKS, 1):
            if ONLY and i not in ONLY:
                continue
            t = Table(b, 40 if check is host_drags_a_slider or check is picking_another_robot else 0)
            try:
                wrong = await asyncio.wait_for(check(t), 90)
            except Exception as e:
                wrong = f"{type(e).__name__}: {str(e).splitlines()[0][:160]}"
            await t.close()
            bad += bool(wrong)
            print(f"{'ok  ' if not wrong else 'FAIL'} {i}. {check.__doc__}" + (f"\n       {wrong}" if wrong else ""), flush=True)
        await b.close()
    sys.exit(1 if bad else 0)


asyncio.run(main())
