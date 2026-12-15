# Hand-off: short games for Steam

Written 15 December 2026 for the Claude Code sessions that will build this, and for the owner
(GitHub `zwangab91`) who starts them. `CLAUDE.md` holds the standing rules; this file holds the
plan, the decisions already taken, who does what, and what is and is not verified.

## 1. What we are building

Short, premium, one-sitting PC games: 30 minutes to 3 hours of play for about $5, in the spirit of
Buckshot Roulette, The Exit 8 and A Game About Digging A Hole. Ten candidates are ranked in
`docs/context.md`. Two start now:

1. **House Edge** (codename; the store title must change, see section 7). Horror casino meets
   inspection sim. You audit gambling tables by candlelight: pay wick to watch rounds, then stamp
   FAIR or RIGGED. A wrong stamp costs a finger. About 60 to 75 minutes, plus an endless mode.
   Spec: `docs/games/01-house-edge.md`.
2. **Big Wave**. A short incremental game on a real water simulation: start with a pebble in a
   pond, end with a wave over a mountain. 2 to 3 hours. Spec: `docs/games/02-big-wave.md`.

Games 3 to 10 have one-page briefs in `docs/games/` and stay parked until a gate opens them.

## 2. Decisions already taken

Sessions do not change these. The owner can.

| # | Decision | Reason in one line | Detail |
|---|---|---|---|
| 1 | **Steam first** (Windows, plus a Linux build for Steam Deck). The same code runs in a browser as the free demo, and House Edge's demo must be playable by touch on phones. iOS and Android store apps come later, as ports of games that have already sold. | The short-game hits all launched on Steam first and reached phones last or never; 96% of mobile game downloads are free-to-play. | `docs/platform.md` |
| 2 | **Web stack**: TypeScript, three.js on WebGL2, Vite; Electron for the desktop build. | Everything can be built and tested headless in a cloud container, and one build serves both the web demo and Steam. Cost accepted: console ports would need a rewrite or a porting partner. | `docs/tech.md` |
| 3 | **Demo before launch.** A browser demo and a Steam demo go out first; launch timing follows the demo's numbers. February 2027 Next Fest is cancelled; the next one is 14 to 21 June 2027 (register by 25 April). | Demos are how small games collect wishlists; a game can be in Next Fest only once. | `docs/platform.md` |
| 4 | **No AI-generated art, audio, music or voice. Final in-game text is written by the owner** (sessions write placeholders). | Steam's AI disclosure covers artwork, sound, narrative and localization that players see; disclosed games get about half the reviews in one large sample. | `docs/platform.md`, `CLAUDE.md` rule 6 |
| 5 | **Rules are deterministic and numbers come from scripts.** | Balance can be simulated, bugs reproduce from a seed, and tests run without a GPU. | `CLAUDE.md` rules 1 to 5 |
| 6 | **One repo, one owner session per directory.** | Parallel sessions do not collide. | `CLAUDE.md`, section 4 below |
| 7 | **Working prices**: $4.99 for House Edge, $6.99 for Big Wave. Final call when the store pages are written. | In line with the comparable games. | `docs/context.md` |

## 3. What exists today

Checked in the container this was written in:

- `npm run check` passes: type check (TypeScript 7.0.2), 14 unit tests (Vitest 5.1.2), content
  check, production build (Vite 8.4.4, three.js 0.187.0), and a browser smoke test that steps the
  template game in headless Chromium and confirms it draws.
- `npm run spikes` passes:
  - `spikes/house-edge-balance/balance.py --check`: House Edge's odds, tool values and candle
    budgets, with nine simulated kinds of player. A careful player finishes the campaign without
    a restart 91% of the time; a player who watches five rounds and guesses does so 1% of the time.
  - `spikes/water-ref/water_ref.py`: the reference water solver conserves volume exactly, gets
    wave speed within 0.3% of sqrt(g x depth), matches Green's law for shoaling (x2.03 against
    x2.00), and stays stable up to a CFL number of about 1.
  - `spikes/water-gpu/check.cjs`: the WebGL2 version of that solver (32-bit floats) agrees with
    the reference (64-bit) to about five decimal places in headless Chromium.
- `spikes/water-ref/focus.py` (a measurement, not a check): at equal splash volume, a reflector
  plus a funnel raises run-up by x2.3 to x2.4, more than doubling the volume does (x1.5 to x1.7).
  That is the evidence for Big Wave's skill layer.

