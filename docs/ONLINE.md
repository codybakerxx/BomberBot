# Online play

BomberBot is online at **https://bomberbot.bomberbot.workers.dev**, on Cloudflare (chosen in November 2026).
The same address serves the game page and runs online rooms.

## Notifications (Tell friends)

In an online lobby the host has a bell beside the share button. It sends a notification to every phone that turned on Settings › App › Room invites (not the host's own): "Cody wants to play · Room BKTW is open. Tap to join." Tapping it opens the game at that room's join panel. The room's server object passes it to `Friends` (`worker.ts`), one object for the whole game, which keeps the list of phones and its own signing key on its disk, and sends through each phone's push service (Apple's or Google's) with `push.ts`. Limits: once every 10 seconds per room (once a minute until the owner's ask, 23 November 2026), 30 an hour in all, the newest 45 phones. On an iPhone, notifications only work in the home-screen app (iOS 16.4 and newer).

Why invites did not arrive (23 November 2026; the owner and a friend had both turned them on and nothing came): the message itself was checked (its signature by `tests/friends.test.ts`, its encryption against an independent decoder) and is right. What was wrong is what the server held: an iPhone replaces or drops a phone's push sign-up now and then without the page being told, and the server kept sending to the old one; and it made a fresh signing token for every send, which Apple's service turns away if done more than once an hour. Now: the page signs up again every time the app opens (`pushRefresh` in `app.ts`) and when the browser replaces a sign-up (`pushsubscriptionchange` in `sw.js`), dropping the old one; the token is kept for six hours per push service (`authFor`); a sign-up a push service calls gone (404, 410) is dropped; and every send's answer is kept (`/api/push/log`, the last 30), with the reasons shown in the bell's bubble. Settings › App has **Send me a test notification** (`/api/push/test`, once every 10 s) to try one phone on its own.

The real cause, found the same morning from the reason the bell now shows: Apple turned every invite away with `BadWebPushTopic` (400). Invites carried a `Topic: room-CODE` header, and Apple accepts a Topic only as a valid Base64url string of up to 32 characters; `room-JZFK` (9 letters) is not one. The test notification had no Topic, so it got through. The header is gone (`tests/friends.test.ts` checks it stays gone).

The bell swings when tapped and answers in a bubble under it: who was rung, or why nobody was (`BellAnswer` in `net.ts`: `sent`, `none`, `wait`, `busy`, `fail`; the server always answers). Since it never rings the phone it is tapped on, it cannot be tried alone on one phone: switch Room invites on in the home-screen app on a phone, then host a room from a computer (or another phone) and ring.

| The host's lobby: the room's code, the bell, share | Ringing with nobody else signed up |
|---|---|
| ![The host's online lobby on a phone](screenshots/online-lobby.png) | ![The bell's answer](screenshots/online-bell.png) |

## Even frames

The picture's tick is read off a clock (`frame` in `predict.ts`). Frames come one tick apart on most screens, each at the same point in its tick; if that point is right where one tick turns into the next, the smallest wobble in a frame's time shows one tick twice and then skips one. A phone gives frame times in whole milliseconds, which is wobble enough. So a frame that falls within `EDGE` of that edge has the reading leaned to the middle of a tick, once (`lean`: always forwards, under a tick, so a press is never stamped later). Measured with `WHOLE_MS=1 tools/online-feel.py 35,25`: the host's own robot went from up to 5% of frames uneven to about 1% or less, with the delay from press to move unchanged (22 to 28 ms).

## How it plays

- **Title › Online** opens a small panel: **Make a room** or type a friend's four-letter code and **Join**.
  A link with `?room=CODE` opens the panel with the code filled in. The lobby's share button (top right) sends
  that link through the phone's share sheet, or copies it.
- **The lobby** is the same lobby as on a phone, with everyone in the room as player cards (P1 is whoever made
  the room, then people in the order they joined, then the CPU players). Each person picks a robot and presses
  Ready on their own screen. Robots stay different. Taking a CPU player's robot swaps with it, as on a phone.
- **The host** (whoever made the room) is always **P1** (the owner's rule, 25 November 2026): when the host leaves, or is gone long enough to hand the room on, the next person in line who is still here takes over and becomes P1, everyone else keeping their order behind them (`makeHost` in room.ts); a host who was handed over comes back as the next in line. The host sets the match: the CPU players and every rule. The others can see the
  Match page but cannot change it. Only the host can start. If someone is not ready, the host is asked first.
  A room needs someone to play against: a CPU player or another person. Up to eight players in all; a person who
  joins a full room takes the last CPU player's place.
- **A round** cannot be paused. Anyone can open the menu, and the round carries on behind it (the owner's
  choice). Only the host has **Restart** (the whole match again, for everyone) and **Leave to the lobby** (it was End match; everyone back
  to the lobby). Everyone has **Leave the room**.
- **Rounds are played out.** Nobody gets a round at random, as in solo play. When a round is decided, only the
  host has **Next round** (or **Rematch** and **Lobby** once the match is won). The others see who starts it.
- **Dropped connections**: the page tries again, with a "Reconnecting…" line at the top, for 5 minutes of the
  game being in view (time in another app does not count: a phone stops the page there). Coming back into view
  it tries at once, and a connection that looks open but says nothing within a second of being asked is made again
  (`wake` in online.ts). The robot stands still meanwhile and comes back where it is. Reloading the page goes straight back
  into the room. A person away keeps their place in the lobby for 10 minutes (`AWAY_MS`; in a match, until it
  ends, and across its end), with a grey dot on their card instead of the green one; a host gone 2 minutes
  (`HOST_AWAY_MS`) hands the room to the next person still in it. While everyone is away the room wakes itself
  every 20 s (`AWAKE_MS`, a Durable Object alarm) so it is still there when they come back. (The owner, 23
  November 2026: leaving the app for a while disconnected you; it was 45 s in the lobby, 12 s for the host, the
  page gave up after a minute counted from the drop, and anyone away when a match ended was let go.)
- **A connection that goes silent without closing** (29 December 2026, the owner's ask: reconnect faster). A phone
  going from Wi-Fi to mobile data, or a lift, leaves a connection that looks open and is long dead, and the browser
  may not find out for a minute or more: the round stood still for all of it. In a round the server is never quiet,
  so 1.5 s without a word (`SILENT_MS` in online.ts, `listen`) means it is dead. Another connection is made beside it
  (`second`), and whichever speaks first is kept: the old one if it was only slow, and then nothing is lost; or the new
  one, and the server sends the round as it is. In two browsers: back in play 1.5 s after the line goes dead, where the
  version before was still frozen after 15. In the lobby the keepalive ping does the same: no answer in 4 s
  (`PONG_MS`). (That ping also used to stop for good after the first reconnect.) A new connection the room never
  answers is given up after 8 s and another made (`CONNECT_MS`).
- **The plane online** (fixed 23 November 2026): the server masked every input with `IN_ALL`, which was
  2079, not a mask (31 + 32 × 64); it wiped the plane's steering, so a plane could not be steered online.
  `IN_ALL` is now 4095 (`tests/room.test.ts` sends every aim through), `PROTOCOL` 9.
- **Quick chat** (24 November 2026): a line picked or typed in the chat panel goes to the server (`{ t: 'chat', text }`), which tidies it (`cleanChat` in net.ts: one line, at most `CHAT_MAX` 40 characters), keeps each person to one line every 1.5 s (`CHAT_GAP_MS`) and sends it to everyone in the room, the sender included (`{ t: 'chat', id, text }`). Each page puts it in a bubble under that person's head on the scoreboard (`heard` in main.ts, `createBubbles` in quick.ts), always as text, never as markup. `PROTOCOL` 11 (with Item drop and the faster plane).
- **The Wild West's railway and TNT** (25 November 2026): part of the round's config (`rails`, `tnt`, set by `worldConfig` for that map), and the train and the barrels about to go off are in the world (`train`, `trainSeed`, `tntLit`), so the server and every page run the same trains from the round's seed, and `worldHash` takes them in. The picture ahead of the server makes the bell, the whistle and a barrel's blast at once, like a bomb's (`foreseen` in predict.ts). `PROTOCOL` 12; 13 since bricks lie on the lines and trains come about every 10 s.
- **Frozen Lake's ice** (25 November 2026): `ice` in the round's config (set by `worldConfig` for that map); how fast each robot and bomb is sliding is in the world (`Player.slip`, `slipDir`, `Bomb.speed`), so every page slides them the same, and `worldHash` takes them in on ice. A bounce is sounded at once by the picture ahead of the server, like a landing (`foreseen`). `PROTOCOL` 14; 15 since the ice was made more slippery (26 November 2026), so a page from before cannot join a room and slide differently.
- **The Factory's conveyor belts** (26 November 2026): `belts` in the round's config (set by `worldConfig` for that map). Which way they run, when they turn next and where their random numbers have got to are in the world (`beltWay`, `beltFlip`, `beltSeed`), as is which belt last carried each robot and bomb (`ride`), so every page carries them the same; `worldHash` takes them in on the Factory. The alarm and the turn are sounded at once by the picture ahead of the server (`foreseen`). `PROTOCOL` 16.
- **The decoy and the trip wire** (26 November 2026): two more kinds of power-up in the setup's mix, decoys and strung wires in the world (`decoys`, `wires`) and the wires each robot holds (`Player.wires`), all of which `worldHash` takes in. Decoys are walked by the rules with their owner's input, so every page moves them the same. Your own decoys appearing and your own wire being strung are sounded at once by the picture ahead of the server, like a pick-up (`foreseen`); a puff of smoke and a wire set off wait for the server. `PROTOCOL` 17.
- **Someone joining during a match** waits in the lobby (read-only) and plays from the next match.
- The page opened as a file (as when it is sent to a phone) still plays online: it connects to the address above.

| Making or joining a room | The menu in an online match (the round goes on) |
|---|---|
| ![The online panel over the title](screenshots/online-join.png) | ![The menu during an online match](screenshots/online-menu.png) |

A friend's lobby on a computer: the host's rules shown read-only, no Start.

![An online lobby on a wide screen](screenshots/online-lobby-wide.png)

## How it works

One Durable Object per room code (`RoomDO` in `src/worker.ts`) keeps the room (`src/room.ts`) in memory while
anyone is in it. Rooms are not saved anywhere; when everyone has gone, the room goes.

**The server runs the round.** It steps `sim.ts` 60 times a second and asks `bot.ts` for the CPU players' moves,
exactly as a phone does. Each tick it sends every page what every player pressed on that tick, one character each
(`tickText` in `src/net.ts`), or two for a player steering a plane (a laptop's: the second says which of 64 ways). Each page steps its own copy of the server's world with those inputs the moment
they arrive, and because the rules give the same match for the same seed and inputs, every copy stays the same.
Pages never run the CPU players. This is why the pure modules must stay pure.

- **Checksums.** Every 30 ticks the server adds a checksum of its world (`worldHash`). A page whose world differs
  asks for the whole world (`sync`, answered by `snap`) and carries on from it. Two browsers playing each other
  have never differed in testing.
- **Who is who.** The server sends each round's `seats` (a person or a CPU player in each place). `main.ts` uses
  your place (`meIdx`) wherever it used to assume player 0 is you.

### Why it feels like playing on one screen (`src/predict.ts`)

The server's world on a page is always right but a little in the past: by the time a tick arrives, the server
is already further on, and a press takes a trip there and back before it shows. Drawing that world as it
arrives is what the first version did, and it felt slow and jerky (the owner's report; the numbers are below).
So the page does not draw it. It draws a **picture** run on from it:

- **Your robot moves at once.** Every frame the page copies the server's world and plays it on to *now*, with
  what you have pressed since. Your robot, your bombs, and everything that follows from bombs already down
  (fuses, blasts, falling blocks, the timer) are drawn where they will be when the server gets there. The copy
  is thrown away and made again whenever the server says more, so it cannot drift. It costs about 0.02 ms on a laptop.
- **Presses say which tick they are for.** The server keeps a press until its tick (`InputQueue` in `net.ts`,
  the same lines on both sides). So when that tick comes back from the server it is the tick the picture
  already showed, and nothing moves on the screen. A press that reaches the server after its tick is taken in
  on the next one; the server's acks tell the page, the picture is made again from that, and your robot shifts
  by a tick's walk, about a pixel. A quick tap of A or B, let go before the next tick, still counts.
- **A clock that runs just far enough ahead.** For a press to arrive before its tick, the picture runs ahead of
  the server by the trip there and back. Pings measure it twice a second (five quick ones as a round starts):
  each pong says where the round's clock stood when the ping arrived. The page runs at the slowest of the last
  ten, one freak aside, plus three ticks (`MARGIN`; two until 29 December 2026), and moves there gently: up to a
  quarter faster or a twentieth slower for a moment, never backwards. If the connection stalls, the picture waits after
  40 ticks.
- **The other robots** are drawn a few ticks back, where they are known to have been, so they walk evenly however
  unevenly the ticks arrive. Guessing where someone will walk next makes them snap back at every turn, so that is not
  done. How few ticks back decides how soon you see a friend move (the owner's ask, 29 December 2026: sooner):
  - **Their presses come ahead of their tick.** The server passes each press on to the others the moment it has it
    (`soon` in `net.ts`), which is `MARGIN` ticks before it is played. So where the people in a round will be for the
    next three ticks is known, and they are drawn there (`KNOWN`). CPU players press nothing ahead: for them the
    server's last word is all there is.
  - **They are kept back by how late the ticks usually are** (93% of the last 180, `LATE_SHARE`), not by the latest one
    lately. When one is later still, a robot walks on the way it was going for the few ticks missing, by the rules' own
    walking: 6 ticks and a quarter of a tile at most (`WALK_ON`, `WALK_FAR`). If it had turned meanwhile, it is put right
    over a few frames (`PUT_RIGHT`), a pixel or two.
  - **Decoys** walk by inputs only the server has. While a robot has decoys out it is drawn at the same tick as they
    are: any sooner, it would move a moment before them and give itself away.

  In `tests/rounds.test.ts`, six whole rounds on every map over poor connections: 137,539 robots drawn, 0.7% of them
  off by more than a pixel or two from where the server had them on that tick, and none leaping.
- **Sounds** your own actions make, and blasts, are played from the picture, on time, and not again when the
  server confirms them (`heard`: it keeps a list of the sounds made, `made`, by what, who and where). So are a friend's
  bombs, kicks and throws, whose presses came ahead. Knock-outs and everything else sound on the server's word. (Until
  29 December 2026 a sound was matched only by its kind and its exact tick, so one moved by a late press could be heard
  twice, or not at all.)
- **Scores, results and who is out** come only from the server's world.

**Measured** in two browsers playing each other through a made-up connection (`tools/online-feel.py`), as seen
on one of them. "Uneven" is the share of frames, while walking, in which a robot stood still or leapt.

| Connection each way | First version: press to move | uneven: yours / theirs | Now: press to move | uneven: yours / theirs |
|---|---|---|---|---|
| 5 to 7 ms (wired) | 95 ms | 38% / 36% | 25 ms | 1% / 1% |
| 35 to 60 ms, with spikes | 181 ms | 38% / 39% | 25 ms | 0% / 1% |
| 70 to 120 ms, with spikes | 352 ms | 75% / 71% | 23 ms | 1% / 1% |
| Playing on one screen, for comparison | | | 26 ms | 4 to 9% |

How long after a friend's key press their robot starts that way on your screen (`friend_ms`; both on this computer, so
the made-up connection twice over, theirs up and yours down, plus a frame or two of each browser):

| Connection each way | Until 29 December 2026 | Now |
|---|---|---|
| 5 to 7 ms (wired) | 165 to 179 ms | 80 to 86 ms |
| 35 to 60 ms, with spikes | 258 to 313 ms | 167 to 190 ms |
| 70 to 120 ms, with spikes | 348 to 355 ms | 258 to 275 ms |

About 20 to 27 ms is one frame, the least the test can see. The first version was uneven even on a perfect
connection: it held ticks back to step them evenly and kept running dry. `tests/predict.test.ts` checks the same
things without a browser, at 60 and 120 frames a second, on connections up to 150 ms each way, and how soon a friend's
press is seen (`seen`). `tests/online.test.ts` checks the connection itself (silent, slow, closed, back in view, answers
that cross your changes on the way) and `tests/rounds.test.ts` whole rounds with everything happening in them.

**The server's own clock** (`schedule` in `worker.ts`). It wakes when the next tick is due (`nextAt` in `room.ts`)
rather than every 8 ms, so ticks leave on time and evenly: up to 8 ms sooner.

### The awkward moments (29 December 2026)

A page hears of things late, or not at all while it is away. Each of these left someone stuck or confused, and
`tools/online-check.py` now walks through them in real browser windows (all nine went wrong on the version before):

- The host starts the next round, or goes back to the lobby, while your win animation is still playing: the old result
  panel then came up over the new round, which could not be played. The animation is taken off with every change of
  screen (`stopShow` in main.ts).
- Your connection drops and the round is decided meanwhile: you were never told, and a host had no Next round button.
- ...or the next round starts meanwhile: you came back behind the old result, unable to move. Each round has a number of
  its own (`Score.id`), so a page coming back knows whether it is the one it left.
- ...or the match ends and another begins without you: you were left in the old round, frozen. You now wait in the lobby.
- The host leaves while the result is up: nobody had a Next round button. The panel is filled again when the room
  changes (`fillResult`).
- A link to another room, tapped by a page still in one, opened the old room.
- Ready, then looking at another robot: any change by anyone put the old robot back. Looking at another robot tells the
  room you are not ready.
- The host drags a slider: every step went out, came back to everyone twice, and pulled the slider back to where it had
  been a moment before. Changes go out at most every 120 ms and once more at the end (`setupChanged`), and each answer
  says which of your changes it has taken in (`n`): an older one does not touch what you have changed since.
- A page that said hello just as its room was being closed was never answered.

What nobody can measure here is the real connection between a phone and Cloudflare, or the feel under a thumb.
The menu during an online match shows the ping, to tell a slow connection from a fault.

### The messages (`src/net.ts`)

| From the page | |
|---|---|
| `hello` | first: the page's own id (kept in sessionStorage, so a reload is the same person), name, robot, dance, whether it is making the room, and the version of these messages (`PROTOCOL`: a page left open from before an update is turned away and told to reload) |
| `me` | your robot, Ready, dance and name in the lobby, when any of it has changed; `n` counts these and `setup` |
| `setup` | the host's setup (at most every 120 ms while a slider is dragged); `n` as above |
| `start`, `next`, `restart`, `lobby` | the host's buttons |
| `in` | what you are pressing (five bits, and the way you steer, `IN_AIM`, while you fly a laptop's plane), the tick it is for (`k`), its number (`n`) and the round's (`e`) |
| `ping` | every 15 s to keep the connection open; twice a second in a round, for the clock |
| `sync`, `bye` | out of step; leaving |

`PROTOCOL` is 3 since the laptop (18 November 2026), 4 since its plane was slowed (19 November 2026: a page from before would fly it differently), 5 since Power-ups (the same day: the setup has `itemShare`, and a custom mix means only which kinds): a tick's text is one character a player (`DIGITS`), or two for one steering a plane (one from `STEER`, which holds its five bits, then one from `AIMS`, the way: 64 of them). A page only sends its steering while its plane is up (`flyingAim` in main.ts), so the usual tick text is as short as ever. Another player's plane is drawn where the server last said, like their robot (`predict.ts` does not guess their steering).
`PROTOCOL` 28 since 29 December 2026 (`soon`, `n`, `Score.id`).

| From the server | |
|---|---|
| `room` | who is in the room, the host, the setup, whether a match is on; `n`, the last `me` or `setup` of yours it has taken in |
| `round` | a new round: its world config, the seats, the score, and the number to send with its presses (`ep`) |
| `ticks` | inputs for a run of ticks; sometimes a checksum; how far each person's presses have been taken in (`a`), when that changes |
| `soon` | another person's press, passed on the moment it arrived: their place in the round (`s`), then as they sent it (`k`, `v`, `n`). It is played with its tick as ever; this only lets the other pages know sooner |
| `snap` | the whole world, the seats and the score, and a new `ep` |
| `pong` | the ping's own number back; in a round, where the round's clock stood when it arrived (`d`) |
| `error` | something went wrong (`fatal`: the connection is closing: no such room, room full) |

## Costs

Everything fits Cloudflare's **free plan** for play among friends: Durable Objects with SQLite storage are
included, sending messages out costs nothing, and messages in count as one request per twenty. A room is
billed by the time someone is connected (about 28 hours of rooms a day are free). The Workers Paid plan
($5 a month) is the step up if it is ever needed.

## Putting it online

Every push to `main` runs `.github/workflows/deploy.yml` on GitHub: it installs, runs `npm run check` and
uploads with `wrangler deploy` (`wrangler.jsonc` says what to upload). Claude's sessions cannot reach Cloudflare
directly, so GitHub does the upload.

**Trying it on a computer:** `npm run build`, then `npx wrangler dev`, and open http://127.0.0.1:8787 in two
browser windows. The server runs locally with the same code. `tools/online-feel.py` then measures how it feels
over a slow connection (above); run it before and after any change to `predict.ts`, `online.ts` or `room.ts`.
`tools/online-check.py` walks through the awkward moments (above); run it after any change to the room's screens too.

### One-time setup (done, November 2026)

1. In the Cloudflare dashboard, open **Workers & Pages** once, and pick the account's workers.dev subdomain.
2. Make a **user** API token at dash.cloudflare.com/profile/api-tokens with the **Edit Cloudflare Workers**
   template (not an Account API token, and not a "Read" template). In its Zone policy pick **All zones**.
3. On GitHub, **Settings › Secrets and variables › Actions › New repository secret**, twice:
   `CLOUDFLARE_API_TOKEN` with the token, `CLOUDFLARE_ACCOUNT_ID` with the Account ID.
4. **Actions › Deploy to Cloudflare › Run workflow** (or push anything to `main`).

Never paste the token into a chat, a file or a commit: it goes only into GitHub's secrets.
