import type {
  AgentId,
  AutonomyMode,
  ClarificationRequest,
  CompletenessReport,
  FaultInjection,
  Finding,
  IdentityReport,
  OnboardingCaseData,
  Recommendation,
  RecommendationReport,
  ReportSlot,
  RiskReport,
  SpecialistReports,
  WorkflowStage,
} from '@onboarding/shared';
import { completenessAgent, identityAgent, recommendationAgent, riskAgent } from '../agents';
import { toCompletenessInput } from '../agents/completeness';
import { toIdentityInput } from '../agents/identity';
import { toRiskInput } from '../agents/risk';
import { runAgent } from '../agents/runner';
import { type Agent, AgentError } from '../agents/types';
import type { WorkflowLimits } from '../config';
import type { Repository } from '../db/repository';
import { withFault } from '../providers/faults';
import type { ReasoningProvider } from '../providers/types';
import { applyPolicy, findExceptions, mayFinaliseAutomatically } from './policy';
import { assertMove } from './state-machine';

const MAX_CLARIFICATIONS = 1;

export interface SupervisorDependencies {
  repository: Repository;
  provider: ReasoningProvider;
  limits: WorkflowLimits;
  /** Injected so that date rules can be tested. */
  today?: () => string;
}

/** Accepted outputs have passed their contract, so a `findings` key holds real findings. */
const findingsIn = (output: unknown): Finding[] =>
  typeof output === 'object' && output !== null && 'findings' in output ? (output.findings as Finding[]) : [];

const readable = (id: string) => id.replaceAll('_', ' ');

/**
 * Like Promise.all, but waits for both before it throws. Otherwise the slower agent
 * would keep writing to a run that has already been marked as failed.
 */
async function settleBoth<A, B>(first: Promise<A>, second: Promise<B>): Promise<[A, B]> {
  const [a, b] = await Promise.allSettled([first, second]);
  if (a.status === 'rejected') throw a.reason;
  if (b.status === 'rejected') throw b.reason;
  return [a.value, b.value];
}

/** Used when the Recommendation Agent fails: the workflow still ends safely, with a person. */
const fallbackReport = (reason: string): RecommendationReport => ({
  outcome: 'refer',
  confidence: 0,
  summary: 'The Recommendation Agent did not deliver, so the case is referred for manual review.',
  rationale: [{ statement: reason, findingIds: [] }],
  nextSteps: ['Review the specialist findings by hand, or run the review again.'],
  clarification: null,
});

/**
 * Coordinates one review. It owns ordering, hand-offs, limits and termination;
 * it holds no opinion about the case itself.
 */
