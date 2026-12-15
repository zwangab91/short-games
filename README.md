# short-games

Short premium PC games for Steam, and the shared code under them.

- Start with [`HANDOFF.md`](HANDOFF.md): the plan, the decisions, who builds what.
- [`docs/demo-sprint.md`](docs/demo-sprint.md): the demo sprint of 15 December 2026, with a kickoff prompt for every session.
- [`CLAUDE.md`](CLAUDE.md): the rules every Claude Code session follows.
- [`docs/`](docs/): platform, technical plan, water simulation, one spec or brief per game.

```
npm install
npm run check     # typecheck, unit tests, content check, build, browser smoke test
npm run spikes    # the scripts behind the design numbers (needs python3 with numpy)
npm run dev -w games/_template
```

Nothing here is released. Titles are working titles.
