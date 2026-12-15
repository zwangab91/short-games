import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { bridgeHandlers } from '../src/bridge';
import { CH } from '../src/channels';
import { parseConfig, steamLanguageToCode } from '../src/config';
import { createFileKV, keyToFileName, type KVFs } from '../src/kv';
import { allowedRequest, CSP, resolveGameFile } from '../src/protocol';
import { offlineSteam, startSteam, type SteamworksLike } from '../src/steam';

/* These run in plain Node from the root `npm test`: no Electron, no Steam, no shell/node_modules. */

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'short-shell-test-'));

describe('file saves', () => {
  it('round-trips, writes atomically into the saves folder, and returns null for a missing key', async () => {
    const dir = path.join(tmp(), 'saves');
    const kv = createFileKV(dir);
    expect(await kv.get('house-edge.save')).toBeNull();
    await kv.set('house-edge.save', '{"v":1}');
    expect(await kv.get('house-edge.save')).toBe('{"v":1}');
    expect(fs.readFileSync(path.join(dir, 'house-edge.save.json'), 'utf8')).toBe('{"v":1}');
    expect(fs.readdirSync(dir)).toEqual(['house-edge.save.json']);
  });

  it('keeps writes to one key in order, and a read sees the last write', async () => {
    const kv = createFileKV(path.join(tmp(), 'saves'));
    const writes = Array.from({ length: 20 }, (_, i) => kv.set('k', String(i)));
    const read = kv.get('k');
    await Promise.all(writes);
    expect(await read).toBe('19');
  });

  it('leaves the previous save intact when a write fails half way', async () => {
    const dir = path.join(tmp(), 'saves');
    const kv = createFileKV(dir);
    await kv.set('k', 'good');
    const real = fs.promises as unknown as KVFs;
    const failing: KVFs = { ...real, readFile: real.readFile, mkdir: real.mkdir, rm: real.rm, writeFile: real.writeFile, rename: async () => { throw new Error('disk full'); } };
    const broken = createFileKV(dir, failing);
    await expect(broken.set('k', 'bad')).rejects.toThrow('disk full');
    expect(await kv.get('k')).toBe('good');
    expect(fs.readdirSync(dir)).toEqual(['k.json']); // the temporary file was removed
  });

  it('turns any key into a safe file name', () => {
    expect(keyToFileName('template-settings.save')).toBe('template-settings.save.json');
    expect(keyToFileName('../../etc/passwd')).toBe('..%2F..%2Fetc%2Fpasswd.json');
    expect(keyToFileName('a b:c')).toBe('a%20b%3Ac.json');
    expect(() => keyToFileName('')).toThrow();
    expect(() => keyToFileName('..')).toThrow();
  });
});

/** A fake of the steamworks-ffi-node calls the shell uses. */
function fakeSdk(over: Partial<{ init: boolean; restart: boolean; overlay: boolean; board: boolean; throwOn: string }> = {}) {
  const calls: string[] = [];
  let overlayHandler: ((e: { active: boolean }) => void) | null = null;
  const maybeThrow = (what: string) => {
    if (over.throwOn === what) throw new Error(what + ' broke');
  };
  const sdk: SteamworksLike = {
    setSdkPath: (p) => void calls.push('sdk ' + path.basename(p)),
    restartAppIfNecessary: (id) => (calls.push('restart? ' + id), over.restart ?? false),
    init: ({ appId }) => (calls.push('init ' + appId), over.init ?? true),
    runCallbacks: () => (maybeThrow('callbacks'), void calls.push('callbacks')),
    shutdown: () => void calls.push('shutdown'),
    isOverlayAvailable: () => over.overlay ?? true,
    achievements: { unlockAchievement: async (n) => (maybeThrow('unlock'), calls.push('unlock ' + n), true) },
    leaderboards: {
      findLeaderboard: async (n) => (calls.push('find ' + n), over.board === false ? null : { handle: 7n }),
      uploadScore: async (h, s, m) => (calls.push(`upload ${h} ${s} ${m}`), {}),
    },
    overlay: {
      activateGameOverlayToStore: (id) => void calls.push('store ' + id),
      onGameOverlayActivated: (h) => ((overlayHandler = h), () => {}),
    },
    apps: { getCurrentGameLanguage: () => 'schinese' },
    utils: { isSteamRunningOnSteamDeck: () => true },
  };
  return { sdk, calls, fireOverlay: (active: boolean) => overlayHandler?.({ active }) };
}

