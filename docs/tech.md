# Technical plan

How the games are built, what the shared kit provides, how the desktop build reaches Steam, how
everything is tested, and Session A's milestones. Read `CLAUDE.md` first; its rules are not
repeated here.

## 1. Stack

| Piece | Choice | Version | Status on 15 Dec 2026 |
|---|---|---|---|
| Language | TypeScript, strict | 7.0.2 | Installed and used here |
| Build | Vite | 8.4.4 | Installed and used here |
| Unit tests | Vitest | 5.1.2 | Installed and used here |
| Rendering | three.js `WebGLRenderer` on WebGL2 | 0.187.0 (`@types/three` 0.187.0) | Installed and used here |
| Browser tests | Playwright driving headless Chromium | 1.63.0 | Preinstalled in the container; used here |
| Runtime | Node / npm workspaces | 22.23.5 / 10.9.9 | Used here |
| Desktop | Electron | 45.7.0 | Looked up on npm, not run |
| Packaging | electron-builder | 26.18.0 | Looked up on npm, not run |
| Steam | steamworks-ffi-node (Steamworks SDK 1.64) | 0.12.0 | Installed and its types read; cannot run without Steam |
| Physics, when a game needs it | Rapier (`@dimforge/rapier3d-compat`) | 0.21.0 | Looked up on npm, not run |
| Mobile wrapper, later | Capacitor | 9.2.0 | Looked up on npm, not run |

Pin exact versions in `package.json` and commit `package-lock.json`.

**Why a web stack.** One build is both the browser demo and the Steam game. Everything can be
built, stepped and screenshotted in a cloud container with no GPU, which is how these sessions
work. The first game reuses ideas and a random-number generator from Second Guess, which is
JavaScript.

**Costs accepted.** Console ports would need a rewrite or a porting studio (the comparable games
did reach consoles, but only after selling on Steam). The desktop download carries a browser
engine, on the order of 100 MB (from memory; measure the first packaged build). Steam overlay
support in Electron needs specific switches and is not yet proven on this setup (section 6).

**Not used.** WebGPU: the water solver and the tests are validated on WebGL2, and WebGPU on the
Steam Deck's browser engine was not checked. Tauri: it uses each system's own web view, so WebGL
behaviour would need testing on three engines. A UI framework: the HUDs are small; plain DOM.
Howler: the kit wraps WebAudio directly, which procedural sound needs anyway.

## 2. Repo layout

```
CLAUDE.md  HANDOFF.md  docs/         rules, plan, specs
package.json  tsconfig.base.json  vitest.config.ts     npm workspaces: kit, water, shell, games/*
kit/                 @short/kit      shared runtime (Session A)
shell/               @short/shell    Electron wrapper and Steam bridge (Session A; not created yet)
water/               @short/water    water simulation (Session C; not created yet)
games/_template/     the smallest complete game; copy it to start a new one
games/<name>/        one game each
tools/               provenance.mjs, smoke-lib.cjs
spikes/              scripts behind the design numbers
.github/workflows/   CI
```

Packages are consumed as TypeScript source (`"exports": "./src/index.ts"`); there is no library
build step. Vite, Vitest and `tsc` all resolve the workspace links.

## 3. How a game is put together

```
games/<name>/
  index.html
  src/main.ts          boot: platform, settings, strings, input, audio, loop
  src/rules/           the game itself: plain data and functions, unit-tested in Node
  src/view/            three.js scene and animation; reads rules state, never writes it
  src/ui/              DOM screens and HUD
  src/standin/         temporary stand-ins for kit features that have not landed (delete later)
  content/strings.en.json   all player-facing text, with provenance
  content/assets.json       one entry per file in public/assets
  public/assets/       audio, models, textures, fonts, served as they are
  test/*.test.ts       Vitest
  test/smoke.cjs       headless-browser test of the built game
```

Data flows one way each fixed step:

```
input.poll()  ->  rules.step(state, actions)  ->  events[]  ->  view and audio react  ->  render(alpha)
```

- `rules.step` returns a list of plain event objects (`{ type: 'look', hit: true }`). The view
  animates from events and from state; it never decides an outcome.
- A long animation never blocks the rules. If the player may not act during it, that is a state
  in the rules with a duration counted in steps.
- HUD and menus are DOM elements over the canvas: sharp text at any render scale, easy to restyle,
  readable on a Steam Deck. The 3D world is the canvas.
