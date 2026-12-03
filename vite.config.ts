import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [
    react(),
    !isSsrBuild && VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        id: '/',
        name: 'Pawdesk · Pet Care Booking',
        short_name: 'Pawdesk',
        description: 'Booking and scheduling for pet-care businesses.',
        start_url: '/app',
        scope: '/',
        display: 'standalone',
        theme_color: '#ffffff',
        background_color: '#f7f7fa',
        icons: [
          { src: '/pawdesk-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pawdesk-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pawdesk-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
        // Serve route-specific HTML from Express when online, including for the storefront.
        directoryIndex: null,
        navigateFallback: null,
        runtimeCaching: [{
          urlPattern: ({ request, sameOrigin, url }) =>
            sameOrigin && request.mode === 'navigate' && !/^\/api(?:\/|$)/.test(url.pathname),
          handler: 'NetworkOnly',
          options: { precacheFallback: { fallbackURL: 'index.html' } },
        }],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: { assetsInlineLimit: 0 },
  server: { proxy: { '/api': { target: 'http://localhost:3001', changeOrigin: false } } },
}));
