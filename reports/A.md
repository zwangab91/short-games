# Session A (kit) — reports

Newest entry at the bottom. Each entry says what is on main and how a game switches to it.

## A0 — demo file tool (15 Dec 2026)

**On main:** `npm run demo -- <game>` writes `demos/<game>.html`, one self-contained page the owner can
download and double-click. No server, no network.

How to use it from your game:

1. `npm run demo -- <game>` (from the repo root). It runs your own Vite build with everything inlined,
   opens the result from `file://` in headless Chromium with `?test=1`, and fails if the page requested
   any URL. It prints the size and warns above 5 MB. Commit `demos/<game>.html`.
2. Test the demo file with your own smoke checks: `withPage` in `tools/smoke-lib.cjs` now takes
   `{ file: '<path>.html' }` instead of `{ dir }`. Only the query part of `url` is used
   (`url: '/?test=1&seed=7'` still works), and any request that is not `data:` or `blob:` fails the run.
   `games/_template/test/smoke.cjs` shows the pattern: the same test body runs against `dist/` or, with
   `--file <page>`, against the demo file. Copy that if you want it; nothing changes for you if you don't.
3. Files under `public/assets/`: a path written in full as a string (`'assets/stars.json'`,
   `'./assets/x.png'`) is replaced by a `data:` URL. A path built at run time
   (`'assets/sfx/' + id + '.ogg'`) must go through the new kit export `assetUrl(path)`, which returns the
   inlined `data:` URL in a demo file and the path unchanged everywhere else. `fetch()` of a `data:` URL
   works, so `fetch(assetUrl('assets/stars.json'))` is fine. Limit 2 MB per file. Anything imported from
   code (`import url from './x.png'`, fonts in CSS) is inlined by Vite automatically.
4. The page carries a Content-Security-Policy that allows only inline code and `data:`/`blob:` URLs, so
   it cannot reach the network even by mistake. If your game needs a Web Worker, import it with
   `?worker&inline`; the tool refuses a worker loaded from a file.

Options: `node tools/demo.mjs <game|dir> [--out <file>] [--all-assets] [--no-open] [--quiet]`.
`--all-assets` inlines every public file even if no string in the build names it.

**Verified here:** `npm run demo -- _template` writes `demos/_template.html` (522 kB); the template's
smoke test now builds a demo into `games/_template/out/demo.html`, opens it from `file://`, runs the same
checks as on the HTTP build (steps, seed from the URL, the cube is drawn, HUD from the string table) and
records no network request. Screenshot `games/_template/out/smoke-demo.png` checked by eye: the cube and HUD
draw. A throwaway fixture also proved: `fetch('assets/data.json')` and a runtime-built image path load from
the inlined data; a dynamic `import()` is inlined; a string containing `</script>` and `<!--` survives;
a referenced 3 MB file fails the tool with a list; a `fetch('https://…')` fails the browser check.

