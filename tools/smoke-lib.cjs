/* Shared by every package's browser smoke test.

   Serves a built folder over HTTP and opens it in headless Chromium with software WebGL
   (SwiftShader), which is all a cloud container or a CI runner has. WebGL2 and float render
   targets work there; frame times mean nothing.

   Playwright is loaded with require() on purpose: in Claude Code cloud containers it is
   installed globally and found through NODE_PATH, which ES-module imports ignore. Do not add
   playwright to package.json there (a second copy will not find the installed browser).
   CI installs it in a workflow step instead (.github/workflows/ci.yml). */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream',
};

function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    console.error('Playwright not found. In a cloud container it is preinstalled (check: node -e "require.resolve(\'playwright\')").');
    console.error('Elsewhere: npm i --no-save playwright && npx playwright install chromium');
    process.exit(2);
  }
}

function serve(dir) {
  const root = path.resolve(dir);
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent(req.url.split('?')[0]);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(root, rel);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/**
 * withPage({ dir | file, url, viewport, screenshot }, async (page, check) => { ... })
 *   dir         built folder to serve over HTTP (must contain index.html)
 *   file        or: one self-contained page to open from file://, such as demos/<game>.html written by
 *               `npm run demo -- <game>`. Only the query part of `url` is used. Every request that is not
 *               data:, blob: or the file itself is a failure: a demo file must not touch the network.
 *   url         path and query to open, default '/?test=1'
 *   device      optional Playwright device name to emulate, e.g. 'Pixel 7 landscape' (touch, phone viewport,
 *               device pixel ratio). Drive touch with touch(page) below.
 *   before      optional async (page) => {} run before the page loads, e.g. page.addInitScript(...)
 *   screenshot  file to write when the test body finishes (look at it; a passing test can still draw nothing)
 *   check(ok, message)  records a failure without stopping, so one run reports everything
 * Exits 0 when every check passed and the page logged no errors, 1 otherwise.
 *
 * To test your demo file with the same checks as your build, see games/_template/test/smoke.cjs
 * (it takes `--file <page>`).
 */
async function withPage({ dir, file, url = '/?test=1', viewport = { width: 1280, height: 720 }, device, before, screenshot }, body) {
  let target;
  let server = null;
  if (file) {
    if (!fs.existsSync(file)) {
      console.error(`FAIL  ${file} does not exist. Write it first (npm run demo -- <game>).`);
      process.exit(1);
    }
    const q = url.indexOf('?');
    target = pathToFileURL(path.resolve(file)).href + (q >= 0 ? url.slice(q) : '');
  } else if (!fs.existsSync(path.join(dir, 'index.html'))) {
    console.error(`FAIL  ${dir} has no index.html. Build first (npm run build).`);
    process.exit(1);
  }
  const { chromium, devices } = loadPlaywright();
  if (device && !devices[device]) {
    console.error(`FAIL  unknown Playwright device "${device}"`);
    process.exit(1);
  }
  if (!file) {
    server = await serve(dir);
    target = `http://127.0.0.1:${server.address().port}${url}`;
  }
  const browser = await chromium.launch({ args: GL_ARGS });
  const context = await browser.newContext(device ? { ...devices[device] } : { viewport });
  const page = await context.newPage();
  if (before) await before(page);
  const errors = [];
  const external = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  if (file) {
    const self = target.split(/[?#]/)[0];
    page.on('request', (r) => {
      const u = r.url();
      if (!/^(data:|blob:)/.test(u) && u.split(/[?#]/)[0] !== self) external.push(u);
    });
  }
  let failures = 0;
  const check = (ok, message) => {
    console.log((ok ? 'ok    ' : 'FAIL  ') + message);
    if (!ok) failures++;
  };
  if (file) console.log('      opened from file://: ' + path.relative(process.cwd(), file));
  if (device) console.log('      emulating ' + device);
  try {
    await page.goto(target);
    await body(page, check);
    if (screenshot) {
      fs.mkdirSync(path.dirname(screenshot), { recursive: true });
      await page.screenshot({ path: screenshot });
      console.log('      screenshot: ' + screenshot);
    }
  } catch (e) {
    check(false, 'test body threw: ' + (e && e.message ? e.message : e));
  }
  check(errors.length === 0, errors.length ? 'page errors: ' + errors.join(' | ') : 'no page errors');
  if (file) check(external.length === 0, external.length ? 'network requests from a demo file: ' + external.join(' | ') : 'no network requests');
  await browser.close();
  if (server) server.close();
  process.exit(failures ? 1 : 0);
}

/**
 * Finger control for an emulated touch device (withPage({ device })). Playwright only offers tap(); a
 * finger that rests on the screen (hold-to-watch, hold-to-stamp) needs the DevTools protocol.
 *   const finger = await touch(page);
 *   await finger.down(x, y); ... await finger.move(x2, y2); ... await finger.up();
 * Coordinates are CSS pixels in the viewport.
 */
async function touch(page) {
  const cdp = await page.context().newCDPSession(page);
  let last = { x: 0, y: 0 };
  const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  return {
    async down(x, y) { last = { x, y }; await send('touchStart', [{ x, y, id: 1 }]); },
    async move(x, y) { last = { x, y }; await send('touchMove', [{ x, y, id: 1 }]); },
    async up() { await send('touchEnd', []); },
    async tap(x, y) { await this.down(x, y); await this.up(); },
    get at() { return last; },
  };
}

/**
 * A fake gamepad, installed before the page loads: withPage({ before: fakeGamepad }), then in the test
 *   await page.evaluate(() => window.__pad.press('a'))   // or .release('a'), .stick(lx, ly, rx, ry), .reset()
 * navigator.getGamepads() then reports one standard-mapping pad. Proves the wiring, not a real controller.
 */
async function fakeGamepad(page) {
  await page.addInitScript(() => {
    const NAMES = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'back', 'start', 'ls', 'rs', 'up', 'down', 'left', 'right', 'home'];
    const pad = {
      id: 'Simulated pad (smoke test)', index: 0, connected: true, mapping: 'standard', timestamp: 0,
      buttons: NAMES.map(() => ({ pressed: false, touched: false, value: 0 })), axes: [0, 0, 0, 0],
    };
    const set = (name, on) => { const b = pad.buttons[NAMES.indexOf(name)]; b.pressed = on; b.touched = on; b.value = on ? 1 : 0; pad.timestamp++; };
    window.__pad = {
      press: (name) => set(name, true),
      release: (name) => set(name, false),
      stick: (lx = 0, ly = 0, rx = 0, ry = 0) => { pad.axes = [lx, ly, rx, ry]; pad.timestamp++; },
      reset: () => { NAMES.forEach((n) => set(n, false)); pad.axes = [0, 0, 0, 0]; },
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad, null, null, null], configurable: true });
  });
}

module.exports = { withPage, touch, fakeGamepad, serve, loadPlaywright, GL_ARGS };
