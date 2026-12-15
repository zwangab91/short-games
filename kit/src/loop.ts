/**
 * Fixed-step game loop. Rules and simulation advance in equal steps no matter the frame rate, so a
 * run is reproducible and tests can step the game without a clock.
 */
export interface LoopOptions {
  /** Simulation steps per second. Default 60. */
  hz?: number;
  /** Most steps to run in one frame; time beyond that is dropped (tab was hidden, debugger, slow machine). Default 5. */
  maxSteps?: number;
}

export interface Loop {
  /** Seconds per step. */
  readonly dt: number;
  /** Steps run so far. */
  readonly step: number;
  /** Feed one frame timestamp in milliseconds (what requestAnimationFrame passes). Runs 0..maxSteps updates, then one render. */
  frame(nowMs: number): void;
  /** Run n steps now with no rendering. For tests, replays and fast-forward. */
  advance(n: number): void;
  /** Drive the loop with requestAnimationFrame. */
  start(): void;
  stop(): void;
}

/**
 * @param update  advance the game by `dt` seconds; `step` counts from 0
 * @param render  draw; `alpha` in [0,1) is how far the frame is between the last step and the next
 */
export function createLoop(
  update: (dt: number, step: number) => void,
  render: (alpha: number) => void,
  opts: LoopOptions = {},
): Loop {
  const hz = opts.hz ?? 60;
  const maxSteps = opts.maxSteps ?? 5;
  const dt = 1 / hz;
  const stepMs = 1000 / hz;
  let last: number | null = null;
  let acc = 0;
  let step = 0;
  let raf = 0;
  let running = false;

  function frame(nowMs: number): void {
    if (last === null) last = nowMs;
    acc += Math.max(0, nowMs - last);
    last = nowMs;
    // Count whole steps once (not by repeated subtraction, which loses a step to rounding).
    let n = Math.floor(acc / stepMs + 1e-9);
    if (n > maxSteps) {
      n = maxSteps;
      acc = 0; // drop the time we cannot catch up on
    } else {
      acc = Math.max(0, acc - n * stepMs);
    }
    for (let i = 0; i < n; i++) update(dt, step++);
    render(Math.min(acc / stepMs, 0.999999));
  }

  function tick(now: number): void {
    if (!running) return;
    frame(now);
    raf = requestAnimationFrame(tick);
  }

  return {
    dt,
    get step() {
      return step;
    },
    frame,
    advance(n) {
      for (let i = 0; i < n; i++) update(dt, step++);
    },
    start() {
      if (running) return;
      running = true;
      last = null;
      acc = 0;
      raf = requestAnimationFrame(tick);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
  };
}
