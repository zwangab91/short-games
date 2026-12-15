import { describe, expect, it } from 'vitest';
import { makeRng } from '@short/kit';
import { newGame, update } from '../src/game';

describe('template rules', () => {
  it('is a pure function of seed and step count', () => {
    const a = newGame(makeRng(7));
    const b = newGame(makeRng(7));
    for (let i = 0; i < 600; i++) update(a, 1 / 60);
    for (let i = 0; i < 600; i++) update(b, 1 / 60);
    expect(a).toEqual(b);
    expect(a.step).toBe(600);
    expect(a.angle).toBeCloseTo(a.speed * 10, 9);
    expect(newGame(makeRng(8)).speed).not.toBe(a.speed);
  });

  it('reads input only through the Actions object', () => {
    const a = newGame(makeRng(7));
    const events = [];
    for (let i = 0; i < 60; i++) events.push(...update(a, 1 / 60, { spin: true, tap: i === 0, tilt: 1 }));
    expect(events).toEqual([{ type: 'tap', count: 1 }]);
    expect(a.angle).toBeCloseTo(a.speed * 3, 9);
    expect(a.boosted).toBeCloseTo(1, 9);
    expect(a.taps).toBe(1);
    expect(a.tilt).toBeGreaterThan(0.5);
  });
});
