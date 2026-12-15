/* Achievements read from the run state, checked against an oracle built from the rules' own events
   while simulated players play whole campaigns through the real reducer. */
import { describe, expect, it } from 'vitest';
import { makeRng, seedFrom } from '@short/kit';
import { apply, cloneRun, decide, isRigged, marks, NIGHTS, newRun, newShift, playShift, type PlayerId, type RunState } from '../src/rules';
import { ACHIEVEMENTS, QUIET_NIGHT, SHIFT_MARKS, earned, type AchievementId } from '../src/game/achievements';
import { DEMO_LAST_NIGHT, NIGHTS_AFTER_DEMO, demoOver } from '../src/game/demo';

interface Played {
  final: RunState;
  union: Set<AchievementId>;
  oracle: Set<AchievementId>;
}

/** Plays one whole campaign action by action, unioning earned() after every action. */
function play(seed: number, id: PlayerId, liveOddsUsed = false): Played {
  const s = newRun(seed);
  const rng = makeRng(seedFrom(seed, 'player', id));
  const union = new Set<AchievementId>();
  const oracle = new Set<AchievementId>();
  const quiet = new Map<number, boolean>(); // attempt -> had a false accusation on Night 7
  let guard = 0;
  while (s.phase !== 'done' && s.restarts < 12 && guard++ < 200_000) {
    const a = s.phase === 'case' ? decide(s, id, rng) : ({ type: 'next' } as const);
    const before = { night: s.night, attempt: s.attempt, dark: s.wick === 0 };
    for (const ev of apply(s, a)) {
      if (ev.type === 'nightCleared') {
        oracle.add('NIGHT_CLEARED');
        if (ev.wickLeft * 3 >= NIGHTS[ev.night - 1]!.budget) oracle.add('THIRD_OF_CANDLE');
        if (ev.night === QUIET_NIGHT && !quiet.get(before.attempt)) oracle.add('QUIET_NIGHT_CLEAN');
      }
      if (ev.type === 'stamped') {
        if (before.dark && ev.correct) oracle.add('RIGHT_IN_THE_DARK');
        if (before.night === QUIET_NIGHT && ev.verdict === 'rigged' && !ev.rigged) quiet.set(before.attempt, true);
      }
      if (ev.type === 'done') {
        oracle.add('CAMPAIGN_DONE');
        if (s.fingers === 5) oracle.add('ALL_FIVE');
        if (s.fingers === 1) oracle.add('ONE_LEFT');
        if (!liveOddsUsed) oracle.add('NO_LIVE_ODDS');
      }
    }
    for (const x of earned(s, { liveOddsUsed })) union.add(x);
  }
  const tools = new Set(s.log.filter((e) => e.usedTool).map((e) => e.device));
  if (tools.size === 7) oracle.add('EVERY_TOOL');
  return { final: s, union, oracle };
}

const sorted = (x: Set<string>) => [...x].sort();

describe('achievements', () => {
  it('a new run has earned nothing', () => {
    expect(earned(newRun(1), { liveOddsUsed: false })).toEqual([]);
    expect(earned(newRun(1, { night: 8 }), { liveOddsUsed: false })).toEqual(['NIGHT_CLEARED']);
  });

  it('every id is unique and in Steam API-name form', () => {
    expect(new Set(ACHIEVEMENTS).size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) expect(a).toMatch(/^[A-Z][A-Z0-9_]*$/);
  });

  const players: PlayerId[] = ['careful', 'steady', 'hasty', 'steadyNoTools', 'watch5'];
  for (const id of players) {
    it(`agree with the rules' events over whole campaigns (${id})`, () => {
      const seen = new Set<AchievementId>();
      for (let seed = 1; seed <= 30; seed++) {
        const p = play(seed, id, seed % 7 === 0);
        if (p.final.phase !== 'done') continue; // gave up after 12 restarts: compare only finished runs
        expect(sorted(p.union), `seed ${seed}`).toEqual(sorted(p.oracle));
        for (const x of p.union) seen.add(x);
      }
      if (id === 'careful') {
        for (const x of ['NIGHT_CLEARED', 'CAMPAIGN_DONE', 'EVERY_TOOL', 'THIRD_OF_CANDLE', 'NO_LIVE_ODDS'] as const) expect(seen.has(x), x).toBe(true);
      }
    });
  }

  it('the live-odds aid blocks only its own achievement', () => {
    const p = play(3, 'careful', true);
    expect(p.final.phase).toBe('done');
    expect(p.union.has('NO_LIVE_ODDS')).toBe(false);
    expect(p.union.has('CAMPAIGN_DONE')).toBe(true);
  });

  it('a reload earns the same as the state it came from', () => {
    const s = newRun(5);
    const rng = makeRng(9);
    for (let i = 0; i < 4000 && s.phase !== 'done'; i++) {
      apply(s, s.phase === 'case' ? decide(s, 'steady', rng) : { type: 'next' });
      const copy = JSON.parse(JSON.stringify(cloneRun(s))) as RunState;
      expect(earned(copy, { liveOddsUsed: false })).toEqual(earned(s, { liveOddsUsed: false }));
    }
  });

  it('stamping right in the dark, and finishing with one finger, are earned', () => {
    // burn the candle out on the first table, then stamp the truth in the dark
    const s = newRun(4);
    apply(s, { type: 'next' });
    while (s.wick > 0) apply(s, { type: 'look' });
    expect(earned(s, { liveOddsUsed: false })).not.toContain('RIGHT_IN_THE_DARK');
    apply(s, { type: 'stamp', verdict: isRigged(s) ? 'rigged' : 'fair' });
    expect(s.log[0]!.dark).toBe(true);
    expect(earned(s, { liveOddsUsed: false })).toContain('RIGHT_IN_THE_DARK');

    // the last night with one finger, every stamp the truth: done with one finger
    const t = newRun(4, { night: 8, fingers: 1 });
    while (t.phase !== 'done') apply(t, t.phase === 'case' ? { type: 'stamp', verdict: isRigged(t) ? 'rigged' : 'fair' } : { type: 'next' });
    const got = earned(t, { liveOddsUsed: false });
    expect(got).toContain('ONE_LEFT');
    expect(got).toContain('CAMPAIGN_DONE');
    expect(got).not.toContain('ALL_FIVE');
    expect(got).toContain('THIRD_OF_CANDLE');
  });
});

