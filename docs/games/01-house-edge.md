# 01. House Edge

Codename `house-edge`. Owned by Session B. Working price $4.99. Target length 60 to 75 minutes for
the campaign, plus an endless mode. **The store title must change**: "House Edge" is already a
Steam app (5763330, an adult card game due 4 January 2027). The folder and package keep the
codename.

Every number in this file comes from `spikes/house-edge-balance/balance.py` (run
`python3 spikes/house-edge-balance/balance.py --check`). To change one, change the script, rerun
it, and update the code and this file from its output.

## 1. The game

You owe the House. To work it off you audit its tables. Each night you sit at one table in a back
room, lit by one candle. Gambling devices are brought to you one at a time. Some are honest. Some
have been tampered with. For each, you pay candle wick to watch rounds played, you may use one
tool, and then you stamp the case FAIR or RIGGED. The stamp cannot be undone. A wrong stamp costs
you a finger. When the candle is gone you stamp what is left in the dark.

It is an inspection game (Papers, Please is the ancestor) in a one-room horror setting (Buckshot
Roulette), built on a real question: how much evidence is enough? The player is never asked to
calculate. They watch a stack of chips grow between two chalk lines and decide when to commit.

Why it leads the list: one room, a handful of props, almost no text, a verdict moment that makes a
clip, and rules that a script can balance. The proofs cited for it in the ranking are Buckshot
Roulette (one developer, $2.99, 8M copies) and Shift At Midnight (one developer, $9.99, close to
1M copies in its launch month, est.). The warning attached to it: both parent genres are crowded,
and the statistics must be physical things on the table (a scale, a stack of chips, a jar) or the
game will not read in a clip. More in `docs/context.md`.

## 2. The loop

**A case** (about two minutes)

1. The device arrives with its placard (the posted odds) and a charge sheet (how it would be
   rigged, and what that would do to the odds). Some nights a tip slip says how likely this one
   is to be crooked.
2. **Watch.** Each round watched costs 1 wick and adds a chip to the tally. Hold the button to run
   rounds quickly.
3. **Tool**, optional, once per case: costs 5 to 8 wick and gives a reading that is usually right.
   Its reliability is printed on its card.
4. **Stamp** FAIR or RIGGED by holding the stamp down.
5. **Reveal.** The truth is shown, then the device is run 10,000 times in a few seconds and its
   long-run rate settles against the posted line. Right: one mark struck off your debt. Wrong: a
   finger.

**A night**: 3 or 4 cases on one candle. Wick not used is gone at dawn.

**The campaign**: 8 nights, 27 cases. Fingers carry from night to night. With none left, the House
sews two back on and the night starts again with new truths.

## 3. Rules

These are exact and must match the script. The balance test (section 9) fails if they drift.

1. A case is RIGGED with the probability on its tip slip (50% when there is none), drawn once
   when the case starts.
2. Each round is an independent draw: a "hit" happens with the posted probability if the table is
   fair and with the gaff's probability if it is rigged. Nothing else influences outcomes.
3. Watching one round costs 1 wick. It is not possible with 0 wick.
4. The tool can be used once per case, at any point before the stamp, if wick is at least its
   cost. It reads positive with one probability if the table is rigged and another if it is fair.
5. A case ends only with a stamp. With no wick left the player must still stamp every remaining
   case.
6. A wrong stamp removes one finger. The player starts the campaign with 5.
7. At 0 fingers the night restarts from its first case with 2 fingers, a full candle, and freshly
   drawn truths and outcomes. There is no game over.
8. Fingers carry between nights and do not grow back, except by rule 7.
9. Each night has its own wick budget. Nothing carries over.
10. The tool is absent for the first case of Night 1 only.

## 4. The tables

### Devices and gaffs

A "hit" is the outcome the tally counts. For the first four devices the House profits from hits,
so a rigged table hits more often. For the last three the player profits from hits, so a rigged
table hits less often. Every rate is an exact fraction so a placard can state it exactly.

