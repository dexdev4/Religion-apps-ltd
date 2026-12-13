import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Shown in Settings, so testers can say which build they have. Matches the Android versionName.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
let commit = '';
try {
  commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
} catch {
  // Not a git checkout.
}
const appVersion = commit ? `${pkg.version}-${commit}` : pkg.version;

// Relative base so the built app works from any folder or static host.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(appVersion) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Scripture Year',
        short_name: 'Scripture Year',
        description: 'The whole Bible in a year: a daily reading, a short quiz and the verses worth remembering.',
        theme_color: '#1f2a44',
        background_color: '#f6f1e8',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Every book is read during the year, so the whole Bible is stored up front and every session works offline.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}', 'bible/*.json'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/bible/') && url.pathname.endsWith('.json'),
            handler: 'CacheFirst',
            options: { cacheName: 'bible-text', expiration: { maxEntries: 120 } },
          },
        ],
      },
    }),
  ],
  build: {
    // The main chunk is mostly the year's content (about 1.9 MB of text). Measured December 2026: Today is ready
    // in about half a second on a phone-sized viewport with the CPU slowed 4x, so it is not split further.
    // three.js is already in its own chunk, loaded only by the Collection screen.
    chunkSizeWarningLimit: 2000,
  },
});
