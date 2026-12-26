import type { FaultInjection } from '@onboarding/shared';
import { AgentError } from '../agents/types';
import type { ReasoningProvider } from './types';

/** Demo and test decorator: makes one agent misbehave, leaving all other code paths real. */
export function withFault(provider: ReasoningProvider, fault: FaultInjection): ReasoningProvider {
  let remaining = fault.persistence === 'once' ? 1 : Number.POSITIVE_INFINITY;
  return {
    name: provider.name,
    model: provider.model,
    async reason(request) {
      if (request.agentId !== fault.agentId || remaining <= 0) return provider.reason(request);
      remaining -= 1;
      switch (fault.kind) {
        case 'error':
          throw new AgentError('provider_error', 'Injected fault: the AI provider returned an error');
        case 'timeout':
          throw new AgentError('timeout', 'Injected fault: the agent timed out');
        case 'incomplete_output': {
          const { output, usage } = await provider.reason(request);
          // Drop half the contract, as a truncated model reply would.
          const entries = Object.entries(output as Record<string, unknown>);
          return { output: Object.fromEntries(entries.slice(0, Math.floor(entries.length / 2))), usage };
        }
      }
    },
  };
}
