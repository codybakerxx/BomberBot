"""Exercise the first-person view in Chromium. Build first, then run with Python and Playwright.
CHROME can point at a local Chrome. URL=http://127.0.0.1:8787/ adds a two-page room on Wrangler.
Set CHAINS=1 to also time repeated chain reactions at 1x and 3x pixel density.
Set ASTRA=1 to play all map and size combinations with Astra move 1.
"""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

PAGE = (Path(__file__).resolve().parents[1] / "dist" / "index.html").as_uri()
MAPS = ["midnight", "western", "ice", "factory", "blackout"]
SIZES = {"compact": 13, "classic": 15, "big": 17}  # including walls
errors = []


def phone(browser, sideways=False, scale=1):
    w, h = (844, 390) if sideways else (390, 844)
    page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=scale, has_touch=True, is_mobile=True)
    page.set_default_timeout(12000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" and "frame" in msg.text.lower() else None)
    return page


def switch(page, parent):
    page.tap(parent + ' [aria-label="Next view"]')


def quick(page):
    page.locator("#menuBtn").hover()
    page.mouse.down()
    page.wait_for_selector("#quickMenu")
    page.mouse.up()


def start(page):
    page.tap("#arenaStart")
    if page.is_visible("#confirm"):
        page.tap("#confirmYes")
    page.wait_for_function("__game.mode==='playing'")


def local(browser, arena, size, grown):
    page = phone(browser, grown)
    page.add_init_script(f"""
      localStorage.setItem('matchSetup', JSON.stringify({{
        v:8, map:'{arena}', arena:'{size}', cpus:['black','pink','blue','red','orange','white','green']
          .slice(0,{7 if grown else 3}).map(colorId => ({{colorId,level:'normal'}}))
      }}));
    """)
    page.goto(PAGE)
    page.tap("#titleLocal")
    page.tap("#pgMatch")
    assert page.evaluate("!__game.prefs.firstPerson && !__game.prefs.miniMap && __game.prefs.rivalArrows")
    switch(page, "#viewOpts")
    if os.getenv("ASTRA"):
        page.tap('#viewOpts [aria-label="Next controls"]')
        assert page.evaluate("__game.prefs.fpStyle==='astra'")
        assert page.locator('#viewOpts output[aria-label="Controls"]').inner_text() == "Astra move 1"
    page.tap('#viewOpts [aria-label="Mini-map"]')
    start(page)
    page.wait_for_function("!eyes.hidden && __game.world.tick > 3")
    assert page.evaluate("[__game.setup.map, __game.world.w, __game.bots.length]") == [arena, SIZES[size] + 2 * grown, 7 if grown else 3]
    page.keyboard.down("w")
    page.wait_for_function("__game.world.players[0].x + __game.world.players[0].y > 2.15")
    page.keyboard.up("w")
    page.keyboard.press("Space")
    page.wait_for_function("__game.world.players[0].activeBombs > 0")
    page.keyboard.press("ArrowDown")
    page.wait_for_timeout(210)
    assert page.evaluate("!eyes.hidden && eyes.getContext('webgl').getError()===0 && __game.bots.length>0")
    if arena == "midnight" and size == "classic":
        quick(page)
        page.tap('#quickMenu [aria-label="More eye height"]')
        page.tap('#quickMenu [aria-label="Less field of view"]')
        assert page.evaluate("JSON.parse(localStorage.prefs).eyeHeight===105 && __game.prefs.fov===74")
        page.tap('#quickMenu [aria-label="More turn speed"]')
        switch(page, "#quickMenu")  # (Behind: the camera further back, still first person)
        page.wait_for_function("__game.prefs.chase && !eyes.hidden")
        switch(page, "#quickMenu")
        page.wait_for_function("eyes.hidden")
        switch(page, "#quickMenu")
        page.wait_for_function("!eyes.hidden && !__game.prefs.chase")
    print(arena, size, "grown landscape" if grown else "portrait", "ok", flush=True)
    page.context.close()


def controls(browser):
    """A quarter-turn pad gesture, the two action buttons and the temporary camera changes."""
    page = phone(browser)
    # These gestures always exercise Turn as you walk (auto).
    # (Chrome now and then forgets what a page opened as a file has saved when it is reloaded: window.name does not)
    page.add_init_script("if (!localStorage.prefs) localStorage.prefs=window.name || JSON.stringify({fpStyle:'auto'});")
    page.goto(PAGE)
    page.tap("#titleLocal")
    page.tap("#pgMatch")
    switch(page, "#viewOpts")
    page.evaluate("window.name = localStorage.prefs")
    page.reload()
    page.tap("#titleLocal")
    page.tap("#pgMatch")
    assert page.evaluate("__game.prefs.firstPerson")
    start(page)
    page.wait_for_function("!eyes.hidden")
    page.evaluate("""() => {
      const gl = eyes.getContext('webgl'), prog = gl.getParameter(gl.CURRENT_PROGRAM);
      window.uniform = key => gl.getUniform(prog,gl.getUniformLocation(prog,key));
      window.bot = __game.world.players[0];
      bot.safeTicks = 900;
      window.origin = uniform('axes');
    }""")
    cdp = page.context.new_cdp_session(page)
    r = page.locator("#dzone").bounding_box()
    x, y = r["x"] + r["width"]/2, r["y"] + r["height"]/2

    def touch(event, dx=0, dy=0):
        points = [] if event == "touchEnd" else [{"x": x+dx, "y": y+dy}]
        cdp.send("Input.dispatchTouchEvent", {"type": event, "touchPoints": points})

    touch("touchStart")
    # Release as the turn starts. Holding a side through the turn starts walking.
    touch("touchMove", 64)
    page.wait_for_function("Math.abs(uniform('axes')[0]-origin[0]) + Math.abs(uniform('axes')[1]-origin[1]) > 0.01")
    touch("touchEnd")
    page.wait_for_function("Math.abs(uniform('axes')[0]+origin[1])<0.001 && Math.abs(uniform('axes')[1]-origin[0])<0.001")
    assert page.evaluate("bot.x===1 && bot.y===1")
    page.keyboard.press("ArrowLeft", delay=42)
    page.wait_for_function("Math.abs(uniform('axes')[0]-origin[0])<0.001 && Math.abs(uniform('axes')[1]-origin[1])<0.001")
    touch("touchStart")
    touch("touchMove", 0, -65)
    page.wait_for_function("bot.x+bot.y>2.1")
    touch("touchEnd")
    page.evaluate("bot.canGrab=true")
    page.tap("#btnA")
    page.wait_for_function("bot.activeBombs>0")
    page.tap("#btnB")
    page.wait_for_function("bot.carrying>0")
    # Auto backs up on a single Down. A second fresh press turns the camera round.
    page.keyboard.press("ArrowDown", delay=42)
    page.wait_for_timeout(42)
    page.keyboard.press("ArrowDown", delay=42)
    page.wait_for_function("Math.abs(uniform('axes')[0]+origin[0])<0.001 && Math.abs(uniform('axes')[1]+origin[1])<0.001")
    page.tap("#btnB")
    page.wait_for_function("!bot.carrying")
    assert page.evaluate("""() => {
      const b=__game.world.bombs.find(b=>b.owner===0);
      return b && b.flyDir===(origin[1]>0.5 ? 3 : 1);
    }""")
    page.evaluate("bot.laptop=true")
    page.tap("#btnB")
    page.wait_for_function("bot.flying && eyes.hidden")
    page.tap("#btnB")
    page.wait_for_function("!bot.flying && !eyes.hidden")
    page.evaluate("bot.bubbleTicks=100")
    page.wait_for_function("uniform('eye')[2]>3")
    page.evaluate("bot.bubbleTicks=1")
    page.wait_for_function("uniform('eye')[2]<1.1")
    page.evaluate("bot.alive=false; bot.lives=0; bot.angel=true; bot.angelFrom=__game.world.tick; bot.angelS=3")
    # The camera is kept just inside the outer wall, even on the angel's ring.
    page.wait_for_function("uniform('eye')[2]>2 && uniform('eye')[0]===3 && uniform('eye')[1]===0.5")
    page.evaluate("bot.angel=false")
    page.wait_for_function("uniform('eye')[0]!==3 && uniform('eye')[1]>0")
    page.evaluate("bot.alive=true; bot.zombie=true; bot.x=1; bot.y=1")
    page.wait_for_function("uniform('eye')[0]===1 && uniform('eye')[1]===1")
    assert page.evaluate("!eyes.hidden")
    page.context.close()
    print("touch, throw, plane, bubble, angel, spectator and zombie ok", flush=True)


# A finger for the tests below, made inside the page so that its swipes keep their speed however slowly this browser draws.
FINGER = """() => {
  const spots = {arena: 'look', pad: 'dzone'}, ids = {arena: 71, pad: 72}, at = {};
  const fire = (who, type, x, y) => document.getElementById(spots[who]).dispatchEvent(new PointerEvent('pointer' + type,
    {pointerId: ids[who], isPrimary: who === 'pad', clientX: x, clientY: y, bubbles: true, cancelable: true, pointerType: 'touch'}));
  window.lift = (who) => { if (at[who]) { fire(who, 'up', ...at[who]); delete at[who]; } };
  window.swipe = ([who, dx, dy, ms, stay]) => new Promise((done) => {
    const r = document.getElementById(spots[who]).getBoundingClientRect();
    if (!at[who]) { at[who] = [r.left + r.width / 2, r.top + r.height / 2]; fire(who, 'down', ...at[who]); }
    const [x, y] = at[who], t0 = performance.now();
    const timer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms), e = 0.5 - 0.5 * Math.cos(Math.PI * k);
      at[who] = [x + dx * e, y + dy * e];
      fire(who, 'move', ...at[who]);
      if (k < 1) return;
      clearInterval(timer);
      if (!stay) window.lift(who);
      done();
    }, 8);
  });
  const gl = eyes.getContext('webgl'), prog = gl.getParameter(gl.CURRENT_PROGRAM);
  window.looks = () => { const a = gl.getUniform(prog, gl.getUniformLocation(prog, 'axes')); return (Math.round(Math.atan2(a[1], a[0]) * 180 / Math.PI) + 360) % 360; };
  window.bot = __game.world.players[0];
  const w = __game.world;  // an open floor, and the CPU players stand still
  __game.bots.length = w.items.length = 0;
  for (let i = 0; i < w.tiles.length; i++) if (w.tiles[i] === 2) w.tiles[i] = 0;
  w.players.forEach((p, i) => Object.assign(p, {x: [7, 1, 13, 13][i], y: [7, 1, 1, 11][i]}));
}"""


def mixes(browser):
    """Drag to look (90° swipes) and its three mixes with Turn as you walk (smart), in Behind: a finger on the arena and
    a thumb on the pad."""
    for style in ["look90", "looksmart", "lookblocks", "lookrival"]:
        page = phone(browser)
        page.add_init_script(f"localStorage.prefs=JSON.stringify({{firstPerson:true,chase:true,fpStyle:'{style}'}});"
                             "localStorage.matchSetup=JSON.stringify({v:8,arena:'classic',map:'midnight',timerOn:false});")
        page.goto(PAGE)
        page.tap("#titleLocal")
        page.tap("#pgMatch")
        start(page)
        page.wait_for_function("!eyes.hidden && __game.world.tick > 3")
        page.evaluate(FINGER)
        swipe = lambda *a: page.evaluate("swipe", list(a))
        looks = lambda way: page.wait_for_function(f"Math.abs((looks() - {way % 360} + 540) % 360 - 180) <= 2")
        # (setting off the way the match began: whichever lane was clear)
        if style == "lookrival":
            page.evaluate("Object.assign(__game.world.players[1], {x: 7, y: 3})")
            looks(0)
        first = page.evaluate("Math.round(looks() / 90) * 90")
        if style == "look90":
            swipe("arena", 90, 5, 90)
            looks(first + 90)
            swipe("arena", -300, 9, 160)
            looks(first)
            swipe("arena", 4, 90, 110)
            looks(first + 180)
            swipe("arena", 60, 0, 700, True)
            page.wait_for_timeout(900)
            assert 15 < (page.evaluate("looks()") - first - 180) % 360 < 40, "a finger held still keeps its look"
            page.evaluate("lift('arena')")
            looks(first + 270)
        else:
            page.evaluate("window.from = [bot.x, bot.y]; window.went = () => Math.abs(bot.x - from[0]) + Math.abs(bot.y - from[1])")
            swipe("pad", -50, 0, 90, True)
            page.wait_for_function("went() > 0.8")
            if style == "looksmart":
                looks(first - 90)
            else:
                assert page.evaluate("looks()") == first % 360, "the view waits"
            page.wait_for_function("!bot.moving")  # (up against the outer wall)
            page.evaluate("lift('pad')")
            if style == "lookblocks":
                looks(first - 90)
            if style == "lookrival":
                page.evaluate("Object.assign(__game.world.players[1], {x: 7, y: bot.y})")
                looks(90)
            # the view is yours while a finger is on the arena
            now = page.evaluate("Math.round(looks() / 90) * 90")
            swipe("arena", 65, 0, 500, True)
            page.wait_for_timeout(1500)
            assert 15 < (page.evaluate("looks()") - now) % 360 < 45
            page.evaluate("lift('arena')")
            looks(now)
        assert page.evaluate("!eyes.hidden && eyes.getContext('webgl').getError() === 0")
        page.context.close()
    print("Drag to look (90° swipes) and its three mixes ok", flush=True)


def lookout(browser):
    """Lookout in Behind, with a thumb on the pad: backing off from a bomb, hiding, the same way again, between two
    blocks. Then the rear view button, its key, and its switch."""
    def room(style, **prefs):
        page = phone(browser)
        page.add_init_script(f"localStorage.prefs=JSON.stringify({json.dumps({'firstPerson': True, 'chase': True, 'fpStyle': style, **prefs})});"
                             "localStorage.matchSetup=JSON.stringify({v:8,arena:'classic',map:'midnight',timerOn:false});")
        page.goto(PAGE)
        page.tap("#titleLocal")
        page.tap("#pgMatch")
        return page

    def into(page, brick=False):
        start(page)
        page.wait_for_function("!eyes.hidden && __game.world.tick > 3")
        page.evaluate(FINGER)
        # looking north up a lane, a brick in front of him, and with `brick` one on either side
        page.evaluate("""(sides) => {
          const w = __game.world, set = (x, y) => w.tiles[y * w.w + x] = 2;
          set(7, 2); if (sides) { set(6, 3); set(8, 3); }
          Object.assign(bot, {x: 7, y: 3, fire: 1});
          window.up = () => { const gl = eyes.getContext('webgl'), p = gl.getParameter(gl.CURRENT_PROGRAM); return gl.getUniform(p, gl.getUniformLocation(p, 'eye'))[2]; };
        }""", brick)
        for _ in range(3):
            page.wait_for_timeout(700)
            if page.evaluate("looks()") in (0, 1, 359):
                break
            page.keyboard.press("e")

    page = room("lookout")
    into(page)
    swipe = lambda *a: page.evaluate("swipe", list(a))
    looks = lambda way: page.wait_for_function(f"Math.abs((looks() - {way % 360} + 540) % 360 - 180) <= 2")
    assert page.evaluate("rearBtn.hidden"), "no rear view button until it is switched on"
    low = page.evaluate("up()")
    page.evaluate("bot.safeTicks = 9000")  # (this browser may be slow: nobody is to be caught by the bomb)
    page.keyboard.press("Space")
    page.wait_for_function("__game.world.bombs.length")
    page.evaluate("__game.world.bombs[0].fuse = 900")
    swipe("pad", 0, 50, 90, True)
    page.wait_for_function("bot.y > 4.6")
    swipe("pad", -50, 0, 90, True)
    page.wait_for_function("bot.x < 6.2")
    page.evaluate("lift('pad')")
    page.wait_for_function(f"up() > {low + 1.8}")
    looks(0)
    page.evaluate("__game.world.bombs[0].fuse = 1")
    page.wait_for_function("!__game.world.bombs.length && !__game.world.flames.length")
    page.wait_for_timeout(500)
    looks(0)
    swipe("pad", 50, 0, 90, True)
    page.wait_for_function("bot.x > 6.6")
    swipe("pad", 0, -50, 90, True)
    page.wait_for_function("bot.y < 3.4 && bot.x === 7")
    page.evaluate("lift('pad')")
    page.wait_for_function(f"up() < {low + 0.15}")
    # the same way again: round to face it, and he runs on
    page.evaluate("Object.assign(bot, {x: 7, y: 3})")
    page.evaluate("async () => { await swipe(['pad', 0, 50, 90]); await new Promise(r => setTimeout(r, 60)); await swipe(['pad', 0, 50, 90, true]); }")
    looks(180)
    page.wait_for_function("bot.y > 5 && bot.heading === 2")
    page.evaluate("lift('pad')")
    swipe("arena", 90, 4, 90)  # a quick swipe on the arena turns 90°
    looks(270)
    assert page.evaluate("!eyes.hidden && eyes.getContext('webgl').getError() === 0")
    page.context.close()

    page = room("lookout")
    into(page, brick=True)
    swipe = lambda *a: page.evaluate("swipe", list(a))
    looks = lambda way: page.wait_for_function(f"Math.abs((looks() - {way % 360} + 540) % 360 - 180) <= 2")
    swipe("pad", -50, 0, 90, True)  # between two blocks, a side spins him round and he runs
    page.wait_for_function("bot.y > 4 && bot.heading === 2")
    looks(180)
    page.context.close()

    # the rear view button, in another style too: switched on under View, held, tapped, and by its key
    page = room("auto")
    page.tap('#viewOpts [aria-label="Rear view button"]')
    assert page.evaluate("JSON.parse(localStorage.prefs).rearView === true")
    into(page)
    swipe = lambda *a: page.evaluate("swipe", list(a))
    looks = lambda way: page.wait_for_function(f"Math.abs((looks() - {way % 360} + 540) % 360 - 180) <= 2")
    box = page.locator("#rearBtn").bounding_box()
    arena = page.locator("#look").bounding_box()
    assert 40 <= box["width"] <= 48 and box["x"] + box["width"] <= arena["x"] + arena["width"] and box["y"] + box["height"] <= arena["y"] + arena["height"]
    swipe("pad", 0, 50, 90, True)
    page.wait_for_function("bot.moving && bot.heading === 2")
    hold = "(type) => rearBtn.dispatchEvent(new PointerEvent(type, {pointerId: 90, bubbles: true, cancelable: true, pointerType: 'touch'}))"
    page.evaluate(hold, "pointerdown")
    looks(180)
    page.wait_for_timeout(900)
    assert page.evaluate("bot.heading === 2 && rearBtn.classList.contains('on')"), "he goes on as he was"
    looks(180)
    page.evaluate(hold, "pointerup")
    looks(0)
    page.evaluate("lift('pad')")
    page.evaluate(hold, "pointerdown")
    page.evaluate(hold, "pointerup")
    looks(180)  # (a quick tap is a glance)
    looks(0)
    page.keyboard.down("r")
    page.wait_for_timeout(900)
    looks(180)
    page.keyboard.up("r")
    looks(0)
    page.tap("#menuBtn")
    page.wait_for_selector("#pause")
    page.wait_for_function("rearBtn.hidden")
    page.context.close()
    print("Lookout and the rear view button ok", flush=True)


def chains(browser, scale):
    """Lay out nine bombs on open lanes. Only the centre fuse starts short. The game handles the rest."""
    page = phone(browser, scale=scale)
    page.add_init_script("localStorage.matchSetup=JSON.stringify({v:8,arena:'big',map:'midnight'});")
    page.goto(PAGE)
    page.tap("#titleLocal")
    page.tap("#pgMatch")
    switch(page, "#viewOpts")
    start(page)
    page.wait_for_function("!eyes.hidden")
    page.keyboard.press("Space")
    page.wait_for_function("__game.world.players[0].activeBombs > 0")
    result = page.evaluate("""() => new Promise((done, fail) => {
      const w = __game.world, bomb = w.bombs.find(b => !b.owner);
      for (const p of w.players) Object.assign(p, {safeTicks: 6000, bombsMax: 0, activeBombs: 0});
      w.bombs.length = 0;
      for (let i=0; i<w.tiles.length; i++) if (w.tiles[i]===2) w.tiles[i]=0;
      Object.assign(w.players[0], {x:5,y:5});
      const gl = eyes.getContext('webgl'), draw = gl.drawArrays.bind(gl);
      let calls=0, peak=0, maxCalls=0, frames=0, elapsed=0, runs=0, last=0, start=w.tick;
      const ext=gl.getExtension('ANGLE_instanced_arrays');
      // The robot and bomb programs each batch every instance, regardless of count.
      const programs=new Set();
      let modelCalls=0, maxModelCalls=0, repeatedDraw=false;
      if (ext) {
        const models=ext.drawElementsInstancedANGLE.bind(ext);
        const use=gl.useProgram.bind(gl);
        let program=gl.getParameter(gl.CURRENT_PROGRAM);
        gl.useProgram=p=>{ program=p; use(p); };
        ext.drawElementsInstancedANGLE=(...args)=>{
          if (programs.has(program)) repeatedDraw=true;
          programs.add(program);
          modelCalls++;
          return models(...args);
        };
      }
      gl.drawArrays = (...args) => { calls++; return draw(...args); };
      function loop(t) {
        if (eyes.hidden || w.tick-start > 1200) return fail(Error('Chain test stalled or left WebGL'));
        if (last) { frames++; elapsed+=t-last; maxCalls=Math.max(maxCalls,calls); }
        maxModelCalls=Math.max(maxModelCalls,modelCalls);
        programs.clear(); modelCalls=calls=0;
        peak=Math.max(peak,w.flames.length);
        last=w.flames.length ? t : 0;
        if (w.tick-start>30 && !w.flames.length && !w.bombs.length) {
          if (++runs>6) return done({fps:Math.round(10000*frames/elapsed)/10,frames,peak,maxCalls,maxModelCalls,
            repeatedDraw,instanced:!!ext,pixels:[eyes.width,eyes.height],error:gl.getError()});
          for (const x of [3,7,11]) for (const y of [3,7,11]) {
            const owner=w.bombs.length%w.players.length;
            w.players[owner].activeBombs++;
            w.bombs.push({...bomb,x,y,cx:x,cy:y,owner,id:w.nextBombId++,range:6,fuse:x===7&&y===7?6:155});
          }
        }
        requestAnimationFrame(loop);
      }
      requestAnimationFrame(loop);
    })""")
    print("chain reactions", scale, result, flush=True)
    assert not result["repeatedDraw"] and result["maxModelCalls"] <= 2
    if result["instanced"]:
        assert result["maxModelCalls"] >= 1
    assert result["peak"] >= 60 and result["frames"] > 0 and 0 < result["maxCalls"] <= 3 and result["error"] == 0
    page.context.close()


def fallback(browser):
    page = phone(browser)
    page.add_init_script("""const gc = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(t,...args) {return t.startsWith('webgl') ? null : gc.call(this,t,...args)};""")
    page.goto(PAGE)
    page.tap("#titleLocal")
    page.tap("#pgMatch")
    switch(page, "#viewOpts")
    start(page)
    page.wait_for_function("eyes.hidden && !__game.prefs.firstPerson && playTip.textContent.includes('WebGL')")
    page.keyboard.down("ArrowRight")
    page.wait_for_function("__game.world.players[0].x>1.1")
    page.context.close()
    print("WebGL fallback ok", flush=True)


def taken(browser):
    """The browser takes the picture away (iOS, the app in the background) just before a frame is drawn, and gives it
    back: the setting stays on, and first person comes back. It switched itself off for good until 29 December 2026."""
    page = phone(browser)
    page.add_init_script("""
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (t, ...a) { const x = get.call(this, t, ...a); if (t.startsWith('webgl') && x) window.__gl = x; return x; };
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (f) => raf((t) => {
        if (window.__take) { window.__take = false; (window.__ext = window.__gl.getExtension('WEBGL_lose_context')).loseContext(); }
        f(t);
      });""")
    page.goto(PAGE)
    page.tap("#titleLocal")
    page.tap("#pgMatch")
    switch(page, "#viewOpts")
    start(page)
    page.wait_for_function("!eyes.hidden")
    page.wait_for_timeout(300)
    page.evaluate("window.__take = true")
    page.wait_for_function("eyes.hidden && __gl.isContextLost()")
    page.wait_for_timeout(200)
    assert page.evaluate("__game.prefs.firstPerson")
    page.evaluate("__ext.restoreContext()")
    page.wait_for_function("!eyes.hidden")
    page.context.close()
    print("picture taken away and given back ok", flush=True)


def online(browser, url):
    host, guest = phone(browser), phone(browser, True)
    host.goto(url)
    host.tap("#titleOnline")
    host.tap("#onlineMake")
    host.wait_for_selector("#lobby")
    code = host.evaluate("__game.net.code")
    guest.goto(url + "?room=" + code)
    guest.tap("#onlineJoin")
    guest.wait_for_selector("#lobby")
    guest.tap("#pgMatch")
    switch(guest, "#viewOpts")
    switch(guest, "#viewOpts")  # (Behind, with the controls last in the list: Lookout)
    guest.tap('#viewOpts [aria-label="Previous controls"]')
    assert guest.evaluate("__game.prefs.chase && __game.prefs.fpStyle === 'lookout'")
    assert not host.evaluate("__game.prefs.firstPerson")
    host.evaluate("__game.net.send({t:'start'})")
    guest.wait_for_function("__game.mode==='playing' && !eyes.hidden")
    host.wait_for_function("__game.mode==='playing' && eyes.hidden")
    guest.keyboard.down("ArrowUp")
    guest.wait_for_function("__game.view.players[1].moving")
    guest.keyboard.up("ArrowUp")
    guest.keyboard.press("a")
    guest.keyboard.press("Space")
    host.wait_for_function("__game.world.players[1].activeBombs > 0")
    quick(host)
    switch(host, "#quickMenu")
    host.wait_for_function("!eyes.hidden")
    for page in [host, guest]:
        page.wait_for_function("__game.net.stats().checks >= 9")
        stats = page.evaluate("__game.net.stats()")
        print("room", stats, flush=True)
        assert stats["synced"] and stats["misses"] == 0
        assert page.evaluate("!eyes.hidden")
    host.context.close()
    guest.context.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
        for grown in [False, True]:
            for arena in MAPS:
                for size in SIZES:
                    local(b, arena, size, grown)
        controls(b)
        mixes(b)
        lookout(b)
        fallback(b)
        taken(b)
        if os.getenv("CHAINS"):
            for scale in [1, 3]:
                chains(b, scale)
        if os.getenv("URL"):
            online(b, os.environ["URL"])
        b.close()
    assert not errors, errors
