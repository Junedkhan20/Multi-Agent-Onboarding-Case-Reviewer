import type { CaseStatus, RecommendedOutcome, Severity } from '@onboarding/shared';
import type { ReactNode } from 'react';

export const CASE_STATUS_LABEL: Record<CaseStatus, string> = {
  new: 'Not reviewed',
  in_review: 'In review',
  awaiting_human: 'Needs a decision',
  approved: 'Approved',
  rejected: 'Rejected',
  info_requested: 'Information requested',
  review_failed: 'Review failed',
};
const STATUS_TONE: Record<CaseStatus, Tone> = {
  new: 'neutral',
  in_review: 'info',
  awaiting_human: 'warn',
  approved: 'good',
  rejected: 'bad',
  info_requested: 'warn',
  review_failed: 'bad',
};
export const OUTCOME_LABEL: Record<RecommendedOutcome, string> = {
  approve: 'Approve',
  reject: 'Reject',
  refer: 'Refer for manual review',
};
export const OUTCOME_TONE: Record<RecommendedOutcome, Tone> = { approve: 'good', reject: 'bad', refer: 'warn' };
const SEVERITY_TONE: Record<Severity, Tone> = { info: 'neutral', low: 'neutral', medium: 'warn', high: 'bad', critical: 'bad' };

export type Tone = 'neutral' | 'info' | 'good' | 'warn' | 'bad';

export const Tag = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => (
  <span className={`tag ${tone}`}>{children}</span>
);
export const CaseStatusTag = ({ status }: { status: CaseStatus }) => (
  <Tag tone={STATUS_TONE[status]}>{CASE_STATUS_LABEL[status]}</Tag>
);
export const SeverityTag = ({ severity }: { severity: Severity }) => (
  <Tag tone={SEVERITY_TONE[severity]}>{severity}</Tag>
);
export const Alert = ({ children }: { children: ReactNode }) => (
  <p className="alert" role="alert">
    {children}
  </p>
);

export const humanise = (value: string): string => {
  const text = value.replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
export const percent = (value: number): string => `${Math.round(value * 100)}%`;
export const time = (iso: string): string => new Date(iso).toLocaleTimeString();
export const dateTime = (iso: string): string => new Date(iso).toLocaleString();

export const goTo = (path: string): void => {
  window.location.hash = path;
};
