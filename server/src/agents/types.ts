import type { z } from 'zod';
import type { AgentDescriptor, Finding, Signal } from '@onboarding/shared';
import { severityRank } from '@onboarding/shared';

/** Facts gathered by an agent's deterministic tools before the model is consulted. */
export interface Evidence {
  signals: Signal[];
  facts: Record<string, unknown>;
}

/**
 * An agent = a goal, a typed input, private tools, a reasoning step and an output contract.
 *
 *   investigate()  tools establish facts (never delegated to a model)
 *   instructions   what the model must judge, given those facts
 *   outputSchema   structural contract, enforced on every provider
 *   review()       semantic contract: did the agent really do its job?
 *   mock()         the reasoning step used by the offline provider
 */
export interface Agent<Input, Output> {
  descriptor: AgentDescriptor;
  instructions: string;
  outputSchema: z.ZodType<Output>;
  investigate(input: Input): Evidence;
  /** Returns the problems found. They are sent back to the model on retry. */
  review(output: Output, input: Input, evidence: Evidence): string[];
  mock(input: Input, evidence: Evidence): Output;
}

export type AgentErrorKind =
  | 'timeout'
  | 'provider_error'
  | 'configuration'
  | 'refused'
  | 'invalid_output'
  | 'incomplete_output'
  | 'budget_exhausted';

const RETRYABLE: ReadonlySet<AgentErrorKind> = new Set([
  'timeout',
  'provider_error',
  'invalid_output',
  'incomplete_output',
]);

export class AgentError extends Error {
  readonly kind: AgentErrorKind;
  /** Problems the next attempt should correct. */
  readonly feedback: string[];
  constructor(kind: AgentErrorKind, message: string, feedback: string[] = []) {
    super(message);
    this.name = 'AgentError';
    this.kind = kind;
    this.feedback = feedback;
  }
  get retryable(): boolean {
    return RETRYABLE.has(this.kind);
  }
}

/** Every signal must be reported, at its own severity or higher, and ids must be unique. */
export function reviewFindings(findings: Finding[], signals: Signal[]): string[] {
  const problems: string[] = [];
  const byId = new Map(findings.map((finding) => [finding.id, finding]));
  if (byId.size !== findings.length) problems.push('Finding ids must be unique.');
  for (const signal of signals) {
    const finding = byId.get(signal.id);
    if (!finding) {
      problems.push(`No finding addresses signal "${signal.id}".`);
    } else if (severityRank(finding.severity) < severityRank(signal.severity)) {
      problems.push(`Finding "${signal.id}" must be at least "${signal.severity}".`);
    }
  }
  return problems;
}

export const worstSeverity = (items: readonly { severity: Finding['severity'] }[]): number =>
  items.reduce((worst, item) => Math.max(worst, severityRank(item.severity)), 0);

export const pluralise = (count: number, noun: string): string =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;
