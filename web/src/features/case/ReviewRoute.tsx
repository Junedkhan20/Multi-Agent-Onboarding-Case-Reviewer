import { LoadingOutlined } from '@ant-design/icons';
import type { AgentId, RunDetail } from '@onboarding/shared';
import { AGENT_SHORT_NAME, DECISION, STAGE_TEXT, type Tone } from '../../lib/format';
import { viewAgent } from './agentState';

interface Stop {
  name: string;
  label: string;
  tone: Tone;
  working?: boolean;
}

const RING: Record<Tone, string> = {
  neutral: 'border-rule bg-sheet',
  info: 'border-sea bg-sea-wash',
  good: 'border-ok bg-ok',
  warn: 'border-hold bg-hold',
  bad: 'border-stop bg-stop',
};
const TEXT: Record<Tone, string> = {
  neutral: 'text-ink-soft',
  info: 'text-sea',
  good: 'text-ok',
  warn: 'text-hold',
  bad: 'text-stop',
};

const Marker = ({ stop }: { stop: Stop }) => (
  <div className="flex items-center gap-2.5 bg-page pr-3">
    <span className={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${RING[stop.tone]}`}>
      {stop.working && <LoadingOutlined className="text-xs text-sea" />}
    </span>
    <span className="leading-tight">
      <span className="block font-semibold">{stop.name}</span>
      <span className={`block text-[13px] ${TEXT[stop.tone]}`}>{stop.label}</span>
    </span>
  </div>
);

/** The path of a review: two agents side by side, then one step after another. */
export function ReviewRoute({ run }: { run: RunDetail }) {
  const agent = (id: AgentId): Stop => ({ name: AGENT_SHORT_NAME[id], ...viewAgent(run, id).state });
  const { recommendation, decision } = run;

  const policy: Stop = !recommendation
    ? { name: 'Policy rules', label: 'Waiting', tone: 'neutral' }
    : recommendation.overrides.length
      ? { name: 'Policy rules', label: 'Changed the result', tone: 'warn' }
      : { name: 'Policy rules', label: 'No change', tone: 'good' };
  const final: Stop = decision
    ? { name: 'Decision', ...DECISION[decision.outcome] }
    : run.status === 'awaiting_human'
      ? { name: 'Decision', label: 'Waiting for you', tone: 'warn' }
      : run.status === 'superseded'
        ? { name: 'Decision', label: 'Replaced', tone: 'neutral' }
        : { name: 'Decision', label: run.status === 'failed' ? 'Not reached' : 'Waiting', tone: 'neutral' };

  const columns: Stop[][] = [
    [agent('document_completeness'), agent('identity_consistency')],
    [agent('risk_indicator')],
    [agent('recommendation')],
    [policy],
    [final],
  ];

  return (
    <section aria-label="Review progress">
      <ol className="relative grid gap-3 md:grid-cols-5 md:items-center md:before:absolute md:before:inset-x-2 md:before:top-1/2 md:before:h-0.5 md:before:bg-rule">
        {columns.map((stops) => (
          <li key={stops[0]!.name} className="relative space-y-3 justify-self-start bg-page last:justify-self-stretch">
            {stops.map((stop) => (
              <Marker key={stop.name} stop={stop} />
            ))}
          </li>
        ))}
      </ol>
      <p className="sr-only" aria-live="polite">
        {STAGE_TEXT[run.stage]}
      </p>
    </section>
  );
}
