/* IPC channel names shared by the main process and the preload script. The preload is bundled, so this
   file is inlined into it: a sandboxed preload cannot require local files at run time. */
export const CH = {
  /** Synchronous: the bridge's `info` must exist before the game's first line runs. */
  info: 'shell:info',
  kvGet: 'shell:kv-get',
  kvSet: 'shell:kv-set',
  unlock: 'shell:unlock',
  score: 'shell:score',
  fullscreen: 'shell:fullscreen',
  store: 'shell:store',
  quit: 'shell:quit',
  /** Main to renderer: the Steam overlay opened (true) or closed (false). */
  overlay: 'shell:overlay',
} as const;

/** What `window.shortShell.info` holds (kit/src/platform.ts, ShellBridge). */
export interface ShellInfo {
  steam: boolean;
  language: string;
  version: string;
  /** Running on a Steam Deck: the kit defaults to fullscreen and larger text there. */
  deck: boolean;
}