describe('steam', () => {
  const base = { appId: 480, sdkDir: '/sdk', release: false };

  it('is off, and every call harmless, without SDK files, without an app id, or when the binding throws', async () => {
    let loaded = 0;
    const load = () => (loaded++, fakeSdk().sdk);
    for (const s of [startSteam({ ...base, sdkDir: null, load }), startSteam({ ...base, appId: 0, load })]) {
      expect(s.running).toBe(false);
      expect(await s.unlock('ACH')).toBe(false);
      expect(await s.submitScore('b', 1)).toBe(false);
      expect(s.openStore()).toBe(false);
      s.pump();
      s.shutdown();
    }
    expect(loaded).toBe(0); // the binding is not even loaded
    const broken = startSteam({ ...base, load: () => { throw new Error('libsteam_api.so: cannot open'); } });
    expect(broken.running).toBe(false);
    expect(broken.reason).toContain('libsteam_api.so');
    expect(startSteam({ ...base, load: () => fakeSdk({ init: false }).sdk }).reason).toContain('SHORT_STEAM_DEBUG');
  });

  it('relaunches through Steam only in release builds, and never for the test app 480', () => {
    const f = fakeSdk({ restart: true });
    expect(startSteam({ ...base, appId: 2_000_001, release: true, load: () => f.sdk }).relaunching).toBe(true);
    expect(f.calls).toEqual(['sdk sdk', 'restart? 2000001']);
    const spacewar = fakeSdk({ restart: true });
    expect(startSteam({ ...base, release: true, load: () => spacewar.sdk }).running).toBe(true);
    expect(spacewar.calls).not.toContain('restart? 480');
    const g = fakeSdk({ restart: true });
    expect(startSteam({ ...base, release: false, load: () => g.sdk }).running).toBe(true);
    expect(g.calls).not.toContain('restart? 480');
  });

  it('unlocks once, posts scores to a found board, opens the store, forwards overlay events, shuts down once', async () => {
    const f = fakeSdk();
    const s = startSteam({ ...base, load: () => f.sdk });
    expect(s.running).toBe(true);
    expect(s.language()).toBe('schinese');
    expect(steamLanguageToCode(s.language())).toBe('zh-cn');
    expect(s.isDeck()).toBe(true);
    expect(await s.unlock('ACH_WIN_ONE_GAME')).toBe(true);
    expect(await s.unlock('ACH_WIN_ONE_GAME')).toBe(true);
    expect(await s.submitScore('best', 12.9)).toBe(true);
    expect(await s.submitScore('best', 15)).toBe(true);
    expect(s.openStore()).toBe(true);
    const seen: boolean[] = [];
    s.onOverlay((o) => seen.push(o));
    f.fireOverlay(true);
    f.fireOverlay(false);
    s.pump();
    s.shutdown();
    s.shutdown();
    expect(seen).toEqual([true, false]);
    expect(f.calls).toEqual(['sdk sdk', 'init 480', 'unlock ACH_WIN_ONE_GAME', 'find best', 'upload 7 12.9 1', 'upload 7 15 1', 'store 480', 'callbacks', 'shutdown']);
    expect(await s.unlock('ACH_LATE')).toBe(false); // after shutdown
  });

  it('never throws into the game: a failing call resolves false and is logged', async () => {
    const logs: string[] = [];
    const f = fakeSdk({ throwOn: 'unlock', board: false });
    const s = startSteam({ ...base, load: () => f.sdk, log: (m) => logs.push(m) });
    expect(await s.unlock('ACH')).toBe(false);
    expect(await s.submitScore('missing', 3)).toBe(false);
    expect(fakeSdk({ overlay: false }).sdk.isOverlayAvailable()).toBe(false);
    const noOverlay = startSteam({ ...base, load: () => fakeSdk({ overlay: false }).sdk });
    expect(noOverlay.openStore()).toBe(false);
    const g = fakeSdk({ throwOn: 'callbacks' });
    const t = startSteam({ ...base, load: () => g.sdk, log: (m) => logs.push(m) });
    expect(() => t.pump()).not.toThrow();
    expect(logs.join('\n')).toMatch(/unlock ACH failed[\s\S]*callbacks failed/);
  });
});

