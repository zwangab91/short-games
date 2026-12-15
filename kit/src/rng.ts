/**
 * Seeded random numbers. All gameplay randomness goes through this; never call Math.random()
 * in simulation or rules code.
 *
 * Same generator and the same method behaviour as Second Guess (`makeRng` in src/engine.js of
 * zwangab91/second-guess), so a seed produces the same stream in both projects. The golden values
 * in test/rng.test.ts were produced by that file.
 */
export interface Rng {
  /** Uniform in [0, 1). */
  u(): number;
  /** Integer in 0..n-1. */
  int(n: number): number;
  /** True with probability p. */
  flip(p: number): boolean;
  /** 1..6 */
  die(): number;
  /** Exponential with the given mean. */
  exp(mean: number): number;
  /** A random ordering of 0..n-1. */
  perm(n: number): number[];
  /** k distinct integers from 0..n-1, in random order. */
  sample(k: number, n: number): number[];
  pick<T>(arr: readonly T[]): T;
  /**
   * An independent stream named by `label`. It depends only on this generator's original seed and
   * the label, not on how many numbers have been drawn, so streams can be created in any order.
   */
  fork(label: string | number): Rng;
  /** Internal state, for saving mid-stream. Restore with `restoreRng`. */
  state(): number;
}

/** 32-bit string hash (FNV-1a with a final mix). */
export function hash32(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return h >>> 0;
}

/** One seed from several parts, e.g. seedFrom(runSeed, 'night', 3, 'case', 1). */
export function seedFrom(...parts: (string | number)[]): number {
  return hash32(parts.join('\u001f'));
}

function build(seed: number, a: number): Rng {
  function u(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    u,
    int: (n) => Math.floor(u() * n),
    flip: (p) => u() < p,
    die: () => 1 + Math.floor(u() * 6),
    exp: (mean) => -mean * Math.log(1 - u()),
    perm(n) {
      const p = new Array<number>(n);
      for (let i = 0; i < n; i++) p[i] = i;
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(u() * (i + 1));
        const t = p[i] as number;
        p[i] = p[j] as number;
        p[j] = t;
      }
      return p;
    },
    sample(k, n) {
      const out: number[] = [];
      while (out.length < k) {
        const v = Math.floor(u() * n);
        if (out.indexOf(v) < 0) out.push(v);
      }
      return out;
    },
    pick: <T>(arr: readonly T[]) => arr[Math.floor(u() * arr.length)] as T,
    fork: (label) => makeRng(seedFrom(seed, label)),
    state: () => a >>> 0,
  };
}

export function makeRng(seed: number): Rng {
  const s = seed >>> 0;
  return build(s, s || 0x9e3779b9);
}

/** Continue a stream from a value returned by `state()`. `seed` is the stream's original seed (used by fork). */
export function restoreRng(seed: number, state: number): Rng {
  return build(seed >>> 0, state >>> 0);
}
