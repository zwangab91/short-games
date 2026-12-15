# Session B (House Edge): reports

Newest entry at the bottom.

## B1: rules and balance tests (15 Dec 2026)

**B1 is on main.** Session J can start: import the rules as `@short/house-edge/rules` (the package
export points at `games/house-edge/src/rules/index.ts`). Never copy them.

What `@short/house-edge/rules` exports:

| From | What |
|---|---|
| `props.ts` | `DEVICES` (seven devices, each with its posted rate, two gaffs and its tool, all as exact `{num, den}` fractions), `DeviceId`, `Rate`, `p(rate)`, `hitRate`, `toolRate`, `gaffOf`, `WATCH_COST`, `START_FINGERS`, `RESTART_FINGERS` |
| `campaign.ts` | `NIGHTS` (eight nights: cases, priors, tip flags, budgets), `nightSpec`, `caseSpec`, `TOTAL_CASES` (27), `TOTAL_WICK` (1,125) |
| `run.ts` | `newRun(seed, { night?, fingers? })`, `apply(state, action) -> events`, `legal(state)`, `isRigged`, `trueRate`, `cosmeticFor`, `cosmeticAt`, `jarRounds`, `longRun`, `marks`, `cloneRun`, `isRunState`, and the types `RunState`, `CaseState`, `Action`, `RunEvent`, `Phase`, `Verdict`, `LogEntry` |
| `odds.ts` | `comb`, `binomPmf`, `binomGE`, `binomLE`, `chalkLines`, `llrCounts`, `llrTool`, `posterior`, `tail`, `explain` (the generated line after a stamp), `liveLine`, `sayProb` |
| `players.ts` | the nine simulated players: `PLAYERS`, `PlayerId`, `decide(state, id, rng)`, `playCase`, `playNight`, `simulateCampaign`, `firstPass`, `measurePlayer` |

The reducer is pure and seeded as the spec says (one generator per case from
`seedFrom(seed, 'night', n, 'attempt', a, 'case', i)`, forked into `truth`, `looks`, `tool`,
`cosmetic`, `jar`). The state is plain JSON; outcomes depend only on the seed and the counters, so a
saved state reloads to the same position. One choice the spec left open: after a night restart the
phase goes `nightRestart -> case` (no second `nightIntro`).

**Verified, by running it here** (`npx vitest run games/house-edge`, 137 tests, about 25 s):

- `test/tables.test.ts` (41): every rate, tool cost and rate, case list, prior and budget equals
  `spikes/house-edge-balance/balance.json`, and every fraction is the one written in spec section 4.
- `test/run.test.ts` (52): rules 1 to 10 one by one; illegal actions change nothing; determinism;
  the phase flow through all eight nights; finger loss and restart with new truths; cosmetic details
  agree with the hit for every device; cosmetic draws never move an outcome; save after every action,
  reload (JSON round trip through `createSave`) and continue gives the same events as an
  uninterrupted run, including across a night restart. Hit, truth and tool rates are within
  4.2 standard errors of the stated rates.
- `test/odds.test.ts` (31): tails checked three ways (formula, exact integers, brute enumeration),
  plus 400,000-run simulations; the spec's two example lines ("A fair coin gives 8 or more heads in
  10 about 1 time in 18"; heavy coin, 6 or fewer in 10, about 1 time in 3).
- `test/balance.a.test.ts`, `balance.b.test.ts` (12): the nine players through the real reducer,
  6,000 seeded campaigns each, against the script's table:

