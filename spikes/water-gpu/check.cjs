/* Runs the GPU solver in headless Chromium and compares it with the Python reference.
   Usage: node check.cjs  (needs spikes/water-ref/water_ref.json; run water_ref.py first) */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const server = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : f.endsWith('.json') ? 'application/json' : 'text/plain' });
  fs.createReadStream(f).pipe(res);
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${port}/water-gpu/index.html`);
  await page.waitForFunction(() => window.RESULT, null, { timeout: 120000 });
  const R = await page.evaluate(() => window.RESULT);
  await browser.close(); server.close();
  let fail = 0; const bad = (m) => { fail++; console.log('FAIL  ' + m); };
  if (R.error) bad(R.error);
  if (errors.length) bad('page errors: ' + errors.join(' | '));
  console.log('renderer        ', R.renderer);
  console.log('WebGL2          ', R.webgl2, ' float render targets', R.floatTargets, ' framebuffer complete', R.fbComplete, ' GL error', R.glError);
  if (!R.webgl2 || !R.floatTargets || !R.fbComplete) bad('float render targets not available');
  else {
    const rel = (a, b) => Math.abs(a - b) / Math.max(1e-9, Math.abs(b));
    const rows = [['depth sum', R.depth_sum, R.reference.depth_sum], ['depth max', R.depth_max, R.reference.depth_max]];
    for (const k of Object.keys(R.reference.probes)) rows.push(['depth at ' + k, R.probes[k], R.reference.probes[k]]);
    for (const [name, got, want] of rows) {
      const ok = Math.abs(got - want) < 2e-3 || rel(got, want) < 2e-3;
      console.log(name.padEnd(16), got.toFixed(6).padStart(12), 'reference', want.toFixed(6).padStart(12), ok ? 'ok' : 'MISMATCH'); if (!ok) bad(name);
    }
    if (R.depth_min < 0) bad('negative depth');
    console.log('ms per step     ', R.msPerStep.toFixed(3), '(software rendering in CI; not a performance number)');
  }
  console.log(fail ? fail + ' FAILURES' : 'GPU solver matches the reference');
  process.exit(fail ? 1 : 0);
})();
