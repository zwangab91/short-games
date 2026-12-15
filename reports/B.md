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
