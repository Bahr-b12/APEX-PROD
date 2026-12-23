import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Four pages: the simulator (index.html), the hardware build guide (build.html), the phone app for the real car (app.html),
// and the 3D guide to the real car (3d.html).
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        build: resolve(import.meta.dirname, 'build.html'),
        app: resolve(import.meta.dirname, 'app.html'),
        inside: resolve(import.meta.dirname, '3d.html'),
      },
    },
  },
  plugins: [
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['apex.svg', 'icons/*.png'],
      manifest: {
        id: '/app.html',
        name: 'APEX Drive',
        short_name: 'APEX',
        description: 'Drive the real APEX car from your phone.',
        start_url: '/app.html',
        scope: '/',
        display: 'standalone',
        background_color: '#171716',
        theme_color: '#171716',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{html,js,css,woff2,svg,png}'],
        // The installed phone app doesn't need to store the 3D guide.
        globIgnores: ['3d.html', 'assets/{inside,model,parts}-*'],
        navigateFallback: null,
      },
    }),
  ],
});
