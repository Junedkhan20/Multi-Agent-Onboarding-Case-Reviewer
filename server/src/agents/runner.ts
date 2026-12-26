import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import type { ReasoningProvider } from '../providers/types';
import { type Agent, AgentError } from './types';

export interface AttemptRecord {
  attempt: number;
  input: unknown;
  output: unknown;
  error: AgentError | null;
  durationMs: number;
  usage: { inputTokens: number; outputTokens: number } | null;
}

export interface RunnerOptions {
  provider: ReasoningProvider;
  maxAttempts: number;
  timeoutMs: number;
  retryBaseMs: number;
  /** Aborted when the whole workflow runs out of time. */
  workflowSignal: AbortSignal;
  /** Claims one unit of the workflow's execution budget; false when none is left. */
  claimExecution: () => boolean;
  onAttempt: (record: AttemptRecord) => Promise<void>;
  onRetry: (nextAttempt: number, delayMs: number) => Promise<void>;
}

/** Rejects when the signal aborts, even if the provider ignores the signal. */
function rejectOnAbort(signal: AbortSignal): { promise: Promise<never>; dispose: () => void } {
  let listener = () => {};
  const promise = new Promise<never>((_, reject) => {
    listener = () => reject(new AgentError('timeout', 'The agent exceeded its time limit'));
    if (signal.aborted) listener();
    else signal.addEventListener('abort', listener, { once: true });
  });
  promise.catch(() => {});
  return { promise, dispose: () => signal.removeEventListener('abort', listener) };
}

/**
 * Runs one agent: gather evidence, reason, validate, and retry with feedback.
 * Resolves with a contract-checked output or rejects with the last AgentError.
 */
export async function runAgent<Input, Output>(
  agent: Agent<Input, Output>,
  input: Input,
  options: RunnerOptions,
): Promise<Output> {
  const evidence = agent.investigate(input);
  let feedback: string[] = [];

  for (let attempt = 1; ; attempt++) {
    if (options.workflowSignal.aborted) {
      throw new AgentError('budget_exhausted', 'The workflow time limit was reached');
    }
    if (!options.claimExecution()) {
      throw new AgentError('budget_exhausted', 'The workflow execution limit was reached');
    }

    const startedAt = performance.now();
    const signal = AbortSignal.any([options.workflowSignal, AbortSignal.timeout(options.timeoutMs)]);
    const abort = rejectOnAbort(signal);
    const record: AttemptRecord = { attempt, input, output: null, error: null, durationMs: 0, usage: null };
    let accepted: { output: Output } | null = null;
    try {
      const result = await Promise.race([
        options.provider.reason({
          agentId: agent.descriptor.id,
          instructions: agent.instructions,
          payload: { input, evidence },
          outputSchema: agent.outputSchema,
          feedback,
          mock: () => agent.mock(input, evidence),
          signal,
        }),
        abort.promise,
      ]);
      record.output = result.output;
      record.usage = result.usage;
      const parsed = agent.outputSchema.safeParse(result.output);
      if (!parsed.success) {
        const problems = z.prettifyError(parsed.error).split('\n');
        throw new AgentError('invalid_output', 'The output did not match the agent contract', problems);
      }
      const problems = agent.review(parsed.data, input, evidence);
      if (problems.length) {
        throw new AgentError('incomplete_output', `The output was incomplete: ${problems.join(' ')}`, problems);
      }
      record.output = parsed.data;
      accepted = { output: parsed.data };
    } catch (error) {
      record.error =
        error instanceof AgentError
          ? error
          : new AgentError('provider_error', error instanceof Error ? error.message : 'Unknown agent failure');
    } finally {
      abort.dispose();
    }
    record.durationMs = Math.round(performance.now() - startedAt);
    // Outside the try block: a database error must fail the run, not look like an agent error.
    await options.onAttempt(record);

    if (accepted) return accepted.output;
    const failure = record.error ?? new AgentError('provider_error', 'Unknown agent failure');
    if (!failure.retryable || attempt >= options.maxAttempts) throw failure;

    feedback = failure.feedback;
    const delayMs = options.retryBaseMs * 2 ** (attempt - 1);
    await options.onRetry(attempt + 1, delayMs);
    await sleep(delayMs, undefined, { signal: options.workflowSignal }).catch(() => {});
  }
}
