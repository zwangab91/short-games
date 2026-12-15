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
