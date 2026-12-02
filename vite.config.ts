import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  server: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 1000 }, // Three.js pèse ~500 ko à lui seul

  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
