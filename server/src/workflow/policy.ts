import type {
  AutonomyMode,
  DecisionOutcome,
  PolicyOverride,
  Recommendation,
  RecommendationReport,
  RecommendedOutcome,
  SpecialistReports,
} from '@onboarding/shared';
import { severityRank } from '@onboarding/shared';
import { allFindings, unavailableAgents } from '../agents/recommendation';

interface Rule {
  id: string;
  appliesTo: RecommendedOutcome[];
  /** Returns the reason when the rule is broken. */
  violated: (reports: SpecialistReports) => string | null;
}

const has = (reports: SpecialistReports, severity: 'high' | 'critical') =>
  allFindings(reports).filter((finding) => severityRank(finding.severity) >= severityRank(severity));

/**
 * Deterministic guard between the AI's proposal and the autonomy gate.
 * It can only move an outcome to "refer": code never makes a case more permissive or more adverse.
 */
const RULES: Rule[] = [
  {
    id: 'ALL_SPECIALISTS_REPORTED',
    appliesTo: ['approve', 'reject'],
    violated: (reports) => {
      const missing = unavailableAgents(reports);
      return missing.length ? `No report from: ${missing.join(', ').replaceAll('_', ' ')}` : null;
    },
  },
  {
    id: 'NO_APPROVAL_WITH_SERIOUS_FINDINGS',
    appliesTo: ['approve'],
    violated: (reports) => {
      const serious = has(reports, 'high');
      return serious.length ? `Open serious findings: ${serious.map((finding) => finding.id).join(', ')}` : null;
    },
  },
  {
    id: 'NO_APPROVAL_ON_INCOMPLETE_FILE',
    appliesTo: ['approve'],
    violated: ({ document_completeness: slot }) =>
      slot.status === 'available' && !slot.report.isComplete ? 'Mandatory items are missing' : null,
  },
  {
    id: 'NO_APPROVAL_AT_ELEVATED_RISK',
    appliesTo: ['approve'],
    violated: ({ risk_indicator: slot }) =>
      slot.status === 'available' && slot.report.riskLevel !== 'low'
        ? `Risk level is ${slot.report.riskLevel}`
        : null,
  },
  {
    id: 'REJECTION_NEEDS_CRITICAL_FINDING',
    appliesTo: ['reject'],
    violated: (reports) => (has(reports, 'critical').length ? null : 'No critical finding supports a rejection'),
  },
];

export function applyPolicy(
  report: RecommendationReport,
  reports: SpecialistReports,
): { outcome: RecommendedOutcome; overrides: PolicyOverride[] } {
  const overrides = RULES.filter((rule) => rule.appliesTo.includes(report.outcome)).flatMap((rule) => {
    const reason = rule.violated(reports);
    return reason ? [{ rule: rule.id, from: report.outcome, to: 'refer' as const, reason }] : [];
  });
  return { outcome: overrides.length ? 'refer' : report.outcome, overrides };
}

/** Everything that makes a case an exception. Computed in every mode, so modes can be compared. */
export function findExceptions(
  recommendation: Pick<Recommendation, 'outcome' | 'confidence' | 'source' | 'overrides'>,
  reports: SpecialistReports,
  minConfidence: number,
): string[] {
  const exceptions: string[] = [];
  if (recommendation.outcome !== 'approve') {
    exceptions.push(
      recommendation.outcome === 'reject'
        ? 'Rejections always need a person'
        : 'The case was referred for manual review',
    );
  }
  if (recommendation.source === 'fallback') exceptions.push('The Recommendation Agent did not deliver');
  if (recommendation.overrides.length) exceptions.push('A policy rule changed the AI recommendation');
  if (unavailableAgents(reports).length) exceptions.push('A specialist report is unavailable');
  if (recommendation.confidence < minConfidence) {
    exceptions.push(`Confidence ${recommendation.confidence.toFixed(2)} is below ${minConfidence.toFixed(2)}`);
  }
  if (allFindings(reports).some((finding) => severityRank(finding.severity) >= severityRank('medium'))) {
    exceptions.push('At least one finding is of medium severity or above');
  }
  return exceptions;
}

/** The single place that decides whether a person is needed. */
export const mayFinaliseAutomatically = (mode: AutonomyMode, exceptions: string[]): boolean =>
  mode === 'human_on_exception' && exceptions.length === 0;

/** Limits that bind people too. Returns the reason when the decision is not allowed. */
export function humanDecisionBlocked(
  outcome: DecisionOutcome,
  comment: string,
  recommended: RecommendedOutcome,
  findings: readonly { id: string }[],
): string | null {
  if (outcome === 'approve' && findings.some((finding) => finding.id === 'RISK.SANCTIONS_CONFIRMED')) {
    return 'A case with a confirmed sanctions match cannot be approved.';
  }
  const agrees = agreesWith(outcome, recommended);
  if ((outcome !== 'approve' || !agrees) && comment.trim().length < 5) {
    return agrees
      ? 'Add a comment that explains this decision.'
      : 'Your decision differs from the recommendation. Add a comment that explains why.';
  }
  return null;
}

/** A referral expresses no view on the outcome, so only a direct match counts as agreement. */
export const agreesWith = (outcome: DecisionOutcome, recommended: RecommendedOutcome): boolean =>
  outcome === recommended || (outcome === 'request_information' && recommended === 'refer');
