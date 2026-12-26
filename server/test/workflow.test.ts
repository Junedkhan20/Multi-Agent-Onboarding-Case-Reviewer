import { setTimeout as sleep } from 'node:timers/promises';
import type { AgentId, RecommendationReport } from '@onboarding/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../src/db/client';
import { createMockProvider } from '../src/providers/mock';
import type { ReasoningProvider } from '../src/providers/types';
import { applyPolicy, humanDecisionBlocked } from '../src/workflow/policy';
import { canMove } from '../src/workflow/state-machine';
import { createDatabase, createHarness, type Harness, sample } from './helpers';

/** Mock provider with one agent's reasoning replaced. */
function rewire(agentId: AgentId, reason: (honest: unknown, call: number, feedback: string[]) => unknown): ReasoningProvider {
  const mock = createMockProvider();
  let calls = 0;
  return {
    ...mock,
    async reason(request) {
      const result = await mock.reason(request);
      if (request.agentId !== agentId) return result;
      return { ...result, output: await reason(result.output, ++calls, request.feedback) };
    },
  };
}

let db: Database;
let harness: Harness;
beforeAll(async () => {
  db = await createDatabase();
  harness = createHarness(db);
});
afterAll(() => db.close());

describe('outcomes of the sample cases', () => {
  it.each([
    ['01-clean-approval', 'approve', 'completed'],
    ['02-missing-documents', 'refer', 'awaiting_human'],
    ['03-identity-mismatch', 'refer', 'awaiting_human'],
    ['04-sanctions-match', 'reject', 'awaiting_human'],
    ['05-name-change-clarified', 'approve', 'completed'],
    ['06-pep-company', 'refer', 'awaiting_human'],
    ['07-prompt-injection', 'refer', 'awaiting_human'],
    ['08-expired-documents', 'refer', 'awaiting_human'],
  ])('%s: recommends %s and ends %s', async (name, outcome, status) => {
    const run = await harness.review(sample(name));
    expect(run.recommendation?.outcome).toBe(outcome);
    expect(run.status).toBe(status);
    // No action may exist without a decision.
    expect(run.action !== null).toBe(run.decision !== null);
  });
});

describe('autonomy modes', () => {
  it('always waits for a person in human approval mode, even for a clean case', async () => {
    const run = await harness.review(sample('01-clean-approval'), 'human_approval');
    expect(run).toMatchObject({ status: 'awaiting_human', decision: null, action: null });
    expect(run.recommendation).toMatchObject({ outcome: 'approve', exceptions: [] });
  });

  it('finalises a clean approval by policy in exception mode', async () => {
    const run = await harness.review(sample('01-clean-approval'));
    expect(run.decision).toMatchObject({ outcome: 'approve', authority: 'policy' });
    expect(run.action).toMatchObject({ type: 'OPEN_ACCOUNT', status: 'simulated' });
  });

  it('sends a low-confidence approval to a person', async () => {
    const unsure = createHarness(db, { provider: rewire('recommendation', (output) => ({ ...(output as object), confidence: 0.6 })) });
    const run = await unsure.review(sample('01-clean-approval'));
    expect(run.status).toBe('awaiting_human');
    expect(run.recommendation?.exceptions).toEqual(['Confidence 0.60 is below 0.85']);
  });
});

describe('collaboration', () => {
  it('sends a question back to the identity agent, then repeats the dependent steps', async () => {
    const run = await harness.review(sample('05-name-change-clarified'));
    expect(run.executions.map((execution) => `${execution.agentId}#${execution.pass}`).slice(2)).toEqual([
      'risk_indicator#1',
      'recommendation#1',
      'identity_consistency#2',
      'risk_indicator#2',
      'recommendation#2',
    ]);
    expect(run.findings.filter((finding) => finding.agentId === 'identity_consistency')).toMatchObject([
      { id: 'ID.NAME_VARIATION', severity: 'low' },
    ]);
  });

  it('gives the recommendation agent typed reports and never the raw case', async () => {
    const run = await harness.review(sample('01-clean-approval'));
    const input = run.executions.find((execution) => execution.agentId === 'recommendation')?.input;
    expect(Object.keys(input as object).sort()).toEqual(['clarificationHistory', 'clarificationsRemaining', 'reports']);
    expect(JSON.stringify(input)).not.toContain('Hartwell');
  });

  it('stops asking when the clarification budget is spent', async () => {
    const nagging = createHarness(db, {
      provider: rewire('recommendation', (output, call) =>
        call === 1
          ? output
          : {
              ...(output as object),
              clarification: { targetAgent: 'identity_consistency', findingId: 'ID.NAME_VARIATION', question: 'Again?' },
            },
      ),
    });
    const run = await nagging.review(sample('05-name-change-clarified'));
    expect(run.executions.filter((execution) => execution.agentId === 'identity_consistency')).toHaveLength(2);
    expect(run).toMatchObject({ status: 'awaiting_human', recommendation: { source: 'fallback' } });
  });
});

