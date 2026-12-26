import { z } from 'zod';
import type { AgentDescriptor, RecommendationReport, RecommendedOutcome, Finding } from './agents';
import { AgentId } from './agents';
import type { CaseStatus, OnboardingCaseData } from './case';

export const AutonomyMode = z.enum(['human_approval', 'human_on_exception']);
export type AutonomyMode = z.infer<typeof AutonomyMode>;

export const RunStatus = z.enum(['running', 'awaiting_human', 'completed', 'failed', 'superseded']);
export type RunStatus = z.infer<typeof RunStatus>;

export const WorkflowStage = z.enum([
  'intake',
  'specialist_review',
  'risk_assessment',
  'recommendation',
  'clarification',
  'policy_check',
  'autonomy_gate',
  'awaiting_human',
  'completed',
  'failed',
]);
export type WorkflowStage = z.infer<typeof WorkflowStage>;

/** Demo-only: make one agent misbehave to show how the workflow degrades. */
export const FaultInjection = z.strictObject({
  agentId: AgentId,
  kind: z.enum(['error', 'timeout', 'incomplete_output']),
  /** `once` recovers on retry; `always` exhausts the retries. */
  persistence: z.enum(['once', 'always']),
});
export type FaultInjection = z.infer<typeof FaultInjection>;

export const StartRunRequest = z.strictObject({
  autonomyMode: AutonomyMode,
  fault: FaultInjection.optional(),
});
export type StartRunRequest = z.infer<typeof StartRunRequest>;

export const DecisionOutcome = z.enum(['approve', 'reject', 'request_information']);
export type DecisionOutcome = z.infer<typeof DecisionOutcome>;

export const HumanDecisionRequest = z.strictObject({
  outcome: DecisionOutcome,
  reviewer: z.string().trim().min(2, 'Enter your name').max(100),
  comment: z.string().trim().max(2000).default(''),
});
export type HumanDecisionRequest = z.input<typeof HumanDecisionRequest>;

/** One deterministic rule that changed the AI's recommendation. */
export interface PolicyOverride {
  rule: string;
  from: RecommendedOutcome;
  to: RecommendedOutcome;
  reason: string;
}

export interface Recommendation {
  outcome: RecommendedOutcome;
  confidence: number;
  /** `fallback` means the Recommendation Agent failed and the supervisor referred the case. */
  source: 'agent' | 'fallback';
  report: RecommendationReport;
  overrides: PolicyOverride[];
  /** Why a person is needed. Empty only when the case may be finalised automatically. */
  exceptions: string[];
}

export interface Decision {
  outcome: DecisionOutcome;
  authority: 'human' | 'policy';
  decidedBy: string;
  comment: string;
  agreesWithRecommendation: boolean;
  decidedAt: string;
}

export interface ExecutedAction {
  type: 'OPEN_ACCOUNT' | 'SEND_DECLINE_NOTICE' | 'REQUEST_INFORMATION';
  status: 'simulated';
  detail: string;
  executedAt: string;
}

export type TraceEventType =
  | 'stage_changed'
  | 'handoff'
  | 'agent_started'
  | 'agent_succeeded'
  | 'agent_attempt_failed'
  | 'agent_retry'
  | 'agent_unavailable'
  | 'report_kept'
  | 'clarification_requested'
  | 'policy_override'
  | 'autonomy_gate'
  | 'human_decision'
  | 'action_executed'
  | 'run_terminated';

export interface TraceEvent {
  seq: number;
  type: TraceEventType;
  actor: string;
  message: string;
  data: Record<string, unknown>;
  createdAt: string;
}

export interface AgentExecution {
  id: string;
  agentId: AgentId;
  pass: number;
  attempt: number;
  status: 'succeeded' | 'failed';
  input: unknown;
  output: unknown;
  errorKind: string | null;
  error: string | null;
  durationMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface AgentFinding extends Finding {
  agentId: AgentId;
}

export interface RunSummary {
  id: string;
  caseId: string;
  autonomyMode: AutonomyMode;
  status: RunStatus;
  stage: WorkflowStage;
  provider: string;
  model: string;
  failureReason: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface RunDetail extends RunSummary {
  executions: AgentExecution[];
  findings: AgentFinding[];
  recommendation: Recommendation | null;
  decision: Decision | null;
  action: ExecutedAction | null;
  trace: TraceEvent[];
}

export interface CaseSummary {
  id: string;
  reference: string;
  title: string;
  applicantName: string;
  status: CaseStatus;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CaseDetail extends CaseSummary {
  data: OnboardingCaseData;
  runs: RunSummary[];
}

export interface AppConfig {
  provider: string;
  model: string;
  faultInjection: boolean;
  autoApproveMinConfidence: number;
  agents: AgentDescriptor[];
}

/** Evidence for deciding whether autonomy can be widened. */
export interface AutonomyMetrics {
  humanDecisions: number;
  agreements: number;
  agreementRate: number | null;
  automaticApprovals: number;
  /** Cases the gate would have auto-approved but a person did not approve. */
  unsafeAutoApprovals: number;
}

export interface ApiError {
  error: { code: string; message: string; fields?: { path: string; message: string }[] };
}
