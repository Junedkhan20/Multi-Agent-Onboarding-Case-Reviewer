import type { z } from 'zod';
import type { AgentId } from '@onboarding/shared';

export interface ReasoningRequest {
  agentId: AgentId;
  instructions: string;
  /** The agent's typed input and the evidence its tools gathered. */
  payload: { input: unknown; evidence: unknown };
  outputSchema: z.ZodType;
  /** What was wrong with the previous attempt. */
  feedback: string[];
  /** Offline reasoning, used only by the mock provider. */
  mock: () => unknown;
  signal: AbortSignal;
}

export interface ReasoningResult {
  /** Unvalidated: the runner checks it against the agent's contract. */
  output: unknown;
  usage: { inputTokens: number; outputTokens: number } | null;
}

export interface ReasoningProvider {
  readonly name: string;
  readonly model: string;
  reason(request: ReasoningRequest): Promise<ReasoningResult>;
}
