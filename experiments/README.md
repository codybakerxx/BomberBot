# Experiments

Simulations used to work out how the controls should behave, and one script that plays the CPU players against each other. They are **not part of the game**: nothing in `src/` uses them, and deleting this folder would change nothing a player sees.

They exist because the feel of touch controls cannot be checked from a desk. Each script replays made-up thumb movements through the real game code and counts what happens, so two versions of the controls can be compared on the same input.

**The control experiments are models, not measurements.** The "thumb" is invented: its strokes lean, scatter and bounce back by amounts chosen to be plausible. The results show which design is better and roughly by how much. They do not say what any real player will experience. Play-testing on a phone has the final word.

## Running them

```sh
npx tsx experiments/corridor-turns.ts
npx tsx experiments/stroke-reading.ts
npx tsx experiments/model-player.ts
npx tsx experiments/match-v2.ts
npx tsx experiments/cpu-matches.ts          # about fifteen minutes
npx tsx experiments/cpu-matches.ts solo
npx tsx experiments/cpu-matches.ts versus
npx tsx experiments/cpu-matches.ts alone
npx tsx experiments/cpu-matches.ts duel 60
npx tsx experiments/pilot.ts
npx tsx experiments/item-rarity.ts
npx tsx experiments/zombie-matches.ts normal
npx tsx experiments/smart-turn.ts
npx tsx experiments/look-mixes.ts finger
npx tsx experiments/look-mixes.ts rounds
npx tsx experiments/lookout.ts
npx tsx experiments/lookout.ts corners
SPEED=4 SLOPPY=1 npx tsx experiments/lookout.ts
```

The "current" columns use the live code in `src/`, so they change whenever the controls change. The "previous" columns use a frozen copy of the older logic kept in `previous-build.ts`.

The results below were recorded on 9 November 2026.

The experiments above `match-v2.ts` were run before Match my thumb version 2. Version 2 changed only how a setting is chosen, not how a single lean reads swipes, and rerunning them gives the same numbers.

The walking speed was changed later the same day (halved, then tuned +25%, +12.5% and −2.5%). `previous-build.ts` keeps the old speed, but the current rules walk at the new one, so rerunning `corridor-turns.ts` and `model-player.ts` now gives slightly different numbers. The conclusions hold, and the current build does a little better: in `model-player.ts`, 0.7%, 0.0% and 1.8% of turns wrong at leans of 0°, 20° and 35°.

## `corridor-turns.ts`: where does the robot turn?

The robot runs down a corridor from an opening at row 1 toward the next opening at row 3. Somewhere on the way, "left" is swiped and held.

| Swipe left at | Previous rule | Current rule |
|---|---|---|
| y = 1.12 to 1.43 | Back up to row 1 | Back up to row 1 |
| **y = 1.56 to 1.93** | **Back up as much as 0.93 of a tile to row 1** | On down to row 3 |
| y = 2.05 to 2.92 | On down to row 3 | On down to row 3 |

**What it showed.** The previous rule sent the robot to the *nearest* opening. For a stretch of every corridor that meant turning round and going back the way it came, which a player sees as "I swiped left and went up". The current rule only steps back while the robot is still standing on the opening's tile (within half a tile). Otherwise it carries on to the next opening.

## `stroke-reading.ts`: is one stroke read as the direction that was meant?

Thousands of single strokes, each aimed at one of the four directions and leaning clockwise by a set amount, with about 12° of random scatter and a bounce-back at the end.

Stroke from a resting thumb while the robot is already moving:

| The thumb leans | Previous pad | Current pad, no lean | Current pad, lean 15° |
|---|---|---|---|
| 0° | 0.1% wrong | 0.0% | 0.6% |
| 15° | 2.0% | 0.4% | 0.0% |
| 30° | 18.7% | 10.1% | 0.6% |
| 40° | 43.3% | 34.5% | 5.1% |

Stroke straight after touching down:

| The thumb leans | Previous pad | Current pad, no lean | Current pad, lean 15° |
|---|---|---|---|
| 0° | 0.8% wrong | 0.1% | 2.7% |
| 15° | 3.4% | 1.8% | 0.3% |
| 30° | 18.8% | 13.9% | 2.4% |
| 40° | 35.9% | 37.1% | 9.2% |

