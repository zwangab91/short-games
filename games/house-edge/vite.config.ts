import { defineConfig } from 'vite';

// base './' keeps every URL relative, so the same build runs from a web host, an itch.io zip,
// and file:// inside the desktop shell.
export default defineConfig({
  base: './',
  // three.js alone is about 530 kB minified, so the default 500 kB warning is noise here.
  build: { target: 'es2022', outDir: 'dist', emptyOutDir: true, sourcemap: true, chunkSizeWarningLimit: 1500 },
  server: { host: '127.0.0.1' },
});