export function createSupervisor({ repository, provider, limits, today }: SupervisorDependencies) {
  const currentDate = today ?? (() => new Date().toISOString().slice(0, 10));
  const active = new Set<Promise<void>>();

  async function execute(
    runId: string,
    data: OnboardingCaseData,
    mode: AutonomyMode,
    runProvider: ReasoningProvider,
  ): Promise<void> {
    let stage: WorkflowStage = 'intake';
    let executionsLeft = limits.WORKFLOW_MAX_EXECUTIONS;
    const passes = new Map<AgentId, number>();
    const date = currentDate();
    const workflowSignal = AbortSignal.timeout(limits.WORKFLOW_TIMEOUT_MS);

    const moveTo = async (next: WorkflowStage) => {
      assertMove(stage, next);
      await repository.moveStage(runId, stage, next);
      stage = next;
    };
    const handoff = (from: string, to: AgentId, contains: string) =>
      repository.trace(runId, {
        type: 'handoff',
        actor: from,
        message: `${readable(from)} → ${readable(to)}: ${contains}`,
        data: { from, to, contains },
      });

    /**
     * Runs an agent and turns failure into data, so one agent cannot sink the review.
     * `hasEarlierReport` means a failure costs nothing but the second look.
     */
    async function dispatch<Input, Output extends object>(
      agent: Agent<Input, Output>,
      input: Input,
      hasEarlierReport = false,
    ): Promise<ReportSlot<Output>> {
      const { id: agentId, name } = agent.descriptor;
      const pass = (passes.get(agentId) ?? 0) + 1;
      passes.set(agentId, pass);
      await repository.trace(runId, {
        type: 'agent_started',
        actor: agentId,
        message: `${name} started${pass > 1 ? ` (pass ${pass})` : ''}`,
        data: { pass },
      });
      try {
        const report = await runAgent(agent, input, {
          provider: runProvider,
          maxAttempts: limits.AGENT_MAX_ATTEMPTS,
          timeoutMs: limits.AGENT_TIMEOUT_MS,
          retryBaseMs: limits.AGENT_RETRY_BASE_MS,
          workflowSignal,
          claimExecution: () => executionsLeft-- > 0,
          onAttempt: async ({ attempt, output, error, durationMs, usage }) => {
            await repository.saveExecution(runId, {
              agentId,
              pass,
              attempt,
              input,
              output,
              errorKind: error?.kind ?? null,
              error: error?.message ?? null,
              durationMs,
              usage,
              findings: error ? [] : findingsIn(output),
            });
            await repository.trace(
              runId,
              error
                ? {
                    type: 'agent_attempt_failed',
                    actor: agentId,
                    message: `Attempt ${attempt} failed: ${error.message}`,
                    data: { attempt, kind: error.kind, retryable: error.retryable },
                  }
                : {
                    type: 'agent_succeeded',
                    actor: agentId,
                    message: `${name} delivered a valid report`,
                    data: { pass, attempt, durationMs },
                  },
            );
          },
          onRetry: (attempt, delayMs) =>
            repository.trace(runId, {
              type: 'agent_retry',
              actor: 'supervisor',
              message: `Retrying ${name}, attempt ${attempt} of ${limits.AGENT_MAX_ATTEMPTS}`,
              data: { attempt, delayMs },
            }),
        });
        return { status: 'available', report };
      } catch (error) {
        // Anything else (a database error, a bug) must fail the run.
        if (!(error instanceof AgentError)) throw error;
        await repository.trace(runId, {
          type: hasEarlierReport ? 'report_kept' : 'agent_unavailable',
          actor: 'supervisor',
          message: hasEarlierReport
            ? `The second look by ${name} failed, so its first report stands: ${error.message}`
            : `Continuing without ${name}: ${error.message}`,
          data: { agentId, kind: error.kind },
        });
        return { status: 'unavailable', reason: error.message };
      }
    }

    const assessRisk = async (
      completeness: ReportSlot<CompletenessReport>,
      identity: ReportSlot<IdentityReport>,
    ): Promise<ReportSlot<RiskReport>> => {
      await moveTo('risk_assessment');
      await handoff('document_completeness', 'risk_indicator', 'completeness status');
      await handoff('identity_consistency', 'risk_indicator', 'identity match status');
      return dispatch(riskAgent, toRiskInput(data, completeness, identity));
    };

    const recommend = async (reports: SpecialistReports, history: ClarificationRequest[]) => {
      await moveTo('recommendation');
      await handoff('supervisor', 'recommendation', 'three typed specialist reports');
      return dispatch(recommendationAgent, {
        reports,
        clarificationsRemaining: MAX_CLARIFICATIONS - history.length,
        clarificationHistory: history,
      });
    };

    try {
      await moveTo('specialist_review');
      // Independent of each other, so they run side by side.
      const [completeness, identity] = await settleBoth(
        dispatch(completenessAgent, toCompletenessInput(data, date)),
        dispatch(identityAgent, toIdentityInput(data, date, null)),
      );
      let reports: SpecialistReports = {
        document_completeness: completeness,
        identity_consistency: identity,
        risk_indicator: await assessRisk(completeness, identity),
      };
      const history: ClarificationRequest[] = [];
      let proposal = await recommend(reports, history);

      // A bounded feedback loop: the consolidator may question a specialist once.
      while (
        proposal.status === 'available' &&
        proposal.report.clarification &&
        history.length < MAX_CLARIFICATIONS
      ) {
        const request = proposal.report.clarification;
        history.push(request);
        await moveTo('clarification');
        await repository.trace(runId, {
          type: 'clarification_requested',
          actor: 'recommendation',
          message: `Question for ${readable(request.targetAgent)}: ${request.question}`,
          data: { ...request },
        });
        if (request.targetAgent === 'identity_consistency') {
          const second = await dispatch(identityAgent, toIdentityInput(data, date, request), true);
          // A failed second pass does not erase the first, valid report.
          if (second.status === 'available') {
            reports = { ...reports, identity_consistency: second };
            reports = {
              ...reports,
              risk_indicator: await assessRisk(reports.document_completeness, second),
            };
          }
        } else {
          await repository.trace(runId, {
            type: 'report_kept',
            actor: 'supervisor',
            message: `${readable(request.targetAgent)} cannot re-examine findings; its first report stands`,
            data: { agentId: request.targetAgent },
          });
        }
        proposal = await recommend(reports, history);
      }

      await moveTo('policy_check');
      const report = proposal.status === 'available' ? proposal.report : fallbackReport(proposal.reason);
      const { outcome, overrides } = applyPolicy(report, reports);
      for (const override of overrides) {
        await repository.trace(runId, {
          type: 'policy_override',
          actor: 'policy guard',
          message: `${override.rule.replaceAll('_', ' ').toLowerCase()}: ${override.from} → ${override.to}. ${override.reason}`,
          data: { ...override },
        });
      }
      const base = {
        outcome,
        confidence: report.confidence,
        source: proposal.status === 'available' ? ('agent' as const) : ('fallback' as const),
        overrides,
      };
      const recommendation: Recommendation = {
        ...base,
        report,
        exceptions: findExceptions(base, reports, limits.AUTO_APPROVE_MIN_CONFIDENCE),
      };
      await repository.saveRecommendation(runId, recommendation);

      await moveTo('autonomy_gate');
      const automatic = mayFinaliseAutomatically(mode, recommendation.exceptions);
      await repository.trace(runId, {
        type: 'autonomy_gate',
        actor: 'autonomy gate',
        message: automatic
          ? 'Clean approval: finalised without a person'
          : mode === 'human_approval'
            ? 'A person must decide: this mode always requires approval'
            : `A person must decide: ${recommendation.exceptions.join('; ')}`,
        data: { mode, automatic, exceptions: recommendation.exceptions },
      });
      if (automatic) {
        await repository.finalise(runId, 'autonomy_gate', {
          outcome: 'approve',
          authority: 'policy',
          decidedBy: 'autonomy policy: clean approvals',
          comment: 'No exceptions were found.',
          agreesWithRecommendation: true,
        });
      } else {
        await moveTo('awaiting_human');
      }
    } catch (error) {
      console.error(`[supervisor] run ${runId} failed in stage ${stage}:`, error);
      // If the database is down this fails too; recoverInterruptedRuns() cleans up at startup.
      await repository
        .moveStage(runId, stage, 'failed', 'An internal error stopped this review')
        .catch((secondary: unknown) => console.error(`[supervisor] could not mark run ${runId} as failed:`, secondary));
    }
  }

  return {
    /** Records the run, starts it in the background and returns its id at once. */
    async start(caseId: string, mode: AutonomyMode, fault?: FaultInjection): Promise<string> {
      const { runId, data } = await repository.startRun(caseId, mode, provider);
      const work = execute(runId, data, mode, fault ? withFault(provider, fault) : provider);
      active.add(work);
      void work.finally(() => active.delete(work));
      return runId;
    },
    /** Resolves when no run is in progress. Used at shutdown and in tests. */
    async idle(): Promise<void> {
      await Promise.all(active);
    },
  };
}
export type Supervisor = ReturnType<typeof createSupervisor>;
