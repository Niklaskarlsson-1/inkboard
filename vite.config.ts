import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Served from a sub-path on GitHub Pages; override with BASE_PATH.
  base: process.env.BASE_PATH ?? '/',
  plugins: [
    react(),
    // Caches the app so it keeps working offline after the first visit.
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Inkboard',
        short_name: 'Inkboard',
        description: 'A fast whiteboard for diagrams and sketches, right in the browser.',
        theme_color: '#14161b',
        background_color: '#14161b',
        display: 'standalone',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
    }),
  ],
  server: { port: 5180, strictPort: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
});
