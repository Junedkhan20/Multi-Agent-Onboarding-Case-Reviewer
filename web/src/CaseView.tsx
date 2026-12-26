import type { AppConfig, AutonomyMode, CaseDetail, FaultInjection, OnboardingCaseData, RunDetail } from '@onboarding/shared';
import { FINAL_CASE_STATUSES } from '@onboarding/shared';
import { useCallback, useEffect, useState } from 'react';
import { api, messageOf } from './api';
import { RunView } from './RunView';
import { Alert, CaseStatusTag, dateTime, humanise } from './ui';

const POLL_MS = 600;

interface Props {
  caseId: string;
  config: AppConfig;
  onChanged: () => Promise<void>;
}

export function CaseView({ caseId, config, onChanged }: Props) {
  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [run, setRun] = useState<RunDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await api.case(caseId);
      setDetail(next);
      setRunId((current) => current ?? next.runs[0]?.id ?? null);
      setError(null);
    } catch (failure) {
      setError(messageOf(failure));
    }
  }, [caseId]);

  useEffect(() => void load(), [load]);

  // Follow the selected run until it stops moving. A failed poll is retried, not fatal.
  useEffect(() => {
    if (!runId) return;
    let cancelled = false;
    let timer: number | undefined;
    let wasRunning = false;
    const poll = async () => {
      try {
        const next = await api.run(runId);
        if (cancelled) return;
        setRun(next);
        setError(null);
        if (next.status === 'running') {
          wasRunning = true;
          timer = window.setTimeout(poll, POLL_MS);
        } else if (wasRunning) {
          await Promise.all([load(), onChanged()]);
        }
      } catch (failure) {
        if (cancelled) return;
        setError(messageOf(failure));
        timer = window.setTimeout(poll, POLL_MS * 5);
      }
    };
    void poll();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [runId, load, onChanged]);

  if (!detail) return error ? <Alert>{error}</Alert> : <p className="muted">Loading the case…</p>;

  const isFinal = FINAL_CASE_STATUSES.includes(detail.status);
  const isRunning = detail.status === 'in_review' || run?.status === 'running';

  return (
    <>
      <div className="title-row">
        <div>
          <h1>{detail.applicantName}</h1>
          <p className="muted">
            {detail.reference} · {detail.title}
          </p>
        </div>
        <CaseStatusTag status={detail.status} />
      </div>
      {error && <Alert>{error}</Alert>}

      {!isFinal && (
        <StartReview
          config={config}
          disabled={isRunning}
          hasRun={detail.runs.length > 0}
          onStart={async (autonomyMode, fault) => {
            const started = await api.startRun(caseId, { autonomyMode, ...(fault ? { fault } : {}) });
            setRun(null);
            setRunId(started.runId);
            await Promise.all([load(), onChanged()]);
          }}
        />
      )}

      {detail.runs.length > 1 && (
        <label className="inline-field">
          Review
          <select value={runId ?? ''} onChange={(event) => setRunId(event.target.value)}>
            {detail.runs.map((item, index) => (
              <option key={item.id} value={item.id}>
                {`${dateTime(item.startedAt)}, ${humanise(item.status).toLowerCase()}${index === 0 ? ' (latest)' : ''}`}
              </option>
            ))}
          </select>
        </label>
      )}

      {run && (
        <RunView
          key={run.id}
          run={run}
          config={config}
          onDecided={async (next) => {
            setRun(next);
            await Promise.all([load(), onChanged()]);
          }}
        />
      )}

      <CaseData data={detail.data} editHref={isFinal || isRunning ? null : `#/cases/${caseId}/edit`} />
    </>
  );
}

const MODES: { value: AutonomyMode; title: string; detail: string }[] = [
  { value: 'human_approval', title: 'Human approval required', detail: 'A person decides every case.' },
  {
    value: 'human_on_exception',
    title: 'Human review only on exception',
    detail: 'Clean approvals finish automatically. Everything else goes to a person.',
  },
];

interface StartReviewProps {
  config: AppConfig;
  disabled: boolean;
  hasRun: boolean;
  onStart: (mode: AutonomyMode, fault: FaultInjection | null) => Promise<void>;
}

