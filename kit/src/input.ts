/**
 * Input: keyboard, mouse, gamepad and touch, read once per fixed step.
 *
 * The rules never see devices. Each fixed step the game calls `poll()`, which freezes what every
 * action is doing for that step; `down`, `pressed`, `released`, `held`, `pointer` and `axis` then
 * answer from that frozen state. Because of that, a recording of the frozen states replays to the
 * identical game (`record()`, `stop()`, `play()`), which is how reels and replay tests work.
 *
 * Touch is a first-class device (House Edge's browser demo must play on phones): a finger resting
 * on the canvas holds every action bound with `touch: true`, and `held()` counts while it rests.
 * Nothing here depends on hover, a right button or a keyboard. The canvas gets
 * `touch-action: none` so the page does not scroll or zoom under a finger.
 *
 * A press shorter than one step (a quick tap between two polls) is not lost: it counts as down
 * for exactly one step.
 */

export type PadButton =
  | 'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'lt' | 'rt' | 'back' | 'start' | 'ls' | 'rs' | 'up' | 'down' | 'left' | 'right';

/** keys are KeyboardEvent.code values ('Space', 'KeyF', 'ArrowLeft'); mouse 0 left, 1 middle, 2 right. */
export interface Binding {
  keys?: string[];
  mouse?: (0 | 1 | 2)[];
  pad?: PadButton[];
  /** Down while any finger (or pen) touches the canvas. */
  touch?: boolean;
}
export type Bindings<A extends string> = Record<A, Binding>;
export type Device = 'keyboard' | 'mouse' | 'gamepad' | 'touch';
export type AxisName = 'lx' | 'ly' | 'rx' | 'ry';

/** A recording: plain JSON, safe to store in a reel file. */
export interface InputLog {
  stepSeconds: number;
  /** One entry per step. Treat as opaque. */
  frames: unknown[];
  /** Action names, in the order the frames refer to them. */
  actions?: string[];
  /** What was already held when recording began, so a replay starts from the same place. */
  start?: { down: number[]; heldSteps: number[] };
}

export interface Pointer {
  /** CSS pixels from the canvas's top-left corner (can go outside the canvas while a button or finger is held). */
  x: number;
  y: number;
  /** -1..1 across the canvas, y up: ready for THREE.Raycaster.setFromCamera. */
  nx: number;
  ny: number;
  /** False until a mouse or finger has been over the canvas. */
  active: boolean;
}

export interface Input<A extends string> {
  /** Call once at the start of every fixed step. Freezes what the rules read during that step. */
  poll(): void;
  down(a: A): boolean;
  /** Went down this step. */
  pressed(a: A): boolean;
  /** Went up this step. */
  released(a: A): boolean;
  /** Seconds the action has been held, counted in steps (not wall-clock), including this one. 0 when up. */
  held(a: A): number;
  /** Pointer as of the last poll. */
  readonly pointer: Readonly<Pointer>;
  /** Stick axes after a 0.15 dead zone, -1..1, as the Gamepad API reports them (right and down are positive). */
  axis(name: AxisName): number;
  /** Device used most recently: drives which button prompts the HUD shows. Live, not part of a recording. */
  readonly device: Device;
  /** Fingers on the canvas right now (live). */
  readonly fingers: number;
  /** True while a log is being replayed. */
  readonly replaying: boolean;
  /** Start recording per-step input from the next poll. */
  record(): void;
  /** Stop recording and return the log. */
  stop(): InputLog;
  /** Replay a log instead of live devices, one frame per poll; live devices take over again after its last frame. */
  play(log: InputLog): void;
  /**
   * Ignore everything held right now until it is released: call when gameplay resumes after a menu, so the
   * A or Enter that chose "Resume" (or a key held while the menu was open) does not reach the game.
   * The pause menu calls it for you when given the input.
   */
  suppress(): void;
  rebind(a: A, b: Binding): void;
  dispose(): void;
}

