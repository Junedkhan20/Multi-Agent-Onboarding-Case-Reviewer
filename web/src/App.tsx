import { Skeleton } from 'antd';
import { lazy, Suspense } from 'react';
import { Notice } from './components';
import { useWorkspace } from './hooks/useWorkspace';
import { AppShell } from './layout/AppShell';
import { useRoute } from './lib/routes';

const HomePage = lazy(() => import('./features/home/HomePage'));
const CasePage = lazy(() => import('./features/case/CasePage'));
const CaseEditorPage = lazy(() => import('./features/editor/CaseEditorPage'));

export function App() {
  const route = useRoute();
  const { config, cases, metrics, error, refresh } = useWorkspace();

  return (
    <AppShell config={config} cases={cases} selectedId={'id' in route ? route.id : null}>
      {error && <Notice onRetry={() => void refresh()}>{error}</Notice>}
      <Suspense fallback={<Skeleton active />}>
        {route.view === 'home' && config && <HomePage config={config} metrics={metrics} cases={cases ?? []} />}
        {route.view === 'new' && <CaseEditorPage key="new" onSaved={refresh} />}
        {route.view === 'edit' && <CaseEditorPage key={`edit-${route.id}`} caseId={route.id} onSaved={refresh} />}
        {route.view === 'case' && config && <CasePage key={route.id} caseId={route.id} config={config} onChanged={refresh} />}
      </Suspense>
    </AppShell>
  );
}
