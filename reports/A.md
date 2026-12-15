# Session A (kit) — reports

Newest entry at the bottom. Each entry says what is on main and how a game switches to it.

## A0 — demo file tool (15 Dec 2026)

**On main:** `npm run demo -- <game>` writes `demos/<game>.html`, one self-contained page the owner can
download and double-click. No server, no network.

How to use it from your game:

1. `npm run demo -- <game>` (from the repo root). It runs your own Vite build with everything inlined,
   opens the result from `file://` in headless Chromium with `?test=1`, and fails if the page requested
   any URL. It prints the size and warns above 5 MB. Commit `demos/<game>.html`.
2. Test the demo file with your own smoke checks: `withPage` in `tools/smoke-lib.cjs` now takes
   `{ file: '<path>.html' }` instead of `{ dir }`. Only the query part of `url` is used
   (`url: '/?test=1&seed=7'` still works), and any request that is not `data:` or `blob:` fails the run.
   `games/_template/test/smoke.cjs` shows the pattern: the same test body runs against `dist/` or, with
   `--file <page>`, against the demo file. Copy that if you want it; nothing changes for you if you don't.
3. Files under `public/assets/`: a path written in full as a string (`'assets/stars.json'`,
   `'./assets/x.png'`) is replaced by a `data:` URL. A path built at run time
   (`'assets/sfx/' + id + '.ogg'`) must go through the new kit export `assetUrl(path)`, which returns the
   inlined `data:` URL in a demo file and the path unchanged everywhere else. `fetch()` of a `data:` URL
   works, so `fetch(assetUrl('assets/stars.json'))` is fine. Limit 2 MB per file. Anything imported from
   code (`import url from './x.png'`, fonts in CSS) is inlined by Vite automatically.
4. The page carries a Content-Security-Policy that allows only inline code and `data:`/`blob:` URLs, so
   it cannot reach the network even by mistake. If your game needs a Web Worker, import it with
   `?worker&inline`; the tool refuses a worker loaded from a file.

Options: `node tools/demo.mjs <game|dir> [--out <file>] [--all-assets] [--no-open] [--quiet]`.
`--all-assets` inlines every public file even if no string in the build names it.

**Verified here:** `npm run demo -- _template` writes `demos/_template.html` (522 kB); the template's
smoke test now builds a demo into `games/_template/out/demo.html`, opens it from `file://`, runs the same
checks as on the HTTP build (steps, seed from the URL, the cube is drawn, HUD from the string table) and
records no network request. Screenshot `games/_template/out/smoke-demo.png` checked by eye: the cube and HUD
draw. A throwaway fixture also proved: `fetch('assets/data.json')` and a runtime-built image path load from
the inlined data; a dynamic `import()` is inlined; a string containing `</script>` and `<!--` survives;
a referenced 3 MB file fails the tool with a list; a `fetch('https://…')` fails the browser check.

**Not verified:** opening the file on a phone (iOS Safari treats downloaded HTML files differently; the
owner's hardware check). Audio from a `data:` URL in Safari.
