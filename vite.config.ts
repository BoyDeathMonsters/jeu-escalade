import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  // Chemins relatifs : le jeu marche à la racine comme dans un sous-dossier (GitHub Pages : /jeu-escalade/)
  base: './',
  server: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 1000 }, // Three.js pèse ~500 ko à lui seul

  test: {
    // L'équilibrage sur 52 semaines (9.3) est long : seulement avec « npm run balance »
    include: process.env.npm_lifecycle_event === 'balance' ? ['tests/balance.test.ts'] : ['tests/**/*.test.ts'],
    exclude: process.env.npm_lifecycle_event === 'balance' ? [] : ['tests/balance.test.ts', 'node_modules/**'],
    environment: 'node',
    testTimeout: 30_000,
  },
});
