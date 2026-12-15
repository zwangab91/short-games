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
