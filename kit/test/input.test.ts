import { describe, expect, it } from 'vitest';
import { createInput, deadZone, readPads, type Bindings } from '../src/index';

/* Node has EventTarget and Event but no DOM. These fakes drive the real event handlers. */
function fakeCanvas(width = 200, height = 100) {
  const t = new EventTarget() as EventTarget & Record<string, unknown>;
  t.style = {};
  t.getBoundingClientRect = () => ({ left: 10, top: 20, width, height });
  t.setPointerCapture = () => {};
  return t as unknown as HTMLCanvasElement & { style: Record<string, string> };
}
const ev = (type: string, props: Record<string, unknown>) => Object.assign(new Event(type, { cancelable: true }), props);
const key = (target: EventTarget, type: 'keydown' | 'keyup', code: string) => target.dispatchEvent(ev(type, { code, repeat: false }));
const ptr = (target: EventTarget, type: string, p: Record<string, unknown>) =>
  target.dispatchEvent(ev(type, { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, clientX: 0, clientY: 0, isPrimary: true, ...p }));

interface FakePad { buttons: { pressed: boolean; value: number }[]; axes: number[]; connected: boolean }
function fakePad(): FakePad {
  return { buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0], connected: true };
}

type Act = 'fire' | 'jump' | 'tap' | 'alt';
const BINDINGS: Bindings<Act> = {
  fire: { keys: ['Space'], mouse: [0], pad: ['a'], touch: true },
  jump: { keys: ['KeyW', 'ArrowUp'], pad: ['lt'] },
  tap: { touch: true },
  alt: { mouse: [2] },
};
const DT = 1 / 60;

function setup() {
  const canvas = fakeCanvas();
  const win = new EventTarget();
  const pads: (FakePad | null)[] = [];
  const input = createInput(canvas, BINDINGS, DT, { keyTarget: win, pointerTarget: win, getGamepads: () => pads as unknown as Gamepad[] });
  return { canvas, win, pads, input };
}

