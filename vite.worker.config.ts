// Builds the Cloudflare Worker (src/save/worker.ts) into dist-worker/worker.js. It is a
// separate build because the Worker checks saves with the app's own block definitions, which
// import their source text through Vite's `?raw`.
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist-worker',
    emptyOutDir: true,
    target: 'es2022',
    minify: false,
    lib: {
      entry: 'src/save/worker.ts',
      formats: ['es'],
      fileName: () => 'worker.js',
    },
  },
});
