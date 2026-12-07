import { lazy, Suspense } from 'react';
import { useParams } from 'react-router';

import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { ErrorBoundary, FailureNotice } from './ErrorBoundary';
import { PagePadding } from './PagePadding';

// Chart.js is most of the bundle; loading it with this page keeps it out of every other screen.
const DashboardScreen = lazy(async () => ({ default: (await import('./DashboardScreen')).DashboardScreen }));

export function DashboardPage() {
  const { id } = useParams();
  // A failed chunk stays failed inside React.lazy, so only a page load fetches
  // it again; that also picks up a new build deployed since the page opened.
  return (
    <ErrorBoundary
      key={id}
      fallback={() => (
        <PagePadding>
          <FailureNotice message={t('dashboard.load_failed')} onRetry={() => window.location.reload()} />
        </PagePadding>
      )}
    >
      <Suspense
        fallback={
          <PagePadding>
            <Skeleton lines={8} />
          </PagePadding>
        }
      >
        <DashboardScreen />
      </Suspense>
    </ErrorBoundary>
  );
}