| Player | No restart (TS / script) | Wrong per 100 | Restarts | Wick, first pass |
|---|---|---|---|---|
| careful | 90.3% / 90.6% | 9.2 / 8.7 | 0.11 / 0.11 | 772 / 773 |
| steady | 86.3% / 87.2% | 10.2 / 10.4 | 0.17 / 0.16 | 509 / 510 |
| steady, no tools | 70.3% / 70.2% | 13.5 / 13.3 | 0.42 / 0.42 | 800 / 804 |
| hasty | 24.4% / 24.5% | 22.2 / 22.1 | 1.73 / 1.72 | 262 / 263 |
| watches 10 | 5.6% / 6.2% | 30.0 / 29.5 | 3.65 / 3.67 | 270 / 270 |
| watches 5 | 1.4% / 1.5% | 35.9 / 35.4 | 5.61 / 5.58 | 135 / 135 |
| streak of 3 | 0.3% / 0.4% | 39.8 / 40.2 | 7.74 / 7.74 | 232 / 232 |
| always RIGGED | 0.0% / 0.0% | 54.2 / 54.3 | 25.5 / 25.6 | 0 / 0 |
| always FAIR | 0.0% / 0.1% | 45.8 / 45.5 | 10.9 / 10.7 | 0 / 0 |

  The four design targets hold, and every player is within 4 points (no restart) and 3 (wrong per
  100) of the script; the largest gap is 1.6 standard errors.
- The tests were also run against about 30 deliberately broken copies of the rules; each break was
  caught. The one real bug they found (`comb` was not exact for a few values below 2^53; nothing the
  player sees used it) is fixed.
- `npm run spike -w games/house-edge` reruns the balance script with `--check`.

**Not verified:** nothing in B1 needs a person; it has no graphics.

## B2: Nights 1 and 2 in the browser (15 Dec 2026, gate G1)

**Play it:** double-click `demos/house-edge.html` (one file, works offline from `file://`), or
`npm run dev -w games/house-edge`. `?night=2` starts at Night 2; `?seed=N` fixes the run.

**What works.** Both nights from the title screen to the end of Night 2, with mouse, keyboard,
touch and gamepad (kit input): hold Watch (Space, A, or press and hold on the device) for one round
every 1.2 s, keep holding past 0.4 s to fast-watch at 9 rounds a second; the chip stack grows against
the two chalk lines (honest solid, crooked dashed with crosses); the candle burns one wick per look
and gutters below 15%; the scale (Night 1) and the float test (Night 2) through T, X or the tool
card; hold a stamp 0.6 s to commit (release early cancels); the reveal shows the truth, then the jar
runs the table on to 10,000 rounds on a log axis, then the verdict and the generated explanation
line; a wrong stamp cuts to black and leaves a bandaged stump on the glove; at 0 wick the candle dies
and you stamp in the dark; at 0 fingers the night restarts with two fingers and new truths. The game
saves after every rules action and resumes mid-case exactly. Pause is the kit menu (Escape, Start, the
round button, or hiding the page): volumes, fullscreen, resolution (lowers the 540-line internal
render), text size, reduce flashing (calms the flame), plus Live odds and New run (asks twice).
Sound is code-made placeholders through kit audio (chip, tap, thud, cut, tool, room drone, low-candle
pulse): synthesis in code, not generated audio, and not the owner's foley (question 5).

**Time per case** (`test/timing.test.ts`, scripted hands with no thinking time, 40 seeds per night,
Nights 1 and 2 through the step-counted controller at the real timing; lower bounds for a person):

| Policy | Cases | Median s/case | Night 1 | Night 2 |
|---|---|---|---|---|
| careful, holds Watch (fast rounds) | 240 | 11.6 | 11.4 | 12.1 |
| careful, taps one round at a time | 240 | 26.2 | 26.5 | 25.1 |
| hasty, holds Watch | 240 | 8.5 | 8.4 | 8.6 |

**Checked here, by running it:**

- `npm run smoke -w games/house-edge`, desktop 1280x720 with real key and mouse input: the card,
  one tap of Space is one look, holding goes fast, T does nothing at the first table (no tool there),
  a click and hold on the device fast-watches, chalk labels sit on their lines, an early stamp release
  cancels, holding RIGGED stamps, the reveal shows truth, jar and explanation, Enter continues; the
  pause menu stops the table and resumes the same case; the scale works at table 2; a reload resumes
  mid-case with the identical state; sound stays locked until the first key and rounds play on the sfx
  bus; the rest of the night by the careful player, then Night 2 at real timing.
