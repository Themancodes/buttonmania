import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: { target: 'es2022', assetsInlineLimit: 0 },
  // `npm run dev` next to `node server/main.ts`: screens reload as they change
  server: { proxy: { '/ws': { target: 'ws://localhost:3000', ws: true } } },
});
