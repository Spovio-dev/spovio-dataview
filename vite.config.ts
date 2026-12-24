import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    allowedHosts: true,
    proxy: {
      // Forward /api to the Flask backend (127.0.0.1: "localhost" resolves to ::1 on Windows)
      '/api': {
        target: process.env.VITE_DEV_API_TARGET || 'http://127.0.0.1:5000',
        changeOrigin: true,
      },
    },
  },
  plugins: [
    react(),
    mode === "development" && componentTagger(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.PNG', 'apple-touch-icon.png', 'icons/icon-192x192.png', 'icons/icon-512x512.png', 'placeholder.svg'],
      manifest: {
        name: 'Spovio - Smart Sports Video',
        short_name: 'Spovio',
        description: 'Enregistrez, analysez et revivez vos matchs de padel avec Spovio.',
        start_url: '/upload',
        scope: '/',
        display: 'standalone',
        display_override: ['standalone', 'window-controls-overlay', 'fullscreen'],
        background_color: '#090d16',
        theme_color: '#0ea5e9',
        orientation: 'portrait-primary',
        categories: ['sports', 'fitness', 'video', 'analytics'],
        icons: [
          {
            src: '/icons/icon-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icons/icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: '/icons/icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          {
            name: 'Importer un match',
            short_name: 'Import',
            description: 'Importer les CSV d\'un match',
            url: '/upload',
            icons: [{ src: '/icons/icon-192x192.png', sizes: '192x192' }],
          },
        ],
      },
      devOptions: {
        enabled: false,
        suppressWarnings: true,
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,jpg,woff2}'],
        // Large public images the app never displays: served on demand, not precached
        globIgnores: ['**/demo-players/**', '**/letters/**'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\/.*/],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: { maxEntries: 15, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // Strip debug logging from production bundles; console.warn/error stay
  esbuild: mode === 'production' ? { pure: ['console.log', 'console.debug', 'console.info'] } : undefined,
  build: {
    chunkSizeWarningLimit: 1000,
  },
}));