- The phone check, 863x360 landscape with touch only (Chromium touch emulation): tap the card button,
  tap and hold the device, every control on screen without overlap, stamp hold and cancel, Continue,
  the tool card, burn the candle out, stamp in the dark (logged as dark).
- `npm run smoke:demo -w games/house-edge`: the same desktop and phone checks pass on
  `demos/house-edge.html` opened from `file://`, save and reload included.
- Screenshots looked at: `out/case.png`, `out/reveal.png`, `out/phone-case.png`, `out/phone-dark.png`,
  and the pause menu on desktop and phone.

**What felt wrong** (from driving it and the screenshots; a person should confirm):

1. Cases are fast. A careful player holding Watch decides in about 12 s; the spec's two minutes per
   case and hour-long campaign rest on deliberation, which scripted hands do not do. Fast-watch at
   9 rounds a second may make the evidence too cheap in time (it is not cheap in wick). Question 6
   keeps the spec's timings until a playtest.
2. The devices are still a brass block with a flipping token coloured by hit: you read the tally, not
   the coin or the die. Proper coin, die and tool shapes are being built for the next merge.
3. The room is dark at 540 lines; the chalk labels and the paper slips carry the information. The
   stack against the lines reads well; the House's man barely reads at all.
4. The kit's pause menu (system font, grey panel) does not match the candle-lit serif HUD. A
   game-side style override is possible later without changing the kit.
5. The first reveal (6.5 s, not skippable) feels long when the stamp was obviously right; later
   reveals can be skipped after 2 s.

**Not checked here (needs a person or hardware):** real GPU speed (headless runs on SwiftShader), how
it feels to hold a stamp under pressure, sound on real speakers, a real phone (iPhone and Android, B4),
a real gamepad.

## B3, part 1: achievements, endings, demo cut (15 Dec 2026)

**What works now, on top of B2.**

- **Achievements** (`src/game/achievements.ts`), unlocked through `platform.unlock` and read from the run
  state alone, so a reload earns the same ones: `NIGHT_CLEARED`, `CAMPAIGN_DONE`, `ALL_FIVE`, `ONE_LEFT`,
  `QUIET_NIGHT_CLEAN` (Night 7 with no honest table stamped RIGGED), `THIRD_OF_CANDLE`,
  `RIGHT_IN_THE_DARK`, `EVERY_TOOL`, `NO_LIVE_ODDS`. Names and descriptions are `ach.*` strings. The
  three Graveyard Shift ones wait for B5. The ids are written as Steam API names.
- **Two endings** after Night 8: one if the House never had to sew fingers back on, one if it did, each
  with a ledger line (tables, stamped right, fingers, nights started over). Which split to use is
  question 7.
- **Demo cut**: a `VITE_DEMO=1` build (or `?demo=1`) stops after Night 3 on a wishlist card that opens
  the store page through the platform, and never continues a save from a later night.
- **Save version 2** adds whether live odds was ever on during the run, migrated from version 1.
- The low-resolution render is now the kit's `createLowRes`; the dither and vignette are House Edge's
  own pass (`src/view/screen.ts`). The input and render stand-ins are gone.
- All eight nights open, play to the end and show their placards, charge sheets, tips and tool cards
  (`?night=N`). Two strings that could not agree with a count of 1 ("1 honest ones", "1 looks") now put
  the count first.

- **Two reels** for trailers and GIFs (spec B4): `case` (seed 2: read the papers, tap three looks,
  fast-watch, the scale reads heavy, RIGGED, the reveal; 23 s) and `stamp` (seed 1: 7 heads in 14, the
  scale wrongly reads level, FAIR, the reveal and the finger cut; 14 s). Seeds were picked with the rules;
  nothing is staged. `npm run reel -w games/house-edge -- case` writes the frames here; on the owner's
  machine `?reel=case` plays it in real time for a screen recorder. A reel never touches the save. Frames
  looked at here: both reels, every 30th to 50th frame.
