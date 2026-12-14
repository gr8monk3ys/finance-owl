import { defineConfig } from 'vitest/config';
import base from './vitest.config';

// Service logic is tested against Postgres (*.integration.spec.ts), so coverage is
// only meaningful over unit and integration specs together. Needs TEST_DATABASE_URL.
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    exclude: [],
    hookTimeout: 30000,
    coverage: {
      ...base.test?.coverage,
      // Ratchet, not an aspiration: these are the levels the suite
      // actually reaches today. Raise them as coverage improves rather than starting red.
      thresholds: {
        lines: 48,
        branches: 42,
        functions: 37,
        statements: 48,
      },
    },
  },
});
