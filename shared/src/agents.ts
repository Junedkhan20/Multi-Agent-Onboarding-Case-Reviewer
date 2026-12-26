import { z } from 'zod';

/** Typed contracts exchanged between agents. Agents never see each other's prose or raw prompts. */

export const AgentId = z.enum([
  'document_completeness',
  'identity_consistency',
  'risk_indicator',
  'recommendation',
]);
export type AgentId = z.infer<typeof AgentId>;

export const SpecialistId = AgentId.exclude(['recommendation']);
export type SpecialistId = z.infer<typeof SpecialistId>;

export const Severity = z.enum(['info', 'low', 'medium', 'high', 'critical']);
export type Severity = z.infer<typeof Severity>;
export const severityRank = (severity: Severity): number => Severity.options.indexOf(severity);

export const Confidence = z.number().min(0).max(1);

/**
 * A fact established by a deterministic tool, before any model is involved.
 * `severity` is a floor: an agent may raise it, never lower it.
 */
export const Signal = z.object({
  id: z.string(),
  severity: Severity,
  title: z.string(),
  detail: z.string(),
});
export type Signal = z.infer<typeof Signal>;

export const Finding = z.object({
  /** Equal to the signal id when the finding addresses a signal. */
  id: z.string().min(1),
  severity: Severity,
  title: z.string().min(1),
  detail: z.string().min(1),
});
export type Finding = z.infer<typeof Finding>;

const reportBase = {
  summary: z.string().min(1),
  findings: z.array(Finding),
  confidence: Confidence,
};

export const CompletenessReport = z.object({
  ...reportBase,
  isComplete: z.boolean(),
  missingDocuments: z.array(z.string()),
  missingFields: z.array(z.string()),
});
export type CompletenessReport = z.infer<typeof CompletenessReport>;

export const IdentityReport = z.object({
  ...reportBase,
  overallMatch: z.enum(['match', 'partial', 'mismatch']),
});
export type IdentityReport = z.infer<typeof IdentityReport>;

export const RiskLevel = z.enum(['low', 'medium', 'high']);
export type RiskLevel = z.infer<typeof RiskLevel>;

export const riskLevelFor = (score: number): RiskLevel =>
  score >= 60 ? 'high' : score >= 25 ? 'medium' : 'low';

export const RiskReport = z.object({
  ...reportBase,
  riskScore: z.number().min(0).max(100),
  riskLevel: RiskLevel,
});
export type RiskReport = z.infer<typeof RiskReport>;

export const RecommendedOutcome = z.enum(['approve', 'reject', 'refer']);
export type RecommendedOutcome = z.infer<typeof RecommendedOutcome>;

/** The Recommendation Agent may send one question back to a specialist. */
export const ClarificationRequest = z.object({
  targetAgent: SpecialistId,
  findingId: z.string().min(1),
  question: z.string().min(1),
});
export type ClarificationRequest = z.infer<typeof ClarificationRequest>;

export const RecommendationReport = z.object({
  outcome: RecommendedOutcome,
  confidence: Confidence,
  summary: z.string().min(1),
  /** Each reason must cite the findings it rests on; an empty list means "nothing adverse found". */
  rationale: z.array(z.object({ statement: z.string().min(1), findingIds: z.array(z.string()) })).min(1),
  nextSteps: z.array(z.string()),
  clarification: ClarificationRequest.nullable(),
});
export type RecommendationReport = z.infer<typeof RecommendationReport>;

/** What downstream agents receive in place of a report when a specialist could not deliver one. */
export type ReportSlot<T> =
  | { status: 'available'; report: T }
  | { status: 'unavailable'; reason: string };

export interface SpecialistReports {
  document_completeness: ReportSlot<CompletenessReport>;
  identity_consistency: ReportSlot<IdentityReport>;
  risk_indicator: ReportSlot<RiskReport>;
}

export interface AgentDescriptor {
  id: AgentId;
  name: string;
  role: string;
  goal: string;
  receives: string;
  produces: string;
}
