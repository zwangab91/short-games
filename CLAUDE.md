# short-games: standing rules for every Claude Code session

This repo holds a set of short premium PC games (30 minutes to 3 hours, about $5) and the shared
code under them. Several Claude Code sessions work here at the same time, one per area.

Read in this order: this file, `HANDOFF.md` (decisions, who owns what, your kickoff prompt), then
the doc for your area (`docs/tech.md`, `docs/water-core.md`, or your game's spec in `docs/games/`).
During the demo sprint that began on 15 December 2026, read `docs/demo-sprint.md` straight after
`HANDOFF.md`: it adds sessions D to J and Q, and its rules apply until the owner ends the sprint.

## Commands

```
npm install            # once
npm run check          # typecheck + unit tests + content check + build + browser smoke tests. Must pass before you merge.
npm test               # Vitest only (Node, no browser)
npm run dev -w games/<name>      # dev server for one game
npm run build -w games/<name>    # static build in games/<name>/dist
npm run smoke -w games/<name>    # headless-browser test of that build (writes games/<name>/out/smoke.png: look at it)
npm run provenance               # content check; add `-- --release` for the release rules
npm run spikes                   # design checks: balance numbers, water solver, GPU solver vs reference (needs python3 + numpy)
npm run demo -- <name>           # one self-contained demos/<name>.html the owner can double-click (Session A adds this first; docs/demo-sprint.md, section 5)
npm run spike -w games/<name>    # a slice's own design-check script, where its spec names one
node tools/ownership.mjs         # fails if your branch changes files outside one session's area (also runs on every pull request)
```

## Who owns what

| Area | Directories | Session |
|---|---|---|
| Kit and desktop shell | `kit/`, `shell/`, `tools/`, `.github/`, root config files, `games/_template/` | A |
| House Edge | `games/house-edge/`, `docs/games/01-house-edge.md`, `spikes/house-edge-balance/` | B |
| Water core and Big Wave | `water/`, `games/big-wave/`, `docs/water-core.md`, `docs/games/02-big-wave.md`, `spikes/water-*` | C |
| Dead Air slice | `games/dead-air/`, `docs/games/08-dead-air.md`, `spikes/dead-air-*` | D |
| On Call slice | `games/on-call/`, `docs/games/09-on-call.md` | E |
| Star Party slice | `games/star-party/`, `docs/games/10-star-party.md`, `spikes/star-party-*` | F |
| Birdie slice | `games/birdie/`, `docs/games/07-birdie.md`, `spikes/birdie-*` | G |
| Scram slice | `games/scram/`, `docs/games/05-scram.md`, `spikes/scram-*` | H |
| Low Tide slice | `games/low-tide/`, `docs/games/04-low-tide.md`, `spikes/low-tide-*` | I |
| Full Table slice | `games/full-table/`, `docs/games/03-house-edge-full-table.md` | J |
| Checks and the digest | `qa/` | Q |
| Shared by all | In `demos/`, `reports/` and `docs/questions/`, each session owns the one file named for its game or letter | all |

Edit only what you own. `tools/ownership.mjs` enforces it on every pull request: one pull request,
one session's files. If you need a change elsewhere, open an issue or a PR that touches nothing
else and say why; do not work around a missing kit feature by copying kit code into a game. If the
kit lacks something you need today, write the smallest stand-in under `games/<name>/src/standin/`
behind the interface given in `docs/tech.md`, and delete it when the kit version lands.

## Rules that must keep holding

1. **Rules code is pure.** Game rules and simulation live in plain TypeScript with no DOM, no
   three.js, no clock and no `Math.random()`. All randomness comes from `makeRng` in `@short/kit`,
   seeded. The same seed and the same inputs give the same game on every machine.
2. **Fixed time step.** Rules advance through `createLoop` in equal steps. Rendering interpolates.
   Nothing in the rules reads `performance.now()` or `Date.now()`.
3. **Every game exposes `window.__test`** (`advance(n)`, `snapshot()`, plus what its smoke test
   needs) and honours `?test=1` (do not start the loop) and `?seed=N`. See `games/_template`.
4. **Numbers come from scripts, not from prose.** Odds, budgets and tuning tables are produced by
   the scripts in `spikes/` (later by tests in the game). To change a number, change the script,
   rerun it, and update the code and the doc from its output. A unit test must fail when code and
   script disagree.
5. **The game never lies about odds.** Any probability shown to the player is computed from the
   same constants the simulation uses, and outcomes are sampled from exactly those probabilities.
   No rubber-banding, no scripted luck.
6. **Content provenance.** No AI-generated images, textures, models, audio, music or voice, ever.
   Every file under `games/*/public/assets/` has an entry in that game's `content/assets.json`
   (who made it, licence, source). All player-facing text lives in `content/strings.<locale>.json`;
   text you write is marked `"by": "ai-draft"` and the owner rewrites it before release. You may
   never mark a string `owner` or `human:*` yourself. `npm run provenance` enforces this. Reasons:
   `docs/platform.md`, section "AI disclosure".
7. **No network at run time.** No analytics, ads, payments, accounts, remote fonts, CDNs or
   third-party scripts unless the owner says so in writing. The web build must work offline once
   loaded and with storage blocked.
8. **Saves are versioned.** Use `createSave`. When the shape changes, bump the version and add a
   migration with a test. A reload must never re-roll an outcome the player has already seen.
9. **Games talk to `Platform`, never to Electron or Steam.** Achievements, saves, fullscreen,
   quitting and the store link all go through `getPlatform()` from the kit.
10. **Performance budget.** 60 fps at 1280x800 on integrated graphics (Steam Deck class), page
    memory under 300 MB, first interaction within 3 seconds of launch. Headless tests run on
    software rendering and say nothing about speed: never quote their frame times.
11. **Spend, publish, delete: ask first.** Anything that costs money, becomes visible outside this
    repo (store pages, itch.io, deploys, posts, emails), or deletes work needs the owner's yes.
    So does changing a row in the decisions table in `HANDOFF.md`.

## Working agreements

- Branch as `<session letter>/<topic>` (for example `b/night-flow`). If your environment only lets
  you push to branches that start with `claude/`, use `claude/<letter>-<topic>`. Never push to
  main directly and never force-push. Open a pull request; merge it
  yourself when `npm run check` and CI are green and the diff touches only directories you own.
  Anything else waits for the owner.
- Small commits with plain messages. Keep Claude credited on every commit (author, or a
  `Co-Authored-By: Claude <noreply@anthropic.com>` trailer) so it shows as a contributor.
- Dependencies go in your own package's `package.json`, with exact versions. The root
  `package-lock.json` is shared, so it will conflict when two sessions add packages: take main's
  copy, run `npm install`, and commit the result. Never hand-edit it.
- Look at what you built. After a visual change, run the smoke test and open the screenshot.
- When you finish a milestone, report: what works, what you checked and how, what you could not
  check here (real GPU speed, Steam overlay, gamepads, sound), and what you need from the owner.
- The owner judges by outcome. Do not hand back steps you could have done yourself.

## Environment notes (true of the cloud container this was written in, 15 Dec 2026)

- Node 22, npm 10, Python 3.13 with NumPy. Shell network reaches the npm registry and GitHub only.
  If you need a file from anywhere else (asset packs, the Steamworks SDK), say so; the owner
  supplies it. Do not look for another route to a blocked host.
- Chromium and Playwright are preinstalled globally. Load Playwright with `require('playwright')`
  from a `.cjs` file (ES-module `import` does not see global packages). Do not add `playwright` to
  `package.json` and do not run `playwright install`. Check with
  `node -e "console.log(require.resolve('playwright'))"`; if that fails, your environment differs
  and you should install it normally.
- There is no GPU. WebGL2 runs on SwiftShader with the flags in `tools/smoke-lib.cjs`; float
  render targets work. Use it to test correctness, not speed.
- The root `package.json` sets `"type": "module"`, so a CommonJS script must be named `.cjs`.
