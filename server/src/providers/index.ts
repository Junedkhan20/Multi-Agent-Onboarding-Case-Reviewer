import type { Config } from '../config';
import { createAnthropicProvider } from './anthropic';
import { createMockProvider } from './mock';
import type { ReasoningProvider } from './types';

export function createProvider(config: Config): ReasoningProvider {
  const useClaude =
    config.AI_PROVIDER === 'anthropic' || (config.AI_PROVIDER === 'auto' && config.ANTHROPIC_API_KEY !== '');
  return useClaude
    ? createAnthropicProvider(config.ANTHROPIC_MODEL, config.ANTHROPIC_API_KEY)
    : createMockProvider(350);
}
