import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    open: false,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    copyPublicDir: false, // public/ holds only the private local map, which must never reach dist/
  },
});
