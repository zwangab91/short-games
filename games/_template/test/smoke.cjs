/* Opens the built game in headless Chromium, steps it through window.__test and checks that
   the rules ran, something was drawn, and every input device reaches the rules. Run after
   `npm run build`.

     node test/smoke.cjs                    the build in dist/, served over HTTP, as a desktop browser:
                                            keyboard, mouse and a simulated gamepad
     node test/smoke.cjs --phone            the same build in an emulated phone held landscape, by touch
     node test/smoke.cjs --file <page>      the desktop checks on a one-file demo opened from file://
                                            (written by `npm run demo -- <game>`); also fails on any
                                            network request
     node test/smoke.cjs --lowres           ?lowres=240: the scene drawn 240 lines high, scaled up unfiltered
     node test/smoke.cjs --reel             ?reel=spin: a reel plays its seed and input frame by frame

   Copy what you need. The input checks show how to drive keys, the mouse, a finger that rests on the
   screen (touch() from smoke-lib) and a gamepad (fakeGamepad from smoke-lib) through window.__test. */
const path = require('path');
const { withPage, touch, fakeGamepad } = require('../../../tools/smoke-lib.cjs');

const arg = (name) => process.argv.indexOf(name);
const file = arg('--file') >= 0 ? path.resolve(process.argv[arg('--file') + 1]) : null;
const phone = arg('--phone') >= 0;
const lowres = arg('--lowres') >= 0;
const reel = arg('--reel') >= 0;
const target = file ? { file } : { dir: path.join(__dirname, '..', 'dist') };
const shotName = file ? 'smoke-demo.png' : phone ? 'smoke-phone.png' : lowres ? 'smoke-lowres.png' : reel ? 'smoke-reel.png' : 'smoke.png';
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

const menuNow = (page) => page.evaluate(() => window.__test.menu());
const settingsNow = (page) => page.evaluate(() => window.__test.settings());
const waitFor = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 3000, polling: 'raf' }).then(() => true, () => false);
const shot = (page, name) => page.screenshot({ path: path.join(__dirname, '..', 'out', name) });

