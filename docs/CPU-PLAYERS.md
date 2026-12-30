# CPU players

The three other bots in a round are played by the computer. This explains how they think, how the three levels differ, and what has been measured about them. The code is `src/bot.ts`.

- [What they are](#what-they-are)
- [How one thinks](#how-one-thinks)
- [How they avoid their own bombs](#how-they-avoid-their-own-bombs)
- [How they go after players](#how-they-go-after-players)
- [The shield and the curse](#the-shield-and-the-curse)
- [The falling blocks](#the-falling-blocks)
- [The three levels](#the-three-levels)
- [What has been measured](#what-has-been-measured)
- [What is not known yet](#what-is-not-known-yet)
- [Changing them](#changing-them)

## What they are

A CPU player is handed the world and gives back exactly what your controls give: a direction, and whether A and B are pressed, sixty times a second. It moves by the same rules as you, at the same speed, with the same bombs. It cannot see under bricks and has no powers a player lacks.

You choose the level in the menu, under **CPU players**: Beginner, Normal or Hard. Normal is the default. The choice is remembered on the device, and changing it in the middle of a paused round takes effect at once.

## How one thinks

```mermaid
flowchart TD
  A["Work out the danger map:<br>when will each tile be blasted?"] --> B{"Is my own tile<br>going to be blasted?"}
  B -- yes --> C["Flee: take the quickest route to a tile<br>that will not be, timed to miss every blast"]
  B -- no --> D{"A player in my blast line,<br>or one I could trap?"}
  D -- yes --> E["Check the bomb is safe for me"]
  D -- no --> F["Pick a goal and walk there:<br>a power-up, bricks to blast, or a player"]
  F --> G{"Arrived at bricks?"}
  G -- yes --> E
  E -- safe --> H["Press A and leave by the route just checked"]
  E -- not safe --> F
```

**The danger map** is the heart of it. For every tile it holds when a blast will be there and for how long. It is built from every bomb on the floor, and it follows the rules exactly: bricks stop a blast unless an earlier blast will have burnt them away, a bomb caught in a blast goes off early and sets off the next, a kicked bomb is followed to where it will stop, a thrown bomb to where it will land, and a bomb falling from a plane to where it will land (with the same sums as the rules: `dropLanding`).

**Walking** uses that map with timing. A route is only taken if every tile on it is clear while the bot is on it, with a little time to spare. That lets a bot run through a lane that will be blasted later, or wait out a blast and cross after it.

## How they avoid their own bombs

Before any level presses A, three things must all be true. If one fails, it does not drop the bomb.

1. **There is a way out.** With the new bomb added to the danger map, there must be a tile it can reach in time that will not be blasted.
2. **Nobody can shut that way out.** It looks at each player close by who has a bomb to drop. If that player could get onto the escape route before it does, or could cut the route by dropping a bomb where they stand, the route does not count and it tries another. Lower levels only watch players near them; Hard watches everyone.
3. **The move works when played forward.** It copies the whole world, presses A in the copy, walks the escape route with the real rules, and checks it is still alive when the bomb has gone off.

The first version only did steps 1 and 3. Alone, that was enough: no bot ever blasted itself. With four bots in the arena, about one in five went out to its own bomb. Replaying those matches showed the same thing every time: the escape route was fine when the bomb was dropped, and then another player dropped a bomb on it. Step 2 was added for that.

A bot can still be caught by its own bomb when another player traps it after the bomb is down. That is the other player's doing, and it is a tactic Hard uses on purpose.

When a bot is boxed in with no route out, Normal and Hard will kick a bomb out of the way if they have the boot, and Hard will lift one and throw it clear if it has the glove. Each of these is also played forward on a copy first.

## How they go after players

- **Bombing a player in line.** If a player is in its blast line and close enough, it drops a bomb (after the safety checks). How close, and how often it takes the chance, depends on the level.
- **Hunting.** Spots it could bomb a player from are goals, alongside power-ups and bricks. Higher levels weigh them more, so they come looking for you sooner.
- **Traps (Hard).** It works out whether one bomb would leave a player no way out at all, always takes that shot, and looks for nearby spots where it would be true.
- **Bombs that work together (Hard, `combos`).** Running from a blast, it checks each tile it crosses: would a bomb dropped here leave a player no way out? Often it would, because the blast it is running from sets the new bomb off early, chained, long before its own fuse. And when a player is already in a blast's way, it looks for the bomb that closes that player's last way out (on the way out, or covering where it leads), not only bombs that reach the player.
- **Kicking bombs at players (Hard).** With the boot, a bomb lying next to it with a player further down the lane gets kicked at them, also on the run, and the spot behind such a bomb is a goal worth walking to while there is time. A player down an open lane beyond its blast's reach gets a bomb dropped, stepped back from and kicked down the lane at them (`dropKick`).
- **Throwing bombs at players (Hard, `throwAttack`).** With the glove, it drops a bomb, lifts it and throws it three tiles, over blocks and bricks: where the throw would leave a player no way out, or onto a player a bomb where it stands would not reach.
- **Hunting before shopping (Hard, `kitSense`, `tunnel`).** A power-up it already has plenty of is worth little, one it cannot use any more nothing; the boot, the glove and the laptop are worth more than another bomb. A spot to blast bricks from counts for more the nearer it is to a player, counting the way through bricks, so it bores a way through to you.
- **Not being trapped (Hard).** If a nearby player could box it in with one bomb, it moves somewhere that is not true before doing anything else.

## The shield and the curse

- **Every level wants a shield** and will walk to one, about as keenly as to any other power-up.
- **Holding a shield changes nothing about how careful they are.** They dodge blasts and check their bombs exactly as before. The shield is there for the blast they did not see coming. When a move is played forward on a copy of the world, a move that only works because the shield takes a blast counts as failing (`playOut`, since 25 November 2026: before that it counted as survived, and on the Wild West a Hard kicked and bombed itself into a corner that only its shield made look safe; the shield took the first blast and the second outlasted the half second).
- **Once a shield has taken a blast**, they know blasts do no harm for the next half second and use it to walk out through the flames. Before that was added, a bot stood still in a chain reaction and was caught by the second bomb.
- **No level goes looking for a curse.** Normal and Hard also treat one lying on the floor as something to walk round, when there is another way. If the only way to anything worth doing is through it, or the only way out of a blast, they go through. Beginner does not look.
- Hard does not count a curse as a power-up worth sparing when it blasts bricks.
- **The scrambler is treated like the curse** (12 December 2026, `shunned`): no level goes looking for one, Normal and Hard walk round one, and Hard does not spare one when it blasts bricks.
- **Scrambled, they turn their own presses round** (`botInput`): they plan in a world where their directions are as usual and then press the opposite way, so a scrambled CPU player still walks where it means to. Played forward on a copy of the world (`seenCopy`), they see themselves unscrambled, as that is how their presses come out.
- **The overclock is a speed power-up to them** (`itemWorth`: 1.8; a Hard already at top speed, `kitSense`, 0.6). They plan their way at the speed they have when they set off, so the overclock's cool-down, when it slows down partway, could mistime a flee in a rare case; none showed in the runs.

## The falling blocks

When the timer reaches 0:00 blocks fall round the edge and inward for 50 seconds (see [GAME-RULES.md](GAME-RULES.md)). The order is fixed and the same every round, so a person can learn it, and the CPU players know it.

- **A tile a block will land on is treated like a blast that never ends.** It goes into the danger map from just before the block lands. Each level looks a different distance ahead (`blockSight`): Beginner only as far as the blocks it can see falling, Hard eight seconds.
- **A block about to land sends it running**, as a blast does (within about a second and a half).
- **A block further off is a reason to move on, not to run.** It heads for the nearest tile that will last longer, but it can still stop to bomb a player on the way. That keeps them fighting while the arena closes.
- **A blast comes before a block.** Getting clear of a bomb, a tile only has to outlast the blast, even if a block is due on it a few seconds later.
- **The rectangle in the middle is never covered** (`keptSize`: 9 by 7 on Standard, 7 by 5 on Mini and Big since 20 November 2026; a 7 by 5 everywhere from 18 November, a 5 by 5 square before; "the square" below means this area), so there is always somewhere that counts as safe, and they end up in it.
- Hard will step out to bomb a spot that shuts other players into a dead end of the closing arena, if it can still get clear itself.

Beginner has one weakness left in on purpose. Because it only steps aside from the block that is falling, it can back itself into a corner that the ring then closes.

## On the Wild West: trains and TNT

The Wild West's railway and TNT (25 November 2026; docs/GAME-RULES.md › The Wild West's railway and TNT) go into the same danger map:

- **A train** is a blast along its line, each tile from just before the train gets there until just after it has gone, a little wider at both ends for a robot walking across. They know of it once its warning starts, as a person does: Hard and Normal at once, give or take their `notice`, a slow level up to two thirds of a second later (`TRAIN_NOTICE`). Never before, not even in a try-out on a copy of the world (`seenCopy` leaves a train whose warning has not started in its tunnel). A robot on its line when the warning starts runs off it like a robot on a bomb's line. They know it sets off a bomb on its line the moment it reaches it, and smashes the bricks on it (since the same evening, when bricks were let onto the lines).
- **A barrel of TNT** is a block they walk round. A blast that will reach one (their own bomb's, or anyone's) lights it in the danger map, and the barrel's blast is added: every way until a wall, a solid block or a brick, setting off the bombs and barrels it reaches. A bomb's worth, when they choose where to drop one, does not count what a barrel would do (they do not set barrels off on purpose), but the safety checks do.
- The first try had a robot touched by the train within 0.7 of a tile of its line: Beginners resting at the edge of a tile beside a line were run over by the dozen (19 of 48 in twelve rounds), since they counted as standing beside it. The rule is now the same as for a blast: the tile a robot counts as standing on.

## On Frozen Lake: ice

On Frozen Lake (25 November 2026; docs/GAME-RULES.md › Frozen Lake's ice) robots slide when they let go or turn back, further the faster they go (a third of a tile at the starting speed, 1.7 tiles at top speed since 26 November 2026), and bombs slide, slow down and bounce. What the CPU players know of it:

- **They let go early.** Running straight to the end of their way, they let go as far short of it as they would slide, and slide the rest (`coastTo` in `steer`, `iceSlide`, the rules' own sums); a way that still turns, they let go only once the last turn is behind them. Shuffling to the middle of a tile they do not walk back for less than a slide. Before that, they slid past the middle, walked back, slid past the other way, and so on for ever.
- **They play the end of a way as it really goes** (`legOk`, ice only, in `pathOk`, `escapeTargets` and the goals they pick): walking, then letting go and sliding, slower than walking, or, on a stretch too short to let go in time, sliding on past the end until they stop or a block stops them. Each tile they are on meanwhile must be clear of blasts while they are on it, and the one they stop on clear from then on. Since the ice was made more slippery a way out counted only to its last tile ran them past it into the blast beyond, or slid them into it too slowly (41 robots in the first runs).
- **Turning back costs a slide.** Working out how soon they can be on each tile, a step back the way they are sliding comes after the slide (`stepTimes`, `glideEnd`, the rules' own sums); if the slide would carry them on to the next tile first, it is not a way they can go from this one. And a blast coming on the tile they are sliding on to is as urgent as one coming where they stand.
- **They follow a sliding bomb with the rules' own slide** (`slideBomb` from sim.ts, in `slid`): a thrown bomb on from where it lands, a kicked one slowing and bouncing back, stopping where it would. A blast it slides into sets it off where it is then, not where it would have stopped (`path` in `dangerMap`; this holds for kicked bombs on every map too).
- **A sliding bomb is not in their way until it stops** (`wallsOf`, ice only). Counting the tile it was crossing shut a Normal in for good when a bomb crawled through the one tile of its way out for a second; counting where it would stop shut a Hard in whose kicked bomb would bounce back, though it had time to get past first.
- **Boxed in, they play it out before giving up** (`lastDitch`, ice only). With no way out they can see on the danger map, they play standing still forward on a copy of the world with the real rules, then walking to each of the six nearest tiles they can reach, and take the first way that leaves them standing. On ice the danger map sees least well, and a way out it cannot see is often there. At most every 20 ticks.
- **Not where a sliding bomb could set it off** (`slideMayReach` in `placeBomb`; ice only at first, every map since 26 November 2026, when a Hard on the Wild West kicked a bomb at a rival who stepped into its way, stopping it in the lane of another bomb, which set it off and it set off the one the Hard had dropped behind it). A robot that steps into a sliding bomb's way stops it there, or bounces it back, so it may go off well short of where it would stop by itself. Before dropping a bomb they try each tile of a sliding bomb's way as the one a robot is standing on, and do not drop where any of those ends would blast it.
- **A kick or a throw under way is checked again** (`scriptOk`, ice only). These are carried out as a list of presses worked out in advance; on ice they take longer (turning back slides first), so the world has longer to change. Every 6 ticks the rest is played forward again; if it no longer works out and another way does, they take that. A combo given up half way can leave them worse off than finishing it (a bomb dropped to be kicked away, not kicked), so if nothing else works they finish it.

## In the Factory: conveyor belts

In the Factory (26 November 2026; docs/GAME-RULES.md › The Factory's conveyor belts) four belts carry robots and bombs along at 1.3 tiles a second, and every 15 to 20 seconds, after a 2 s alarm, stop and run the other way. What the CPU players know of it (all of it only where there are belts, so the other maps play exactly as before):

- **Their steps are timed with the belts** (`beltStepTimes`, `beltPush`): walking with a belt faster, against it slower, half a tile at a time (each tile's belt carries a robot while it counts as standing on it); across one, as anywhere. Against a belt faster than it can walk (a zombie), it cannot go.
- **They see the belts turn round once the alarm starts** (`beltsThen`), not before: then they know the belts stand still for the last half second and run the other way after.
- **They follow a bomb a belt carries to where it goes off** (`slid`, with the rules' own `beltBomb`), a bomb they are about to drop on one too, and where it will be on the way (`occ` in the danger map): they do not step onto a tile a bomb will be on as they get there, and do not wait where one is coming (it would stop right beside them). Before that, a Normal escaping down a column was shut in by its own bomb riding along a row into the tile it was heading for.
- **They allow for a robot standing still in a bomb's way** (`standing` in `slid`): it holds the bomb up, so a blast where it would then go off counts too (it sets nothing else off). Before that, a Beginner was caught by its own bomb, held up on the belt behind a robot pinned against a box, a tile short of where it expected it.
- **They drop a bomb only where it will really be dropped** (`placeBomb`): the rules drop it on the tile the robot is on after this tick's move, and a belt may carry it over onto the next tile in the tick A is pressed, so they wait until the belt would leave them where they stand. Before that, a Hard worked out its way out from one tile, the bomb was dropped on the next, rode on into its way out and shut it in (found once decoys and trip wires changed what lies under the bricks, 26 November 2026).
- **They stand still on a belt by walking against it** while they make up their mind, and never fly a laptop's plane from a belt: standing at the laptop it would be carried off (a Normal was carried into its own blast).
- The rules let any robot step off a belt to the side: lined up with an opening it has asked to go through, the belt lets it go. (Found by these players: carried along, a robot lined up with the opening every tick and was carried off it again, for ever.)

## Pressing in the square

Careful players in the open area (a 5 by 5 square when this was written, 7 by 5 since) can circle each other for minutes. So once the timer has run out and a CPU player is standing in the square, it presses (every level since 28 November 2026, when the owner asked that Beginners finish their fights there too; Normal and Hard only before) (`squareBold` in `LEVELS`, `emboldened` and `inSquare` in `src/bot.ts`). While it is there:

- it bombs any player in line, every chance it gets, from any distance;
- it uses every bomb it holds;
- it is pulled toward players much harder, and does not pause before setting off;
- it drops bombs beside players as well as in line with them, to take away the room they have to stand in (within `SQUEEZE_REACH`, 4 steps);
- it stops holding back in case a rival shuts its way out (`guard` is switched off).

What does not change: it still needs a way out before it presses A, and it still plays the move forward on a copy of the world first. So it does not walk into its own blast, but it can now be shut in by a rival's bomb, which is the risk that ends rounds.

It applies only while the bot itself is inside the square after 0:00. A bot still on its way in plays as it did.

Since 28 November 2026 the square also closes in **overtime** (docs/GAME-RULES.md › The timer and the falling blocks): its rings fall 30 s apart once the blocks have stopped, down to a strip in the middle. The CPU players need nothing new for it: the overtime blocks are in `shrinkOrder` with their times (`blockLandTick`), so they see them coming as they see any falling block, each level as far ahead as its `blockSight`, and move inward.

## As zombies

Out of lives with Zombie picked, a CPU player is a zombie in the arena, with one 1-tile bomb and half the starting speed. It plays as usual with that (the same safety rules for its bombs), goes after the robots still in the round and not other zombies, and leaves power-ups alone (`itemWorth` is 0). In 15 rounds of four Normal CPU players, the zombies dropped 75 bombs between them; they rarely catch anyone, which is what a 1-tile blast at that speed gives.

## In the Zombies mode

*`hordeDanger`, `bitersNear`, `bite` in bot.ts; every change only when `world.hordeOn`* (8 December 2026)

- **Keeping clear.** Every zombie that bites (of the horde, or a robot it turned) is danger on their map: the tile it is on from now, and each tile up to two steps further over open floor from about when it could get there, each for a second and a half (`HORDE_REACH` 2, `HORDE_LEAD`, `HORDE_HOLD`). So they keep a couple of tiles clear of zombies and run from one coming, with the same flight they use from blasts. A trip wire a zombie could walk into counts as going off, its whole lane. A zombie is no danger to a zombie. On Blackout only the zombies they can see.
- **Bombing them.** A zombie in the blast of a bomb dropped where they stand, or within two tiles, is worth a bomb (at least 35% of the time, more at levels that attack more): a zombie cannot walk over it, and comes round into the blast. The same safety checks as any bomb.
- **Boxed in by zombies,** with no way out clear of them, they drop a bomb in their way if they can get clear of its blast (past the zombies if need be; played forward on a copy of the world, so not bitten on the way), and failing that stand still (the known gap, above). Caught in their own blast's danger with zombies all round, they get out of the blast first.
- **Turned** (`bite`): no bombs, only the touch. It walks after the nearest robot still standing (a decoy too) by the quickest way clear of blasts, thinking again twice as often as its level thinks.
- **Sudden death** counts as the fight in the square for every level (`inSquare`): they press, anywhere.
- Classic play is untouched: whole rounds of eight Hard CPU players on every map give the same world tick for tick as before (8 December 2026).

`experiments/zombie-matches.ts` (four of one level, a 30 s timer, then the horde for 50 s; 12 rounds a map; 8 December 2026). How long a robot still in at 0:00 lasted, of the 50 s:

| Level | Midnight | Wild West | Frozen Lake | Factory | Blackout | Lasted the whole countdown | Rounds won (the rest drawn) |
|---|---|---|---|---|---|---|---|
| Beginner | 19 s | 19 s | 20 s | 20 s | 15 s | 9 of 233 | 6 of 60 |
| Normal | 25 s | 25 s | 26 s | 24 s | 15 s | 20 of 233 | 13 of 60 |
| Hard | 28 s | 28 s | 23 s | 24 s | 20 s | 34 of 211 | 19 of 60 |

The horde is hard on them: they are bitten mostly when two zombies come at them along a lane from both ends, or into a dead end of bricks. Out to their own blast once the horde was in: 0 for Beginner and Normal, 10 for Hard over the five maps, all cornered between their bomb and zombies. A person outruns a zombie (it walks at half a robot's speed) far better than they do: how hard the horde is for a person has to be played.

## With a laptop

The laptop (see [GAME-RULES.md](GAME-RULES.md), Laptop) is worth about as much to them as a boot or a glove they have not got, so they go for one (`itemWorth`).

**Taking off.** Holding a laptop, not carrying a bomb, with nothing heading for its tile and no rival within 3 tiles (one who could walk up while its robot stands still), a CPU player flies, each time it thinks, at its level's chance (`fly`: Beginner 15%, Normal 45%, Hard 90%).

**Flying** (`pilot`). It goes for the rival nearest the plane and steers straight for where it reckons that rival will be when a bomb lands: as far ahead as the rival will have walked by then, times its level's `lead` (Beginner aims where the rival is), give or take `slop` tiles each way. It lets a bomb go when it judges, by eye, that the bomb would land right there, its feel for how far a falling bomb carries on off by up to `carry` of the real distance either way. Both errors are picked once a flight (and again if it changes target), as a person misjudging would be: a flight that misjudges keeps missing. It never lets a bomb go that the rules' own sums say would reach its own robot or a teammate, or set off something that would (the danger map with the bomb added must be no worse on its own tile). If a blast heads for its robot it lands the plane at once and runs.

**Seeing other players' falling bombs.** Another player's falling bomb is noticed as soon, for the 0.8 s it falls, as a bomb on the floor is for its 2.58 s fuse (`notice`): Beginner after 22 ticks of the 48, Normal after 7, Hard at once. So a Beginner sees one coming only late, and a Hard one in time to step aside.

**How often a flight gets someone** (`experiments/pilot.ts`, 60 arenas each, 24 November 2026, with one bomb, 6 s flights, taking off towards the middle, 3.3 tiles and about 122° a second; the share of flights that knocked the target out):

| Pilot | A robot that never looks up and walks to the next wall (no bricks) | One that also turns at random every half second (no bricks) | A Normal CPU player, which dodges what it notices (some bricks) |
|---|---|---|---|
| Beginner | 22% | 25% | 6% |
| Normal | 35% | 28% | 8% |
| Hard | 80% | 23% | 12% |

(At 3 tiles and 93.75° a second, 23 November 2026: Beginner 12%, 21%, 5%; Normal 33%, 33%, 5%; Hard 72%, 20%, 8%. With three bombs and 16 s flights, 19 November 2026: Beginner 41%, 39%, 6%; Normal 67%, 58%, 17%; Hard 93%, 48%, 25%. With the first plane, 4.8 tiles a second for 8 s: Beginner 46%, 30%, 16%; Normal 62%, 50%, 22%; Hard 83%, 58%, 24%. Their settings were left as they were.)

Against someone who keeps an eye on the sky, a flight mostly misses; against someone who never looks up, a Hard pilot hardly ever does. With one bomb a flight (since 23 November 2026) a miss is a wasted laptop, so the numbers fell to about a third of what three bombs got; against someone who dodges, a flight now rarely lands. A CPU pilot also no longer lets go when it judges the bomb would land on the outer wall beside its target (it used to count that as on target). How it feels to be bombed by one, and whether Hard is too good at it, has to be played: the four numbers in each level's line are the ones to turn.

## Decoys and trip wires

The decoy and the trip wire (26 November 2026; see [GAME-RULES.md](GAME-RULES.md), Decoy and Trip wire). What the CPU players know of them, and do with them:

- **They cannot tell a decoy from its robot** (`inView`): a decoy that is up is one more robot to them, the same as its owner, so they go after it, bomb it, aim planes at it and take it into account when they look for a rival to shut in.
- **They cannot tell a fake bomb from a real one either** (`fooled`, 12 December 2026): a rival decoy's fake bombs and their blasts are put into the world they plan in, so they run from them, do not walk through them and count them in their blasts. Their own decoys' fakes and a teammate's are left out: they know those are fake. A fake can shut them in as a real bomb would: in the first runs with roaming decoys, a Hard on ice and on Blackout dropped its bomb, then a rival decoy dropped fakes across its way out, and it stood between them and was caught by its own blast. That is the decoy working, so `cpu-matches.ts` counts a rival decoy's fake in the way as being shut in by a rival (it also steers decoys now, with `decoyInputs`, as a real match does; before, they stood still in these runs).
- **Decoys are steered by Hard CPU players of their own** (`decoyInputs`, `createDecoyBrains`, `decoyView`; 12 December 2026). Each decoy has one, seeded from the round's seed and the decoy, which plays a view of the world where the decoy stands in for its owner: its fake bombs counted as its bombs, its own and its sibling's fakes and their blasts as real, no power-ups to pick up, no kit but the bombs and the flame. With two or more rivals the two go after different ones (slot k takes rival k mod their number); with one, the second has nobody to hunt and roams. After it drops a fake it lets that tile be for 8 s (`FAKE_AGAIN`). On the server online, like the other CPU players.
- **A trip wire is a wall to them** (`wallsOf`): no CPU player ever walks into one, its own included, and they count a rival as unable to walk through one either (so a rival shut in behind a wire is shut in).
- **They string one behind them** (`wireBehind`). Holding a trip wire, walking along a lane through a gap where one can be strung, near the middle of that tile, they press B as they go, so it is left behind them in the lane: a person coming after them walks into it. Each level does it now and then (`wire` in `LEVELS`: Beginner 5% of such gaps, Normal 15%, Hard 50%), Hard only on its way nearer a rival (`wireHunting`), so a wire is never across its way to them. And only with at least 10 tiles of open floor on the far side (`roomBeyond`, `WIRE_ROOM`): the wire is a wall to them once they are through, and a Hard strung one behind it into a dead end of bricks and stood there for the rest of the round, unable to bomb its way on (it needs a way out of its own blast). They never string one standing still.
- On ice they no longer stop to make up their mind while still sliding (`calm`): standing still there slides them on past the turn their new way takes, and a Normal slid on into its own trip wire. Their ways on ice never end in a slide into a wire (`legOk`).
- **Never walked or carried into a wire** (`wireGuard`, every map). The rules do not stop a robot at a wire: one whose turn is shut walks on to the next opening, on ice it slides on when it lets go, and a belt carries it. So within 6 tiles of a wire (`GUARD_NEAR`) a CPU player plays the move it means to make forward on a copy of its robot, with the rules' own walking (`walkRobot` in sim.ts): after it there must still be a way to keep clear of every wire, letting go there or holding a direction until it turns (at most `GUARD_HOLD` 24 ticks) and then letting go (on ice, played out until it stops; on a belt, which it can walk against, only the next tick). If not, it makes the first move after which there is. Found on ice: a Normal turning off a lane just short of its own wire had the turn shut by a kicked bomb, walked on and slid into it; a Hard lining up for a turn was thrown back the way it had come, let go, and slid into its own. (An ice-only first try, `wireBrake`, turned it aside only once it was already sliding.)
- **Trapped, somewhere clear for now** (`breathing`, `BREATHE`, every map). With no way to anywhere clear for good, and no kick or throw out, they now take a way to somewhere clear of every blast due in the next second, and think again from there, before giving up (`trapped`). Found on ice: a Normal between its two bombs, the blocks closing in, slid on into one of them; the tile beside it was clear for over a second, until its other bomb went off, by which time it could have moved on.
- CPU players string wires that only a person will walk into; to each other they are walls. How much a trip wire left behind a Hard catches people has to be played.

## Bubbles

The bubble (12 December 2026; see [GAME-RULES.md](GAME-RULES.md), Bubble):

- **They walk to one like a lesser power-up** (`itemWorth`: 1, or 1.2 for the levels without kit sense; a bomb or a flame is 3).
- **In a bubble they press nothing** (`botInput`) and forget their plan; once it pops they think afresh where they land.
- **A rival in a bubble is left out** (`inView`, and the guards that look at every rival): nothing can reach it, so they do not chase it, aim at it or try to shut it in, and they do not count it as standing in a kicked bomb's way (`standing`), since the bomb slides on under it.
- A bubble skips pockets: it lands its robot on the nearest open tile with 5 tiles of floor to walk to (`BUBBLE_ROOM`). Landing on the nearest open tile, pockets and all, a Normal on its own was dropped into a pocket of two tiles and waited there until a falling block came (it cannot bomb its way out of a pocket that small without blasting itself); in the `alone` run, caught by a block went to 7, 6 and 9 of 40 (Beginner, Normal, Hard) from 1, 1 and 0. The owner picked skipping pockets (12 December 2026).

## As angels

Out of lives with Angels on, a CPU player is an angel on the wall (`angelInput` in bot.ts). It picks the robot nearest to it, goes round the wall to the closest place in line with that robot that a throw can reach (2 to 6 tiles in: over its column from the top or bottom, or by its row from a side), holds A for exactly that distance and lets go. It aims where the robot is, not where it is going. Between throws it rests, by level (`ANGEL_REST`): Beginner 150 ticks, Normal 70, Hard 25. Its own robot's knockout makes it forget its plan, so a robot coming back after a lost life starts thinking afresh.

## The three levels

All of these are in the `LEVELS` table at the top of `src/bot.ts`. Times are in ticks: 60 ticks are one second.

| | Beginner | Normal | Hard |
|---|---|---|---|
| Thinks every (`think`) | 30 ticks | 16 | 4 |
| Pause before setting off (`hesitate`) | 40 to 110 ticks | 6 to 26 | none |
| Notices another player's bomb after (`notice`) | 70 ticks | 22 | at once |
| Time kept spare when dodging (`margin`) | 14 ticks | 9 | 4 |
| Bombs out at once (`maxBombs`) | 1 | 2 | all it has |
| Pull toward players (`hunt`) | 0.12 | 0.55 | 4 (1.6 until 23 November 2026) |
| Bombs a player in line (`attack`) | 20% of chances | 50% | always |
| From how far (`attackReach`) | 2 tiles | 4 | 8 |
| Sets traps (`killShot`) | no | no | yes |
| Watches for players who could shut it in (`guard`) | within 3 tiles | 5 | whole arena |
| Kicks a bomb to escape (`kickEscape`) | no | yes | yes |
| Kicks bombs at players (`kickAttack`) | no | no | yes |
| Throws bombs at players (`throwAttack`) | no | no | yes |
| Bombs on the run and two-bomb traps (`combos`) | no | no | yes |
| Knows what it has enough of (`kitSense`) | no | no | yes |
| Bores through bricks towards players (`tunnel`) | no | no | up to 3 times the worth |
| Throws a bomb to escape (`throwEscape`) | no | no | yes |
| Moves out of spots it could be trapped in (`evade`) | no | no | yes |
| Leaves power-ups unburnt (`spareItems`) | no | no | yes |
| Walks round a curse (`dodgeCurse`) | no | yes | yes |
| Knows where blocks will fall (`blockSight`) | 0.9 s ahead | 2.5 s | 8 s |
| Presses in the square after 0:00 (`squareBold`) | yes (since 28 November 2026) | yes | yes |
| Randomness in choosing goals (`wobble`) | 0.6 | 0.3 | 0.05 |
| Flies a laptop's plane when it can (`fly`) | 15% of chances | 45% | 90% |
| Aims ahead of a moving rival (`lead`) | not at all | 40% of the way | all the way |
| Aim off by up to (`slop`), once a flight | 3 tiles each way | 2 | 0.8 |
| Misjudges how far a falling bomb carries (`carry`), once a flight | by up to 90% | 85% | 60% |
| Strings a trip wire behind it in a gap it walks through (`wire`) | 5% of gaps | 15% | 50% |
| Only on its way nearer a rival (`wireHunting`) | no | no | yes |

In short:

- **Beginner** is slow to react, carries one bomb, and mostly digs for power-ups. It will sometimes bomb you if you stand next to it, and it will blunder over a curse lying in its way.
- **Normal** collects power-ups and comes after you once it can reach you.
- **Hard** reacts at once, comes for you from the start, sets traps with several bombs at once, kicks and throws bombs at you, flies the laptop's plane, and will not let itself be cornered.

Hard was made more aggressive on 23 November 2026, after the owner watched a Hard CPU player fail to knock out a Beginner one: one against one it won 23 of 40 rounds, 7 of them before the timer ran out, and 17 were still going 2 minutes after the blocks stopped; it never kicked or threw. With `hunt` 4, `kitSense`, `tunnel`, `combos`, `throwAttack` and the kicks above it won 59 of 60, 48 before the timer ran out (the one-against-one table below). Beginner and Normal were not changed.

There were four levels at first. On 11 November 2026 they were cut to three after play-testing: what was called Extreme is now Hard, the old Hard (which sat between the two) was dropped, and Normal was eased a little (it thinks every 16 ticks instead of 14, pauses 6 to 26 ticks before setting off instead of 0 to 14, notices bombs after 22 ticks instead of 16, `hunt` 0.55 from 0.7, `attack` 50% from 60%). Beginner was not changed. A phone that had Extreme saved now gets Hard.

No level cheats, and no level is made easier by being careless with its own bombs. The easy levels are easy because they are slow and unambitious.

## What has been measured

`experiments/cpu-matches.ts` plays whole rounds with no screen and counts how each bot went out. These are the real CPU players under the real rules: three levels, a blast that starts one tile long, the timer, the falling blocks that start when it reaches 0:00, the square they leave open, and Normal and Hard pressing once they are in it. Recorded again on 18 November 2026, after the area the blocks leave open was made 7 by 5 (it was a 5 by 5 square) and the fuse made 2.55 s (it was 2.5); the first recording was on 11 November 2026, after the timer was shortened to 1 minute 30 and the blocks made 20% faster. Where the 18 November figures differ much from the 11 November ones, the notes say so.

A round has no end of its own: the timer runs 1 minute 30, the blocks take 50 seconds to fall, and then it goes on in the square until someone wins. These runs give up 2 minutes after the blocks stop (4 minutes 20 in) and count the round as **not decided**.

**Four of the same level** (60 rounds, so 240 bots per level):

| Level | Blasted itself | Shut in by a rival | Caught in a rival's blast | Under a block, early | Under a block, in the last 15 s of them | Won | Rounds drawn | Not decided | Decided after |
|---|---|---|---|---|---|---|---|---|---|
| Beginner | 0.0% | 15.4% | 55.0% | 2.9% | 2.5% | 24.2% | 2 of 60 | 0 of 60 | 144 s |
| Normal | 0.0% | 31.3% | 38.8% | 2.1% | 3.3% | 24.6% | 1 of 60 | 0 of 60 | 156 s |
| Hard | 0.0% | 20.4% | 53.3% | 0.0% | 1.7% | 23.8% | 2 of 60 | 1 of 60 | 149 s |

(29 December 2026, with a bomb carried by a robot under a falling block going with it: every run again, all five, within noise of the table, blasted itself still 0 everywhere; Beginner 15.8% shut in, 52.9% caught, 24.2% won; Normal 32.9%, 40.8%, 24.6%; Hard 17.9%, 55.4%, 23.8%; one of each, Hard won 82.2%; one against one, Hard v Beginner 58 to 2, Hard v Normal 47 to 12, Normal v Beginner 51 to 9.)

(12 December 2026, later, with the overclock and the scrambler and with decoys roaming and dropping fake bombs: blasted itself 0 in every row, and 0 of the CPU players in the `versus` run on all five maps; Beginner 15.8% shut in, 52.5% caught, 24.2% won; Normal and Hard within noise of the rows above (Hard 18.8%, 55.0%, 23.3%); one of each, Hard won 80.6%. Before `cpu-matches.ts` counted a rival decoy's fake as shutting a bot in, 1 robot in 240 at each level, and 3 Hards in 240 across ice and Blackout, were put down as having blasted themselves: replayed, every one stood between its own bomb and a rival decoy's fakes.)

(12 December 2026, with the bubble in about six arenas in ten: every row within noise of the table, blasted itself still 0 everywhere; Beginner 13.8% shut in, 50.8% caught, 25.0% won; Normal 30.4%, 43.8%, 24.6%; Hard 21.7%, 51.7%, 24.2%, 2 of 60 not decided. The solo, versus, alone and duel runs likewise: no CPU player blasted itself, and none walked into a trip wire.)

(28 November 2026, with **overtime** (the middle closing ring by ring, 30 s apart, once the blocks stop) and **Beginner pressing in the square** too. Rounds left going 2 minutes after the blocks stop: Beginner 0 of 60 (it was 56 the run before), Normal 0, Hard 1 (6). Beginners now win their rounds and go out to each other's blasts and squeezes (15.4% shut in by a rival, was 0.4%), the price of pressing. The run before, 26 November 2026, is in the note below.)

(26 November 2026, with the decoy and the trip wire in every arena, and the CPU players stringing wires behind them, treating them as walls and going after decoys; every arena differs from before, as the power-up chances moved. Over the run (with the one of each below) 321 wires were strung, 354 decoys picked up, and no robot walked into a wire; in all the runs on all four maps, none did, after the wire guard (`wireGuard`). Within noise of the run before: Beginner 0.4%, 42.9%, 56 of 60 not decided; Normal 28.3%, 41.7%; Hard 26.7%, 45.4%, 6 of 60. 25 November 2026, late, after the CPU players learnt the ice: on Midnight they changed only where a blast catches a sliding bomb, and the Beginner row came out the same to the last figure, Normal and Hard within noise; it was Normal 27.9%, 42.1%; Hard 27.5%, 45.0%, 5 of 60 not decided. 25 November 2026, the evening, after try-outs stopped counting on the shield and a thrown bomb's landing counts one landing ahead of it: the Beginner and Normal rows came out the same as the day before to the last figure, and Hard within noise; it was 25.0%, 47.9%, 22.9% won, 5 of 60.)

- "Shut in by a rival" and "blasted itself" are both a bot caught by its own blast. The script calls it "shut in by a rival" when, within six steps of where the bot stood, there was a tile its own bombs would not have reached that was blocked or about to be blasted by a bomb a rival dropped *after* the bomb that caught it. It looks at the arena as it was when that bomb was dropped, so a tile a block has landed on since still counts as a way out it had. A rival's bomb dropped on the very same tick counts too, and so does one a rival threw or kicked that came to rest on the way out afterwards, a rival's bomb let go from a plane (from the moment it was let go), and a rival's bomb a falling block took away after the bot dropped its own. It is also "shut in by a rival" when the bot's own bomb went off early because a rival's bomb (one from a plane too) set it off, and that rival's bomb was dropped, kicked, thrown or let go after the bot dropped its own, including when the bot's shield took a first blast and its own bomb's blast caught it half a second later. Bombs that have gone off a moment before count while their flames still burn, the bot's own and rivals' (since 25 November 2026). Anything else is "blasted itself".
- With the laptop in every arena (18 November 2026) the columns moved little: the CPU players fly it now and then, and a plane's bombs add to what catches them. The slower plane with 16 s flights (19 November 2026) moved them little again, and so did power-ups at 60% of bricks rather than 61.25% (the same day), and bricks on 80% of the open floor rather than 78% (the same day: the table above; the arenas differ each time).
- Before Normal and Hard pressed in the square, Normal left 32 of 60 rounds not decided and Hard 9. Now it is none and 2. The price shows in "shut in by a rival": Normal went from 3.8% to about 20%, Hard from 27.5% to about 34%. That is the risk they now take on purpose. Beginner does not press, and its 20 of 60 is the old figure give or take (it was 15).
- "Decided after" is the average length of the rounds that were decided. The blocks stop at 140 s, so most are settled in the square.
- With the shorter timer and faster blocks, rounds are settled about 35 seconds sooner than before, and the other columns moved little. One thing did move: four Hards drew 9 rounds of 60 (it was 2). Why was not looked into; with the 7 by 5 it is back to 2.
- With the plane faster and turning tighter (24 November 2026, the table above): every column within noise of the day before; blasted itself still 0 everywhere.
- With Hard made more aggressive (23 November 2026): four Hards settle their rounds about a minute sooner (122 s, was 176 s), only 7 of 60 still going 2 minutes after the blocks stop (20), and more of them go out to a rival's blast. The Beginner and Normal rows are the run before; they were not changed.
- With the plane's one bomb and 6 s, and the blocks 20% faster (23 November 2026): every column within noise of 20 November; blasted itself still 0 everywhere.
- With the 9 by 7 on Standard (20 November 2026): far more rounds still going 2 minutes after the blocks stop, Beginner 54 of 60 (10 before), Hard 21 (4), Normal still 1. The square has 51 tiles to stand on rather than 23, so careful players have room to keep out of each other's way; Beginner does not press in the square at all. Watch for rounds dragging on in play; the CPU players' pressing in the square (`squareBold`) is what would be tuned, if it shows with people too.
- With the 7 by 5 and the 2.55 s fuse (18 November 2026): about where it was. Four Beginners left 12 of 60 not decided with the 7 by 5 alone and 17 with the longer fuse too (20 before either): noise, mostly. Four Hards draw 2 of 60 again.

**One of each level in the same round** (three players, 180 rounds, each level in each of three corners equally often):

| Level | Won | Blasted | Under a block, early | Blasted itself | Rivals it blasted |
|---|---|---|---|---|---|
| Beginner | 2.2% | 95.6% | 0.6% | 0.0% | 7 |
| Normal | 17.2% | 80.6% | 1.1% | 0.0% | 32 |
| Hard | 80.0% | 18.3% | 0.6% | 0.0% | 255 |

1 of 180 drawn, 0 left undecided (28 November 2026, with overtime and Beginner pressing; the run before: Beginner 1.7%, Normal 13.9%, Hard 78.3%, 0 drawn and 11 undecided; 26 November 2026, with the decoy and the trip wire: Hard won 80.0% and 14 were undecided the day before; 25 November 2026, late, as above: Hard 75.0% the evening before; 25 November 2026, the evening, as above: within noise of the day before, 73.9% for Hard; 24 November 2026, the plane faster and turning tighter: Hard 77.2% the day before; 23 November 2026, Hard made more aggressive: it wins 77% of these rounds, was 39%; the run before gave 8 drawn, 39 undecided; 20 November 2026, the 9 by 7 on Standard: the bigger square leaves many more rounds going; with the 7 by 5 the same morning's arenas gave 6 drawn, 6 undecided; 19 November 2026, bricks at 80%: Normal won 35.6% and Hard 60.6% with bricks at 78% the same day, nothing in the CPU players changed between the two: a different set of arenas swings this table that much; with power-ups at 60%: 1 drawn, 3 undecided; with the slower plane just before: 3 and 4; with the first plane: 7 and 3; before the laptop: 4 and 5; with the 5 by 5 and the 2.5 s fuse: 5 drawn, 2 undecided) (it was 27 before they pressed in the square). The levels are well apart: each wins far more and blasts far more rivals than the one below.

**One against one** (`cpu-matches.ts duel`, 60 rounds each, the two taking each corner in turn, the whole round with the timer and the falling blocks; the last columns are what the first-named player did with its kit, a round on average):

| Pairing | Won | Lost | Won by a blast | Before 0:00 | Time to win | Drawn | Not decided | Blasted itself | Bombs | Most out at once | Kicks | Throws | Flights |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Hard v Beginner | 60 | 0 | 56 | 49 | 69 s | 0 | 0 | 0 | 40 | 5.0 | 0.5 | 11.8 | 0.5 |
| Hard v Normal | 53 | 7 | 44 | 22 | 100 s | 0 | 0 | 0 | 68 | 5.2 | 1.7 | 29.7 | 0.5 |
| Hard v Hard | 23 | 31 | 15 | 7 | 126 s | 2 | 4 | 0 | 84 | 4.5 | 1.9 | 50.6 | 0.5 |
| Normal v Beginner | 46 | 13 | 29 | 7 | 127 s | 1 | 0 | 0 | 46 | 3.3 | 0.1 | 0 | 0.7 |

(28 November 2026, with overtime and Beginner pressing, and the throw pause of 0.15 s: no round of Normal v Beginner left undecided (20 before), but the pressing Beginner now wins 13 of them (1). The run before is the 26 November note below: Hard v Beginner 60 to 0, Hard v Normal 52 to 5, Hard v Hard 31 to 26, Normal v Beginner 39 to 1.)

(26 November 2026, with the decoy and the trip wire: within noise of the day before, which was Hard v Beginner 59 to 1, 52 before 0:00; Hard v Normal 48 to 11; Hard v Hard 30 to 27; Normal v Beginner 42 to 4, 14 not decided. 25 November 2026, late, as above: Hard v Normal 45 to 11 and Hard v Hard 33 to 26 the evening before; 25 November 2026, the evening, as above; within noise of 24 November, when the plane was made faster and turning tighter: Hard v Normal 49 won, 10 lost; Hard v Hard 33 and 25.)

Before Hard was made more aggressive (23 November 2026, 40 rounds each): Hard v Beginner won 23 of 40, 7 before 0:00, in 125 s on average, 17 still going 2 minutes after the blocks stopped, and it never kicked or threw; Hard v Normal won 23 and lost 11. A kick is rarer than a throw: it needs the boot and a lane, the glove only a rival three tiles off.

**Three of one level against a slow, careless player** (a Beginner CPU player standing in for a person, 80 rounds):

| Three of | Blasted the player | Average time | A block got the player | The player won | Not decided | CPU players that blasted themselves |
|---|---|---|---|---|---|---|
| Beginner | 51 of 80 | 111 s | 0 of 80 | 29 of 80 | 0 of 80 | 0 |
| Normal | 57 of 80 | 103 s | 14 of 80 | 9 of 80 | 0 of 80 | 0 |
| Hard | 80 of 80 | 50 s | 0 of 80 | 0 of 80 | 6 of 80 | 0 |

(28 November 2026, with overtime and Beginner pressing. Three Beginners now settle every round, and the stand-in, a Beginner too, wins 29 of them: it presses as well. The 6 not decided among three Hards after they got the player: two of them can end up on one tile of the last strip, dodging each other's bombs together (the To do list). The run before, 26 November 2026: Beginner 28 got the player, 70 not decided; Normal 62, 12; Hard 79, 8.)

(26 November 2026, with the decoy and the trip wire; the day before: Beginner 34, Normal 62, Hard 79 in 46 s, 5 not decided.)

(25 November 2026, late, as above: Hard got the player 80 of 80 times, in 50 s, the evening before; 25 November 2026, the evening; the day before, with the plane faster and turning tighter, 45 s and 3 of 80 not decided for Hard.)

(23 November 2026, Hard made more aggressive: three Hards got the player every time, in 50 s on average; they took 100 s and missed 15 of 80 before.)

(20 November 2026, the 9 by 7 on Standard. With the 7 by 5: Beginner 51 got the player, 14 not decided; Normal 51 and 0; Hard 68 and 7, and 1 under "blasted themselves" before the script saw thrown bombs in the air, replayed: a rival's doing, see below.)

This table is noisy, and the stand-in is not a person. Read it loosely.

**Alone until 10 seconds after the blocks stop, in an arena of bricks** (40 arenas). Does it get into the square before the blocks stop?

| Level | Blasted itself | Caught by a block | In the square at the end |
|---|---|---|---|
| Beginner | 0 of 40 | 5 of 40 | 35 of 40 |
| Normal | 0 of 40 | 2 of 40 | 38 of 40 |
| Hard | 0 of 40 | 0 of 40 | 40 of 40 |

(28 November 2026. The same run on the code of that morning gave Beginner 2, Normal 2, Hard 0 caught: Normal and Hard as before, and three more Beginners caught by a block since they press in the square, which sends them after the bricks in it and out onto the last ring with a bomb behind them, looking under a second ahead for blocks. Part of being easy; to be watched in play.)

(20 November 2026, the 9 by 7 on Standard: no Beginner caught, as the third ring no longer falls; 19 November 2026, bricks at 80%: Beginner 3; with bricks at 78% and power-ups at 60%, Beginner 2; with the laptop the day before, Beginner 1; before the laptop: Beginner 4, Normal 1, Hard 1 caught. The arenas differ each time the chances move.) The Normal and Hard caught in the run before the laptop (with the 2.55 s fuse; 0 of 40 just before it) were replayed: each was standing still on a tile of the edge rings, shut in a pocket of bricks with no safe way to bomb out (the known gap, below), when a block landed on it. Over 120 arenas the old and new fuse give the same: Normal and Hard 1 of 120 each, Beginner 5 and 7 of 120. The 40 arenas here simply took in those cases this time.

**Alone with a player who stands still, no timer** (40 arenas, 3 minutes each). This one is run without the timer, because otherwise the blocks would get the still player and it would look like a win:

| Level | Blasted itself | Got the other player | Average time |
|---|---|---|---|
| Beginner | 0 of 40 | 29 of 40 | 120 s |
| Normal | 0 of 40 | 40 of 40 | 107 s |
| Hard | 0 of 40 | 40 of 40 | 53 s (76 s before 23 November 2026) |

(28 November 2026; no timer, so overtime plays no part: the run before was Beginner 21, Normal 40 in 106 s, Hard 40 in 55 s.)

(26 November 2026, with the decoy and the trip wire: Beginner 25, Normal 39 the day before. A first try had Hard miss 3 of 40: it strung a wire behind it into a dead end of bricks and stood there, unable to bomb its way on without a way out of its own blast; since then it needs room beyond, `WIRE_ROOM`.)

Most of that time is spent digging through bricks from one corner to the other. With the laptop (19 November 2026, the slower plane and power-ups at 60%; before the laptop: 12 of 40 in 156 s, 133 s, 113 s) it is quicker: a CPU player that finds the laptop can fly over the bricks to a player who stands still. It takes longer than it did, because a blast now starts one tile long. Beginner's figures moved since the last run (11 of 40, then 17) although Beginner was not changed: the arenas are different, because the power-up chances have changed (this run has no timer, so the 7 by 5 plays no part in it).

**On the Wild West** (26 November 2026, with the decoy and the trip wire, `WEST=1` in front of each run: the railway with bricks on it, a train every 8 to 12 s and the TNT in every arena, Standard size, otherwise as above):

| Run | Blasted itself | What else |
|---|---|---|
| Four of the same level | 0 for every level | Beginner 44.2% caught in a rival's blast, 48 of 60 not decided; Normal 32.9% shut in by a rival, 39.6% caught; Hard 21.7% and 50.0%, 7 of 60 not decided |
| One of each level | 0 for every level | Hard won 84.4%, Normal 10.0%, Beginner 0.6%; 1 drawn, 8 of 180 undecided. 3 robots hit by a train over these two runs |
| Against the stand-in | 0 | Three Hards got it 79 of 80 times, in 55 s; Normals 63, Beginners 32. 1 robot hit by a train |
| Alone among bricks | 0 | In the square at the end: Normal and Hard 40 of 40, Beginner 39 (1 caught by a block) |
| Alone with a still player | 0 | Got it: Beginner 32, Normal 40, Hard 40 of 40, in 86, 55 and 36 s |
| One against one | 0 | Hard beat Beginner 60 to 0, Normal 52 to 5 (1 drawn), Hard v Hard 31 to 26; Normal beat Beginner 43 to 4, 13 not decided |

(25 November 2026, the evening, before the decoy and the trip wire: four Beginners 41.7% caught, 50 of 60 not decided; Normals 32.5%, 38.8%; Hards 18.3%, 54.2%, 3 of 60; one of each, Hard won 81.7%; against the stand-in 80 of 80 in 47 s, Normals 62, Beginners 31; alone with a still player 33, 39, 40; one against one 58 to 2, 53 to 7, 35 to 23, and Normal beat Beginner 39 to 4.)

(28 November 2026, with overtime and Beginner pressing: four of a level, blasted itself 0 for every level, not decided 0, 0 and 2 of 60 (48, 0 and 7 before); one of each, Hard won 85.0%, Normal 10.0%, Beginner 4.4%, 1 drawn, none undecided; 3 robots hit by a train.)

A train hits a CPU player now and then: 18 robots in all of these runs together, a few hundred rounds (not replayed to see why). (Run again the same night with the CPU players' ice changes, which touch every map only where a blast catches a sliding bomb: blasted itself still 0 in every run.)

**On Frozen Lake** (26 November 2026, after the ice was made more slippery, with the decoy and the trip wire, `ICE=1` in front of each run: ice in every arena, Standard size, otherwise as above):

| Run | Blasted itself | What else |
|---|---|---|
| Four of the same level | 0 for every level | Beginner 55.0% caught in a rival's blast, 35 of 60 not decided; Normal 25.4% shut in by a rival, 42.5% caught, 10 of 60 not decided; Hard 18.8% and 56.3%, 1 of 60 |
| One of each level | 0 for every level | Hard won 79.4%, Normal 11.1%, Beginner 1.1%; 6 drawn, 9 of 180 undecided |
| Against the stand-in | 0 | Three Hards got it 80 of 80 times, in 44 s; Normals 68, Beginners 46 |
| Alone among bricks | 0 | In the square at the end: Hard 40 of 40, Normal and Beginner 39 (the rest caught by a block) |
| Alone with a still player | 0 | Got it: Beginner 29, Normal 40, Hard 40 of 40, in 107, 118 and 57 s |
| One against one | 0 | Hard beat Beginner 60 to 0, Normal 56 to 3, Hard v Hard 31 to 27; Normal beat Beginner 47 to 5, 8 not decided |

(The same day, before the decoy and the trip wire: four Beginners 52.5% caught, 37 of 60 not decided; Normals 24.6%, 44.2%, 7 of 60; Hards 23.3%, 51.3%, 2 of 60; one of each, Hard won 87.8%; against the stand-in 79 of 80 in 42 s, Normals 64, Beginners 44; alone with a still player 26, 40, 40; one against one 59 to 1, 54 to 6, 33 to 25, and Normal beat Beginner 37 to 4, 19 not decided.)

(On the first, less slippery ice, 25 November 2026: four Beginners 49.2% caught, 40 of 60 not decided; Normals 23.8%, 46.7%, 5 of 60; Hards 23.3%, 50.4%, 2 of 60; one of each, Hard won 87.8%, Normal 8.9%, Beginner 1.7%; against the stand-in 79 of 80 in 54 s, Normals 61, Beginners 37; alone with a still player 23, 40, 40 in 128, 102 and 56 s; one against one 60 to 0, 47 to 12, 32 to 28, and Normal beat Beginner 49 to 4.)

(28 November 2026, with overtime and Beginner pressing: four of a level, blasted itself 0 for every level, not decided 0 of 60 each (35, 10 and 1 before); one of each, Hard won 86.7%, Normal 11.7%, Beginner 0.0%, 2 drawn, 1 undecided.)

Rounds on ice come out much as on Midnight. Normal against a Beginner left more rounds undecided than on the first ice (19 of 60, was 7; 8 with the decoy and the trip wire; not replayed to see why). Eight Hards think in 0.25 ms a tick on average on ice (0.33 on Midnight, measured the same run), the slowest tick about 17 to 19 ms on both (this machine; measured again 26 November 2026 with the slipperier ice).

**In the Factory** (26 November 2026, with the decoy and the trip wire, `BELTS=1` in front of each run: the four conveyor belts in every arena, Standard size, otherwise as above):

| Run | Blasted itself | What else |
|---|---|---|
| Four of the same level | 0 for every level | Beginner 35.4% caught in a rival's blast, 53 of 60 not decided; Normal 18.3% shut in by a rival, 53.3% caught, 2 of 60 not decided; Hard 14.2% and 57.5%, 5 of 60 |
| One of each level | 0 for every level | Hard won 78.3%, Normal 15.6%, Beginner 0.6%; 4 drawn, 6 of 180 undecided |
| Against the stand-in | 0 | Three Hards got it 80 of 80 times, in 45 s; Normals 77, Beginners 27 |
| Alone among bricks | 0 | In the square at the end: Normal 40 of 40, Hard and Beginner 39 (1 caught by a block each) |
| Alone with a still player | 0 | Got it: Beginner 21, Normal 36, Hard 40 of 40, in 109, 106 and 59 s |
| One against one | 0 | Hard beat Beginner 60 to 0, Normal 55 to 4, Hard v Hard 30 to 30; Normal beat Beginner 56 to 2, 2 not decided |

(The same day, before the decoy and the trip wire: four Beginners 38.8% caught, 48 of 60 not decided; Normals 19.2%, 53.8%; Hards 20.8%, 54.2%, 1 of 60; one of each, Hard won 82.8%; against the stand-in 80 of 80 in 48 s, Normals 76, Beginners 33; alone with a still player 21, 40, 40; one against one 59 to 1, 58 to 2, 33 to 26, and Normal beat Beginner 51 to 5. A Normal alone with a still player got it 36 times of 40 against 39 with the drop check that waits for the belt switched off; on 60 other arenas both missed 3: it is the arenas, not the check.)

(28 November 2026, with overtime and Beginner pressing: four of a level, blasted itself 0 for every level, not decided 0, 0 and 2 of 60 (53, 2 and 5 before); one of each, Hard won 80.0%, Normal 16.7%, Beginner 2.8%, 1 drawn, none undecided. On Blackout (`DARK=1`) the same day: blasted itself 0 everywhere, not decided 0, 0 and 1 of 60; one of each, Hard won 79.4%.)

Rounds in the Factory come out much as on the other maps. Eight Hards think in 0.66 ms a tick on average there (0.32 on Midnight, measured the same run), the slowest tick about 33 ms (22 on Midnight; this machine): following bombs along the belts is remembered for the rest of each tick (`foreseen`), which took it down from twice that.

### What the replays have caught

The "blasted itself" column is only worth anything because every case that lands in it is replayed. So far:

- **Rival bombs that burn out just in time (28 November 2026).** Four bots under "blasted itself": two on the Wild West (seeds 33 and 37, four Hards) and two against the stand-in (seeds 43 and 53, Hards). Replayed, each dropped a bomb with a way out, and a rival then threw a bomb into that way (on seed 37 its blast set off a barrel of TNT down the bot's column as well); the rival's blast held the bot in, then burned out half a second or so before the bot's own went off, too late to walk clear. The script only counted rival bombs still lying there or still burning. It now counts a rival's that went off within the last second too (`recent`, `RECENT` 60 ticks in `cpu-matches.ts`), still only one that came to rest after the bot dropped its own. Seed 37 was there before that day's changes (and before the throw pause); 33 and 53 came with the throw pause, which moves every later throw; 43 with overtime (in its second ring).

- **The first version** checked only that a bomb left a way out. With four bots in the arena about one in five went out to its own bomb, each time because a rival then bombed the way out. That is what `guard` was added for.
- **The narrow test.** The first test for "shut in by a rival" (a rival's bomb on or next to the bot's tile) left four cases under "blasted itself". All four were a rival's later bomb, further off. The test was widened.
- **The pause after a throw (28 November 2026, 0.25 s, then 0.15 s, `THROW_GAP_TICKS`; the same results at both).** CPU players need no change: their lift-and-throw moves are played forward with the rules, so a lift in the pause fails there and is not tried. The four-of-a-level, solo and duel runs gave 0 blasted itself; the one-of-each run gave the same one Normal as below (seed 613), its round played tick for tick as before the change. Duel: Hard beat Beginner 60 of 60, Normal 53 of 60.
- **The 2.58 s fuse (27 November 2026).** The four-of-a-level run gave 0 everywhere; the one-of-each run gave one Normal (seed 613, order Hard, Beginner, Normal, 191 s in, in the square). Replayed: it dropped a bomb at the top of its column and stepped down into the gap between two pillars, its only way on the open row below; the Hard dropped a bomb on that row afterwards, whose flames still burned when the Normal's own bomb went off (set off 5 ticks early by an older Hard bomb on its row). Shut in by the Hard's later bomb: the risk pressing in the square takes on purpose (`squareBold`). The script counted it as its own because the bomb that set the Normal's off was older than the Normal's; not changed.
- **The shield.** One Hard bot stood still in a chain reaction after its shield took the first blast, and the second bomb's blast outlasted the half second of safety. They now walk out.
- **The falling blocks.** One bot of the top level dropped a bomb with a way out, then refused to use it: a block was due on the safe tile five seconds later, and it counted that as no better than the blast. It stood in its own blast. A blast now comes first. One Hard bot in the last seven seconds was caught between its own bomb, a rival's bombs and a block that had just landed on its way out; the test now sees the arena as it was when the bomb was dropped.
- **Pressing in the square.** The first run with it put three bots under "blasted itself". Replayed, all three were a rival's doing: a rival dropped a bomb on the way out on the same tick the bot dropped its own, or threw one that landed on the way out afterwards. The test only counted bombs dropped later, on the tile they were dropped on. It now counts those cases too.
- **Set off early.** The first run with the shorter timer put two Normal bots under "blasted itself" in the run against the stand-in. Replayed, both were the same thing: the bot dropped a bomb with a way out and was walking it; a rival then kicked a bomb of its own into a blast that was still burning, which set that bomb off two seconds early; its blast reached the bot's bomb and set that off too, with the bot still in line. Nothing on the board when it pressed A said that would happen. The test now counts a bot's bomb set off early by a rival's bomb that was dropped, kicked or thrown afterwards.
- **Beginner was made easier on 10 November 2026** after play-testing found it still hard: it pauses longer before setting off (40 to 110 ticks, was 20 to 60), notices other players' bombs later (70 ticks, was 45), is drawn to players less (`hunt` 0.12, was 0.3) and bombs a player beside it less often (20% of chances, was 40%).

- **The 7 by 5 (18 November 2026).** The run against the stand-in put one Hard bot under "blasted itself" (seed 21, the stand-in in seat 1, player 3, 140 s in, as the blocks stopped). Replayed, it was a rival's doing that the script cannot see: a rival Hard with the glove lifted two of its bombs, one after the other, and threw them; they were still in the air when it dropped its next bomb, and they came down either side of it in the 7 by 5. When its last bomb went off, their flames were still burning across both of its ways out. The script misses it because the bombs that shut it in were its own (only thrown by the rival) and had already gone off, leaving flames, when it went out. Not a fault of the bot's own: left as it is, with this note.
- **Beginner alone among bricks (tests/bot.test.ts, 18 November 2026).** With the 7 by 5, the alone test's Beginner in the brick arena ran from its own bomb onto the third ring as it closed and a block landed on it. That is its short sight for blocks (under a second) by design; the test now allows a block, never its own blast, for Beginner only. The `alone` run's figures are unchanged (1 of 40 caught by a block).

- **The square fight test (tests/bot.test.ts, 18 November 2026).** With the 2.55 s fuse, the one arena where two Normals had to settle the fight in the square within 90 s stalled instead (it took 27 s with the 2.5 s fuse). Over 40 arenas the share settled within 90 s was the same with either fuse (22 and 21 of 40; 22 with the old 5 by 5 too): two Normals in the open area settle about half their fights within 90 s, and a few never. The test now plays 24 arenas and asks for at least 8 (Normal) and 18 (Hard) of them.

- **The laptop (18 November 2026).** The first run with it put three bots under "blasted itself" (four Normals, seed 4, player 1; one of each level, seed 54, the Hard in seat 0, and seed 197, the Normal in seat 2). Replayed, all three were a rival's doing that the script could not see. Seed 54: a rival's bomb let go from a plane, after the Hard had dropped its own, was coming down on its way out; it stood still, shut in, and its own blast caught it a moment before the plane's bomb landed. Seed 197: a rival's plane bomb landed right on the Normal's own bomb with the Normal standing on it; its shield took that blast, and its own bomb, set off by the plane's, burned on past the half second of safety. Seed 4 (late in the falling blocks): a rival dropped a bomb whose blast covered both its ways out, then a falling block took that bomb away; by then the blocks were coming up the same column. The script now counts a rival's bomb from a plane like one dropped when it was let go, a rival's bomb a block took away like one still there, and its own bomb set off early by a rival even when the bot's shield made it go out a moment later. All three now read "shut in by a rival", and the column is back at zero.

- **Kicked away and back (23 November 2026, Hard made more aggressive).** The run with one of each level put one Hard under "blasted itself" (seed 468, Beginner, Normal, Hard, the Hard 21 s in). Replayed: the Hard dropped a bomb and kicked it down a column at the Normal, then dropped another to break a brick, its way out down that column. The Normal, boxed in by the bomb that had stopped in front of it, kicked it back up the column (`kickEscape`), and it stopped on the very tile it was first dropped on, in the Hard's way out. The script took a bomb lying where it was dropped as never moved; it now counts a bomb a rival has kicked or thrown since it was dropped as moved (`rivalMoved`), wherever it ends up. A rival's doing.

- **A throw still in the air (19 November 2026, bricks at 80%).** The run against the stand-in put one Hard bot under "blasted itself" (seed 35, the stand-in in seat 3, player 1, 221 s in, in the 7 by 5). Replayed: it dropped a bomb in a dead end at the top right of the 7 by 5 with a clear way out down its column; two ticks later a rival Hard with the glove threw a bomb along the row, coming down (after bouncing off the bot's other bomb) on the very tile of its way out. The bot saw it coming, had no other way, and stood still (`trapped`) until its own earlier bomb went off. The script only counted rival bombs lying on the ground; it now counts a rival's bomb in the air, thrown after the bot dropped its own, as shutting the tile it is coming down on (`flying`, `thrownOn`, `lands` in `shutIn`). The bot's own doing it was not.

- **The Wild West (25 November 2026).** The first runs with the railway and TNT put three bots under "blasted itself". Replayed: (1) four Normals, seed 60: a Normal set off a barrel of TNT with its own bomb, ran up the barrel's column to get clear, and a rival dropped a bomb on the one way off the column; the script measured where its own blast reached from its bomb alone, so it could not see the rival had shut it in. It now counts a barrel the bot's own bomb set off as part of its own blast (`tnt` in `shutIn`, `lastOff` in `playMatch`): shut in by a rival. (2) Hard v Hard, seed 44: a rival kicked a bomb onto a line as the train passed, the train set it off at once, and its blast set off the Hard's own bomb early, with the Hard still in line. The script looked for what set the bomb off where the rival's bomb had been at the start of the tick, a tile short of where the train caught it; it now takes the place it went off (`where` in `playMatch`). And the CPU players now know a train sets off a bomb on its line (`dangerMap`). (3) Hard v Normal, seed 32: a real fault. A Hard kicked its own bomb at a rival, then dropped two more on the run; played forward on a copy, the move only worked because its shield would take the first blast, and the try-out counted that as surviving. Against the documented rule (they do not take risks because they hold a shield), so a try-out that needs the shield now fails (`playOut`). All three gone; every run on both maps reads 0.
- **Frozen Lake (25 November 2026, late).** The first runs on ice put CPU players under "blasted itself", and every fix moved the rounds enough to turn up another, so nine were replayed in all. (1) Four Hards, seed 10: turning back from its own bomb's blast, a Hard slid on into it; its danger map had counted on turning at once. Now turning back costs the slide (`stepTimes`, `glideEnd`). (2) Hard v Hard, seed 55: a Hard's thrown bomb landed and slid into flames still burning, which set it off at once, where the Hard thought it would lie for two seconds; standing still, the Hard slid on into the next tile and that blast. Now a sliding bomb is followed tick by tick, a blast still burning on its way sets it off there (`slid`), and a blast due where it is sliding to is urgent. (3) Four Hards, seed 48: a rival's thrown bomb landed in a blast and went off there, but the danger map put its blast where it would have stopped, two tiles on, and the Hard thought its one way out blasted. Now a blast that catches a sliding bomb on its way sets it off where it is then (`path` in `dangerMap`). (4) Normal v Hard, seed 59, and (5) four Hards, seed 10 again: the walls (above). (6) Three Hards and the stand-in, seed 56: a Hard boxed in, with a way out its danger map could not see: `lastDitch`. (7) One of each, seed 351: a kick worked out in advance did not happen, as a rival had stepped into its lane while the Hard slid back to it: `scriptOk`. (8) Three Hards and the stand-in, seed 11: the first `scriptOk` gave up a drop-and-kick half way, leaving the Hard beside the bomb it had dropped to kick; now it gives up only for a way that works. (9) Three Hards and the stand-in, seed 63, was the script's: a Hard shut in by a rival's bomb, whose shield took a plane's bomb and whose half second of safety ran out in the middle of its own flames, its bomb already gone off; the script now keeps bombs that have gone off while their flames burn, its own and rivals' (`burning` in `playMatch`). All gone; every run on all three maps reads 0. Over 120 other arenas four Hards blast themselves about once on Midnight too (1 of 480 robots), so 0 here is the same bar as before, not a promise.
- **The Wild West packed with bricks (25 November 2026, the evening).** With bricks on the railway and trains every 8 to 12 s, three more turned up. (1) The `solo` and `alone` runs counted any robot out as "blasted itself", a train included; they now leave trains out (counted at the end). (2) Four Hards, seed 12: a Hard threw two bombs one after the other along the same row; the first landed where the second was headed, so the second bounced on two tiles further, onto the end of a rival's way out. That rival had worked out where the second would land from the bombs on the ground alone, so it thought the far end safe. A real fault, and not the Wild West's: where a thrown bomb lands now counts another bomb in the air that will land first (`landing` in `foresee`). (3) One of each level, seed 13: a Hard's way out of its own bombs was a pocket of the railway between crates; the train's warning started after it had dropped them, and the pocket became the train's path. The script now counts a train whose warning came after the bomb as shutting the line, like a rival's bomb dropped since (`train` in `shutIn`).
- **Slipperier ice (26 November 2026).** With robots sliding up to 1.7 tiles and bombs further, the first runs put 41 robots under "blasted itself" on Frozen Lake. Most ran their way out to its last tile and slid on past it into the blast beyond, or let go too late or too early: `coastTo` and `legOk` (above). Of the rest: (1) the script put a thrown bomb that bounced on where it was headed, not where it came down (`downAt` in `playMatch`); (2) four Normals, seed 1, three Normals and the stand-in, seed 3, and four Hards, seed 23, were rivals' bombs dropped after theirs, shutting their way out; finding it shut, each slid on into a dead end behind its own bomb, and the script, searching only from where it was caught, could not get past that bomb to see the rival's. It now searches from where it dropped the bomb too. (3) One of each, seed 352: a Hard kicked a bomb down a column at a rival and dropped another behind it; the rival stepped into the column, the kicked bomb bounced off it, came back and set off the one behind, which caught the Hard: `slideMayReach` (above).
- **The Factory (26 November 2026).** Before the CPU players knew the belts, four of a level put 21 Beginners and 23 Normals under "blasted itself" in 15 rounds each: they stood still on belts and were carried into blasts, and timed their ways out at walking speed. With the belts in their sums: (1) a Normal flew its laptop's plane from a belt and was carried into its own blast: no plane from a belt. (2) A Hard, carried along a belt, lined up with an opening every tick and was carried off it again, for ever: the rules now let a robot go when it is lined up to step off (it was the same for people). (3) A Normal escaping down a column was shut in by its own bomb, riding along a row into the tile it was heading for: `occ`. (4) A Beginner was caught by its own bomb, held up on the belt behind a robot pinned against a box, a tile short of where it expected it: `standing`. (5) A Hard against a Normal, seed 31: not replayed; it was gone after (3) and (4). (6) Later that day, with decoys and trip wires under the bricks, six more one against one: a Hard (and, the same way, Beginners and a Normal) dropped a bomb a tile further along a belt than it had worked out its way out from, because the belt carried it over in the tick it pressed A: they now drop only where the bomb will really be. And the first wire guard kept a Hard from stepping off a belt beside its own wire, as it played letting go there for a second and a half: on a belt only the next tick counts.

One weakness the replays showed and that is still there: a CPU player with no safe route left stands still. Trying anyway would sometimes save it, and that is not built.

## What is not known yet

- **How they feel to play against.** The numbers say they are safe and that the levels are in order. Whether Beginner is easy enough, or Hard too mean, for a person on a phone has to be found by playing.
- **Whether the square now feels like a fight.** Between Normal or Hard CPU players the stall is gone in these runs. Against a person it has not been played: pressing may feel fair, or it may feel like being rushed the moment the timer runs out. `emboldened` in `src/bot.ts` holds the numbers to turn down if so.
- **Beginner still stalls.** About a third of rounds between four Beginners, and between three Beginners and the stand-in, were still going 2 minutes after the blocks stopped. That was asked for (Beginner does not press), and against a person it is the person who has to finish it.
- **The stand-in player is not a person.** A Beginner CPU player never walks into a blast it has noticed. People do.

## Changing them

- To make a level harder or easier, change its line in `LEVELS`. `hunt`, `attack` and `attackReach` are the ones that change how often it comes for you; `think` and `notice` change how sharp it is. For the laptop's plane: `fly` (how often it takes off), `lead`, `slop` and `carry` (how well it aims); run `npx tsx experiments/pilot.ts` after changing them.
- After any change run `npm test`, then `npx tsx experiments/cpu-matches.ts` (about fifteen minutes), and the same with `solo`, `versus` and `alone`. The "blasted itself" columns should stay at zero, and anything that lands in them should be replayed before it is believed.
- `src/bot.ts` follows the same rules as `src/sim.ts`: no browser features, no `Math.random`, no clocks. Its randomness comes from a seeded generator kept in each bot, so the same seed gives the same match, and a server will be able to run CPU players for online games.
- The checks are in `tests/bot.test.ts`.