**Not verified:** opening the file on a phone (iOS Safari treats downloaded HTML files differently; the
owner's hardware check). Audio from a `data:` URL in Safari.

## A1, part 1 — input (15 Dec 2026)

**On main:** `createInput` from `@short/kit` (`kit/src/input.ts`), keyboard, mouse, gamepad and touch, read
once per fixed step, with recording and replay. The template uses it; its smoke test drives every device.

Switching from a stand-in:

1. Replace `import { createInput } from './standin/input'` (or whatever you called it) with
   `import { createInput } from '@short/kit'`, and delete `src/standin/input.ts`. The interface is the one in
   `docs/tech.md` section 5, so code written against it compiles unchanged.
2. Bind each action once, every device on the same action. Touch is a device like the others:
   `{ hold: { keys: ['Space'], mouse: [0], pad: ['a'], touch: true } }`. A finger resting on the canvas holds
   every action bound with `touch: true`; `held('hold')` counts while it rests.
3. Call `input.poll()` once at the start of every fixed step (first line of your loop's update), then build a
   plain actions object for your rules from `down`/`pressed`/`released`/`held`/`pointer`/`axis`. Never read
   `input.device` in rules: it is live, for HUD prompts only. See `games/_template/src/main.ts`, `readActions()`.
4. Differences from what a stand-in may have assumed: `pointer.x/y` are CSS pixels from the canvas's top-left
   (use `nx/ny`, -1..1 with y up, for raycasting); `held()` includes the current step; a tap shorter than one
   step still reads as down for one step; `input.fingers` gives fingers on the canvas; the canvas gets
   `touch-action: none` and no context menu.
5. Replays: `input.record()`, then `input.stop()` returns a JSON `InputLog`; `input.play(log)` replays it one
   frame per `poll()` from the same starting hold state. Expose them on `window.__test` if your smoke test
   wants a replay check (the template's does: `record`, `stop`, `play`, `reset`).
6. Smoke tests: `const { withPage, touch, fakeGamepad } = require('../../../tools/smoke-lib.cjs')`.
   `withPage({ dir, device: 'Pixel 7 landscape' }, ...)` emulates a phone; `const finger = await touch(page)`
   then `finger.down(x, y)`, `finger.move(x, y)`, `finger.up()`, `finger.tap(x, y)`. `withPage({ before:
   fakeGamepad })` installs a simulated pad driven by `window.__pad.press('a')`, `.release('a')`,
   `.stick(lx, ly)`, `.reset()`. `games/_template/test/smoke.cjs` uses all of them.

**Verified here:** 13 unit tests in `kit/test/input.test.ts` (Node, fake event targets): press, hold in steps,
release, sub-step taps, frozen state between polls, mouse buttons including a chorded right button and release
outside the canvas, two fingers, pointer maths, gamepad buttons, trigger threshold and dead zone, rebinding,
focus loss, dispose, and a 90-step recording that starts mid-hold replaying to identical per-step state. In
headless Chromium the template's smoke test now runs three times: desktop (real keyboard and mouse events
from Playwright, a simulated gamepad: each reaches the rules, the HUD prompt follows the device, and a
51-step mixed recording replays to an identical `snapshot()`), an emulated Pixel 7 held landscape (a finger
resting 30 steps reads `held` 0.5 s, dragging moves the pointer, a quick tap counts once, a 33-step touch
recording replays identically), and the demo file from `file://`. Screenshots checked by eye.

**Not verified:** a real gamepad (owner's hardware checklist), a real phone, Safari's touch events, the Steam
Deck's controls.

## A1, part 2 — audio (15 Dec 2026)

**On main:** `createAudio` from `@short/kit` (`kit/src/audio.ts`): buses `sfx`, `music`, `ambience`, `ui` into a
master gain; sounds from files or made in code; unlocks itself on the first click, tap or key press. The
template plays a code-made blip on every tap; its smoke test asserts on the WebAudio graph on desktop, on an
emulated phone (unlocked by a finger) and in the demo file.

Switching from a stand-in (Dead Air's `src/standin/audio.ts`, Birdie's code-made hit, anything similar):

1. `import { createAudio } from '@short/kit'`; `const audio = createAudio();` once at boot. Delete the stand-in.
   No unlock code needed: the first `pointerdown`/`touchend`/`keydown`/`click` anywhere unlocks it. (Calling
   `audio.unlock()` from your own start button is harmless.)
2. Sound made in code, two ways:
   - as a buffer: `audio.define('hit', 0.15, (t, i, channel) => sample)` then `audio.play('hit', { bus: 'sfx',
     volume, rate, pan, loop })`. Deterministic if your function is. Every `play()` option applies.
   - as live nodes: build them on `audio.ctx` and `connect(audio.input('sfx'))` (or `'ambience'`, `'music'`,
     `'ui'`), so the player's volume settings and the pause menu reach them. Dead Air's live filter chain
     belongs here: connect its output to a bus instead of `ctx.destination`.
3. Files (none tonight): `await audio.load({ coin: 'assets/sfx/coin.ogg' })`, Ogg Vorbis with an `.m4a` copy beside
   it for Safari; the kit picks. `npm run demo` inlines both copies. A failed file logs an error and stays silent.
4. Drive sound from rules events, never the reverse. A one-shot asked for before the first gesture is dropped,
   not queued.
5. `audio.setPaused(true)` while your pause menu is open (the kit menu will call it for you when it lands).
6. Smoke tests: expose `audio: () => audio.stats()` on `window.__test` and assert on `started`, `perBus`,
   `unlocked`, `state` and `peak` (signal at the master output). Headless Chromium renders audio, so `peak > 0`
   after a sound is a real check that the graph is connected. See `soundCheck` in
   `games/_template/test/smoke.cjs`.

**Verified here:** 7 unit tests against a fake WebAudio graph (routing source → voice gain → panner → bus →
master → destination, unlock once on a gesture, one-shots dropped before unlock, loops kept, fades, volume,
`define()` sample values, `.m4a` choice, data-URL lookup in a demo file, failed loads logged once, pause
suspends). In headless Chromium: locked and silent before any gesture; a mouse click (desktop), a finger tap
(emulated Pixel 7) and a click in the `file://` demo each unlock the context, the resulting tap starts one voice
on the sfx bus, and the master output peaks at 0.395. `tools/demo.mjs` now keeps files that differ only in
extension (`x.ogg`, `x.m4a`) together.

**Not verified:** that anything sounds right (nobody listened), Safari and iOS unlock behaviour, `.m4a`
decoding, latency on real hardware, sound in Electron.

## A1, part 3 — settings and the pause menu (15 Dec 2026)

**On main:** `createSettings`, `applySettings` and `mountPauseMenu` from `@short/kit`, the menu's text in
`kit/content/strings.en.json` (keys `kit.*`, `ai-draft`, now checked by `npm run provenance` as "kit"), and
`input.suppress()`. The template mounts the menu.

Switching from a stand-in (or adding a menu for the first time):

```ts
import { createSettings, createStrings, kitStrings, mountPauseMenu } from '@short/kit';
const t = createStrings({ ...kitStrings, ...(table as StringTable) }, onMissing); // the menu's labels come from t
const settings = await createSettings(platform, '<game>');                        // saved per game; top-level await is fine
let paused = false;
const menu = mountPauseMenu({ root: document.body, t, settings, platform, audio, input,
  onPause: (p) => { paused = p; } });            // your fixed-step update returns early while paused; keep rendering
settings.onChange(resize);                        // and use settings.get().renderScale in your pixel ratio / createLowRes
```

- Opens on Escape, the pad's Start, a round pause button top-right (the way in on a phone; `button: false` hides
  it if your HUD has its own, then call `menu.open()` from it), the Steam overlay, and the page being hidden.
- Mouse, finger, keyboard (arrows, Enter, Escape) and gamepad (d-pad or stick, A, B/Start, left/right to change
  a value) each work alone.
- Pass `audio` and `input`: sound is suspended while open and the volumes are applied; on resume, whatever is
  still held (the A or the tap that chose Resume) is ignored until released.
- `extra: [{ label: t('…'), action() {} }]` adds your own rows under Resume (e.g. "Restart night").
- Settings: `master`, `sfx`, `music`, `fullscreen`, `renderScale` (1, 0.75, 0.5), `textScale` (1, 1.25, 1.5:
  root font size, so HUDs written in `rem` grow), `reduceFlashing` (read `settings.get().reduceFlashing` for
  anything you flash), `language`.
- Override any menu line by putting the same `kit.*` key in your game's table.
- For smoke tests expose `menu: () => menu.describe()` and `settings: () => settings.get()`; see `desktopMenu`
  and `phoneMenu` in `games/_template/test/smoke.cjs`.

**Verified here:** settings unit tests (defaults in the platform language, saved and reloaded per game, cleaning
of bad values, a corrupted save) and a `suppress()` test. In headless Chromium, desktop: Escape opens the menu
with Resume focused; the rules stop and sound is suspended while it is open; clicking the Volume slider sets it
and the master gain follows the squared curve; Resolution 75% shrinks the canvas to 960 px; Text size 125% sets
the root font size; Fullscreen enters real fullscreen and the row shows it; Reduce flashing marks `<html>`;
arrow keys move the focus; Resume by click resumes with no stray input; the simulated pad alone opens (Start),
moves (d-pad), raises the volume (right), resumes (A on Resume, and that A never reaches the game; a fresh A
does) and closes (B); settings survive a reload. Emulated Pixel 7: the pause button is 44 px, a tap opens the
menu, a tap on Resume closes it without reaching the game; on a short landscape screen the menu switches to
two columns and fits without scrolling (screenshot checked). The same desktop checks pass on the `file://` demo.

**Not verified:** a real gamepad, Safari and iPhone, the Steam overlay opening it (needs the shell), how the
menu reads with the owner's own wording.

## A1 part 4: low-resolution render helper and reels (15 Dec 2026)

Now on main in `@short/kit`:

- `createLowRes(renderer, internalHeight)`: draws the scene at a fixed internal height (width follows the
  window's shape) and lets the browser scale it up unfiltered. Handle: `setSize(w, h)`, `render(scene, camera)`,
  `width`, `height`, `setInternalHeight(h)`. Also `lowResWidth(h, w, h)`. `three` is now an optional peer
  dependency of the kit (types only).
- Reels: `type Reel`, `selectReel(reels, location.search)`, `createReelPlayer(...)`, `type ReelInfo`, and
  `makeInputLog(actions, stepSeconds, steps, fn)` for scripted input (`type ScriptedStep`).
- `tools/reel.cjs`: `node tools/reel.cjs <game> <reel> [--from N] [--to N] [--every K] [--build]` saves
  `games/<game>/out/reel/<reel>/00000.png` onwards. `tools/smoke-lib.cjs` also exports `serve`, `loadPlaywright`
  and `GL_ARGS`.

Switching from a stand-in low-res pass (render target + fullscreen quad, or your own setSize):

```ts
import { createLowRes } from '@short/kit';
const low = createLowRes(renderer, 270);           // House Edge: 270 lines
function resize() {                                // the canvas is sized by CSS (100vw x 100vh)
  low.setSize(innerWidth, innerHeight);            // instead of renderer.setPixelRatio / setSize
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
function draw() { low.render(scene, camera); }     // instead of renderer.render(...)
```

Delete the stand-in's render target and quad. HUD and menus stay DOM, so they stay sharp. A low-res game
ignores the renderScale setting (do not multiply it in).

Adding reels (copy `games/_template/src/reels.ts` and the `?reel` lines of `games/_template/src/main.ts`):

```ts
import { createReelPlayer, makeInputLog, selectReel, type Reel } from '@short/kit';
export const REELS: Record<string, Reel> = {
  intro: { seed: 7, frames: 150, fps: 30, width: 1280, height: 720, hud: false,
    input: makeInputLog(['stamp'], 1 / 60, 300, (i) => ({ down: i >= 60 && i < 120 ? ['stamp'] : [] })) },
};
const reel = selectReel(REELS, location.search);   // before the seed: a reel's seed wins over ?seed
const seed = reel ? reel.reel.seed : /* ?seed or the clock, as before */;
// after createLoop:
const player = reel ? createReelPlayer({ name: reel.name, reel: reel.reel, hz: HZ, advance: (n) => loop.advance(n), draw }) : null;
if (reel?.reel.input) input.play(reel.reel.input); // replayed exactly like a recording
// hide your HUD unless reel.reel.hud; pass `button: !reel` to mountPauseMenu
// window.__test: frame: (i) => player!.frame(i), reel: () => player?.info ?? null
```

Instead of `makeInputLog` you can record: `__test.record()`, play, `__test.stop()`, and paste the JSON in as
`input`. `start: 'night2'` is free text your game reads to begin somewhere other than the start. Then
`node tools/reel.cjs <game> intro --build`.

**Verified here:** unit tests for `selectReel`, the player's step arithmetic and forward-only rule, a scripted
log replaying exactly, and `createLowRes` sizes. In headless Chromium: `?lowres=240` gives a 427x240 drawing
buffer on a 1280x720 window, `image-rendering: pixelated`, the cube drawn, and changing Resolution in the menu
leaves the 240 lines alone (screenshot checked: chunky edges, sharp HUD). `?reel=spin&test=1` takes the reel's
seed over `?seed=3`, hides HUD and pause button, frame 35 is step 70 with the scripted press and lean, frame 59
is step 118 with the angle exactly as the script implies, and an earlier frame is refused. `tools/reel.cjs`
wrote the 60 frames in 3 s; frames 0, 20, 35 and 59 checked by eye and identical across two runs.

**Not verified:** speed of the low-res pass on a real integrated GPU (it is fewer pixels, so it should only
help), and real-time reel playback (`?reel=<name>` without `test=1`) under a screen recorder on the owner's
machine.

## A1 part 4b: createLowRes takes the render scale and a post pass (15 Dec 2026)

Built from House Edge's stand-in, so it can switch without losing anything:

- `low.setRenderScale(s)`: the menu's Resolution setting now lowers the internal height (540 lines: 405 at 75%,
  270 at 50%; never below 120). **This replaces part 4's advice to ignore renderScale in a low-res game.**
  In `resize()`: `low.setRenderScale(settings.get().renderScale); low.setSize(innerWidth, innerHeight);`
- It never draws more lines than the canvas has CSS pixels (as the stand-in did).
- `low.size` is `{ width, height }`, as in the stand-in; `low.width` / `low.height` still work.
- A post pass: `createLowRes(renderer, 540, { post: { target, draw } })`. The scene is drawn into `target`
  (your `WebGLRenderTarget`, which the kit keeps at the internal size), then `draw()` puts it on the canvas.

House Edge, from `src/standin/lowres.ts`: move the dither and vignette material, quad, ortho camera and render
target into a game file (say `src/view/post.ts`), then

```ts
import { createLowRes } from '@short/kit';
const lowres = createLowRes(renderer, INTERNAL_HEIGHT, { post: { target, draw: () => renderer.render(post, cam) } });
// setRenderScale(s): lowres.setRenderScale(s); resize();   instead of lowres.maxHeight = ...
// lowres.size, lowres.render(scene, camera), lowres.setSize(w, h) are unchanged
```

and delete `src/standin/lowres.ts`. Keep `#include <colorspace_fragment>` in the post shader: drawing into a
target skips three's output colour conversion.

**Verified here:** unit tests for the scale, the clamp, the size object and the post pass's call order; the
template's `?lowres=240` smoke run now checks that Resolution 75% gives 180 lines while still filling the window.
The post path was also run once with real three.js in headless Chromium (a temporary invert shader in the
template, not committed): the inverted image came out at 427x240 with hard pixel edges and no page errors.

**Not verified:** speed on a real GPU.

## CI: faster, and a newer push cancels the older run (15 Dec 2026)

- The browser install no longer runs apt (`--with-deps`), which only added fonts and sometimes spent 6 minutes
  on a slow Ubuntu mirror; it installs system packages only if Chromium cannot start. A run is about 2 minutes.
- A new push to a pull request cancels that pull request's run still in progress, so ten sessions do not queue
  behind stale runs. Runs on main always finish. A cancelled run shows as "cancelled", not failed: look at the
  newest run.
- Nothing changes for games.

## A2: the desktop shell (15 Dec 2026)

Any game now runs as a desktop app, with Steam when the SDK files and a Steam client are there and without
them otherwise. Nothing changes for a game that does not ask for it: the shell injects the bridge the kit's
`getPlatform()` already looks for, so a game built on the kit is ready.

**What is available**

- `npm run desktop -- <game>`: builds the game and opens it in Electron. First use installs Electron into
  `shell/node_modules` (about 300 MB; the root `npm ci` does not).
- `npm run desktop -- <game> --self-test`: the launch test, two launches with checks from inside the page;
  screenshots in `games/<game>/out/desktop/`. Fails if Electron opens any network connection.
- `npm run desktop:package -- <game>`: an unpacked Windows or Linux folder in `shell/release/<game>/`
  (the current OS), with the Steam library inside when `steamworks_sdk/` is present.
- CI: `.github/workflows/desktop.yml` runs the self-test and packaging on Windows and Ubuntu for changes to
  `shell/`, `kit/` or the template, and keeps both folders as artifacts for seven days. The `check` workflow
  is unchanged.
- Kit additions (no export changed): `Platform.desktop` and `Platform.deck`; the pause menu shows Quit in the
  desktop build with or without Steam; F11 and Alt+Enter toggle fullscreen there; losing window focus opens
  the menu there; on a Steam Deck settings default to fullscreen and text size 1.25.
- `docs/hardware-checklist.md`: what the owner checks on real machines.

**How a game uses it**

1. Add `shell/build/<game>.json` (Session A's file: ask in your questions file or open an issue, and say the
   product name and app id): `{ "game": "<game>", "productName": "<Name>", "appId": 480, "storeUrl": "...",
   "version": "0.1.0" }`. App 480 is Valve's test app until the game has its own. Without the file,
   `npm run desktop -- <game>` still runs it, with Steam off.
2. Achievements: `platform.unlock('<API name>')`; quitting, fullscreen and the store page through the
   platform as before. Never import Electron or Steam.
3. Keep rendering every frame while paused: the Steam overlay redraws only with the window.

**Verified here:** 14 unit tests for saves (atomic write, order, key names), the Steam wrapper against a fake
(call order, relaunch rule, failures never throw), the bridge's argument checks and the file server's paths.
The self-test passes in this container (Electron 45 under a virtual display, SwiftShader) from source and from
the packaged Linux folder, and in CI on Windows and Ubuntu from source and packaged: about thirty checks
including a save and a setting surviving a relaunch, F11, focus loss, the menu's Quit, and blocked network,
navigation and file access. The packaged Linux folder is about 300 MB, the Windows one about 390 MB.

**Not verified (needs the owner's hardware, all on the checklist):** the Steam overlay on Electron 45 (the
most uncertain item), a real achievement pop-up, launching from Steam, the Deck switches and which build
the Deck should run, gamepads in the shell, frame rate on integrated graphics, the phones.

## The demo site on GitHub Pages (16 Dec 2026)

The owner asked for a link to play and said yes to GitHub Pages. Live at
**https://zwangab91.github.io/short-games/**: an index, then one page per game, each the same single offline
file `npm run demo` makes. Today: Big Wave, House Edge (its demo cut, Nights 1 to 3, because the site is built
with `VITE_DEMO=1`) and the template.

- **What gets on it:** every game with a `demos/<game>.html` on main, rebuilt from main's source. Committing your
  demo file is how your game joins the next update; nothing else to do.
- **When it updates:** only when the pages workflow is started by hand (GitHub, Actions, pages, Run workflow).
  Each deploy is the owner's call, so no session starts it without the owner's yes; merging does not redeploy.
- **A demo cut:** if your spec has one, read `import.meta.env.VITE_DEMO === '1'` as House Edge does
  (`games/house-edge/src/game/demo.ts`); without one, the site shows your whole build.
- Locally: `node tools/pages.mjs --out <dir>` builds the same site and opens each page headless.

**Verified:** the site built here, each page opened in headless Chromium with no errors and no network requests
(House Edge without its Graveyard Shift button, as its demo cut should be); GitHub's deployment of the
`gh-pages` branch reports success at that address. **Not verified:** loading the live address itself (this
container cannot reach github.io), and phones.

