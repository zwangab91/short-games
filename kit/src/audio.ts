import { assetUrl } from './assets';

/**
 * Sound: four buses into one master, sounds from files or made in code, and the browser's
 * "no sound before the first gesture" rule handled once for every game.
 *
 *   const audio = createAudio();                       // unlocks itself on the first click, tap or key
 *   await audio.load({ coin: 'assets/sfx/coin.ogg' }); // Ogg Vorbis; a coin.m4a beside it is used where Ogg cannot play (Safari)
 *   audio.define('blip', 0.08, (t) => Math.sin(2 * Math.PI * 880 * t) * (1 - t / 0.08)); // a sound made in code
 *   audio.play('coin', { bus: 'sfx', volume: 0.8, rate: 1.1, pan: -0.3 });
 *   osc.connect(audio.input('ambience'));             // your own WebAudio nodes
 *
 * One-shot sounds asked for before the first gesture are dropped (they would all play at once
 * later); looping sounds start and become audible once sound is unlocked.
 * `setPaused(true)` suspends the whole graph: for the pause menu and the Steam overlay.
 * Nothing here decides an outcome: sound is driven by rules events, never the other way round.
 */
export type Bus = 'sfx' | 'music' | 'ambience' | 'ui';
export const BUSES: readonly Bus[] = ['sfx', 'music', 'ambience', 'ui'];

export interface PlayOptions {
  bus?: Bus;
  /** Linear gain for this voice, default 1. */
  volume?: number;
  /** Playback rate (pitch and speed), default 1. */
  rate?: number;
  /** -1 left .. 1 right, default 0. */
  pan?: number;
  loop?: boolean;
}

export interface Voice {
  stop(fadeSeconds?: number): void;
  setVolume(v: number, rampSeconds?: number): void;
  readonly ended: Promise<void>;
}

export interface AudioStats {
  state: string;
  unlocked: boolean;
  /** Voices started with play() since creation, and how many are still sounding. */
  started: number;
  playing: number;
  /** Voices started per bus. */
  perBus: Record<Bus, number>;
  /** Ids that play() was asked for but had no sound loaded or defined. */
  missing: string[];
  /** Peak absolute sample on the master output over the last ~20 ms (0 when silent). */
  peak: number;
  /** Current gain of master and each bus. */
  volumes: Record<Bus | 'master', number>;
}

export interface Audio {
  /** For sound synthesised in code. */
  readonly ctx: AudioContext;
  /** Call from the first click or key press; browsers block sound before it. createAudio() also does this by itself. */
  unlock(): Promise<void>;
  /** id -> URL under public/ (e.g. 'assets/sfx/coin.ogg'). Failures are logged and leave that id silent; they never throw. */
  load(manifest: Record<string, string>): Promise<void>;
  /** A sound made in code: `fill(t, i, channel)` returns the sample at time t seconds (frame i). Deterministic if fill is. */
  define(id: string, seconds: number, fill: (t: number, i: number, channel: number) => number, channels?: 1 | 2): void;
  play(id: string, opts?: PlayOptions): Voice;
  /** Connect your own nodes to a bus. */
  input(bus: Bus): AudioNode;
  /** Linear gain, 0..1 (values above 1 amplify). */
  setVolume(bus: Bus | 'master', v: number): void;
  /** Pause menu or Steam overlay open: suspends all sound. */
  setPaused(paused: boolean): void;
  readonly paused: boolean;
  readonly unlocked: boolean;
  /** For tests: what the graph has done. */
  stats(): AudioStats;
}

export interface AudioOptions {
  /** Make the AudioContext. Default: new AudioContext(). */
  context?: () => AudioContext;
  /** Unlock on the first pointer, touch or key event on this target. Default: window. Pass null to unlock by hand. */
  unlockTarget?: EventTarget | null;
  /** Can this browser play the MIME type? Default: an <audio> element's canPlayType. */
  canPlay?: (mime: string) => boolean;
  /** Fetch a URL into bytes. Default: fetch(). */
  fetchBytes?: (url: string) => Promise<ArrayBuffer>;
}

