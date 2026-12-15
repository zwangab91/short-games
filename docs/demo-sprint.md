# Demo sprint, 15 December 2026

Written the afternoon of 15 December for the Claude Code sessions the owner is about to start, and
for the owner. `CLAUDE.md` and `HANDOFF.md` still hold. Where this file is stricter, it wins until
the owner says the sprint is over.

## 1. What this sprint is for

The owner wants playable browser builds tonight, from as many of the ten candidates as can be
built in parallel, and has asked for maximum throughput: many sessions at once, none of them
waiting for answers.

- **Outcome.** For each game in the roster, one file the owner can open in a browser, and one page
  (`qa/TONIGHT.md`) that says which of them deserve ten minutes.
- **Not in the sprint.** The Electron shell, Steam, store pages, anything public, anything paid.
- **The gates still decide.** `HANDOFF.md` section 5 is unchanged. A slice built tonight for a
  parked game (3 to 10) does not open that game. It gives the owner the thing each brief's gate
  asks them to look at, earlier than planned.

Two things in this file break the morning's plan on purpose, and the owner should know both:

1. `HANDOFF.md` section 4 says more than three or four sessions stops helping, because the limit
   becomes the owner's time to play builds. That is still true. Session Q and its digest are the
   mitigation; they do not remove the limit.
