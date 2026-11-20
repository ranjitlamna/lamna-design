import { defineConfig } from 'vitest/config';
import path from 'node:path';

/** Fast unit tests (no DB globalSetup). */
export default defineConfig({
  resolve: {
    alias: {
      '@lamna/types': path.resolve(__dirname, '../packages/types/src/index.ts'),
      '@lamna/parametric': path.resolve(__dirname, '../packages/parametric/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./test/setup.ts'],
  },
});
