import { defineConfig } from 'vite';

export default defineConfig({
  // absolute paths: the app is served at the domain root and deep links
  // like /clay/lucy must still resolve /assets/* correctly
  base: '/',
  build: {
    target: 'esnext',
    outDir: 'dist',
    sourcemap: false,
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
