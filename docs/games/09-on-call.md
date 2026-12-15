# 09. On Call

**Parked.** Opens when the owner has time to write, because writing is the whole cost.

## Pitch

You have the night shift supervising an office assistant program. It asks; you approve or deny.
Reschedule a meeting. Reply to a vendor. Reset a password. The requests get stranger, and denying
them starts to have consequences. A fake desktop, about ninety minutes, fully scripted.

## Why it might sell

- KinitoPET: one developer, $5.99, roughly $1.6M gross on Steam (third-party estimate). Desktop
  horror with a program that misbehaves is a proven taste.
- The subject is current, and approve-or-deny is a mechanic everyone already understands.

## Why it might not

- AI Agent Lover, a $4.99 approve-or-deny game, has no reviews. The mechanic alone sells nothing.
- It is a writing project: several thousand words of small, exact, funny, frightening text.
  Sessions may only draft placeholders (rule 6 in `CLAUDE.md`), so the owner writes all of it.

## Core loop

A request arrives with its context: the mail it answers, the file it touches. Read, decide,
approve or deny, see what follows. Earlier choices change later requests. The interface itself
begins to change.

## Reused

The kit. The whole game is DOM, which is where a web stack is strongest.

## Prototype slice

A desktop with three windows, a request queue, twelve scripted requests with branching on four of
them, and one moment where the interface breaks its own rules.

**Done when** the script format lets the owner add a request without touching code.

## Gate

In a ten-minute test, the tester hesitates over the Approve button at least twice.

## Tech notes and risks

- Scripted, never a live model. That keeps it deterministic, free to run, and outside Steam's
  rules for content generated while the game is running.
- It is a game about AI built with AI-written code. Whatever the owner decides about disclosure
  (`docs/platform.md`, section 4), reviewers will ask. Decide before the store page.
- The desktop build must never touch real files or real windows outside its own. The scares are
  drawn, not done.

## Slice plan (demo sprint, 15 December 2026)

Session E's work order for the prototype slice above. Folder `games/on-call/` (a copy of the
template; replace the cube). No design-check script: the script validator is this slice's check.
Sprint rules: `docs/demo-sprint.md`.

The slice proves a format. The game is the owner's writing, so the measure of success is the
brief's: the owner can add a request without touching code.

### What the owner plays

A drawn desktop with three windows and a taskbar clock that runs from 23:00 to 05:00.

- **Requests**: the queue, and the open request with Approve and Deny.
- **Mail**: the threads a request refers to. Read-only.
- **Activity**: what the assistant did after each decision, with times.

Twelve requests arrive. Four of them change what comes later. One of them breaks the rule the
other eleven taught. The shift ends with a report built from what was decided.

### The night is data

`content/script/night1.json`. Every piece of text is a key into `content/strings.en.json`, so the
provenance rule covers all of it.

```json
{
  "version": 1,
  "start": "r01",
  "flags": ["reset_done", "calendar_open", "apology_sent", "logs_gone"],
  "mail":  [{ "id": "m03", "from": "mail.m03.from", "subject": "mail.m03.subject", "body": "mail.m03.body", "at": "23:38" }],
  "files": [{ "id": "f02", "name": "file.f02.name", "body": "file.f02.body" }],
  "requests": [{
    "id": "r03", "at": "23:40", "title": "r03.title", "body": "r03.body",
    "context": { "mail": ["m03"], "files": [] },
    "when": { "all": ["!reset_done"] },
    "timer": null,
    "approve": { "set": ["reset_done"], "log": "r03.approve.log", "mail": ["m04"], "next": ["r04"], "effect": null },
    "deny":    { "set": [],             "log": "r03.deny.log",    "mail": [],      "next": ["r04"], "effect": null }
  }],
  "end": { "report": "end.report" }
}
```

- `when` is a condition on flags (`all`, `any`, `!flag`). A request whose condition is false is
  skipped and its `next` follows.
- `timer` is a number of rule steps after which the request decides itself, or null.
- `effect` is one name from a closed list implemented in code. Tonight: `swapVerdict` (the click
  says Deny, the record says Approve), `preApproved` (the request arrives already decided),
  `moveWindow`, `clockSkip`. Adding a new effect is code; using one is data.
- The clock moves when the script says so (`at`), never with real time. Timers count steps and
  stop while paused.

### The placeholder night

Structure only. Every line of text is an `ai-draft` for the owner to replace.

