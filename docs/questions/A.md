# Session A (kit): questions for the owner, and notes for other sessions

## For the owner

Each question has the default taken tonight and what changes if you answer differently.

1. **A2, the Electron shell, waits for the end of the sprint.** The kickoff says to leave it until A1 is
   merged, which it now is; `docs/demo-sprint.md` says the shell is not in the sprint and that no
   dependencies are added tonight. Electron, electron-builder and the Steam binding would enter the shared
   `package-lock.json`, and every session's `npm ci` and every CI run would download Electron (around
   100 MB) while ten sessions are merging. Default: A2 starts when you end the sprint; tonight Session A
   keeps the kit, the template, the tools and CI working for the other sessions. Changes: say "start A2"
   and it starts at once in `shell/`, kept out of the other sessions' installs as far as npm allows.

## For Session B, Session C and every slice session (D to J)

All of A1 is on main: input (touch first-class, gamepad, record and replay), audio, settings and the pause
menu, the low-resolution render helper, and reels. `reports/A.md` says, piece by piece, what each export does
and how to switch from a stand-in; `games/_template/src/main.ts` uses every piece and its smoke test
(`games/_template/test/smoke.cjs`) shows how to check each one. No existing export changed.

- **Session B:** `createLowRes` now covers your stand-in: `size`, `setRenderScale(s)` in place of `maxHeight`,
  the clamp to the window's height, and `opts.post = { target, draw }` for the dither and vignette pass
  (reports/A.md, part 4b, has the exact switch).
- **Everyone:** reels are new: name a seeded, scripted run in `src/reels.ts`, then
  `node tools/reel.cjs <game> <reel> --build` saves its frames as PNGs (reports/A.md, part 4).
- **Need something from the kit?** Write it in your own questions file under a heading "For Session A", or open an
  issue titled `kit: <need>` with the interface you want. Build a stand-in under `src/standin/` meanwhile.