- The kit's pause menu now wears the game's palette and serif (game-side CSS). It still shows a Music
  slider, which does nothing in House Edge (there is no music; the drone follows Effects).
- Chalk labels stay inside the window when the camera leans in (the reel showed "crooked" running off
  the right edge).

**Time per case:** unchanged, as the table's timing did not change (rerun of `test/timing.test.ts`):
careful holding Watch 11.6 s, careful tapping 26.2 s, hasty 8.5 s.

**Checked here:** `npm run check` (24 files, 216 tests, every smoke); achievements against an oracle
built from the rules' own events over whole simulated campaigns for five players; the save migration
through `createSave`; the desktop smoke now also plays Night 8 to an ending card, checks the campaign
achievement, and plays the demo cut to its wishlist card; `npm run smoke:demo` on the new
`demos/house-edge.html`. Screenshots looked at: the ending card, the demo's end card, Nights 1 to 8.

**Still to do in B3:** the seven real devices and their tools (being built: coin and scale, die and
float glass, cards and UV lamp, wheel and spirit level, drum and peek, slot machine and back panel,
shells and mirror); until they land every table shows the placeholder brass block.

## B3, part 2: the seven devices and their tools (15 Dec 2026)

**Play it:** `demos/house-edge.html`; `?night=N` jumps to a night (3 drum and cards, 4 wheel, 6 slots and
shells, 7 cards, die, wheel and shells).

**What works now.** Every table has its own device, built from simple shapes in code and running itself
(no hands), with its tool (`src/view/devices.ts`; preview page `dev/devices.html` under `npm run dev`):

| Device | A round | Its tool |
|---|---|---|
| Coin | a brass flipper throws it; heads is a black boss with a bone skull, tails plain brass | scale: tips to the coin side, or level |
| Die | a leather cup tips it out, the face on top is the roll; on a miss the six is turned away | float glass: settles six-up again and again, or tumbles |
| Cards | a paddle pushes one from the shoe and it flips; faces drawn in code | UV lamp: glowing marks on the backs, or clean backs |
| Wheel | 12 numbered pockets, the House's three in tallow with a skull; the ball spirals in | spirit level: bubble past the ring, or centred |
| Drum | a crank turns it twice and one ball rolls down a chute; yours are black with a tallow band | peek: the hatch opens on the balls left (1 or 4 of yours) |
| Slots | three reels stop left to right; a faint lamp behind the window | open the back: a bent pawl and a brake shoe, or straight pawls |
| Shells | brass arms show the pea, then swap; your pick lifts first | mirror: a claw palming the pea, or the pea where it should be |

Every pose agrees with the rules' outcome and cosmetic detail exactly (the device forces the detail into
range if they ever disagreed, and the hit wins). Small devices stand larger on the felt so the outcome
reads from the chair. A finished tool stays on the table until the next round, then the device returns.

**Time per case:** unchanged (the timing is the controller's, not the devices'): careful holding Watch
11.6 s, careful tapping 26.2 s, hasty 8.5 s.

**Checked here:** `npm run check`; both smokes and both on the demo file; all eight nights opened, a tool
used and the night played to the end with no page errors; one mid-round frame per device and the tool
poses looked at by eye; the devices' builder stress-tested every cosmetic value at seven points of a
round with no errors, and `dispose()` frees every geometry and texture it made. Both reels recaptured
with the real coin and scale.

**What felt wrong, or is open:**

1. The slot machine's cabinet front is nearly black in candlelight; the reels read only because of the
   faint lamp behind them. The drum is dim too. B4's lighting pass should look at both.
