# Hardware checklist (desktop shell, milestone A2)

What the cloud cannot check: a real Steam client, the overlay, a GPU, a gamepad, a Steam Deck and
two phones. Everything else in the shell is tested in CI on Windows and Linux (the `desktop`
workflow: two launches of the template in Electron, from source and from the packaged folder, with
any network connection failing the run). This list is the rest. Run it once on the template now,
and again on each game before its store build.

About an hour. You need: a Windows PC with integrated graphics, Steam installed and logged in, a
gamepad, a Steam Deck, one iPhone and one Android phone, and the Steamworks SDK zip from the
Steamworks partner site. Write the result of each step (pass, fail, or what you saw) in
`docs/questions/A.md` or tell a Session A run; a failing step with a photo or a line of the
console output is all it needs.

## 0. Set up (once)

1. Unzip the Steamworks SDK. Copy its `sdk/redistributable_bin` folder to `steamworks_sdk/` at the
   top of the repo, so that `steamworks_sdk/redistributable_bin/win64/steam_api64.dll` exists. The
   folder is git-ignored; never commit it (the SDK is licensed to you).
2. In the repo: `npm ci`, then `npm run desktop -- _template`. The first run downloads Electron
   into `shell/node_modules` (about 300 MB). A window opens with the spinning template.
3. The console prints one of:
   - `[shell] Steam connected (app 480)`: good, go on.
   - `[shell] Steam off: ...`: the reason follows. Start Steam and log in, then run again. If it
     still says off, run it as `SHORT_STEAM_DEBUG=1 npm run desktop -- _template` (PowerShell:
     `$env:SHORT_STEAM_DEBUG=1; npm run desktop -- _template`) and send the output. From memory,
     not checked: an account sometimes needs Spacewar in its library first; opening
     `steam://install/480` in a browser adds it.

   The HUD line at the bottom also says `steam` when Steam is connected and `web` when it is not.

App 480 is Valve's test app, Spacewar. While testing, Steam shows you as playing Spacewar; that
is expected.

## 1. Steam overlay (the most uncertain item: do it first)

The shell turns on the two Electron switches the overlay needs (`in-process-gpu`,
`disable-direct-composition`) whenever the Steam library is present. Whether they are enough on
Electron 45 with today's Steam has not been checked anywhere.

- [ ] Press Shift+Tab. The Steam overlay appears over the game.
- [ ] Behind it, the game's pause menu has opened.
- [ ] Close the overlay. The menu is still open; Escape closes it and play resumes.
- [ ] Pause menu, "Store page" (second row; the template shows it in the desktop build only):
      the overlay opens on Spacewar's store page. Without the overlay it opens in the browser.

If the overlay never appears, try once more with the game started from Steam (step 3) before
calling it a fail. If it still fails, say so: the fallback is to ship without the overlay
(achievements and saves do not need it).

## 2. Achievement

- [ ] Tap or click the game ten times. A Steam pop-up "Achievement unlocked" appears (Spacewar's
      `ACH_WIN_ONE_GAME`).
- [ ] To test again, clear it: Steam console (`steam://open/console`), then
      `reset_all_stats 480`. From memory; any way of resetting works.

## 3. Launch from Steam

1. Package the game: `npm run desktop:package -- _template`. It prints the folder, for example
   `shell/release/_template/win-unpacked`. With `steamworks_sdk/` present the build includes the
   Steam library (the line ends "with the Steam library").
2. Steam, Games menu, "Add a Non-Steam Game to My Library", browse to
   `shell/release/_template/win-unpacked/Short Template.exe`.
3. Start it from the Steam library.

- [ ] It starts; the HUD says `steam`.
- [ ] Shift+Tab opens the overlay here too.

A packaged build started outside Steam never relaunches itself through Steam while the app id is
480 (Steam would start Spacewar instead). With a real app id it does, in packaged builds only.

## 4. Saves

- [ ] In the pause menu (Escape), set text size to the largest. Quit from the menu.
- [ ] Open `%APPDATA%\Short Template\saves` (Linux: `~/.config/Short Template/saves`). It
      holds `.json` files, one per save key, and no `.tmp-` files.
- [ ] Start the game again. Text size is still the largest.
- [ ] Same check with the packaged build from step 3. (The packaged build and `npm run desktop`
      share this folder, because both use the product name.)

Steam Cloud is not wired yet: in Steamworks, Auto-Cloud will be pointed at this folder for each
game's real app id.

## 5. Fullscreen and Alt+Tab

- [ ] F11 toggles fullscreen. So does Alt+Enter. The menu's fullscreen setting follows.
- [ ] Alt+Tab away while fullscreen and back: the game is still there, it did not crash, and the
      pause menu has opened (the desktop build pauses when its window loses focus).
- [ ] Restart: the game starts in the fullscreen state you left it in.

## 6. Gamepad

