import type { AppConfig, AutonomyMetrics, CaseSummary } from '@onboarding/shared';
import { useCallback, useEffect, useState } from 'react';
import { api, messageOf } from './api';
import { CaseEditor } from './CaseEditor';
import { CaseView } from './CaseView';
import { Alert, CaseStatusTag, percent } from './ui';

type Route = { view: 'home' } | { view: 'new' } | { view: 'case' | 'edit'; id: string };

function parseRoute(hash: string): Route {
  const [section, id, action] = hash.replace(/^#\/?/, '').split('/');
  if (section === 'new') return { view: 'new' };
  if (section === 'cases' && id) return { view: action === 'edit' ? 'edit' : 'case', id };
  return { view: 'home' };
}

export function App() {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [metrics, setMetrics] = useState<AutonomyMetrics | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [nextConfig, nextCases, nextMetrics] = await Promise.all([api.config(), api.cases(), api.metrics()]);
      setConfig(nextConfig);
      setCases(nextCases);
      setMetrics(nextMetrics);
      setError(null);
    } catch (failure) {
      setError(messageOf(failure));
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    void refresh();
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [refresh]);

  const selected = 'id' in route ? route.id : null;

  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="#/">
          Onboarding Case Reviewer
        </a>
        <span className="muted">Synthetic data only</span>
        {config && (
          <span className="muted provider">
            AI: {config.provider === 'mock' ? 'offline mock' : config.model}
          </span>
        )}
      </header>

      <nav className="sidebar" aria-label="Cases">
        <a className="button primary block" href="#/new">
          New case
        </a>
        <ul className="case-list">
          {cases?.map((item) => (
            <li key={item.id}>
              <a href={`#/cases/${item.id}`} aria-current={item.id === selected ? 'page' : undefined}>
                <strong>{item.applicantName}</strong>
                <span className="muted">{item.title}</span>
                <CaseStatusTag status={item.status} />
              </a>
            </li>
          ))}
        </ul>
        {cases?.length === 0 && <p className="muted">No cases yet. Create one, or run the seed script.</p>}
      </nav>

      <main>
        {error && (
          <Alert>
            {error}{' '}
            <button type="button" className="link" onClick={() => void refresh()}>
              Try again
            </button>
          </Alert>
        )}
        {route.view === 'home' && config && <Home config={config} metrics={metrics} />}
        {route.view === 'new' && <CaseEditor key="new" onSaved={refresh} />}
        {route.view === 'edit' && <CaseEditor key={`edit-${route.id}`} caseId={route.id} onSaved={refresh} />}
        {route.view === 'case' && config && <CaseView key={route.id} caseId={route.id} config={config} onChanged={refresh} />}
      </main>
    </div>
  );
}

function Home({ config, metrics }: { config: AppConfig; metrics: AutonomyMetrics | null }) {
  return (
    <>
      <h1>Select a case to review</h1>
      <p className="lead">
        Four agents review each case. A supervisor coordinates them, policy rules check the result, and a person decides
        unless the case is a clean approval and you allow automatic processing.
      </p>
      {metrics && (
        <section className="card">
          <h2>Evidence for more autonomy</h2>
          <dl className="stats">
            <div>
              <dt>Human decisions</dt>
              <dd>{metrics.humanDecisions}</dd>
            </div>
            <div>
              <dt>Agreed with the AI</dt>
              <dd>{metrics.agreementRate === null ? 'No data' : percent(metrics.agreementRate)}</dd>
            </div>
            <div>
              <dt>Automatic approvals</dt>
              <dd>{metrics.automaticApprovals}</dd>
            </div>
            <div>
              <dt>Clean approvals a person refused</dt>
              <dd>{metrics.unsafeAutoApprovals}</dd>
            </div>
          </dl>
        </section>
      )}
      <section className="card">
        <h2>The agents</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Agent</th>
                <th>Goal</th>
                <th>Receives</th>
                <th>Produces</th>
              </tr>
            </thead>
            <tbody>
              {config.agents.map((agent) => (
                <tr key={agent.id}>
                  <th scope="row">{agent.name}</th>
                  <td>{agent.goal}</td>
                  <td>{agent.receives}</td>
                  <td>{agent.produces}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
