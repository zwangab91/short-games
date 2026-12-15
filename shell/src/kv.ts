import * as fsp from 'node:fs/promises';
import * as path from 'node:path';

/**
 * Saves as files: `<dir>/<key>.json`, one file per key, written atomically (a temporary file, then a
 * rename), so a crash or power cut mid-write leaves the previous save intact. Steam Auto-Cloud is set up
 * by the owner in Steamworks to watch this folder; there are no Cloud API calls.
 */
export interface FileKV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  /** The file a key is stored in. */
  fileFor(key: string): string;
}

/** The subset of node:fs/promises used here, so tests can inject failures. */
export interface KVFs {
  readFile(file: string, enc: 'utf8'): Promise<string>;
  writeFile(file: string, data: string, enc: 'utf8'): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  mkdir(dir: string, opts: { recursive: true }): Promise<unknown>;
  rm(file: string, opts: { force: true }): Promise<void>;
}

/** A file name for a key: letters, digits, '.', '_' and '-' kept; anything else as %XX. Never empty, '.' or '..'. */
export function keyToFileName(key: string): string {
  if (typeof key !== 'string' || key.length === 0 || key.length > 200) throw new Error('bad save key');
  const safe = Array.from(new TextEncoder().encode(key))
    .map((b) => {
      const c = String.fromCharCode(b);
      return /[A-Za-z0-9._-]/.test(c) ? c : '%' + b.toString(16).toUpperCase().padStart(2, '0');
    })
    .join('');
  if (safe === '.' || safe === '..') throw new Error('bad save key');
  return safe + '.json';
}

export function createFileKV(dir: string, fs: KVFs = fsp as unknown as KVFs): FileKV {
  let made = false;
  let tmpCount = 0;
  // Writes to one key run in order, so an older value can never land after a newer one.
  const queues = new Map<string, Promise<void>>();
  const fileFor = (key: string) => path.join(dir, keyToFileName(key));
  return {
    fileFor,
    async get(key) {
      const file = fileFor(key);
      await queues.get(key)?.catch(() => {});
      try {
        return await fs.readFile(file, 'utf8');
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw e;
      }
    },
    set(key, value) {
      if (typeof value !== 'string') return Promise.reject(new Error('save values are strings'));
      const file = fileFor(key);
      const prev = queues.get(key) ?? Promise.resolve();
      const next = prev
        .catch(() => {})
        .then(async () => {
          if (!made) {
            await fs.mkdir(dir, { recursive: true });
            made = true;
          }
          const tmp = `${file}.tmp-${process.pid}-${++tmpCount}`;
          try {
            await fs.writeFile(tmp, value, 'utf8');
            await fs.rename(tmp, file);
          } catch (e) {
            await fs.rm(tmp, { force: true }).catch(() => {});
            throw e;
          }
        });
      queues.set(key, next);
      return next;
    },
  };
}
