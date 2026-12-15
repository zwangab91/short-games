import { describe, expect, it } from 'vitest';
import { createInput, createLowRes, createReelPlayer, lowResHeight, lowResWidth, makeInputLog, selectReel, type Reel } from '../src/index';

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

  it('follows the render scale, never draws more lines than the window has, and keeps a size object', () => {
    const renderer = { domElement: { style: {} }, setPixelRatio() {}, setSize() {}, render() {} };
    const low = createLowRes(renderer as never, 540);
    low.setSize(1280, 720);
    expect(low.size).toEqual({ width: 960, height: 540 });
    low.setRenderScale(0.5);
    expect(low.size).toEqual({ width: 480, height: 270 });
    low.setSize(400, 300); // a window shorter than 540 lines at scale 1 clamps; at 0.5 it is 270 already
    expect([low.width, low.height]).toEqual([360, 270]);
    low.setRenderScale(1);
    expect([low.width, low.height]).toEqual([400, 300]);
    expect(lowResHeight(200, 0.5, 1000)).toBe(120); // not below 120 lines
    expect(lowResHeight(100, 0.5, 1000)).toBe(100); // nor above the internal height
    expect(lowResHeight(540, 0.75, 1000)).toBe(405);
  });

  it('draws through a post pass: scene into the target at the internal size, then post.draw onto the canvas', () => {
    const calls: unknown[] = [];
    const target = { setSize: (w: number, h: number) => calls.push(['target', w, h]) };
    const renderer = {
      domElement: { style: {} },
      setPixelRatio() {},
      setSize: (w: number, h: number) => calls.push(['size', w, h]),
      setRenderTarget: (t: unknown) => calls.push(['into', t === target ? 'target' : t]),
      render: () => calls.push(['render']),
    };
    const low = createLowRes(renderer as never, 270, { post: { target: target as never, draw: () => calls.push(['post']) } });
    low.setSize(1280, 800);
    low.render({} as never, {} as never);
    expect(calls).toEqual([['size', 432, 270], ['target', 432, 270], ['into', 'target'], ['render'], ['into', null], ['post']]);
  });
});
