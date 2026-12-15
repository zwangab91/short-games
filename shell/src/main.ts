/* The desktop shell's main process: one window running one game's web build, connected to Steam when it
   is there (docs/tech.md, section 6).

   Development:  npm run desktop -- <game>   (shell/scripts/desktop.mjs passes the flags below)
     --game-dir=<dir>   the game's built dist/
     --config=<file>    shell/build/<game>.json
     --sdk-dir=<dir>    a folder holding redistributable_bin/ from the Steamworks SDK (optional)
     --query=<?a=b>     added to the page URL, e.g. ?test=1&seed=7
   Packaged: resources/game/ (the dist), resources/shell.json, resources/steamworks_sdk/ (when the owner
   adds the SDK files at packaging time; they are never committed).

   Environment: SHORT_SELF_TEST=<dir> runs the self-test (selftest.ts) and writes <dir>/result.json;
   SHORT_USER_DATA=<dir> keeps saves somewhere else (tests); SHORT_SOFTWARE_GL=1 forces SwiftShader
   (machines without a GPU, CI); SHORT_NO_OVERLAY_SWITCHES=1 leaves out the Steam overlay switches;
   SHORT_STEAM_DEBUG=1 prints the Steam binding's own start-up log; SHORT_DECK_SWITCHES=0 leaves out the
   Steam Deck switches. */
import { app, BrowserWindow, ipcMain, Menu, protocol, session, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { bridgeHandlers } from './bridge';
import { CH, type ShellInfo } from './channels';
import { parseConfig, steamLanguageToCode, type GameConfig } from './config';
import { createFileKV } from './kv';
import { allowedRequest, contentType, CSP, ORIGIN, resolveGameFile, SCHEME } from './protocol';
import { runSelfTest } from './selftest';
import { offlineSteam, startSteam, type Steam, type SteamworksLike } from './steam';

const log = (msg: string) => console.log('[shell] ' + msg);

function flag(name: string): string | undefined {
  const pre = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(pre));
  return hit === undefined ? undefined : hit.slice(pre.length);
}

const packaged = app.isPackaged;
const resources = packaged ? process.resourcesPath : '';
const gameDir = path.resolve(flag('game-dir') ?? path.join(resources, 'game'));
const configFile = path.resolve(flag('config') ?? path.join(resources, 'shell.json'));
const sdkCandidate = flag('sdk-dir') ?? (packaged ? path.join(resources, 'steamworks_sdk') : '');
const sdkDir = sdkCandidate && fs.existsSync(path.join(sdkCandidate, 'redistributable_bin')) ? path.resolve(sdkCandidate) : null;
const query = flag('query') ?? '';
const selfTestDir = process.env.SHORT_SELF_TEST || '';

let config: GameConfig;
try {
  config = parseConfig(fs.readFileSync(configFile, 'utf8'), configFile);
} catch (e) {
  console.error('[shell] cannot read the game config: ' + (e instanceof Error ? e.message : String(e)));
  process.exit(2);
}
if (!fs.existsSync(path.join(gameDir, 'index.html'))) {
  console.error(`[shell] no index.html in ${gameDir}: build the game first`);
  process.exit(2);
}

/* Switches must be set before the app is ready. */
app.setName(config.productName);
app.setPath('userData', process.env.SHORT_USER_DATA || path.join(app.getPath('appData'), config.productName));
if (sdkDir && process.env.SHORT_NO_OVERLAY_SWITCHES !== '1') {
  // The Steam overlay only draws over Electron with the GPU in-process (read from steamworks.js 0.4.0,
  // electronEnableSteamOverlay). Unverified on Electron 45: first item on docs/hardware-checklist.md.
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('disable-direct-composition');
}
const onDeckEnv = process.env.SteamDeck === '1';
if (onDeckEnv && process.env.SHORT_DECK_SWITCHES !== '0') {
  // From alexanderthurn/steam-electron-build; unverified. SHORT_DECK_SWITCHES=0 turns them off to compare.
  for (const s of ['no-sandbox', 'no-zygote', 'in-process-gpu', 'disable-dev-shm-usage']) app.commandLine.appendSwitch(s);
}
if (process.env.SHORT_SOFTWARE_GL === '1') {
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
}

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  void app.whenReady().then(start);
}

let win: BrowserWindow | null = null;
let steam: Steam = offlineSteam('not started');

function loadBinding(): SteamworksLike {
  // Loaded only here, only when the SDK files are present: the shell runs without it.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const m = require('steamworks-ffi-node') as { SteamworksSDK?: { getInstance(): SteamworksLike }; default?: { getInstance(): SteamworksLike } };
  const cls = m.SteamworksSDK ?? m.default;
  if (!cls) throw new Error('steamworks-ffi-node has no SteamworksSDK export');
  return cls.getInstance();
}

