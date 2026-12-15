#!/usr/bin/env node
/* Runs a game in the desktop shell (docs/tech.md, section 6).

     npm run desktop -- <game>                  build the game and the shell, open it in Electron
     npm run desktop -- <game> --self-test      the launch test: two launches, results in games/<game>/out/desktop/
     npm run desktop -- <game> --query=?test=1&seed=7
     npm run desktop -- <game> --exe=<file>     run a packaged build (from npm run desktop:package) instead
   Other flags: --no-build (use the existing dist/), --gpu (self-test on the real GPU; default is software GL).

   The shell has its own package.json and lockfile, outside the root workspaces, so a root `npm ci` never
   downloads Electron. The first run here installs it (shell/node_modules, about 300 MB).
   The Steamworks SDK files are optional: put redistributable_bin/ in steamworks_sdk/ at the repo root
   (never committed) and run Steam to test achievements and the overlay; without them Steam is off. */
import { execFileSync, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as net from 'node:net';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const shellDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(shellDir, '..');
const argv = process.argv.slice(2);
const opt = (name) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit === undefined ? undefined : hit.slice(name.length + 3);
};
const has = (name) => argv.includes(`--${name}`);
const game = argv.find((a) => !a.startsWith('--'));
if (!game) {
  console.error('usage: npm run desktop -- <game> [--self-test] [--query=?test=1] [--exe=<packaged exe>] [--no-build] [--gpu]');
  process.exit(2);
}
const gameDir = path.join(root, 'games', game);
if (!fs.existsSync(gameDir)) {
  console.error(`FAIL  no game folder games/${game}`);
  process.exit(2);
}
const exe = opt('exe') ? path.resolve(opt('exe')) : null;
const selfTest = has('self-test');

/** Installs the shell's own dependencies when they are missing (and Electron's binary, if its download was skipped). */
export function ensureShellDeps() {
  const electronDir = path.join(shellDir, 'node_modules', 'electron');
  if (!fs.existsSync(electronDir)) {
    console.log('      installing the shell\'s dependencies (Electron, electron-builder, Steam binding) into shell/node_modules');
    execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: shellDir, stdio: 'inherit' });
  }
  if (!fs.existsSync(path.join(electronDir, 'path.txt'))) execFileSync(process.execPath, [path.join(electronDir, 'install.js')], { cwd: electronDir, stdio: 'inherit' });
}

function configFile() {
  const file = path.join(shellDir, 'build', `${game}.json`);
  if (fs.existsSync(file)) return file;
  const tmp = path.join(os.tmpdir(), `short-shell-${game}.json`);
  fs.writeFileSync(tmp, JSON.stringify({ game, productName: game, appId: 0 }, null, 2));
  console.log(`      no shell/build/${game}.json: running without Steam (add one with "appId": 480 to test Steam)`);
  return tmp;
}

function sdkDir() {
  const dir = path.join(root, 'steamworks_sdk');
  return fs.existsSync(path.join(dir, 'redistributable_bin')) ? dir : null;
}

/** The command line for one launch: the packaged exe, or Electron with the shell's main.js. */
function command(query, extra = []) {
  const args = [];
  if (exe) args.push(exe);
  else {
    const electron = createRequire(path.join(shellDir, 'package.json'))('electron');
    args.push(electron, path.join(shellDir, 'dist', 'main.js'), `--game-dir=${path.join(gameDir, 'dist')}`, `--config=${configFile()}`);
    const sdk = sdkDir();
    if (sdk) args.push(`--sdk-dir=${sdk}`);
  }
  if (query) args.push(`--query=${query}`);
  args.push(...extra);
  // Chromium will not run its sandbox as root (containers); everywhere else the sandbox stays on.
  if (process.platform === 'linux' && process.getuid && process.getuid() === 0) args.push('--no-sandbox');
  // No display (CI, containers): a virtual one.
  if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) args.unshift('xvfb-run', '-a', '-s', '-screen 0 1920x1080x24');
  return args;
}

