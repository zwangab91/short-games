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
 *   screenshot  file to write when the test body finishes (look at it; a passing test can still draw nothing)
 *   check(ok, message)  records a failure without stopping, so one run reports everything
 * Exits 0 when every check passed and the page logged no errors, 1 otherwise.
 *
 * To test your demo file with the same checks as your build, see games/_template/test/smoke.cjs
 * (it takes `--file <page>`).
 */
async function withPage({ dir, file, url = '/?test=1', viewport = { width: 1280, height: 720 }, screenshot }, body) {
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
  const { chromium } = loadPlaywright();
  if (!file) {
    server = await serve(dir);
    target = `http://127.0.0.1:${server.address().port}${url}`;
  }
  const browser = await chromium.launch({ args: GL_ARGS });
  const page = await browser.newPage({ viewport });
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

module.exports = { withPage, GL_ARGS };