- Fonts are files in `public/assets/fonts/` with ledger entries (use OFL-licensed families), not
  remote CSS.
- Text goes through `t(key, vars)`. Numbers are formatted with `Intl.NumberFormat`. Leave room for
  strings 40% longer than English; a Chinese build is likely later.

Every game supports:

| Switch | Effect |
|---|---|
| `?seed=N` | Fixed seed for the run |
| `?test=1` | Do not start the frame loop; a test drives the game through `window.__test` |
| `?reel=<name>` | Play a scripted, seeded sequence for capture (section 7) |
| `VITE_DEMO=1` at build time | Demo cut: limited content, ends on the wishlist screen, output in `dist-demo/` |

`window.__test` always has `advance(n)` and `snapshot()`. Add what the smoke test needs (for
House Edge, a way to apply a named policy for a whole night). Keep everything it returns
serialisable.

## 4. The kit today

`kit/src/index.ts` exports the following. All of it is covered by `kit/test/kit.test.ts`.

| Export | What it is |
|---|---|
| `makeRng(seed)`, `restoreRng`, `seedFrom(...parts)`, `hash32` | Seeded generator, identical to Second Guess's. `rng.fork(label)` gives an independent stream that does not depend on how far the parent has run: use one fork per purpose (truth, outcomes, cosmetics) so drawing a cosmetic number can never change an outcome. |
| `createLoop(update, render, { hz, maxSteps })` | Fixed-step loop. `frame(ms)`, `advance(n)`, `start()`, `stop()`. |
| `createSave(kv, spec)`, `memoryKV`, `localStorageKV` | Versioned saves with checksum, backup copy and migrations. Falls back to memory when storage is blocked. |
| `createStrings(table, onMissing)` | `t(key, vars)` over a string table with provenance. |
| `getPlatform(opts)`, `webPlatform`, `shellPlatform`, types `Platform`, `ShellBridge` | The only door to the outside: saves, achievements, leaderboard, overlay, fullscreen, store page, quit. `ShellBridge` is the contract the desktop shell must implement. |

## 5. What Session A adds to the kit (milestone A1)

Interfaces to build to. Change them if the build shows they are wrong, and say so.

```ts
// kit/src/input.ts
export type PadButton = 'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'lt' | 'rt' | 'back' | 'start' | 'ls' | 'rs' | 'up' | 'down' | 'left' | 'right';
export interface Binding { keys?: string[]; mouse?: (0 | 1 | 2)[]; pad?: PadButton[]; touch?: boolean } // keys are KeyboardEvent.code values
export type Bindings<A extends string> = Record<A, Binding>;
export type Device = 'keyboard' | 'mouse' | 'gamepad' | 'touch';
export interface InputLog { stepSeconds: number; frames: unknown[] }

export interface Input<A extends string> {
  /** Call once at the start of every fixed step. Freezes what the rules read during that step. */
  poll(): void;
  down(a: A): boolean;
  pressed(a: A): boolean;     // went down this step
  released(a: A): boolean;
  /** Seconds the action has been held, counted in steps (not wall-clock). 0 when up. */
  held(a: A): number;
  /** Pointer in canvas pixels, and in -1..1 with y up. `active` is false until it has been over the canvas. */
  readonly pointer: { x: number; y: number; nx: number; ny: number; active: boolean };
  /** Stick axes after a 0.15 dead zone, -1..1. */
  axis(name: 'lx' | 'ly' | 'rx' | 'ry'): number;
  /** Device used most recently: drives which button prompts the HUD shows. */
  readonly device: Device;
  record(): void;             // start recording per-step input
  stop(): InputLog;
  play(log: InputLog): void;  // replay instead of live devices (reels, tests)
  rebind(a: A, b: Binding): void;
  dispose(): void;
}
export function createInput<A extends string>(canvas: HTMLCanvasElement, bindings: Bindings<A>, stepSeconds: number): Input<A>;
```

