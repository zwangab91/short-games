import { describe, expect, test } from 'vitest';
import { REELS, SHOTS, reelRun } from '../src/reels';
import { apply, cloneRun, isRigged } from '../src/rules';

// The reels' seeds were picked with the rules. If the rules change, these say which picture broke.
const want: Record<string, { device: string; rigged: boolean; toolReads?: boolean; looks: number; wickAtMost?: number }> = {
  'shot-coin': { device: 'coin', rigged: true, looks: 10 },
  'shot-wheel': { device: 'wheel', rigged: true, looks: 12 },
  'shot-slots': { device: 'slots', rigged: true, toolReads: true, looks: 8 },
  'shot-shells': { device: 'shell', rigged: true, toolReads: true, looks: 6 },
  'shot-reveal': { device: 'die', rigged: true, looks: 24 },
  'shot-gutter': { device: 'coin', rigged: true, looks: 94, wickAtMost: 0.15 * 105 },
};

describe('reels', () => {
  test('every store shot is a reel, at 1920 x 1080', () => {
    expect(Object.keys(SHOTS).sort()).toEqual(Object.keys(want).sort());
    for (const [name, r] of Object.entries(SHOTS)) {
      expect(REELS[name]).toBe(r);
      expect([r.width, r.height]).toEqual([1920, 1080]);
    }
  });

  test.each(Object.keys(want))('%s starts on the table it pictures', (name) => {
    const w = want[name]!;
    const s = reelRun(SHOTS[name]!);
    expect(s.phase).toBe('case');
    expect(s.fingers).toBe(5);
    expect(s.current.device).toBe(w.device);
    expect(isRigged(s)).toBe(w.rigged);
    expect(s.current.looks).toBe(w.looks);
    if (w.wickAtMost !== undefined) expect(s.wick).toBeLessThanOrEqual(w.wickAtMost);
    if (w.toolReads) {
      const t = cloneRun(s);
      const ev = apply(t, { type: 'tool' }).find((e) => e.type === 'toolRead');
      expect(ev).toEqual({ type: 'toolRead', positive: true });
    }
  });

  test('the two clip reels still start where they did', () => {
    const a = reelRun(REELS.case!);
    expect([a.night, a.caseIndex, a.current.device, a.current.looks]).toEqual([1, 1, 'coin', 0]);
    const b = reelRun(REELS.stamp!);
    expect([b.night, b.caseIndex, b.current.looks]).toEqual([1, 1, 14]);
  });
});
