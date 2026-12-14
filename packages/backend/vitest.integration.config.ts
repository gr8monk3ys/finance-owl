import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.integration.{test,spec}.ts'],
    // Every file migrates its own database in beforeAll; with a dozen files in
    // parallel that outlasts the 10s default.
    hookTimeout: 60_000,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
