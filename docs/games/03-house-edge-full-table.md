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