**What it showed.**

- If quick strokes lean, a pad that judges them against the screen's own axes misreads a lot of them. Leaning the pad fixes most of that.
- The standard 15° lean costs a little when the thumb does not lean at all (0.6% and 2.7% wrong instead of almost none) and gains a great deal when it does. That is why 15° was the default until November 2026, and why Match my thumb exists to replace the guess with a measurement. The default is now 5° (version 4; it was 2°, the owner's own lean, then 8°); `stroke-reading.ts` prints both, and `docs/SWIPE-HISTORY.md` has the comparison.
- Judging strokes without a bias toward the robot's current direction helps at every lean (the "no lean" column against the "previous" one).

## `model-player.ts`: the whole chain

A model player steers through an empty arena with the thumb held down. Again and again it picks a side opening near ahead and swipes for it, anywhere from 1.4 tiles before the opening to 0.3 tiles after it. A turn counts as wrong if the robot does anything other than carry straight on and then turn the way that was meant, at the opening that was meant.

| The thumb leans | Previous build | New turning rule only | New pad only | Both (current) |
|---|---|---|---|---|
| 0° | 10.6% wrong | 0.9% | 12.0% | 1.8% |
| 20° | 19.4% | 12.4% | 11.0% | 1.7% |
| 35° | 55.2% | 47.1% | 14.5% | 4.4% |

What went wrong, at a lean of 0°:

| | Turns | Doubled back | Wrong opening | Never turned |
|---|---|---|---|---|
| Previous build | 1348 | 143 | 0 | 0 |
| Current | 1054 | 4 | 12 | 3 |

**What it showed.**

- Two separate faults produced the same complaint. With a thumb that does not lean, nearly every wrong turn in the previous build was the robot doubling back, and the new turning rule alone removes them. With a thumb that leans, most wrong turns were misread strokes, and the new pad removes those. Both changes were needed.
- At small leans, what is left in the current build is mostly "wrong opening": the swipe came more than half a tile after the opening, so the robot took the next one. That is the rule working as intended. At a lean of 35° some misread strokes remain, which is the case Match my thumb is for.

## `match-v2.ts`: a lean per direction, and letting a test choose

Five model thumbs, from perfectly straight to ones whose four directions lean very differently. For each, Match my thumb is simulated 300 times (the prompted swipes are random draws, so each match comes out a little different) and every resulting setting is scored on fresh play swipes. In play, 70% of swipes are quick and lean fully; 30% are slow and lean a third as much.

The first part compares a single lean (version 1) with a lean per direction built from 3 or 4 swipes each, pulled toward the overall lean by k imaginary swipes. With swipes scattering about 16°:

| Model thumb | Standard | One lean (12 swipes) | Per direction, 3 each | Per direction, 3 each, k3 | Per direction, 4 each, k2 |
|---|---|---|---|---|---|
| Straight | 3.04% | 0.41% | 0.51% | 0.40% | 0.42% |
| Even, 30° all round | 2.33% | 1.23% | 1.61% | 1.35% | 1.30% |
| Sideways lean more | 2.70% | 2.61% | 2.90% | 2.54% | 2.72% |
| Uneven (left 40°, down 10°) | 2.82% | 2.39% | 2.04% | 2.07% | 1.79% |
| Mixed (left 35°, up −5°) | 3.34% | 3.81% | 4.03% | 3.83% | 3.67% |
| **Average** | 2.85% | 2.09% | 2.22% | 2.04% | 1.98% |

The second part adds a test round of 8 swipes that chooses between the setting before, one lean, and a lean per direction (3 each, pulled half way, as built). Ties in how many test swipes are read right are broken three ways:

| Model thumb | One lean always | Per direction always | Test, tie by average room | Test, tie by closest call | Test, tie by expected misreads |
|---|---|---|---|---|---|
| Straight | 0.44% | 0.49% | 0.74% | 0.75% | 0.71% |
| Even, 30° all round | 1.35% | 1.39% | 1.40% | 1.39% | 1.38% |
| Sideways lean more | 2.56% | 2.65% | 2.45% | 2.48% | 2.43% |
| Uneven | 2.54% | 2.00% | 2.14% | 2.16% | 2.10% |
| Mixed | 3.86% | 3.95% | 3.56% | 3.54% | 3.56% |
| **Average** | 2.15% | 2.10% | 2.06% | 2.06% | 2.04% |

**What it showed.**

- A lean per direction on its own is roughly a wash. It helps thumbs whose directions really differ ("uneven") and hurts the others, because a few swipes per direction measure less precisely than twelve averaged. Pulling each direction half way toward the overall lean removes most of that harm.
- Letting a test choose gives the best average, by a small margin, and protects the thumbs any match would make worse ("mixed"). The cost is that it sometimes keeps the standard lean when a match was slightly better ("straight").
- The three tie-breakers are within noise of each other. The game uses the closest call because it is the easiest to show on screen. (The average room was rejected for a reason the simulation does not show: moving a border only shifts room between neighbouring directions, so the average hardly changes and real settings often tie on it.)
- With less scatter (about 10°) every setting reads 99.5% or more right and the same pattern holds; the full output is printed by the script.

## `cpu-matches.ts`: do the CPU players blast themselves, and are the levels in order?

Unlike the scripts above this is a measurement, not a model: it plays whole rounds with the real CPU players (`src/bot.ts`) under the real rules, timer and falling blocks included, with no screen, and counts how each one went out. Recorded on 11 November 2026, and again with the laptop on 18 November 2026 and with its slower plane and power-ups at 60% on 19 November 2026 (the table below).

| Run | What it plays |
|---|---|
| no argument | Four of the same level, 60 rounds; then one of each of the three levels, 180 rounds |
| `versus` | Three of one level against one Beginner CPU player standing in for a slow, careless person, 80 rounds |
| `alone` | Each level alone for a whole round: does it reach the square the blocks leave open |
| `solo` | Each level alone with a player who stands still, 40 arenas of 3 minutes, with the timer off |
| `duel [N]` | One against one: Hard against each level, and Normal against Beginner, N rounds each (60), the two taking each corner in turn: who wins, how soon, and how often the first-named dropped, kicked, threw and flew |
| `WEST=1` in front of any of them | The same on the Wild West's arenas, with the railway and TNT (since 25 November 2026); robots a train hit are counted at the end |
| `ICE=1` in front of any of them | The same on Frozen Lake's ice (since 25 November 2026): robots slide, further the faster they go, bombs slide and bounce |
| `BELTS=1` in front of any of them | The same in the Factory (since 26 November 2026): four conveyor belts carry robots and bombs, and turn round after an alarm |
| `DARK=1` in front of any of them | The same on Blackout (since 27 November 2026): pitch black, CPU players see only what is lit |

A round goes on until someone wins, so these runs give up 2 minutes after the blocks stop (4 minutes 20 in, now that the timer is 1 minute 30 and the blocks take 50 seconds) and count the round as not decided.

Four of the same level:

| Level | Blasted itself | Shut in by a rival | Caught in a rival's blast | Under a block, early | Under a block, in the last 15 s of them | Won | Rounds drawn | Not decided |
|---|---|---|---|---|---|---|---|---|
| Beginner | 0.0% | 15.4% | 55.0% | 2.9% | 2.5% | 24.2% | 2 of 60 | 0 of 60 |
| Normal | 0.0% | 31.3% | 38.8% | 2.1% | 3.3% | 24.6% | 1 of 60 | 0 of 60 |
| Hard | 0.0% | 20.4% | 53.3% | 0.0% | 1.7% | 23.8% | 2 of 60 | 1 of 60 |

(28 November 2026, with overtime, the middle closing ring by ring once the blocks stop, and Beginner pressing in the square too: almost no round is left undecided, on every map; "blasted itself" 0 in every run on all five maps (`DARK=1` for Blackout) after four replays, docs/CPU-PLAYERS.md: the script now also counts a rival's bomb that went off in the last second (`RECENT`) as able to have shut a bot in. The rows before: Beginner 0.4%, 42.9%, 56 of 60 not decided; Normal 28.3%, 41.7%; Hard 26.7%, 45.4%, 6 of 60. `square-fuse.ts` now takes `LEVELS`, `SECS` and `NO_OVERTIME=1`. 26 November 2026, the evening, with the decoy and the trip wire: "blasted itself" is 0 in every run on all four maps, after the replays in docs/CPU-PLAYERS.md, and no CPU player walked into a trip wire. The script now also prints, at the end of each run, how many wires were strung, how many robots walked into one and how many decoys were picked up; it counts a robot that walked into a rival's wire as caught in a rival's blast, and one whose shield a rival's bomb took, caught half a second later in its own blast, as shut in by a rival. The row before for Hard was 26.7%, 45.4%, 22.5% won. 26 November 2026, the Factory: on every other map the CPU players play exactly as before, as every belt change is for the belts only; with `BELTS=1` "blasted itself" is 0 in every run, after five replays, docs/CPU-PLAYERS.md. 26 November 2026, the ice made more slippery: Midnight and the Wild West play exactly as before, as every change is for ice only; on Frozen Lake "blasted itself" is 0 again, and the script now also looks for a rival's bomb from where a robot dropped its own, as on ice it may have slid on since into a dead end behind it. 25 November 2026, late, after the CPU players learnt Frozen Lake's ice; "blasted itself" is 0 on all three maps, `ICE=1` and `WEST=1` too, and the script now keeps bombs that have just gone off while their flames burn, when it judges whether a robot was shut in. 25 November 2026, the evening, after try-outs stopped counting on the shield and a thrown bomb's landing counts one landing ahead of it; on the Wild West, `WEST=1`, "blasted itself" is 0 too: docs/CPU-PLAYERS.md. 24 November 2026, the plane faster and turning tighter, Hard 25.0%, 47.9%, 22.9% won, 5 of 60. The Hard row of 23 November 2026, after Hard was made more aggressive, was 20.0%, 52.5%, 21.7% won, 7 of 60 not decided; it was 32.5%, 35.0%, 16.3% won and 20 of 60 not decided.)

The other tables are in [docs/CPU-PLAYERS.md](../docs/CPU-PLAYERS.md).

**What it showed.**

- The first version checked only that a bomb left a way out. Alone, no bot ever blasted itself. Four together, about one in five went out to its own bomb (Normal 23%, Hard 20%, Extreme 25%). Replaying those matches showed every one of them standing trapped after another player's bomb had cut the route it planned. Checking, before pressing A, that no nearby player could shut the route brought "blasted itself" to zero.
- The same replays found two plain bugs: Beginner never moved at all (its pause before setting off cancelled its own plan), and a bot could park on a spot too far away to attack from and stay there. Both showed up as numbers that looked too good: a Beginner that never blasted itself because it never dropped a bomb.
- With one of each level in a round, the levels come out in order and well apart: Hard won 63% of those rounds, Normal 31%, Beginner 2%.
- "Shut in by a rival" and "blasted itself" are both a bot caught by its own blast. What separates them is in `shutIn` in the script, and it was drawn up from replays. Each time a case has landed under "blasted itself" it has been replayed. Some were the test being too narrow (a rival's bomb dropped on the same tick, one thrown onto the way out, a rival's kicked bomb setting the bot's own off early; with the laptop, a rival's bomb falling from a plane, a rival's bomb a falling block took away, and a bot whose shield kept it alive half a second into its own blast; most lately a rival's bomb thrown after the bot dropped its own, still in the air and coming down on its way out: see docs/CPU-PLAYERS.md). Two were real faults in the CPU players (standing still after a shield was used up; refusing a safe tile because a block was due on it later) and were fixed. Replay any case that lands there before believing either column.
- Before the timer, CPU players seldom finished each other off. The first timer closed the whole arena by 0:00, and about half of rounds were draws: the bots left all reached the last tile and went under the same block. Now a 5 by 5 square is left open and the round goes on in it. The blocks now start when the timer reaches 0:00 rather than a minute before. Draws are rare and most rounds are settled in the square, but at first between a sixth and a half were still going 2 minutes after the blocks stopped (Normal 32 of 60).
- Normal and Hard now press once they are in the square after 0:00 (`squareBold`). Not decided fell to 0 of 60 for Normal and 2 of 60 for Hard, and "shut in by a rival" rose (Normal 3.8% to about 20%), which is the risk they now take. Beginner pressed too from 28 November 2026 (the owner's ask), and with overtime its rounds are all settled.

- `duel` was added on 23 November 2026, after the owner watched a Hard CPU player fail to knock out a Beginner one. One against one, Hard then won 23 of 40, 7 of them before the timer ran out, and 17 were still going 2 minutes after the blocks stopped; it never kicked or threw. After the changes (docs/CPU-PLAYERS.md, The three levels) it won 59 of 60, 48 before the timer ran out, in 71 s on average, throwing about ten bombs a round. The script also counts a bomb a rival has kicked or thrown since it was dropped as moved (`rivalMoved`): one kicked away and kicked back ends where it was dropped.

What it cannot show is how they feel to play against. That needs a phone.

## `pilot.ts`: how often does a CPU player's plane get someone?

One CPU pilot of each level, handed a laptop, against one target: a robot that never looks up and walks to the next wall, one that also turns at random every half second (both in an arena with no bricks), and a Normal CPU player that dodges what it notices. It counts the share of flights that knocked the target out. Recorded on 24 November 2026 with one bomb, 6 s flights, taking off towards the middle, 3.3 tiles and about 122° a second, 60 arenas each:

| Pilot | Never looks up | Turns at random too | Normal CPU player |
|---|---|---|---|
| Beginner | 22% | 25% | 6% |
| Normal | 35% | 28% | 8% |
| Hard | 80% | 23% | 12% |

At 3 tiles and 93.75° a second (23 November 2026): Beginner 12%, 21%, 5%; Normal 33%, 33%, 5%; Hard 72%, 20%, 8%. The tighter turn lets a pilot line up on a target sooner; the CPU pilots were left as they were. With three bombs, 84° a second and 16 s (19 November 2026): Beginner 41%, 39%, 6%; Normal 67%, 58%, 17%; Hard 93%, 48%, 25%. With the first plane (4.8 tiles a second, 169° a second, 8 s), 18 November 2026: Beginner 46%, 30%, 16%; Normal 62%, 50%, 22%; Hard 83%, 58%, 24%.

The first tuning had the pilots let go whenever the rules' own sums put the rival anywhere in the blast; even Beginner then got a wandering robot in more than half its flights, and making its aim worse barely helped: three bombs with a blast a tile each way forgive a lot. They now let go only when they judge, by eye, that the bomb lands right on the rival, their feel for how far it carries off by their level's `carry`. What it cannot show is how hard the plane is for a person to fly, or how fair it feels to be bombed by one.

## `item-rarity.ts`: how many of each power-up is in an arena?

Builds 20,000 arenas with the real `createWorld` and counts what the bricks hide. It turns the chances in `ITEM_CHANCE` (the usual 60% of bricks, `ITEM_SHARE`, shared out by `ITEM_WEIGHT`) into what a player meets. Recorded again on 12 December 2026, with the bubble, the overclock and the scrambler (first on 19 November 2026, when the first eight kinds hid 14.5 bombs, 14.5 flames, 10.6 speeds and 2.5 boots and gloves an arena; 10 November 2026 before every chance was raised by a quarter: an arena then hid about 38):

| Power-up | Chance under each brick | Average in an arena | Arenas with at least one | Arenas with two or more |
|---|---|---|---|---|
| Bomb | 16.7% | 13.5 | 100% | 100% |
| Flame | 16.7% | 13.5 | 100% | 100% |
| Speed | 12.2% | 9.9 | 100% | 100% |
| Boot | 2.8% | 2.3 | 100% | 66% |
| Glove | 2.8% | 2.4 | 100% | 66% |
| Shield | 1.1% | 0.9 | 60% | 23% |
| Curse | 1.1% | 0.9 | 60% | 23% |
| Laptop | 1.1% | 1.3 | 100% | 23% |
| Decoy | 1.1% | 1.3 | 100% | 22% |
| Trip wire | 1.1% | 1.3 | 100% | 23% |
| Bubble | 1.1% | 0.9 | 59% | 22% |
| Overclock | 1.1% | 0.9 | 59% | 23% |
| Scrambler | 1.1% | 0.9 | 59% | 23% |

An arena has about 81 bricks, and about 50 hide something. This counts what is hidden, not what gets picked up: blasts destroy power-ups lying in the open, and some bricks are never broken.

## `zombie-matches.ts`: how long do the CPU players last against the horde?

The Zombies mode (8 December 2026) with four CPU players of one level on each map: a 30 s timer, then the horde for the usual 50 s countdown, then sudden death. It counts rounds won and drawn, how long a robot still in at 0:00 lasted, how many lasted the whole countdown, and robots out to their own blast once the horde was in.

```sh
npx tsx experiments/zombie-matches.ts beginner
npx tsx experiments/zombie-matches.ts normal
npx tsx experiments/zombie-matches.ts hard
```

The results (12 rounds a map) are in `docs/CPU-PLAYERS.md` › In the Zombies mode: Normal CPU players lasted about 25 s of the 50 on most maps, 15 s on Blackout, and most rounds ended with everyone turned. It measures the CPU players, not how hard the horde is for a person.

## `smart-turn.ts`: which swipes turn round in Turn as you walk (smart)?

First person's Turn as you walk (smart) (15 December 2026, the owner's ask): standing between two blocks, a swipe to the side turns round, but a very quick small swipe keeps the plain quarter turn. A made-up thumb swipes right by a length over a time, then lets go or stays down, through the real pad, input wiring and steering, with the robot standing in a corridor. Small is under 30 px along the swipe (`SMALL_SWIPE`), quick is let go within 0.1 s of the pad reading it (`QUICK_SWIPE`). Recorded 15 December 2026 (time from the thumb coming down):

| Swipe right | Let go at the end | Held down |
|---|---|---|
| 16 to 29 px, over 40 to 140 ms | quarter turn, 54 to 154 ms | round, 137 to 221 ms (waits 0.1 s after the pad reads it) |
| 32 px | round, 54 to 121 ms | round, the same |
| 40 to 60 px | round, 37 to 104 ms (as soon as it passes 30 px) | round, the same |

So a normal swipe turns round as soon as it passes 30 px, and only a short swipe held down waits (about a tenth of a second). It models a thumb; how short and quick the owner's own "very quick small swipe" is can only be found on his phone.

## `astra.ts`

`npx tsx experiments/astra.ts` replays four made-up paths from a left thumb through the pad, steering and walking code for Turn as you walk, Auto, Smart and Astra move 1. The corridor faces north. Time is in 60 Hz ticks from the first directional input. Recorded 15 December 2026.

| Path | Astra move 1 | Observation |
|---|---|---|
| Push right 40 px into an open lane from rest | Moves on tick 0 | Auto and Smart start walking on tick 14. Turn as you walk rotates in place. |
| Hold forward into a right bend two tiles away | Starts moving east on tick 48 | The other three stop at the wall. |
| Hold up, lean 34 px right for six ticks, then straighten | Turns east on tick 48 | The short request survives the return to up. |
| Pull back 54 px on tick 12 | Starts moving south on tick 12 | Auto and Smart also back up then. Astra turns the view to follow the escape. |

These are reproducible input timings. Only playing on a phone can answer whether the style feels easier.

## `look-mixes.ts`: Drag to look (90° swipes) and the three mixes with smart

Four of first person's styles (1 January 2027, the owner's ask).

`finger`: a made-up finger swipes across a 390 px wide arena in Drag to look (90° swipes). Every level swipe from 16 px in 0.06 s, or from 40 px at any speed, to 300 px ends exactly 90° round; 12 px, or 32 px taken slowly, goes back. A swipe of 90 px is settled 50 ms in when it takes 0.12 s, and 150 ms in when it takes 0.3 s, before the finger lifts. A slow drag (140 px in 0.9 s) follows the finger and goes on to 90° when let go. Steeper than about 50°, a quick one turns round.

`rounds`: a Normal CPU player's way through 40 rounds, pressed on the pad by someone going by the picture of 0.12 s before (`LATE`, in ticks). A minute of play:

| Style | The view swings | It turns in all | Nearest enemy in the picture | Went another way than meant |
|---|---|---|---|---|
| Drag to look (no drags made) | 0 | 0° | 63% | 0.0% |
| Turn as you walk (smart) | 58 | 6,117° | 39% | 16.3% |
| Drag + smart | 51 | 5,263° | 38% | 9.8% |
| Drag + smart (2 blocks) | 11 | 896° | 54% | 0.8% |
| Drag + smart (nearest enemy) | 9 | 981° | 88% | 0.1% |
| Lookout | 60 | 4,359° | 42% | 5.7% |

The last column is not a mark for Smart, Drag + smart and Lookout: their view turns the moment the robot takes a corner (or just before), and someone used to that presses for the view to come, which this made-up player does not. For the other two it is the one to watch, since there the view turns without being asked: reading a press from the picture as it was (`REACT` in firstperson.ts) brought it down from 2.3% and 2.7%. How any of them feels can only be found on a phone.

## `lookout.ts`: Lookout against top down

First person's newest style (1 January 2027; the owner's ask: as easy as the top-down game). The same bomb drills in top down and in the styles he likes best. A robot stands facing a brick in an arena with half its bricks gone, drops a bomb (two blocks' reach) and either hides in the nearest safe place and comes back to where the brick was (WATCH), or runs off to somewhere at least seven blocks away (LEAVE). A made-up player knows the way, swipes the real pad 0.3 s before each turn, and has only the picture of 0.15 s before to go by. Gone wrong, he notices 0.3 s later, lifts his thumb and swipes again.

`corners`: what a single swipe does.

| | Standing, a side moves the robot after | Down after | The view as it turns into a lane | That lane is in the picture |
|---|---|---|---|---|
| Top down | 50 ms | 50 ms | | already |
| Auto, Smart | 283 ms | 50 ms | 0° | 150 ms after |
| Drag + smart | 50 ms | 50 ms | 0° | 150 ms after |
| Drag to look (90° swipes) | 50 ms | 50 ms | 0° | 233 ms after |
| Lookout | 50 ms | 50 ms | 56° | already |

WATCH, 311 drills at the starting speed:

| | Seconds | Wrong turns a drill | The view turned | Running where it cannot see | Bomb in the picture | Blast seen |
|---|---|---|---|---|---|---|
| Top down | 2.13 | 0.00 | 0° | 0% | 100% | 100% |
| Auto, Smart | 2.24 | 0.07 | 161° | 35% | 36% | 13% |
| Drag + smart | 2.13 | 0.00 | 161° | 37% | 36% | 13% |
| Drag to look (90° swipes) | 2.13 | 0.00 | 0° | 39% | 82% | 78% |
| Lookout | 2.13 | 0.00 | 46° | 19% | 80% | 78% |

LEAVE, 139 drills: top down 2.87 s, Auto 3.39, Smart 3.60, Drag + smart 2.92, 90° swipes 2.87, Lookout 2.87; running where it cannot see 0%, 31%, 21%, 21%, 58% and 8%.

`SPEED=4 SLOPPY=1`: four speed power-ups, and swipes up to 0.12 s early or late, 20° off and of any length. Wrong turns a drill, hiding and running off: top down 0.08 and 0.09, Auto 0.15 and 0.96, Smart 0.16 and 1.06, Drag + smart 0.23 and 0.93, 90° swipes 0.08 and 0.09, Lookout 0.08 and 0.17. Auto and Smart lose most of theirs to a second swipe the same way, which they ignore until the thumb lifts. Lookout made 0.26 and 0.48 until it learned to read a quick second swipe by either picture (`BOTH_WAYS`). `SEES=0.25` is a slower player and `PREDICTS=1` one who always swipes for the picture to come: Lookout makes 0.09 and 0.38 with the first, 0.13 and 0.26 with the second.

The players are made up, and nobody gets dizzy in a script. Whether it feels as easy as top down can only be found on a phone.

## `previous-build.ts`

A frozen copy of the swipe pad and the turning rule as they were before the rework of 9 November 2026, kept only so these comparisons can be rerun. Its header lists how it differs from the current code.
