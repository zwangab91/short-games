import { localStorageKV, type KV } from './save';

/**
 * Everything a game may ask of the place it runs in. Games talk to this interface only; they never
 * import Electron or Steam code. On the web it is backed by the browser; in the desktop build the
 * shell injects a bridge (window.shortShell) and the same calls reach Steam.
 */
export interface Platform {
  readonly kind: 'web' | 'steam';
  /** Storage for saves. */
  readonly kv: KV;
  /** UI language as a lower-case code, e.g. 'en', 'zh-cn'. */
  readonly language: string;
  /** Running on a Steam Deck (desktop shell only). Settings then default to fullscreen and larger text. */
  readonly deck?: boolean;
  /** True inside the desktop shell, with or without Steam: the menu offers Quit. */
  readonly desktop?: boolean;
  /** Unlock an achievement by its Steamworks API name. Safe to call repeatedly. */
  unlock(id: string): void;
  /** Send a score to a leaderboard. Resolves false when there is nowhere to send it. */
  submitScore(board: string, score: number): Promise<boolean>;
  /** Called when the Steam overlay opens or closes; the game should pause while it is open. */
  onOverlay(cb: (open: boolean) => void): void;
  setFullscreen(on: boolean): Promise<void>;
  /** Open the game's store page: the overlay on Steam, a new tab on the web. */
  openStorePage(): void;
  /** Close the app. Does nothing on the web. */
  quit(): void;
}

/** What the desktop shell's preload script must expose as window.shortShell. Owned by shell/. */
export interface ShellBridge {
  readonly info: { steam: boolean; language: string; version: string; deck?: boolean };
  kvGet(key: string): Promise<string | null>;
  kvSet(key: string, value: string): Promise<void>;
  unlock(id: string): Promise<void>;
  submitScore(board: string, score: number): Promise<boolean>;
  onOverlay(cb: (open: boolean) => void): void;
  setFullscreen(on: boolean): Promise<void>;
  openStorePage(): void;
  quit(): void;
}

export interface PlatformOptions {
  /** Save slot prefix, e.g. 'house-edge'. */
  game: string;
  /** Store page to open from the web build (wishlist link). */
  storeUrl?: string;
}

export function webPlatform(opts: PlatformOptions): Platform {
  const unlocked = new Set<string>();
  return {
    kind: 'web',
    kv: localStorageKV(opts.game),
    language: (globalThis.navigator?.language ?? 'en').toLowerCase(),
    unlock(id) {
      if (unlocked.has(id)) return;
      unlocked.add(id);
      console.info('[platform] achievement (web build, not sent anywhere):', id);
    },
    submitScore: async () => false,
    onOverlay: () => {},
    async setFullscreen(on) {
      try {
        if (on) await globalThis.document?.documentElement.requestFullscreen();
        else if (globalThis.document?.fullscreenElement) await globalThis.document.exitFullscreen();
      } catch {
        /* the browser may refuse without a user gesture */
      }
    },
    openStorePage() {
      if (opts.storeUrl) globalThis.open?.(opts.storeUrl, '_blank', 'noopener');
    },
    quit: () => {},
  };
}

export function shellPlatform(bridge: ShellBridge): Platform {
  return {
    kind: bridge.info.steam ? 'steam' : 'web',
    kv: { get: (k) => bridge.kvGet(k), set: (k, v) => bridge.kvSet(k, v) },
    language: bridge.info.language.toLowerCase(),
    deck: !!bridge.info.deck,
    desktop: true,
    unlock: (id) => void bridge.unlock(id).catch(() => {}),
    submitScore: (board, score) => bridge.submitScore(board, score).catch(() => false),
    onOverlay: (cb) => bridge.onOverlay(cb),
    setFullscreen: (on) => bridge.setFullscreen(on),
    openStorePage: () => bridge.openStorePage(),
    quit: () => bridge.quit(),
  };
}

/** The platform for this run: the desktop shell when it is present, the browser otherwise. */
export function getPlatform(opts: PlatformOptions): Platform {
  const bridge = (globalThis as { shortShell?: ShellBridge }).shortShell;
  return bridge ? shellPlatform(bridge) : webPlatform(opts);
}