export interface InputOptions {
  /** Where keyboard events are heard. Default: window. */
  keyTarget?: EventTarget;
  /** Where pointer releases outside the canvas are heard. Default: window. */
  pointerTarget?: EventTarget;
  /** Gamepad source. Default: navigator.getGamepads(). */
  getGamepads?: () => readonly (Gamepad | null)[];
}

// Standard Gamepad mapping (https://w3c.github.io/gamepad/#remapping).
const PAD_INDEX: Record<PadButton, number> = {
  a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, ls: 10, rs: 11, up: 12, down: 13, left: 14, right: 15,
};
const AXES: AxisName[] = ['lx', 'ly', 'rx', 'ry'];
export const DEAD_ZONE = 0.15;
const MOUSE_BIT = [1, 4, 2]; // button 0 left -> buttons bit 1, 1 middle -> 4, 2 right -> 2

/** Applies the stick dead zone and rescales so the output still reaches ±1. */
export function deadZone(v: number, zone = DEAD_ZONE): number {
  const m = Math.abs(v);
  if (!(m > zone)) return 0;
  return Math.sign(v) * Math.min(1, (m - zone) / (1 - zone));
}

/** Gamepad buttons pressed on any connected pad, and the strongest stick values. */
export function readPads(pads: readonly (Gamepad | null)[] | null | undefined): { buttons: Set<PadButton>; axes: number[] } {
  const buttons = new Set<PadButton>();
  const axes = [0, 0, 0, 0];
  for (const pad of pads ?? []) {
    if (!pad || pad.connected === false) continue;
    for (const [name, i] of Object.entries(PAD_INDEX) as [PadButton, number][]) {
      const b = pad.buttons[i];
      if (!b) continue;
      const on = name === 'lt' || name === 'rt' ? b.value > 0.5 || (b.pressed && b.value === 0) : b.pressed || b.value > 0.5;
      if (on) buttons.add(name);
    }
    for (let i = 0; i < 4; i++) {
      const v = deadZone(pad.axes[i] ?? 0);
      if (Math.abs(v) > Math.abs(axes[i] as number)) axes[i] = v;
    }
  }
  return { buttons, axes };
}

type Frame = [down: number[], x: number, y: number, nx: number, ny: number, active: 0 | 1, lx: number, ly: number, rx: number, ry: number];

const isTyping = (t: EventTarget | null): boolean => {
  const el = t as (HTMLElement & { isContentEditable?: boolean }) | null;
  if (!el || typeof el.tagName !== 'string') return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || !!el.isContentEditable;
};