In place: the shared kit's core (`kit/`: seeded RNG, fixed-step loop, versioned saves, string
tables, the `Platform` interface), a template game (`games/_template/`), the content check
(`tools/provenance.mjs`), the smoke-test helper (`tools/smoke-lib.cjs`) and a CI workflow.

Added for the demo sprint: a folder for each game that has a session (`games/house-edge`,
`big-wave`, `full-table`, `low-tide`, `scram`, `birdie`, `dead-air`, `on-call`, `star-party`), each
a copy of the template with a passing smoke test, and an empty `water/` package. They exist so
that `package-lock.json` already lists every workspace and parallel sessions do not collide on it.

Not built: any game, input, audio, menus, the desktop shell, Steam integration.
Not yet run: the CI workflow on GitHub (it was written here and cannot be run from here).

## 4. Sessions

Three sessions start together. Each owns its directories (table in `CLAUDE.md`) and reports at
each milestone. More than three or four at once stops helping: the limit becomes the owner's time
to play builds and answer questions, not code.

**Demo sprint, 15 December 2026.** The owner chose to run many more sessions for one evening, to
get playable browser builds of the lead games and prototype slices of the parked ones.
`docs/demo-sprint.md` has the roster (sessions A to J and Q), the sprint's rules, and the kickoff
prompts to use instead of the three below while it lasts. The decisions in section 2 and the gates
in section 5 are unchanged.

| Session | Builds | Milestones |
|---|---|---|
| **A. Kit and desktop shell** | `kit/`, `shell/`, CI, tools | A1 input, audio, pause and settings menu, low-resolution render helper, reel capture. A2 Electron shell with the Steam bridge, packaged Windows and Linux builds from CI, and a hardware checklist for the owner. A3 demo flag, web and itch.io packaging, Steam upload workflow. |
| **B. House Edge** | `games/house-edge/` | B1 rules and balance tests. B2 Nights 1 and 2 playable in the browser (the slice the owner judges). B3 full campaign. B4 look, sound, demo cut. B5 endless mode. |
| **C. Water and Big Wave** | `water/`, `games/big-wave/` | C1 water package: CPU twin and GPU solver matching the reference, probes, rendering. C2 pond stage playable (the slice the owner judges). C3 sweep tool, economy, lake and fjord. C4 sea and mountain, ending, sandbox, demo cut. |

Milestone details and done-when lists are in `docs/tech.md` (A), `docs/games/01-house-edge.md` (B)
and `docs/games/02-big-wave.md` with `docs/water-core.md` (C).

### Kickoff prompts

Paste one into each new session.

**Session A**

```
You are Session A (kit and desktop shell) on the short-games repo. Read CLAUDE.md, then HANDOFF.md,
then docs/tech.md in full, and skim docs/platform.md. You own kit/, shell/, tools/, .github/, the
root config files and games/_template/. Do not edit games/house-edge, games/big-wave or water/.
First run `npm install && npm run check` and confirm it passes before changing anything.
Then deliver milestone A1 from docs/tech.md (input first, because Sessions B and C are waiting for
it), then A2. Work on branches named a/<topic>, keep `npm run check` green, and report at each
milestone: what works, what you verified and how, what only real hardware can verify, and what you
need from the owner. Do not publish, deploy, spend money or contact anyone without the owner's yes.
```

**Session B**

```
You are Session B (House Edge) on the short-games repo. Read CLAUDE.md, then HANDOFF.md, then
docs/games/01-house-edge.md in full, then the parts of docs/tech.md about game structure and
testing. You own games/house-edge/ and spikes/house-edge-balance/. Do not edit kit/, shell/, tools/,
water/ or other games; if the kit lacks something, follow the stand-in rule in CLAUDE.md.
First run `npm install && npm run check && npm run spikes` and confirm they pass. Start from a copy
of games/_template. Deliver milestone B1 (rules and balance tests, no graphics), then B2 (Nights 1
and 2 playable in the browser). All player-facing text goes in content/strings.en.json marked
"ai-draft". Work on branches named b/<topic>, keep `npm run check` green, look at your smoke-test
screenshots, and report at each milestone with what you verified and what the owner should play.
```

**Session C**

