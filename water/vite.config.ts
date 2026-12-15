import { defineConfig } from 'vite';

// The water package's own pages: the pond demo (index.html) and the GPU-against-CPU check page
// (check.html) that test/smoke.cjs drives. Not a library build: games import the TypeScript source.
export default defineConfig({
  root: 'demo',
  base: './',
  build: {
    target: 'es2022',
    outDir: '../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
    rollupOptions: { input: { index: 'demo/index.html', check: 'demo/check.html' } },
  },
  server: { host: '127.0.0.1' },
});
