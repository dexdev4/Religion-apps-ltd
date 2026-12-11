import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Relative base so the built app works from any folder or static host.
export default defineConfig({
  base: './',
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
        // The written months' books are stored up front so their sessions work offline; others are kept once opened.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}', 'bible/{GEN,EXO,LEV,NUM,DEU,JOS,JDG,RUT,1SA,2SA,1KI,2KI,1CH,2CH,EZR,NEH,TOB,JDT,EST,ESG,1MA,2MA,JOB,PSA,PRO,WIS,ECC,SNG,SIR,ISA,JER,LAM,BAR,EZK,DAN,DAG,HOS,JOL,AMO,OBA,JON,MIC,NAM,HAB,ZEP,HAG,ZEC,MAL,JHN,ACT,ROM,1CO,2CO,GAL,EPH,PHP,COL,1TH,2TH,1TI,2TI,TIT,PHM,HEB,JAS,1PE,2PE,1JN,2JN,3JN,JUD,REV}.json'],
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
    chunkSizeWarningLimit: 1200,
  },
});