describe('input', () => {
  it('keyboard: pressed, held in steps, released', () => {
    const { win, input } = setup();
    input.poll();
    expect(input.down('fire')).toBe(false);
    expect(input.held('fire')).toBe(0);
    key(win, 'keydown', 'Space');
    input.poll();
    expect(input.pressed('fire')).toBe(true);
    expect(input.down('fire')).toBe(true);
    expect(input.held('fire')).toBeCloseTo(DT, 12);
    for (let i = 0; i < 59; i++) input.poll();
    expect(input.pressed('fire')).toBe(false);
    expect(input.held('fire')).toBeCloseTo(1, 12);
    expect(input.device).toBe('keyboard');
    key(win, 'keyup', 'Space');
    input.poll();
    expect(input.released('fire')).toBe(true);
    expect(input.held('fire')).toBe(0);
    input.poll();
    expect(input.released('fire')).toBe(false);
  });

  it('a tap shorter than one step is down for exactly one step', () => {
    const { win, input } = setup();
    input.poll();
    key(win, 'keydown', 'KeyW');
    key(win, 'keyup', 'KeyW');
    input.poll();
    expect(input.pressed('jump')).toBe(true);
    input.poll();
    expect(input.released('jump')).toBe(true);
    expect(input.down('jump')).toBe(false);
  });

  it('nothing changes between polls: the step sees a frozen state', () => {
    const { win, input } = setup();
    input.poll();
    key(win, 'keydown', 'Space');
    expect(input.down('fire')).toBe(false);
    input.poll();
    key(win, 'keyup', 'Space');
    expect(input.down('fire')).toBe(true);
  });

  it('prevents the page default only for bound keys', () => {
    const { win } = setup();
    const space = ev('keydown', { code: 'Space' });
    const other = ev('keydown', { code: 'KeyZ' });
    const withCtrl = ev('keydown', { code: 'Space', ctrlKey: true });
    win.dispatchEvent(space);
    win.dispatchEvent(other);
    win.dispatchEvent(withCtrl);
    expect(space.defaultPrevented).toBe(true);
    expect(other.defaultPrevented).toBe(false);
    expect(withCtrl.defaultPrevented).toBe(false);
  });

  it('mouse: left and right buttons, pointer in canvas pixels and -1..1 with y up', () => {
    const { canvas, win, input } = setup();
    input.poll();
    expect(input.pointer.active).toBe(false);
    ptr(canvas, 'pointermove', { clientX: 110, clientY: 45 }); // canvas is at (10, 20), 200 x 100
    input.poll();
    expect(input.pointer).toEqual({ x: 100, y: 25, nx: 0, ny: 0.5, active: true });
    expect(input.device).toBe('mouse');
    ptr(canvas, 'pointerdown', { button: 0, buttons: 1, clientX: 60, clientY: 120 });
    input.poll();
    expect(input.pressed('fire')).toBe(true);
    expect(input.down('alt')).toBe(false);
    expect(input.pointer.nx).toBeCloseTo(-0.5, 12);
    expect(input.pointer.ny).toBeCloseTo(-1, 12);
    ptr(canvas, 'pointermove', { buttons: 3, clientX: 60, clientY: 120 }); // right button added while left is held
    input.poll();
    expect(input.down('fire')).toBe(true);
    expect(input.pressed('alt')).toBe(true);
    ptr(win, 'pointerup', { button: 0, buttons: 2 }); // released outside the canvas
    input.poll();
    expect(input.released('fire')).toBe(true);
    expect(input.down('alt')).toBe(true);
    ptr(win, 'pointerup', { button: 2, buttons: 0 });
    input.poll();
    expect(input.released('alt')).toBe(true);
  });

  it('touch: a resting finger holds, held() counts, a second finger does not restart it', () => {
    const { canvas, input } = setup();
    input.poll();
    ptr(canvas, 'pointerdown', { pointerType: 'touch', pointerId: 7, clientX: 210, clientY: 120, buttons: 1 });
    input.poll();
    expect(input.device).toBe('touch');
    expect(input.fingers).toBe(1);
    expect(input.pressed('tap')).toBe(true);
    expect(input.pressed('fire')).toBe(true);
    expect(input.pointer).toEqual({ x: 200, y: 100, nx: 1, ny: -1, active: true });
    for (let i = 0; i < 29; i++) input.poll();
    expect(input.held('tap')).toBeCloseTo(0.5, 12);
    ptr(canvas, 'pointerdown', { pointerType: 'touch', pointerId: 8, isPrimary: false, clientX: 10, clientY: 20 });
    input.poll();
    expect(input.fingers).toBe(2);
    expect(input.pressed('tap')).toBe(false);
    expect(input.pointer.x).toBe(200); // the pointer follows the first finger
    ptr(canvas, 'pointerup', { pointerType: 'touch', pointerId: 7 });
    input.poll();
    expect(input.down('tap')).toBe(true);
    ptr(canvas, 'pointercancel', { pointerType: 'touch', pointerId: 8 });
    input.poll();
    expect(input.released('tap')).toBe(true);
    expect(input.fingers).toBe(0);
  });

  it('touch: a quick tap between two steps still counts once', () => {
    const { canvas, input } = setup();
    input.poll();
    ptr(canvas, 'pointerdown', { pointerType: 'touch', pointerId: 3 });
    ptr(canvas, 'pointerup', { pointerType: 'touch', pointerId: 3 });
    input.poll();
    expect(input.pressed('tap')).toBe(true);
    input.poll();
    expect(input.released('tap')).toBe(true);
  });

  it('gamepad: buttons, trigger threshold, stick dead zone', () => {
    const { pads, input } = setup();
    const pad = fakePad();
    pads.push(null, pad);
    input.poll();
    expect(input.device).toBe('keyboard');
    pad.buttons[0] = { pressed: true, value: 1 };
    pad.buttons[6] = { pressed: true, value: 0.3 }; // left trigger, half-way is the line
    pad.axes = [0.1, -1, 0.575, 0];
    input.poll();
    expect(input.device).toBe('gamepad');
    expect(input.pressed('fire')).toBe(true);
    expect(input.down('jump')).toBe(false);
    expect(input.axis('lx')).toBe(0);
    expect(input.axis('ly')).toBe(-1);
    expect(input.axis('rx')).toBeCloseTo(0.5, 12);
    pad.buttons[6] = { pressed: true, value: 0.8 };
    input.poll();
    expect(input.pressed('jump')).toBe(true);
  });

  it('deadZone and readPads', () => {
    expect(deadZone(0.15)).toBe(0);
    expect(deadZone(-0.575)).toBeCloseTo(-0.5, 12);
    expect(deadZone(1.2)).toBe(1);
    expect(deadZone(Number.NaN)).toBe(0);
    expect(readPads(null).buttons.size).toBe(0);
  });

  it('a recorded log replays to identical per-step state, including a hold that began before recording', () => {
    const { canvas, win, input } = setup();
    const trace = (inp: typeof input, steps: number, drive?: (i: number) => void) => {
      const out: unknown[] = [];
      for (let i = 0; i < steps; i++) {
        drive?.(i);
        inp.poll();
        out.push([inp.down('fire'), inp.pressed('jump'), inp.released('tap'), inp.held('fire'), inp.held('tap'), { ...inp.pointer }, inp.axis('lx')]);
      }
      return out;
    };
    input.poll();
    key(win, 'keydown', 'Space');
    for (let i = 0; i < 10; i++) input.poll(); // fire held for 10 steps before recording starts
    input.record();
    const live = trace(input, 90, (i) => {
      if (i === 5) key(win, 'keydown', 'KeyW');
      if (i === 6) key(win, 'keyup', 'KeyW');
      if (i === 20) ptr(canvas, 'pointerdown', { pointerType: 'touch', pointerId: 4, clientX: 50, clientY: 50 });
      if (i > 20 && i < 40) ptr(canvas, 'pointermove', { pointerType: 'touch', pointerId: 4, clientX: 50 + i, clientY: 50 });
      if (i === 40) ptr(canvas, 'pointerup', { pointerType: 'touch', pointerId: 4 });
      if (i === 60) key(win, 'keyup', 'Space');
    });
    const log = input.stop();
    const json = JSON.parse(JSON.stringify(log));
    expect(json.frames.length).toBe(90);
    expect(json.frames.filter((f: unknown) => f === 0).length).toBeGreaterThan(40); // unchanged steps are stored as 0

    const fresh = setup();
    fresh.input.play(json);
    expect(fresh.input.replaying).toBe(true);
    const replayed = trace(fresh.input, 90);
    expect(replayed).toEqual(live);
    fresh.input.poll();
    expect(fresh.input.replaying).toBe(false);
  });

  it('replay ignores live devices and refuses a log with a different step', () => {
    const { input } = setup();
    input.record();
    for (let i = 0; i < 5; i++) input.poll();
    const log = input.stop();
    const b = setup();
    b.input.play(log);
    key(b.win, 'keydown', 'Space');
    b.input.poll();
    expect(b.input.down('fire')).toBe(false);
    expect(() => b.input.play({ ...log, stepSeconds: 1 / 30 })).toThrow(/1\/30|0\.0333/);
  });

  it('rebind, unknown actions, dispose, and the canvas is made touch-safe', () => {
    const { canvas, win, input } = setup();
    expect(canvas.style.touchAction).toBe('none');
    input.rebind('fire', { keys: ['KeyF'] });
    key(win, 'keydown', 'Space');
    input.poll();
    expect(input.down('fire')).toBe(false);
    key(win, 'keydown', 'KeyF');
    input.poll();
    expect(input.down('fire')).toBe(true);
    expect(() => input.down('nope' as Act)).toThrow(/no binding/);
    input.dispose();
    key(win, 'keydown', 'KeyW');
    input.poll();
    expect(input.down('jump')).toBe(false);
  });

  it('losing focus releases everything (no stuck keys after Alt+Tab)', () => {
    const { win, input } = setup();
    key(win, 'keydown', 'Space');
    input.poll();
    win.dispatchEvent(new Event('blur'));
    input.poll();
    expect(input.released('fire')).toBe(true);
  });
});

describe('input.suppress', () => {
  it('ignores what is held when gameplay resumes, until it is released', () => {
    const { win, pads, input } = setup();
    const pad = fakePad();
    pads.push(pad);
    input.poll();
    pad.buttons[0] = { pressed: true, value: 1 }; // the A that chose "Resume"
    key(win, 'keydown', 'KeyW'); // a key held through the menu
    input.suppress();
    input.poll();
    expect(input.down('fire')).toBe(false);
    expect(input.down('jump')).toBe(false);
    pad.buttons[0] = { pressed: false, value: 0 };
    input.poll();
    pad.buttons[0] = { pressed: true, value: 1 };
    input.poll();
    expect(input.pressed('fire')).toBe(true); // a fresh press counts again
  });
});