| Device | Hit | Posted (fair) | Blatant gaff | Subtle gaff |
|---|---|---|---|---|
| Coin | heads, which pays the House | 1 in 2 | heavy: 70 in 100 | shaved: 63 in 100 |
| Die | a six, which pays the House | 1 in 6 | loaded: 1 in 3 | tapped: 28 in 100 |
| High card | a ten or face card, which pays the House | 16 of 52 | stacked: 26 of 52 | salted: 22 of 52 |
| Wheel | the ball lands in the House's 3 pockets of 12 | 3 in 12 | magnet: 42 in 100 | tilt: 36 in 100 |
| Raffle drum | your colour is drawn (5 balls of 20 are yours) | 5 in 20 | short: 10 in 100 | light: 14 in 100 |
| Slot machine | a paying line | 1 in 5 | starved: 8 in 100 | tight: 12 in 100 |
| Shell game | the pea is under your shell | 1 in 3 | palmed: 1 in 6 | slow: 22 in 100 |

### Tools

One per device. "Catches" is the chance of a positive reading on a rigged table; "cries wolf" is
the chance of a positive reading on a fair one.

| Device | Tool | Cost (wick) | Catches | Cries wolf |
|---|---|---|---|---|
| Coin | scale | 6 | 16 in 20 | 2 in 20 |
| Die | float test | 6 | 17 in 20 | 3 in 20 |
| High card | UV lamp | 7 | 14 in 20 | 1 in 20 |
| Wheel | spirit level | 6 | 15 in 20 | 3 in 20 |
| Raffle drum | peek in the drum | 8 | 17 in 20 | 2 in 20 |
| Slot machine | open the back | 8 | 16 in 20 | 2 in 20 |
| Shell game | mirror | 5 | 13 in 20 | 3 in 20 |

### What one round is worth

