import { hash32 } from './rng';

/** Where saves are kept. The web build uses localStorage; the desktop shell uses files that Steam Cloud syncs. */
export interface KV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export function memoryKV(initial: Record<string, string> = {}): KV & { dump(): Record<string, string> } {
  const m = new Map(Object.entries(initial));
  return {
    get: async (k) => (m.has(k) ? (m.get(k) as string) : null),
    set: async (k, v) => void m.set(k, v),
    dump: () => Object.fromEntries(m),
  };
}

/** localStorage, falling back to memory when storage is blocked (private windows, embedded frames). The game must still run. */
export function localStorageKV(prefix: string): KV {
  const fallback = memoryKV();
  let ok = true;
  try {
    const probe = prefix + '.__probe';
    globalThis.localStorage.setItem(probe, '1');
    globalThis.localStorage.removeItem(probe);
  } catch {
    ok = false;
  }
  return {
    async get(k) {
      if (!ok) return fallback.get(k);
      try {
        return globalThis.localStorage.getItem(prefix + '.' + k);
      } catch {
        return fallback.get(k);
      }
    },
    async set(k, v) {
      await fallback.set(k, v);
      if (!ok) return;
      try {
        globalThis.localStorage.setItem(prefix + '.' + k, v);
      } catch {
        /* quota or blocked: the in-memory copy keeps this session going */
      }
    },
  };
}

export interface SaveSpec<T> {
  /** Slot name, e.g. 'house-edge'. */
  game: string;
  /** Bump whenever the shape of T changes, and add a case to `migrate`. */
  version: number;
  defaults(): T;
  /** Upgrade data written by version `from` to version `from + 1`. Called repeatedly until current. */
  migrate?(data: unknown, from: number): unknown;
  /** Reject data that parses but is not usable. */
  validate?(data: unknown): boolean;
}

export type SaveSource = 'main' | 'backup' | 'defaults';

export interface SaveStore<T> {
  load(): Promise<{ data: T; source: SaveSource }>;
  save(data: T): Promise<void>;
}

interface Envelope {
  game: string;
  v: number;
  at: number;
  sum: number;
  data: unknown;
}

/**
 * Versioned saves with a backup copy. A save that fails to parse, fails its checksum, or comes
 * from a newer version than this build is ignored in favour of the backup, then the defaults; a
 * broken file never crashes the game and never overwrites the backup until a good save replaces it.
 */
export function createSave<T>(kv: KV, spec: SaveSpec<T>): SaveStore<T> {
  const key = spec.game + '.save';
  const bak = key + '.bak';

  function open(raw: string | null): T | null {
    if (!raw) return null;
    try {
      const env = JSON.parse(raw) as Envelope;
      if (!env || env.game !== spec.game || typeof env.v !== 'number') return null;
      if (env.sum !== hash32(JSON.stringify(env.data))) return null;
      if (env.v > spec.version) return null;
      let data = env.data;
      for (let v = env.v; v < spec.version; v++) {
        if (!spec.migrate) return null;
        data = spec.migrate(data, v);
      }
      if (spec.validate && !spec.validate(data)) return null;
      return data as T;
    } catch {
      return null;
    }
  }

  return {
    async load() {
      const main = open(await kv.get(key));
      if (main !== null) return { data: main, source: 'main' };
      const backup = open(await kv.get(bak));
      if (backup !== null) return { data: backup, source: 'backup' };
      return { data: spec.defaults(), source: 'defaults' };
    },
    async save(data) {
      const prev = await kv.get(key);
      if (open(prev) !== null) await kv.set(bak, prev as string);
      const env: Envelope = { game: spec.game, v: spec.version, at: Date.now(), sum: hash32(JSON.stringify(data)), data };
      await kv.set(key, JSON.stringify(env));
    },
  };
}
