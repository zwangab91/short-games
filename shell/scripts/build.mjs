/* Bundles the shell: src/main.ts and src/preload.ts into dist/main.js and dist/preload.js (CommonJS, for
   Electron). A sandboxed preload cannot load other files, so each output is one file. Uses the rolldown
   that Vite already brings to the repo root. */
import { rolldown } from 'rolldown';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const shellDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function buildShell({ quiet = false } = {}) {
  for (const [entry, out] of [['src/main.ts', 'dist/main.js'], ['src/preload.ts', 'dist/preload.js']]) {
    const bundle = await rolldown({
      input: path.join(shellDir, entry),
      platform: 'node',
      external: ['electron', 'steamworks-ffi-node', /^node:/],
      logLevel: 'warn',
    });
    await bundle.write({ file: path.join(shellDir, out), format: 'cjs', sourcemap: false });
    await bundle.close();
    if (!quiet) console.log('built shell/' + out);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildShell();
}
