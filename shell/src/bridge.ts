import { CH, type ShellInfo } from './channels';
import type { FileKV } from './kv';
import type { Steam } from './steam';

/**
 * What each IPC request from the game does in the main process. Kept apart from Electron so it can be
 * tested with a fake Steam and a temporary folder. Arguments come from the page, so every one is checked.
 */
export interface BridgeDeps {
  info: ShellInfo;
  kv: FileKV;
  steam: Steam;
  setFullscreen(on: boolean): void;
  /** Open an https URL in the system browser. */
  openExternal(url: string): void;
  storeUrl?: string;
  quit(): void;
  log?(msg: string): void;
}

export type Handler = (...args: unknown[]) => unknown;

const str = (v: unknown, what: string, max = 10_000_000): string => {
  if (typeof v !== 'string' || v.length > max) throw new Error(`${what} must be a string`);
  return v;
};
const name = (v: unknown, what: string): string => {
  const s = str(v, what, 128);
  if (!/^[A-Za-z0-9_.-]+$/.test(s)) throw new Error(`${what} may only hold letters, digits, '_', '.' and '-'`);
  return s;
};

export function bridgeHandlers(d: BridgeDeps): Record<string, Handler> {
  return {
    [CH.info]: () => d.info,
    [CH.kvGet]: (key) => d.kv.get(str(key, 'save key', 200)),
    [CH.kvSet]: (key, value) => d.kv.set(str(key, 'save key', 200), str(value, 'save value')),
    [CH.unlock]: (id) => d.steam.unlock(name(id, 'achievement')),
    [CH.score]: (board, score) => {
      if (typeof score !== 'number' || !Number.isFinite(score)) throw new Error('score must be a finite number');
      return d.steam.submitScore(name(board, 'leaderboard'), Math.trunc(score));
    },
    [CH.fullscreen]: (on) => d.setFullscreen(on === true),
    [CH.store]: () => {
      if (d.steam.openStore()) return 'overlay';
      if (d.storeUrl && /^https:\/\//.test(d.storeUrl)) {
        d.openExternal(d.storeUrl);
        return 'browser';
      }
      return 'none';
    },
    [CH.quit]: () => d.quit(),
  };
}
