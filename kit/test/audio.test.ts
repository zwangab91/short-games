import { describe, expect, it, vi } from 'vitest';
import { createAudio, pickAudioUrl } from '../src/index';

/* A small stand-in for the Web Audio graph: enough to check routing, gains and voice lifetimes in Node. */
class Param {
  constructor(public value = 1) {}
  setValueAtTime(v: number) { this.value = v; }
  linearRampToValueAtTime(v: number) { this.value = v; }
  cancelScheduledValues() {}
}
class Node {
  out: Node[] = [];
  constructor(public kind: string) {}
  connect(n: Node) { this.out.push(n); return n; }
  disconnect() { this.out = []; }
}
class Gain extends Node { gain = new Param(1); constructor() { super('gain'); } }
class Panner extends Node { pan = new Param(0); constructor() { super('pan'); } }
class Source extends Node {
  buffer: unknown = null; loop = false; playbackRate = new Param(1); onended: (() => void) | null = null;
  startedAt = -1; stopAt = -1;
  constructor(private ctx: FakeCtx) { super('source'); ctx.sources.push(this); }
  start(t: number) { this.startedAt = t; }
  stop(t: number) { this.stopAt = t; }
  finish() { this.onended?.(); }
}
class FakeCtx {
  state: 'suspended' | 'running' = 'suspended';
  currentTime = 0;
  sampleRate = 8000;
  destination = new Node('destination');
  sources: Source[] = [];
  decoded: unknown[] = [];
  createGain() { return new Gain(); }
  createStereoPanner() { return new Panner(); }
  createBufferSource() { return new Source(this); }
  createBuffer(channels: number, length: number, rate: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { numberOfChannels: channels, length, sampleRate: rate, getChannelData: (c: number) => data[c] };
  }
  async decodeAudioData(bytes: ArrayBuffer) { const b = { decodedFrom: bytes.byteLength }; this.decoded.push(b); return b; }
  async resume() { this.state = 'running'; }
  async suspend() { this.state = 'suspended'; }
}

/** Follows connections from a node to the destination and returns the kinds along the way. */
function route(n: Node): string[] {
  const path = [n.kind];
  let cur = n;
  while (cur.out.length) {
    cur = cur.out[0] as Node;
    path.push(cur.kind);
  }
  return path;
}

function setup(canPlayOgg = true) {
  const ctx = new FakeCtx();
  const gestures = new EventTarget();
  const fetched: string[] = [];
  const audio = createAudio({
    context: () => ctx as unknown as AudioContext,
    unlockTarget: gestures,
    canPlay: (mime) => (mime.includes('ogg') ? canPlayOgg : true),
    fetchBytes: async (url) => {
      fetched.push(url);
      if (url.includes('missing')) throw new Error('HTTP 404');
      return new ArrayBuffer(url.length);
    },
  });
  return { ctx, gestures, fetched, audio };
}

