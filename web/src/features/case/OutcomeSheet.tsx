import type { Decision, RunDetail } from '@onboarding/shared';
import { LoadingOutlined } from '@ant-design/icons';
import type { ReactNode } from 'react';
import { BulletList, ConfidenceMeter, Notice, Sheet, Stamp } from '../../components';
import { dateTime, DECISION, OUTCOME, STAGE_TEXT } from '../../lib/format';

interface Props {
  run: RunDetail;
  threshold: number;
  /** Switches between reviews of the same case. */
  picker: ReactNode;
}

export function OutcomeSheet({ run, threshold, picker }: Props) {
  const { recommendation, decision, action } = run;

  if (run.status === 'running') {
    return (
      <Sheet title="Review in progress" extra={picker}>
        <p className="text-base">
          <LoadingOutlined className="mr-2 text-sea" />
          {STAGE_TEXT[run.stage]}…
        </p>
      </Sheet>
    );
  }
  if (run.status === 'failed' || !recommendation) {
    return (
      <Sheet title={run.status === 'failed' ? 'The review failed' : 'No recommendation'} extra={picker}>
        <p>
          {run.failureReason && `${run.failureReason}. `}No recommendation was made and nothing was executed. You can run
          the review again.
        </p>
      </Sheet>
    );
  }

  const { report, overrides, exceptions } = recommendation;
  const findingTitle = new Map(run.findings.map((finding) => [finding.id, finding.title]));

  return (
    <Sheet title="AI recommendation" extra={picker}>
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-5">
        <div className="min-w-0 grow basis-72">
          <p data-testid="recommendation" className="engraved text-3xl leading-tight">
            {OUTCOME[recommendation.outcome].label}
          </p>
          <p className="mt-2 text-base">{report.summary}</p>
        </div>
        <ConfidenceMeter value={recommendation.confidence} threshold={recommendation.outcome === 'approve' ? threshold : undefined} />
      </div>

      {overrides.length > 0 && (
        <div className="mt-4 -mb-4">
          <Notice
            type="warning"
            detail={
              <ul className="list-disc pl-5">
                {overrides.map((override) => (
                  <li key={override.rule}>{override.reason}.</li>
                ))}
              </ul>
            }
          >
            Policy rules changed the AI’s proposal ({OUTCOME[report.outcome].label.toLowerCase()})
          </Notice>
        </div>
      )}

      <BulletList
        title="Why"
        items={report.rationale.map((reason) => (
          <>
            {reason.statement}
            {reason.findingIds.map((id) => (
              <code key={id} title={findingTitle.get(id)} className="ml-1.5 rounded bg-sea-wash px-1.5 py-0.5 font-mono text-xs break-all text-sea">
                {id}
              </code>
            ))}
          </>
        ))}
      />
      <BulletList title="Next steps" items={report.nextSteps} />
      <BulletList title="Why a person is needed" items={exceptions.map((exception) => `${exception}.`)} />

      <div className="mt-6 border-t border-rule pt-5">
        {decision ? (
          <DecisionRecord decision={decision} actionDetail={action?.detail ?? null} />
        ) : (
          <p className="rounded-lg border-2 border-dashed border-rule p-4 text-center text-ink-soft">
            {run.status === 'superseded'
              ? 'Replaced by a newer review. Nobody can decide on this one.'
              : 'No decision yet. The stamp goes here.'}
          </p>
        )}
      </div>
    </Sheet>
  );
}

const DecisionRecord = ({ decision, actionDetail }: { decision: Decision; actionDetail: string | null }) => (
  <div className="flex flex-wrap items-center gap-x-10 gap-y-6" data-testid="decision">
    <div className="px-2 py-3">
      <Stamp
        title={DECISION[decision.outcome].label}
        tone={DECISION[decision.outcome].tone}
        lines={[decision.authority === 'policy' ? 'Automatic, by policy' : decision.decidedBy, dateTime(decision.decidedAt)]}
      />
    </div>
    <div className="min-w-0 grow basis-64">
      <p className="font-semibold">
        {decision.authority === 'policy' ? 'Decided automatically' : `Decided by ${decision.decidedBy}`}
      </p>
      {decision.comment && <p className="break-words">“{decision.comment}”</p>}
      {actionDetail && <p className="mt-1 text-ink-soft">{actionDetail}</p>}
    </div>
  </div>
);
