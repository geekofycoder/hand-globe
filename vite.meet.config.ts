import { defineConfig } from 'vite';

// The Google Meet build: one self-contained script, run inside Meet's page by the bookmark. Built after the main site, into the
// same folder, without clearing it.
export default defineConfig({
  base: './',
  publicDir: false,
  build: {
    emptyOutDir: false,
    outDir: 'dist',
    target: 'es2022',
    lib: { entry: 'src/meet/main.ts', formats: ['iife'], name: 'HandGlobeMeet', fileName: () => 'meet.js' },
  },
});
