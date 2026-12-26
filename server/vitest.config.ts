import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Each file starts its own in-memory PostgreSQL, so give the first hook some room.
  test: { environment: 'node', testTimeout: 15_000, hookTimeout: 60_000, maxWorkers: 3 },
});
