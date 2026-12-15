import type { Audio } from '../audio';
import type { Input } from '../input';
import { readPads, type PadButton } from '../input';
import type { Platform } from '../platform';
import { RENDER_SCALES, TEXT_SCALES, applySettings, type Settings, type SettingsStore } from '../settings';
import type { Translate } from '../strings';

/**
 * The pause and settings menu every game mounts. DOM over the canvas, sized in rem so the text-size
 * setting grows it.
 *
 * Opens on Escape, on the pad's Start button, on the round pause button in the top-right corner (the
 * way in on a phone), when the Steam overlay opens, when the page is hidden, and in the desktop build
 * when the window loses focus (Alt+Tab). Fully usable with a
 * mouse alone, a finger alone, a keyboard alone or a gamepad alone (d-pad or left stick to move, A to
 * choose, left and right to change a value, B or Start to resume).
 *
 * While it is open the game must not advance its rules (`onPause(true)`), but it should keep
 * rendering every frame: the Steam overlay only redraws with the window.
 *
 * Labels come from `t` with keys kit.* : build t from both tables,
 * `createStrings({ ...kitStrings, ...gameTable })`, and override any kit.* key in the game's table.
 */
export interface PauseMenuOptions {
  root: HTMLElement;
  t: Translate;
  settings: SettingsStore;
  platform: Platform;
  /** The game stops its rules while paused. */
  onPause(paused: boolean): void;
  /** Game-specific entries, shown under Resume. */
  extra?: { label: string; action(): void }[];
  /** If given: paused with the menu, and the volume settings applied to it. */
  audio?: Audio;
  /** If given: on resume, whatever is still held (the A that chose Resume, a key) is ignored until released. */
  input?: Input<string>;
  /** Show the round pause button. Default true. Without it, touch players have no way in. */
  button?: boolean;
  /** Open when the page is hidden (tab switch, phone locked) or, in the desktop shell, the window loses focus. Default true. */
  pauseOnHide?: boolean;
  /** Gamepad source. Default navigator.getGamepads(). */
  getGamepads?: () => readonly (Gamepad | null)[];
}

export interface PauseMenu {
  open(): void;
  close(): void;
  readonly isOpen: boolean;
  /** For tests: the menu's rows in order, with what each shows, and which one has focus. */
  describe(): { open: boolean; focus: number; items: { id: string; label: string; value: string }[] };
  dispose(): void;
}

const CSS = `
.short-pause{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;background:rgba(6,6,9,.74);font:1rem/1.35 system-ui,-apple-system,'Segoe UI',sans-serif;color:#ece6d6;-webkit-user-select:none;user-select:none}
.short-pause[hidden]{display:none}
.short-pause__panel{box-sizing:border-box;width:min(24rem,92vw);max-height:92vh;overflow:auto;padding:1rem 1.1rem 1.1rem;border-radius:.8rem;background:#17171c;border:1px solid #34343c;box-shadow:0 1rem 3rem rgba(0,0,0,.55);display:flex;flex-direction:column;gap:.4rem}
.short-pause__title{margin:0 0 .4rem;font-size:1.45rem;font-weight:650;letter-spacing:.02em}
.short-pause__heading{margin:.55rem 0 .1rem;font-size:.8rem;font-weight:600;text-transform:uppercase;letter-spacing:.08em;color:#9a9486}
.short-pause__item{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:1rem;width:100%;min-height:2.75rem;padding:.3rem .8rem;border-radius:.5rem;border:2px solid transparent;background:#23232a;color:inherit;font:inherit;text-align:left;cursor:pointer;touch-action:manipulation}
.short-pause__item:hover{background:#2b2b33}
.short-pause__item.is-focus,.short-pause__item:focus-visible{border-color:#e3bd5f;outline:none}
.short-pause__item--primary{background:#3a3222;font-weight:600}
.short-pause__value{color:#e3bd5f;font-variant-numeric:tabular-nums;white-space:nowrap}
.short-pause__item input[type=range]{width:9.5rem;max-width:45vw;accent-color:#e3bd5f;cursor:pointer;margin:0}
.short-pause-button{position:fixed;z-index:999;top:max(.6rem,env(safe-area-inset-top));right:max(.6rem,env(safe-area-inset-right));width:2.75rem;height:2.75rem;padding:0;border-radius:50%;border:1px solid rgba(255,255,255,.22);background:rgba(18,18,24,.55);cursor:pointer;touch-action:manipulation;display:flex;align-items:center;justify-content:center;gap:.28rem}
.short-pause-button span{display:block;width:.28rem;height:1rem;border-radius:.1rem;background:#ece6d6}
.short-pause-button[hidden]{display:none}
@media (max-height:520px) and (min-width:600px){
.short-pause__panel{width:min(46rem,94vw);display:grid;grid-template-columns:1fr 1fr;gap:.4rem .6rem;align-content:start;padding:.8rem 1rem 1rem}
.short-pause__title,.short-pause__heading,.short-pause__item--primary{grid-column:1/-1}
.short-pause__title{margin:0}
.short-pause__heading{margin:.2rem 0 0}
.short-pause__item input[type=range]{width:7rem}
}
`;