/** The pause and settings menu, by keyboard, mouse and gamepad; settings apply and persist. */
async function desktopMenu(page, check) {
  const vp = page.viewportSize();
  await page.keyboard.press('Escape');
  let m = await menuNow(page);
  check(m.open && m.focus === 0 && m.items[0].id === 'resume', 'menu: Escape opens it with Resume focused');
  const s0 = (await snap(page)).step;
  await advance(page, 30);
  check((await snap(page)).step === s0, 'menu: the rules stop while it is open');
  check((await page.evaluate(() => window.__test.audio())).state === 'suspended', 'menu: sound is suspended while it is open');
  await shot(page, file ? 'smoke-demo-menu.png' : 'smoke-menu.png');

  // Mouse
  const box = await page.locator('.short-pause [data-id=master] input').boundingBox();
  await page.mouse.click(box.x + box.width * 0.25, box.y + box.height / 2);
  let st = await settingsNow(page);
  const vols = (await page.evaluate(() => window.__test.audio())).volumes;
  check(st.master > 0.15 && st.master < 0.35 && near(vols.master, st.master * st.master), `menu: clicking the Volume slider sets it (${st.master}) and the master gain follows (${vols.master.toFixed(4)})`);
  await page.click('.short-pause [data-id=renderScale]');
  st = await settingsNow(page);
  const [w] = await page.evaluate(() => window.__test.size());
  check(st.renderScale === 0.75 && w === Math.round(vp.width * 0.75), `menu: Resolution 75% shrinks the canvas to ${w} px wide`);
  await page.click('.short-pause [data-id=textScale]');
  const fontSize = await page.evaluate(() => document.documentElement.style.fontSize);
  check((await settingsNow(page)).textScale === 1.25 && fontSize === '125%', `menu: Text size 125% scales the page (${fontSize})`);
  await page.click('.short-pause [data-id=fullscreen]');
  await page.waitForTimeout(200);
  const fs1 = await page.evaluate(() => !!document.fullscreenElement);
  const fsSetting = (await settingsNow(page)).fullscreen;
  check(fsSetting === fs1, `menu: Fullscreen asks the browser and shows what it got (fullscreen ${fs1}, setting ${fsSetting})`);
  if (fs1) await page.click('.short-pause [data-id=fullscreen]');
  await page.click('.short-pause [data-id=reduceFlashing]');
  const rf = await page.evaluate(() => document.documentElement.hasAttribute('data-reduce-flashing'));
  check((await settingsNow(page)).reduceFlashing === true && rf, 'menu: Reduce flashing sets the setting and marks <html>');

  // Keyboard
  const f0 = (await menuNow(page)).focus;
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  m = await menuNow(page);
  check(m.focus === (f0 + 2) % m.items.length, `menu: arrow keys move the focus (from ${f0} to ${m.focus})`);
  await page.click('.short-pause [data-id=resume]');
  m = await menuNow(page);
  const s1 = (await snap(page)).step;
  await advance(page, 5);
  check(!m.open && (await snap(page)).step === s1 + 5 && !(await inputNow(page)).spin, 'menu: clicking Resume closes it and the rules run again, with no stray input');

  // Gamepad alone
  await page.evaluate(() => window.__pad.press('start'));
  check(await waitFor(page, () => window.__test.menu().open), 'menu: the pad\'s Start opens it');
  await page.evaluate(() => { window.__pad.release('start'); window.__pad.press('down'); });
  check(await waitFor(page, () => window.__test.menu().focus === 1), 'menu: the d-pad moves the focus to Volume');
  const before = (await settingsNow(page)).master;
  await page.evaluate(() => { window.__pad.release('down'); window.__pad.press('right'); });
  check(await waitFor(page, (b) => window.__test.settings().master > b + 0.05, before), 'menu: right on the d-pad raises the volume');
  await page.evaluate(() => { window.__pad.release('right'); window.__pad.press('up'); });
  check(await waitFor(page, () => window.__test.menu().focus === 0), 'menu: up returns to Resume');
  await page.evaluate(() => { window.__pad.release('up'); window.__pad.press('a'); });
  check(await waitFor(page, () => !window.__test.menu().open), 'menu: A on Resume closes it');
  await advance(page, 3);
  check(!(await inputNow(page)).spin, 'menu: the A that chose Resume does not reach the game');
  await page.evaluate(() => window.__pad.release('a'));
  await page.waitForTimeout(50);
  await advance(page, 1);
  await page.evaluate(() => window.__pad.press('a'));
  await advance(page, 1);
  check((await inputNow(page)).spin, 'menu: a fresh press of A reaches the game again');
  await page.evaluate(() => window.__pad.reset());
  await advance(page, 1);
  await page.evaluate(() => window.__pad.press('start'));
  await waitFor(page, () => window.__test.menu().open);
  await page.evaluate(() => { window.__pad.release('start'); window.__pad.press('b'); });
  check(await waitFor(page, () => !window.__test.menu().open), 'menu: B closes it');
  await page.evaluate(() => window.__pad.reset());

  // Persisted
  await page.reload();
  await page.waitForFunction(() => window.__test, null, { timeout: 30000 });
  st = await settingsNow(page);
  check(st.renderScale === 0.75 && st.textScale === 1.25 && st.reduceFlashing && st.master > 0.25, `settings survive a reload (${JSON.stringify(st)})`);
  await advance(page, 1);
}