async function start(): Promise<void> {
  steam = startSteam({ appId: config.appId, sdkDir, release: packaged && !selfTestDir, load: loadBinding, log, debug: process.env.SHORT_STEAM_DEBUG === '1' });
  if (steam.relaunching) {
    log('started outside Steam: Steam relaunches the game');
    app.quit();
    return;
  }
  log(steam.running ? `Steam connected (app ${config.appId})` : `Steam off: ${steam.reason}`);
  const pump = setInterval(() => steam.pump(), 100);

  const info: ShellInfo = {
    steam: steam.running,
    language: steamLanguageToCode(steam.language()) ?? app.getLocale().toLowerCase(),
    version: config.version ?? app.getVersion(),
    deck: steam.isDeck() || onDeckEnv,
  };
  const kv = createFileKV(path.join(app.getPath('userData'), 'saves'));

  /* The game's files, and nothing else: every other request is cancelled. */
  protocol.handle(SCHEME, async (req) => {
    const file = resolveGameFile(gameDir, req.url);
    if (!file) return new Response('not found', { status: 404 });
    try {
      const body = await fs.promises.readFile(file);
      const headers: Record<string, string> = { 'content-type': contentType(file), 'cache-control': 'no-cache' };
      if (file.endsWith('.html')) headers['content-security-policy'] = CSP;
      return new Response(body, { status: 200, headers });
    } catch {
      return new Response('not found', { status: 404 });
    }
  });
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
    const ok = allowedRequest(details.url);
    if (!ok) log('blocked a request to ' + details.url.slice(0, 200));
    cb({ cancel: !ok });
  });
  // The spell checker downloads dictionaries from Google at start-up; a game has no text fields that need it.
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.setSpellCheckerLanguages([]);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'fullscreen'));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'fullscreen');
  Menu.setApplicationMenu(null);

  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 640,
    minHeight: 400,
    useContentSize: true,
    backgroundColor: '#000000',
    show: false,
    title: config.productName,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Set explicitly: Electron throttles hidden windows by default, and the game must keep rendering
      // (the Steam overlay only redraws with the window).
      backgroundThrottling: false,
      spellcheck: false,
      devTools: !packaged || !!selfTestDir,
    },
  });
  const w = win;
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const stayHome = (e: { preventDefault(): void }, url: string) => {
    if (!url.startsWith(ORIGIN + '/')) {
      log('blocked navigation to ' + url.slice(0, 200));
      e.preventDefault();
    }
  };
  w.webContents.on('will-navigate', stayHome);
  w.webContents.on('will-redirect', stayHome);
  w.webContents.on('render-process-gone', (_e, d) => {
    log('the game process stopped: ' + d.reason);
    if (selfTestDir) app.exit(3);
  });
  w.once('ready-to-show', () => w.show());
  steam.onOverlay((open) => {
    if (!w.isDestroyed()) w.webContents.send(CH.overlay, open);
  });

  /* The bridge: only the game's own page may call it. */
  const fromGame = (e: IpcMainEvent | IpcMainInvokeEvent) => !!e.senderFrame && e.senderFrame.url.startsWith(ORIGIN + '/') && e.sender === w.webContents;
  const handlers = bridgeHandlers({
    info,
    kv,
    steam,
    setFullscreen: (on) => w.setFullScreen(on),
    openExternal: (url) => void shell.openExternal(url),
    storeUrl: config.storeUrl,
    quit: () => app.quit(),
    log,
  });
  ipcMain.on(CH.info, (e) => {
    e.returnValue = fromGame(e) ? info : null;
  });
  for (const [ch, fn] of Object.entries(handlers)) {
    if (ch === CH.info) continue;
    ipcMain.handle(ch, (e, ...args) => {
      if (!fromGame(e)) throw new Error('not from the game');
      return fn(...args);
    });
  }

  app.on('before-quit', () => {
    clearInterval(pump);
    steam.shutdown();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('second-instance', () => {
    if (w.isMinimized()) w.restore();
    w.focus();
  });

  if (selfTestDir) {
    void runSelfTest({ win: w, dir: selfTestDir, kv, info, log }).catch((e) => {
      console.error('[shell] self-test crashed: ' + (e instanceof Error ? e.stack : String(e)));
      app.exit(4);
    });
  }
  await w.loadURL(`${ORIGIN}/index.html${query && !query.startsWith('?') ? '?' : ''}${query}`);
}
