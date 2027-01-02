# Controls

How the game is controlled, how the swipe pad turns a moving thumb into a direction, and how to tune it.

- The swipe pad's logic is in [`src/swipe.ts`](../src/swipe.ts).
- The wiring to touches, keys and game controllers (one `PadReader` each) is in [`src/input.ts`](../src/input.ts); the keys and buttons each action starts with are in [`src/bindings.ts`](../src/bindings.ts); getting round the menus with a controller is [`src/padnav.ts`](../src/padnav.ts); changing keys and buttons in Settings is [`src/remap.ts`](../src/remap.ts).
- What the robot does with a direction is in `movePlayer` in [`src/sim.ts`](../src/sim.ts), described under "Turning" in [GAME-RULES.md](GAME-RULES.md).

## The layout

<p align="center">
  <img src="screenshots/play.png" alt="Upright phone, left thumb steering: arena on top, swipe pad bottom left, B over A bottom right" width="220">
  <img src="screenshots/right-thumb.png" alt="Upright phone, right thumb steering: swipe pad bottom right, B over A bottom left" width="220">
</p>
<p align="center">
  <img src="screenshots/sideways.png" alt="Phone held sideways: swipe pad down the left edge, B over A down the right edge" width="430">
</p>

On a phone held upright the top bar comes first (the scoreboard and the timer are in it), then a blank line one block high, then the arena, and the controls fill everything below it:

- **Swipe pad:** two thirds of the width. The cross in the middle only shows which direction is being read. It is not a button and you do not need to touch it.
- **B:** on the other side, at the top. Lifts a bomb, then throws it (needs the glove). Holding a laptop, B flies its plane instead (see Flying the plane, below). Holding a trip wire, standing between two solid blocks, B strings it there (see Stringing a trip wire, below).
- **A:** below B, the larger of the two. Drops a bomb.

Which side the pad is on is a setting, **Steering thumb**. With *Left thumb* (the default) the pad is on the left and B and A on the right. With *Right thumb* the same layout is mirrored.

Held sideways, the pad runs down one edge and B and A down the other, either side of the arena. The panels are see-through.

The **scoreboard** is in the top bar: four heads, two on each side of the timer, each with its player's name over it and the rounds that player has won to its right, and a crown on whoever is in the lead, every robot on its side in a teams match (see [GAME-RULES.md](GAME-RULES.md)). The two pairs and the timer share the room left of the quick chat and menu buttons, so the timer sits a little left of the middle (until 24 November 2026 the far left was kept clear to match the menu button). Held sideways, the four sit in a row under the timer, over the column beside the arena.

The line under the top bar is blank, kept for information to come. It is exactly as tall as one block of the arena (`INFO_ROWS` in `layout()` in `main.ts`). The scoreboard was in it at first, with the numbers under the heads; it moved up beside the timer in play-testing. Making room for the line moved the arena and the controls down by one block: the swipe pad and A are one block shorter than they were, and B is the same size, one block lower. Held sideways there is no such line; the arena already fills the height.

The **timer** is in the middle of the top bar, counting down the round. It turns amber for the last 30 seconds and red for the last ten, and stays at 0:00 in red once the blocks start to fall. The **menu button** (three bars) is at the top right. It used to say Menu; it was made narrow so the scoreboard fits beside the timer. Held sideways, the timer sits over the column beside the arena instead, because the arena fills the full height.

There used to be a strip at the top left showing your bombs, blast length, speed, boot and glove. It was removed to make room for the timer. The shield and the curse are still shown on the robot itself.

The caption on the swipe pad ("11% sensitivity", or "Steer the plane" while flying) is centred along its bottom edge.

## The lobby, Settings and the menu

<p align="center">
  <img src="screenshots/lobby.png" alt="The lobby's Players page" width="200">
  <img src="screenshots/lobby-match.png" alt="The lobby's Match page: arena and rules" width="200">
  <img src="screenshots/settings-controls.png" alt="Settings, the Controls page: Steering thumb and Swipe direction" width="200">
  <img src="screenshots/settings-gamepad.png" alt="Settings, the Gamepad page: the buttons, Rumble, and how other controllers join" width="200">
  <img src="screenshots/menu-paused.png" alt="The menu opened in the middle of a round" width="200">
</p>

**Local** on the title screen opens the **lobby**, where a match is set up. It has two pages, **Players** and **Match**. The page names along the top switch pages, and on the Match page a **‹** at the top left, beside them, goes back to Players. There is no bar fixed at the bottom: each page ends with its own button, there once you scroll down. The Players page ends with **Next ›**, dim until you press **Ready** and lit after, which goes on to the Match page; Ready itself becomes **Next ›** too, and tapping **Match** along the top works as well. The Match page has **Start** right under the arena picture and again at the end, after the rules. Either Start, when you are not ready, asks first. On a wide screen both pages show side by side.