```
You are Session C (water core and Big Wave) on the short-games repo. Read CLAUDE.md, then
HANDOFF.md, then docs/water-core.md and docs/games/02-big-wave.md in full, then the parts of
docs/tech.md about game structure and testing. You own water/, games/big-wave/ and spikes/water-*.
Do not edit kit/, shell/, tools/ or other games; if the kit lacks something, follow the stand-in
rule in CLAUDE.md. First run `npm install && npm run check && npm run spikes` and confirm they
pass. Deliver milestone C1 (the @short/water package: a TypeScript twin of the reference solver, the
WebGL2 solver matching it, probes and rendering), then C2 (the pond stage of Big Wave playable in
the browser). The reference solver in spikes/water-ref is the oracle: when the GPU and the
reference disagree, the GPU is wrong. Work on branches named c/<topic>, keep `npm run check` green,
look at your screenshots, and report at each milestone with what you verified and what the owner
should play.
```

### Working together

- Main must always pass `npm run check`. Rebase on main before merging; if main is red, fixing it
  comes before anything else, whoever broke it.
- The kit's public surface is `kit/src/index.ts`. Session A may add to it freely; changing or
  removing an export needs a note in the pull request and a grep of `games/` and `water/` first.
- B and C tell A what they need by opening an issue titled `kit: <need>` with the interface they
  would like. A answers in the issue and ships it; nobody waits in silence.
- Each spec is owned by its session. When the build teaches you the spec is wrong, change the spec
  in the same pull request as the code and say what changed in your report.

## 5. Gates

Each game has to earn the next stretch of work. The thresholds below are working numbers chosen
here, not published benchmarks; the owner can move them.

| Gate | When | Passes if | If it fails |
|---|---|---|---|
| **G1 slice** | A session reports B2 or C2 | The owner plays it and wants the next ten minutes. Then 3 of 5 outside testers finish the slice without help and ask what comes next. | One rework round aimed at what testers said. Fail twice: park the game and write down why. |
| **G2 content complete** | B4 or C4 | A full playthrough with no blocker, median tester time inside the target length, `npm run provenance -- --release` passes (so all text is the owner's). | Fix before any public build. |
| **G3 public demo** | 14 days after the browser and Steam demos go live | Strong: 5,000 or more wishlists, or median demo play of 15 minutes or more with players reaching the end of the demo, or unprompted creator videos. Middling: 1,000 to 5,000 wishlists. Weak: fewer. | Strong: hold for the June Next Fest and launch after it. Middling: launch within weeks and move on. Weak: shelve; reuse the kit. |
| **Open games 3 to 10** | After G3 for either lead game | Per brief. House Edge: Full Table opens only on a strong G3 for House Edge. Low Tide and Tidewater open once the water core has shipped inside Big Wave's slice and passed G1. | Stay parked. |

## 6. Dates that matter

| Date | What | Source |
|---|---|---|
| Now | Owner starts Steamworks onboarding. Valve says new sign-ups are taking longer than normal. | Valve post of 30 Nov 2026 |
| Fee + 30 days | Earliest a game can release after its $100 app fee is paid. | Valve, Steam Direct fee |
| Page + 2 weeks | A "coming soon" page must be public at least two weeks before release. Page review typically takes 3 to 5 business days and is currently slower. | Valve, release process |
| ~~22 Feb 2027~~ | February Next Fest: **cancelled**, not rescheduled. | Valve post of 30 Nov 2026 |
| 25 Apr 2027 | Registration deadline for the June Next Fest. | Valve, June 2027 page |
| 10 May 2027 | Demo build and store page due for the Press Preview (24 May for everything else). | same |
| 14 to 21 Jun 2027 | Steam Next Fest. Needs a public store page and a playable demo; the game must release after 21 June. | same |
| 24 Jun 2027 | Steam Summer Sale starts (end date not published when this was written). Do not launch into it. | same |
| Oct 2027 | Next planned Next Fest after June. | same |

Working plan: slices in the browser by early January; G1 playtests; store page submitted by late
January with commissioned capsule art; browser and Steam demos in February; G3 verdict about two
weeks later. Full reasoning and links: `docs/platform.md`.

## 7. Things only the owner can do

In rough order of lead time.

1. **Start Steamworks onboarding today**: paperwork, identity, tax and bank checks, then $100 per
   game (returned after $1,000 of adjusted gross revenue). Nothing else on Steam can start first.
2. **Choose a store title for game 1.** "House Edge" is already a Steam app (5763330, an adult card
   game by Studio Fleshforge due 4 January 2027). "Night Audit" and "The Crooked Table" are taken
   too. The repo keeps `house-edge` as a codename whatever the title becomes. "Big Wave" showed no
   exact match in a Steam search, which is not a clearance.
3. **Commission capsule art** for the store page (sizes in `docs/platform.md`). It is the one image
   most buyers see, it must not be AI-made, and a commission should be allowed several weeks.
4. **Hardware checks** the sessions cannot do: Steam overlay, achievements, saves, gamepad, real
   frame rate, sound, and the browser demo on one iPhone and one Android phone. Needs a Windows PC
   with Steam; a Steam Deck if possible. Session A writes the
   checklist.
5. **Download the Steamworks SDK** once onboarding completes and give Session A its redistributable
   libraries privately. They never go in the repo.
6. **Write the words.** Every string a session writes is a placeholder. House Edge needs about 150
   short lines. Or decide to ship AI-written text and disclose it (see decision 4).
7. **Record foley** if you like the idea: coin, dice, cards, chips, a rubber stamp, a struck match.
   An hour with a phone gives House Edge human-made sound that nobody else has.
8. **Run the playtests** at G1 and G2: five people who have not seen the game. And once a slice
   exists, **post a short raw clip most days**; sessions cut the clips from reel mode, you post
   them.
9. **Decide**: whether code-drawn visuals written by Claude need Steam's AI disclosure (Valve's text
   does not settle it; `docs/platform.md`), the final prices, launch timing after G3, and whether
   this repo is public or private (designs in these genres get cloned quickly). Decided on
   15 December 2026: public.
