import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@lamna/types': path.resolve(__dirname, 'packages/types/src/index.ts'),
      '@lamna/parametric': path.resolve(__dirname, 'packages/parametric/src/index.ts'),
    },
  },
  test: {
    include: [
      'tests/unit/**/*.test.ts',
      'tests/3d-engine/**/*.test.ts',
      'tests/integration/**/*.test.ts',
      'web/src/qa/**/*.test.ts',
    ],
    environment: 'node',
    reporters: process.env.CI ? ['default', ['junit', { outputFile: 'qa/reports/junit-vitest-root.xml' }]] : 'default',
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov', 'json-summary'],
      reportsDirectory: 'qa/reports/coverage/root',
    },
  },
});