- **Players:** your robot, with ‹ › either side, a dot for each colour under it, and a sideways swipe anywhere on the robot's panel (it counts once the finger has gone a short way, and a swipe that starts on a dot or on Ready does not press it): three ways to pick a colour. Each colour is a robot with its own name (Auric, Onyx, Fizz, Volt, Blaze, Tango, Frost, Gizmo, Vortex), shown over the dots and on the cards. The **pencil** beside that name lets you type your own name in its place. It shows on your robot, and becomes yours when you press **Ready** (or double-tap the dot): a **P1** tag pops up under it, your card shows **✓ Ready**, and the Ready button becomes **Next ›** (on a wide screen, where both pages show, it says **✓ Ready**). **P2** to **P8** sit under the CPU players' colours, and CPU players are always ready. Take a CPU player's colour and it gets the one you had. Picking another colour takes Ready away until you press it again. This page has no Start. Then a card for each player. Along the foot of every card is its **victory dance**, marked **Emote** in small letters over its name (♪ Party, Spin or Wave), what that player does on winning a round: its ‹ ›, or a swipe along the row, change it, and the card's robot then does it once through (tap the dance's name to see it again). Each card has a ‹ › row for each thing to pick along its foot: **Team** (in a teams match), **Level** (a CPU player; it goes round, so › past Hard is Beginner again and ‹ before Beginner is Hard, since 26 November 2026) and **Emote**; a swipe along a row does the same. Tap a CPU player's **robot** for its next free colour. In a teams match with Team size **Custom** (the default), everyone starts on a team of their own; pick a colour another robot has on the Team ‹ › and it joins that team (its card stays where it is), so any mix can be made; **Even out** then evens out the teams there are, keeping their colours. With **Teams of 2 or 4** the cards sit two to a row and **the row is the team**, tinted in its colour; a card's Team ‹ › change **that one player's** team, through every colour (its row's colour puts it back with its row). Tap where a robot's **name** is for the next colour: in Custom its whole team takes the next free one; with Teams of 2 or 4 **its whole row** takes the next one, another team's too, which puts the two rows on one team (rows of one team are drawn joined). **Hold a card down and drag it** onto another (with a mouse, just drag): in Custom it sits beside that robot and joins its team; with Teams of 2 or 4 the two swap seats. Drop it on Add CPU player for the last seat. There is no panel for a CPU player any more. The **bin** on a CPU player's card removes it at once (Add CPU player brings one back). **Add CPU player** adds one, up to seven (eight players in all). With more than six players the arena grows by two tiles each way. **All CPUs** sets every CPU player's level at once.
- **Match** (the host's): the map, with ‹ ›, dots, or by **holding the map and dragging it** sideways from anywhere on its panel: it follows your finger, lifting and tipping as it goes, with the next map coming in from the other side; bring it back and nothing changes, let go past a third of the way or flick it and it flies off as the next map settles in; the picture fills the space between the arrows, and under its name is just its size, such as 13 × 11 (Compact 11 by 9 tiles, Classic 13 by 11, Big 15 by 13; the picture is the real arena, with the bricks the rules ask for), then the rules, in groups under small labels: **Round time**, **Winning**, **Lives**, **Arena** (Brick density, Power-up density and Custom power-ups) and **Start items** (Custom start). The rules: Round timer (a switch; when on, Round length and Closing in appear under it; picking an arena puts in its own round length and closing speed), Rounds to win, Lives, Post-Mortem Behavior (a switch, off by default; when on, Angel with Angels come back, and Zombie under it), Brick density and Power-up density (sliders), Custom start (a switch; Bombs, Blast and Speed under it), Custom power-ups (a switch; under it a block for each power-up: its picture, name and what it does, its own switch, or Always on for the extra bomb and the flame, and How often under it while it is on). When anything in a group differs from its defaults, a slim **↺ Reset** chip shows at the end of that group's label; it puts back only that group's settings at once, and the group's cards glow once. **Reset all settings to default**, at the very foot, puts back every one of them, and asks first.
- Every slider has − and + beside it, and every setting is saved on this device as it changes.

**Settings** are your own and change nobody else's game. Open them with the gear or the speaker in the lobby, or with Settings in the menu during a match. Four pages, with a slim Done in the middle of the bottom bar and the pages either side of it:

| Page | What is on it |
|---|---|
| **Controls** | Two groups: **Steering** (**Steering thumb** and **Movement sensitivity**, both described below) and **Visibility** (how strongly the touch controls show). Each group shows a **↺ Reset** while it differs from its defaults, and **Reset all control settings to default** at the foot asks first. |
| **Sound** | **Volume**: sound effects on or off, with the volume under it when on. Then a switch for each sound, with ▶ to hear it, in five groups: **Bombs** (dropping, blast, kick and throw, lift and land), **Power-ups** (power-up, shield, curse), **Falling blocks** (about to fall, landing), **Knockouts and wins** and **Trains and TNT** (the crossing bell, the train, a barrel of TNT; the Wild West's, 25 November 2026). Each group has the same **↺ Reset**, and **Reset all sound settings to default** is at the foot. |
| **Graphics** | Sharpness (Sharpest, Balanced, Battery saver), Ghosts on or off, Less movement. |
| **Gamepad** | Two parts, each under its own label. **Controller**: which controllers are connected, the **Buttons** for each action, **Rumble**, and two short notes: the menu buttons, and how other controllers join. **Keyboard**: the **Keys** for each action, changed the same way as buttons (below). The keys were on Controls until November 2026. |

The **menu during a match** (the three bars at the top right, or Escape) pauses the round. It says whether the match is local, whether the round is paused or over, which round it is, the rules and the time left, and every player's state (in or out) and rounds won. Then **Resume** (back into the round, or back to its result), **Settings**, and the host's choices: **Restart** (the whole match again: everyone's score back to 0, round 1, same players and rules) and **Leave to the lobby**. Both ask first.

**Holding the menu button down** (about 0.4 s) opens the **quick menu** in place of the menu: a small panel under it with **Sound effects** on or off, the **Volume** under it, and **Movement sensitivity**. The round does not pause. A tap anywhere outside, or Escape, closes it; a plain tap on the button still opens the full menu, except while the quick menu is open: then it closes it. (The owner's ask, 24 November 2026.)

**Quick chat**: the speech-bubble button at the top right, just left of the menu button, opens a panel of five kinds of line along its top: **Hello**, **Taunts**, **Sorry**, **Hype** and **Custom**. The first four each have four ready-made lines; Custom has a box to type up to 40 characters and Send. A line picked shows for about 3.5 s in a bubble under your head on the scoreboard at the top (your name is over the head), edged in your colour, never down onto the arena or its walls; online, everyone in the room sees it under your head (someone not in the round, as a line at the top). One line every 1.5 s at most. The round does not pause; a tap outside closes the panel. (The owner's ask, 24 November 2026; at first the bubble was over the robot, in the way of the game, and the button was at the far left with four players or fewer.)

When a round ends, the result panel offers **Next round** and **Menu**. When someone has won the match it offers **Rematch** (same players and rules, the score back to 0) and **Lobby**.

Keys in the menus: Tab moves between buttons, ← and → change the setting in focus, Q and E turn the pages, and Escape goes back one step (closes a question or a panel, leaves Settings, resumes from the menu, goes from the lobby to the title).

## First person (test)

On **Match**, under the map, or in **Settings › Controls › First person**, use **View** to choose **First person (test)**. Its other settings (Controls, Eye height, Look down, Field of view, Turn speed, Mini-map, Rival arrows) show once it is picked. Hold the three bars during a round to switch back to **Top down**, change the control style or the lane pull, or adjust the eye height, look down, field of view and turn speed (added to the quick menu 14 December 2026, the owner's ask; Look down 15 December 2026). A tap still opens the menu. The view is saved on this device. In an online room each person chooses independently. On one shared screen the camera follows P1, and the other controllers keep their usual directions.

| Setting | Range | Starts at |
|---|---|---|
| View | Top down, First person (test) or Behind (test): first person from behind and above your robot, which is drawn | Top down |
| Controls | the thirteen styles below | Turn as you walk |
| Lane pull | Off, Settle, Finish the turn, Gentle magnet, Firm magnet, Magnet + finish, Notch, Smart magnet, Catch (Turn as you walk only) | Off |
| Camera back | 60% to 320% of a block behind (Behind only) | 160% |
| Eye height | 85% to 200% of a block | 104% |
| Look down | 0° to 45° further down than the usual slight tilt, to see the floor round your robot and where your bombs go (the owner's ask, 15 December 2026); the view never tilts past 80° down | 0° (the view as before) |
| Field of view | 45° to 130° across (widened 14 December 2026, the owner's ask) | 75° |
| Turn speed | 50% to 200% | 100% |
| Mini-map | Off or on, north up | Off |
| Rival arrows | Off or on | On |
| Rear view button | Off or on: a small button over the arena that looks behind you while you hold it ([below](#rear-view-the-owners-ask-1-january-2027)) | Off |

### Control styles (the owner's ask, 13 December 2026)

The first version only had tank turns and felt clunky, so there are thirteen to test (the last five since 1 January 2027, asked for with Behind in mind; they are in the one list, so First person has them too). Every style keeps the usual pad, keys, D-pad and stick, and every one has an invisible look area over the arena picture: drag across it to look left and right.

| Style | Walking | Turning |
|---|---|---|
| Turn as you walk (default) | Up walks the way you look (down the lane nearest it, since the robot stays on the grid), down backs up, still looking ahead. A diagonal (a slanted swipe, two keys, a stick) walks and turns at once. Your thumb is read like a joystick from where it first touched: rest it anywhere and nothing happens, push it up past about half way to walk. | Left and right turn on the spot, as fast as your thumb is far to the side (a little to the side turns slowly, all the way turns at full speed), so a thumb that drifts while you walk turns nothing. While you walk straight, the view eases back square to the lane. Left and right turn with no step, smoothly and steadily for as long as they are held (about half a second a quarter turn at Turn speed 100%), easing in, and coast to a stop wherever they are let go. (The owner's design, 13 December 2026, after trying: a press that walked that way and snapped the camera round; slowing at every 45°, which felt choppy; and a turn that walked as it turned.) |
| Turn as you walk, Lane pull | As Turn as you walk. | Settings › Lane pull (under Controls, for Turn as you walk) adds a subtle pull toward the four directions, to compare (the owner's ask, 14 December 2026). **Off**: as before. **Settle**: let go within 30° of a direction and the view glides the rest of the way. **Finish the turn**: let go and it carries on into the next direction you were turning toward, or back if you had turned less than 15°. **Gentle magnet** and **Firm magnet**: the turn slows a little (30%, 55%) as it passes each direction, then settles as Settle. **Magnet + finish**: a gentle magnet, and let go, it finishes the turn. **Notch**: the turn stops for a moment (0.12 s) at each direction, like a click. **Smart magnet**: Magnet + finish, but only toward a way the robot can walk from its square right now, so it catches openings and passes walls (with Catch's pull). **Catch**: Magnet + finish, but the pull only catches the direction you are turning toward (a narrow bell on the side you leave by), so a turn starts freely. Let go and the view now glides in quicker (about 0.4 s rather than 0.6 s). Only the four directions pull, never the 45° marks. |
| Astra move 1 | Hold up to run. Follow bends automatically, go straight through crossings and wait at a T. Pull down once to turn around and run back. Lift to stop. | Lean left or right to choose a branch. Once the gold arrow appears, you can straighten your thumb. Hold up and tap a side on keys or the D-pad. A side with an open path moves immediately, even from a standstill. |
| Turn as you walk (auto) | Swipe as in top down, read from the camera: up runs ahead, down backs up still looking ahead. | Swipe left or right while running and the robot takes the next opening on that side, as top down does (stepping back half a tile to one just passed), and the view turns into the new lane with it; held on, it runs on down that lane. Standing, or with no opening before it stops, a side turns you on the spot, so between two blocks you can face either; held on past a moment (0.22 s), it walks that way. Double tap anywhere on the pad to turn round (each tap under 0.25 s and under 14 px, the second within 0.35 s); on keys, press down twice. (The owner's ask, 15 December 2026.) |
| Turn as you walk (smart) | As Turn as you walk (auto). | As Turn as you walk (auto), with smart direction (the owner's ask, 15 December 2026): where auto would turn you a quarter turn on the spot, if both sides of your square are blocked (a block, a brick, a bomb or the outer wall) and the way back is open, as in a corridor or a dead end, a swipe left or right turns you round instead, swinging the way you swiped; held on past a moment (0.22 s), you walk back out. Running, a side swipe still takes the next opening on that side if the robot has one to take (beside the tile it is crossing, or ahead before its lane is blocked); with none, it turns you round at once. A run that stops with no opening turns you round if it stopped between two blocks. A very quick, small swipe keeps the quarter turn, so you can still face a wall on purpose: under 30 px along the swipe (about 5 mm) and let go within 0.1 s of the pad reading it. A swipe past 30 px turns round at once; a short one still held turns round after 0.1 s. (A thumb already resting on the pad while you hold a way needs 30 px before the pad reads a new swipe at all, so there a side always turns round; lift first for a quick small swipe.) Keys and a controller: a side always turns round there; Q and E, or LB and RB, still turn a quarter turn. A double tap on the pad, or down twice, turns round anywhere. With a wall on one side only, at a junction, or with nothing open behind either, a side turns a quarter turn as in auto. (Claude's numbers, `experiments/smart-turn.ts`, to be tried on a phone.) |
| Snap turns | Up walks the way you look. After a turn, keep holding and you walk the new way. | Push left or right and the view swings a quarter turn that way, down turns you round. A quick flick only turns. Your thumb is read like a joystick from where it first touched, and has to go clearly into a new way (8° past the border) before it counts, so a turn happens once per push. (The owner's ask, 14 December 2026.) |
| Corner steering | Up runs down the lane. Up and to a side takes the next opening on that side: you keep running until there is one, then go round the corner (if you only just passed one, you step back to it). One lean, one corner: lean again for the next. | The view turns with you as you round a corner. Left or right alone turns a quarter turn on the spot, down turns round. (Claude's take for the same ask, 14 December 2026: steering like a car on rails.) |
| Drag to look | Up walks where you look, down backs up, left and right step sideways. | Drag the arena. Past half way to the next lane, forward becomes that lane. |
| Swipe to turn | As Drag to look. | A long quick swipe across the arena, or across the swipe pad, turns a quarter turn. A swipe down the arena turns round. A swipe on the pad does not also step. |
| Drag to look (90° swipes) | As Drag to look. | A quick swipe across the arena turns exactly 90° that way, however long it is, and one up or down turns round. A slow drag looks about with your finger, for as long as it is there; let go and the view goes on to the next direction (or back, if it had turned less than 15°), so it always ends up straight. Swipes on the pad only walk. |
| Drag + smart | Your robot sets off at once, whichever way you swipe the pad, as in Drag to look (Turn as you walk (smart) turns on the spot first). Running, it takes the next opening on that side. | The view turns with the robot as it goes off to a side. Down backs up, still looking ahead. Where a side is shut, as Smart: a corridor turns you round, anywhere else a quarter turn to face it. |
| Drag + smart (2 blocks) | As Drag + smart. | The view stays as it is until you have walked two blocks one way, then turns to face that way; backing up too, when it turns round. In a corridor, left or right turns you round. |
| Drag + smart (nearest enemy) | As Drag + smart. | The view turns by itself to face the nearest enemy, and leans a little further their way when it has to, so they stay in the picture. |
| Lookout | Your robot sets off at once, whichever way you swipe, as in top down. Down backs away. | The view turns with you at a corner, setting off a moment before it. Backing away it stays forward, watching your bomb, and Behind's camera lifts. Swipe the way you are already running again and it turns to face it. Between two blocks, left or right spins you round, running. See [Lookout](#lookout-the-owners-ask-1-january-2027). |

- Keyboard: **Q** and **E** turn a quarter turn left and right in every style. With the rear view button on, **R** looks behind while it is held.
- Controller: the right stick looks left and right (in Swipe to turn, Drag to look (90° swipes) and Lookout a flick of it turns), **LB** and **RB** turn a quarter turn unless they are given to an action. With the rear view button on, the right stick pulled down looks behind.
- A scrambler reverses the directions as usual; in the styles that turn, it also swaps left and right turns.
- Tank turns, Zones (joystick) and Map directions were removed at the owner's ask, 15 December 2026.
- A places a bomb. B keeps its usual jobs. A carried bomb goes along the lane the camera faces, even if the turn is still finishing on screen. When you turn without walking, throwing can take a small step. The rules set the robot's facing from a walk request immediately before they throw.
- The compass shows which way you face. The lower left shows available bombs, range and the kit you hold. A countdown warns you about a bomb underfoot or in your hands. The optional map, names and arrows respect Blackout's darkness.
- A bubble raises the camera for the ride. Flying the plane temporarily restores top down. An angel looks into the arena from the wall with the usual wall controls. While down you can watch a surviving robot. When you rise as a zombie or return with another life the camera comes back to you. The end of the round shows the usual overhead celebration.

If WebGL is unavailable the game tells you and switches back to Top down. If the picture is lost for a moment (an iPhone sends the game to the background), the round carries on in top down and first person comes back when the picture does.

### The mixes of Drag to look and smart (the owner's ask, 1 January 2027)

What the three Drag + smart styles share:

- **Your robot only changes its way when you do something.** A swipe on the pad is read from the picture, and from then on the robot keeps going that way on the map until you lift or swipe again, however the view turns by itself meanwhile. Swiping the same way again, from a thumb that has come to rest (30 px further), counts afresh from where you look now.
- **Up walks where you look.** Drag the arena while you hold up and the robot goes round with the view. Left, right and down carry on as you sent them.
- **The view is yours while your finger is on the arena.** Nothing turns it by itself. Lift, and a moment later it is square to the blocks again. In Drag + smart a corner taken meanwhile is then followed. Facing the nearest enemy, it goes back to them 1.2 s after you let go.
- A double tap on the pad turns round, as in Smart (pressing down twice does so in Drag + smart only: in the other two it just backs up). Q and E, LB and RB turn a quarter turn.
- A swipe made just as the view starts to turn by itself is read from the picture as it was: it was made for what you saw then. In the 2 blocks style that also sends the view back.

| What | Number |
|---|---|
| A swipe that turns 90° | 24 px within 0.09 s at 0.4 px a ms or faster, mostly level; or a flick of 14 px let go within 0.2 s. Up or down, 36 px. |
| A slow drag let go | past 15° goes on to the next direction, less goes back |
| A turn nobody asked for just then | on the softer spring (0.22 s; a turn you ask for has 0.17 s) |
| The 2 blocks start again | at every change of direction, after a stop of 0.4 s, and after a look by hand |
| The nearest enemy | in a straight line. The one being faced is kept until another is nearer than three quarters of its distance. Your side and your own decoys do not count; rivals' decoys do (nothing gives them away), and so does the horde. On Blackout, only who is lit, and then where they were last seen for 3.5 s. With nobody to face it turns as in the 2 blocks style. |
| It swings to another direction | once they are 56° off the one it faces, for 0.2 s, and at most every 0.6 s |
| It leans | as far as keeps them within 60% of the way to the edge of the picture, at most 30° |

Over the same 40 rounds, walked by a Normal CPU player (`experiments/look-mixes.ts`), the view swung 58 times a minute in Turn as you walk (smart), 51 in Drag + smart, 11 in the 2 blocks style and 9 facing the nearest enemy, who was in the picture 88% of the time (39% in Smart). Claude's numbers, to be tried on the owner's phone.

### Lookout (the owner's ask, 1 January 2027)

The owner had tried the four new styles and wrote that they "didn't feel right either": he needs "something that feels just as easy and good as the base game for first person view". Auto and smart in Behind feel the best, quick 90° looks feel good, and after a bomb he sometimes wants to face the way he runs and at other times wants the camera to stay forward. Lookout is Claude's answer. The swipe chooses, and nothing makes you wait.

- **Every swipe moves you at once**, whichever way it goes, as in top down. (Auto and smart turn on the spot first.)
- **At a corner the view turns with you, and starts a moment before you get there**, so you look down the new lane as you turn into it. From the swipe until then it leans a little that way: the swipe was heard.
- **Swipe down and you back away with the camera forward.** From a bomb it keeps watching the bomb round the corner too, so you see the blast and what it leaves, and the way back is the same swipes as in top down. It follows you again once you go forward, or run on further than a hiding place. (That is Behind, whose camera can look over the blocks. In First person, at eye level, the view turns with you at that corner.)
- **Swipe down again, quickly, and the camera comes round to face the way you run.** You never stop. The same goes for any way you are already running.
- **Between two blocks, left or right spins you round and you run.** So where most bombs go down, one swipe chooses: down to watch, a side to turn and go. A side with an opening to take still takes it.
- **While you are not going where you look, Behind's camera lifts** and looks further down, so you see about two blocks behind you and into the lanes either side. Running ahead it comes back down.
- **Two quick swipes are understood however you think of them.** "Left, then up" (by the picture you are looking at) and "left, then right" (by the one to come) both take the next opening up the screen. A quick zigzag round a pillar hardly moves the camera.
- **Swipe the arena** to turn 90°, or up or down to turn round, as in Drag to look (90° swipes). Running ahead you go where you look; backing away you run on and only look. A double tap on the pad turns the view round where you stand.

| What | Number |
|---|---|
| The view sets off before a corner | 0.14 s (at Turn speed 100%), so it is half way round as the robot turns |
| The lean until then | 10° |
| The same way again counts as "face it" | within 0.45 s, or a brisk second swipe (0.3 px a ms or faster) from a thumb that never lifted: one creeping on does nothing. More of the same in a hurry changes nothing |
| A bomb being watched | up to 5.5 blocks ahead, 1.5 to either side |
| Further than a hiding place | 1.8 blocks sideways on end: then the view follows, on the softer spring |
| The camera lifts | from 0.1 to 1.1 blocks backed away: 0.7 of a block further back, 3 blocks over the eye, looking about 50° down. It comes down half a block after you go forward again, or 0.6 s after you stop with no bomb to watch |
| Beside the outer wall | the camera goes over it, up to 1.6 blocks out, and looks down past it (the older styles stop at the wall, on top of your robot) |
| Two swipes read either way | when the second comes within 0.35 s of the view setting off. Swipes only: on keys and a controller, up after left means run on |
| A zigzag the view does not follow | the next opening within 2.3 blocks leads back the way you were looking |

Made-up players did the same bomb drills in each style, on the real swipe pad (`experiments/lookout.ts`, 311 drills to hide and come back, 139 to run off):

| | Top down | Auto | Smart | Lookout |
|---|---|---|---|---|
| Hide and come back | 2.13 s | 2.24 s | 2.24 s | 2.13 s |
| Your bomb in the picture | 100% | 36% | 36% | 80% |
| The blast seen | 100% | 13% | 13% | 78% |
| Run off seven blocks | 2.87 s | 3.39 s | 3.60 s | 2.87 s |
| Running where you cannot see | 0% | 31% | 21% | 8% |
| With four speed power-ups and sloppy thumbs, wrong turns a drill (hide, run off) | 0.08, 0.09 | 0.15, 0.96 | 0.16, 1.06 | 0.08, 0.17 |

They show that it does what it is meant to, not how it feels. All the numbers are Claude's, to be tried on the owner's phone.

### Rear view (the owner's ask, 1 January 2027)

"A small rear view button to turn my head 180 degrees without actually moving my direction, just as a viewer." Switch on **Rear view button** under **View** (on Match, or in Settings › Controls › First person). A small round button with a car's mirror on it then sits in the corner of the arena nearest A and B, in First person and Behind, with every control style.

- **Hold it** to look behind you; let go to look ahead again. A **quick tap** is a glance of 0.7 s.
- Only the picture turns. Your robot keeps going, the pad is read as before, and a throw still goes ahead. The picture says **Rear view** while it is turned.
- On a keyboard, hold **R**. On a controller, pull the right stick down.

### Astra move 1

In First person or Behind, choose **Controls › Astra move 1**. The same option is in Quick settings. The game saves the choice on this device.

Try holding forward, nudging to the right before a crossing and sliding back to forward. A gold arrow under the crosshair shows the turn in memory. A short lean lasts up to two tiles, or keep leaning to wait for the opening. Leaning the other way replaces the choice. To ask for a second right, straighten and lean again. Lift to cancel. A turn that has already happened carries on down the new lane while you hold.

The camera follows the robot once it reaches the corner. Pull down to head back immediately, even during a camera turn. A held pull reverses once. For a turn on the spot use the arena, Q/E or the controller shoulders. Ice, belts, the scrambler and throws still use their usual rules. Astra never steers based on nearby rivals or predicts danger.

| Thumb or camera setting | Value |
|---|---|
| Full vertical push | 34 CSS pixels from a floating centre. Left and right stay relative to the initial contact. |
| Start and release | 40% and 24% of a push, about 14 and 8 pixels |
| Lean and straighten | Sideways travel at least 72% of forward travel, then below 46% to rearm |
| Reverse | Downward travel at least 1.55 times lateral travel, then below 0.46 times to leave the reverse sector |
| Camera spring | 0.085 s at Turn speed 100%. The new corridor is about 95% in view in 0.2 s. |

## Flying the plane

Holding a **laptop** (a power-up: see [GAME-RULES.md](GAME-RULES.md), Laptop), **B** is the laptop. The B button glows blue and says so: a laptop picture beside the B and **Fly plane** under it.

- **B** takes off. Your robot stands still while you fly.
- **Steering:** the plane never stops, turning smoothly. With **Inverse plane controls** on (Settings › Controls › Steering, the default since 19 November 2026, the owner's ask), you steer it like a pilot: hold left or right, on the swipe pad, the keys, the D-pad or the stick, and it turns to its own left or right, whichever way it is flying, for as long as you hold it (flying down the screen, left turns it towards the screen's right); up, down or nothing flies it straight on. The pad's usual four-way reading (its aims and Movement sensitivity) decides whether a swipe is left or right. With the setting off, it goes the way you point, as below. On the swipe pad it follows your thumb: the way it points from where your stroke began, so a stroke that curves steers the plane round with it, and a thumb kept still at the end of a stroke keeps pointing that way. Lifting the thumb lets the plane fly straight on. With keys or a D-pad it goes eight ways (two arrows together for a diagonal); with a stick, any way it leans. The robot's own swipe reading (the four aims and Movement sensitivity) plays no part.
- **A** drops the plane's one bomb (three until 23 November 2026). The A button says how many are left ("Drop · 1 left").
- **B** again lands the plane ("Land" on the B button). It also lands by itself after 6 seconds (16 until 23 November 2026), or half a second after its bomb.
- Nothing shows where a bomb will land: you judge it by eye. A bomb carries on about a tile the way the plane was flying as it falls.
- The plane always takes off heading for the middle of the arena, whichever way the robot faces (the owner's ask, 23 November 2026).
- The plane flies at 3.3 tiles a second and turns at most about 122° a second, so a swipe turns it in a curve about 15% tighter than at 93.75° (the owner's ask, 24 November 2026: tighter again and slightly faster; it was 3 tiles and 93.75° a second, its circle 10% tighter than at 84° at his ask the day before; before that he asked for it slower and turning less, 19 November 2026: it was 4.8 tiles and 169° a second).
- While flying, the caption on the swipe pad says **Steer the plane**, and a one-line tip over the arena explains it the first time you pick a laptop up in a match.

Online, your steering is sent with your presses, in 64 ways (`IN_AIM` in net.ts: see [ONLINE.md](ONLINE.md)).

## Stringing a trip wire

Holding a **trip wire** (a power-up: see [GAME-RULES.md](GAME-RULES.md), Trip wire), stand on a tile with a solid block on each side (any tile between two pillars, or between a pillar and the outer wall) and press **B**. While you can, the B button glows tan and says **Set wire**, with a picture of two posts and a wire, and a faint wire shows on your tile where it would go. Anywhere else B does what it always does. What B does, in order: throw the bomb you carry; string a wire, where one can go; fly the laptop's plane; lift a bomb.

Walk off the tile to arm it. After that it goes off whoever walks into it, you included, so remember where yours are.

## Decoys

A **decoy** (see GAME-RULES.md, Decoy) needs no button: its two copies of your robot walk whenever you walk, one the same way, one the opposite way, for 15 seconds. On your screen they are a little see-through, so you can tell which one is you.

## As an angel or a zombie

Out of lives, with Post-Mortem Behavior on and **Zombie** picked in the lobby, you get up again as a zombie and play as usual: move, and **A** drops your one small bomb. B does nothing. A short line over the arena says so the first time.

Out of lives, with Post-Mortem Behavior on and **Angel** picked, you are an angel on the arena's outer wall (see GAME-RULES.md, Lives and angels). The same controls work: the pad (or keys, or stick) glides you round the wall, and **A** throws, further the longer it is held, with a ring showing where it will land. A short line over the arena says so the first time in a match. Once you are an angel there is no knocked-out panel; the round goes on until it is decided.

## Keyboard and game controller

On a computer the touch controls are hidden and the keyboard is used. An Xbox controller (or any controller the browser knows as a standard one) works too, for playing and for every menu; it is noticed as soon as one of its buttons is pressed. These are what each action starts with:

| Action | Keys | Controller |
|---|---|---|
| Move | W A S D, or the arrow keys | Left stick or D-pad |
| Drop a bomb (A) | Space, J or X | A or RT |
| Lift and throw (B) | Shift, K or Z | B or LT |
| Pause, open the menu | P (and Escape, always) | ≡ (Menu) |

In the menus with a controller: the stick or D-pad moves the highlight, and held it keeps going; on a slider or a ‹ value › setting, left and right change it. **A** presses the highlighted button, **B** goes back one step, **LB** and **RB** turn the pages, **Y** is Ready in the lobby, and **≡** is Start in the lobby and opens or closes the menu in a round. The controller shakes (rumble) when your robot is knocked out and when a blast goes off within two tiles of it, unless Rumble is off in Settings › Controls.

**Hints follow the last thing used.** After a controller button, small chips show which button does what (B on the back arrow, Y on Ready, ≡ on Start, LB on the lobby's ‹ and LB and RB on the Settings page arrows) and the highlighted button has a clear outline. After a key, the chips show the keys instead (Q, E, Escape). After a touch or a click, they go.

### Changing keys and buttons

Keys and buttons are both changed in **Settings › Gamepad**, buttons under Controller and keys under Keyboard. Each action has a row of boxes: up to three keys and up to two controller buttons. Tap a box (or highlight it and press A or Enter) and press the new key or button. A box with + adds one more. While a box is waiting:

- **Backspace** or **Delete** empties it; **Escape** leaves it as it was; tapping it again leaves it too. After 8 seconds with nothing pressed it gives up.
- A key or button that another action already has asks first: **Swap** gives that action this box's old one (or, if the box was empty, it just moves).
- Escape and Tab keep their own jobs and cannot be given to an action. The stick and D-pad always move. The menu buttons above (A pick, B back, LB and RB pages, Y Ready, ≡ Start) stay the same in the menus whatever is changed: changing buttons changes only what they do in a round.
- **Reset** beside Keys (or Buttons) puts them all back, and asks first.

Changes are saved on this device. Every controller uses the same buttons.

### Playing together on one screen (couch play)

Every extra controller can be another player on the same screen.

- **Which controller is yours (P1):** the first one you use outside the lobby, for example to press Local on the title screen. In the lobby a controller nobody has yet becomes yours if you use its D-pad or stick first.
- **Joining:** in the lobby, press **A** (or ≡) on a controller that is nobody's yet. That player gets a card after yours, P2, P3 and so on, before the CPU players (who move up a number), and a tag under their robot's dot. The lobby shows a card saying "Another controller? Press A on it to join" while there is room. If you are on the keyboard or touch screen, a controller picked up next to you joins this way; if it was meant to be yours, press B on it to leave, then use its D-pad.
- **On their card, with their controller:** left and right pick a robot, **up** and **down** pick their victory dance (their card does it), **A** or **Y** is Ready, **B** takes Ready away or, when not ready, leaves. Robots worn by other people here are skipped, and taking a CPU player's robot gives it theirs. Your colour dots for robots other people here wear cannot be picked. The bin on their card removes them.
- **Room:** eight players in all. When the match is full, a player who joins takes the last CPU player's place, and the bar says so. A match with another person here needs no CPU players at all; if everyone else leaves, a CPU player comes back.
- **Start** asks first if anyone here has not pressed Ready (**Ready & Start** readies them with the robots they are showing).
- **In a round:** each controller drives its own robot and shakes for its own robot. Anyone's ≡ opens and closes the menu, which you work. The round goes on while anyone here is still in; once everyone here is out and CPU players are still fighting, the result says so, and Next round gives the round to one of them at random. Results name people by robot (or your typed name) and P-number, such as "Volt (P2) wins the round".
- Players who join are not saved: they join again next time. A controller unplugged in the lobby leaves; unplugged in a round, its robot stands still.

## Using the swipe pad

1. Put your thumb down anywhere on the pad.
2. Swipe the way you want to go. The robot starts moving.
3. Keep your thumb down to keep going. You do not have to keep swiping.
4. To turn, swipe another way from wherever your thumb is now.
5. Lift your thumb to stop. (On Frozen Lake's ice the robot slides on first, further the faster it is: below, **On ice**. On the Factory's belts, a belt carries it on: below, **On belts**.)

"Left, then down" in one continuous movement works: the robot turns when your thumb does.

Things the pad deliberately ignores while your thumb is resting on it:

- **Small movements.** Wiggles and little flicks that stay inside a small zone round your resting thumb do nothing.
- **Slow drift.** If your thumb creeps across the pad, the zone creeps with it.
- **Bounce-back.** The small rebound at the end of a quick swipe does not turn you round.

## Fingers the phone loses track of

*`dropTouches`, `staleTouches`, `reset` in input.ts (27 November 2026, the owner's two reports)*

A phone does not always say a finger was lifted: the menu opening over the controls while a finger is on them, the app going to the background, a system swipe. Until then the pad believed the old thumb was still down and ignored every new touch, so the robot kept pushing the last way swiped (stopped against a bomb, it looked stuck between two bombs), and A stayed held into the next round, where its first tick read it as a fresh press and dropped a bomb. Now:

- a finger coming down when it is the only one on the screen (the browser's own list of touches) lets go of any other finger the pad, A or B still think is down, and the new finger steers at once;
- starting a round, Restart, Resume and closing the menu let go of every finger and key held, so A and B count only once pressed afresh (a held key's auto-repeat no longer counts as a press);
- losing a finger's capture ends its touch.

Two fingers really down (thumb on the pad, A tapped) are not affected. `experiments/stuck-fuzz.ts` plays rounds pressing at random on every map and found no way in the rules to be shut between two bombs side by side.

## How the pad reads a thumb

The pad answers two separate questions.

### 1. When has the thumb started a new stroke?

**From a resting thumb.** A thumb that stays within 6 px for 120 ms counts as resting. A resting thumb has a **quiet zone** round it, 30 px in radius at the Normal setting, which is about 5 mm on a phone. Nothing inside the zone counts. A stroke starts when the thumb leaves the zone. Every time the thumb comes to rest, the zone re-centres on it, which is why slow drift never adds up to a stroke.

**From a fresh touch.** Before the robot has been given any direction, the first stroke registers after 14 px, so starting off feels quick.

**In the middle of a swipe.** Once a stroke has started, the pad follows it as a straight **leg** in whatever direction the thumb is really travelling. A new leg starts when the thumb either:

- breaks away **sideways** from the leg by 24 px (this is the "left, then down" turn), or
- comes **back** along the leg by 30 px (a deliberate reverse).

Both distances are measured against the stroke's own line, not the screen's, so a turn needs the same thumb travel whichever way the stroke was leaning. A gently curving stroke does not count as breaking away: the line follows it.

### 2. Which of the four directions is that stroke?

Whichever of up, down, left and right the leg points nearest to. Three details matter:

- **The whole leg is judged**, not a few pixels of it. A first stroke that registered at 14 px is still being read until it is 36 px long. If the longer look clearly disagrees with the first read, the direction is corrected.
- **The robot's current direction plays no part.** The same swipe always gives the same answer. (An earlier version favoured the axis the robot was already moving along, which made sideways swipes read as up or down.)
- **"Nearest" is measured against aims that lean.** A thumb pivots at its base, so quick swipes lean: with a left thumb, left drifts up and right drifts down. Each direction has an *aim*, the screen angle its swipes are expected to point at, and a stroke counts as the direction it is aimed nearest to. All four aims lean the same few degrees, set by Movement sensitivity (0% to 25%, 0.45° a percent: 11%, the default, is 4.95°; see [SWIPE-HISTORY.md](SWIPE-HISTORY.md)): clockwise when the left thumb steers, anticlockwise when the right thumb does. The aims change only which direction a stroke counts as. They never change how far the thumb has to travel.

### Nothing is lost between frames

The game reads the controls 60 times a second. A quick flick or a tap on A or B can begin and end between two of those readings. `src/input.ts` remembers any new direction or button press until the game has read it once, so even the shortest tap counts.

## The settings on Settings › Controls

<p align="center">
  <img src="screenshots/menu-settings.png" alt="Settings › Controls: Left thumb on, and Movement sensitivity at 11%, the percentage over the slider's circle" width="300">
</p>

### Steering thumb

Which thumb you steer with, a two-sided switch (the side in use is filled in and tagged **On**). The swipe pad goes on that side of the screen and A and B on the other.

| Side | Layout |
|---|---|
| **Left thumb** (default) | Pad on the left, B over A on the right |
| **Right thumb** | Pad on the right, B over A on the left |

The two thumbs are mirror images. Each pivots at its own bottom corner of the phone, so a left thumb's quick swipes lean clockwise and a right thumb's lean anticlockwise. Movement sensitivity leans the right way for whichever thumb steers.

### Movement sensitivity

How far a swipe can curve and still count as the direction you meant: a slider from **0%** to **25%** in steps of 1%, with − and + beside it and the percentage in small type over its circle, following it (the owner's design, November 2026, in place of the Standard / My thumb switch and Match my thumb; first three steps, then percentages at his ask, 18 November 2026). Each percent leans the four aims 0.45° (left thumb clockwise, right thumb anticlockwise), so 25% is 11.25°.

| Setting | Lean | |
|---|---|---|
| **0%** | 0° | Swipes read dead straight |
| 4% | 1.8° | Where the old Low (2°, the owner's own measured thumb) went |
| **11%** (default) | 4.95° | Where the old Medium (5°) went |
| 18% | 8.1° | Where the old High (8°) went |
| **25%** | 11.25° | Thumbs whose quick swipes curve a lot |

While you play, the caption along the bottom of the swipe pad says what it is set to ("11% sensitivity"). A Low, Medium or High saved before became 4%, 11% or 18% (`OLD_SENS`), and a setting saved by Match my thumb before it was taken out became the nearest percentage (`controls3` is read once).

The settings are saved in the browser on that device and load by themselves next time. They do not travel with the game to another phone. If a browser refuses to save anything, the tab says so.

### Swipe length is not a setting

How far you have to swipe to turn is fixed: the quiet zone is 30 px, a sideways turn mid-swipe takes 24 px and a reverse 30 px. On a phone, 5 to 6 px is about one millimetre. The first swipe after touching down needs only 14 px, so starting off stays quick.

The menu used to offer a choice here, first five levels and then three (Short, Medium, Long). Medium felt right in play-testing, so the choice was removed and Medium became the only size. A swipe length saved by an older version is ignored. The pad's code can still scale its distances (`scale` on `SwipePad`); nothing in the game changes it.

## Turning in the maze

A direction from the pad is only half of a turn. The robot can only go sideways where there is an opening, so the rules decide where the turn happens:

- If the tile the robot is standing on has the opening, it turns there.
- Otherwise it keeps running and takes the **next opening ahead**. It never doubles back to one it has passed.

So you can swipe early for a turning that is coming up. The full list is under "Turning" in [GAME-RULES.md](GAME-RULES.md).

One thing looks odd until you know why: if the robot is **standing still** between two openings and you swipe sideways, it first steps up or down to the nearest opening. It has to, because that is the only place it can go sideways from.

The robot **looks** the way you swiped straight away, even at a block and even while it is still on its way to the opening.

Between two blocks there is one more rule. A **quick swipe** at a block turns the robot to look at it and does not move it, which is how you aim a throw over a block. A swipe **held** for longer than 0.15 seconds sends it to the opening on the next tile and round the block, as before. The pause is `LOOK_TICKS` in `sim.ts`. It only applies when the robot is standing still and would have to leave its tile; a running robot, or one with an opening on its own tile, turns without any pause.

## On ice

On the Frozen Lake map (25 November 2026, the owner's design) the robot slides when you lift your thumb, further the faster it is: about a third of a tile at the starting speed, then more with every speed power-up, up to 1.7 tiles at top speed, over a quarter to two thirds of a second (made more slippery on 26 November 2026 at the owner's ask; at first it was a fifth of a tile to under half). To stop on a tile at speed, let go before you reach it. Swipe back the way you came and it slides on first, looking the new way, then walks back. A turn to the side works as on any map, and so does starting off: a short tap at top speed still starts at full speed, so it may carry the robot more than a tile. The pad itself reads swipes exactly as everywhere: only what the robot does with them on ice is different (`iceMove` and `glide` in `sim.ts`, the numbers in GAME-RULES.md › Frozen Lake's ice). How it feels has not been tried on a phone yet: if stopping feels sluggish or slippery, `ICE_GRIP` is the number (bigger stops sooner).

## On belts

On the Factory map (26 November 2026, the owner's design) four conveyor belts cross the arena. Standing on one, your robot is carried along it at 1.3 tiles a second; walking with it, you go faster, against it about half speed at the start. Walking across a belt you are not dragged sideways, and when you ask to turn off a belt at an opening, the belt lets you go once you are lined up with it, so you can always step off (at first it carried you off the opening every time, and you could not leave it). When the alarm sounds and the beacons flash, the belts stop for half a second, then run the other way. The pad reads swipes exactly as everywhere (`beltCarry` in `sim.ts`, the numbers in GAME-RULES.md › The Factory's conveyor belts). How it feels has not been tried on a phone yet: if the belts feel too strong or too weak, `BELT_SPEED` is the number.

## Tuning it in the code

Every distance is a named constant at the top of `src/swipe.ts`.

| Constant | Value | What it controls | Symptom it fixes |
|---|---|---|---|
| `START` | 14 px | Thumb travel before the first direction after touching down | Lower: starting feels sluggish. Higher: the robot sets off when you only rested your thumb. |
| `QUIET` | 30 px | Radius of the quiet zone | Lower: turns need too much travel. Higher: small movements turn the robot. |
| `TURN` | 0.8 | Sideways break needed mid-swipe, as a share of `QUIET` | Lower: "left, then down" in one motion is slow to turn. Higher: sloppy strokes cause turns. |
| `REVISE_UNTIL` | 36 px | How long a stroke is still being read | Higher: more early mistakes get corrected, but corrections come later. |
| `REVISE_MARGIN` | 0.2 | How clearly the longer look must disagree to overrule the first read | Lower: more corrections. Higher: fewer. |
| `SETTLE_PX`, `SETTLE_MS` | 6 px, 120 ms | When a thumb counts as resting | Together they set the slowest movement that still counts as a stroke: about 50 px a second. |
| `SENS_MAX`, `SENS_DEG`, `sensTilt` | 25, 0.45° | Movement sensitivity runs 0% to `SENS_MAX`%, each percent leaning all four aims `SENS_DEG` (`DEFAULT_SENS`: 11%, 4.95°) | 15° at first (`FIRST_TILT`); then Low 2°, Medium 5°, High 8° (`SENSITIVITY`); see [SWIPE-HISTORY.md](SWIPE-HISTORY.md). |

There is no menu setting for these distances any more. To change them for everyone, edit the constants above.

After changing anything here, run `npm test`. `tests/swipe.test.ts` replays made-up thumb paths through the pad and checks the results: wiggles ignored, drift ignored, bounce-back ignored, real swipes read, leaning swipes read correctly from every starting direction, and a separate aim per direction honoured.

## How it got this way

The controls went through several rounds of play-testing on a phone. Each round fixed something real, and the reasons are worth keeping:

1. **Drag anywhere.** The first pad read direction from where the thumb was relative to the pad's centre. It was replaced by swiping from wherever the thumb is, in the layout of a hand-drawn wireframe: big pad on the left, B over A on the right.
2. **Small movements were too sensitive.** Direction was judged from the last 14 px of movement, so a wiggle could flip it, and the rebound after a flick could reverse it. The quiet zone, the resting rule and the bounce-back rule came from this.
3. **Whole-tile stepping was tried and removed.** Making every swipe finish on the middle of a tile was rejected in play-testing: a small movement should not move a whole block. The code for it is still in `sim.ts` (`stepAssist`) but it is switched off and has no setting.
4. **"I go up instead of left."** Two causes were found. The robot doubled back to the nearest opening when a turn was swiped early, which the next-opening-ahead rule fixed. And sideways swipes were misread while the robot was moving up or down, which the unbiased, leaning read fixed. Match my thumb was added in the same round.
5. **Swipe length settled.** A menu choice of quiet-zone size went from five levels to three, then was removed once Medium proved right in play-testing.
6. **A menu that can be closed, in two tabs.** Opening the menu used to end the round. It now pauses it, with a close button to go back, and the control settings moved to their own tab.
7. **Right thumb steering.** The layout can be mirrored, with the standard lean mirrored too and a separate match kept for each thumb.
8. **No walking back through a bomb.** A bomb used to stay passable for as long as the robot overlapped it at all. It now turns solid the moment the robot counts as standing on the next tile.
9. **Match my thumb version 2.** A lean per direction and a test round were added. Simulation showed a lean per direction alone is roughly a wash, so the test round decides, on each player's own swipes, whether it is used.
10. **Looking where you swipe.** The robot used to look the way it was walking. Between two blocks, a swipe at a block made it walk toward the nearest opening and look that way instead, so it could not be turned to face the block. It now looks the way it was asked to go, at once, and between two blocks a quick swipe only turns it: it sets off for the opening if the swipe is held for 0.15 seconds.

The simulations used to compare the old and new behaviour are in [`experiments/`](../experiments/README.md).
10. **Movement sensitivity** (November 2026). The standard lean went 15°, 2°, 8°, 5° in an afternoon; then the owner replaced the Standard / My thumb switch and Match my thumb with one slider: Low 2°, Medium 5°, High 8°. On 18 November 2026 he asked for more steps, as a percentage from 0% to 25% shown over the slider's circle. [SWIPE-HISTORY.md](SWIPE-HISTORY.md).
