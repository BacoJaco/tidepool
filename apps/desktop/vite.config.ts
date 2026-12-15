import { resolve } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import pkg from '../../package.json' with { type: 'json' };
import { bundledPackages } from '../../scripts/bundled-packages.mjs';

// Tauri expects a fixed port and must not have Vite clear the Rust compiler output.
export default defineConfig({
  plugins: [svelte(), bundledPackages('desktop')],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  clearScreen: false,
  envDir: '../..',
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      // Two entry points: the always-alive host window and the thin popup (§4, §6.1).
      input: {
        host: resolve(import.meta.dirname, 'index.html'),
        popup: resolve(import.meta.dirname, 'popup.html'),
      },
    },
  },
});
