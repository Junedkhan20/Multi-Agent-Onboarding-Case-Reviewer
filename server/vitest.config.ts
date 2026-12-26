import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Each file starts its own in-memory PostgreSQL, so give the first hook some room
  // and run one file at a time: several databases at once can exhaust a small machine's memory.
  test: { environment: 'node', testTimeout: 15_000, hookTimeout: 60_000, maxWorkers: 1 },
});
