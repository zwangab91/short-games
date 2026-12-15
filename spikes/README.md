# Spikes: the scripts behind the numbers

Run all the pass/fail ones with `npm run spikes` from the repo root (needs python3 with numpy, and
the Chromium that Playwright drives). Each writes its output next to itself; the `REPORT` files
are the output from 15 December 2026, kept so the tables can be read without running anything.

| Script | Answers | Output |
|---|---|---|
| `house-edge-balance/balance.py --check` | What a watched round is worth for each device and gaff, what the tools are worth, the candle budget for each night, and how nine kinds of simulated player fare. Asserts the design targets. Standard library only; about 8 seconds. | `balance.json`, `REPORT.md` |
| `water-ref/water_ref.py` | Whether the reference water solver conserves volume, moves waves at the right speed, stays stable, shoals correctly, survives a dam break, and how run-up scales with splash volume. Also writes the scene the GPU solver is checked against. About 25 seconds. | `water_ref.json`, `REPORT.md` |
| `water-gpu/check.cjs` | Whether the WebGL2 solver in `water-gpu/index.html` matches the reference, in headless Chromium on software rendering. Run `water_ref.py` first. | `REPORT.txt` |
| `water-ref/focus.py` | Whether shaping the water (reflector, funnel, timing) beats adding more of it. A measurement, not a check; not part of `npm run spikes`. About a minute and a half. | `focus.json`, `FOCUS-REPORT.md` |

Rule: a number in a spec or in game code that came from one of these is changed by changing the
script and rerunning it, never by editing the number.