"Looks for 95%" is the average number of rounds a player who reasons perfectly needs to be right
19 times in 20 (Wald's approximation for a sequential test). The last column compares the information a tool gives per wick with watching.

| Device | Gaff | Looks for 90% | Looks for 95% | Right after 5 looks | after 10 | after 20 | Tool against watching, per wick |
|---|---|---|---|---|---|---|---|
| Coin | heavy | 21 | 31 | 67% | 74% | 82% | 2.5x |
| Coin | shaved | 51 | 77 | 62% | 66% | 72% | 6.0x |
| Die | loaded | 23 | 35 | 67% | 74% | 81% | 2.7x |
| Die | tapped | 47 | 71 | 62% | 67% | 73% | 5.4x |
| Raffle drum | short | 22 | 33 | 68% | 75% | 82% | 2.2x |
| Raffle drum | light | 45 | 68 | 62% | 67% | 74% | 4.7x |
| High card | stacked | 23 | 34 | 66% | 73% | 81% | 2.3x |
| High card | salted | 61 | 92 | 61% | 65% | 71% | 6.1x |
| Wheel | magnet | 27 | 40 | 66% | 72% | 79% | 2.1x |
| Wheel | tilt | 61 | 92 | 61% | 64% | 70% | 4.9x |
| Slot machine | starved | 28 | 43 | 67% | 72% | 79% | 2.5x |
| Slot machine | tight | 73 | 110 | 60% | 64% | 69% | 6.5x |
| Shell game | palmed | 23 | 35 | 67% | 74% | 81% | 1.5x |
| Shell game | slow | 54 | 82 | 62% | 66% | 72% | 3.6x |

Read it this way: five looks is barely better than a coin toss, a blatant gaff takes about thirty
looks to be sure of, a subtle one takes seventy or more, and the tool is always worth its price.

### The eight nights

Budget is 1.25 times what the careful simulated player uses on average, rounded up to 5.

| Night | Cases (device, gaff, chance it is rigged) | What it teaches | Careful player uses | Wick budget |
|---|---|---|---|---|
| 1. The coin | coin heavy 50% (no tool); coin heavy 50%; coin heavy 50% | Watching, the tally, the stamp, then the scale | 81 | 105 |
| 2. The die | die loaded 50%; die loaded 50%; coin shaved 50% | Rare hits; the first subtle gaff | 94 | 120 |
| 3. The drum, cards | drum short 50%; cards stacked 50%; die loaded 50% | Devices where a rigged table hits less | 78 | 100 |
| 4. The wheel | wheel magnet 50%; wheel magnet 50%; cards stacked 50% | Budgeting across cases | 94 | 120 |
| 5. The informant | coin shaved 75%; wheel tilt 25%; die tapped 75%; drum light 25% | Tips: starting from a belief | 122 | 155 |
| 6. Slots, shells | slots starved 50%; shell palmed 50%; slots tight 50% | Small samples of rare events | 113 | 145 |
| 7. A quiet night | cards salted 20%; die tapped 20%; wheel tilt 20%; shell slow 20% | Base rates: most alarms are false | 120 | 150 |
| 8. The last audit | coin shaved 50%; slots tight 50%; cards salted 50%; wheel tilt 50% | Everything, on the longest candle | 184 | 230 |

27 cases, 1,125 wick in all.

### Who gets through

Nine simulated players, 6,000 campaigns each.

| Player | Wrong stamps per 100 | Night restarts (mean) | Finishes with no restart | Wick used, first pass |
|---|---|---|---|---|
| Careful: stops when 95% sure, uses tools | 9 | 0.1 | 91% | 773 |
| Steady: stops when 90% sure, uses tools | 10 | 0.2 | 87% | 510 |
| Steady, never uses tools | 13 | 0.4 | 70% | 804 |
| Hasty: stops when 75% sure | 22 | 1.7 | 24% | 263 |
| Watches 10 and decides | 30 | 3.7 | 6% | 270 |
| Watches 5 and decides | 35 | 5.6 | 1% | 135 |
| Accuses on any streak of 3 | 40 | 7.7 | 0% | 232 |
| Always stamps RIGGED | 54 | 25.6 | 0% | 0 |
| Always stamps FAIR | 45 | 10.7 | 0% | 0 |

Design targets, asserted by `--check`: careful play finishes without a restart at least 85% of
the time; tools matter (never using them is worse); five looks is almost never enough; stamping
one answer every time fails badly. Patience and tool use are rewarded, and nobody is locked out:
a hasty player still finishes, after about two night restarts.

## 5. What the player sees and knows

The player is told everything a perfect reasoner would use, in plain counts. Nothing is hidden
except the truth.

- **Placard**: the posted odds. "A six pays the House. Honest dice: 1 in 6."
- **Charge sheet**: the suspected gaff and its rate. "Suspected: a tapped die. Sixes 28 in 100."
- **Tip slip** (Nights 5 and 7): "The informant says 3 in 4 this one is crooked." With no slip,
  the House's standing word is that half its suspect tables are crooked.
- **Tool card**: "Scale. Catches 16 heavy coins in 20. Cries wolf on 2 honest ones in 20."
- **The tally**: hits stacked as chips, with a count of looks. Beside the stack, **two chalk
  lines** move as looks accumulate: one at the height an honest table would average (looks x
  posted rate), one at the height the suspected gaff would average. The stack wanders between
  them. Judging when it has settled near one line is the whole game, and anyone watching a stream
  can read it at a glance.
- **The candle**: its height is the wick left. It is also the room's only light.
- **Your hand**: how many fingers remain.

Every number shown is generated from the rules tables. No rate is ever typed into a string.

After each stamp, right or wrong, one generated line explains the luck involved, using the exact
binomial tail (helper `binomGE` in Second Guess shows the method):

- Stamped RIGGED on a fair table: "A fair coin gives 8 or more heads in 10 about 1 time in 18."
- Stamped FAIR on a rigged one: "A heavy coin gives 6 or fewer heads in 10 about 1 time in 3."

An accessibility option, off by default, shows the first of those live during the case.

## 6. Feel

| Moment | Target |
|---|---|
| One round at normal speed | 1.2 s, with the outcome readable in the last 0.4 s |
| Rounds while holding Watch | 9 per second after a 0.4 s hold; each still costs 1 wick; chips fly in |
| Tool | 3 s, once, with a clear positive or negative pose |
| Stamp | Hold 0.6 s to commit. Releasing early cancels. This is the only irreversible input |
| Reveal | 6 to 8 s the first time; skippable to 2 s afterwards |
| Losing a finger | Cut to black with sound. Implied, not shown, unless the owner decides otherwise |
| Wick under 15% | The flame gutters, the room darkens, a low pulse starts |
| Wick at 0 | The candle dies. Only the stamps are lit. The remaining cases are stamped blind |

Controls (each column must work alone; touch is for the browser demo on phones and a later port):

| Action | Mouse | Keyboard | Gamepad | Touch |
|---|---|---|---|---|
| Watch (hold for fast) | left button on the device | Space | A | touch the device, keep holding for fast |
| Use the tool | click the tool | T | X | tap the tool |
| Choose stamp | click FAIR or RIGGED | F / R, or left / right | LB / RB | tap FAIR or RIGGED |
| Press stamp (hold) | hold the chosen stamp | hold Enter | hold Y | hold the chosen stamp |
| Pause | | Escape | Start | a button in the corner |

The camera is a fixed seat. The view leans a few degrees toward the pointer and leans in while
watching.

First-playthrough length must be measured, not assumed. Arithmetic from the careful player's wick
use gives 45 to 65 minutes depending on how much is fast-forwarded; the levers are the round
time, the reveal length and the interludes. B2 reports the median time per case.

## 7. Look and sound

One room. A table, a candle, a figure across from you, darkness.

- **Built from simple shapes.** Table, chips, coin, die, cards, drum, wheel, slot machine, shells
  and candle are boxes, cylinders, lathes and planes made in code, with flat colours and a few
  small textures drawn to a canvas in code (pips, card faces, pocket numbers). Record each such
  generator in `content/assets.json` as `procedural` if it writes a file; shapes built at run
  time need no entry.
- **The devices run themselves.** Brass arms flip the coin, a cup tips the die, a crank turns the
  drum. The House's man across the table only watches. This avoids animating hands.
- **Your hand** appears only to stamp: a glove made of segments, with fewer fingers as the nights
  go on.
- **Low-resolution rendering** at a fixed internal height of 540 px, scaled up unfiltered, with
  dithering and a vignette, lit by the candle alone. All readable text is DOM over the canvas.
- **Colour**: black, tallow yellow, felt green, bone white, and red only for the RIGGED stamp and
  for blood.
- **Colour-blind safety**: hit and miss chips differ in shape and marking, not only colour.

Sound carries the horror. Needed: candle hiss; match strike; coin spin and land; die in a cup;
card flick; drum rattle; wheel ball; slot lever and reels; shells on wood; chip onto stack; stamp
thud; a cleaver; a muffled casino through the wall; a low drone; a slow pulse for low wick; the
pour of 10,000 rounds. About twenty one-shots and two loops. Sources, in order of preference:
recorded by the owner (most of the list is a coin, dice, cards, chips and a rubber stamp on a
table), CC0 libraries the owner downloads, synthesis in code for drones and pulses. No generated
audio. No music beyond the drone.

Text budget: about 150 short strings (placards and charge sheets generated from templates, tool
cards, a dozen tutorial prompts, a line or two per night, two short endings, menus). An optional
layer of up to 40 one-line remarks from the House's man, each a classic mistake about chance
spoken as advice ("three in a row; that is no accident") or, now and then, the truth. They change
nothing in the rules. All of it is `ai-draft` until the owner rewrites it.

## 8. Implementation

Start from a copy of `games/_template`.

```
games/house-edge/src/
  rules/props.ts      devices, gaffs, tools: the tables in section 4, as exact fractions
  rules/campaign.ts   the eight nights and their budgets
  rules/run.ts        state and the reducer
  rules/odds.ts       binomial tail, the generated explanation line, chalk-line heights
  rules/players.ts    the nine simulated players (for the balance test and for window.__test)
  view/               room, devices, tally, candle, hand, reveal jar
  ui/                 placard, charge sheet, tip slip, tool card, prompts, night cards
  main.ts
```

```ts
// rules/props.ts
export type DeviceId = 'coin' | 'die' | 'cards' | 'wheel' | 'drum' | 'slots' | 'shell';
export interface Rate { num: number; den: number }               // probability = num / den, shown as written
export interface Gaff { id: string; rate: Rate; subtle: boolean }
export interface Tool { id: string; cost: number; catches: Rate; criesWolf: Rate }
export interface Device { id: DeviceId; posted: Rate; houseLikesHit: boolean; gaffs: [Gaff, Gaff]; tool: Tool }

// rules/run.ts
export type Verdict = 'fair' | 'rigged';
export type Phase = 'nightIntro' | 'case' | 'reveal' | 'nightCleared' | 'nightRestart' | 'done';
export interface CaseState { device: DeviceId; gaff: string; prior: Rate; toolAllowed: boolean; looks: number; hits: number; tool: null | { positive: boolean }; stamp: null | Verdict }
export interface RunState {
  seed: number; night: number; attempt: number; caseIndex: number; phase: Phase;
  wick: number; fingers: number; current: CaseState;
  log: { night: number; attempt: number; device: DeviceId; gaff: string; rigged: boolean; stamp: Verdict; looks: number; hits: number; usedTool: boolean }[];
}
export type Action = { type: 'look' } | { type: 'tool' } | { type: 'stamp'; verdict: Verdict } | { type: 'next' };
export type RunEvent =
  | { type: 'looked'; hit: boolean; cosmetic: number }
  | { type: 'toolRead'; positive: boolean }
  | { type: 'stamped'; verdict: Verdict; rigged: boolean; correct: boolean }
  | { type: 'fingerLost'; left: number }
  | { type: 'wickOut' }
  | { type: 'nightCleared'; night: number; wickLeft: number }
  | { type: 'nightRestart'; night: number }
  | { type: 'done' };
export function newRun(seed: number): RunState;
/** Applies one action. Mutates state. An illegal action (a look with no wick, a second tool use) returns []. */
export function apply(state: RunState, action: Action): RunEvent[];
/** For the reveal and for tests only. The UI must not read it before the stamp. */
export function isRigged(state: RunState): boolean;
/** Hits in n more rounds at the table's true rate, for the 10,000-round reveal. */
export function longRun(state: RunState, n?: number): number;
```

**Randomness.** One generator per case, forked by purpose so that nothing cosmetic can change an
outcome:

```ts
const c = makeRng(seedFrom(seed, 'night', night, 'attempt', attempt, 'case', caseIndex));
c.fork('truth')     // one draw: rigged or not
c.fork('looks')     // draw i is round i
c.fork('tool')      // one draw
c.fork('cosmetic')  // which face of the die, which card, which pocket
c.fork('jar')       // the 10,000-round reveal
```

**Saves.** Save after every action with `createSave` (version 1). Outcomes are a function of the
seed and the counters in the state, so a reload replays to exactly the same position; quitting
cannot re-roll a round or a truth. Test this.

**Cosmetic outcomes** must be consistent with the hit. A die that did not roll a six shows one of
the other five faces uniformly. A card that is not ten-or-face is drawn uniformly from the other
36. The wheel's ball lands uniformly within the sector the outcome chose.

**Test hook.** `window.__test` adds `play(policy)` (plays the current night with one of the nine
simulated players and returns the log) and `state()`.

Worth reading in `zwangab91/second-guess` (public, commit `9f494b3`):

| There | Use here |
|---|---|
| `src/engine.js`: `comb`, `binomGE`, `wilson` | Port what `rules/odds.ts` needs, with tests |
| `tests/check_engine.js` | The pattern for checking any printed probability three ways: formula, independent exact value, 400,000-run simulation within 4.2 standard errors |
| `tests/playtest.js` | The pattern for simulated players |
| `src/ui.js`: `Machine` (line 68), `drawChart` (line 200) | The jar and the settling chart: the model for the reveal |
| `tests/drive.js` | Driving a build in headless Chromium with a controlled clock |
| Its rule: evidence is committed to the save before it animates | Same rule here |

## 9. Tests

- `test/tables.test.ts`: `props.ts` and `campaign.ts` equal `spikes/house-edge-balance/balance.json`
  (every rate, tool cost and budget). This is what keeps code and script from drifting.
- `test/run.test.ts`: every rule in section 3, one test each; illegal actions; determinism from a
  seed; save, reload and continue gives the same events as an uninterrupted run.
- `test/odds.test.ts`: tails against known values (for example 56/1024 for 8 or more heads in 10)
  and against simulation.
- `test/balance.test.ts`: the nine players over at least 3,000 seeded campaigns each. Assert the
  four design targets, and agreement with `balance.json` within 4 points on the no-restart rate
  and 3 on wrong stamps per 100.
- `test/smoke.cjs`: load the build, play Night 1 with the careful policy through `__test.play`,
  check the end state, the save, and a screenshot of a case in progress and of a reveal.

## 10. Modes

- **Campaign**: the eight nights.
- **Demo** (`VITE_DEMO=1`): Nights 1 to 3, then the wishlist screen. About 15 to 20 minutes.
- **Graveyard Shift** (endless; milestone B5): one candle that is topped up after each correct
  stamp, cases drawn from all devices with rising subtlety and varied tips, no restarts, score is
  cases cleared, with a daily seed so everyone faces the same night and a leaderboard through
  `platform.submitScore`. **Not yet simulated.** Before building it, extend `balance.py` with the
  generator and find the top-up rule under which the careful player's expected run is 15 to 25
  cases and the hasty player's is under 8.
- **A hidden tell** (optional, after B3): at rigged tables the flame gutters now and then. Any
  tell reliable enough to notice is strong enough to exploit, and it will be on a wiki within a
  day, so it must be simulated as a third evidence channel and the targets rechecked before it
  ships. Default: leave it out.

Achievements, through `platform.unlock`: finish a night; finish the campaign; finish with all
five fingers; finish with one; clear Night 7 without a false accusation; clear a night with a
third of the candle left; stamp correctly in the dark; use every tool; ten, twenty-five and fifty
cases in Graveyard Shift; finish without the live odds option. Ids and wording at B3.

## 11. Milestones

**B1. Rules.** `rules/` and all tests in section 9 except the smoke test. No graphics.
Done when `npm run check` passes and the balance test reproduces the script's table.

**B2. The slice: Nights 1 and 2 in the browser.** Shapes for art, DOM for text. Watch and
fast-watch, the tally with both chalk lines, the candle, the scale and float test, hold-to-stamp,
the reveal with the 10,000-round jar, finger loss, stamping in the dark, restart with two fingers,
save and resume mid-case, mouse and keyboard (gamepad when the kit has input). Smoke test and
screenshots.
Done when the owner can play both nights start to finish from a link or `npm run dev`, and the
report gives the median time per case from three scripted policies and lists what felt wrong.
This is gate G1.

**B3. The campaign.** All seven devices and tools, all eight nights, tip slips, the generated
explanation lines, night cards, endings, achievements, the accessibility option, the remarks
layer if the owner wants it.

**B4. Look, sound, demo.** The room and lighting, the reveal, the owner's audio, the demo cut,
two reel scripts (a full case; a stamp and reveal), store screenshots. The demo must play by
touch on a phone held sideways: checked in the smoke test's emulated phone, then by the owner on
one iPhone and one Android phone. Then
`npm run provenance -- --release` once the owner has rewritten the text. This is gate G2.

**B5. Graveyard Shift**, after its simulation.

## 12. Open questions and risks

For the owner:

- The store title.
- How much of the finger loss is shown. Implied is the default; it also affects store ratings.
- Whether the House's man speaks at all.
- Whether to print the live odds by default. Default here is off.

Risks:

- **It plays as a statistics quiz.** The slice exists to find out. The two chalk lines, the candle
  and the stamp are meant to make it a judgement under pressure, not a calculation. If testers
  describe it as homework, rework the presentation before adding content.
- **Good play is repetitive**: watch until the stack settles, stamp. Variety has to come from the
  devices, the tips, the base-rate night, the budget squeeze and the dark. If Night 4 feels like
  Night 2, add a rule twist per night before adding devices.
- **Length.** Under 60 minutes invites refunds on Steam (under two hours played, within 14 days).
  Buckshot Roulette and The Exit 8 sold millions at that length, so it is survivable, and the
  endless mode is the answer to it.
- **A neighbour appears first.** Casino and inspection games are both busy genres; see
  `docs/context.md`. Speed to a public demo matters more than polish beyond the slice.
