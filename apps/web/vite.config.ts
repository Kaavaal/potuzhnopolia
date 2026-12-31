import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [svelte({ configFile: false })],
  // `/api` and its sockets go to the local room (docs/architecture.md section 1).
  server: { proxy: { '/api': { target: 'http://localhost:8787', ws: true } } },
});
