import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Relative paths, so it works at the root of a domain and under a sub-path such as /hand-globe/.
// One page: overlay.html is both the instructions (opened on its own) and the globe (embedded by the bookmark).
export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: { overlay: fileURLToPath(new URL('./overlay.html', import.meta.url)) },
    },
  },
});
