#!/usr/bin/env node
/* Demo file tool (docs/demo-sprint.md, section 5).

   Builds one game and writes a single self-contained HTML page the owner can download and
   double-click: no server, no network.

     npm run demo -- <game>                  writes demos/<game>.html
     node tools/demo.mjs <game|dir> [--out <file>] [--all-assets] [--no-open] [--quiet]

   <game>        a folder name under games/, or a path to a game folder (`.` from inside one)
   --out         where to write the page (default demos/<game>.html at the repo root)
   --all-assets  inline every file in the build's public folder, referenced or not
   --no-open     skip the headless-browser check at the end (it needs Playwright)
   --quiet       print only problems and the final line

   What it does:
   1. Runs the game's own Vite build with dynamic imports inlined (one script, at most one
      stylesheet), no source maps, and every file the code imports inlined as a data: URL.
   2. Inlines every local script and stylesheet into index.html. A module script with a src does
      not load from file://; an inline one does. `</script` and `<!--` inside code are escaped, and
      the escaped script is parsed by Node to prove it is still valid.
   3. Inlines each file from public/ (public/assets/...) that the build references, up to 2 MB
      each, as a data: URL. A quoted path in the code is replaced in place; the kit's assetUrl()
      also looks paths up in window.__shortAssets, for code that builds the path at run time.
   4. Adds a Content-Security-Policy that allows only inline code and data:/blob: URLs, so the page
      cannot reach the network even by mistake.
   5. Fails with a list if anything could not be inlined or the page still names a URL that is not
      data: or blob:. Then opens the page from file:// in headless Chromium with ?test=1 and fails
      if it requested anything.
   6. Prints the size; warns above 5 MB.                                                          */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

const MAX_ASSET = 2 * 1024 * 1024;
const WARN_TOTAL = 5 * 1024 * 1024;
const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' data: blob:",
  "style-src 'unsafe-inline' data: blob:",
  'img-src data: blob:',
  'media-src data: blob:',
  'font-src data: blob:',
  'connect-src data: blob:',
  'worker-src data: blob:',
  "frame-src 'none'",
].join('; ');

const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.avif': 'image/avif', '.ktx2': 'image/ktx2',
  '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav', '.flac': 'audio/flac', '.opus': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.json': 'application/json', '.txt': 'text/plain', '.csv': 'text/csv', '.tsv': 'text/tab-separated-values',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm', '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html',
};

// ---------------------------------------------------------------- arguments
const argv = process.argv.slice(2);
const flags = new Set(argv.filter((a) => a.startsWith('--')));
const outIdx = argv.indexOf('--out');
const outArg = outIdx >= 0 ? argv[outIdx + 1] : null;
const positional = argv.filter((a, i) => !a.startsWith('--') && !(outIdx >= 0 && i === outIdx + 1));
const quiet = flags.has('--quiet');
const log = (...a) => { if (!quiet) console.log(...a); };

if (positional.length !== 1 || flags.has('--help')) {
  console.error('usage: npm run demo -- <game>   (or node tools/demo.mjs <game|dir> [--out file] [--all-assets] [--no-open] [--quiet])');
  process.exit(2);
}

function findGame(arg) {
  const byName = path.join(root, 'games', arg);
  if (fs.existsSync(path.join(byName, 'index.html'))) return byName;
  const byPath = path.resolve(arg);
  if (fs.existsSync(path.join(byPath, 'index.html'))) return byPath;
  const names = fs.existsSync(path.join(root, 'games')) ? fs.readdirSync(path.join(root, 'games')) : [];
  console.error(`FAIL  no game "${arg}": expected games/${arg}/index.html. Games: ${names.join(', ')}`);
  process.exit(2);
}

const gameDir = findGame(positional[0]);
const game = path.basename(gameDir);
const outFile = outArg ? path.resolve(outArg) : path.join(root, 'demos', game + '.html');

// ---------------------------------------------------------------- 1. build
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `short-demo-${game}-`));
const problems = [];
const notes = [];

