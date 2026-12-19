import { defineConfig } from 'vitest/config';

// Playwright specs live under tests/e2e and are run by `npm run test:e2e`.
export default defineConfig({
  test: {
    exclude: ['tests/e2e/**', '**/node_modules/**', '**/dist/**'],
  },
});
