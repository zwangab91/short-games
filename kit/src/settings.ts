import type { Platform } from './platform';
import { createSave } from './save';
import type { Audio } from './audio';

/**
 * Player settings, one set per game, saved through the platform (localStorage on the web, files on
 * Steam). The pause menu edits them; the game applies the ones only it can (render scale).
 *
 *   const settings = await createSettings(platform, 'house-edge');
 *   applySettings(settings.get(), { audio });          // volumes, text size, reduce flashing
 *   settings.onChange((s) => applySettings(s, { audio }));
 */
export interface Settings {
  /** 0..1 */
  master: number;
  sfx: number;
  music: number;
  fullscreen: boolean;
  renderScale: 1 | 0.75 | 0.5;
  textScale: 1 | 1.25 | 1.5;
  reduceFlashing: boolean;
  language: string;
}

export interface SettingsStore {
  get(): Settings;
  /** Merges, cleans (clamps volumes, refuses unknown values), saves, and tells every listener. */
  set(patch: Partial<Settings>): void;
  onChange(cb: (s: Settings) => void): void;
  /** Resolves when the last change has been written. */
  flush(): Promise<void>;
}

export const RENDER_SCALES: readonly Settings['renderScale'][] = [1, 0.75, 0.5];
export const TEXT_SCALES: readonly Settings['textScale'][] = [1, 1.25, 1.5];

/** The defaults. On a Steam Deck (`deck`), fullscreen and text one step larger: a 7-inch screen at arm's length. */
export function defaultSettings(language = 'en', opts: { deck?: boolean } = {}): Settings {
  const deck = !!opts.deck;
  return { master: 0.8, sfx: 0.8, music: 0.6, fullscreen: deck, renderScale: 1, textScale: deck ? 1.25 : 1, reduceFlashing: false, language };
}

const unit = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback);
const oneOf = <T>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

/** Any object in, a valid Settings out: unknown or broken fields fall back to `base`. */
export function cleanSettings(raw: unknown, base: Settings): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Settings, unknown>>;
  return {
    master: unit(r.master, base.master),
    sfx: unit(r.sfx, base.sfx),
    music: unit(r.music, base.music),
    fullscreen: typeof r.fullscreen === 'boolean' ? r.fullscreen : base.fullscreen,
    renderScale: oneOf(r.renderScale, RENDER_SCALES, base.renderScale),
    textScale: oneOf(r.textScale, TEXT_SCALES, base.textScale),
    reduceFlashing: typeof r.reduceFlashing === 'boolean' ? r.reduceFlashing : base.reduceFlashing,
    language: typeof r.language === 'string' && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/.test(r.language) ? r.language : base.language,
  };
}

/** Slider position (0..1) to gain: squared, which sounds closer to even steps than linear. */
export const volumeCurve = (v: number): number => v * v;

export async function createSettings(platform: Platform, game: string): Promise<SettingsStore> {
  const base = defaultSettings(platform.language || 'en', { deck: platform.deck });
  const store = createSave<Settings>(platform.kv, {
    game: game + '-settings',
    version: 1,
    defaults: () => base,
    validate: (d) => !!d && typeof d === 'object',
  });
  let current = cleanSettings((await store.load()).data, base);
  const listeners: ((s: Settings) => void)[] = [];
  let writing: Promise<void> = Promise.resolve();

  return {
    get: () => ({ ...current }),
    set(patch) {
      const next = cleanSettings({ ...current, ...patch }, current);
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      current = next;
      const snapshot = { ...current };
      writing = writing.then(() => store.save(snapshot)).catch(() => {});
      for (const cb of listeners) cb({ ...current });
    },
    onChange(cb) {
      listeners.push(cb);
    },
    flush: () => writing,
  };
}

/**
 * Applies what the kit can apply by itself: volumes (if given the audio), the text size (root font
 * size and the CSS variable --text-scale, so HUDs written in rem grow), and reduce flashing (the
 * attribute data-reduce-flashing on <html>; the game reads `settings.get().reduceFlashing` for anything
 * it draws). Fullscreen is changed by the pause menu inside the click that asks for it, because browsers
 * refuse it outside a gesture. Render scale is the game's: see createLowRes or renderer.setPixelRatio.
 */
export function applySettings(s: Settings, opts: { audio?: Audio; root?: HTMLElement | null } = {}): void {
  const { audio } = opts;
  if (audio) {
    audio.setVolume('master', volumeCurve(s.master));
    audio.setVolume('sfx', volumeCurve(s.sfx));
    audio.setVolume('ui', volumeCurve(s.sfx));
    audio.setVolume('ambience', volumeCurve(s.sfx));
    audio.setVolume('music', volumeCurve(s.music));
  }
  const root = opts.root === undefined ? globalThis.document?.documentElement : opts.root;
  if (root) {
    root.style.setProperty('--text-scale', String(s.textScale));
    root.style.fontSize = `${100 * s.textScale}%`;
    if (s.reduceFlashing) root.setAttribute('data-reduce-flashing', '');
    else root.removeAttribute('data-reduce-flashing');
  }
}
