#!/usr/bin/env node
/* Reel capture (docs/tech.md, section 7): saves a game's reel as numbered PNGs.

     node tools/reel.cjs <game> <reel> [--from N] [--to N] [--every K] [--build]

   Opens games/<game>/dist/?reel=<reel>&test=1 in headless Chromium at the reel's size, then for each
   capture frame calls window.__test.frame(i) and screenshots the page into
   games/<game>/out/reel/<reel>/00000.png, 00001.png, ...
   --build     run the game's Vite build first (otherwise dist/ must exist)
   --from/--to frame range (default all), --every K keeps every K-th frame (default 1)

   In the container this runs on software rendering: slow, but frame-exact, which is enough to check
   composition. Store footage is captured on the owner's machine from the same reel (?reel=<name>
   without test=1 plays it in real time for a screen recorder). Turn the PNGs into a clip with e.g.
     ffmpeg -framerate 30 -i games/<game>/out/reel/<reel>/%05d.png -pix_fmt yuv420p reel.mp4      */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { serve, loadPlaywright, GL_ARGS } = require('./smoke-lib.cjs');

const argv = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = argv.indexOf(name);
  return i >= 0 ? Number(argv[i + 1]) : dflt;
};
const positional = argv.filter((a, i) => !a.startsWith('--') && !['--from', '--to', '--every'].includes(argv[i - 1]));
if (positional.length !== 2) {
  console.error('usage: node tools/reel.cjs <game> <reel> [--from N] [--to N] [--every K] [--build]');
  process.exit(2);
}
const [game, name] = positional;
const root = path.resolve(__dirname, '..');
const gameDir = path.join(root, 'games', game);
const dist = path.join(gameDir, 'dist');
const outDir = path.join(gameDir, 'out', 'reel', name);

(async () => {
  if (!fs.existsSync(gameDir)) {
    console.error(`FAIL  no game folder games/${game}`);
    process.exit(2);
  }
  if (argv.includes('--build')) execFileSync('npm', ['run', 'build', '-w', `games/${game}`], { cwd: root, stdio: 'inherit' });
  if (!fs.existsSync(path.join(dist, 'index.html'))) {
    console.error(`FAIL  games/${game}/dist has no index.html: build first (or pass --build)`);
    process.exit(1);
  }
  const { chromium } = loadPlaywright();
  const server = await serve(dist);
  const browser = await chromium.launch({ args: GL_ARGS });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  let code = 0;
  try {
    const url = `http://127.0.0.1:${server.address().port}/?test=1&reel=${encodeURIComponent(name)}`;
    await page.goto(url);
    await page.waitForFunction(() => window.__test, null, { timeout: 30000 });
    const info = await page.evaluate(() => (window.__test.reel ? window.__test.reel() : null));
    if (!info) throw new Error(`games/${game} has no reel "${name}", or no window.__test.reel() (see games/_template/src/main.ts)`);
    // Load again at the reel's size, so the game starts there: resizing a running game can clear the
    // canvas after a frame was drawn (a blank first frame).
    await page.setViewportSize({ width: info.width, height: info.height });
    await page.goto(url);
    await page.waitForFunction(() => window.__test, null, { timeout: 30000 });
    const from = Math.max(0, opt('--from', 0));
    const to = Math.min(info.frames - 1, opt('--to', info.frames - 1));
    const every = Math.max(1, opt('--every', 1));
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    const t0 = Date.now();
    let n = 0;
    for (let i = from; i <= to; i += every) {
      await page.evaluate((k) => window.__test.frame(k), i);
      await page.screenshot({ path: path.join(outDir, String(i).padStart(5, '0') + '.png') });
      n++;
    }
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`ok    ${n} frame(s) of "${name}" (${info.width}x${info.height}, ${info.fps} fps) in ${secs} s -> ${path.relative(process.cwd(), outDir)}`);
  } catch (e) {
    console.error('FAIL  ' + (e && e.message ? e.message : e));
    code = 1;
  }
  if (errors.length) {
    console.error('FAIL  page errors: ' + errors.join(' | '));
    code = 1;
  }
  await browser.close();
  server.close();
  process.exit(code);
})();