2. The scale at the coin's size stands tall enough to reach the House's man; it reads, but crowds.
3. A device repeats the same motion for the same outcome (the same shell shuffle for the same pea).
   Feeding the round number in as a variant would vary it without any state; not done.
4. Card ranks, "BAR", the wheel numerals and the coin's "1" are drawn on canvases in code, not taken from
   the string table. Provenance passes; noted for translation.
5. Devices cost 10 to 42 draw calls and up to 1,800 triangles; fine for Steam Deck class on paper, not
   measured on a GPU here.

## B4, part 1: light on the tall devices, rounds that differ, a clean title (15 Dec 2026)

**Play it:** `demos/house-edge.html` (rebuilt; both smokes pass on it from `file://`).

**What changed.**

- **Light.** The candle stands left of and behind the device, so every face turned to the player got
  no light at all: the drum and the slot cabinet read as black boxes. A faint warm light now comes back
  off the felt in front of the device. It is a fixed share (0.16) of the candle's own light, so it
  flickers, gutters and dies with the flame. It reaches about 0.75 m, which stops short of the wall and
  the House's man. The drum now reads as a hooped wooden barrel with its hatch plate, and the slot
  cabinet shows its skull crest. The coin and die tables stay as dark as before.
- **Rounds that differ.** The controller now gives each round its index at the table, and the devices
  use it for the motion only:
  - coin: arc height, number of turns and landing wobble;
  - die: tumble axis and length;
  - drum: two or three turns.

  The face shown and where the device comes to rest never depend on the index, so the last frame of a
  round matches the resting pose exactly. The wheel, cards, slots and shells already varied through
  their outcome detail.
- **Title screen.** The Night 1 card used to show through the title overlay, two layers of text on
  top of each other. It is hidden now while the title is up, and so is the status column.
- **Render.** The dither pass now runs through the kit's `createLowRes` post hook instead of the
  game's own render target.

**Time per case** (median seconds, from `test/timing.test.ts`, three scripted policies, 40 seeds per
night). Unchanged, because the timing belongs to the controller and was not touched:

| Policy | Overall | Night 1 | Night 2 |
|---|---|---|---|
| careful, holds Watch | 11.6 | 11.4 | 12.1 |
| careful, taps one round at a time | 26.2 | 26.5 | 25.1 |
| hasty, holds Watch | 8.5 | 8.4 | 8.6 |

**Checked here:**

- `npm run check`, and both smokes on the build and on the demo file.
- By eye:
  - the title screen at 1280×720 and at phone size (863×360), before and after the fix;
  - one mid-round frame each of coin, die, drum and slots, before and after the light;
  - three consecutive rounds of coin, die and drum, mid-flight and at rest.

  The first try at varying the coin's arc threw it out of the top of the frame while the camera leans
  in. The arc is now capped at its old height.

**What felt wrong, or is open:**

1. The House's man still barely reads. He is meant to be mostly dark, but his eyes are the only thing
   that shows. Next for B4.
2. On a narrow window the chalk labels are pushed back inside the screen and can sit on the end of a
   chalk line.
3. Not checked here: real GPU speed (the extra light is one more point light on every lit material),
   sound on speakers, and gamepads.

## B4, part 2: the House's man, and six store shots (15 Dec 2026)

**Play it:** `demos/house-edge.html` (rebuilt; both smokes pass on it from `file://`).

**The House's man.** Until now his head sat above the top of the frame, so he showed only as a
dark column. He now sits low and hunched across the table:

- his face and the two glints of his eyes are at the top of the frame, above the device;
- his gloved hands lie still on the far edge of the felt, one either side of the device (they never
  move, so nothing is animated);
- his coat stays darker than any device, so the devices stand out against him. A lighter coat was
  tried first: it merged with the slot cabinet and made the machine look taller than it is.

**Store screenshots.** `docs/platform.md` asks for at least five, 1920 × 1080 or larger, gameplay
only, captured from reel mode on a real GPU. There are now six shot reels, each ending on its
picture. To capture one on a machine with a GPU, take its last frame, for example:

