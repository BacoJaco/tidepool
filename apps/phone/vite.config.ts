import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import pkg from '../../package.json' with { type: 'json' };

export default defineConfig({
  plugins: [svelte()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  envDir: '../..',
  server: { port: 5174, strictPort: true },
  build: { target: 'es2022' },
});