```ts
// kit/src/audio.ts
export type Bus = 'sfx' | 'music' | 'ambience' | 'ui';
export interface PlayOptions { bus?: Bus; volume?: number; rate?: number; pan?: number; loop?: boolean }
export interface Voice { stop(fadeSeconds?: number): void; setVolume(v: number, rampSeconds?: number): void; readonly ended: Promise<void> }
export interface Audio {
  readonly ctx: AudioContext;                        // for sound synthesised in code
  unlock(): Promise<void>;                           // call from the first click or key press; browsers block sound before it
  load(manifest: Record<string, string>): Promise<void>;   // id -> URL under public/assets
  play(id: string, opts?: PlayOptions): Voice;
  input(bus: Bus): AudioNode;                        // connect your own nodes to a bus
  setVolume(bus: Bus | 'master', v: number): void;
  setPaused(paused: boolean): void;                  // pause menu or Steam overlay open
}
export function createAudio(): Audio;
```

```ts
// kit/src/settings.ts
export interface Settings {
  master: number; sfx: number; music: number;       // 0..1
  fullscreen: boolean;
  renderScale: 1 | 0.75 | 0.5;
  textScale: 1 | 1.25 | 1.5;
  reduceFlashing: boolean;
  language: string;
}
export interface SettingsStore { get(): Settings; set(patch: Partial<Settings>): void; onChange(cb: (s: Settings) => void): void }
export function createSettings(platform: Platform, game: string): Promise<SettingsStore>;

// kit/src/ui/pause.ts: a DOM pause and settings menu every game mounts
export function mountPauseMenu(opts: {
  root: HTMLElement; t: Translate; settings: SettingsStore; platform: Platform;
  onPause(paused: boolean): void;                    // the game stops its rules while paused
  extra?: { label: string; action(): void }[];       // game-specific entries
}): { open(): void; close(): void; readonly isOpen: boolean };

// kit/src/render.ts: draw the 3D scene at a fixed internal height and scale it up unfiltered
export function createLowRes(renderer: THREE.WebGLRenderer, internalHeight: number): {
  setSize(width: number, height: number): void; render(scene: THREE.Scene, camera: THREE.Camera): void;
};
```

Notes for A1:

- **As built (15 Dec 2026)**, input matches the interface above plus: `createInput` takes an optional
  fourth argument (`keyTarget`, `pointerTarget`, `getGamepads`, for tests); `Input` adds `fingers`
  (fingers on the canvas now) and `replaying`; `pointer.x/y` are CSS pixels from the canvas's top-left
  corner; `held()` counts the current step (one step after a press reads `1/hz`); stick axes are as the
  Gamepad API reports them (right and down positive); a press shorter than one step still counts as
  down for one step. Kit also exports `deadZone`, `readPads` and the types `Pointer`, `AxisName`,
  `InputOptions`. `tools/smoke-lib.cjs` exports `touch(page)` (a finger that can rest, via the DevTools
  protocol) and `fakeGamepad` (a simulated standard pad), and `withPage` takes `device` and `before`.
- **Audio as built**: the interface above plus `define(id, seconds, fill)` (a sound made in code, as a
  buffer every `play()` option works on), `stats()` (voices started per bus, playing, missing ids, peak
  level on the master output: what smoke tests assert on), `paused`, `unlocked`, and `createAudio(opts)`
  with injectable context, gesture target, `canPlay` and `fetchBytes` for tests. It unlocks itself on the
  first pointer, touch or key event. One-shots asked for before unlock or while paused are dropped; loops
  start and become audible later. `setPaused` suspends the whole context. Volumes are linear gains.
  `load()` picks the `.m4a` beside an `.ogg` where `canPlayType` says Ogg Vorbis cannot play, resolves
  through `assetUrl()`, and logs failures instead of throwing. A gamepad button is not a user gesture
  to a browser, so the web build cannot start sound from the pad alone.
- **Settings and menu as built**: `SettingsStore` adds `flush()`; kit also exports `applySettings(s, { audio })`
  (volumes on a squared curve: sfx also drives the ui and ambience buses; text size as the root font size and
  `--text-scale`; `data-reduce-flashing` on `<html>`), `cleanSettings`, `defaultSettings`, `volumeCurve`,
  `RENDER_SCALES`, `TEXT_SCALES`, and `kitStrings` (the menu's text, keys `kit.*`, in
  `kit/content/strings.en.json`; build t from `{ ...kitStrings, ...gameTable }`). `mountPauseMenu` takes
  optional `audio` (paused with the menu, volumes applied), `input` (on resume, `input.suppress()` so the press
  that chose Resume never reaches the game; `suppress()` is new on `Input`), `button` (the round pause button,
  the only way in on a phone), `pauseOnHide`, `getGamepads`; the handle adds `describe()` and `dispose()`.
  While open it swallows key events so the game never sees them. In a browser the fullscreen row follows the
  document's real state and is left out where the browser has no fullscreen (iPhone).
