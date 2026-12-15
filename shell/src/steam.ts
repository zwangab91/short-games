/**
 * The only file that talks to the Steam binding (steamworks-ffi-node, behind `load`). Every call is a
 * no-op, or resolves false, when Steam is not there: no SDK files, no Steam client, or an error. The
 * game still runs and saves to files. Swap the binding here and nowhere else.
 */

/** The calls the shell makes, as steamworks-ffi-node 0.12.0 names them (read from its dist/*.d.ts). */
export interface SteamworksLike {
  setDebug?(enabled: boolean): void;
  setSdkPath(customSdkPath: string): void;
  restartAppIfNecessary(appId: number): boolean;
  init(options: { appId: number }): boolean;
  runCallbacks(): void;
  shutdown(): void;
  isOverlayAvailable(): boolean;
  achievements: { unlockAchievement(name: string): Promise<boolean> };
  leaderboards: {
    findLeaderboard(name: string): Promise<{ handle: bigint } | null>;
    /** uploadMethod 1 = keep the player's best. */
    uploadScore(handle: bigint, score: number, uploadMethod: number): Promise<unknown | null>;
  };
  overlay: {
    activateGameOverlayToStore(appId: number, flag?: number): void;
    onGameOverlayActivated(handler: (event: { active: boolean }) => void): () => void;
  };
  apps: { getCurrentGameLanguage(): string };
  utils: { isSteamRunningOnSteamDeck(): boolean };
}

export interface Steam {
  /** Connected to a running Steam client. */
  readonly running: boolean;
  /** Started outside Steam in a release build: Steam is relaunching the game, so quit at once. */
  readonly relaunching: boolean;
  /** Why Steam is off, for the log. */
  readonly reason: string;
  /** Steam's language name (e.g. 'schinese'), or null. */
  language(): string | null;
  isDeck(): boolean;
  overlayAvailable(): boolean;
  unlock(name: string): Promise<boolean>;
  submitScore(board: string, score: number): Promise<boolean>;
  /** Opens the store page in the overlay. False when there is no overlay to open it in. */
  openStore(): boolean;
  onOverlay(cb: (open: boolean) => void): void;
  /** Run Steam's callbacks; call every 100 ms. */
  pump(): void;
  shutdown(): void;
}

export interface SteamOptions {
  appId: number;
  /** Folder holding redistributable_bin/ from the Steamworks SDK, or null when it is not there. */
  sdkDir: string | null;
  /** Release builds relaunch through Steam when started outside it; development builds do not. */
  release: boolean;
  load: () => SteamworksLike;
  log?: (msg: string) => void;
  /** The binding's own start-up log (SHORT_STEAM_DEBUG=1). */
  debug?: boolean;
}

export function offlineSteam(reason: string): Steam {
  return {
    running: false,
    relaunching: false,
    reason,
    language: () => null,
    isDeck: () => false,
    overlayAvailable: () => false,
    unlock: async () => false,
    submitScore: async () => false,
    openStore: () => false,
    onOverlay: () => {},
    pump: () => {},
    shutdown: () => {},
  };
}

export function startSteam(opts: SteamOptions): Steam {
  const log = opts.log ?? (() => {});
  if (!opts.appId) return offlineSteam('no Steam app id in the game config');
  if (!opts.sdkDir) return offlineSteam('no Steamworks SDK files (steamworks_sdk/redistributable_bin)');
  let sdk: SteamworksLike;
  try {
    sdk = opts.load();
    if (opts.debug) sdk.setDebug?.(true);
    sdk.setSdkPath(opts.sdkDir);
    // Never for 480, Valve's test app: Steam would start Spacewar instead of this game.
    if (opts.release && opts.appId !== 480 && sdk.restartAppIfNecessary(opts.appId)) {
      return { ...offlineSteam('relaunching through Steam'), relaunching: true };
    }
    if (!sdk.init({ appId: opts.appId })) {
      return offlineSteam('Steam did not start: the client is not running or not logged in, or the SDK library did not load (SHORT_STEAM_DEBUG=1 shows why)');
    }
  } catch (e) {
    return offlineSteam('Steam failed to load: ' + (e instanceof Error ? e.message : String(e)));
  }

  const guard = <T>(what: string, fallback: T, fn: () => T): T => {
    try {
      return fn();
    } catch (e) {
      log(`steam: ${what} failed: ${e instanceof Error ? e.message : String(e)}`);
      return fallback;
    }
  };
  const unlocked = new Set<string>();
  const boards = new Map<string, Promise<bigint | null>>();
  const overlayListeners: ((open: boolean) => void)[] = [];
  let alive = true;
  guard('overlay events', undefined, () =>
    sdk.overlay.onGameOverlayActivated((e) => {
      for (const cb of overlayListeners) cb(!!e.active);
    }),
  );

  return {
    running: true,
    relaunching: false,
    reason: '',
    language: () => guard('language', null, () => sdk.apps.getCurrentGameLanguage() || null),
    isDeck: () => guard('deck check', false, () => sdk.utils.isSteamRunningOnSteamDeck()),
    overlayAvailable: () => guard('overlay check', false, () => sdk.isOverlayAvailable()),
    async unlock(name) {
      if (!alive) return false;
      if (unlocked.has(name)) return true;
      try {
        const ok = await sdk.achievements.unlockAchievement(name);
        if (ok) unlocked.add(name);
        return ok;
      } catch (e) {
        log(`steam: unlock ${name} failed: ${e instanceof Error ? e.message : String(e)}`);
        return false;
      }
    },
    async submitScore(board, score) {
      if (!alive) return false;
      try {
        let handle = boards.get(board);
        if (!handle) {
          handle = sdk.leaderboards.findLeaderboard(board).then((b) => (b ? b.handle : null));
          boards.set(board, handle);
        }
        const h = await handle;
        if (h === null) {
          boards.delete(board); // try again next time: it may be created in Steamworks meanwhile
          return false;
        }
        return (await sdk.leaderboards.uploadScore(h, score, 1)) !== null;
      } catch (e) {
        log(`steam: score for ${board} failed: ${e instanceof Error ? e.message : String(e)}`);
        return false;
      }
    },
    openStore() {
      if (!alive) return false;
      return guard('store page', false, () => {
        if (!sdk.isOverlayAvailable()) return false;
        sdk.overlay.activateGameOverlayToStore(opts.appId, 0);
        return true;
      });
    },
    onOverlay(cb) {
      overlayListeners.push(cb);
    },
    pump() {
      if (alive) guard('callbacks', undefined, () => sdk.runCallbacks());
    },
    shutdown() {
      if (!alive) return;
      alive = false;
      guard('shutdown', undefined, () => sdk.shutdown());
    },
  };
}
