import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';

import { t } from '../../i18n';
import { DashboardSkeleton } from './DashboardSkeleton';
import { ErrorBoundary, FailureNotice } from './ErrorBoundary';
import { PagePadding } from './PagePadding';

// Keep the route's loading feedback independent of React's Suspense reveal
// delay. The browser already caches the module after its first import.
function DashboardRoute() {
  const screen = useQuery({
    queryKey: ['dashboard-screen'],
    queryFn: async () => (await import('./DashboardScreen')).DashboardScreen,
  });
  if (screen.isError) {
    throw screen.error;
  }
  const Screen = screen.data;
  return Screen ? <Screen /> : <DashboardSkeleton />;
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
      <DashboardRoute />
    </ErrorBoundary>
  );
}