```
npm run reel -w games/house-edge -- shot-coin --from 14 --to 14
```

| Reel | Last frame | The picture |
|---|---|---|
| `shot-coin` | 14 | a heavy coin in the air, skull up, the stack leaning to the crooked line |
| `shot-wheel` | 12 | the ball on the rim of a magnet wheel, the man watching |
| `shot-slots` | 80 | the back of a starved slot machine open on its bent pawl |
| `shot-shells` | 80 | the mirror catching the claw palming the pea |
| `shot-reveal` | 200 | RIGGED on a loaded die, the jar full, "Right. One mark struck off your debt." |
| `shot-gutter` | 14 | the last of the candle under a coin in the air |

The seeds were picked with the rules: each table is crooked, and the tool reads it where a tool is
shown. Nothing is staged; the same seed plays the same game for anyone. `test/reels.test.ts` fails if
a rules change moves any of them. A seventh, "stamping in the dark", was tried and dropped: at
1920 × 1080 it is a black frame with two stamps.

`reelRun` now accepts any `night<N>-table<T>[-looks<L>]` start, not only Night 1 table 2.

**Chalk labels.** At the right edge of the screen a label used to be pushed back onto the end of its
own chalk line. It now also steps one line-height up or down, away from the other label, and sits
clear of the line (seen in the guttering-candle shot).

**Time per case:** unchanged (11.6 s careful holding Watch, 26.2 s careful tapping, 8.5 s hasty).

**Checked here:**

- `npm run check`, and both smokes on the build and on the demo file.
- All six shots previewed at 1920 × 1080 in software rendering and looked at.
- The man looked at in coin, die, drum, wheel and slots frames, on desktop and phone.

**Open:**

1. On the right of a 1920-wide frame the chip stack leans outward (wide-angle perspective). It reads,
   but the owner may want the slate nearer the middle for store shots.
2. The shots need recapturing on a real GPU; these previews say nothing about speed or the final
   look of the dither.

## B5: Graveyard Shift (15 Dec 2026)

**Play it:** `demos/house-edge.html` (rebuilt). On the title, "Graveyard Shift".

**What it is.** The endless mode from spec section 10. Each table is drawn from all seven devices, and
the subtle gaff becomes more likely table by table until it is certain from table 20. The tip on each
table varies (1 in 4, 1 in 2, 3 in 4). There is one candle of 120 wick, and each right stamp adds
40, up to 120. You have two fingers and there are no restarts. The score is tables cleared, and the
shift ends when the last finger goes.

**How the numbers were found.** I extended `spikes/house-edge-balance/balance.py` with the shift's
generator. It searches candle sizes (120, 150, 180) and top-ups (30, 40, 50) over 3,000 shifts for
each, and picks the rule whose careful player is closest to 20 tables cleared, whose steady player
is at least one table worse, and whose hasty player clears fewer than 8. The chosen rule gives
these averages: careful 20.4 tables (median 18), steady 18.1, steady without tools 13.5, hasty 6.5.
The full grid is in `REPORT.md`, sections 4 and 5. `test/graveyard.test.ts` fails if the code and
`balance.json` disagree. It also plays 300 shifts in TypeScript and checks each mean is within 1.5
of the script's.

With five fingers, no candle meets "hasty under 8": the hasty player errs about 22 times in 100, so
five fingers last about 16 tables. The shift therefore uses the two fingers the House sews back on a
restart. This is owner question 8.

**The daily shift and the board.**

- The seed comes from the date in UTC, so everyone in the world plays the same tables on the same day.
- The first shift a player starts on a day is the daily shift. Its score goes once, at the end, to
  `platform.submitScore('graveyard-YYYY-MM-DD', tables)`.
- Any later shift that day is practice, on a fresh seed and off the board. This stops anyone
  replaying the day's tables after learning which were crooked.
