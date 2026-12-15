/* Opens the built game in headless Chromium, steps it through window.__test and checks that
   the rules ran and something was drawn. Run after `npm run build`. */
const path = require('path');
const { withPage } = require('../../../tools/smoke-lib.cjs');

withPage(
  { dir: path.join(__dirname, '..', 'dist'), url: '/?test=1&seed=7', screenshot: path.join(__dirname, '..', 'out', 'smoke.png') },
  async (page, check) => {
    await page.waitForFunction(() => window.__test, null, { timeout: 30000 });
    const before = await page.evaluate(() => window.__test.snapshot());
    check(before.step === 0, 'test mode does not start the loop by itself');
    await page.evaluate(() => window.__test.advance(120));
    const after = await page.evaluate(() => window.__test.snapshot());
    check(after.step === 120, `120 steps ran (got ${after.step})`);
    check(Math.abs(after.angle - after.speed * 2) < 1e-9, 'two seconds of game time passed');
    const again = await page.evaluate(() => window.__test.seed);
    check(again === 7, 'seed comes from the URL');
    const [w, h] = await page.evaluate(() => window.__test.size());
    const centre = await page.evaluate(([x, y]) => window.__test.pixel(x, y), [Math.floor(w / 2), Math.floor(h / 2)]);
    const corner = await page.evaluate(() => window.__test.pixel(2, 2));
    check(centre[0] > 60 && centre[0] > corner[0] + 40, `the cube is drawn (centre ${centre.slice(0, 3)}, corner ${corner.slice(0, 3)})`);
    const hud = await page.textContent('#hud');
    check(/step 120/.test(hud || ''), `HUD text comes from the string table ("${hud}")`);
  },
);