Plug in or pair any gamepad (Xbox, PlayStation, Switch Pro).

- [ ] Start opens the pause menu; the d-pad and left stick move between rows; A selects and
      changes values; B goes back and closes the menu.
- [ ] Every row in the menu can be reached and changed without touching the mouse or keyboard.
- [ ] In play, holding A spins the template faster and the left stick leans it; the on-screen
      prompt switches to the gamepad wording.

## 7. Frame rate on integrated graphics

On the PC with integrated graphics (no separate graphics card), at 1280x800:

1. `npm run desktop -- _template --query=?fps=1`. The HUD ends with a frames-per-second figure.
2. Window it to roughly 1280x800 (it opens at that size), then also try fullscreen.

- [ ] Note the figure windowed and fullscreen. The budget is 60. Do the same for each game as it
      reaches its store build; the template is only the floor.
- [ ] Task Manager: memory of the "Short Template" processes together, roughly. Budget: under
      300 MB for the page.

## 8. Steam Deck, in Gaming Mode

Two builds to compare; keep whichever works. Both from `npm run desktop:package -- _template`
(the Linux one built on Linux or taken from CI, see below), each with the Steam library added.

**Linux build.** Copy `shell/release/_template/linux-unpacked/` to the Deck (Desktop Mode, any
folder), add `linux-unpacked/short-template` as a non-Steam game, switch to Gaming Mode, start it.

**Windows build through Proton.** Copy `win-unpacked/` to the Deck, add `Short Template.exe` as a
non-Steam game, in its Properties, Compatibility, force a Proton version, start it in Gaming Mode.

For each build:

- [ ] It starts, fullscreen, with larger text (the shell detects the Deck and changes the
      defaults; a save from the same machine keeps its own settings).
- [ ] The built-in controls drive the menu as in step 6. The Steam button and "..." work.
- [ ] Overlay (Steam button while playing) opens; the pause menu opens behind it.
- [ ] Ten taps on the touch screen unlock the achievement.
- [ ] Frame rate: set the game's Launch Options in Steam to `%command% --query=?fps=1` and the HUD
      shows frames per second. Note the figure; the budget is 60.
- [ ] If the Linux build shows a black window or crashes, add `SHORT_DECK_SWITCHES=0 %command%`
      to Launch Options and try again; say which way worked. On the Deck the shell adds
      `no-sandbox`, `no-zygote`, `in-process-gpu` and `disable-dev-shm-usage` by default; that set
      comes from one third-party template and has not been tried here.

Builds from CI: every run of the `desktop` workflow on GitHub keeps `short-template-Windows` and
`short-template-Linux` as artifacts for seven days (Actions, desktop, the run, Artifacts). They
have no Steam library in them, since CI never has the SDK. To add it, copy
`steamworks_sdk/redistributable_bin/win64` (or `linux64`) into the build's
`resources/steamworks_sdk/redistributable_bin/` folder.

## 9. Browser demo on phones

From the repo: `npm run demo -- _template` writes `demos/_template.html` (one file, works offline).
Send it to each phone (AirDrop, email to yourself, a cloud drive) and open it in Safari on the
iPhone and Chrome on the Android phone.

- [ ] It opens and plays: hold a finger to spin faster; the prompt says so in touch wording.
- [ ] The round pause button at the top right opens the pause menu; every row can be changed by
      touch.
- [ ] Turn the phone sideways and back: the picture fills the screen without stretching.
- [ ] Repeat with one of the game demos in `demos/` (any of them) to see a real scene.

If a phone will not open a local HTML file, say which: the alternative is serving the folder
from a laptop on the same Wi-Fi, which a Session A run can set up for you.

## What to send back

One line per section: pass, or what went wrong. Especially:

1. Overlay (section 1): appears or not, from `npm run desktop` and from Steam.
2. Deck (section 8): which build to keep, and whether it needed `SHORT_DECK_SWITCHES=0`.
3. Frame rate and memory figures (section 7) on the integrated-graphics PC.

## For Session A: what each check exercises

| Section | Code |
|---|---|
| 0, 3 | `shell/src/steam.ts` `startSteam` (init, the 480 relaunch rule), `shell/scripts/package.mjs` |
| 1 | `shell/src/main.ts` overlay switches, `steam.onOverlay` → `kit/src/ui/pause.ts` |
| 2 | template `platform.unlock` → `shell/src/bridge.ts` → `steam.unlock` |
| 4 | `shell/src/kv.ts`, `kit/src/settings.ts` |
| 5 | `kit/src/ui/pause.ts` F11/Alt+Enter, `bridge` fullscreen |
| 6 | `kit/src/input.ts` gamepad, `kit/src/ui/pause.ts` |
| 8 | `main.ts` Deck switches and `info.deck`, `kit/src/settings.ts` Deck defaults |
| 9 | `tools/demo.mjs`, `kit/src/input.ts` touch |