type Row =
  | { id: string; kind: 'button'; el: HTMLButtonElement; label: () => string; value: () => string; activate(): void }
  | { id: string; kind: 'toggle' | 'choice'; el: HTMLButtonElement; label: () => string; value: () => string; activate(): void; step(dir: -1 | 1): void }
  | { id: string; kind: 'slider'; el: HTMLLabelElement; input: HTMLInputElement; label: () => string; value: () => string; step(dir: -1 | 1): void };

const REPEAT_DELAY = 0.38;
const REPEAT_EVERY = 0.11;

export function mountPauseMenu(opts: PauseMenuOptions): PauseMenu {
  const { root, t, settings, platform } = opts;
  const doc = root.ownerDocument;
  const win = doc.defaultView as Window;

  if (!doc.getElementById('short-pause-style')) {
    const style = doc.createElement('style');
    style.id = 'short-pause-style';
    style.textContent = CSS;
    doc.head.appendChild(style);
  }

  const overlay = doc.createElement('div');
  overlay.className = 'short-pause';
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  const panel = doc.createElement('div');
  panel.className = 'short-pause__panel';
  overlay.appendChild(panel);

  const pauseButton = doc.createElement('button');
  pauseButton.className = 'short-pause-button';
  pauseButton.type = 'button';
  pauseButton.innerHTML = '<span></span><span></span>';
  pauseButton.hidden = opts.button === false;

  const pct = (v: number) => t('kit.common.percent', { n: Math.round(v * 100) });
  const onOff = (v: boolean) => t(v ? 'kit.common.on' : 'kit.common.off');
  const cycle = <T>(list: readonly T[], cur: T, dir: number): T => list[(list.indexOf(cur) + dir + list.length) % list.length] as T;

  const inBrowser = !(globalThis as { shortShell?: unknown }).shortShell;
  const rows: Row[] = [];
  let title: HTMLHeadingElement;
  let heading: HTMLDivElement;

  function button(id: string, activate: () => void, primary = false): HTMLButtonElement {
    const el = doc.createElement('button');
    el.type = 'button';
    el.className = 'short-pause__item' + (primary ? ' short-pause__item--primary' : '');
    el.dataset.id = id;
    el.innerHTML = '<span class="short-pause__label"></span><span class="short-pause__value"></span>';
    el.addEventListener('click', () => {
      activate();
      refresh();
    });
    panel.appendChild(el);
    return el;
  }

  function build(): void {
    panel.textContent = '';
    rows.length = 0;
    title = doc.createElement('h2');
    title.className = 'short-pause__title';
    panel.appendChild(title);

    const resume = () => menu.close();
    rows.push({ id: 'resume', kind: 'button', el: button('resume', resume, true), label: () => t('kit.pause.resume'), value: () => '', activate: resume });
    (opts.extra ?? []).forEach((x, i) => {
      const id = 'extra-' + i;
      rows.push({ id, kind: 'button', el: button(id, x.action), label: () => x.label, value: () => '', activate: x.action });
    });

    heading = doc.createElement('div');
    heading.className = 'short-pause__heading';
    panel.appendChild(heading);

    const slider = (id: 'master' | 'sfx' | 'music') => {
      const el = doc.createElement('label');
      el.className = 'short-pause__item';
      el.dataset.id = id;
      el.innerHTML = '<span class="short-pause__label"></span><input type="range" min="0" max="100" step="5">';
      const input = el.querySelector('input') as HTMLInputElement;
      input.addEventListener('input', () => settings.set({ [id]: Number(input.value) / 100 } as Partial<Settings>));
      panel.appendChild(el);
      rows.push({
        id, kind: 'slider', el, input,
        label: () => t('kit.settings.' + id),
        value: () => pct(settings.get()[id]),
        step(dir) {
          settings.set({ [id]: Math.round((settings.get()[id] + dir * 0.1) * 20) / 20 } as Partial<Settings>);
        },
      });
    };
    slider('master');
    slider('sfx');
    slider('music');

    const toggle = (id: 'fullscreen' | 'reduceFlashing', apply?: (v: boolean) => void) => {
      const flip = () => {
        const v = !settings.get()[id];
        settings.set({ [id]: v } as Partial<Settings>);
        apply?.(v);
      };
      const el = button(id, flip);
      el.setAttribute('role', 'switch');
      rows.push({ id, kind: 'toggle', el, label: () => t('kit.settings.' + id), value: () => onOff(settings.get()[id]), activate: flip, step: () => flip() });
    };
    // Fullscreen is requested inside the click (or key press) that asks for it: browsers refuse it otherwise.
    // iPhone browsers have no fullscreen for pages, so the row is left out where it cannot work.
    if (!inBrowser || doc.fullscreenEnabled) toggle('fullscreen', (on) => void platform.setFullscreen(on).then(syncFullscreen));

    const choice = <K extends 'renderScale' | 'textScale'>(id: K, list: readonly Settings[K][]) => {
      const go = (dir: -1 | 1) => settings.set({ [id]: cycle(list, settings.get()[id], dir) } as Partial<Settings>);
      const el = button(id, () => go(1));
      rows.push({ id, kind: 'choice', el, label: () => t('kit.settings.' + id), value: () => pct(settings.get()[id]), activate: () => go(1), step: go });
    };
    choice('renderScale', RENDER_SCALES);
    choice('textScale', TEXT_SCALES);
    toggle('reduceFlashing');

    if (platform.kind === 'steam' || platform.desktop) {
      const quit = () => platform.quit();
      rows.push({ id: 'quit', kind: 'button', el: button('quit', quit), label: () => t('kit.pause.quit'), value: () => '', activate: quit });
    }
  }

  function refresh(): void {
    title.textContent = t('kit.pause.title');
    heading.textContent = t('kit.pause.settings');
    overlay.setAttribute('aria-label', t('kit.pause.title'));
    pauseButton.setAttribute('aria-label', t('kit.pause.open'));
    pauseButton.title = t('kit.pause.open');
    rows.forEach((r, i) => {
      (r.el.querySelector('.short-pause__label') as HTMLElement).textContent = r.label();
      if (r.kind === 'slider') {
        const v = String(Math.round(settings.get()[r.id as 'master'] * 100));
        if (r.input.value !== v) r.input.value = v;
        r.input.setAttribute('aria-valuetext', r.value());
      } else {
        (r.el.querySelector('.short-pause__value') as HTMLElement).textContent = r.value();
        if (r.kind === 'toggle') r.el.setAttribute('aria-checked', String(settings.get()[r.id as 'fullscreen']));
      }
      r.el.classList.toggle('is-focus', isOpen && i === focus);
    });
  }

  let isOpen = false;
  let focus = 0;

  function setFocus(i: number, moveDom = true): void {
    focus = (i + rows.length) % rows.length;
    refresh();
    if (moveDom) {
      const row = rows[focus] as Row;
      (row.kind === 'slider' ? row.input : row.el).focus({ preventScroll: true });
    }
  }

  // ---- keyboard: Escape toggles; while open, the game never sees a key (no ghost presses after resume)
  const onKey = (ev: KeyboardEvent) => {
    // Desktop build: F11 and Alt+Enter toggle fullscreen, as players expect on PC (a browser keeps its own F11).
    if (!inBrowser && ev.type === 'keydown' && (ev.code === 'F11' || (ev.code === 'Enter' && ev.altKey))) {
      if (!ev.repeat) {
        const on = !settings.get().fullscreen;
        settings.set({ fullscreen: on });
        void platform.setFullscreen(on);
      }
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    if (ev.code === 'Escape' && ev.type === 'keydown') {
      if (ev.repeat) return;
      if (isOpen) menu.close();
      else menu.open();
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    if (!isOpen) return;
    ev.stopImmediatePropagation();
    if (ev.type !== 'keydown') return;
    const row = rows[focus];
    if (ev.code === 'ArrowDown') { setFocus(focus + 1); ev.preventDefault(); }
    else if (ev.code === 'ArrowUp') { setFocus(focus - 1); ev.preventDefault(); }
    else if ((ev.code === 'ArrowLeft' || ev.code === 'ArrowRight') && row && row.kind !== 'button' && row.kind !== 'slider') {
      row.step(ev.code === 'ArrowLeft' ? -1 : 1);
      ev.preventDefault();
    }
  };
  win.addEventListener('keydown', onKey, true);
  win.addEventListener('keyup', onKey, true);

  // ---- pointer: clicks on the dim area resume; the menu's own rows handle their clicks
  overlay.addEventListener('pointerdown', (e) => {
    if (e.target === overlay) menu.close();
  });
  overlay.addEventListener('focusin', (e) => {
    const i = rows.findIndex((r) => r.el.contains(e.target as Node));
    if (i >= 0 && i !== focus) setFocus(i, false);
  });
  pauseButton.addEventListener('click', () => menu.open());

  // ---- gamepad: its own small loop, because the game's rules (and its input.poll) stop while paused
  const getPads =
    opts.getGamepads ??
    (() => {
      try {
        return (win.navigator.getGamepads?.() ?? []) as readonly (Gamepad | null)[];
      } catch {
        return [];
      }
    });
  let prevPad = new Set<PadButton>();
  let repeatDir = 0;
  let repeatAt = 0;
  let raf = 0;
  function padFrame(now: number): void {
    raf = win.requestAnimationFrame(padFrame);
    const time = now / 1000;
    const { buttons, axes } = readPads(getPads());
    const edge = (b: PadButton) => buttons.has(b) && !prevPad.has(b);
    if (!isOpen) {
      if (edge('start')) menu.open();
    } else if (edge('start') || edge('b')) {
      menu.close();
    } else {
      const row = rows[focus];
      if (edge('a') && row) {
        if (row.kind === 'button' || row.kind === 'toggle' || row.kind === 'choice') {
          row.activate();
          refresh();
        }
      }
      const ly = axes[1] ?? 0;
      const lx = axes[0] ?? 0;
      const vert = buttons.has('down') || ly > 0.5 ? 1 : buttons.has('up') || ly < -0.5 ? -1 : 0;
      const horiz = buttons.has('right') || lx > 0.5 ? 1 : buttons.has('left') || lx < -0.5 ? -1 : 0;
      const dir = vert !== 0 ? vert * 2 : horiz; // ±2 vertical, ±1 horizontal
      if (dir === 0) repeatDir = 0;
      else if (dir !== repeatDir || time >= repeatAt) {
        repeatAt = time + (dir !== repeatDir ? REPEAT_DELAY : REPEAT_EVERY);
        repeatDir = dir;
        if (vert !== 0) setFocus(focus + vert);
        else if (row && row.kind !== 'button') {
          row.step(horiz as -1 | 1);
          refresh();
        }
      }
    }
    prevPad = buttons;
  }
  raf = win.requestAnimationFrame(padFrame);

  // ---- outside events
  const onHide = () => {
    if (doc.visibilityState === 'hidden' && opts.pauseOnHide !== false) menu.open();
  };
  doc.addEventListener('visibilitychange', onHide);
  // A desktop window can lose focus without being hidden (Alt+Tab over a fullscreen game). In a browser
  // a click into the address bar or devtools would do the same, so there only hiding counts.
  const onBlur = () => {
    if (opts.pauseOnHide !== false) menu.open();
  };
  if (!inBrowser) win.addEventListener('blur', onBlur);
  platform.onOverlay((open) => {
    if (open) menu.open();
  });
  // In a browser the document's real state wins: the browser can refuse, and Escape or F11 can leave
  // fullscreen behind the menu's back. The desktop shell owns its window, so its setting is applied as is.
  function syncFullscreen(): void {
    if (!inBrowser) return;
    const on = !!doc.fullscreenElement;
    if (settings.get().fullscreen !== on) settings.set({ fullscreen: on });
  }
  const onFullscreenChange = () => syncFullscreen();
  doc.addEventListener('fullscreenchange', onFullscreenChange);
  if (inBrowser) syncFullscreen(); // a browser cannot start in fullscreen without a gesture
  else if (settings.get().fullscreen) void platform.setFullscreen(true);

  settings.onChange((s) => {
    applySettings(s, { audio: opts.audio, root: doc.documentElement });
    refresh();
  });
  applySettings(settings.get(), { audio: opts.audio, root: doc.documentElement });

  build();
  root.appendChild(overlay);
  root.appendChild(pauseButton);
  refresh();

  const menu: PauseMenu = {
    get isOpen() {
      return isOpen;
    },
    open() {
      if (isOpen) return;
      isOpen = true;
      overlay.hidden = false;
      pauseButton.hidden = true;
      opts.audio?.setPaused(true);
      opts.onPause(true);
      setFocus(0);
    },
    close() {
      if (!isOpen) return;
      isOpen = false;
      overlay.hidden = true;
      pauseButton.hidden = opts.button === false;
      const active = doc.activeElement as HTMLElement | null;
      if (active && overlay.contains(active)) active.blur();
      opts.input?.suppress();
      opts.audio?.setPaused(false);
      opts.onPause(false);
      refresh();
    },
    describe() {
      return { open: isOpen, focus, items: rows.map((r) => ({ id: r.id, label: r.label(), value: r.value() })) };
    },
    dispose() {
      win.cancelAnimationFrame(raf);
      win.removeEventListener('keydown', onKey, true);
      win.removeEventListener('keyup', onKey, true);
      doc.removeEventListener('visibilitychange', onHide);
      win.removeEventListener('blur', onBlur);
      doc.removeEventListener('fullscreenchange', onFullscreenChange);
      overlay.remove();
      pauseButton.remove();
    },
  };
  return menu;
}
