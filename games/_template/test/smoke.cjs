/* Opens the built game in headless Chromium, steps it through window.__test and checks that
   the rules ran, something was drawn, and every input device reaches the rules. Run after
   `npm run build`.

     node test/smoke.cjs                    the build in dist/, served over HTTP, as a desktop browser:
                                            keyboard, mouse and a simulated gamepad
     node test/smoke.cjs --phone            the same build in an emulated phone held landscape, by touch
     node test/smoke.cjs --file <page>      the desktop checks on a one-file demo opened from file://
                                            (written by `npm run demo -- <game>`); also fails on any
                                            network request

   Copy what you need. The input checks show how to drive keys, the mouse, a finger that rests on the
   screen (touch() from smoke-lib) and a gamepad (fakeGamepad from smoke-lib) through window.__test. */
const path = require('path');
const { withPage, touch, fakeGamepad } = require('../../../tools/smoke-lib.cjs');

const arg = (name) => process.argv.indexOf(name);
const file = arg('--file') >= 0 ? path.resolve(process.argv[arg('--file') + 1]) : null;
const phone = arg('--phone') >= 0;
const target = file ? { file } : { dir: path.join(__dirname, '..', 'dist') };
const shotName = file ? 'smoke-demo.png' : phone ? 'smoke-phone.png' : 'smoke.png';
const T = (fn, ...a) => (page) => page.evaluate(fn, ...a);
const advance = (page, n) => page.evaluate((k) => window.__test.advance(k), n);
const snap = (page) => page.evaluate(() => window.__test.snapshot());
const inputNow = (page) => page.evaluate(() => window.__test.input());
const near = (a, b) => Math.abs(a - b) < 1e-9;

async function baseChecks(page, check) {
  await page.waitForFunction(() => window.__test, null, { timeout: 30000 });
  const before = await snap(page);
  check(before.step === 0, 'test mode does not start the loop by itself');
  await advance(page, 120);
  const after = await snap(page);
  check(after.step === 120, `120 steps ran (got ${after.step})`);
  check(near(after.angle, after.speed * 2), 'two seconds of game time passed');
  const again = await page.evaluate(() => window.__test.seed);
  check(again === 7, 'seed comes from the URL');
  const [w, h] = await page.evaluate(() => window.__test.size());
  const centre = await page.evaluate(([x, y]) => window.__test.pixel(x, y), [Math.floor(w / 2), Math.floor(h / 2)]);
  const corner = await page.evaluate(() => window.__test.pixel(2, 2));
  check(centre[0] > 60 && centre[0] > corner[0] + 40, `the cube is drawn (centre ${centre.slice(0, 3)}, corner ${corner.slice(0, 3)})`);
  const hud = await page.textContent('#hud');
  check(/step 120/.test(hud || ''), `HUD text comes from the string table ("${hud}")`);
}

/** Records `drive`, then replays the log from the same seed and compares the snapshots. */
async function replayCheck(page, check, label, drive) {
  await T(() => window.__test.reset())(page);
  await T(() => window.__test.record())(page);
  const steps = await drive();
  const log = await T(() => window.__test.stop())(page);
  const live = await snap(page);
  await T(() => window.__test.reset())(page);
  await page.evaluate((l) => window.__test.play(l), log);
  await advance(page, steps);
  const replayed = await snap(page);
  const same = JSON.stringify(live) === JSON.stringify(replayed);
  check(same && live.taps > 0 && live.boosted > 0, `a recorded ${label} input log (${steps} steps) replays to the identical snapshot` + (same ? '' : `: live ${JSON.stringify(live)} replay ${JSON.stringify(replayed)}`));
}

/** Sound: nothing before a gesture; after one, a tap plays a voice on the sfx bus and signal reaches master. */
async function soundCheck(page, check, gesture) {
  const quiet = await page.evaluate(() => window.__test.audio());
  check(!quiet.unlocked && quiet.started === 0, `sound: locked and silent before the first gesture (${quiet.state})`);
  await gesture();
  const ok = await page.waitForFunction(() => window.__test.audio().state === 'running', null, { timeout: 5000 }).then(() => true, () => false);
  check(ok, 'sound: the first gesture unlocks the audio context');
  await advance(page, 1);
  const s = await page.evaluate(() => window.__test.audio());
  check(s.started >= 1 && s.perBus.sfx >= 1, `sound: the tap played a voice on the sfx bus (started ${s.started}, sfx ${s.perBus.sfx})`);
  const peak = await page.evaluate(async () => {
    let best = 0;
    for (let i = 0; i < 40 && best === 0; i++) {
      await new Promise((r) => setTimeout(r, 10));
      best = Math.max(best, window.__test.audio().peak);
    }
    return best;
  });
  check(peak > 0.01, `sound: signal reaches the master output (peak ${peak.toFixed(3)})`);
  await advance(page, 2); // let the tap's one-step press end before the next check presses again
}