function launch(query, env, timeoutMs, extra = []) {
  const [cmd, ...args] = command(query, extra);
  return new Promise((resolve) => {
    const childEnv = { ...process.env, ...env };
    delete childEnv.NODE_OPTIONS; // Electron refuses some Node options (e.g. --use-openssl-ca) and warns
    delete childEnv.ELECTRON_RUN_AS_NODE;
    const child = spawn(cmd, args, { cwd: root, env: childEnv, stdio: ['ignore', 'inherit', 'inherit'] });
    let timer = null;
    if (timeoutMs) {
      timer = setTimeout(() => {
        console.error(`FAIL  the shell did not exit within ${timeoutMs / 1000} s`);
        child.kill('SIGKILL');
      }, timeoutMs);
    }
    child.on('exit', (code, signal) => {
      if (timer) clearTimeout(timer);
      resolve(code ?? (signal ? 128 : 1));
    });
  });
}

ensureShellDeps();
if (!exe) {
  const { buildShell } = await import('./build.mjs');
  await buildShell({ quiet: true });
  if (!has('no-build')) execFileSync('npm', ['run', 'build', '-w', `games/${game}`], { cwd: root, stdio: selfTest ? 'ignore' : 'inherit' });
}

if (!selfTest) {
  process.exit(await launch(opt('query') ?? '', {}, 0));
}

/* The launch test: two launches sharing one saves folder. */
const out = path.join(gameDir, 'out', 'desktop');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'short-shell-userdata-'));
const env = { SHORT_SELF_TEST: out, SHORT_USER_DATA: userData, ...(has('gpu') ? {} : { SHORT_SOFTWARE_GL: '1' }) };
let failures = 0;
/* Rule 7, no network at run time: every connection Chromium makes goes to this local proxy, which
   records it and drops it. The game's own blocked requests never get this far. */
const connections = [];
const proxy = net.createServer((sock) => {
  sock.once('data', (buf) => {
    connections.push(String(buf).split('\r\n')[0].slice(0, 120));
    sock.destroy();
  });
  sock.on('error', () => {});
});
await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
const proxyArgs = [`--proxy-server=http://127.0.0.1:${proxy.address().port}`, '--proxy-bypass-list=<-loopback>'];
console.log(`      ${exe ? 'packaged build ' + path.relative(root, exe) : 'shell from source'}; saves in ${userData}`);
for (const phase of [1, 2]) {
  console.log(`      launch ${phase}`);
  const t0 = Date.now();
  const code = await launch(opt('query') ?? '?test=1&seed=7', { ...env, SHORT_SELF_TEST_PHASE: String(phase) }, 120_000, proxyArgs);
  const resultFile = path.join(out, `result-${phase}.json`);
  if (!fs.existsSync(resultFile)) {
    console.error(`FAIL  launch ${phase} wrote no results (exit code ${code})`);
    failures++;
    break;
  }
  const result = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
  for (const c of result.checks) if (!c.ok) failures++;
  if (code !== 0) {
    console.error(`FAIL  launch ${phase}: quitting from the game should end the process with code 0 (got ${code})`);
    failures++;
  } else console.log(`ok    launch ${phase}: quit from the game ended the process (code 0) after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
proxy.close();
if (connections.length) {
  console.error(`FAIL  the shell made ${connections.length} network connection(s): ${[...new Set(connections)].join(' | ')}`);
  failures++;
} else console.log('ok    no network connections from the shell in either launch');
const saves = path.join(userData, 'saves');
console.log('      saves folder after both launches: ' + (fs.existsSync(saves) ? fs.readdirSync(saves).join(', ') : '(none)'));
console.log(`      screenshots: ${path.relative(process.cwd(), path.join(out, 'shot-1.png'))}, shot-2.png`);
fs.rmSync(userData, { recursive: true, force: true });
console.log(failures ? `FAIL  ${failures} check(s) failed` : 'ok    desktop self-test passed');
process.exit(failures ? 1 : 0);
