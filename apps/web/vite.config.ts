import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  // The port of the local room: the one `pnpm start` listens on, in a worktree from .env at the root.
  const port = process.env.PORT ?? loadEnv(mode, '../..', '').PORT ?? '8787';
  return {
    plugins: [svelte({ configFile: false })],
    // `/api` and its sockets go to the local room (docs/architecture.md section 1).
    server: { proxy: { '/api': { target: `http://localhost:${port}`, ws: true } } },
  };
});
