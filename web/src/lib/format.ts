import type { AgentId, CaseStatus, DecisionOutcome, RecommendedOutcome, Severity, WorkflowStage } from '@onboarding/shared';

export type Tone = 'neutral' | 'info' | 'good' | 'warn' | 'bad';

export const CASE_STATUS: Record<CaseStatus, { label: string; tone: Tone }> = {
  new: { label: 'Not reviewed', tone: 'neutral' },
  in_review: { label: 'In review', tone: 'info' },
  awaiting_human: { label: 'Needs a decision', tone: 'warn' },
  approved: { label: 'Approved', tone: 'good' },
  rejected: { label: 'Rejected', tone: 'bad' },
  info_requested: { label: 'Information requested', tone: 'warn' },
  review_failed: { label: 'Review failed', tone: 'bad' },
};

export const OUTCOME: Record<RecommendedOutcome, { label: string; tone: Tone }> = {
  approve: { label: 'Approve', tone: 'good' },
  reject: { label: 'Reject', tone: 'bad' },
  refer: { label: 'Refer for manual review', tone: 'warn' },
};

export const DECISION: Record<DecisionOutcome, { label: string; tone: Tone }> = {
  approve: { label: 'Approved', tone: 'good' },
  reject: { label: 'Rejected', tone: 'bad' },
  request_information: { label: 'More information requested', tone: 'warn' },
};

export const SEVERITY_TONE: Record<Severity, Tone> = {
  info: 'neutral',
  low: 'neutral',
  medium: 'warn',
  high: 'bad',
  critical: 'bad',
};

export const STAGE_TEXT: Record<WorkflowStage, string> = {
  intake: 'Preparing the case',
  specialist_review: 'Checking documents and identity',
  risk_assessment: 'Assessing risk',
  recommendation: 'Weighing the reports',
  clarification: 'Asking a specialist to look again',
  policy_check: 'Applying policy rules',
  autonomy_gate: 'Checking whether a person is needed',
  awaiting_human: 'Waiting for a person',
  completed: 'Completed',
  failed: 'Failed',
};

export const AGENT_SHORT_NAME: Record<AgentId, string> = {
  document_completeness: 'Completeness',
  identity_consistency: 'Identity',
  risk_indicator: 'Risk',
  recommendation: 'Recommendation',
};

/** Text colour and tinted background for each tone. */
export const TONE_CLASS: Record<Tone, string> = {
  neutral: 'bg-page text-ink-soft',
  info: 'bg-sea-wash text-sea',
  good: 'bg-ok-wash text-ok',
  warn: 'bg-hold-wash text-hold',
  bad: 'bg-stop-wash text-stop',
};

export const humanise = (value: string): string => {
  const text = value.replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
/** "expectedMonthlyTurnover" becomes "Expected monthly turnover". */
export const fieldLabel = (key: string): string => humanise(key.replace(/([A-Z]|\d+)/g, ' $1').toLowerCase());
export const percent = (value: number): string => `${Math.round(value * 100)}%`;
export const time = (iso: string): string => new Date(iso).toLocaleTimeString();
export const dateTime = (iso: string): string => new Date(iso).toLocaleString();

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
/** The country's name, or null when the code is incomplete or unknown. */
export function countryName(code: string | null): string | null {
  if (!code || !/^[A-Z]{2}$/.test(code)) return null;
  const name = regions.of(code);
  return name && name !== code ? name : null;
}

/** Makes any value from the case readable. */
export function display(value: unknown): string {
  if (value === null || value === '') return 'Not provided';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return value.toLocaleString();
  if (Array.isArray(value)) {
    if (value.length === 0) return 'None';
    return value
      .map((item) =>
        typeof item === 'object' && item !== null && 'name' in item && 'ownershipPercent' in item
          ? `${item.name} (${item.ownershipPercent}%)`
          : String(item),
      )
      .join(', ');
  }
  const text = String(value);
  return /^[a-z_]+$/.test(text) ? humanise(text) : text;
}
