import type { AppConfig } from '@onboarding/shared';
import { Select, Skeleton, Tabs } from 'antd';
import { Notice, Sheet } from '../../components';
import { useCaseReview } from '../../hooks/useCaseReview';
import { dateTime, humanise } from '../../lib/format';
import { paths } from '../../lib/routes';
import { AgentPanels } from './AgentPanels';
import { CaseFile } from './CaseFile';
import { DataPage } from './DataPage';
import { DecisionDesk } from './DecisionDesk';
import { OutcomeSheet } from './OutcomeSheet';
import { ReviewRoute } from './ReviewRoute';
import { StartReview } from './StartReview';
import { TraceLog } from './TraceLog';

interface Props {
  caseId: string;
  config: AppConfig;
  onChanged: () => Promise<void>;
}

export default function CasePage({ caseId, config, onChanged }: Props) {
  const review = useCaseReview(caseId, onChanged);
  const { detail, run, runId, error, isFinal, isRunning } = review;

  if (!detail) return error ? <Notice>{error}</Notice> : <Skeleton active />;

  const caseFile = <CaseFile data={detail.data} editHref={isFinal || isRunning ? null : paths.editCase(caseId)} />;

  return (
    <div className="space-y-5">
      {error && <Notice>{error}</Notice>}
      <DataPage detail={detail} />
      {run && <ReviewRoute run={run} />}

      {/* Reading order: outcome, decision, details. On wide screens the decision moves beside both. */}
      <div className={`grid items-start gap-5 ${isFinal ? '' : 'xl:grid-cols-[minmax(0,1fr)_360px] xl:grid-rows-[auto_1fr]'}`}>
        <div className="min-w-0">
          {run ? (
            <OutcomeSheet
              run={run}
              threshold={config.autoApproveMinConfidence}
              picker={
                detail.runs.length > 1 && (
                  <Select
                    aria-label="Review to show"
                    className="max-w-full min-w-64"
                    value={runId}
                    onChange={review.selectRun}
                    options={detail.runs.map((item, index) => ({
                      value: item.id,
                      label: `${dateTime(item.startedAt)}, ${humanise(item.status).toLowerCase()}${index === 0 ? ' (latest)' : ''}`,
                    }))}
                  />
                )
              }
            />
          ) : (
            <Sheet title={runId ? 'Loading the review' : 'Not reviewed yet'}>
              {runId ? (
                <Skeleton active />
              ) : (
                <p>Choose who decides, then run the agents. Their findings and recommendation will appear here.</p>
              )}
            </Sheet>
          )}
        </div>
        {!isFinal && (
          <div className="space-y-5 xl:col-start-2 xl:row-span-2 xl:row-start-1">
            {run?.status === 'awaiting_human' && <DecisionDesk key={run.id} run={run} onDecided={review.acceptDecision} />}
            <StartReview config={config} disabled={isRunning} hasRun={detail.runs.length > 0} onStart={review.startRun} />
          </div>
        )}
        <div className="@container min-w-0">
          {run ? (
            <Tabs
              items={[
                { key: 'findings', label: 'Agent findings', children: <AgentPanels run={run} agents={config.agents} /> },
                { key: 'trace', label: `Execution trace (${run.trace.length})`, children: <TraceLog run={run} /> },
                { key: 'data', label: 'Case data', children: caseFile },
              ]}
            />
          ) : (
            caseFile
          )}
        </div>
      </div>
    </div>
  );
}