- **Low-res render as built**: `createLowRes(renderer, internalHeight, opts?)` matches the interface above and
  its handle adds `width`, `height` and `size` (internal pixels), `setInternalHeight(h)` and `setRenderScale(s)`
  (the renderScale setting lowers the internal height: 540 lines at 0.75 is 405, never below 120); kit also
  exports `lowResWidth` and `lowResHeight`. It sets the renderer's pixel ratio to 1 and its drawing buffer to the
  internal size (width follows the window's shape, and never more lines than the canvas has CSS pixels), never
  touches the canvas's CSS size, and sets `image-rendering: pixelated` on the canvas, so the browser does the
  unfiltered upscale for free. The canvas must be sized by CSS. `opts.post = { target, draw }` adds a post pass
  (dither, vignette): the scene goes into the game's render target, kept at the internal size, then `draw()`
  puts it on the canvas. The template shows the plain case: `?lowres=240`. `three` is an optional peer
  dependency of the kit and only its types are imported, so the kit has no runtime dependency on it.
- **Reels as built**: see section 7.

- Input is polled per step so that a recording replays exactly. `held()` is what House Edge's
  hold-to-watch and hold-to-stamp use.
- The menu opens on Escape and on the pad's Start button, and whenever `platform.onOverlay(true)`
  fires. It must be fully usable with a gamepad alone and with a mouse alone.
- The menu's own labels are player-facing text: put them in `kit/content/strings.en.json` as
  `ai-draft` and extend `tools/provenance.mjs` to scan `kit/content` too.
- Audio files: Ogg Vorbis, plus an AAC (`.m4a`) copy of each for Safari, chosen with
  `canPlayType`. Whether current Safari decodes Ogg was not checked, and the browser demo has to
  work on iPhones.
- Touch is a first-class device, because House Edge's browser demo must play on phones
  (`docs/platform.md`, section 6). Pointer events cover mouse and finger; `held()` must work for a
  finger resting on the canvas; nothing may depend on hover, a right button or a keyboard. The
  template's smoke test gains a second run in an emulated phone (Playwright device emulation,
  landscape) driven by touch.
- `three` is a peer dependency of the kit, used only by `render.ts`.
- Update `games/_template` to use each piece, and extend its smoke test: the menu opens, a sound
  plays after a click (assert on the WebAudio graph, not on hearing it), a recorded input replays
  to the same snapshot.

