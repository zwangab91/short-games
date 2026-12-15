import { describe, expect, it } from 'vitest';
import { createInput, createLowRes, createReelPlayer, lowResWidth, makeInputLog, selectReel, type Reel } from '../src/index';

describe('reels', () => {
  const reels: Record<string, Reel> = { intro: { seed: 3, frames: 10, fps: 30 } };

  it('selects the reel named in the URL and refuses unknown names', () => {
    expect(selectReel(reels, '?test=1&reel=intro')?.reel.seed).toBe(3);
    expect(selectReel(reels, '?test=1')).toBeNull();
    expect(() => selectReel(reels, '?reel=outro')).toThrow(/no reel "outro".*intro/);
  });

  it('advances the game by hz / fps steps per frame, forward only', async () => {
    let advanced = 0;
    let drawn = 0;
    const p = createReelPlayer({ name: 'intro', reel: reels.intro as Reel, hz: 60, advance: (n) => (advanced += n), draw: () => drawn++, present: async () => {} });
    expect(p.info).toEqual({ name: 'intro', frames: 10, fps: 30, width: 1280, height: 720, hud: false });
    await p.frame(0);
    await p.frame(1);
    await p.frame(5);
    expect(advanced).toBe(10);
    expect(drawn).toBe(3);
    await expect(p.frame(2)).rejects.toThrow(/forward/);
  });
});

describe('makeInputLog', () => {
  it('replays through input.play exactly like a recording', () => {
    const canvas = Object.assign(new EventTarget(), { style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) }) as unknown as HTMLCanvasElement;
    const input = createInput(canvas, { go: { keys: ['Space'] }, aim: { keys: ['KeyA'] } }, 1 / 60, { keyTarget: new EventTarget(), pointerTarget: new EventTarget(), getGamepads: () => [] });
    const log = makeInputLog(['aim', 'go', 'nope'], 1 / 60, 6, (i) => ({ down: i >= 2 && i < 4 ? ['go', 'nope'] : [], pointer: i === 5 ? { nx: 0.5, ny: -0.5 } : undefined, axes: [i === 5 ? 1 : 0, 0, 0, 0] }));
    expect(log.frames.filter((f) => f === 0).length).toBe(2);
    input.play(log);
    const seen: unknown[] = [];
    for (let i = 0; i < 6; i++) {
      input.poll();
      seen.push([input.down('go'), input.pressed('go'), input.released('go'), input.pointer.active, input.axis('lx')]);
    }
    expect(seen).toEqual([
      [false, false, false, false, 0],
      [false, false, false, false, 0],
      [true, true, false, false, 0],
      [true, false, false, false, 0],
      [false, false, true, false, 0],
      [false, false, false, true, 1],
    ]);
    expect(input.pointer.nx).toBe(0.5);
  });
});

describe('createLowRes', () => {
  it('sets the drawing buffer to the internal height at the display shape, and leaves CSS alone', () => {
    const calls: unknown[] = [];
    const renderer = {
      domElement: { style: {} as Record<string, string> },
      setPixelRatio: (r: number) => calls.push(['ratio', r]),
      setSize: (w: number, h: number, css: boolean) => calls.push(['size', w, h, css]),
      render: () => calls.push(['render']),
    };
    const low = createLowRes(renderer as never, 270);
    expect(renderer.domElement.style.imageRendering).toBe('pixelated');
    low.setSize(1280, 800);
    expect([low.width, low.height]).toEqual([432, 270]);
    low.setInternalHeight(180);
    expect([low.width, low.height]).toEqual([288, 180]);
    low.render({} as never, {} as never);
    expect(calls).toEqual([['ratio', 1], ['size', 432, 270, false], ['ratio', 1], ['size', 288, 180, false], ['render']]);
    expect(lowResWidth(240, 0, 0)).toBe(240);
  });
});