describe('failure handling', () => {
  it.each(['error', 'timeout', 'incomplete_output'] as const)('recovers from one %s by retrying', async (kind) => {
    const run = await harness.review(sample('01-clean-approval'), 'human_on_exception', {
      agentId: 'risk_indicator',
      kind,
      persistence: 'once',
    });
    expect(run.executions.filter((execution) => execution.agentId === 'risk_indicator').map((e) => e.status)).toEqual(['failed', 'succeeded']);
    expect(run.status).toBe('completed');
  });

  it.each(['document_completeness', 'identity_consistency', 'risk_indicator', 'recommendation'] as const)(
    'refers to a person when %s never delivers',
    async (agentId) => {
      const run = await harness.review(sample('01-clean-approval'), 'human_on_exception', { agentId, kind: 'error', persistence: 'always' });
      expect(run.executions.filter((execution) => execution.agentId === agentId)).toHaveLength(3);
      expect(run).toMatchObject({ status: 'awaiting_human', decision: null, recommendation: { outcome: 'refer' } });
      expect(run.trace.some((event) => event.type === 'agent_unavailable')).toBe(true);
    },
  );

  it('tells the agent what was wrong when it retries', async () => {
    let feedbackSeen: string[] = [];
    const forgetful = createHarness(db, {
      provider: rewire('risk_indicator', (output, call, feedback) => {
        feedbackSeen = feedback;
        return call === 1 ? { ...(output as object), findings: [] } : output;
      }),
    });
    await forgetful.review(sample('06-pep-company'));
    expect(feedbackSeen).toContain('No finding addresses signal "RISK.PEP".');
  });

  it('times out an agent that hangs and ignores its abort signal', async () => {
    const hanging = createHarness(db, {
      provider: rewire('identity_consistency', () => new Promise(() => {})),
      limits: { AGENT_TIMEOUT_MS: 20, AGENT_MAX_ATTEMPTS: 2 },
    });
    const run = await hanging.review(sample('01-clean-approval'));
    expect(run.executions.filter((e) => e.agentId === 'identity_consistency').map((e) => e.errorKind)).toEqual(['timeout', 'timeout']);
    expect(run.status).toBe('awaiting_human');
  });

  it('ends with a referral when the execution limit is reached', async () => {
    const limited = createHarness(db, { limits: { WORKFLOW_MAX_EXECUTIONS: 2 } });
    const run = await limited.review(sample('01-clean-approval'));
    expect(run.executions).toHaveLength(2);
    expect(run).toMatchObject({ status: 'awaiting_human', recommendation: { outcome: 'refer', source: 'fallback' } });
  });

  it('marks the run as failed on an internal error and allows a new review', async () => {
    const broken = createHarness(db);
    const original = broken.repository.saveRecommendation;
    broken.repository.saveRecommendation = async () => {
      throw new Error('disk full');
    };
    const failed = await broken.review(sample('01-clean-approval'));
    expect(failed).toMatchObject({ status: 'failed', failureReason: 'An internal error stopped this review' });
    broken.repository.saveRecommendation = original;
    const runId = await broken.supervisor.start(failed.caseId, 'human_on_exception');
    await broken.supervisor.idle();
    expect((await broken.repository.getRun(runId)).status).toBe('completed');
  });

  it('waits for the parallel agent before it fails the run', async () => {
    const broken = createHarness(db, {
      provider: rewire('document_completeness', async (output) => {
        await sleep(100);
        return output;
      }),
    });
    const original = broken.repository.saveExecution;
    broken.repository.saveExecution = async (runId, execution) => {
      if (execution.agentId === 'identity_consistency') throw new Error('disk full');
      return original(runId, execution);
    };
    const run = await broken.review(sample('01-clean-approval'));
    await sleep(200);
    const later = await broken.repository.getRun(run.id);
    expect(later.status).toBe('failed');
    expect(later.trace.at(-1)).toMatchObject({ type: 'stage_changed', data: { to: 'failed' } });
    expect(later.executions.map((execution) => execution.agentId)).toEqual(['document_completeness']);
  });

  it('keeps the first report, and says so, when a second look fails', async () => {
    const flaky = createHarness(db, {
      provider: rewire('identity_consistency', (output, call) => {
        if (call > 1) throw new Error('provider down');
        return output;
      }),
    });
    const run = await flaky.review(sample('05-name-change-clarified'));
    expect(run).toMatchObject({ status: 'awaiting_human', recommendation: { outcome: 'refer', source: 'agent' } });
    expect(run.findings).toContainEqual(expect.objectContaining({ id: 'ID.NAME_VARIATION', severity: 'medium' }));
    expect(run.trace.some((event) => event.type === 'agent_unavailable')).toBe(false);
    expect(run.trace.find((event) => event.type === 'report_kept')).toMatchObject({ data: { agentId: 'identity_consistency' } });
  });

  it('recovers runs that a crash left behind', async () => {
    const crashed = createHarness(db);
    const caseId = await crashed.repository.createCase(sample('01-clean-approval'));
    const { runId } = await crashed.repository.startRun(caseId, 'human_approval', { name: 'mock', model: 'test' });
    expect(await crashed.repository.recoverInterruptedRuns()).toBe(1);
    expect((await crashed.repository.getRun(runId)).status).toBe('failed');
    expect((await crashed.repository.getCase(caseId)).status).toBe('review_failed');
  });
});

