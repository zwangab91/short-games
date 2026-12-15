# 03. House Edge: Full Table

**Parked.** Opens only if House Edge passes gate G3 as "strong". It reuses that game's rules,
room and devices, so it has no value before then.

## Pitch

The same back room with two to four players. One runs the table: before each case, in secret and
from a limited purse, that player decides whether the device is rigged and how subtly. The others
audit it on one shared candle and must agree on the stamp. The runner may talk the whole time.
Then the seats rotate.

## Why it might sell

- The largest short-game hits of 2026 were friend-group games: Bombanana ($7.99, 1M copies in 10
  days), Worst Class Ever ($6.99, 1M in 12 days, a team of 8), Meccha Chameleon (2 developers,
  about $6, 20M in 63 days). Developer-reported.
- Buckshot Roulette and A Game About Digging A Hole each followed a single-player hit with a
  multiplayer version.
- An owned audience: everyone who finished the solo game.

## Why it might not

- Those hits came from teams with multiplayer experience or with luck that cannot be planned.
- Online play is the largest technical risk on the whole list.
- A neighbour exists: The Crooked Table (four-player social deduction with bluffing cards,
  $3.99, released 10 December 2026, per Steam's app data). Different mechanic, same shelf.

## Core loop

One case at a time, as in the solo game. The runner sets the device (honest, blatant or subtle;
subtle costs more of the purse) and then tries to steer the room. The auditors watch, use the
tool, argue and stamp. Auditors score for correct stamps; the runner scores for every wrong one.
Whoever presses the stamp loses the finger.

A variant worth trying in the prototype: split what the auditors can see (one has the tally, one
the tool, one the charge sheet and tips) so they have to talk.

## Reused

All of `games/house-edge/src/rules`, the room, devices, sounds. New: roles, a lobby, networking.
Voice is left to Steam or Discord.

## Prototype slice (browser only, no networking)

Three browser tabs on one machine, linked with `BroadcastChannel`: one runner's view and two
auditors' views, driving the existing rules with the runner's tab as the authority. Enough to put
three people on a video call, each sharing nothing but their own tab.

**Done when** three testers can play a night that way.

## Gate

Three testers argue about a stamp, and at the reveal somebody shouts. If they play in silence,
the roles are wrong; change them before any networking is written.

## Tech notes and risks

- Rules are deterministic and the state is tiny, so the design is host-authoritative with actions
  sent to the host and state sent back. No physics to synchronise.
- Transport for the Steam build: Steam's networking through `steamworks-ffi-node`, which lists
  networking among its features. **Not tested in any way.** Spike it before promising anything.
- No online play in the browser demo unless the owner accepts running a signalling server.
- Needs four machines and four Steam accounts to test properly: an owner task.

## Slice plan (demo sprint, 15 December 2026)

Session J's work order for the prototype slice above. Folder `games/full-table/` (a copy of the
template; replace the cube). No design-check script: every number is House Edge's. Sprint rules:
`docs/demo-sprint.md`. Read `docs/games/01-house-edge.md` first.

**Depends on Session B.** Start when `reports/B.md` says B1 is on main. Import the rules as
`@short/house-edge/rules` (the dependency is already declared). Never copy them: if you need
something they do not export, ask Session B in your questions file ("For Session B").

The slice tests one idea before any networking exists: when House Edge's evidence is split across
three people, do they argue?

### What the owner plays

Nights 1 and 2 of House Edge, with the same tables, budgets and odds, on three screens joined on
one machine, plus a solo view that shows all three.

| Role | Sees | Can do |
|---|---|---|
| **Tally** | The chips, the count of looks, the two chalk lines | Watch a round |
| **Tools** | The tool card, the tool's reading, the candle | Use the tool |
| **Papers** | The placard, the charge sheet, the tip slip | Nothing but read aloud |

Anyone may press the stamp, and whoever presses it loses the finger if it is wrong. Each player
has their own hand of five. The candle is shared. So every case ends with a negotiation: who is
sure enough to risk it?

The traitor mode in the brief is not in the slice.

### Rules

Thin, pure, and on top of House Edge's. Nothing about odds is decided here.

- **Table state** is House Edge's `RunState` plus `hands` (fingers per role) and `stampedBy`.
- **Permissions.** `look` from Tally only, `tool` from Tools only, `stamp` from anyone, `next` from
  anyone once the reveal has played.
- **Projection.** `project(state, role)` returns what that role may see. It is the only thing
  sent to a role's screen.
- **A hand at zero.** That player can no longer stamp. If every hand is at zero, the night
  restarts as House Edge's rule 7 says, with two fingers each.

### Three tabs

`BroadcastChannel('table:' + room)`, with the first tab in a room as host. The host applies
actions with House Edge's `apply` and sends each role its projection after every action.
`?room=abc&role=tally|tools|papers|all`. If the host closes, the others say so.

The same shape of code exists in `games/scram/src/net/`. Do not import it and do not share it
tonight; write your own small copy and note in your report that a shared version belongs in the
kit later.

Three tabs need a served page (`npm run dev`). The demo file opens in the solo view and says so.

### View

DOM only; drop three.js from `main.ts`. Three plain panels: chips as a stacked column with two
chalk lines; a tool card and a candle as a bar; three slips of paper. A stamp button on every
panel with a hold of 0.6 s, as in House Edge. Text comes from the string table as `ai-draft`;
numbers come from the rules tables, never from strings.

### Files

```
games/full-table/src/
  rules/table.ts      state, permissions, hands, actions on top of @short/house-edge/rules
  rules/project.ts    what each role sees
  rules/players.ts    three simulated players who share what they see truthfully
  net/room.ts         the channel and the host
  ui/tally.ts  ui/tools.ts  ui/papers.ts  ui/solo.ts  ui/lobby.ts
  main.ts
```

`window.__test` adds `night(policy)` (three simulated players play the current night; returns the
log), `state()` and `role()`.

### Tests

- `test/project.test.ts`: for every state in a played night, a role's projection has none of the
  fields that belong to another role alone, and the truth is in nobody's projection before the
  stamp.
- `test/table.test.ts`: permissions; the stamper loses the finger; a hand at zero cannot stamp;
  the restart.
- `test/parity.test.ts`: the same seed and the same actions give the same looks, hits and truths
  as House Edge's own rules. The split changes who sees, never what happens.
- `test/room.test.ts`: the message protocol against a fake channel.
- `test/smoke.cjs`: three pages in one browser context play Night 1 with the simulated players;
  one screenshot per role and one of the solo view.

### Milestones

**J1. The split.** `table.ts`, `project.ts`, the simulated players, the tests.

**J2. The room.** The channel, the host, the lobby, the protocol test.

**J3. Three screens.** The role panels, the solo view, the smoke test. Demo file.
Done when three pages finish Night 1 in the smoke test and the screenshots show each role
holding a different piece of the case.

**If there is time:** a fourth player with no information who can only stamp; the traitor's
projection, behind a switch, with no scoring yet.

### Owner questions (defaults taken)

- Does the stamper alone lose the finger, or the whole table? Default: the stamper alone, as in
  the brief.
- May a player with no fingers still talk? Default: yes.
