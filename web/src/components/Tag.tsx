import type { CaseStatus, Severity } from '@onboarding/shared';
import type { ReactNode } from 'react';
import { CASE_STATUS, humanise, SEVERITY_TONE, type Tone, TONE_CLASS } from '../lib/format';

export const Tag = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => (
  <span className={`inline-block rounded px-2 py-0.5 text-[13px] leading-5 font-semibold whitespace-nowrap ${TONE_CLASS[tone]}`}>
    {children}
  </span>
);
export const CaseStatusTag = ({ status }: { status: CaseStatus }) => (
  <Tag tone={CASE_STATUS[status].tone}>{CASE_STATUS[status].label}</Tag>
);
export const SeverityTag = ({ severity }: { severity: Severity }) => (
  <Tag tone={SEVERITY_TONE[severity]}>{humanise(severity)}</Tag>
);
