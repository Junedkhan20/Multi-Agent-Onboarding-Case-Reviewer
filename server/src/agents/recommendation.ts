import {
  type ClarificationRequest,
  type Finding,
  RecommendationReport,
  type SpecialistId,
  type SpecialistReports,
  severityRank,
} from '@onboarding/shared';
import { NAME_VARIATION } from './identity';
import { type Agent, pluralise } from './types';

/** Reports only. The raw case is deliberately out of reach. */
export interface RecommendationInput {
  reports: SpecialistReports;
  clarificationsRemaining: number;
  clarificationHistory: ClarificationRequest[];
}

export interface AttributedFinding extends Finding {
  agentId: SpecialistId;
}

export function allFindings(reports: SpecialistReports): AttributedFinding[] {
  return (Object.keys(reports) as SpecialistId[]).flatMap((agentId) => {
    const slot = reports[agentId];
    return slot.status === 'available' ? slot.report.findings.map((finding) => ({ ...finding, agentId })) : [];
  });
}

export const unavailableAgents = (reports: SpecialistReports): SpecialistId[] =>
  (Object.keys(reports) as SpecialistId[]).filter((agentId) => reports[agentId].status === 'unavailable');

const atLeast = (severity: Finding['severity']) => (finding: Finding) =>
  severityRank(finding.severity) >= severityRank(severity);

export const recommendationAgent: Agent<RecommendationInput, RecommendationReport> = {
  descriptor: {
    id: 'recommendation',
    name: 'Recommendation Agent',
    role: 'Consolidator',
    goal: 'Weigh the specialist reports into one explained recommendation, asking for clarification when it would help.',
    receives: 'The three typed reports (or a note that one is unavailable) and the remaining clarification budget',
    produces: 'RecommendationReport: approve, reject or refer, with cited reasons and an optional clarification request',
  },
  instructions: `You are the Recommendation Agent in a bank onboarding review.
Goal: weigh the specialist reports into one explained recommendation. You advise; you do not decide or act.
- "approve": nothing of medium severity or above, and every report is available.
- "reject": only when a critical finding rules the applicant out. Cite it.
- "refer": everything else, including any unavailable report.
Every rationale entry cites the ids of the findings it rests on; use an empty list only when no finding applies.
If "clarificationsRemaining" is above 0 and the ONLY obstacle to approval is the finding "${NAME_VARIATION}" at medium severity, set "clarification" with targetAgent "identity_consistency", that findingId and a precise question. Otherwise set it to null.`,
  outputSchema: RecommendationReport,

  investigate({ reports }) {
    return {
      signals: [],
      facts: {
        citableFindingIds: allFindings(reports).map((finding) => finding.id),
        unavailableAgents: unavailableAgents(reports),
      },
    };
  },

  review(output, input) {
    const problems: string[] = [];
    const findings = allFindings(input.reports);
    const byId = new Map(findings.map((finding) => [finding.id, finding]));
    const cited = output.rationale.flatMap((reason) => reason.findingIds);
    const unknown = cited.filter((id) => !byId.has(id));
    if (unknown.length) problems.push(`These cited findings do not exist: ${unknown.join(', ')}.`);
    if (output.outcome === 'reject' && !cited.some((id) => byId.get(id)?.severity === 'critical')) {
      problems.push('A rejection must cite a critical finding; otherwise refer the case.');
    }
    if (output.outcome === 'refer' && findings.some(atLeast('medium')) && cited.length === 0) {
      problems.push('A referral must cite the findings that caused it.');
    }
    const { clarification } = output;
    if (clarification) {
      if (input.clarificationsRemaining <= 0) problems.push('No clarification budget is left; set clarification to null.');
      if (byId.get(clarification.findingId)?.agentId !== clarification.targetAgent) {
        problems.push('The clarification must refer to a finding made by its target agent.');
      }
    }
    return problems;
  },

  mock({ reports, clarificationsRemaining, clarificationHistory }) {
    const findings = allFindings(reports);
    const unavailable = unavailableAgents(reports);
    const critical = findings.filter(atLeast('critical'));
    const notable = findings.filter(atLeast('medium'));
    const reasons = (items: Finding[]) =>
      items.map((finding) => ({ statement: `${finding.title}. ${finding.detail}`, findingIds: [finding.id] }));

    if (critical.length) {
      return {
        outcome: 'reject',
        confidence: unavailable.length ? 0.7 : 0.96,
        summary: `Rejection is recommended because of ${pluralise(critical.length, 'critical finding')}.`,
        rationale: reasons(critical),
        nextSteps: ['A person confirms the critical finding before any notice is sent.'],
        clarification: null,
      };
    }
    if (unavailable.length || notable.length) {
      const onlyNameVariation = !unavailable.length && notable.length === 1 && notable[0]?.id === NAME_VARIATION;
      const clarification: ClarificationRequest | null =
        onlyNameVariation && notable[0]?.severity === 'medium' && clarificationsRemaining > 0
          ? {
              targetAgent: 'identity_consistency',
              findingId: NAME_VARIATION,
              question: 'Do independent verified documents and the date of birth explain the name difference?',
            }
          : null;
      return {
        outcome: 'refer',
        confidence: unavailable.length ? 0.4 : 0.85,
        summary: unavailable.length
          ? `Manual review is recommended because ${pluralise(unavailable.length, 'specialist report')} could not be obtained.`
          : `Manual review is recommended because of ${pluralise(notable.length, 'open issue')}.`,
        rationale: [
          ...unavailable.map((agentId) => ({
            statement: `No report is available from ${agentId.replaceAll('_', ' ')}.`,
            findingIds: [],
          })),
          ...reasons(notable),
        ],
        nextSteps: [
          ...unavailable.map((agentId) => `Repeat the ${agentId.replaceAll('_', ' ')} check, or do it by hand.`),
          ...notable.map((finding) => `Resolve: ${finding.title}.`),
        ],
        clarification,
      };
    }
    const confidences = Object.values(reports).map((slot) =>
      slot.status === 'available' ? slot.report.confidence : 0,
    );
    return {
      outcome: 'approve',
      confidence: Math.min(...confidences),
      summary: 'Approval is recommended: the file is complete, the identity is consistent and risk is low.',
      rationale: [
        { statement: 'All three specialists reported, and none found an issue of medium severity or above.', findingIds: [] },
        ...reasons(findings),
      ],
      nextSteps: clarificationHistory.length ? ['Keep the clarification on file with the account.'] : [],
      clarification: null,
    };
  },
};
