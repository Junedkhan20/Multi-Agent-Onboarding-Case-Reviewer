import { setTimeout as sleep } from 'node:timers/promises';
import type { ReasoningProvider } from './types';

/** Deterministic and offline. `latencyMs` only makes the live trace readable. */
export function createMockProvider(latencyMs = 0): ReasoningProvider {
  return {
    name: 'mock',
    model: 'deterministic-rules-v1',
    async reason({ mock, signal }) {
      if (latencyMs > 0) await sleep(latencyMs, undefined, { signal });
      return { output: mock(), usage: null };
    },
  };
}
