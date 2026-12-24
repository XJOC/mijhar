import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';

import { t } from '../../i18n';
import { loadDashboardScreen } from '../../startup';
import { BoardReturn } from './BoardReturnGate';
import type { BoardEntry } from './boardReturn';
import { DashboardSkeleton } from './DashboardSkeleton';
import { ErrorBoundary, FailureNotice } from './ErrorBoundary';
import { PagePadding } from './PagePadding';
import { useDashboard } from './useDashboard';

// Keep the route's loading feedback independent of React's Suspense reveal
// delay. The browser already caches the module after its first import.
function DashboardRoute({ entry }: { entry?: BoardEntry }) {
  const id = Number(useParams().id);
  const valid = Number.isSafeInteger(id) && id > 0;
  // Start the definition alongside the screen. Keep a single observer so a
  // fast failure isn't retried automatically when the screen mounts.
  const dashboard = useDashboard(id, valid);
  const screen = useQuery({
    queryKey: ['dashboard-screen'],
    queryFn: loadDashboardScreen,
    staleTime: Infinity,
  });
  if (screen.isError) {
    throw screen.error;
  }
  const Screen = screen.data;
  return Screen ? <Screen dashboard={valid ? dashboard : null} entry={entry} /> : <DashboardSkeleton />;
}

export function DashboardPage() {
  const { id } = useParams();
  return (
    <ErrorBoundary
      key={id}
      fallback={() => (
        <PagePadding>
          <FailureNotice message={t('dashboard.load_failed')} onRetry={() => window.location.reload()} />
        </PagePadding>
      )}
    >
      <BoardReturn id={Number(id)}>{(entry) => <DashboardRoute entry={entry} />}</BoardReturn>
    </ErrorBoundary>
  );
}