describe('bridge', () => {
  function deps(steam = offlineSteam('test')) {
    const calls: string[] = [];
    const kv = createFileKV(path.join(tmp(), 'saves'));
    const h = bridgeHandlers({
      info: { steam: steam.running, language: 'en', version: '1', deck: false },
      kv,
      steam,
      setFullscreen: (on) => void calls.push('fullscreen ' + on),
      openExternal: (url) => void calls.push('open ' + url),
      storeUrl: 'https://store.steampowered.com/app/480/',
      quit: () => void calls.push('quit'),
    });
    return { h, calls };
  }

  it('answers every channel the preload uses', async () => {
    const { h, calls } = deps();
    expect(Object.keys(h).sort()).toEqual(Object.values(CH).filter((c) => c !== CH.overlay).sort());
    expect(h[CH.info]!()).toMatchObject({ language: 'en' });
    await h[CH.kvSet]!('a.save', 'x');
    expect(await h[CH.kvGet]!('a.save')).toBe('x');
    expect(await h[CH.unlock]!('ACH_ONE')).toBe(false); // Steam off
    expect(await h[CH.score]!('best', 3)).toBe(false);
    h[CH.fullscreen]!(true);
    h[CH.fullscreen]!('yes'); // only true means true
    expect(h[CH.store]!()).toBe('browser'); // no overlay without Steam: the system browser
    h[CH.quit]!();
    expect(calls).toEqual(['fullscreen true', 'fullscreen false', 'open https://store.steampowered.com/app/480/', 'quit']);
  });

  it('uses the overlay for the store page when Steam has one', () => {
    const f = fakeSdk();
    const { h, calls } = deps(startSteam({ appId: 480, sdkDir: '/sdk', release: false, load: () => f.sdk }));
    expect(h[CH.store]!()).toBe('overlay');
    expect(calls).toEqual([]);
  });

  it('refuses malformed arguments from the page', () => {
    const { h } = deps();
    expect(() => h[CH.kvSet]!(5, 'x')).toThrow();
    expect(() => h[CH.kvSet]!('k', { not: 'a string' })).toThrow();
    expect(() => h[CH.unlock]!('ACH <script>')).toThrow();
    expect(() => h[CH.score]!('best', Number.NaN)).toThrow();
    expect(() => h[CH.score]!('best', '12')).toThrow();
  });
});

describe('serving the game', () => {
  const root = path.resolve('/games/x/dist');
  it('maps app://game/ URLs into the game folder and nothing outside it', () => {
    expect(resolveGameFile(root, 'app://game/index.html')).toBe(path.join(root, 'index.html'));
    expect(resolveGameFile(root, 'app://game/')).toBe(path.join(root, 'index.html'));
    expect(resolveGameFile(root, 'app://game/assets/a%20b.js?x=1#y')).toBe(path.join(root, 'assets', 'a b.js'));
    expect(resolveGameFile(root, 'app://game/../../package.json')).toBe(path.join(root, 'package.json'));
    expect(resolveGameFile(root, 'app://game/%2e%2e/%2e%2e/secret')).toBe(path.join(root, 'secret'));
    expect(resolveGameFile(root, 'app://game/a%5c..%5c..%5csecret')).toBeNull();
    expect(resolveGameFile(root, 'app://game/a%00b')).toBeNull();
    expect(resolveGameFile(root, 'app://other/index.html')).toBeNull();
    expect(resolveGameFile(root, 'file:///etc/passwd')).toBeNull();
  });
  it('lets only the game, data: and blob: through, and the page policy allows no network', () => {
    expect(allowedRequest('app://game/assets/x.js')).toBe(true);
    expect(allowedRequest('data:image/png;base64,AAAA')).toBe(true);
    expect(allowedRequest('blob:app://game/1234')).toBe(true);
    for (const u of ['https://example.com/', 'http://127.0.0.1:5173/', 'file:///etc/passwd', 'ws://x', 'app://gamey/x']) expect(allowedRequest(u)).toBe(false);
    expect(CSP).toContain("default-src 'self'");
    expect(CSP).not.toMatch(/https?:/);
  });
});

describe('game config', () => {
  it('reads shell/build/<game>.json and refuses bad values', () => {
    const file = path.join(__dirname, '..', 'build', '_template.json');
    expect(parseConfig(fs.readFileSync(file, 'utf8'))).toMatchObject({ game: '_template', appId: 480 });
    expect(() => parseConfig('{"game":"x","productName":"X","appId":-1}')).toThrow('appId');
    expect(() => parseConfig('{"game":"x","productName":"X","appId":480,"storeUrl":"http://x"}')).toThrow('https');
    expect(() => parseConfig('{"game":"../x","productName":"X","appId":480}')).toThrow('game');
    expect(steamLanguageToCode('english')).toBe('en');
    expect(steamLanguageToCode('klingon')).toBeNull();
  });
});