describe('Graveyard Shift achievements', () => {
  it('10, 25 and 50 tables are earned at exactly those counts, and nothing of the campaign is', () => {
    // every stamp the truth, without a look: the shift never ends, so it can be stopped at any count
    const s = newShift(31);
    const seen: Record<string, number> = {};
    while (marks(s) < 52) {
      apply(s, s.phase === 'case' ? { type: 'stamp', verdict: isRigged(s) ? 'rigged' : 'fair' } : { type: 'next' });
      for (const a of earned(s, { liveOddsUsed: false })) seen[a] ??= marks(s);
    }
    expect(seen).toEqual({ SHIFT_10: 10, SHIFT_25: 25, SHIFT_50: 50 });
  });

  it('an ended shift earns no campaign achievement, and a campaign never earns a shift one', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = newShift(seed);
      playShift(s, 'careful', makeRng(seedFrom(seed, 'h')));
      expect(s.phase).toBe('done');
      const got = earned(s, { liveOddsUsed: false });
      for (const a of got) expect(['RIGHT_IN_THE_DARK', 'EVERY_TOOL', 'SHIFT_10', 'SHIFT_25', 'SHIFT_50']).toContain(a);
      for (const [id, n] of Object.entries(SHIFT_MARKS)) expect(got.includes(id as AchievementId), `seed ${seed} ${id}`).toBe(marks(s) >= n);
    }
    const c = play(2, 'careful');
    expect([...c.union].filter((a) => a.startsWith('SHIFT_'))).toEqual([]);
  });

  it('the wording states the same counts as the code', async () => {
    const table = (await import('../content/strings.en.json')).default as Record<string, { text: string }>;
    for (const [id, n] of Object.entries(SHIFT_MARKS)) expect(table[`ach.${id}.desc`]!.text).toContain(`${n} tables`);
  });
});

describe('achievement wording', () => {
  it('every achievement has a name and a description, and the quiet night is named by its number', async () => {
    const table = (await import('../content/strings.en.json')).default as Record<string, { text: string }>;
    for (const a of ACHIEVEMENTS) {
      expect(table[`ach.${a}.name`]?.text, a).toBeTruthy();
      expect(table[`ach.${a}.desc`]?.text, a).toBeTruthy();
    }
    expect(table['ach.QUIET_NIGHT_CLEAN.desc']!.text).toContain(`Night ${QUIET_NIGHT}`);
    expect(Object.keys(table).filter((k) => k.startsWith('ach.')).length).toBe(ACHIEVEMENTS.length * 2);
  });
});

describe('demo cut', () => {
  it('ends when Night 3 is cleared, not before', () => {
    expect(DEMO_LAST_NIGHT).toBe(3);
    expect(NIGHTS_AFTER_DEMO).toBe(NIGHTS.length - 3);
    const s = newRun(2, { night: DEMO_LAST_NIGHT });
    expect(demoOver(s)).toBe(false);
    while (s.phase !== 'nightCleared') {
      expect(demoOver(s)).toBe(false);
      apply(s, s.phase === 'case' ? { type: 'stamp', verdict: isRigged(s) ? 'rigged' : 'fair' } : { type: 'next' });
    }
    expect(demoOver(s)).toBe(true);
    expect(demoOver(newRun(2, { night: DEMO_LAST_NIGHT + 1 }))).toBe(true);
    expect(demoOver(newRun(2, { night: 2 }))).toBe(false);
  });
});