10. **Register for Next Fest by 25 April 2027** if G3 says hold.

## 8. Verified, and not

Verified today from a primary source or by running it here:

- Tool versions and that they work together (section 3).
- Next Fest cancellation and the June 2027 dates (Valve's pages), the $100 fee, the 30-day wait,
  the two-week page rule, the wording of the AI disclosure (Valve's documentation).
- Store and library image sizes (Valve's documentation; the copies read were stored in October 2026).
- The Electron switches that steamworks.js sets to make the Steam overlay draw (`in-process-gpu`,
  `disable-direct-composition`), read from that package's source. Not the same as seeing it work.
- The title clash for House Edge (Steam's own app data).
- Store fees: Steam 30% of a game's first $10M, Apple 15% for developers under $1M a year, Google
  10% of the first $1M a year plus a 5% billing fee (Apple's and Google's own pages; GameDiscoverCo
  quoting Valve's terms).
- Every number in the balance tables and the water checks (the scripts in `spikes/`).

Not verified. Treat as assumptions until someone checks:

- That the Steam overlay, achievements and cloud saves work from Electron 45 with
  steamworks-ffi-node 0.12.0 on current Windows and SteamOS. Needs real hardware (owner task 4).
- The extra Chromium flags for Steam Deck, taken from one small third-party template.
- Real frame rates. Nothing here has run on a GPU.
- Steam Auto-Cloud folder names, Steam Deck text-size guidance, whether an unsigned Windows build
  is acceptable on Steam, itch.io upload limits: written from memory in `docs/tech.md` and marked.
- That the browser demo plays acceptably on phones. Nothing has been tried on one.
- Team sizes behind some of the comparable games, and all third-party sales estimates (marked
  "est." wherever they appear).
- What the clip quoted in the original post shows. x.com could not be read.
- Big Wave's resonance idea (several timed drops). The one timing test run here showed no gain.
- The gate thresholds in section 5. They are judgement.

## 9. Where things are

| File | For |
|---|---|
| `CLAUDE.md` | Rules for every session |
| `docs/context.md` | The brief, the ten candidates, the comparable games, what the evidence implies for design |
| `docs/platform.md` | Why Steam first, the release pipeline, Next Fest, AI disclosure, store assets, the web demo, when mobile |
| `docs/tech.md` | Stack, repo layout, kit contracts, desktop shell, testing, Session A's milestones |
| `docs/water-core.md` | The water solver: equations, GPU layout, API, tests, known limits |
| `docs/games/01-house-edge.md` | Full spec, Session B's milestones |
| `docs/games/02-big-wave.md` | Full spec, Session C's milestones |
| `docs/games/03` to `10` | One-page briefs for the parked games. Each except 06 ends with a slice plan added for the demo sprint |
| `docs/demo-sprint.md` | The demo sprint of 15 December 2026: roster, rules, kickoff prompts, the demo file tool, Session Q |
| `demos/` | One self-contained HTML file per game, written by its session |
| `reports/`, `docs/questions/` | One file per session: milestone reports, and owner questions with the default taken |
| `qa/` | Session Q's reviews and `TONIGHT.md`, the owner's one-page digest |
| `spikes/` | The scripts behind the numbers, with their saved reports. Start at `spikes/README.md`. `npm run spikes` |
| `PRIVATE-business-notes.md` | The owner's goal and revenue arithmetic. Git-ignored; keep it out of the repo. |
