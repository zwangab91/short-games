import { afterEach, describe, expect, it } from 'vitest';
import { assetUrl } from '../src/index';

describe('assetUrl', () => {
  afterEach(() => {
    delete (globalThis as { __shortAssets?: unknown }).__shortAssets;
  });

  it('returns the path unchanged in a normal build', () => {
    expect(assetUrl('assets/a.ogg')).toBe('assets/a.ogg');
    expect(assetUrl('./assets/a.ogg')).toBe('./assets/a.ogg');
  });

  it('returns the inlined data: URL in a one-file demo', () => {
    (globalThis as { __shortAssets?: Record<string, string> }).__shortAssets = { 'assets/a.ogg': 'data:audio/ogg;base64,AA==' };
    expect(assetUrl('assets/a.ogg')).toBe('data:audio/ogg;base64,AA==');
    expect(assetUrl('./assets/a.ogg')).toBe('data:audio/ogg;base64,AA==');
    expect(assetUrl('/assets/a.ogg')).toBe('data:audio/ogg;base64,AA==');
    expect(assetUrl('assets/b.ogg')).toBe('assets/b.ogg');
  });
});
