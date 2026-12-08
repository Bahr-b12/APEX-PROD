import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Two pages: the simulator (index.html) and the hardware build guide (build.html).
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        build: resolve(import.meta.dirname, 'build.html'),
      },
    },
  },
});