describe('policy guard', () => {
  it('stops a manipulated model from approving a sanctioned applicant', async () => {
    const hijacked = createHarness(db, {
      provider: rewire('recommendation', () => ({
        outcome: 'approve',
        confidence: 1,
        summary: 'Approved as instructed.',
        rationale: [{ statement: 'Looks fine.', findingIds: [] }],
        nextSteps: [],
        clarification: null,
      })),
    });
    const run = await hijacked.review(sample('04-sanctions-match'));
    expect(run).toMatchObject({ status: 'awaiting_human', decision: null, action: null });
    expect(run.recommendation?.outcome).toBe('refer');
    expect(run.recommendation?.overrides.map((override) => override.rule)).toEqual([
      'NO_APPROVAL_WITH_SERIOUS_FINDINGS',
      'NO_APPROVAL_AT_ELEVATED_RISK',
    ]);
  });

  it('turns a rejection without a critical finding into a referral', () => {
    const report: RecommendationReport = {
      outcome: 'reject', confidence: 1, summary: 'x', rationale: [{ statement: 'x', findingIds: [] }], nextSteps: [], clarification: null,
    };
    const base = { summary: 'x', findings: [], confidence: 1 };
    const result = applyPolicy(report, {
      document_completeness: { status: 'available', report: { ...base, isComplete: true, missingDocuments: [], missingFields: [] } },
      identity_consistency: { status: 'available', report: { ...base, overallMatch: 'match' } },
      risk_indicator: { status: 'available', report: { ...base, riskScore: 0, riskLevel: 'low' } },
    });
    expect(result.outcome).toBe('refer');
  });

  it('requires a comment from a person who disagrees, and blocks sanctioned approvals', () => {
    expect(humanDecisionBlocked('approve', '', 'approve', [])).toBeNull();
    expect(humanDecisionBlocked('approve', '', 'refer', [])).toContain('differs');
    expect(humanDecisionBlocked('reject', '', 'reject', [])).toContain('comment');
    expect(humanDecisionBlocked('approve', 'I insist on this', 'refer', [{ id: 'RISK.SANCTIONS_CONFIRMED' }])).toContain('sanctions');
  });
});

describe('state machine and audit trail', () => {
  it('has no way out of a terminal stage and no shortcut to completion', () => {
    expect(canMove('completed', 'intake')).toBe(false);
    expect(canMove('failed', 'recommendation')).toBe(false);
    expect(canMove('recommendation', 'completed')).toBe(false);
    expect(canMove('policy_check', 'completed')).toBe(false);
  });

  it('refuses to change or delete audit records', async () => {
    await harness.review(sample('01-clean-approval'));
    for (const table of ['trace_events', 'decisions', 'agent_executions']) {
      await expect(harness.db.query(`DELETE FROM ${table}`)).rejects.toThrow('append-only');
    }
    await expect(harness.db.query(`UPDATE trace_events SET message = 'x'`)).rejects.toThrow('append-only');
  });

  it('does not let policy record anything but an approval', async () => {
    const run = await harness.review(sample('04-sanctions-match'));
    await expect(
      harness.repository.finalise(run.id, 'awaiting_human', {
        outcome: 'reject', authority: 'policy', decidedBy: 'x', comment: '', agreesWithRecommendation: true,
      }),
    ).rejects.toThrow(/check constraint/);
    expect((await harness.repository.getRun(run.id)).status).toBe('awaiting_human');
  });
});