describe('audio', () => {
  it('picks the .m4a copy only where Ogg cannot play', () => {
    expect(pickAudioUrl('assets/sfx/coin.ogg', () => true)).toBe('assets/sfx/coin.ogg');
    expect(pickAudioUrl('assets/sfx/coin.ogg', () => false)).toBe('assets/sfx/coin.m4a');
    expect(pickAudioUrl('assets/a.OGG?v=2', () => false)).toBe('assets/a.m4a?v=2');
    expect(pickAudioUrl('assets/a.wav', () => false)).toBe('assets/a.wav');
    expect(pickAudioUrl('data:audio/ogg;base64,AA', () => false)).toBe('data:audio/ogg;base64,AA');
  });

  it('unlocks on the first gesture, once', async () => {
    const { ctx, gestures, audio } = setup();
    expect(audio.unlocked).toBe(false);
    gestures.dispatchEvent(new Event('pointerdown'));
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(ctx.state).toBe('running');
    expect(audio.unlocked).toBe(true);
    const n = ctx.sources.length;
    gestures.dispatchEvent(new Event('keydown'));
    await new Promise((r) => setTimeout(r, 0));
    expect(ctx.sources.length).toBe(n); // listeners removed after unlocking
  });

  it('drops one-shots before unlock but starts loops; routes voices through their bus to master', async () => {
    const { ctx, audio } = setup();
    audio.define('blip', 0.01, (t) => Math.sin(t * 1000));
    const before = audio.play('blip');
    await before.ended;
    expect(audio.stats().started).toBe(0);
    audio.play('blip', { loop: true, bus: 'ambience' });
    expect(audio.stats().perBus.ambience).toBe(1);
    await audio.unlock();
    audio.play('blip', { bus: 'ui', volume: 0.5, rate: 2, pan: -2 });
    const src = ctx.sources[ctx.sources.length - 1] as Source;
    expect(src.playbackRate.value).toBe(2);
    expect(route(src)).toEqual(['source', 'gain', 'pan', 'gain', 'gain', 'destination']);
    expect((src.out[0] as Gain).gain.value).toBe(0.5);
    expect(((src.out[0] as Gain).out[0] as Panner).pan.value).toBe(-1);
    expect(audio.input('ui')).toBe(((src.out[0] as Gain).out[0] as Panner).out[0]);
    const s = audio.stats();
    expect(s.started).toBe(2);
    expect(s.playing).toBe(2);
    expect(s.perBus).toEqual({ sfx: 0, music: 0, ambience: 1, ui: 1 });
  });

  it('a voice ends, fades and changes volume', async () => {
    const { ctx, audio } = setup();
    await audio.unlock();
    audio.define('tone', 0.02, () => 0.5);
    const v = audio.play('tone');
    const src = ctx.sources[ctx.sources.length - 1] as Source;
    v.setVolume(0.25, 0.1);
    expect((src.out[0] as Gain).gain.value).toBe(0.25);
    ctx.currentTime = 3;
    v.stop(0.5);
    expect(src.stopAt).toBe(3.5);
    src.finish();
    await v.ended;
    expect(audio.stats().playing).toBe(0);
  });

  it('define() fills a buffer from a function, deterministically', async () => {
    const { ctx, audio } = setup();
    await audio.unlock();
    audio.define('ramp', 0.001, (_t, i) => i / 8, 2);
    audio.play('ramp');
    const buf = (ctx.sources[ctx.sources.length - 1] as Source).buffer as { length: number; getChannelData(c: number): Float32Array };
    expect(buf.length).toBe(8);
    expect(Array.from(buf.getChannelData(1))).toEqual([0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]);
  });

  it('load() decodes each file, uses the .m4a copy where needed, and logs failures without throwing', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { ctx, fetched, audio } = setup(false);
    (globalThis as { __shortAssets?: Record<string, string> }).__shortAssets = { 'assets/b.m4a': 'data:audio/mp4;base64,AAAA' };
    await audio.load({ a: 'assets/a.ogg', b: 'assets/b.ogg', gone: 'assets/missing.ogg' });
    delete (globalThis as { __shortAssets?: unknown }).__shortAssets;
    expect(fetched.sort()).toEqual(['assets/a.m4a', 'assets/missing.m4a', 'data:audio/mp4;base64,AAAA']);
    expect(ctx.decoded.length).toBe(2);
    expect(err).toHaveBeenCalledTimes(1);
    await audio.unlock();
    audio.play('gone');
    audio.play('gone');
    expect(audio.stats().missing).toEqual(['gone']);
    expect(warn).toHaveBeenCalledTimes(1);
    err.mockRestore();
    warn.mockRestore();
  });

  it('pausing suspends the graph and unpausing resumes it; bus volumes', async () => {
    const { ctx, audio } = setup();
    await audio.unlock();
    audio.setPaused(true);
    await Promise.resolve();
    expect(ctx.state).toBe('suspended');
    expect(audio.paused).toBe(true);
    audio.define('x', 0.01, () => 0);
    audio.play('x');
    expect(audio.stats().started).toBe(0); // one-shots are not queued while paused
    audio.setPaused(false);
    await Promise.resolve();
    expect(ctx.state).toBe('running');
    audio.setVolume('music', 0.3);
    audio.setVolume('master', -1);
    expect((audio.input('music') as unknown as Gain).gain.value).toBe(0.3);
    expect(((audio.input('music') as unknown as Gain).out[0] as Gain).gain.value).toBe(0);
  });
});
