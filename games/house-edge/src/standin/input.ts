/* STAND-IN for kit/src/input.ts (docs/tech.md section 5), which Session A has not landed yet.
   Same interface, smaller implementation: keyboard, mouse, touch and a polled gamepad, frozen per
   fixed step so `held()` counts steps. One addition the kit interface does not have: `virtual(a,
   down)`, so DOM buttons (stamps, tool card) and the picked device can drive actions. Delete this
   file and switch to `createInput` from '@short/kit' when reports/A.md says input is on main; the
   DOM buttons then need the kit's equivalent of `virtual` (asked for in docs/questions/B.md). */

export type PadButton = 'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'lt' | 'rt' | 'back' | 'start' | 'ls' | 'rs' | 'up' | 'down' | 'left' | 'right';
export interface Binding {
  keys?: string[];
  mouse?: (0 | 1 | 2)[];
  pad?: PadButton[];
  touch?: boolean;
}
export type Bindings<A extends string> = Record<A, Binding>;
export type Device = 'keyboard' | 'mouse' | 'gamepad' | 'touch';

export interface Input<A extends string> {
  poll(): void;
  down(a: A): boolean;
  pressed(a: A): boolean;
  released(a: A): boolean;
  held(a: A): number;
  readonly pointer: { x: number; y: number; nx: number; ny: number; active: boolean };
  axis(name: 'lx' | 'ly' | 'rx' | 'ry'): number;
  readonly device: Device;
  /** Stand-in extra: a DOM control or a picked object holds an action down. */
  virtual(a: A, down: boolean): void;
  dispose(): void;
}

// Standard Gamepad API mapping.
const PAD_INDEX: Record<PadButton, number> = {
  a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, ls: 10, rs: 11, up: 12, down: 13, left: 14, right: 15,
};

export function createInput<A extends string>(canvas: HTMLCanvasElement, bindings: Bindings<A>, stepSeconds: number): Input<A> {
  const actions = Object.keys(bindings) as A[];
  const keys = new Set<string>();
  const mouse = new Set<number>();
  let touches = 0;
  // Presses that started since the last poll, so a tap shorter than one step is never lost.
  const keyTaps = new Set<string>();
  const mouseTaps = new Set<number>();
  let touchTaps = 0;
  const virt = new Map<A, boolean>();
  const virtTaps = new Set<A>();
  const now = new Map<A, boolean>();
  const prev = new Map<A, boolean>();
  const heldSteps = new Map<A, number>();
  const pointer = { x: 0, y: 0, nx: 0, ny: 0, active: false };
  let device: Device = 'mouse';
  const axes = { lx: 0, ly: 0, rx: 0, ry: 0 };

  const onKey = (e: KeyboardEvent, down: boolean) => {
    if (e.repeat) return;
    if (down) {
      keys.add(e.code);
      keyTaps.add(e.code);
    } else keys.delete(e.code);
    device = 'keyboard';
    if (actions.some((a) => bindings[a].keys?.includes(e.code))) e.preventDefault();
  };
  const kd = (e: KeyboardEvent) => onKey(e, true);
  const ku = (e: KeyboardEvent) => onKey(e, false);
  const blur = () => {
    keys.clear();
    mouse.clear();
    touches = 0;
    virt.clear();
  };
  const move = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * canvas.width;
    pointer.y = ((e.clientY - r.top) / r.height) * canvas.height;
    pointer.nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.ny = 1 - ((e.clientY - r.top) / r.height) * 2;
    pointer.active = true;
  };
  const pdown = (e: PointerEvent) => {
    move(e);
    if (e.pointerType === 'touch') {
      touches++;
      touchTaps++;
      device = 'touch';
    } else {
      mouse.add(e.button);
      mouseTaps.add(e.button);
      device = 'mouse';
    }
  };
  const pup = (e: PointerEvent) => {
    if (e.pointerType === 'touch') touches = Math.max(0, touches - 1);
    else mouse.delete(e.button);
  };
  const pmove = (e: PointerEvent) => {
    move(e);
    if (e.pointerType !== 'touch' && device !== 'keyboard' && device !== 'gamepad') device = 'mouse';
  };
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);
  window.addEventListener('blur', blur);
  canvas.addEventListener('pointerdown', pdown);
  window.addEventListener('pointerup', pup);
  window.addEventListener('pointercancel', pup);
  window.addEventListener('pointermove', pmove);

  function padState(): { buttons: boolean[]; axes: number[] } | null {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected) return { buttons: p.buttons.map((b) => b.pressed), axes: [...p.axes] };
    return null;
  }

  const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);

  return {
    poll() {
      const pad = padState();
      if (pad) {
        axes.lx = dz(pad.axes[0] ?? 0);
        axes.ly = dz(pad.axes[1] ?? 0);
        axes.rx = dz(pad.axes[2] ?? 0);
        axes.ry = dz(pad.axes[3] ?? 0);
        if (pad.buttons.some(Boolean)) device = 'gamepad';
      }
      for (const a of actions) {
        const b = bindings[a];
        let d = (virt.get(a) ?? false) || virtTaps.has(a);
        if (!d && b.keys) d = b.keys.some((k) => keys.has(k) || keyTaps.has(k));
        if (!d && b.mouse) d = b.mouse.some((m) => mouse.has(m) || mouseTaps.has(m));
        if (!d && b.touch) d = touches > 0 || touchTaps > 0;
        if (!d && b.pad && pad) d = b.pad.some((p) => !!pad.buttons[PAD_INDEX[p]]);
        prev.set(a, now.get(a) ?? false);
        now.set(a, d);
        heldSteps.set(a, d ? (heldSteps.get(a) ?? 0) + 1 : 0);
      }
      keyTaps.clear();
      virtTaps.clear();
      mouseTaps.clear();
      touchTaps = 0;
    },
    down: (a) => now.get(a) ?? false,
    pressed: (a) => (now.get(a) ?? false) && !(prev.get(a) ?? false),
    released: (a) => !(now.get(a) ?? false) && (prev.get(a) ?? false),
    held: (a) => (heldSteps.get(a) ?? 0) * stepSeconds,
    pointer,
    axis: (name) => axes[name],
    get device() {
      return device;
    },
    virtual(a, down) {
      virt.set(a, down);
      if (down) virtTaps.add(a);
    },
    dispose() {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
      canvas.removeEventListener('pointerdown', pdown);
      window.removeEventListener('pointerup', pup);
      window.removeEventListener('pointercancel', pup);
      window.removeEventListener('pointermove', pmove);
    },
  };
}
