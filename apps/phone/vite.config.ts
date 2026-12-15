import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import pkg from '../../package.json' with { type: 'json' };
import { bundledPackages } from '../../scripts/bundled-packages.mjs';

/**
 * Builds src/sw.ts to /sw.js and fills in what it keeps offline: every other built file, and a
 * version made from their names (which carry content hashes), so any change makes a new cache.
 */
function serviceWorker(): Plugin {
  return {
    name: 'tidepool-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const sw = bundle['sw.js'];
      if (!sw || sw.type !== 'chunk') throw new Error('sw.js missing from the build');
      const files = Object.keys(bundle)
        // The license list is big and only read in Settings → About: fetched when opened.
        .filter((f) => f !== 'sw.js' && !f.endsWith('.map') && !f.includes('THIRD_PARTY_NOTICES'))
        .map((f) => `/${f}`)
        .sort();
      const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12);
      sw.code = sw.code
        .replaceAll('__PRECACHE__', JSON.stringify(files))
        .replaceAll('__SW_VERSION__', JSON.stringify(version));
      if (sw.imports.length) throw new Error('sw.js must not import other chunks');
    },
  };
}

export default defineConfig({
  plugins: [svelte(), serviceWorker(), bundledPackages('phone')],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  envDir: '../..',
  server: { port: 5174, strictPort: true },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        sw: fileURLToPath(new URL('./src/sw.ts', import.meta.url)),
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
});
