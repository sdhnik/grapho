import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { execSync } from 'node:child_process';

const sha = (() => {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return 'local';
  }
})();

// base './': сайт живе на sdhnik.github.io/grapho/, усі шляхи відносні.
export default defineConfig({
  base: './',
  plugins: [preact()],
  define: {
    __BUILD__: JSON.stringify(`${new Date().toISOString().slice(0, 10)} · ${sha}`),
    // адреса сервера на Cloudflare (worker/), для сповіщень і сторінки викладача
    __WORKER__: JSON.stringify(process.env.GRAPHO_WORKER || 'https://grapho.sdhnik.workers.dev'),
  },
  build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0 },
  test: { environment: 'node', include: ['test/**/*.test.js'] },
});
