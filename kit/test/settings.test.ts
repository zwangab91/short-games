import { describe, expect, it } from 'vitest';
import { cleanSettings, createSettings, defaultSettings, kitStrings, memoryKV, volumeCurve, type Platform } from '../src/index';

function platformWith(kv = memoryKV(), language = 'en'): Platform {
  return {
    kind: 'web', kv, language,
    unlock() {}, submitScore: async () => false, onOverlay() {}, setFullscreen: async () => {}, openStorePage() {}, quit() {},
  };
}

describe('settings', () => {
  it('defaults to fullscreen and larger text on a Steam Deck', async () => {
    const deck = await createSettings({ ...platformWith(), deck: true }, 'demo');
    expect(deck.get()).toMatchObject({ fullscreen: true, textScale: 1.25 });
    expect(defaultSettings('en')).toMatchObject({ fullscreen: false, textScale: 1 });
  });

  it('starts from defaults in the platform language, saves changes, and loads them next time', async () => {
    const kv = memoryKV();
    const a = await createSettings(platformWith(kv, 'zh-cn'), 'demo');
    expect(a.get()).toEqual(defaultSettings('zh-cn'));
    const seen: number[] = [];
    a.onChange((s) => seen.push(s.music));
    a.set({ music: 0.25, textScale: 1.5 });
    a.set({ music: 0.25 }); // no change, no event
    await a.flush();
    expect(seen).toEqual([0.25]);
    const b = await createSettings(platformWith(kv), 'demo');
    expect(b.get().music).toBe(0.25);
    expect(b.get().textScale).toBe(1.5);
    expect(b.get().language).toBe('zh-cn');
    const other = await createSettings(platformWith(kv), 'other-game');
    expect(other.get().music).toBe(defaultSettings().music);
  });

  it('cleans what it is given: clamps volumes, refuses unknown values, keeps the rest', () => {
    const base = defaultSettings();
    expect(cleanSettings({ master: 3, sfx: -1, music: Number.NaN, renderScale: 0.6, textScale: 1.25, fullscreen: 'yes', language: 'EN<script>' }, base)).toEqual({
      ...base, master: 1, sfx: 0, textScale: 1.25,
    });
    expect(cleanSettings(null, base)).toEqual(base);
  });

  it('survives a corrupted save', async () => {
    const kv = memoryKV({ 'demo-settings.save': '{not json' });
    const s = await createSettings(platformWith(kv), 'demo');
    expect(s.get()).toEqual(defaultSettings());
  });

  it('volume curve and kit strings', () => {
    expect(volumeCurve(0.5)).toBe(0.25);
    expect(kitStrings['kit.pause.resume']?.text).toBe('Resume');
    for (const e of Object.values(kitStrings)) expect(['ai-draft', 'owner', 'ai'].includes(e.by) || e.by.startsWith('human:')).toBe(true);
  });
});
