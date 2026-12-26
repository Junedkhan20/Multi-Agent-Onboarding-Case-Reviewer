import type {
  AgentExecution,
  AgentId,
  AppConfig,
  DecisionOutcome,
  RunDetail,
  TraceEventType,
  WorkflowStage,
} from '@onboarding/shared';
import { type FormEvent, useState } from 'react';
import { api, messageOf } from './api';
import { Alert, dateTime, humanise, OUTCOME_LABEL, OUTCOME_TONE, percent, SeverityTag, Tag, time, type Tone } from './ui';

const STAGE_TEXT: Record<WorkflowStage, string> = {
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

const DECISION_LABEL: Record<DecisionOutcome, string> = {
  approve: 'Approved',
  reject: 'Rejected',
  request_information: 'More information requested',
};

interface Props {
  run: RunDetail;
  config: AppConfig;
  onDecided: (run: RunDetail) => Promise<void>;
}

export function RunView({ run, config, onDecided }: Props) {
  return (
    <>
      <Outcome run={run} />
      {run.status === 'awaiting_human' && <DecisionForm run={run} onDecided={onDecided} />}
      <section className="card">
        <h2>Agent findings</h2>
        <div className="agents">
          {config.agents.map((agent) => (
            <AgentCard key={agent.id} agentId={agent.id} name={agent.name} goal={agent.goal} run={run} />
          ))}
        </div>
      </section>
      <Trace run={run} />
    </>
  );
}

function Outcome({ run }: { run: RunDetail }) {
  const { recommendation, decision, action } = run;
  if (run.status === 'running') {
    return (
      <section className="card outcome" aria-live="polite">
        <h2>Review in progress</h2>
        <p className="progress">{STAGE_TEXT[run.stage]}…</p>
      </section>
    );
  }
  if (run.status === 'failed') {
    return (
      <section className="card outcome bad">
        <h2>The review failed</h2>
        <p>{run.failureReason}. No recommendation was made and nothing was executed. You can run the review again.</p>
      </section>
    );
  }
  if (!recommendation) return null;
  const { report } = recommendation;
  const findingTitle = new Map(run.findings.map((finding) => [finding.id, finding.title]));

  return (
    <section className={`card outcome ${OUTCOME_TONE[recommendation.outcome]}`} aria-live="polite">
      <div className="outcome-head">
        <div>
          <p className="muted">AI recommendation</p>
          <h2>{OUTCOME_LABEL[recommendation.outcome]}</h2>
        </div>
        <div>
          <p className="muted">Confidence</p>
          <p className="big">{percent(recommendation.confidence)}</p>
        </div>
        <div>
          <p className="muted">Decision</p>
          <p className="big">
            {decision ? DECISION_LABEL[decision.outcome] : run.status === 'superseded' ? 'Replaced by a newer review' : 'Pending'}
          </p>
        </div>
      </div>
      <p>{report.summary}</p>
      {recommendation.overrides.length > 0 && (
        <div className="note">
          <strong>Policy rules changed the AI’s proposal ({OUTCOME_LABEL[report.outcome].toLowerCase()})</strong>
          <ul>
            {recommendation.overrides.map((override) => (
              <li key={override.rule}>{override.reason}.</li>
            ))}
          </ul>
        </div>
      )}
      <h3>Why</h3>
      <ul className="reasons">
        {report.rationale.map((reason, index) => (
          <li key={index}>
            {reason.statement}
            {reason.findingIds.map((id) => (
              <code key={id} title={findingTitle.get(id)}>
                {id}
              </code>
            ))}
          </li>
        ))}
      </ul>
      {report.nextSteps.length > 0 && (
        <>
          <h3>Next steps</h3>
          <ul>
            {report.nextSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        </>
      )}
      {recommendation.exceptions.length > 0 && (
        <>
          <h3>Why a person is needed</h3>
          <ul>
            {recommendation.exceptions.map((exception) => (
              <li key={exception}>{exception}.</li>
            ))}
          </ul>
        </>
      )}
      {decision && (
        <p className="decision">
          <strong>{decision.authority === 'policy' ? 'Decided automatically' : `Decided by ${decision.decidedBy}`}</strong>,{' '}
          {dateTime(decision.decidedAt)}. {decision.comment && `“${decision.comment}” `}
          {action?.detail}
        </p>
      )}
    </section>
  );
}

function DecisionForm({ run, onDecided }: { run: RunDetail; onDecided: Props['onDecided'] }) {
  const [reviewer, setReviewer] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sanctioned = run.findings.some((finding) => finding.id === 'RISK.SANCTIONS_CONFIRMED');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (!button) return;
    setBusy(true);
    setError(null);
    try {
      await onDecided(await api.decide(run.id, { outcome: button.value as DecisionOutcome, reviewer, comment }));
    } catch (failure) {
      const fields = failure instanceof Error && 'fields' in failure ? Object.values(failure.fields as object) : [];
      setError([messageOf(failure), ...fields].join(' '));
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <h2>Your decision</h2>
      <p className="muted">
        The AI only advises. Nothing is executed until you decide. A comment is needed unless you approve in line with
        the recommendation.
      </p>
      <form onSubmit={(event) => void submit(event)}>
        <div className="form-grid">
          <label>
            Your name
            <input required minLength={2} maxLength={100} value={reviewer} onChange={(event) => setReviewer(event.target.value)} />
          </label>
          <label className="wide">
            Comment
            <textarea rows={2} maxLength={2000} value={comment} onChange={(event) => setComment(event.target.value)} />
          </label>
        </div>
        {error && <Alert>{error}</Alert>}
        <div className="buttons">
          <button className="button primary" value="approve" disabled={busy || sanctioned}>
            Approve
          </button>
          <button className="button" value="request_information" disabled={busy}>
            Request information
          </button>
          <button className="button danger" value="reject" disabled={busy}>
            Reject
          </button>
        </div>
        {sanctioned && <p className="muted">Approval is blocked: there is a confirmed sanctions match.</p>}
      </form>
    </section>
  );
}

function agentState(executions: AgentExecution[], run: RunDetail, agentId: AgentId): { label: string; tone: Tone } {
  const last = executions.at(-1);
  const started = run.trace.filter((event) => event.type === 'agent_started' && event.actor === agentId).length;
  const hasEvent = (type: TraceEventType) =>
    run.trace.some((event) => event.type === type && event.data['agentId'] === agentId);
  if (hasEvent('report_kept')) return { label: 'First report kept', tone: 'warn' };
  const unavailable = hasEvent('agent_unavailable');
  if (run.status === 'running' && started > (last?.status === 'succeeded' ? last.pass : 0) && !unavailable) {
    return { label: 'Working', tone: 'info' };
  }
  if (!last) return { label: run.status === 'running' ? 'Waiting' : 'Not run', tone: 'neutral' };
  if (last.status === 'failed') return { label: 'No report', tone: 'bad' };
  return { label: 'Reported', tone: 'good' };
}

function AgentCard({ agentId, name, goal, run }: { agentId: AgentId; name: string; goal: string; run: RunDetail }) {
  const executions = run.executions.filter((execution) => execution.agentId === agentId);
  const findings = run.findings.filter((finding) => finding.agentId === agentId);
  const accepted = executions.filter((execution) => execution.status === 'succeeded').at(-1);
  const output = accepted?.output as { summary?: string; confidence?: number } | undefined;
  const state = agentState(executions, run, agentId);
  return (
    <article className="agent">
      <header>
        <h3>{name}</h3>
        <Tag tone={state.tone}>{state.label}</Tag>
      </header>
      <p className="muted">{goal}</p>
      {output?.summary && (
        <p>
          {output.summary}
          {output.confidence !== undefined && <span className="muted"> Confidence {percent(output.confidence)}.</span>}
        </p>
      )}
      {findings.length > 0 && (
        <ul className="findings">
          {findings.map((finding) => (
            <li key={finding.id}>
              <SeverityTag severity={finding.severity} />
              <div>
                <strong>{finding.title}</strong>
                <p>{finding.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {accepted && findings.length === 0 && agentId !== 'recommendation' && <p>No issues found.</p>}
      {executions.length > 0 && (
        <details>
          <summary>
            Typed input and output ({executions.length} {executions.length === 1 ? 'execution' : 'executions'})
          </summary>
          {executions.map((execution) => (
            <div key={execution.id} className="execution">
              <p>
                <strong>
                  Pass {execution.pass}, attempt {execution.attempt}: {execution.status}
                </strong>{' '}
                <span className="muted">
                  {execution.durationMs} ms
                  {execution.inputTokens !== null && `, ${execution.inputTokens} tokens in, ${execution.outputTokens} out`}
                </span>
              </p>
              {execution.error && <p className="error-text">{execution.error}</p>}
              <pre>{JSON.stringify({ input: execution.input, output: execution.output }, null, 2)}</pre>
            </div>
          ))}
        </details>
      )}
    </article>
  );
}

const TRACE_TONE: Partial<Record<TraceEventType, Tone>> = {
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

function Trace({ run }: { run: RunDetail }) {
  return (
    <section className="card">
      <h2>Execution trace</h2>
      <ol className="trace">
        {run.trace.map((event) => (
          <li key={event.seq} className={TRACE_TONE[event.type] ?? 'neutral'}>
            <time dateTime={event.createdAt}>{time(event.createdAt)}</time>
            <span className="actor">{humanise(event.actor)}</span>
            <span>{event.message}</span>
          </li>
        ))}
      </ol>
      <p className="muted">
        Mode: {humanise(run.autonomyMode).toLowerCase()}. Provider: {run.provider} ({run.model}).
      </p>
    </section>
  );
}