try {
  const { build } = await import('vite');
  const configFile = ['vite.config.ts', 'vite.config.mts', 'vite.config.js', 'vite.config.mjs']
    .map((f) => path.join(gameDir, f))
    .find((f) => fs.existsSync(f));
  await build({
    root: gameDir,
    configFile: configFile ?? false,
    mode: 'production',
    logLevel: quiet ? 'error' : 'warn',
    base: './',
    build: {
      outDir: tmp,
      emptyOutDir: true,
      sourcemap: false,
      cssCodeSplit: false,
      copyPublicDir: true,
      reportCompressedSize: false,
      modulePreload: { polyfill: false },
      // Anything the code imports (images, fonts, audio) becomes a data: URL inside the bundle.
      assetsInlineLimit: (_file, content) => content.length <= MAX_ASSET,
      rolldownOptions: { output: { codeSplitting: false } },
    },
  });
} catch (e) {
  console.error(`FAIL  vite build of ${game} failed: ${e && e.message ? e.message : e}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(1);
}

// ---------------------------------------------------------------- 2. collect the build
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : [p];
  });
}
const rel = (f) => path.relative(tmp, f).split(path.sep).join('/');
const isLocal = (u) => !!u && !/^(data:|blob:|#|javascript:|about:|mailto:)/i.test(u) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(u) && !u.startsWith('//');
const isRemote = (u) => /^([a-z][a-z0-9+.-]*:)?\/\//i.test(u);
const localPath = (u) => decodeURIComponent(u.split(/[?#]/)[0]).replace(/^\.?\//, '');
const dataUrl = (file) => `data:${MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'};base64,${fs.readFileSync(file).toString('base64')}`;

let html = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8');
const used = new Set(['index.html']);
const scripts = [];
const styles = [];

// Scripts: <script type="module" crossorigin src="./assets/index-abc.js"></script>
html = html.replace(/<script\b([^>]*?)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (whole, a, src, b) => {
  if (!isLocal(src)) { problems.push(`index.html loads a remote script: ${src}`); return whole; }
  const file = path.join(tmp, localPath(src));
  if (!fs.existsSync(file)) { problems.push(`index.html names a script that the build did not write: ${src}`); return whole; }
  used.add(rel(file));
  const isModule = /type\s*=\s*["']module["']/i.test(a + b);
  scripts.push({ file, isModule });
  return `<!--demo:script:${scripts.length - 1}-->`;
});

// Links: stylesheets are inlined, module preloads dropped, icons and anything else made data: URLs.
html = html.replace(/<link\b[^>]*>/gi, (tag) => {
  const href = (tag.match(/\bhref\s*=\s*["']([^"']+)["']/i) || [])[1];
  const relAttr = ((tag.match(/\brel\s*=\s*["']([^"']+)["']/i) || [])[1] || '').toLowerCase();
  if (!href) return tag;
  if (relAttr.includes('modulepreload') || relAttr.includes('preload') || relAttr.includes('prefetch')) {
    if (isLocal(href)) used.add(localPath(href));
    return '';
  }
  if (!isLocal(href)) {
    if (isRemote(href)) problems.push(`index.html links a remote file: ${href}`);
    return tag;
  }
  const file = path.join(tmp, localPath(href));
  if (!fs.existsSync(file)) { problems.push(`index.html links a file the build did not write: ${href}`); return tag; }
  used.add(rel(file));
  if (relAttr.includes('stylesheet')) {
    styles.push(file);
    return `<!--demo:style:${styles.length - 1}-->`;
  }
  if (fs.statSync(file).size > MAX_ASSET) { problems.push(`${rel(file)} is over 2 MB and cannot be inlined`); return tag; }
  return tag.replace(href, dataUrl(file));
});

if (scripts.filter((s) => s.isModule).length > 1) problems.push(`the build has ${scripts.length} entry scripts; expected one`);
if (styles.length > 1) notes.push(`${styles.length} stylesheets (expected at most one); all inlined`);

let js = scripts.map((s) => fs.readFileSync(s.file, 'utf8'));
let css = styles.map((f) => fs.readFileSync(f, 'utf8'));
const stripMaps = (s) => s.replace(/\n?\/[/*][#@] sourceMappingURL=[^\n]*/g, '');
js = js.map(stripMaps);
css = css.map(stripMaps);

// ---------------------------------------------------------------- 3. public files
const others = walk(tmp).filter((f) => !used.has(rel(f)) && !scripts.some((s) => s.file === f) && !styles.includes(f));
const allText = () => [html, ...js, ...css].join('\n');
const assetMap = {};
let inlinedCount = 0;
let inlinedBytes = 0;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Files that differ only in extension (coin.ogg and coin.m4a, the Safari copy) travel together: the
// code names one and the kit's audio loader picks the other where the first cannot play, so both go
// into window.__shortAssets and the path in the code is left alone for assetUrl() to resolve.
const stemOf = (r) => r.replace(/\.[^./]+$/, '');
const groups = new Map();
for (const file of others) {
  const k = stemOf(rel(file));
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(file);
}
for (const files of groups.values()) {
  const text = allText();
  const info = files.map((file) => {
    const r = rel(file);
    const base = path.basename(r);
    const literal = new RegExp(`(["'\`(])(?:\\.?/)?${escapeRe(r)}(["'\`)])`, 'g');
    const byPath = literal.test(text);
    return { file, r, base, literal, byPath, byName: !byPath && text.includes(base) };
  });
  const together = files.length > 1;
  const groupUsed = info.some((f) => f.byPath || f.byName);
  for (const f of info) {
    const wanted = f.byPath || f.byName || (together && groupUsed) || flags.has('--all-assets');
    if (!wanted) {
      if (!f.base.startsWith('.')) notes.push(`left out ${f.r} (${fmt(fs.statSync(f.file).size)}): nothing in the build names it`);
      continue;
    }
    const size = fs.statSync(f.file).size;
    if (size > MAX_ASSET) {
      problems.push(`${f.r} is ${fmt(size)}, over the 2 MB limit for inlining`);
      continue;
    }
    const url = dataUrl(f.file);
    inlinedCount++;
    inlinedBytes += size;
    if (f.byPath && !together) {
      const swap = (s) => s.replace(new RegExp(f.literal.source, 'g'), (_w, q1, q2) => q1 + url + q2);
      html = swap(html);
      js = js.map(swap);
      css = css.map(swap);
    }
    // Paths built at run time (`'assets/sfx/' + id + '.ogg'`) go through the kit's assetUrl().
    if (!f.byPath || f.byName || together || flags.has('--all-assets')) assetMap[f.r] = url;
  }
}

// ---------------------------------------------------------------- 5a. static check for URLs left behind
for (const [i, s] of css.entries()) {
  for (const m of s.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
    if (!/^(data:|blob:|#)/i.test(m[1])) problems.push(`stylesheet ${i + 1} still points at ${m[1]}`);
  }
  for (const m of s.matchAll(/@import\s+(?:url\()?["']?([^"');]+)/gi)) problems.push(`stylesheet ${i + 1} imports ${m[1]}`);
}
for (const [i, s] of js.entries()) {
  for (const m of s.matchAll(/["'`](?:\.?\/)?(assets\/[^"'`\s]+\.[a-z0-9]{1,5})["'`]/gi)) {
    if (!assetMap[m[1]]) problems.push(`script ${i + 1} names ${m[1]}, which is not in the page (missing from the build, or too large)`);
  }
  if (/new\s+(?:Shared)?Worker\s*\(\s*new\s+URL\(\s*["'`](?!data:|blob:)/.test(s)) {
    problems.push(`script ${i + 1} starts a worker from a file; import it with "?worker&inline" instead`);
  }
}
const skeleton = html.replace(/<!--demo:(script|style):\d+-->/g, '');
for (const m of skeleton.matchAll(/\b(src|href|poster|srcset)\s*=\s*["']([^"']+)["']/gi)) {
  if (!/^(data:|blob:|#|javascript:)/i.test(m[2])) problems.push(`index.html still points at ${m[2]} (${m[1]})`);
}

// ---------------------------------------------------------------- 2b. escape and verify the scripts
function escapeScript(code) {
  return code.replace(/<\/script/gi, (m) => '<\\/' + m.slice(2)).replace(/<!--/g, '\\x3C!--');
}
js = js.map(escapeScript);
css = css.map((s) => s.replace(/<\/style/gi, (m) => '<\\/' + m.slice(2)));
for (const [i, code] of js.entries()) {
  if (!scripts[i].isModule) continue;
  const probe = path.join(tmp, `__check_${i}.mjs`);
  fs.writeFileSync(probe, code);
  const res = spawnSync(process.execPath, ['--check', probe], { encoding: 'utf8' });
  if (res.status !== 0) problems.push(`script ${i + 1} no longer parses after escaping: ${(res.stderr || '').split('\n').slice(0, 5).join(' ')}`);
}

// ---------------------------------------------------------------- 4. assemble
html = html.replace(/<!--demo:script:(\d+)-->/g, (_w, i) => {
  const s = scripts[Number(i)];
  return `<script${s.isModule ? ' type="module"' : ''}>${js[Number(i)]}</script>`;
});
html = html.replace(/<!--demo:style:(\d+)-->/g, (_w, i) => `<style>${css[Number(i)]}</style>`);
const head = [
  `<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
  `<meta name="short-demo" content="${game}; built ${new Date().toISOString().slice(0, 10)} by tools/demo.mjs">`,
  Object.keys(assetMap).length ? `<script>window.__shortAssets=${JSON.stringify(assetMap).replace(/</g, '\\u003c')};</script>` : '',
].filter(Boolean).join('\n');
if (/<meta\s+charset[^>]*>/i.test(html)) html = html.replace(/<meta\s+charset[^>]*>/i, (m) => m + '\n' + head);
else if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (m) => m + '\n<meta charset="utf-8">\n' + head);
else problems.push('index.html has no <head>');

fs.rmSync(tmp, { recursive: true, force: true });

function fmt(n) {
  return n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(2) + ' MB' : (n / 1024).toFixed(0) + ' kB';
}

if (problems.length) {
  console.error(`FAIL  demo for ${game}: ${problems.length} problem(s), nothing written`);
  for (const p of problems) console.error('      ' + p);
  for (const n of notes) console.error('      note: ' + n);
  process.exit(1);
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, html);
const size = Buffer.byteLength(html);
for (const n of notes) log('      note: ' + n);
log(`      ${inlinedCount} public file(s) inlined (${fmt(inlinedBytes)})`);

// ---------------------------------------------------------------- 5b. open it from file:// and watch the network
if (!flags.has('--no-open')) {
  let playwright = null;
  try {
    playwright = require('playwright');
  } catch {
    log('      skipped the browser check: Playwright not found');
  }
  if (playwright) {
    const { GL_ARGS } = require('./smoke-lib.cjs');
    const browser = await playwright.chromium.launch({ args: GL_ARGS });
    const page = await browser.newPage();
    const href = pathToFileURL(outFile).href;
    const requests = [];
    const errors = [];
    page.on('request', (r) => {
      const u = r.url();
      if (!/^(data:|blob:)/.test(u) && u.split(/[?#]/)[0] !== href) requests.push(u);
    });
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      if (/Content Security Policy/i.test(m.text())) requests.push('blocked by the page policy: ' + m.text());
      else errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(String(e)));
    try {
      await page.goto(href + '?test=1', { waitUntil: 'load', timeout: 30000 });
      await page.waitForFunction(() => window.__test, null, { timeout: 15000 }).catch(() => errors.push('window.__test did not appear within 15 s'));
      await page.waitForTimeout(300);
    } catch (e) {
      errors.push('could not open the page: ' + (e && e.message ? e.message : e));
    }
    await browser.close();
    for (const e of errors) console.log('      warn: page error with ?test=1: ' + e);
    if (requests.length) {
      console.error(`FAIL  ${path.relative(process.cwd(), outFile)} requested ${requests.length} URL(s) when opened from file://:`);
      for (const u of requests) console.error('      ' + u);
      fs.rmSync(outFile, { force: true });
      process.exit(1);
    }
    log('      opened from file:// in headless Chromium: no network requests');
  }
}

const shown = path.relative(process.cwd(), outFile) || outFile;
console.log(`ok    ${shown}  ${fmt(size)}${size > WARN_TOTAL ? '  WARNING: over 5 MB' : ''}`);