const ALTERNATIVES: Record<string, { mime: string; fallback: string }> = {
  '.ogg': { mime: 'audio/ogg; codecs="vorbis"', fallback: '.m4a' },
};

/** The file to load for this browser: the .m4a copy when Ogg Vorbis cannot play. data: and blob: URLs are used as given. */
export function pickAudioUrl(url: string, canPlay: (mime: string) => boolean): string {
  if (/^(data|blob):/.test(url)) return url;
  const m = url.match(/(\.[a-z0-9]+)(\?.*)?$/i);
  const ext = m?.[1]?.toLowerCase();
  const alt = ext ? ALTERNATIVES[ext] : undefined;
  if (!alt || canPlay(alt.mime)) return url;
  return url.slice(0, m!.index) + alt.fallback + (m![2] ?? '');
}

const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'];

export function createAudio(opts: AudioOptions = {}): Audio {
  const makeContext =
    opts.context ??
    (() => {
      const AC = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ??
        (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) throw new Error('audio: this browser has no Web Audio');
      return new AC({ latencyHint: 'interactive' });
    });
  const canPlay =
    opts.canPlay ??
    ((mime: string) => {
      try {
        return !!globalThis.document?.createElement('audio').canPlayType(mime);
      } catch {
        return false;
      }
    });
  const fetchBytes = opts.fetchBytes ?? (async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.arrayBuffer();
  });

  const ctx = makeContext();
  const master = ctx.createGain();
  master.connect(ctx.destination);
  const buses = {} as Record<Bus, GainNode>;
  for (const b of BUSES) {
    buses[b] = ctx.createGain();
    buses[b].connect(master);
  }
  const buffers = new Map<string, AudioBuffer>();
  const live = new Set<AudioBufferSourceNode>();
  const perBus: Record<Bus, number> = { sfx: 0, music: 0, ambience: 0, ui: 0 };
  const missing = new Set<string>();
  let started = 0;
  let unlocked = false;
  let paused = false;
  // Measures the master output, for tests (stats().peak). Cheap: it only reads when asked.
  let analyser: AnalyserNode | null = null;
  if (typeof ctx.createAnalyser === 'function') {
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    master.connect(analyser);
  }
  let unlocking: Promise<void> | null = null;

  const unlockTarget = opts.unlockTarget === undefined ? (globalThis as { window?: EventTarget }).window : opts.unlockTarget;
  const onGesture = () => void api.unlock();
  const listen = (on: boolean) => {
    for (const e of UNLOCK_EVENTS) {
      if (on) unlockTarget?.addEventListener(e, onGesture, { capture: true, passive: true });
      else unlockTarget?.removeEventListener(e, onGesture, { capture: true });
    }
  };
  listen(true);

  const silent = (): Voice => ({ stop() {}, setVolume() {}, ended: Promise.resolve() });

  const api: Audio = {
    ctx,
    get paused() {
      return paused;
    },
    get unlocked() {
      return unlocked;
    },
    unlock() {
      if (unlocked) return Promise.resolve();
      if (unlocking) return unlocking;
      unlocking = (async () => {
        try {
          // iOS Safari wants a sound started inside the gesture as well as resume().
          const b = ctx.createBuffer(1, 1, ctx.sampleRate);
          const s = ctx.createBufferSource();
          s.buffer = b;
          s.connect(master);
          s.start(0);
        } catch {
          /* not needed elsewhere */
        }
        if (!paused) await ctx.resume();
        unlocked = ctx.state === 'running' || paused;
        if (unlocked) listen(false);
      })().finally(() => {
        unlocking = null;
      });
      return unlocking;
    },
    async load(manifest) {
      await Promise.all(
        Object.entries(manifest).map(async ([id, url]) => {
          const chosen = pickAudioUrl(url, canPlay);
          try {
            const bytes = await fetchBytes(assetUrl(chosen));
            const buffer = await ctx.decodeAudioData(bytes);
            buffers.set(id, buffer);
          } catch (e) {
            console.error(`audio: could not load "${id}" from ${chosen}: ${e instanceof Error ? e.message : String(e)}`);
          }
        }),
      );
    },
    define(id, seconds, fill, channels = 1) {
      const rate = ctx.sampleRate;
      const length = Math.max(1, Math.round(seconds * rate));
      const buffer = ctx.createBuffer(channels, length, rate);
      for (let c = 0; c < channels; c++) {
        const data = buffer.getChannelData(c);
        for (let i = 0; i < length; i++) data[i] = fill(i / rate, i, c);
      }
      buffers.set(id, buffer);
    },
    play(id, o = {}) {
      const buffer = buffers.get(id);
      if (!buffer) {
        if (!missing.has(id)) console.warn(`audio: no sound "${id}" (load or define it first)`);
        missing.add(id);
        return silent();
      }
      const loop = o.loop ?? false;
      if (!loop && (ctx.state !== 'running' || paused)) return silent();
      const bus = o.bus ?? 'sfx';
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = loop;
      src.playbackRate.value = o.rate ?? 1;
      const gain = ctx.createGain();
      gain.gain.value = o.volume ?? 1;
      src.connect(gain);
      let out: AudioNode = gain;
      if (o.pan && typeof ctx.createStereoPanner === 'function') {
        const p = ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, o.pan));
        gain.connect(p);
        out = p;
      }
      out.connect(buses[bus]);
      let resolveEnded: () => void = () => {};
      const ended = new Promise<void>((r) => (resolveEnded = r));
      src.onended = () => {
        live.delete(src);
        try {
          src.disconnect();
          gain.disconnect();
          if (out !== gain) out.disconnect();
        } catch {
          /* already disconnected */
        }
        resolveEnded();
      };
      src.start(0);
      live.add(src);
      started++;
      perBus[bus]++;
      let stopped = false;
      return {
        ended,
        stop(fade = 0) {
          if (stopped) return;
          stopped = true;
          const t = ctx.currentTime;
          if (fade > 0) {
            gain.gain.cancelScheduledValues(t);
            gain.gain.setValueAtTime(gain.gain.value, t);
            gain.gain.linearRampToValueAtTime(0, t + fade);
          }
          try {
            src.stop(t + Math.max(0, fade));
          } catch {
            /* already stopped */
          }
        },
        setVolume(v, ramp = 0) {
          const t = ctx.currentTime;
          gain.gain.cancelScheduledValues(t);
          if (ramp > 0) {
            gain.gain.setValueAtTime(gain.gain.value, t);
            gain.gain.linearRampToValueAtTime(v, t + ramp);
          } else gain.gain.setValueAtTime(v, t);
        },
      };
    },
    input: (bus) => buses[bus],
    setVolume(bus, v) {
      const node = bus === 'master' ? master : buses[bus];
      const g = Math.max(0, v);
      node.gain.cancelScheduledValues(ctx.currentTime);
      node.gain.value = g; // takes effect at once, even while the context is suspended (the pause menu)
    },
    setPaused(p) {
      if (p === paused) return;
      paused = p;
      if (p) void ctx.suspend().catch(() => {});
      else if (unlocked) void ctx.resume().catch(() => {});
    },
    stats() {
      let peak = 0;
      if (analyser) {
        const data = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(data);
        for (const v of data) peak = Math.max(peak, Math.abs(v));
      }
      const volumes = { master: master.gain.value } as Record<Bus | 'master', number>;
      for (const b of BUSES) volumes[b] = buses[b].gain.value;
      return { state: ctx.state, unlocked, started, playing: live.size, perBus: { ...perBus }, missing: [...missing], peak, volumes };
    },
  };
  return api;
}
