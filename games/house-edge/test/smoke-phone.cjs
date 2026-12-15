/* House Edge on a phone held sideways, played by touch only (docs/games/01-house-edge.md, B4:
   "the demo must play by touch on a phone held sideways"). The viewport is a Pixel 7 in landscape
   (863 x 360 CSS px); touches go through Chromium's touch emulation, so the page receives real
   touch pointer events. Writes out/phone.png and out/phone-dark.png: look at them. */
const path = require('path');
const { withPage } = require('../../../tools/smoke-lib.cjs');

// `--file <page>` runs the same checks on the one-file demo (demos/house-edge.html) opened from file://.
const fileArg = process.argv.indexOf('--file');
const file = fileArg >= 0 ? path.resolve(process.argv[fileArg + 1]) : null;
const target = file ? { file } : { dir: path.join(__dirname, '..', 'dist') };
const out = (f) => path.join(__dirname, '..', 'out', file ? f.replace('.png', '-demo.png') : f);

withPage(
  { ...target, url: '/?test=1&seed=11', viewport: { width: 863, height: 360 }, screenshot: out('phone.png') },
  async (page, check) => {
    await page.waitForFunction(() => window.__test && window.__test.snapshot().mode === 'play', null, { timeout: 30000 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await cdp.send('Emulation.setEmitTouchEventsForMouse', { enabled: false });
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    const snap = () => page.evaluate(() => window.__test.snapshot());
    const adv = (n) => page.evaluate((k) => window.__test.advance(k), n);
    const centre = async (sel) => {
      const b = await page.locator(sel).first().boundingBox();
      return b ? [b.x + b.width / 2, b.y + b.height / 2] : null;
    };
    const tap = async (sel) => {
      const c = await centre(sel);
      if (!c) return false;
      await touch('touchStart', c[0], c[1]);
      await touch('touchEnd', c[0], c[1]);
      return true;
    };

    // tap the night card's button
    await adv(40);
    check(await tap('.card-btn'), 'the night card has a button to tap');
    await adv(2);
    let s = await snap();
    check(s.phase === 'case', `tapping the card starts the first case (${s.phase})`);

    // touch and hold the device: one round on a tap, fast rounds on a long hold
    const dev = await page.evaluate(() => window.__test.labels().device);
    const dx = dev.x, dy = dev.y + 50;
    await touch('touchStart', dx, dy);
    await touch('touchEnd', dx, dy);
    await adv(80);
    s = await snap();
    check(s.looks === 1, `a tap on the device watches one round (${s.looks})`);
    await touch('touchStart', dx, dy);
    await adv(24 + 120);
    await touch('touchEnd', dx, dy);
    await adv(10);
    s = await snap();
    check(s.looks >= 15, `holding a finger on the device fast-watches (${s.looks} looks)`);

    // every control is on screen and not covered by another
    for (const sel of ['.stamp.fair', '.stamp.rigged', '.toolcard', '.placard', '.charge', '.short-pause-button']) {
      const b = await page.locator(sel).first().boundingBox();
      const on = b && b.x >= 0 && b.y >= 0 && b.x + b.width <= 863 && b.y + b.height <= 360;
      check(!!on, `${sel} is fully on screen (${b ? [b.x, b.y, b.width, b.height].map(Math.round).join(',') : 'missing'})`);
    }
    const overlap = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      const a = [r('.toolcard'), r('.stamps'), r('.papers'), r('.status')];
      for (let i = 0; i < a.length; i++)
        for (let j = i + 1; j < a.length; j++)
          if (a[i].left < a[j].right && a[j].left < a[i].right && a[i].top < a[j].bottom && a[j].top < a[i].bottom) return [i, j];
      return null;
    });
    check(overlap === null, `the papers, status, tool card and stamps do not overlap (${JSON.stringify(overlap)})`);
    await page.screenshot({ path: out('phone-case.png') });

    // hold a stamp with a finger: early release cancels, 0.6 s commits
    const fair = await centre('.stamp.fair');
    await touch('touchStart', fair[0], fair[1]);
    await adv(15);
    await touch('touchEnd', fair[0], fair[1]);
    await adv(2);
    s = await snap();
    check(s.phase === 'case', 'lifting the finger early cancels the stamp');
    await touch('touchStart', fair[0], fair[1]);
    await adv(40);
    await touch('touchEnd', fair[0], fair[1]);
    s = await snap();
    check(s.phase === 'reveal' && s.reveal.verdict === 'fair', `holding FAIR for 0.6 s stamps it (${s.phase})`);
    await adv(TIMING_END());
    check(await tap('.rv-btn'), 'the reveal has a Continue button to tap');
    await adv(2);
    s = await snap();
    check(s.phase === 'case' && s.caseIndex === 1, `tapping Continue moves to the next table (${s.phase} ${s.caseIndex})`);

    // the tool card by touch (Night 1, second table has the scale)
    check(await tap('.toolcard'), 'the tool card can be tapped');
    await adv(2);
    s = await snap();
    check(s.tool !== null, `tapping the tool card uses the scale (${JSON.stringify(s.tool)})`);
    await adv(200);

    // burn the candle down and stamp in the dark
    await touch('touchStart', dx, dy);
    for (let i = 0; i < 20 && (await snap()).wick > 0; i++) await adv(120);
    await touch('touchEnd', dx, dy);
    await adv(30);
    s = await snap();
    check(s.wick === 0, `the candle can burn out (wick ${s.wick})`);
    const prompt = await page.textContent('.prompt');
    check(/dark/.test(prompt || ''), `the prompt says to stamp in the dark ("${prompt}")`);
    await page.screenshot({ path: out('phone-dark.png') });
    const rig = await centre('.stamp.rigged');
    await touch('touchStart', rig[0], rig[1]);
    await adv(40);
    await touch('touchEnd', rig[0], rig[1]);
    s = await snap();
    check(s.phase === 'reveal', 'a stamp still lands in the dark');
    const st = await page.evaluate(() => window.__test.state());
    const last = st.log[st.log.length - 1];
    check(last && last.dark === true, 'the log marks that stamp as made in the dark');

    function TIMING_END() {
      return 520;
    }
  },
);
