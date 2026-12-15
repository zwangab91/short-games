/* Exact binomial tails, the chalk-line heights, the posterior a perfect reasoner would hold, and
   the generated line that explains the luck behind a stamp (docs/games/01-house-edge.md section 5).
   Every number the player sees is computed here from the same constants the rules sample from. */
import { DEVICES, gaffOf, p, type DeviceId, type Rate } from './props';
import type { Verdict } from './run';

/** n choose k as a double. Exact for every n this game uses (looks stay well under 1,000). */
export function comb(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  k = Math.min(k, n - k);
  let c = 1;
  for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
  // each partial product is itself a binomial coefficient, so below 2^53 it is an exact integer
  return c < 2 ** 53 ? Math.round(c) : c;
}

/** P(X = k) for X ~ Binomial(n, q). */
export function binomPmf(n: number, k: number, q: number): number {
  if (k < 0 || k > n) return 0;
  if (q <= 0) return k === 0 ? 1 : 0;
  if (q >= 1) return k === n ? 1 : 0;
  // log space keeps large n from underflowing q^k
  return Math.exp(logComb(n, k) + k * Math.log(q) + (n - k) * Math.log1p(-q));
}

function logComb(n: number, k: number): number {
  k = Math.min(k, n - k);
  let s = 0;
  for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
  return s;
}

/** P(X >= k) for X ~ Binomial(n, q). The method of binomGE in Second Guess. */
export function binomGE(n: number, k: number, q: number): number {
  if (k <= 0) return 1;
  if (k > n) return 0;
  let s = 0;
  for (let i = k; i <= n; i++) s += binomPmf(n, i, q);
  return Math.min(1, s);
}

/** P(X <= k) for X ~ Binomial(n, q). */
export function binomLE(n: number, k: number, q: number): number {
  if (k < 0) return 0;
  if (k >= n) return 1;
  let s = 0;
  for (let i = 0; i <= k; i++) s += binomPmf(n, i, q);
  return Math.min(1, s);
}

/** Heights of the two chalk lines beside the tally, in chips: what each kind of table averages. */
export function chalkLines(device: DeviceId, gaff: string, looks: number): { honest: number; crooked: number } {
  return { honest: looks * p(DEVICES[device].posted), crooked: looks * p(gaffOf(device, gaff).rate) };
}

/** Log-likelihood ratio (rigged against fair) of `hits` in `looks`. */
export function llrCounts(device: DeviceId, gaff: string, looks: number, hits: number): number {
  const p0 = p(DEVICES[device].posted);
  const p1 = p(gaffOf(device, gaff).rate);
  return hits * Math.log(p1 / p0) + (looks - hits) * Math.log((1 - p1) / (1 - p0));
}

/** Log-likelihood ratio of one tool reading. */
export function llrTool(device: DeviceId, positive: boolean): number {
  const t = DEVICES[device].tool;
  const a = p(t.catches);
  const b = p(t.criesWolf);
  return positive ? Math.log(a / b) : Math.log((1 - a) / (1 - b));
}

/** P(rigged | everything on the table), for a perfect reasoner who starts from `prior`. */
export function posterior(
  device: DeviceId,
  gaff: string,
  prior: Rate,
  looks: number,
  hits: number,
  tool: null | { positive: boolean },
): number {
  const pr = p(prior);
  let l = Math.log(pr / (1 - pr)) + llrCounts(device, gaff, looks, hits);
  if (tool) l += llrTool(device, tool.positive);
  return 1 / (1 + Math.exp(-l));
}

/**
 * The tail behind one line of explanation: how often a table of the kind `as` (fair or rigged)
 * would give a count at least as far toward `toward` as `hits` in `looks`.
 * "A fair coin gives 8 or more heads in 10 about 1 time in 18" is
 * tail('coin','heavy','fair','rigged',10,8): fair coins, counts at least as rigged-looking as 8.
 */
export function tail(device: DeviceId, gaff: string, as: Verdict, toward: Verdict, looks: number, hits: number): { prob: number; side: 'ge' | 'le' } {
  const p0 = p(DEVICES[device].posted);
  const p1 = p(gaffOf(device, gaff).rate);
  const q = as === 'rigged' ? p1 : p0;
  const riggedHitsMore = p1 > p0;
  const upward = toward === 'rigged' ? riggedHitsMore : !riggedHitsMore;
  return upward ? { prob: binomGE(looks, hits, q), side: 'ge' } : { prob: binomLE(looks, hits, q), side: 'le' };
}

export interface Explanation {
  /** Which kind of table the sentence talks about. */
  as: Verdict;
  /** 'ge': "8 or more"; 'le': "6 or fewer". */
  side: 'ge' | 'le';
  device: DeviceId;
  gaff: string;
  looks: number;
  hits: number;
  prob: number;
  /** How to say prob: "about 1 time in {n}" or "about {k} times in 10". */
  say: { kind: 'oneIn'; n: number } | { kind: 'tenths'; k: number };
}

export function sayProb(prob: number): Explanation['say'] {
  if (prob >= 0.45) return { kind: 'tenths', k: Math.max(1, Math.min(10, Math.round(prob * 10))) };
  return { kind: 'oneIn', n: Math.max(2, Math.round(1 / Math.max(prob, 1e-9))) };
}

/**
 * The line shown after a stamp. A wrong stamp says how unlucky the evidence was under the truth
 * ("A fair coin gives 8 or more heads in 10 about 1 time in 18"). A right stamp says how often the
 * other kind of table would have produced what you saw, which is how close it was. Null when
 * nothing was watched (a stamp in the dark has nothing to explain).
 */
export function explain(device: DeviceId, gaff: string, rigged: boolean, stamp: Verdict, looks: number, hits: number): Explanation | null {
  if (looks === 0) return null;
  const truth: Verdict = rigged ? 'rigged' : 'fair';
  const correct = truth === stamp;
  const as: Verdict = correct ? (stamp === 'rigged' ? 'fair' : 'rigged') : truth;
  const t = tail(device, gaff, as, stamp, looks, hits);
  return { as, side: t.side, device, gaff, looks, hits, prob: t.prob, say: sayProb(t.prob) };
}

/** The live line for the accessibility option: how often an honest table gives what is on the table, toward rigged. */
export function liveLine(device: DeviceId, gaff: string, looks: number, hits: number): Explanation | null {
  if (looks === 0) return null;
  const t = tail(device, gaff, 'fair', 'rigged', looks, hits);
  return { as: 'fair', side: t.side, device, gaff, looks, hits, prob: t.prob, say: sayProb(t.prob) };
}
