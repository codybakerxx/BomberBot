# BomberBot

A browser bomber battle game built for phones. You steer a little robot round a maze of bricks, drop bombs to blast paths open, collect power-ups and knock out the other bots. The last bot standing wins.

It is a personal project for playing with friends.

<p align="center">
  <img src="docs/screenshots/title.png" alt="The title screen: your robot waving, with two rivals and a lit bomb" width="230">
  <img src="docs/screenshots/lobby.png" alt="The lobby: your robot and colour, and the CPU players" width="230">
  <img src="docs/screenshots/lobby-match.png" alt="The lobby's Match page: the arena and the rules" width="230">
  <img src="docs/screenshots/play.png" alt="A round in progress: a blast along the top row, power-ups in the open" width="230">
</p>

## Where it stands

Open **Match › View** to switch between **Top down** (default), **First person** and **Behind**. In every view the glowing band shows who dropped a bomb. Watch the braided fuse burn down and the shell flash red just before the blast.

Try **Astra move 1** under **Match › Controls** in First person or Behind. Hold forward through bends, lean to pick the next turn, then straighten when you see the gold arrow. Pull back to turn around and run.

Newest to try there: **Lookout**, made to feel as easy as top down. Every swipe moves you at once, the camera turns with you at corners, and when you back away from a bomb it keeps watching it and lifts so you can see behind you. **Rear view button** (also under View) adds a small button that looks behind you while you hold it. Before it came **Drag to look (90° swipes)** and three called **Drag + smart**.

Working today:

- Five maps with three arena sizes and a new layout every round
- A glossy armoured robot in nine colours, drawn in code (no image files), seen from the front, back and sides as it walks
- Bombs, blasts, chain reactions and 14 power-up icons shared across all views
- Kicking bombs, and lifting and throwing them
- Touch controls made for one thumb on each side, steered with the left or the right thumb, with a swipe pad that can be matched to your own thumb
- Nine robots, one per colour, each with a name (Auric, Onyx, Fizz, Volt, Blaze, Tango, Frost, Gizmo, Vortex), and a box for your own name
- One to seven CPU players, each with its own robot and level: Beginner, Normal or Hard (eight players in all; past six the arena grows)
- A round timer (1 minute 30 unless the lobby says otherwise): when it reaches zero, blocks fall round the edge and inward for 50 seconds, leaving a 7 by 5 area in the middle to fight it out in
- A scoreboard of four heads beside the timer that counts the rounds each player has won, with a crown for whoever is in the lead
- A knock-out that burns the bot to ash while its ghost floats away, and a winner that does the victory dance they picked (Party, Spin or the Wave)
- A title screen: your robot in your colour, waving, with two rivals and a lit bomb, and a choice of Local or Online
- A lobby to set up a match: your colour, the CPU players, the arena (three sizes), and the rules: round timer and how fast the blocks close in, rounds to win the match, bricks, what everyone starts with, and how often each power-up turns up
- Settings of your own: controls, sound (volume, and a switch for each sound) and graphics
- A menu during a match that says what is going on, with Resume, Settings, Restart (the whole match again) and Leave to the lobby (those last two ask first)
- Keyboard and Xbox controller support, for playing and for every menu, with keys and buttons you can change and hints that follow what you last used
- Couch play: every extra controller can join as another player on the same screen
- Lives per round; and out of lives, play on as an angel throwing bombs in from the wall, or as a zombie in the arena
- 30 original sound effects made entirely in code, with previews, individual switches and a volume slider in Settings › Sound

- Online play with friends by room code, at https://bomberbot.bomberbot.workers.dev ([docs/ONLINE.md](docs/ONLINE.md))

See [the roadmap](docs/ROADMAP.md) for plans and design decisions.

## How to play

Be the last bot standing, and win the most rounds. Tap **Local**, set up the match in the lobby (or just tap **Start**), then blast the CPU players without getting caught in a blast yourself. The first to win the number of rounds set in the lobby wins the match.

| | Phone | Computer |
|---|---|---|
| Move | Swipe on the pad and keep your thumb down. Slide another way to turn. Lift to stop. | Arrow keys or W A S D |
| Drop a bomb | **A** | Space |
| Lift a bomb, then throw it | **B**, then **B** again (needs the glove) | Shift |
| Pause and open the menu | The three bars at the top right, then **Resume** | Escape |

Open the **Key** during a match to see what the icons mean. Power-ups are hidden under some bricks.

![Power-up icons and robot status effects](docs/screenshots/power-ups.png)

| Power-up | What it does |
|---|---|
| Bomb | One more bomb out at a time |
| Flame | Your blasts reach one tile further. They start one tile long |
| Arrows (») | You walk faster |
| Boot | Run into a bomb to kick it sliding away |
| Glove | Lift a bomb with B and throw it. A lifted bomb goes off after 3 seconds, even in your hands |
| Shield (very rare) | The next blast does not knock you out. Wears off after 30 seconds |
| Skull | A curse slows you down for 8 seconds |
| Laptop | B lets you fly a plane. A drops its bomb |
| Decoy | Two copies of your robot drop fake bombs for 15 seconds |
| Trip wire | B strings a wire across a lane. Crossing it triggers a blast |
| Bubble | Float safely for 6 seconds. You cannot drop bombs while floating |
| Overclock | Run at top speed for 4 seconds, then slow down to cool off |
| Scrambler | Reverses your controls for 6 seconds |
| Flashlight | Lights three tiles around you for 15 seconds on Blackout |

