#!/usr/bin/env node
/* Builds the public demo site (GitHub Pages) into one folder.

     node tools/pages.mjs [--out <dir>] [--no-open]

   One page per game that has a demos/<game>.html on main (a session commits that file when its game is
   worth playing), rebuilt from source with VITE_DEMO=1 so a game with a demo cut shows only the cut
   (docs/platform.md, "The browser demo": never the full game). Each page is the same single offline
   file `npm run demo` makes. Plus index.html, a plain list, and .nojekyll.

   Deploying is the owner's call each time (docs/tech.md, section 9): the `pages` workflow runs only when
   started by hand. The index's few lines of text are an AI draft for the owner to rewrite. */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const outIdx = argv.indexOf('--out');
const out = path.resolve(outIdx >= 0 ? argv[outIdx + 1] : path.join(root, '_site'));
const open = !argv.includes('--no-open');

const games = fs
  .readdirSync(path.join(root, 'demos'))
  .filter((f) => f.endsWith('.html'))
  .map((f) => f.slice(0, -5))
  .filter((g) => fs.existsSync(path.join(root, 'games', g, 'package.json')))
  .sort((a, b) => Number(a.startsWith('_')) - Number(b.startsWith('_')) || a.localeCompare(b));
if (games.length === 0) {
  console.error('FAIL  no demos/<game>.html with a matching games/<game>/');
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const built = [];
for (const game of games) {
  const file = path.join(out, `${game}.html`);
  const args = [path.join(root, 'tools', 'demo.mjs'), game, '--out', file, '--quiet'];
  if (!open) args.push('--no-open');
  const res = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', env: { ...process.env, VITE_DEMO: '1' } });
  if (res.status !== 0) {
    console.error(`FAIL  ${game}: the demo build failed, so nothing is deployed`);
    process.exit(1);
  }
  const html = fs.readFileSync(file, 'utf8');
  const title = (html.match(/<title>([^<]*)<\/title>/i)?.[1] ?? game).trim();
  built.push({ game, title, bytes: fs.statSync(file).size });
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const items = built
  .map(({ game, title, bytes }) => {
    const label = game.startsWith('_') ? `${title} (kit test)` : title;
    return `    <li><a href="./${encodeURIComponent(game)}.html">${esc(label)}</a> <span>${(bytes / 1e6).toFixed(1)} MB</span></li>`;
  })
  .join('\n');
const index = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Demos</title>
<style>
  body { margin: 0; min-height: 100vh; background: #101014; color: #ece6d6; font: 1.1rem/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif; display: flex; justify-content: center; }
  main { width: min(36rem, 100% - 2rem); padding: 3rem 0; }
  h1 { font-weight: 600; font-size: 1.6rem; margin: 0 0 .4rem; }
  p { color: #a9a39a; margin: 0 0 2rem; }
  ul { list-style: none; padding: 0; margin: 0; }
  li { margin: 0 0 .8rem; }
  a { display: inline-block; padding: .7rem 1rem; min-width: 12rem; border-radius: .5rem; background: #23232a; color: inherit; text-decoration: none; }
  a:hover, a:focus-visible { background: #33333c; outline: none; }
  span { color: #6f6a63; font-size: .85rem; margin-left: .6rem; }
</style>
</head>
<body>
<main>
  <h1>Demos</h1>
  <p>Work in progress. Each game is one page that works offline once loaded.</p>
  <ul>
${items}
  </ul>
</main>
</body>
</html>
`;
fs.writeFileSync(path.join(out, 'index.html'), index);
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log(`ok    ${path.relative(root, out) || out}: ${built.map((b) => b.game).join(', ')} and index.html`);
