import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon-180.png', 'icon-512.png', 'aerodromes.json'],
      manifest: {
        name: 'Carnet de vol',
        short_name: 'Carnet',
        description: 'Carnet de vol électronique (AMC1 FCL.050)',
        lang: 'fr',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0f1f33',
        theme_color: '#0f1f33',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,json,woff2}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
        // Tuiles de carte gardées en cache pour l'usage hors connexion
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/([a-z]\.)?(basemaps\.cartocdn\.com|tile\.openstreetmap\.org|server\.arcgisonline\.com|tile\.opentopomap\.org)\//,
            handler: 'CacheFirst',
            options: { cacheName: 'tuiles', expiration: { maxEntries: 4000, maxAgeSeconds: 90 * 24 * 3600 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
  build: { chunkSizeWarningLimit: 2000 },
  define: { __APP_VERSION__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')) },
});