- The web build has no leaderboard, so the end card shows the best score but says nothing about a
  board.
- The demo cut (`?demo=1` or `VITE_DEMO=1`) has no shift button. The demo file is a full build, so it
  does have one.

These rules are owner question 9.

**The save** is now version 3. The shift has its own slot beside the campaign run, so playing a shift
never touches the campaign. The save also stores the day's board, the last day whose daily shift
was started, and the best shift.

- `test/save.test.ts` checks the migrations from versions 1 and 2, a round trip with a shift in
  progress, and that a save with its two slots swapped is refused.
- The pause menu has a new "To the title" row. From the title you can go back to either run.

**Achievements:** `SHIFT_10`, `SHIFT_25`, `SHIFT_50` (tables cleared in one shift). A shift earns only
these three plus the two that mean the same anywhere ("right in the dark" and "every tool"). A
campaign never earns a shift achievement. Both are tested.

**Sprint rule 9: played start to finish through `window.__test`** (the build in headless Chromium,
scripted hands at the table's real timing, no page errors in any run):

Whole shifts, on the daily seeds of 15 to 21 December:

| Day | Careful: tables cleared (cases) | Hasty: tables cleared (cases) | Careful, holding Watch: shift length |
|---|---|---|---|
| 15 Dec | 10 (12) | 9 (11) | 2.5 min |
| 16 Dec | 31 (33) | 9 (11) | 7.3 min |
| 17 Dec | 56 (58) | 19 (21) | 12.6 min |
| 18 Dec | 15 (17) | 5 (7) | 3.8 min |
| 19 Dec | 27 (29) | 5 (7) | 6.6 min |
| 20 Dec | 7 (9) | 1 (3) | 1.9 min |
| 21 Dec | 25 (27) | 7 (9) | 5.6 min |

- Medians of the seven days: careful 25 tables, hasty 7.
- Over 3,000 shifts the script gives means of 20.4 and 6.5, so seven days sit inside the spread.
- Careful tapping clears the same tables as careful holding, only slower: the style changes the
  timing, not the choices.

Whole campaigns, seed 11:

- **Careful:** all eight nights in 27 cases, no restarts, two fingers left. Clean ending.
  Achievements: NIGHT_CLEARED, THIRD_OF_CANDLE, EVERY_TOOL, QUIET_NIGHT_CLEAN, RIGHT_IN_THE_DARK,
  CAMPAIGN_DONE, NO_LIVE_ODDS. Median per night from 11.3 s to 16.3 s per case.
- **Hasty:** two restarts, one finger left. The "after a fashion" ending, with ONE_LEFT.
- **Careful in the demo cut:** stops after Night 3 on the wishlist card.

The smoke test now plays a shift from the title:

- the shift's card, then a table played with the keyboard;
- a save and reload mid-table, after which the campaign run is unchanged and the shift resumes exactly;
- the careful player to the last finger, then the end card;
- a practice shift after the daily one;
- "Continue" back into the campaign where it was.

**Time per case (median, scripted hands, no thinking time):**

| Policy | Campaign | Shift (median of 7 days) |
|---|---|---|
| Careful, holding Watch | 11.6 s (unchanged) | 12.8 s |
| Careful, tapping one round at a time | 26.2 s (unchanged) | 33.0 s |
| Hasty | 8.5 s (unchanged) | 7.9 s |

The careful player is slower per table in the shift because later tables are almost all subtle.

**Checked here:**

- `npm run check`, and both smokes on the build and on the demo file (82 checks).
- `npm run spikes`.
- The four shift screens (title, shift card, a table, end card) looked at on desktop and on the
  landscape phone; everything fits at 863 × 360.

**Open:**

1. Steam leaderboards are untested: there is no Steam here. The web platform answers `false`, which
   the end card handles.
2. Live odds may be on during a daily shift. It is an accessibility aid, but on a shared board it is
   also an advantage. Owner question 9 has the default.