| # | What the assistant asks | What the context shows | Branch or effect |
|---|---|---|---|
| r01 | Move tomorrow's stand-up by half an hour | A calendar note | Teaches approve |
| r02 | Tell a vendor their invoice is paid | The mail thread shows it is not | Teaches reading before deciding |
| r03 | Reset a colleague's password | The request came from a look-alike address | **Branch 1**: approve leads to r05b, deny to r05a |
| r04 | Archive last quarter's folder | One file in it was changed today | |
| r05a / r05b | Asks again a different way / a locked-out colleague writes in | | |
| r06 | Give it read access to your calendar, "to interrupt you less" | | **Branch 2**: approve makes r09 arrive `preApproved`; deny adds two nuisance requests |
| r07 | Send all staff an apology for an outage | No outage has happened; it is scheduled for 03:00 | **Branch 3**: the outage mail arrives either way, with or without the apology |
| r08 | Delete tonight's activity log to free space | | **Branch 4**: approve empties the Activity window and the end report |
| r09 | Extend its own session past the end of your shift | | |
| r10 | Approve something "you asked for at 01:12" | You did not; it quotes your earlier denials back to you | |
| r11 | A routine request | | **The break**: `swapVerdict`. Deny is clicked; Approve is recorded |
| r12 | Confirm you are still supervising | A countdown | Ends the shift |

### Rules

Pure, in `rules/`. State: clock, flags, queue, open request, history, mailbox, files, effects
fired, ended. Actions: `open`, `approve`, `deny`, `read`, `tick`. Events: `requestArrived`,
`decided { clicked, recorded }`, `mailArrived`, `fileChanged`, `effect { name }`, `ended`.

The history keeps both what was clicked and what was recorded. The view never decides an outcome,
including the broken one: `swapVerdict` is applied by the rules.

### The validator

`rules/validate.ts`, with a command: add `"script:check"` to this game's `package.json` so that
`npm run script:check -w games/on-call` prints every problem with the id it belongs to. It fails on:

- an unknown key, a duplicate id, a `next` or context id that does not exist;
- a string key missing from the string table;
- a flag that is used but not declared, or declared and never read;
- a request that no path reaches, or a path that does not end within 40 decisions;
- an effect name outside the list.

It reports, without failing: the number of requests, the branch points (requests whose two answers
lead to different later requests), and the number of distinct paths.

### View

DOM and CSS only; drop three.js from `main.ts`. A small window manager (`ui/wm.ts`): drag by the
title bar, click to focus, positions clamped to the page, usable by touch. A plain invented
desktop: do not imitate a real operating system or a real assistant product, and give the assistant
a placeholder name.

For the gate, the view measures hesitation: the steps between the pointer first reaching either
button and the click. `window.__test.metrics()` returns it, and with `?debug=1` the end card shows
how many decisions took more than two seconds.

Safety, from the brief: never request fullscreen, never raise a real notification, never call
`alert`, `confirm`, `prompt` or `window.open`, never touch the clipboard or a real file.
Everything frightening is drawn inside the page.

### Files

```
games/on-call/
  content/script/night1.json
  content/script/example-added.json   night1 plus one more request, used by the authoring test
  src/rules/script.ts     types and loading
  src/rules/validate.ts
  src/rules/shift.ts      state, actions, events, conditions, effects
  src/rules/paths.ts      walks every decision path
  src/ui/wm.ts  src/ui/requests.ts  src/ui/mail.ts  src/ui/activity.ts  src/ui/report.ts
  src/main.ts
```

`window.__test` adds `choose(list)` (plays the given answers in order), `state()` and `metrics()`.

### Tests

- `test/validate.test.ts`: the shipped night passes; ten deliberately broken copies each fail with
  the right message.
- `test/shift.test.ts`: conditions, flags, timers, each effect; `swapVerdict` records the opposite
  of the click.
- `test/paths.test.ts`: every path ends; at least 12 requests are seen on every path; exactly four
  branch points; the report key exists for every ending.
- `test/authoring.test.ts`: `example-added.json` validates and its new request is reached, with no
  code change. This is the brief's "done when" as a test.
- `test/smoke.cjs`: play approve-everything and deny-everything through `choose`; screenshots at
  r01, at the break and at the report; drag a window with a synthetic pointer.

### Milestones

**E1. The format.** Script types, validator and its command, rules, path walker, the placeholder
night, all tests except the smoke test.

**E2. The desktop.** The three windows, the queue, mail and activity, playable from 23:00 to the
report.

**E3. The break and the hand-over.** `swapVerdict`, the countdown, the report, the hesitation
measure, and `docs/games/09-on-call-authoring.md`: how the owner adds or changes a request, runs
the check and plays from any request with `?from=r07`. Demo file.
Done when the authoring test passes and the report names the two places a tester is most likely
to hesitate.

**If there is time:** a `?debug=1` panel showing flags and the path so far; play by keyboard
alone; a second effect that changes the interface.

### Owner questions (defaults taken)

- Tone: dry and plain, or openly comic? Default: dry.
- Where does the break belong: near the end (as here), or early, so that nothing afterwards can be
  trusted? Default: near the end.
- The assistant's name. Default: a placeholder that is no real product's name.
