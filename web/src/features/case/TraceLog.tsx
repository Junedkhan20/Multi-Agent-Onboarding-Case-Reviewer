import type { RunDetail, TraceEventType } from '@onboarding/shared';
import { Segmented } from 'antd';
import { useState } from 'react';
import { Sheet } from '../../components';
import { humanise, time, type Tone } from '../../lib/format';

/** Events with a tone are the key events; the rest is routine movement. */
const TONE: Partial<Record<TraceEventType, Tone>> = {
  agent_succeeded: 'good',
  agent_attempt_failed: 'bad',
  agent_unavailable: 'bad',
  report_kept: 'warn',
  agent_retry: 'warn',
  clarification_requested: 'info',
  policy_override: 'warn',
  autonomy_gate: 'info',
  human_decision: 'good',
  action_executed: 'good',
};
const EDGE: Record<Tone, string> = {
  neutral: 'border-rule',
  info: 'border-sea',
  good: 'border-ok',
  warn: 'border-hold',
  bad: 'border-stop',
};

type View = 'Everything' | 'Key events';

export function TraceLog({ run }: { run: RunDetail }) {
  const [view, setView] = useState<View>('Everything');
  const events = view === 'Everything' ? run.trace : run.trace.filter((event) => TONE[event.type]);
  return (
    <Sheet
      title="Execution trace"
      extra={<Segmented<View> options={['Everything', 'Key events']} value={view} onChange={setView} />}
    >
      <ol>
        {events.map((event) => (
          <li
            key={event.seq}
            className={`grid gap-x-4 border-l-3 py-1.5 pl-3 @xl:grid-cols-[6.5rem_11.5rem_minmax(0,1fr)] ${EDGE[TONE[event.type] ?? 'neutral']}`}
          >
            <time dateTime={event.createdAt} className="font-mono text-[13px] leading-6 text-ink-soft">
              {time(event.createdAt)}
            </time>
            <span className="font-semibold">{humanise(event.actor)}</span>
            <span className="break-words">{event.message}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-ink-soft">
        Mode: {humanise(run.autonomyMode).toLowerCase()}. Provider: {run.provider} ({run.model}).
      </p>
    </Sheet>
  );
}
