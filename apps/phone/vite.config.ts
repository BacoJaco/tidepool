import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [svelte()],
  envDir: '../..',
  server: { port: 5174, strictPort: true },
  build: { target: 'es2022' },
});