function StartReview({ config, disabled, hasRun, onStart }: StartReviewProps) {
  const [mode, setMode] = useState<AutonomyMode>('human_approval');
  const [faulty, setFaulty] = useState(false);
  const [fault, setFault] = useState<FaultInjection>({ agentId: 'risk_indicator', kind: 'error', persistence: 'once' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      await onStart(mode, faulty ? fault : null);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <h2>{hasRun ? 'Review again' : 'Start a review'}</h2>
      <fieldset className="modes" disabled={disabled || busy}>
        <legend>Autonomy mode</legend>
        {MODES.map((option) => (
          <label key={option.value} className="mode">
            <input type="radio" name="mode" checked={mode === option.value} onChange={() => setMode(option.value)} />
            <span>
              <strong>{option.title}</strong>
              <span className="muted">{option.detail}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {config.faultInjection && (
        <fieldset className="fault" disabled={disabled || busy}>
          <label>
            <input type="checkbox" checked={faulty} onChange={(event) => setFaulty(event.target.checked)} /> Simulate an
            agent failure (demo)
          </label>
          {faulty && (
            <div className="fault-options">
              <select
                aria-label="Agent that fails"
                value={fault.agentId}
                onChange={(event) => setFault({ ...fault, agentId: event.target.value as FaultInjection['agentId'] })}
              >
                {config.agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Kind of failure"
                value={fault.kind}
                onChange={(event) => setFault({ ...fault, kind: event.target.value as FaultInjection['kind'] })}
              >
                <option value="error">Provider error</option>
                <option value="timeout">Timeout</option>
                <option value="incomplete_output">Incomplete output</option>
              </select>
              <select
                aria-label="How often it fails"
                value={fault.persistence}
                onChange={(event) => setFault({ ...fault, persistence: event.target.value as FaultInjection['persistence'] })}
              >
                <option value="once">Once, then recovers</option>
                <option value="always">Every attempt</option>
              </select>
            </div>
          )}
        </fieldset>
      )}
      {error && <Alert>{error}</Alert>}
      <button type="button" className="button primary" disabled={disabled || busy} onClick={() => void start()}>
        {disabled ? 'Review in progress' : 'Run the agents'}
      </button>
    </section>
  );
}

function CaseData({ data, editHref }: { data: OnboardingCaseData; editHref: string | null }) {
  const { customer, identity, address, occupation, riskIndicators } = data;
  const sections: [string, Record<string, unknown>][] = [
    ['Customer profile', customer],
    ['Identity details', identity],
    ['Address', address],
    [occupation.kind === 'company' ? 'Company' : 'Employment', occupation],
    ['Risk indicators', riskIndicators],
  ];
  return (
    <section className="card">
      <div className="title-row">
        <h2>Case data</h2>
        {editHref && (
          <a className="button" href={editHref}>
            Edit case
          </a>
        )}
      </div>
      <div className="data-grid">
        {sections.map(([title, values]) => (
          <div key={title}>
            <h3>{title}</h3>
            <dl>
              {Object.entries(values).map(([key, value]) => (
                <div key={key}>
                  <dt>{humanise(key.replace(/([A-Z]|\d+)/g, ' $1').toLowerCase())}</dt>
                  <dd>{display(value)}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <h3>Supporting documents</h3>
      {data.documents.length === 0 ? (
        <p className="muted">No documents on file.</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Document</th>
                <th>Status</th>
                <th>Name shown</th>
                <th>Address shown</th>
                <th>Issued</th>
              </tr>
            </thead>
            <tbody>
              {data.documents.map((document, index) => (
                <tr key={index}>
                  <th scope="row">{humanise(document.type)}</th>
                  <td>{humanise(document.status)}</td>
                  <td>{display(document.nameOnDocument)}</td>
                  <td>{display(document.addressOnDocument)}</td>
                  <td>{display(document.issuedOn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data.applicantNotes && (
        <>
          <h3>Applicant notes (untrusted)</h3>
          <blockquote>{data.applicantNotes}</blockquote>
        </>
      )}
    </section>
  );
}

function display(value: unknown): string {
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