async function desktopInput(page, check) {
  const vp = page.viewportSize();
  await soundCheck(page, check, () => page.mouse.click(vp.width / 2, vp.height / 2));
  // Keyboard
  await T(() => window.__test.reset())(page);
  await page.keyboard.down('Space');
  await advance(page, 30);
  let inp = await inputNow(page);
  check(inp.spin && near(inp.held, 0.5) && inp.device === 'keyboard', `keyboard: Space held for 30 steps reads as held 0.5 s (got ${inp.held}, ${inp.device})`);
  check((await page.textContent('#prompt')) === 'Hold Space to spin faster · arrows to lean', 'the prompt follows the keyboard');
  await page.keyboard.up('Space');
  await advance(page, 1);
  let s = await snap(page);
  check(!(await inputNow(page)).spin && s.taps === 1 && near(s.boosted, 0.5), `keyboard: release ends the hold; one tap, 0.5 s boosted (taps ${s.taps}, boosted ${s.boosted})`);
  // Mouse, at three quarters across: nx = 0.5
  await page.mouse.move(vp.width * 0.75, vp.height / 2);
  await page.mouse.down();
  await advance(page, 20);
  inp = await inputNow(page);
  check(inp.spin && inp.device === 'mouse' && near(inp.pointer.nx, 0.5) && inp.pointer.active, `mouse: left button held, pointer at nx ${inp.pointer.nx}`);
  check((await page.textContent('#prompt')) === 'Hold the left button to spin faster', 'the prompt follows the mouse');
  await page.mouse.up();
  await advance(page, 1);
  check(!(await inputNow(page)).spin, 'mouse: release ends the hold');
  // Simulated gamepad
  await page.evaluate(() => window.__pad.press('a'));
  await advance(page, 12);
  inp = await inputNow(page);
  check(inp.spin && inp.device === 'gamepad' && near(inp.held, 0.2), `gamepad: A held for 12 steps (held ${inp.held}, ${inp.device})`);
  check((await page.textContent('#prompt')) === 'Hold A to spin faster · left stick to lean', 'the prompt follows the gamepad');
  await page.evaluate(() => { window.__pad.release('a'); window.__pad.stick(-1, 0); });
  await advance(page, 30);
  s = await snap(page);
  check(s.tilt < -0.5, `gamepad: the left stick leans the cube (tilt ${s.tilt.toFixed(3)})`);
  await page.evaluate(() => window.__pad.reset());
  await advance(page, 1);

  await replayCheck(page, check, 'keyboard, mouse and gamepad', async () => {
    let n = 0;
    const step = async (k) => { await advance(page, k); n += k; };
    await step(5);
    await page.keyboard.down('Space'); await step(10);
    await page.keyboard.press('ArrowLeft'); await step(3);
    await page.keyboard.up('Space'); await step(4);
    await page.mouse.move(vp.width * 0.3, vp.height * 0.4); await page.mouse.down(); await step(7);
    await page.mouse.move(vp.width * 0.9, vp.height * 0.4); await step(6);
    await page.mouse.up(); await step(2);
    await page.evaluate(() => { window.__pad.press('a'); window.__pad.stick(0.7, 0); }); await step(9);
    await page.evaluate(() => window.__pad.reset()); await step(5);
    return n;
  });
}

async function phoneInput(page, check) {
  const vp = page.viewportSize();
  const finger = await touch(page);
  await soundCheck(page, check, () => finger.tap(vp.width / 2, vp.height / 2));
  await T(() => window.__test.reset())(page);
  await finger.down(vp.width * 0.75, vp.height / 2);
  await advance(page, 30);
  let inp = await inputNow(page);
  check(inp.spin && near(inp.held, 0.5) && inp.device === 'touch' && inp.fingers === 1, `touch: a finger resting for 30 steps reads as held 0.5 s (got ${inp.held}, ${inp.device}, ${inp.fingers} finger)`);
  check(near(inp.pointer.nx, 0.5), `touch: the pointer follows the finger (nx ${inp.pointer.nx})`);
  check((await page.textContent('#prompt')) === 'Hold a finger on the screen to spin faster', 'the prompt follows touch');
  await finger.move(vp.width * 0.25, vp.height / 2);
  await advance(page, 1);
  inp = await inputNow(page);
  check(inp.spin && near(inp.pointer.nx, -0.5), `touch: dragging moves the pointer and keeps the hold (nx ${inp.pointer.nx})`);
  await finger.up();
  await advance(page, 1);
  check(!(await inputNow(page)).spin, 'touch: lifting the finger ends the hold');
  const before = (await snap(page)).taps;
  await finger.tap(vp.width / 2, vp.height / 2);
  await advance(page, 2);
  check((await snap(page)).taps === before + 1, 'touch: a quick tap between two steps still counts once');

  await replayCheck(page, check, 'touch', async () => {
    let n = 0;
    const step = async (k) => { await advance(page, k); n += k; };
    await step(3);
    await finger.down(vp.width * 0.6, vp.height * 0.5); await step(12);
    await finger.move(vp.width * 0.2, vp.height * 0.5); await step(8);
    await finger.up(); await step(4);
    await finger.tap(vp.width * 0.5, vp.height * 0.5); await step(6);
    return n;
  });
}

withPage(
  {
    ...target,
    url: '/?test=1&seed=7',
    device: phone ? 'Pixel 7 landscape' : undefined,
    before: phone ? undefined : fakeGamepad,
    screenshot: path.join(__dirname, '..', 'out', shotName),
  },
  async (page, check) => {
    await baseChecks(page, check);
    if (phone) await phoneInput(page, check);
    else await desktopInput(page, check);
  },
);