export function createInput<A extends string>(
  canvas: HTMLCanvasElement,
  bindings: Bindings<A>,
  stepSeconds: number,
  opts: InputOptions = {},
): Input<A> {
  const actions = Object.keys(bindings) as A[];
  const index = new Map<A, number>(actions.map((a, i) => [a, i]));
  const binds: Binding[] = actions.map((a) => ({ ...bindings[a] }));
  const n = actions.length;

  // ---- live device state, written by event handlers between polls
  const keys = new Set<string>();
  const keysLatched = new Set<string>(); // went down since the last poll (catches taps shorter than a step)
  let mouseButtons = 0; // bitmask as in PointerEvent.buttons
  let mouseLatched = 0;
  let mouseCaptured = false;
  const touches = new Map<number, { x: number; y: number }>();
  const padSuppressed = new Set<PadButton>();
  let touchLatched = false;
  let primaryTouch: number | null = null;
  const live: Pointer = { x: 0, y: 0, nx: 0, ny: 0, active: false };
  let device: Device = 'keyboard';

  // ---- frozen per-step state, read by the rules
  let cur = new Uint8Array(n);
  let prev = new Uint8Array(n);
  const heldSteps = new Uint32Array(n);
  const pointer: Pointer = { x: 0, y: 0, nx: 0, ny: 0, active: false };
  const axes = [0, 0, 0, 0];

  // ---- recording and replay
  let recording: { frames: (Frame | 0)[]; start: InputLog['start']; last: string } | null = null;
  let replay: { frames: unknown[]; pos: number; map: number[]; last: Frame | null } | null = null;

  const keyTarget: EventTarget | undefined = opts.keyTarget ?? (globalThis as { window?: EventTarget }).window;
  const pointerTarget: EventTarget | undefined = opts.pointerTarget ?? (globalThis as { window?: EventTarget }).window;
  const getPads =
    opts.getGamepads ??
    (() => {
      try {
        return (globalThis.navigator?.getGamepads?.() ?? []) as readonly (Gamepad | null)[];
      } catch {
        return [];
      }
    });

  const boundKeys = (): Set<string> => new Set(binds.flatMap((b) => b.keys ?? []));
  let keySet = boundKeys();

  function setPointerFrom(e: PointerEvent): void {
    const r = canvas.getBoundingClientRect();
    const w = r.width || 1;
    const h = r.height || 1;
    live.x = e.clientX - r.left;
    live.y = e.clientY - r.top;
    live.nx = (live.x / w) * 2 - 1;
    live.ny = 1 - (live.y / h) * 2;
    live.active = true;
  }

  const isFinger = (e: PointerEvent) => e.pointerType === 'touch' || e.pointerType === 'pen';

  const onKeyDown = (ev: Event) => {
    const e = ev as KeyboardEvent;
    if (isTyping(e.target)) return;
    device = 'keyboard';
    if (!e.repeat) {
      keys.add(e.code);
      keysLatched.add(e.code);
    }
    if (keySet.has(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault?.();
  };
  const onKeyUp = (ev: Event) => {
    keys.delete((ev as KeyboardEvent).code);
  };
  const onPointerDown = (ev: Event) => {
    const e = ev as PointerEvent;
    if (isFinger(e)) {
      device = 'touch';
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (primaryTouch === null || e.isPrimary) primaryTouch = e.pointerId;
      if (primaryTouch === e.pointerId) setPointerFrom(e);
      touchLatched = true;
    } else {
      setPointerFrom(e);
      device = 'mouse';
      mouseCaptured = true;
      const bit = MOUSE_BIT[e.button] ?? 0;
      mouseButtons = (e.buttons ?? 0) | bit;
      mouseLatched |= bit;
    }
    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      /* synthetic events have no active pointer to capture */
    }
    e.preventDefault?.(); // no text selection, no emulated mouse events after a touch
  };
  const onPointerMove = (ev: Event) => {
    const e = ev as PointerEvent;
    if (isFinger(e)) {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (e.pointerId === primaryTouch) setPointerFrom(e);
      return;
    }
    if (e.currentTarget === canvas || mouseCaptured) {
      setPointerFrom(e);
      if (e.movementX || e.movementY || e.currentTarget === canvas) device = 'mouse';
    }
    if (mouseCaptured) {
      mouseButtons = e.buttons ?? mouseButtons;
      mouseLatched |= mouseButtons;
    }
  };
  const onPointerUp = (ev: Event) => {
    const e = ev as PointerEvent;
    if (isFinger(e)) {
      if (!touches.has(e.pointerId)) return;
      touches.delete(e.pointerId);
      if (e.pointerId === primaryTouch) primaryTouch = touches.size ? (touches.keys().next().value as number) : null;
      return;
    }
    if (!mouseCaptured) return;
    mouseButtons = (e.buttons ?? 0) & ~(MOUSE_BIT[e.button] ?? 0);
    if (!mouseButtons) mouseCaptured = false;
  };
  const onCancel = (ev: Event) => {
    const e = ev as PointerEvent;
    if (isFinger(e)) {
      touches.delete(e.pointerId);
      if (e.pointerId === primaryTouch) primaryTouch = touches.size ? (touches.keys().next().value as number) : null;
    } else {
      mouseButtons = 0;
      mouseCaptured = false;
    }
  };
  const onBlur = () => {
    keys.clear();
    mouseButtons = 0;
    mouseCaptured = false;
    touches.clear();
    primaryTouch = null;
  };
  const onContextMenu = (e: Event) => e.preventDefault();

  const style = (canvas as { style?: CSSStyleDeclaration }).style;
  if (style) {
    style.touchAction = 'none';
    style.userSelect = 'none';
    (style as unknown as Record<string, string>).webkitUserSelect = 'none';
    (style as unknown as Record<string, string>).webkitTouchCallout = 'none';
  }
  keyTarget?.addEventListener('keydown', onKeyDown);
  keyTarget?.addEventListener('keyup', onKeyUp);
  keyTarget?.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('lostpointercapture', onPointerUp);
  canvas.addEventListener('contextmenu', onContextMenu);
  pointerTarget?.addEventListener('pointermove', onPointerMove);
  pointerTarget?.addEventListener('pointerup', onPointerUp);

  /** Reads live devices into a frame and clears the latches. */
  function sampleLive(): Frame {
    const pads = readPads(getPads());
    for (const b of padSuppressed) {
      if (pads.buttons.has(b)) pads.buttons.delete(b);
      else padSuppressed.delete(b);
    }
    if (pads.buttons.size || pads.axes.some((v) => v !== 0)) device = 'gamepad';
    const down: number[] = [];
    const mouse = mouseButtons | mouseLatched;
    const finger = touches.size > 0 || touchLatched;
    for (let i = 0; i < n; i++) {
      const b = binds[i] as Binding;
      const on =
        (b.keys?.some((k) => keys.has(k) || keysLatched.has(k)) ?? false) ||
        (b.mouse?.some((m) => (mouse & (MOUSE_BIT[m] ?? 0)) !== 0) ?? false) ||
        (b.pad?.some((p) => pads.buttons.has(p)) ?? false) ||
        (b.touch === true && finger);
      if (on) down.push(i);
    }
    keysLatched.clear();
    mouseLatched = 0;
    touchLatched = false;
    return [down, live.x, live.y, live.nx, live.ny, live.active ? 1 : 0, pads.axes[0] ?? 0, pads.axes[1] ?? 0, pads.axes[2] ?? 0, pads.axes[3] ?? 0];
  }

  function nextReplayFrame(): Frame | null {
    if (!replay) return null;
    if (replay.pos >= replay.frames.length) {
      replay = null;
      keysLatched.clear();
      mouseLatched = 0;
      touchLatched = false;
      return null;
    }
    const raw = replay.frames[replay.pos++];
    if (raw === 0) return replay.last;
    const f = (raw as Frame).slice() as Frame;
    f[0] = (f[0] as number[]).map((i) => replay!.map[i] ?? -1).filter((i) => i >= 0);
    replay.last = f;
    return f;
  }

  function apply(f: Frame): void {
    const t = prev;
    prev = cur;
    cur = t;
    cur.fill(0);
    for (const i of f[0]) cur[i] = 1;
    for (let i = 0; i < n; i++) heldSteps[i] = cur[i] ? (heldSteps[i] as number) + 1 : 0;
    pointer.x = f[1];
    pointer.y = f[2];
    pointer.nx = f[3];
    pointer.ny = f[4];
    pointer.active = f[5] === 1;
    for (let i = 0; i < 4; i++) axes[i] = f[6 + i] as number;
  }

  const idx = (a: A): number => {
    const i = index.get(a);
    if (i === undefined) throw new Error(`input: no binding for action "${a}"`);
    return i;
  };

  return {
    poll() {
      const f = nextReplayFrame() ?? sampleLive();
      apply(f);
      if (recording) {
        const key = JSON.stringify(f);
        recording.frames.push(key === recording.last ? 0 : f);
        recording.last = key;
      }
    },
    down: (a) => cur[idx(a)] === 1,
    pressed: (a) => cur[idx(a)] === 1 && prev[idx(a)] === 0,
    released: (a) => cur[idx(a)] === 0 && prev[idx(a)] === 1,
    held: (a) => (heldSteps[idx(a)] as number) * stepSeconds,
    pointer,
    axis: (name) => axes[AXES.indexOf(name)] ?? 0,
    get device() {
      return device;
    },
    get fingers() {
      return touches.size;
    },
    get replaying() {
      return replay !== null;
    },
    record() {
      const down: number[] = [];
      for (let i = 0; i < n; i++) if (cur[i]) down.push(i);
      recording = { frames: [], start: { down, heldSteps: Array.from(heldSteps) }, last: '' };
    },
    stop() {
      const log: InputLog = { stepSeconds, actions: actions.slice(), frames: recording?.frames ?? [], start: recording?.start ?? { down: [], heldSteps: [] } };
      recording = null;
      return log;
    },
    play(log) {
      if (Math.abs(log.stepSeconds - stepSeconds) > 1e-12) {
        throw new Error(`input: log was recorded at ${log.stepSeconds} s per step, this game steps at ${stepSeconds} s`);
      }
      const names = log.actions ?? actions;
      const map = names.map((name) => (index.has(name as A) ? (index.get(name as A) as number) : -1));
      replay = { frames: log.frames, pos: 0, map, last: null };
      // Start from the state the recording started from.
      cur.fill(0);
      heldSteps.fill(0);
      const start = log.start ?? { down: [], heldSteps: [] };
      for (const i of start.down) {
        const j = map[i];
        if (j !== undefined && j >= 0) cur[j] = 1;
      }
      start.heldSteps.forEach((h, i) => {
        const j = map[i];
        if (j !== undefined && j >= 0) heldSteps[j] = h;
      });
    },
    suppress() {
      keys.clear();
      keysLatched.clear();
      mouseButtons = 0;
      mouseLatched = 0;
      mouseCaptured = false;
      touches.clear();
      primaryTouch = null;
      touchLatched = false;
      padSuppressed.clear();
      for (const b of readPads(getPads()).buttons) padSuppressed.add(b);
    },
    rebind(a, b) {
      binds[idx(a)] = { ...b };
      keySet = boundKeys();
    },
    dispose() {
      keyTarget?.removeEventListener('keydown', onKeyDown);
      keyTarget?.removeEventListener('keyup', onKeyUp);
      keyTarget?.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('lostpointercapture', onPointerUp);
      canvas.removeEventListener('contextmenu', onContextMenu);
      pointerTarget?.removeEventListener('pointermove', onPointerMove);
      pointerTarget?.removeEventListener('pointerup', onPointerUp);
      onBlur();
    },
  };
}

/** One step of a scripted input log: which actions are down, and optionally the pointer and sticks. */
export interface ScriptedStep {
  down?: string[];
  pointer?: { nx: number; ny: number; x?: number; y?: number };
  axes?: [number, number, number, number];
}

/**
 * Builds an InputLog from a function of the step number, for reels and tests: the same thing a recording
 * gives, without anyone playing. `input.play(log)` replays it exactly like a recording.
 *   makeInputLog(['spin', 'left', 'right'], 1 / 60, 180, (i) => ({ down: i > 30 && i < 90 ? ['spin'] : [] }))
 */
export function makeInputLog(actions: readonly string[], stepSeconds: number, steps: number, fn: (step: number) => ScriptedStep): InputLog {
  const frames: (Frame | 0)[] = [];
  let last = '';
  for (let i = 0; i < steps; i++) {
    const s = fn(i);
    const down = (s.down ?? []).map((a) => actions.indexOf(a)).filter((k) => k >= 0).sort((a, b) => a - b);
    const p = s.pointer;
    const ax = s.axes ?? [0, 0, 0, 0];
    const f: Frame = [down, p?.x ?? 0, p?.y ?? 0, p?.nx ?? 0, p?.ny ?? 0, p ? 1 : 0, ax[0], ax[1], ax[2], ax[3]];
    const key = JSON.stringify(f);
    frames.push(key === last ? 0 : f);
    last = key;
  }
  return { stepSeconds, actions: actions.slice(), frames, start: { down: [], heldSteps: [] } };
}
