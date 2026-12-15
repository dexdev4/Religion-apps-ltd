import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Shown in Settings, so testers can say which build they have. Matches the Android versionName.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
let commit = '';
try {
  commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
} catch {
  // Not a git checkout.
}
const appVersion = commit ? `${pkg.version}-${commit}` : pkg.version;

/**
 * Writes licenses.txt (Settings → Open-source licenses): every package bundled into the app, with its license
 * text, plus the libraries inside the Android app. Built from the bundle itself, so it stays current.
 */
function thirdPartyNotices(): Plugin {
  const licenseText = (dir: string) => {
    const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
    return file ? readFileSync(join(dir, file), 'utf8').trim() : '';
  };
  return {
    name: 'third-party-notices',
    apply: 'build',
    generateBundle(_options, bundle) {
      const dirs = new Map<string, string>();
      for (const file of Object.values(bundle)) {
        if (file.type !== 'chunk') continue;
        for (const id of file.moduleIds) {
          const m = id.replace(/\\/g, '/').match(/^(.*\/node_modules\/((?:@[^/]+\/)?[^/]+))\//);
          if (m) dirs.set(m[2], m[1]);
        }
      }
      // The fonts arrive through CSS, not JavaScript.
      for (const name of Object.keys((pkg as { dependencies?: Record<string, string> }).dependencies ?? {})) {
        if (name.startsWith('@fontsource')) dirs.set(name, join('node_modules', name));
      }
      const sections = [...dirs.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, dir]) => {
          const meta = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { version?: string; license?: string };
          // A few packages publish no license file; theirs is kept in scripts/notices, taken from their repository.
          const kept = join('scripts/notices', `${name.replace(/^@/, '').replace('/', '__')}-LICENSE.txt`);
          const text = licenseText(dir) || (existsSync(kept) ? readFileSync(kept, 'utf8').trim() : '');
          if (!text) throw new Error(`No license text for ${name}: add ${kept}`);
          return `${name} ${meta.version ?? ''} (${meta.license ?? 'see below'})\n\n${text}`;
        });
      const notices = 'scripts/notices';
      // The voice worker is bundled separately, so its runtime is listed here by hand.
      const ortVersion = (JSON.parse(readFileSync('node_modules/onnxruntime-web/package.json', 'utf8')) as { version: string }).version;
      const voice = [
        `onnxruntime-web ${ortVersion} (MIT)\n` +
          'ONNX Runtime Web runs the voice model. Source: https://github.com/microsoft/onnxruntime\n\n' +
          readFileSync(join(notices, 'onnxruntime-LICENSE.txt'), 'utf8').trim() +
          '\n\nONNX Runtime includes material from third parties, under these notices:\n\n' +
          readFileSync(join(notices, 'onnxruntime-ThirdPartyNotices.txt'), 'utf8').trim(),
        'Kitten TTS nano 0.8 voice model (Apache License 2.0)\n' +
          'By KittenML: https://github.com/KittenML/KittenTTS. Converted for ONNX Runtime by the sherpa-onnx project ' +
          '(https://github.com/k2-fsa/sherpa-onnx). Changed for this app: its weights are stored as 8-bit numbers and ' +
          'its voice tables as 16-bit numbers. The pronunciations it reads were made with espeak-ng when the app was ' +
          'built; espeak-ng itself is not part of the app.\n\n' +
          readFileSync(join(notices, 'apache-2.0.txt'), 'utf8').trim(),
      ];
      const android = [
        'AndroidX Activity, Core, WebKit and the AndroidX libraries they use (Apache License 2.0)\n' +
          'Copyright The Android Open Source Project\n\n' +
          readFileSync(join(notices, 'apache-2.0.txt'), 'utf8').trim(),
        'desugar_jdk_libs (GNU General Public License, version 2, with the Classpath Exception)\n' +
          'Parts of the Java standard library for older Android versions. Source: https://github.com/google/desugar_jdk_libs\n\n' +
          readFileSync(join(notices, 'desugar_jdk_libs-LICENSE.txt'), 'utf8').trim(),
      ];
      const rule = '\n\n' + '-'.repeat(60) + '\n\n';
      const source =
        'Scripture Year is built with the open-source software below. Thank you to everyone who made it.\n\n' +
        'Bible text: the World English Bible, in the public domain, from eBible.org.' +
        rule + sections.join(rule) + rule + "The app's voice" + rule + voice.join(rule) +
        rule + 'In the Android app' + rule + android.join(rule) + '\n';
      if (!existsSync(notices)) throw new Error('scripts/notices is missing');
      this.emitFile({ type: 'asset', fileName: 'licenses.txt', source });
    },
  };
}

// Relative base so the built app works from any folder or static host.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(appVersion) },
  plugins: [
    react(),
    thirdPartyNotices(),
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
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,txt}', 'bible/*.json'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/bible/') && url.pathname.endsWith('.json'),
            handler: 'CacheFirst',
            options: { cacheName: 'bible-text', expiration: { maxEntries: 120 } },
          },
          {
            // The natural voice (about 20 MB with its runtime) is stored the first time it is used, not up front.
            urlPattern: ({ url }) => url.pathname.includes('/voice/') || /\.(wasm|mjs)$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'voice', expiration: { maxEntries: 120 } },
          },
        ],
      },
    }),
  ],
  // The voice worker loads ONNX Runtime as an ES module.
  worker: { format: 'es' },
  build: {
    // The main chunk is mostly the year's content (about 1.9 MB of text). Measured December 2026: Today is ready
    // in about half a second on a phone-sized viewport with the CPU slowed 4x, so it is not split further.
    // three.js is already in its own chunk, loaded only by the Collection screen.
    chunkSizeWarningLimit: 2000,
  },
});
