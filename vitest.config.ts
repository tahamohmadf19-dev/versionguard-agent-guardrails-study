import os from 'node:os';
import { defineConfig } from 'vitest/config';

// AMEND-002: Adaptive resource-aware worker cap when available RAM is < 4 GB
const freeRamGb = os.freemem() / (1024 * 1024 * 1024);
const adaptiveMaxWorkers = freeRamGb < 4.0 ? 1 : 2;

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['node_modules', 'dist', 'fixtures/**'],
    environment: 'node',
    pool: 'forks',
    maxWorkers: adaptiveMaxWorkers,
    testTimeout: 30000,
    hookTimeout: 30000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/index.ts', 'src/contracts/types.ts'],
      reporter: ['text', 'json-summary']
    }
  }
});