2. Several briefs say a game should not start before an owner decision (synthesised sound for Dead
   Air, an illustrator for Star Party, the owner's writing for On Call). Tonight's slices are
   prototypes that ship nowhere. Each such decision is listed in that session's questions file
   with the default the session took.

## 2. Roster

Every folder already exists. The game folders are copies of `games/_template` with a passing
smoke test, `water/` is an empty package, and `package-lock.json` already lists all of them.

| Session | Builds | Owns | Reads after `CLAUDE.md`, `HANDOFF.md` and this file | Can start | Target tonight |
|---|---|---|---|---|---|
| **A** | Kit | `kit/`, `tools/`, `.github/`, root config, `games/_template/`, `shell/` | `docs/tech.md` | now | A0 demo file tool (section 5), then A1 |
| **B** | House Edge | `games/house-edge/`, `spikes/house-edge-balance/` | `docs/games/01-house-edge.md` | now | B1, B2, then B3 |
| **C** | Water core and Big Wave | `water/`, `games/big-wave/`, `spikes/water-*` | `docs/water-core.md`, `docs/games/02-big-wave.md` | now | C1, C2, then C3 |
| **D** | Dead Air slice | `games/dead-air/`, `spikes/dead-air-*` | `docs/games/08-dead-air.md` | now | D1 to D3 |
| **E** | On Call slice | `games/on-call/` | `docs/games/09-on-call.md` | now | E1 to E3 |
| **F** | Star Party slice | `games/star-party/`, `spikes/star-party-*` | `docs/games/10-star-party.md` | now | F1 to F3 |
| **G** | Birdie slice | `games/birdie/`, `spikes/birdie-*` | `docs/games/07-birdie.md` | now | G1 to G3 |
| **H** | Scram slice | `games/scram/`, `spikes/scram-*` | `docs/games/05-scram.md` | now | H1 to H4 |
| **I** | Low Tide slice | `games/low-tide/`, `spikes/low-tide-*` | `docs/games/04-low-tide.md`, `docs/water-core.md` | when `reports/C.md` says C1 is on main | I1 to I3 |
| **J** | Full Table slice | `games/full-table/` | `docs/games/03-house-edge-full-table.md`, `docs/games/01-house-edge.md` | when `reports/B.md` says B1 is on main | J1 to J3 |
| **Q** | Checks and the digest | `qa/` | section 6 below | about 20 minutes after the first sessions | `qa/TONIGHT.md`, kept current |

Tidewater (game 6) has no session. Its brief says all its value is in art direction, and it needs
a change to the reference solver first.

If the owner starts fewer sessions, this is the order to add them in, with the reason:

1. **A, B, C.** The two lead games and the kit under them.
2. **Q.** Without it, nobody reads ten reports.
3. **D (Dead Air).** Its brief calls it the cheapest parked game to try.
4. **H (Scram).** All logic and tables, so tests can prove most of it without a player.
5. **G (Birdie).** One question, and the owner can answer it alone in ten minutes: does a rally feel good?
6. **E (On Call), F (Star Party).** Each mostly proves a format, because the game itself needs the owner's writing or an illustrator.
7. **I, J.** When C1 and B1 land.

## 3. Sprint rules

These add to `CLAUDE.md`. Every kickoff prompt in section 7 points here.

1. **Nobody is watching. Do not wait.** If a decision belongs to the owner, write it in
   `docs/questions/<your letter>.md`: the question, the default you took, and what changes if the
   answer is different. Take the default and keep going. `CLAUDE.md` rule 11 is unchanged: anything
   that spends money, becomes visible outside the repo or deletes work is skipped and listed, never
   done.
2. **Push at least every 15 minutes, and open your pull request early as a draft.** The owner's
   usage limit can stop any session in the middle of a step, with no warning. Work that is not
   pushed is the only work at risk. The limit resets at 5:00 PM Pacific; a session that was cut off
   can be told to continue after that.
3. **Stay in your folder, and no file has two writers.** The ownership table in `CLAUDE.md`
   lists every session. In `demos/`, `reports/` and `docs/questions/` you own exactly one file:
   yours. Do not add to shared files such as `spikes/README.md`. To tell another session
   something, write it in your own questions file under a heading that names them ("For Session
   A"); every session reads all of `docs/questions/` and its own game's `qa/reports/<game>.md`
   between milestones. `node tools/ownership.mjs` checks this before you open a pull request,
   and runs on every pull request: it fails when the changes belong to more than one session, or
   touch a file only the owner may change.
4. **No new dependencies tonight.** You have TypeScript, Vite, Vitest, three.js, `@short/kit`, and
   for the water games `@short/water`. Only Session A changes root files and `package-lock.json`.
   If you think you need a package, write it in your questions file and build without it.
5. **Kit pieces that do not exist yet** (input, audio, pause menu, low-resolution rendering): use
   the stand-in rule in `CLAUDE.md`, against the interfaces in `docs/tech.md` section 5. Do not
   wait for Session A. When `reports/A.md` says a piece is on main, rebase, switch to it and
   delete your stand-in.
6. **Milestones in order, without a pause between them.** Merge each one when `npm run check` is
   green and the diff is inside your folder. Then append to `reports/<your letter>.md`: what
   works, what you verified and how, what only a person can check, and the path of the demo file.
   Then start the next milestone. When your list is finished, take the "if there is time" items in
   your spec.
7. **A demo file after every playable milestone.** Run `npm run demo -- <game>` and commit
   `demos/<game>.html` (section 5). Until Session A's tool is on main, run
   `npm run build -w games/<game>` instead and say so in your report.
8. **Use subagents for independent pieces** (rules and their tests, the design-check script, the
   view, the DOM screens) when that is faster. The owner has asked for throughput. One writer per
   file.
9. **Judge it the way the owner will.** After every visual change, run the smoke test and open the
   screenshot. Before you call a milestone playable, drive it from start to finish through
   `window.__test` with at least one scripted player, and say in the report what that player did.
10. **Ten games share one check.** While you iterate, use the per-game commands
    (`npm run typecheck -w games/<game>`, `npx vitest run games/<game>`, `npm run build -w
    games/<game>`, `npm run smoke -w games/<game>`). Run the full `npm run check` before each
    merge. If main is red because of someone else's folder, do not fix their folder: write one line
    under "For Session Q" in your questions file and carry on from your branch.
11. **Your numbers come from your own script.** Each slice spec names a design-check script under
    `spikes/<game>-*/`. Write it first (Python with NumPy, or Node), commit its JSON output and a
    short `REPORT.md` beside it, add `"spike"` to your game's `package.json` scripts so
    `npm run spike -w games/<game>` reruns it, and add a unit test that fails when the game's
    tables and that JSON disagree.
12. **Text and assets.** `CLAUDE.md` rule 6 as written. Shapes drawn by code at run time are fine
    and need no ledger entry. No asset files tonight, with one exception: a data file with a clear
    licence (Star Party's star catalogue), recorded in `content/assets.json`.

## 4. How the owner plays a build

- **The file.** `demos/<game>.html` on main (or on the session's branch) is one self-contained
  page. Download it and double-click it. It makes no network requests and needs no server.
- **On a phone** (House Edge is meant to play by touch): send the file to the phone, or ask any
  Claude chat session to publish it as a private page.
- **In a session.** `npm run dev -w games/<game>`.
- **What to open first.** `qa/TONIGHT.md`.

## 5. A0: the demo file tool (Session A, before anything else)

Ten sessions need this, so it comes before A1.

`tools/demo.mjs <game>` builds one game and writes `demos/<game>.html`:

- Run that game's Vite build with dynamic imports inlined, so the output is one script and at most
  one stylesheet.
- Write `index.html` with every local script and stylesheet inlined. A module script with a `src`
  does not load from `file://`; an inline one does. Escape `</script>` inside the code.
- Inline each file under `public/assets/` that the build references as a `data:` URL, up to 2 MB
  each. JSON imported by the code is already in the bundle.
- Fail with a list if anything could not be inlined, or if the result would request any URL that
  is not `data:` or `blob:`.
- Print the file size. Warn above 5 MB.

Root script: `"demo": "node tools/demo.mjs"`, used as `npm run demo -- <game>`.

**A0 is done when** `npm run demo -- _template` writes `demos/_template.html`; a smoke test opens
that file from `file://` in headless Chromium, runs the template's existing checks, and records no
network request; `tools/smoke-lib.cjs` has a mode for opening a file, which the other sessions can
use for their own demo; and `reports/A.md` says it is on main.

## 6. Session Q: checks and the digest

Q is the owner's eyes for the evening. It builds nothing and judges everything.

- **Owns** `qa/`. Never edits another folder. Reads every branch.
- **Loop, about every 15 minutes:** list open pull requests and recent merges. For each game that
  changed: check out the branch in a separate worktree, run `npm ci` and that game's typecheck,
  tests, build and smoke test, open its screenshots, and drive it through `window.__test` using the
  scripted players its spec names. Compare what you see with the milestone's "done when" list in
  the spec, line by line.
- **Per game:** `qa/reports/<game>.md`, rewritten each pass: status against each milestone; what
  you ran and its result; what you saw in the screenshots; the three most important problems, each
  with a way to reproduce it; and what a person must still check (feel, sound, real frame rate).
- **For sessions:** defects go in that game's own report, most severe first, each with the branch
  and a way to reproduce it. Sessions read their game's report between milestones. There is no
  shared inbox: a file several sessions append to is a merge conflict waiting to happen.
- **For the owner:** `qa/TONIGHT.md`, one page, rewritten each pass. A table of every game:
  milestone reached, where the demo file is, minutes of play it offers, your verdict against the
  brief's gate as far as a script can judge it, and the top problem. Above the table, an ordered
  list: "play these first", with one reason each. Below it: every open owner question from
  `docs/questions/*.md`, grouped by game, with each session's default.
- **Also watch main.** After every merge, run the full `npm run check` on main. If it is red, say
  so at the top of `qa/TONIGHT.md`, naming the merge, and in that game's report.
- **Be exact about what you could not judge.** Headless tests run on software rendering with no
  sound. Never report a frame rate, and never say something feels good.

## 7. Kickoff prompts

Paste one into each new session on this repo. Start A, B and C first.

**Session A (kit)**

```
You are Session A (kit) on the short-games repo, in the demo sprint. Read CLAUDE.md, HANDOFF.md,
then docs/demo-sprint.md (its rules apply tonight), then docs/tech.md in full. You own kit/,
tools/, .github/, the root config files, games/_template/ and shell/. First run
`npm ci && npm run check` and confirm it passes.
Deliver in order, merging each piece to main as soon as it is green: A0, the demo file tool in
docs/demo-sprint.md section 5; then A1 from docs/tech.md, starting with input (touch is a
first-class device), then audio, settings and the pause menu, the low-resolution render helper,
and reel capture, updating games/_template to use each. Then fix the CI workflow on its first real
run. Leave A2 (the Electron shell) until everything above is merged.
Ten other sessions build on the kit tonight. Never break an existing export, land small pull
requests often, and after every merge append to reports/A.md exactly what is now available and how
a game switches to it from a stand-in. Work unattended: follow the sprint rules for owner
questions, pushing every 15 minutes, and subagents. Do not publish, deploy or spend anything.
```

**Session B (House Edge)**

```
You are Session B (House Edge) on the short-games repo, in the demo sprint. Read CLAUDE.md,
HANDOFF.md, then docs/demo-sprint.md (its rules apply tonight), then docs/games/01-house-edge.md
in full, and the parts of docs/tech.md about game structure and testing. You own
games/house-edge/ (already there, as a copy of the template) and spikes/house-edge-balance/. First
run `npm ci && npm run check && npm run spikes` and confirm they pass.
Deliver B1 (rules and balance tests; re-export the rules from src/rules/index.ts, because Session
J imports them as @short/house-edge/rules), then B2 (Nights 1 and 2 playable with mouse, keyboard
and touch), then B3 as far as tonight allows. When B1 is on main, say so in reports/B.md so that
Session J can start. After B2 and after every later merge, write demos/house-edge.html and report
the median time per case from three scripted policies.
Work unattended: follow the sprint rules for owner questions, stand-ins for kit pieces that do not
exist yet, pushing every 15 minutes, and subagents (the rules tests, the nine simulated players
and the view can be built side by side). Do not publish, deploy or spend anything.
```

**Session C (water core and Big Wave)**

```
You are Session C (water core and Big Wave) on the short-games repo, in the demo sprint. Read
CLAUDE.md, HANDOFF.md, then docs/demo-sprint.md (its rules apply tonight), then
docs/water-core.md and docs/games/02-big-wave.md in full, and the parts of docs/tech.md about game
structure and testing. You own water/ (an empty package is there), games/big-wave/ (a copy of the
template) and spikes/water-*. First run `npm ci && npm run check && npm run spikes` and confirm
they pass.
Deliver C1 (the @short/water package: WaterRef, WaterSim matching it, probes, rendering and the
demo page), then C2 (the pond playable), then C3 as far as tonight allows. Keep the API in
docs/water-core.md section 5 exactly, or change the doc in the same pull request and say so in
reports/C.md, because Session I builds on setSource and editBed the moment C1 is on main. When C1
is on main, say so in reports/C.md. After C2 and after every later merge, write
demos/big-wave.html. The reference solver in spikes/water-ref is the oracle: when the GPU and the
reference disagree, the GPU is wrong.
Work unattended: follow the sprint rules for owner questions, stand-ins for kit pieces that do not
exist yet, pushing every 15 minutes, and subagents. Do not publish, deploy or spend anything.
```

**Sessions D to J (slices).** One prompt, with the row filled in from this table:

| Letter | Game | Folder | Spec | Milestones | Extra line |
|---|---|---|---|---|---|
| D | Dead Air | `games/dead-air/` | `docs/games/08-dead-air.md` | D1 to D3 | none |
| E | On Call | `games/on-call/` | `docs/games/09-on-call.md` | E1 to E3 | none |
| F | Star Party | `games/star-party/` | `docs/games/10-star-party.md` | F1 to F3 | none |
| G | Birdie | `games/birdie/` | `docs/games/07-birdie.md` | G1 to G3 | none |
| H | Scram | `games/scram/` | `docs/games/05-scram.md` | H1 to H4 | none |
| I | Low Tide | `games/low-tide/` | `docs/games/04-low-tide.md` | I1 to I3 | Also read docs/water-core.md. Start only when reports/C.md says C1 is on main; if it is not there yet, do I1, which needs only the reference solver, and check again. |
| J | Full Table | `games/full-table/` | `docs/games/03-house-edge-full-table.md` | J1 to J3 | Also read docs/games/01-house-edge.md. Start only when reports/B.md says B1 is on main; import the rules as @short/house-edge/rules and never copy them. |

```
You are Session <LETTER> (<GAME> slice) on the short-games repo, in the demo sprint. Read
CLAUDE.md, HANDOFF.md, then docs/demo-sprint.md (its rules apply tonight), then <SPEC> in full:
the brief, then its "Slice plan" section, which is your work order. Read the parts of docs/tech.md
about game structure and testing. You own <FOLDER> (already there, as a copy of the template) and
any spikes/ folder your spec names. First run `npm ci && npm run check` and confirm it passes.
<EXTRA LINE>
Deliver milestones <MILESTONES> in order, merging each when it is green. Write the design-check
script first; the game's numbers come from it. After every playable milestone, write
demos/<game>.html and append to reports/<LETTER>.md. This is a prototype for the owner to judge
against the gate in the brief, so prefer the shortest path to something a person can play over
anything a player would not notice.
Work unattended: follow the sprint rules for owner questions, stand-ins for kit pieces that do not
exist yet, pushing every 15 minutes, and subagents. Do not publish, deploy or spend anything.
```

**Session Q (checks and the digest)**

```
You are Session Q (checks and the digest) on the short-games repo, in the demo sprint. Read
CLAUDE.md, HANDOFF.md, then docs/demo-sprint.md in full; section 6 is your job. Skim every spec in
docs/games/ so you know each milestone's "done when" list. You own qa/ and edit nothing else.
First run `npm ci && npm run check` on main.
Then loop until told to stop: review every branch and merge as section 6 describes, keep
qa/reports/<game>.md and qa/TONIGHT.md current, and push after every pass. Use
subagents to review several games at once. Be exact about what a headless run cannot judge. Do not
edit other sessions' code, and do not publish, deploy or spend anything.
```

## 8. What each slice can and cannot tell the owner

| Slice | A good result tonight shows | It cannot show |
|---|---|---|
| House Edge B2 | Whether the chalk lines, the candle and the stamp make a judgement under pressure | Whether the horror lands: there is no sound and no final art |
| Big Wave C2 | Whether one more run is tempting, and whether Aim changes how you think | Real frame rates; the late stages |
| Dead Air | Whether nulling a signal by ear and by needle is a game, and whether the third signal unsettles | Anything about sound quality from a headless test: the owner needs headphones |
| On Call | Whether the script format lets the owner write a request without code | Whether the game is good: that is the owner's writing |
| Star Party | Whether finding a target by hopping feels calm | Whether anyone would buy it without drawings |
| Birdie | Whether a smash feels different from a drop on one machine | Anything about online play |
| Scram | Whether three roles and one table produce talk; whether every generated shift is solvable | Whether three strangers enjoy it: that needs three people on a call |
| Low Tide | Whether digging one trench visibly drains a pond | First-person art |
| Full Table | Whether splitting House Edge's evidence across three screens causes an argument | Networking of any kind |
