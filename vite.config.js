import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  define: {
    __VERSION__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' '))
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'Phares France Bumper',
        short_name: 'Phares FB',
        description: 'Phares à commander, ruptures, dropshipping — France Bumper',
        lang: 'fr',
        start_url: './',
        scope: './',
        display: 'standalone',
        // « Partager vers Phares » (Android) : catalogues reçus sur WhatsApp / WeChat
        share_target: {
          action: './partage-recu',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'titre',
            text: 'texte',
            url: 'lien',
            files: [{ name: 'fichiers', accept: ['application/pdf', 'image/*', '.pdf'] }]
          }
        },
        background_color: '#F6F6F6',
        theme_color: '#1B1B1B',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        importScripts: ['push-sw.js'],
        globPatterns: ['**/*.{js,css,html,png,svg,woff2,wasm}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/storage/v1/object/public/photos/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'photos-phares',
              expiration: { maxEntries: 5000, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] }
            }
          },
          {
            urlPattern: ({ url }) => url.hostname.endsWith('cdn.shopify.com'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'images-shopify',
              expiration: { maxEntries: 3000, maxAgeSeconds: 60 * 60 * 24 * 60 },
              cacheableResponse: { statuses: [0, 200] }
            }
          }
        ]
      }
    })
  ]
});