**A1 is done when** `npm run check` passes; the template shows the pause menu with working volume,
render scale and fullscreen; keyboard, mouse and gamepad drive it (gamepad checked with a
simulated pad in the smoke test, and listed for the owner's hardware check); a recorded input log
replays to an identical `snapshot()`; and Sessions B and C have been told it is on main.

## 6. The desktop shell (milestone A2)

```
shell/
  package.json        electron, electron-builder, steamworks-ffi-node
  src/main.ts         window, switches, IPC, Steam start-up and shutdown
  src/preload.ts      contextBridge.exposeInMainWorld('shortShell', bridge)   // implements ShellBridge
  src/steam.ts        the only file that imports steamworks-ffi-node; every call is a no-op without Steam
  src/kv.ts           saves as files under app.getPath('userData')/saves, written atomically
  build/<game>.json   per-game packaging config (product name, app id, icons)
  test/               unit tests with a fake Steam
```

`npm run desktop -- <game>` builds that game and opens it in Electron. A packaged build carries
the game's `dist` as `resources/game/` and loads it with `loadFile`.

**As built (A2, 15 December 2026).** Differences from the plan above, and what to know to use it:

- `shell/` has its own `package.json` and `package-lock.json` and is **not** a root workspace, so
  `npm ci` at the root never downloads Electron (about 300 MB). `npm run desktop` installs it on
  first use. Versions: Electron 45.7.0, electron-builder 26.18.0, steamworks-ffi-node 0.12.0.
- The game is served from a privileged `app://game/` scheme, not `loadFile`: `file://` pages
  cannot `fetch()` their own files, and the kit's asset loader uses `fetch`. Paths outside the
  game folder are refused; HTML gets a Content-Security-Policy (`shell/src/protocol.ts`); every
  request that is not `app:`, `data:`, `blob:` or `devtools:` is cancelled; the spell checker is
  off (Chromium downloads dictionaries otherwise).
- Extra files: `src/channels.ts` (IPC names), `src/bridge.ts` (argument checks, one handler per
  channel; `main.ts` also checks that each call comes from the game's own frame),
  `src/protocol.ts`, `src/config.ts` (reads `build/<game>.json`, maps Steam language names),
  `src/selftest.ts`, `scripts/{build,desktop,package,deps}.mjs`. The preload is bundled into one
  file, since a sandboxed preload cannot `require` local files.
- `shell/build/<game>.json`: `{ "game", "productName", "appId", "storeUrl", "version" }`. Without
  one, `npm run desktop` runs the game with Steam off. The product name names the window, the
  executable and the saves folder (`%APPDATA%\<productName>\saves`,
  `~/.config/<productName>/saves`).
- `npm run desktop -- <game> --self-test` is the Electron launch test: two launches with a fresh
  saves folder, about thirty checks from inside the page (bridge, saves, settings surviving a
  relaunch, menu, F11, focus loss, blocked network and navigation, WebGL), screenshots in
  `games/<game>/out/desktop/`, and a local recording proxy that fails the run if Electron opens
  any network connection. It runs in this container under `xvfb-run` and in CI on Windows and
  Linux (`.github/workflows/desktop.yml`), from source and from the packaged folder.
- `npm run desktop:package -- <game>` writes `shell/release/<game>/<os>-unpacked/`. Electron fuses
  are set (no `ELECTRON_RUN_AS_NODE`, no `NODE_OPTIONS`, no inspector flags, app only from the
  asar). koffi's native module is unpacked from the asar. When `steamworks_sdk/redistributable_bin/`
  exists at the repo root, this platform's Steam library is copied in.
- Steam Deck: the four switches are added when Steam sets `SteamDeck=1`. `LD_LIBRARY_PATH` is
  left alone: the binding opens `libsteam_api.so` by its full path.
- Steam: `restartAppIfNecessary` runs only in packaged builds and never for app 480. Without the
  SDK files, or if `init` fails, Steam is off with a reason in the log and the game runs with file
  saves. `SHORT_STEAM_DEBUG=1` turns on the binding's own logging.
- Kit side: `Platform.desktop` (true in the shell, with or without Steam: the menu shows Quit) and
  `Platform.deck`; in the desktop build F11 and Alt+Enter toggle fullscreen and losing window focus
  opens the pause menu. Settings default to fullscreen and text size 1.25 on a Deck.
- Environment switches, for testing: `SHORT_SOFTWARE_GL=1` (SwiftShader), `SHORT_USER_DATA=<dir>`
  (saves elsewhere), `SHORT_NO_OVERLAY_SWITCHES=1`, `SHORT_DECK_SWITCHES=0`, `SHORT_STEAM_DEBUG=1`.
- Not checked anywhere yet: the overlay, a real achievement, the Deck switches, real GPU speed.
  That is `docs/hardware-checklist.md`.

**Window and safety.** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`,
`backgroundThrottling: false` (set explicitly; the default throttles hidden windows). No menu bar.
Deny `window.open` and any navigation away from the bundled files; the store page opens through
the Steam overlay or the system browser. The game never loads remote content.

**Steam overlay.** Electron does not show the overlay unless the GPU process runs in-process.
steamworks.js enables it with two switches set before the app is ready, read here from its source
(`electronEnableSteamOverlay` in `index.js`, version 0.4.0):

```ts
app.commandLine.appendSwitch('in-process-gpu');
app.commandLine.appendSwitch('disable-direct-composition');
```

It also forces a repaint 60 times a second when the page is not painting, because the overlay
only redraws with the window. So: **keep rendering every frame, including while paused and in
menus.** steamworks-ffi-node offers a different, experimental overlay (it copies Electron's frames
into a separate native window; X11 only on Linux). Try the two switches first; use the native
overlay only if they fail. **Whether either works on Electron 45 with current Steam is unverified
and is the first item on the owner's hardware checklist.** If neither does, ship without the
overlay: achievements still unlock, saves still sync, and the pause menu covers the rest.

**Steam Deck.** One small third-party template (`alexanderthurn/steam-electron-build`) adds
`no-sandbox`, `no-zygote`, `in-process-gpu` and `disable-dev-shm-usage` on the Deck and puts the
bundled `libsteam_api.so` first on `LD_LIBRARY_PATH`. Unverified. The alternative is to ship only
the Windows build and let Proton run it. Build both, let the owner try both on a Deck, keep the
one that works. `steam.utils.isSteamRunningOnSteamDeck()` reports the Deck; default to fullscreen
and `textScale` 1.25 there.

**Steam calls** (names read from the package's type definitions, version 0.12.0):

| Need | Call |
|---|---|
| Start, pump, stop | `steam.init({ appId })`, `steam.runCallbacks()` on a 100 ms timer, `steam.shutdown()` on quit |
| Relaunch through Steam when started outside it (release builds) | `steam.restartAppIfNecessary(appId)` |
| Achievement | `steam.achievements.unlockAchievement(name)` |
| Language | `steam.apps.getCurrentGameLanguage()` (Steam names such as `english`, `schinese`; map to `en`, `zh-cn`) |
| Store page | `steam.overlay.activateGameOverlayToStore(appId)` |
| Overlay available | `steam.isOverlayAvailable()` |
| Leaderboards, overlay open and close events | Present in the package; read its `dist/*.d.ts` for the exact calls |

Develop against app id 480 (Valve's test app, Spacewar; its test achievement is
`ACH_WIN_ONE_GAME`). The Steamworks SDK libraries are downloaded by the owner after onboarding
and are never committed; see `node_modules/steamworks-ffi-node/docs/STEAMWORKS_SDK_SETUP.md` for
where they go. Without them and without a running Steam client, `steam.ts` must fall back to
`info.steam = false` and the game must still run, saving to files.

Why this binding: steamworks.js was last published in August 2024; steamworks-ffi-node was
published on 2 December 2026 and tracks SDK 1.64. It is a small project. Keep it behind
`shell/src/steam.ts` so it can be swapped.

**Saves and Steam Cloud.** `kv.ts` writes `<userData>/saves/<key>.json` by writing a temporary
file and renaming it. Cloud sync is Steam Auto-Cloud, configured by the owner in Steamworks to
watch that folder; no Cloud API calls in the first version. (Auto-Cloud root names such as
`WinAppDataRoaming` and `LinuxXdgConfigHome` are from memory; confirm in Steamworks.)

**Packaging.** electron-builder with unpacked directory targets for `win32-x64` and `linux-x64`:
Steam compresses, installs and updates, so no installer and no auto-updater. Native pieces must
sit outside the asar archive: koffi's binary (a separate `@koromix/koffi-<platform>-<arch>`
package) and the Steam libraries. Build on GitHub Actions with a Windows and an Ubuntu runner and
keep the results as workflow artifacts. Whether an unsigned Windows build is acceptable on Steam
is from memory (it generally is); check before release.

**A2 is done when** CI produces Windows and Linux folders that run the template; the bridge and
`kv.ts` have unit tests against a fake Steam; an Electron launch test runs in CI (try it in the
container under a virtual display; if Electron cannot start there, say so and rely on CI); and
`docs/hardware-checklist.md` exists for the owner: launch from Steam, overlay opens and the game
pauses, the test achievement pops, a save survives a relaunch and appears in the saves folder,
fullscreen and Alt+Tab behave, a gamepad drives every menu, the frame rate on integrated graphics,
the same list on a Steam Deck in Gaming Mode, and the browser demo on one iPhone and one Android
phone.

## 7. Reels (part of A1)

Trailers, GIFs and store screenshots come from the game itself.

- A reel is a named script in the game: a seed, a recorded `InputLog` or a list of scripted
  actions, a length, a resolution, and whether the HUD shows.
- With `?reel=<name>` the game plays it at the fixed step. `window.__test.frame(i)` advances to
  frame `i` and resolves when it has been drawn.
- `tools/reel.cjs` drives that through Playwright and saves numbered PNGs to
  `games/<name>/out/reel/<name>/`. In the container this is slow (software rendering) but exact,
  and good enough to check composition. Footage for the store is captured on the owner's machine,
  from the same reel, with a screen recorder.
- **As built (15 Dec 2026)**: kit exports `type Reel { seed, frames, fps? (30), width? (1280), height? (720),
  hud? (false), input?: InputLog, start?: string }`, `selectReel(reels, location.search)` (the reel named by
  `?reel=`, or null; throws on an unknown name), and `createReelPlayer({ name, reel, hz, advance, draw })`
  whose `frame(i)` runs `round(i * hz / fps)` steps in total, draws, and resolves after two animation frames.
  Frames only go forward (reload to start again). `makeInputLog(actions, stepSeconds, steps, (i) => ({ down,
  pointer, axes }))` writes a scripted `InputLog` that `input.play()` replays exactly like a recording; a
  recording from `window.__test.stop()` can be pasted in as JSON instead. `start` is free text the game
  interprets (a save point by name). The game hides its HUD unless `hud`, hides the pause button, and uses
  the reel's seed whatever `?seed` says. Template: `games/_template/src/reels.ts` and the `?reel` lines in
  `main.ts`; `npm run reel -w games/_template -- spin`.
- `node tools/reel.cjs <game> <reel> [--from N] [--to N] [--every K] [--build]` loads the page at the reel's
  size (it reloads after reading the size, so a resize never clears a frame already drawn), then saves
  `00000.png` onwards. The template's 60-frame reel takes about 3 seconds here. Turn PNGs into a clip on
  the owner's machine with `ffmpeg -framerate 30 -i %05d.png -pix_fmt yuv420p reel.mp4`.
- Second Guess has an in-page reel maker (`src/ui.js`, from line 586) worth reading for ideas.

## 8. Testing

| Layer | Tool | What it proves | Where |
|---|---|---|---|
| Rules | Vitest in Node | The game logic, exactly, from a seed | `test/*.test.ts` |
| Balance | Vitest running simulated players, checked against `spikes/` output | The design targets still hold after a change | game `test/balance.test.ts` |
| Reference physics | Python scripts and their JSON | The solver obeys the physics it claims | `spikes/water-ref` |
| Browser | Playwright via `tools/smoke-lib.cjs` | The built game loads, steps, draws, logs no errors | `test/smoke.cjs` |
| Eyes | The screenshot each smoke test writes | It looks like what you meant | `out/smoke.png` |

Cannot be tested in a cloud container, and so goes to the owner's checklist: real frame rates,
the Steam overlay and API, real gamepads, audible sound, the Steam Deck.

Rules for tests:

- A test that needs a clock, a GPU or the network is in the wrong layer.
- Simulated-player tests fix their seeds and use enough runs that the asserted margins are at
  least three standard errors wide. State the run count in the test.
- When a smoke test passes, still open the screenshot. A black frame passes most assertions.

## 9. CI and release plumbing (milestone A3)

- `.github/workflows/ci.yml` runs `npm run check` and `npm run spikes` on pushes to main and on
  pull requests. It was written without being run; fix it on the first push.
- Packaging workflow from A2, started by hand or by a tag.
- Browser demo: `VITE_DEMO=1` build, zipped for itch.io and ready for a static host. **Uploading
  or deploying is the owner's step or needs the owner's yes each time.**
- Preview site, as built (16 December 2026, the owner said yes): GitHub Pages serves the
  `gh-pages` branch at https://zwangab91.github.io/short-games/. `tools/pages.mjs` builds it: every
  game with a `demos/<game>.html` on main, rebuilt with `VITE_DEMO=1` (so House Edge shows its
  demo cut), plus an index page. `.github/workflows/pages.yml` rebuilds and pushes it, and runs
  only when started by hand (Actions, pages, Run workflow): merging to main never redeploys. It
  is a work-in-progress preview with draft text, so it checks `npm run provenance` without
  `--release`. The page is public to anyone with the address.
- Steam upload: a manually started workflow that runs steamcmd with a dedicated build account.
  The owner creates that account and the secrets (the template above uses `STEAM_USERNAME`,
  `STEAM_CONFIG_VDF`, `STEAM_APP_ID` with the `game-ci/steam-deploy` action). Uploading a build
  does not publish it; setting it live is done by the owner in Steamworks.
- `npm run provenance -- --release` must pass in every workflow that produces a public build.

**A3 is done when** a tagged commit yields, as CI artifacts: Windows and Linux Steam folders for
the full game and the demo, and a zipped browser demo; and the Steam upload workflow has run once
against the owner's app with the owner watching.