/** The menu by touch: the round button opens it, a tap on Resume closes it. */
async function phoneMenu(page, check) {
  const finger = await touch(page);
  const b = await page.locator('.short-pause-button').boundingBox();
  check(!!b && b.width >= 40 && b.height >= 40, `menu: the pause button is big enough for a finger (${b && b.width} px)`);
  await finger.tap(b.x + b.width / 2, b.y + b.height / 2);
  check(await waitFor(page, () => window.__test.menu().open), 'menu: tapping the pause button opens it');
  await shot(page, 'smoke-phone-menu.png');
  const r = await page.locator('.short-pause [data-id=resume]').boundingBox();
  await finger.tap(r.x + r.width / 2, r.y + r.height / 2);
  check(await waitFor(page, () => !window.__test.menu().open), 'menu: tapping Resume closes it');
  await advance(page, 2);
  check(!(await inputNow(page)).spin, 'menu: the tap on Resume does not reach the game');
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

/** ?lowres=240: the drawing buffer is 240 lines high whatever the window, and the browser scales it up unfiltered. */
async function lowResChecks(page, check) {
  await page.waitForFunction(() => window.__test, null, { timeout: 30000 });
  await advance(page, 30);
  const look = await page.evaluate(() => {
    const c = document.querySelector('#view');
    return { w: c.width, h: c.height, cssW: c.clientWidth, cssH: c.clientHeight, rendering: getComputedStyle(c).imageRendering };
  });
  check(look.h === 240 && look.w === Math.round((240 * look.cssW) / look.cssH), `drawing buffer is ${look.w}x${look.h} (240 lines, the window's shape)`);
  check(look.cssW === 1280 && look.cssH === 720, `the canvas still fills the window (${look.cssW}x${look.cssH} CSS px)`);
  check(look.rendering === 'pixelated', `scaled up unfiltered (image-rendering: ${look.rendering})`);
  const centre = await page.evaluate(([x, y]) => window.__test.pixel(x, y), [Math.floor(look.w / 2), Math.floor(look.h / 2)]);
  check(centre[0] > 60, `the cube is drawn at low resolution (centre ${centre.slice(0, 3)})`);
  // The Resolution setting lowers the internal height: 75% of 240 lines is 180.
  await page.keyboard.press('Escape');
  await page.click('.short-pause [data-id=renderScale]');
  const after = await page.evaluate(() => [document.querySelector('#view').height, document.querySelector('#view').clientHeight, window.__test.settings().renderScale]);
  check(after[2] === 0.75 && after[0] === 180 && after[1] === 720, `render scale ${after[2]} draws ${after[0]} lines, still filling ${after[1]} CSS px`);
  await page.click('.short-pause [data-id=renderScale]');
  await page.click('.short-pause [data-id=renderScale]');
  await page.keyboard.press('Escape');
}

/** ?reel=spin: the reel's own seed, input and size; frames go forward at the reel's frame rate; no HUD. */
async function reelChecks(page, check) {
  await page.waitForFunction(() => window.__test, null, { timeout: 30000 });
  const info = await page.evaluate(() => window.__test.reel());
  check(info && info.name === 'spin' && info.frames === 60 && info.fps === 30 && info.width === 960 && info.height === 540, `reel info ${JSON.stringify(info)}`);
  check((await page.evaluate(() => window.__test.seed)) === 7, 'the reel sets the seed (the URL asked for 3)');
  const hidden = await page.evaluate(() => ['#hud', '#prompt'].every((q) => getComputedStyle(document.querySelector(q)).display === 'none'));
  check(hidden, 'HUD and prompt are hidden in a reel');
  check(!(await page.locator('.short-pause-button').isVisible()), 'no pause button on screen in a reel');
  await page.setViewportSize({ width: info.width, height: info.height });
  await page.evaluate(() => window.__test.frame(0));
  check((await snap(page)).step === 0, 'frame 0 is the starting state');
  await page.evaluate(() => window.__test.frame(35));
  const mid = await snap(page);
  check(mid.step === 70 && mid.taps === 1 && mid.tilt < -0.3, `frame 35 is step 70, the scripted press and lean played (${JSON.stringify(mid)})`);
  await page.evaluate(() => window.__test.frame(59));
  const end = await snap(page);
  // Spin is held on input steps 20-79 (3x speed), so 58 normal steps and 60 fast ones by step 118.
  check(end.step === 118 && near(end.angle, (end.speed * (58 + 3 * 60)) / 60), `frame 59 is step 118 and the angle follows the script exactly (${end.angle})`);
  const back = await page.evaluate(() => window.__test.frame(10).then(() => 'ran', (e) => String(e.message || e)));
  check(/forward/.test(back), `asking for an earlier frame is refused ("${back}")`);
}

withPage(
  {
    ...target,
    url: lowres ? '/?test=1&seed=7&lowres=240' : reel ? '/?test=1&seed=3&reel=spin' : '/?test=1&seed=7',
    device: phone ? 'Pixel 7 landscape' : undefined,
    before: phone ? undefined : fakeGamepad,
    screenshot: path.join(__dirname, '..', 'out', shotName),
  },
  async (page, check) => {
    if (lowres) return lowResChecks(page, check);
    if (reel) return reelChecks(page, check);
    await baseChecks(page, check);
    if (phone) {
      await phoneInput(page, check);
      await phoneMenu(page, check);
    } else {
      await desktopInput(page, check);
      await desktopMenu(page, check);
    }
  },
);
