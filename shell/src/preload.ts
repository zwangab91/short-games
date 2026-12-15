/* Runs before the game in a sandboxed, isolated world and exposes window.shortShell, the ShellBridge the
   kit's getPlatform() looks for (kit/src/platform.ts). Only these calls cross to the main process; the
   page never sees ipcRenderer or Node. Bundled into one file (a sandboxed preload cannot load others). */
import { contextBridge, ipcRenderer } from 'electron';
import { CH, type ShellInfo } from './channels';

const info = ipcRenderer.sendSync(CH.info) as ShellInfo;
const overlayListeners: ((open: boolean) => void)[] = [];
ipcRenderer.on(CH.overlay, (_e, open: unknown) => {
  for (const cb of overlayListeners) cb(open === true);
});

contextBridge.exposeInMainWorld('shortShell', {
  info: Object.freeze({ ...info }),
  kvGet: (key: string) => ipcRenderer.invoke(CH.kvGet, key) as Promise<string | null>,
  kvSet: (key: string, value: string) => ipcRenderer.invoke(CH.kvSet, key, value) as Promise<void>,
  unlock: (id: string) => ipcRenderer.invoke(CH.unlock, id).then(() => undefined),
  submitScore: (board: string, score: number) => ipcRenderer.invoke(CH.score, board, score) as Promise<boolean>,
  onOverlay: (cb: (open: boolean) => void) => {
    if (typeof cb === 'function') overlayListeners.push(cb);
  },
  setFullscreen: (on: boolean) => ipcRenderer.invoke(CH.fullscreen, on === true).then(() => undefined),
  openStorePage: () => void ipcRenderer.invoke(CH.store),
  quit: () => void ipcRenderer.invoke(CH.quit),
});