If the pad sometimes reads your swipes as the wrong direction, open **Settings › Controls** (the gear in the lobby, or Settings in the menu during a match) and move **Movement sensitivity**: Low for straight swipes, Medium (the usual), High if your quick swipes curve a lot. [How it works](docs/CONTROLS.md).

The full rules are in [docs/GAME-RULES.md](docs/GAME-RULES.md).

## Run it yourself

You need [Node.js](https://nodejs.org). Version 22 is what the game is built and tested with.

```sh
npm install      # once, to fetch the build tools
npm run build    # makes dist/index.html
```

Open `dist/index.html` in a browser. That one file is the whole game.

```sh
npm test         # run the checks
npm run check    # type-check, test and build in one go
```

More, including how to play your own build on your phone: [docs/HOW-TO.md](docs/HOW-TO.md).

## What is in this repository

```
src/
  sim.ts        the game rules: arena, movement, bombs, blasts, power-ups, who wins
  swipe.ts      the swipe pad: turns thumb movement into up, down, left or right
  bot.ts        the CPU players: how they dodge, dig, hunt and the three levels
  input.ts      keyboard, touch and game controller wiring
  bindings.ts   which keys and buttons do what, to start with
  padnav.ts     getting round the menus with a controller
  remap.ts      changing keys and buttons in Settings
  render.ts     the top-down arena and shared drawing functions
  firstperson.ts  First person and Behind cameras, input translation and WebGL drawing
  astra.ts      optional one-thumb steering and branch selection
  lookwalk.ts   90° swipes on the arena, blocks walked one way, facing the nearest enemy
  lookout.ts    the control style Lookout: when the view turns, when it waits, and its camera
  modelBatch.ts   shared WebGL drawing for robot3d.ts and bomb3d.ts
  bomb.ts       shared fuse timing and rope curves for bombArt.ts and bomb3d.ts
  items.ts      all 14 item icons
  audio.ts      Web Audio playback, mixing and the original bomb placement
  audioWorker.ts  prepares the effects in the background
  score.ts      notes, rhythms and textures for 29 effects
  synth.ts      instruments and stereo reflections
  boom.ts       the deep, smoothly fading bomb blast
  title.ts      the title screen's picture: your robot waving, two rivals, a lit bomb
  setup.ts      what the lobby and Settings choose, and saving it
  lobby.ts      the lobby
  ui.ts         the menus' controls: arrows, sliders, switches, "are you sure?"
  main.ts       ties it together: game loop, title screen, Settings, the menu during a match, the score
  page.html     the page's markup and styles
tests/          automatic checks of the rules, the swipe pad, the thumb maths and the CPU players
experiments/    simulations used to tune the controls and measure the CPU players (not part of the game)
tools/          model generation, screenshots and browser checks
docs/           the documents listed below
build.mjs       builds everything into one file
CLAUDE.md       notes for working on this project with Claude
```

## Documentation

| Document | What it covers |
|---|---|
| [docs/HOW-TO.md](docs/HOW-TO.md) | Running, building, testing, changing things, sharing the game |
| [docs/GAME-RULES.md](docs/GAME-RULES.md) | Every rule of play, with the numbers |
| [docs/CONTROLS.md](docs/CONTROLS.md) | The touch layout, how the swipe pad reads a thumb, how turning works |
| [docs/SWIPE-HISTORY.md](docs/SWIPE-HISTORY.md) | Every version of the swipe controls and the standard lean, and why each change was made |
| [docs/MATCH-MY-THUMB.md](docs/MATCH-MY-THUMB.md) | Match my thumb version 2, taken out in November 2026 (Movement sensitivity replaced it), kept for reference |
| [docs/MATCH-MY-THUMB-V1.md](docs/MATCH-MY-THUMB-V1.md) | The first version of Match my thumb, kept for reference |
| [docs/CPU-PLAYERS.md](docs/CPU-PLAYERS.md) | How the CPU players think, the three levels, and what has been measured |
| [docs/CODE-GUIDE.md](docs/CODE-GUIDE.md) | How the code is organised, file by file |
| [docs/ROADMAP.md](docs/ROADMAP.md) | What is planned, and the decisions made so far |
| [experiments/README.md](experiments/README.md) | The simulations behind the control tuning and the CPU player matches, and what they showed |

## How it is made

- TypeScript, drawn on an HTML canvas. No game engine and no image or sound files.
- The game rules are kept completely apart from drawing and input, so they can be tested without a browser and run on the server for online play.
- The game ships as one self-contained HTML file. Three.js is used only to generate the bomb profiles. Run `npm run model:bomb` after editing `tools/bomb-model.mjs`. The [code guide](docs/CODE-GUIDE.md#bombs-and-power-ups) explains how both views use them.
- Directed and playtested by codybakerxx. The code is written with Claude, Anthropic's AI.

## Credits and notes

BomberBot is inspired by the classic Bomberman games. It is an independent personal project and is not affiliated with or endorsed by Konami, which owns the Bomberman name.

All code, art and sound in this repository are original. The open-source fan remake [TommyBez/bomberman](https://github.com/TommyBez/bomberman) was studied for ideas at the very start; none of its code or art is used here.

No licence has been chosen for this repository yet.
